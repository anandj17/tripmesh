import { concat, fromBase64, toBase64 } from './bytes';
import { albumTag, randomBytes, randomId, sha256Hex } from './crypto';
import type { Message } from './framing';
import type { Invite } from './invite';
import { mergeMembers, mergeRecords } from './merge';
import { GameEvent, GameLog } from './games/log';
import { recordKind } from './types';
import { AlbumKeyInfo, PROTOCOL_VERSION, Session, SessionHooks } from './session';
import type {
  AlbumState,
  Discovery,
  FileKind,
  Identity,
  Logger,
  PeerInfo,
  ExpenseData,
  Member,
  MemberCaps,
  SettlementData,
  TripRecord,
  Store,
  Transport,
} from './types';

export const CHUNK_SIZE = 256 * 1024;
/** Full files stream to and from storage, so they can be big (original-quality videos). */
const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024;
/** Previews are kept in memory while they arrive. */
const MAX_THUMB_SIZE = 8 * 1024 * 1024;
/** A download is written to storage every this many bytes. */
const FLUSH_BYTES = 2 * 1024 * 1024;
/** Sending reads this much from storage at a time. */
const READ_BLOCK = 4 * CHUNK_SIZE;

/** A file arriving from a peer. Full files go to a part file on storage as they come. */
interface Incoming {
  albumId: string;
  kind: FileKind;
  id: string;
  seq: number;
  /** Bytes received so far. */
  size: number;
  /** Received but not yet written (full) or the whole file so far (thumb). */
  chunks: Uint8Array[];
  buffered: number;
  /** Bytes handed to storage. */
  flushed: number;
  /** Storage writes, in order. */
  chain: Promise<void>;
  failed: boolean;
}

export interface EngineOptions {
  identity: Identity;
  store: Store;
  transport: Transport;
  discovery: Discovery;
  log?: Logger;
  retryMs?: number;
  manifestDebounceMs?: number;
  /**
   * Only one trip syncs at a time: making a trip active (creating, joining or reconnecting
   * it) disconnects every other trip on this phone. Other trips keep their data.
   */
  oneActiveTrip?: boolean;
}

export interface AlbumStatus {
  /** Members with an open, authenticated session for this album. */
  nearby: number;
  /** Transfers in progress (either direction). */
  syncing: boolean;
}

export interface NewPhoto {
  /** The full file's bytes, or */
  full?: Uint8Array;
  /** a file already on this phone, with its sha256 (hex) and size, moved into the trip by the store. */
  fullFile?: { uri: string; id: string; size: number };
  thumb: Uint8Array;
  width: number;
  height: number;
  createdAt?: number;
  /** A video clip: the full file is an MP4 and the thumb a JPEG frame. */
  media?: 'video';
  /** video: length in seconds */
  duration?: number;
}

interface AlbumRuntime {
  state: AlbumState;
  info: AlbumKeyInfo;
  haveThumbs: Set<string>;
  haveFull: Set<string>;
  /** Local choices (mirrored from state.local for fast lookups). */
  skipFull: Set<string>;
  hidden: Set<string>;
  /** Full photos the user asked for explicitly (even with auto-download off). */
  forceFull: Set<string>;
  /** Bytes received for this album since the app started (for transfer rates). */
  bytesIn: number;
  /** Group games being played (mirrored to state.games for persistence). */
  games: GameLog;
}

export interface SyncProgress {
  /** Photos shown on this phone (not hidden). */
  photos: number;
  thumbsMissing: number;
  /** Full-size photos this phone still wants. */
  fullMissing: number;
  /** Full-size photos left out on purpose (removed or auto-download off). */
  fullSkipped: number;
  /** Of the missing full photos, how many a connected member can send right now. */
  fullAvailable: number;
  downloading: { id: string; kind: FileKind; received: number; total?: number }[];
  /** Files queued or being sent to others. */
  uploading: number;
  bytesIn: number;
}

interface SessionData {
  /** Key used while dialing, so we can clear the pending marker. */
  dialKey: string | null;
  peerHaveThumbs: Set<string>;
  peerHaveFull: Set<string>;
  /** In-flight keys this session was asked for. */
  outstanding: Set<string>;
  incoming: Map<string, Incoming>;
  serveQueue: { kind: FileKind; id: string }[];
  serving: boolean;
  /** Set for connectToAddress() dials: where we dialed, and who's waiting for the result. */
  probe?: { host: string; port: number; done: (peerId: string | null) => void };
}

type Listener = (albumId: string | null) => void;

const fileKey = (albumId: string, kind: FileKind, id: string) => `${albumId}|${kind}|${id}`;
const pairKey = (peerId: string, albumId: string) => `${peerId}|${albumId}`;
const peerKey = (p: { deviceId: string; via?: string }) => `${p.via ?? 'tcp'}|${p.deviceId}`;

export class SyncEngine {
  readonly identity: Identity;
  private store: Store;
  private transport: Transport;
  private discovery: Discovery;
  private log: Logger;
  private retryMs: number;
  private manifestDebounceMs: number;
  private oneActiveTrip: boolean;

  private albums = new Map<string, AlbumRuntime>();
  /** Winning, authenticated session per (peer, album). */
  private sessions = new Map<string, Session>();
  private sessionData = new Map<Session, SessionData>();
  private dialing = new Set<string>();
  /** Discovered peers, keyed by `${via}|${deviceId}` (one device can be reachable several ways). */
  private peers = new Map<string, PeerInfo>();
  /** Peers added by hand (e.g. from a hotspot QR); they survive stop/start. */
  private stickyPeers = new Map<string, PeerInfo>();
  /** Consecutive failed connection attempts per peerKey. */
  private dialFailures = new Map<string, { count: number; lastError: string }>();
  /** Peers that run another protocol version -> their version. */
  private versionMismatch = new Map<string, number>();
  /** fileKey -> session the file was requested from (dedupes requests across peers). */
  private inflight = new Map<string, Session>();
  private manifestTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private retryTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<Listener>();
  private running = false;
  /** When this phone last changed its name/settings (see Member.profileAt). */
  private profileAt = 0;
  private refreshing: Promise<void> | null = null;
  private port = 0;
  private hooks: SessionHooks;

  constructor(opts: EngineOptions) {
    this.identity = { ...opts.identity };
    this.store = opts.store;
    this.transport = opts.transport;
    this.discovery = opts.discovery;
    this.log = opts.log ?? (() => {});
    this.retryMs = opts.retryMs ?? 8000;
    this.manifestDebounceMs = opts.manifestDebounceMs ?? 300;
    this.oneActiveTrip = !!opts.oneActiveTrip;

    this.hooks = {
      myId: this.identity.deviceId,
      myName: () => this.identity.name,
      myPlatform: () => this.identity.platform,
      myCaps: () => (this.identity.caps ? { ...this.identity.caps } : undefined),
      findByTag: (tag) => {
        for (const rt of this.albums.values()) if (rt.info.tag === tag && !rt.state.local?.disconnected) return rt.info;
        return null;
      },
      onReady: (s) => this.onSessionReady(s),
      onMessage: (s, m) => this.onSessionMessage(s, m),
      onClose: (s) => this.onSessionClose(s),
      log: this.log,
    };

    this.discovery.onPeer((p) => this.onPeer(p));
    this.discovery.onPeerLost((id, via) => {
      const key = peerKey({ deviceId: id, via });
      if (!this.stickyPeers.has(key)) this.peers.delete(key);
    });
  }

  // ---------------------------------------------------------------- lifecycle

  async init(): Promise<void> {
    const states = await this.store.loadAlbums();
    for (const st of states) await this.addRuntime(st);
    if (this.oneActiveTrip) {
      // Trips from before the one-active rule: keep the newest connected one active.
      const connected = states.filter((st) => !st.local?.disconnected).sort((a, b) => b.createdAt - a.createdAt);
      for (const st of connected.slice(1)) {
        st.local = { ...st.local, disconnected: true };
        this.persist(st.id);
      }
    }
    for (const st of states) this.profileAt = Math.max(this.profileAt, st.members[this.identity.deviceId]?.profileAt ?? 0);
  }

  get isRunning(): boolean {
    return this.running;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      this.port = await this.transport.listen((socket) => {
        if (!this.running) return socket.close();
        const s = new Session(socket, this.hooks, false);
        this.sessionData.set(s, this.newSessionData(null));
        s.start();
      });
    } catch (e) {
      this.running = false;
      throw e;
    }
    this.touchSelf();
    for (const [k, p] of this.stickyPeers) this.peers.set(k, p);
    await this.republish();
    for (const p of this.peers.values()) this.connectPeer(p);
    this.retryTimer = setInterval(() => {
      for (const p of this.peers.values()) this.connectPeer(p);
    }, this.retryMs);
    this.log(`engine started on port ${this.port}`);
    this.emit(null);
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    if (this.retryTimer) clearInterval(this.retryTimer);
    this.retryTimer = null;
    for (const t of this.manifestTimers.values()) clearTimeout(t);
    this.manifestTimers.clear();
    for (const s of [...this.sessionData.keys()]) s.close('engine stopped');
    this.peers.clear();
    this.dialing.clear();
    await this.discovery.stop().catch(() => {});
    await this.transport.stopListening().catch(() => {});
    this.log('engine stopped');
    this.emit(null);
  }

  /**
   * Looks for peers again from scratch: restarts discovery mechanisms that support it,
   * forgets the (non-sticky) peers they had found, clears connection-failure counts and
   * dials everyone again. Call after a network change, or when something else (e.g. a
   * Bluetooth beacon) says a member is close but we aren't connected.
   */
  refreshDiscovery(reason: string): Promise<void> {
    if (!this.running) return Promise.resolve();
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      this.log(`discovery: looking again (${reason})`);
      const restarted = (await this.discovery.restart?.()) ?? [];
      for (const [k, p] of [...this.peers]) {
        if (!this.stickyPeers.has(k) && restarted.includes(p.via ?? 'tcp')) this.peers.delete(k);
      }
      this.dialFailures.clear();
      for (const [k, p] of this.stickyPeers) this.peers.set(k, p);
      await this.republish();
      for (const p of this.peers.values()) this.connectPeer(p);
      this.emit(null);
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // ---------------------------------------------------------------- queries

  getAlbums(): AlbumState[] {
    return [...this.albums.values()].map((r) => r.state).sort((a, b) => b.createdAt - a.createdAt);
  }

  getAlbum(albumId: string): AlbumState | null {
    return this.albums.get(albumId)?.state ?? null;
  }

  /** Non-deleted photos, newest first. */
  getPhotos(albumId: string): TripRecord[] {
    return this.getRecords(albumId, 'photo');
  }

  /** Non-deleted records of one kind, newest first. */
  getRecords(albumId: string, kind: string): TripRecord[] {
    const rt = this.albums.get(albumId);
    if (!rt) return [];
    return Object.values(rt.state.records)
      .filter((r) => !r.deleted && recordKind(r) === kind && !(kind === 'photo' && rt.hidden.has(r.id)))
      .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1));
  }

  /** Display name of a member (falls back to a short id). */
  memberName(albumId: string, deviceId: string): string {
    if (deviceId === this.identity.deviceId) return this.identity.name;
    const m = this.albums.get(albumId)?.state.members[deviceId];
    return m?.name || `Member ${deviceId.slice(0, 4)}`;
  }

  /**
   * Problems worth showing to the user: peers we found but can't connect to, and peers
   * running a different protocol version.
   */
  connectionIssues(): {
    unreachable: { deviceId: string; via: string; failures: number; lastError: string }[];
    versionMismatch: { deviceId: string; theirVersion: number; ourVersion: number }[];
  } {
    const unreachable = [...this.dialFailures.entries()]
      .filter(([, f]) => f.count >= 3)
      .map(([k, f]) => ({ deviceId: k.split('|')[1], via: k.split('|')[0], failures: f.count, lastError: f.lastError }));
    const versionMismatch = [...this.versionMismatch.entries()].map(([deviceId, v]) => ({
      deviceId,
      theirVersion: v,
      ourVersion: PROTOCOL_VERSION,
    }));
    return { unreachable, versionMismatch };
  }

  hasFile(albumId: string, kind: FileKind, id: string): boolean {
    const rt = this.albums.get(albumId);
    if (!rt) return false;
    return (kind === 'thumb' ? rt.haveThumbs : rt.haveFull).has(id);
  }

  getStatus(albumId: string): AlbumStatus {
    let nearby = 0;
    let syncing = false;
    for (const [k, s] of this.sessions) {
      if (!k.endsWith(`|${albumId}`)) continue;
      nearby++;
      const d = this.sessionData.get(s);
      if (d && (d.outstanding.size > 0 || d.serving)) syncing = true;
    }
    return { nearby, syncing };
  }

  /** Snapshot of the engine's network state, for the diagnostics screen. */
  debugInfo() {
    return {
      running: this.running,
      port: this.port,
      albums: [...this.albums.values()].map((r) => ({ id: r.state.id, name: r.state.name, tag: r.info.tag })),
      peers: [...this.peers.values()].map((p) => ({ ...p, tags: [...p.tags] })),
      sessions: this.debugSessions(),
      pendingDials: this.dialing.size,
    };
  }

  /** Winning sessions as (peer, album, initiator, transport), for the UI, diagnostics and tests. */
  debugSessions(): { peerId: string; albumId: string; initiator: string; via: string }[] {
    return [...this.sessions.values()].map((s) => ({
      peerId: s.peerId!,
      albumId: s.album!.albumId,
      initiator: s.initiator!,
      via: s.via,
    }));
  }

  // ---------------------------------------------------------------- progress & storage

  getProgress(albumId: string): SyncProgress {
    const rt = this.albums.get(albumId);
    const empty: SyncProgress = { photos: 0, thumbsMissing: 0, fullMissing: 0, fullSkipped: 0, fullAvailable: 0, downloading: [], uploading: 0, bytesIn: 0 };
    if (!rt) return empty;
    const sessions = this.albumSessions(albumId).map((s) => this.sessionData.get(s)).filter(Boolean) as SessionData[];
    const p = { ...empty, bytesIn: rt.bytesIn };
    for (const r of Object.values(rt.state.records)) {
      if (r.deleted || recordKind(r) !== 'photo' || rt.hidden.has(r.id)) continue;
      p.photos++;
      if (!rt.haveThumbs.has(r.id)) p.thumbsMissing++;
      if (rt.haveFull.has(r.id)) continue;
      if (this.wantsFull(rt, r.id)) {
        p.fullMissing++;
        if (sessions.some((d) => d.peerHaveFull.has(r.id))) p.fullAvailable++;
      } else {
        p.fullSkipped++;
      }
    }
    for (const d of sessions) {
      for (const [k, inc] of d.incoming) {
        const [, kind, id] = k.split('|') as [string, FileKind, string];
        const total = kind === 'full' ? rt.state.records[id]?.size : undefined;
        p.downloading.push({ id, kind, received: inc.size, total });
      }
      for (const k of d.outstanding) {
        if (d.incoming.has(k)) continue;
        const [, kind, id] = k.split('|') as [string, FileKind, string];
        p.downloading.push({ id, kind, received: 0, total: kind === 'full' ? rt.state.records[id]?.size : undefined });
      }
      p.uploading += d.serveQueue.length + (d.serving ? 1 : 0);
    }
    return p;
  }

  storageUsage(albumId: string): Promise<{ thumbBytes: number; fullBytes: number }> {
    return this.store.usage(albumId);
  }

  isAutoFull(albumId: string): boolean {
    return this.albums.get(albumId)?.state.local?.autoFull !== false;
  }

  /** Turns automatic full-size downloads on or off for this phone. */
  setAutoFull(albumId: string, on: boolean): void {
    const rt = this.requireAlbum(albumId);
    rt.state.local = { ...rt.state.local, autoFull: on };
    this.persist(albumId);
    if (on) this.pullAlbum(albumId);
    this.emit(albumId);
  }

  isFullSkipped(albumId: string, id: string): boolean {
    const rt = this.albums.get(albumId);
    return !!rt && !rt.haveFull.has(id) && !this.wantsFull(rt, id);
  }

  getHiddenPhotos(albumId: string): TripRecord[] {
    const rt = this.albums.get(albumId);
    if (!rt) return [];
    return [...rt.hidden].map((id) => rt.state.records[id]).filter((r) => r && !r.deleted);
  }

  /**
   * Frees space on this phone only. 'full' removes the full-size copy and keeps the small
   * preview; 'hide' removes both and hides the photo here. Others are not affected.
   */
  async removeFromDevice(albumId: string, ids: string[], mode: 'full' | 'hide'): Promise<number> {
    const rt = this.requireAlbum(albumId);
    let n = 0;
    for (const id of ids) {
      const rec = rt.state.records[id];
      if (!rec || rec.deleted || recordKind(rec) !== 'photo') continue;
      rt.skipFull.add(id);
      rt.forceFull.delete(id);
      rt.haveFull.delete(id);
      this.release(fileKey(albumId, 'full', id));
      await this.store.deleteFile(albumId, 'full', id).catch(() => {});
      if (mode === 'hide') {
        rt.hidden.add(id);
        rt.haveThumbs.delete(id);
        this.release(fileKey(albumId, 'thumb', id));
        await this.store.deleteFile(albumId, 'thumb', id).catch(() => {});
      }
      n++;
    }
    this.syncLocalPrefs(rt);
    this.persist(albumId);
    this.scheduleManifest(albumId);
    this.emit(albumId);
    return n;
  }

  /** Brings hidden photos back (they download again when someone who has them is nearby). */
  restorePhotos(albumId: string, ids: string[]): void {
    const rt = this.requireAlbum(albumId);
    for (const id of ids) {
      rt.hidden.delete(id);
      rt.skipFull.delete(id);
    }
    this.syncLocalPrefs(rt);
    this.persist(albumId);
    this.pullAlbum(albumId);
    this.emit(albumId);
  }

  /**
   * Asks for one full-size photo now (e.g. opened in the viewer). Returns true if a
   * connected member has it; otherwise it downloads when such a member is nearby.
   */
  downloadFull(albumId: string, id: string): boolean {
    const rt = this.requireAlbum(albumId);
    if (rt.haveFull.has(id)) return true;
    rt.skipFull.delete(id);
    rt.forceFull.add(id);
    this.syncLocalPrefs(rt);
    this.persist(albumId);
    this.pullAlbum(albumId);
    this.emit(albumId);
    return this.albumSessions(albumId).some((s) => this.sessionData.get(s)?.peerHaveFull.has(id));
  }

  /** Removes the trip and all its data from this phone. Other members keep theirs. */
  async leaveTrip(albumId: string): Promise<void> {
    const rt = this.albums.get(albumId);
    if (!rt) return;
    for (const s of [...this.sessionData.keys()]) if (s.album?.albumId === albumId) s.close('left trip');
    for (const k of [...this.inflight.keys()]) if (k.startsWith(`${albumId}|`)) this.release(k);
    const t = this.manifestTimers.get(albumId);
    if (t) clearTimeout(t);
    this.manifestTimers.delete(albumId);
    this.albums.delete(albumId);
    await this.store.deleteAlbum(albumId);
    await this.republish();
    this.emit(null);
  }

  private wantsFull(rt: AlbumRuntime, id: string): boolean {
    if (rt.hidden.has(id) || rt.skipFull.has(id)) return false;
    return rt.state.local?.autoFull !== false || rt.forceFull.has(id);
  }

  private syncLocalPrefs(rt: AlbumRuntime): void {
    rt.state.local = { ...rt.state.local, skipFull: [...rt.skipFull], hidden: [...rt.hidden] };
  }

  /** Number of authenticated sessions with a given peer for an album (0 or 1 once settled). */
  countSessions(peerId: string, albumId: string): number {
    let n = 0;
    for (const s of this.sessionData.keys()) {
      if (s.state === 'ready' && s.peerId === peerId && s.album?.albumId === albumId) n++;
    }
    return n;
  }

  // ---------------------------------------------------------------- local changes

  async createAlbum(name: string): Promise<string> {
    const st: AlbumState = {
      id: randomId(16),
      name: name.trim() || 'Album',
      key: toBase64(randomBytes(32)),
      createdAt: Date.now(),
      records: {},
      members: {},
    };
    await this.addRuntime(st);
    this.disconnectOthers(st.id);
    this.touchSelf();
    this.persist(st.id);
    await this.republish();
    this.emit(st.id);
    return st.id;
  }

  async joinAlbum(inv: Invite): Promise<string> {
    if (this.albums.has(inv.albumId)) {
      // Scanning a trip you already have means you want it syncing.
      if (this.oneActiveTrip) await this.setDisconnected(inv.albumId, false);
      return inv.albumId;
    }
    const st: AlbumState = {
      id: inv.albumId,
      name: inv.name,
      key: inv.key,
      createdAt: Date.now(),
      records: {},
      members: {},
    };
    await this.addRuntime(st);
    this.disconnectOthers(st.id);
    this.touchSelf();
    this.persist(st.id);
    await this.republish();
    for (const p of this.peers.values()) this.connectPeer(p);
    this.emit(st.id);
    return st.id;
  }

  /** Returns the photo id, or null if the photo was already deleted from this album. */
  async addPhoto(albumId: string, photo: NewPhoto): Promise<string | null> {
    const rt = this.requireAlbum(albumId);
    if (!photo.full && !photo.fullFile) throw new Error('addPhoto needs full or fullFile');
    const id = photo.fullFile ? photo.fullFile.id.toLowerCase() : sha256Hex(photo.full!);
    if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('bad photo id');
    const existing = rt.state.records[id];
    if (existing?.deleted) return null;
    if (rt.hidden.has(id) || rt.skipFull.has(id)) {
      rt.hidden.delete(id);
      rt.skipFull.delete(id);
      this.syncLocalPrefs(rt);
    }
    if (!rt.haveFull.has(id)) {
      if (photo.fullFile) {
        if (!this.store.importFile) throw new Error('This store cannot import files');
        await this.store.importFile(albumId, 'full', id, photo.fullFile.uri);
      } else {
        await this.store.writeFile(albumId, 'full', id, photo.full!);
      }
      rt.haveFull.add(id);
    }
    if (!rt.haveThumbs.has(id)) {
      await this.store.writeFile(albumId, 'thumb', id, photo.thumb);
      rt.haveThumbs.add(id);
    }
    if (!existing) {
      rt.state.records[id] = {
        id,
        author: this.identity.deviceId,
        authorName: this.identity.name,
        createdAt: photo.createdAt ?? Date.now(),
        kind: 'photo',
        size: photo.fullFile ? photo.fullFile.size : photo.full!.length,
        width: photo.width,
        height: photo.height,
        ...(photo.media === 'video' ? { media: 'video' as const, duration: photo.duration } : {}),
        deleted: false,
      };
    }
    this.persist(albumId);
    this.scheduleManifest(albumId);
    this.emit(albumId);
    return id;
  }

  /** Only the photo's author may delete it. */
  async deletePhoto(albumId: string, id: string): Promise<boolean> {
    const rt = this.requireAlbum(albumId);
    const rec = rt.state.records[id];
    if (!rec || rec.deleted || rec.author !== this.identity.deviceId) return false;
    rec.deleted = true;
    await this.removeLocalFiles(rt, id);
    this.persist(albumId);
    this.scheduleManifest(albumId);
    this.emit(albumId);
    return true;
  }

  /** Adds a non-photo record (expense, settlement, …). Returns its id. */
  addRecord(albumId: string, kind: 'expense', data: ExpenseData): string;
  addRecord(albumId: string, kind: 'settlement', data: SettlementData): string;
  addRecord(albumId: string, kind: 'expense' | 'settlement', data: ExpenseData | SettlementData): string {
    const rt = this.requireAlbum(albumId);
    const rec: TripRecord = {
      id: randomId(32),
      kind,
      author: this.identity.deviceId,
      authorName: this.identity.name,
      createdAt: Date.now(),
      deleted: false,
      [kind]: data,
    };
    const res = mergeRecords(rt.state.records, [rec]);
    if (!res.changed) throw new Error(`invalid ${kind}`);
    this.persist(albumId);
    this.scheduleManifest(albumId);
    this.emit(albumId);
    return rec.id;
  }

  /** Edits an expense: a new record that replaces (and tombstones) the old one. */
  replaceExpense(albumId: string, oldId: string, data: ExpenseData): string {
    const id = this.addRecord(albumId, 'expense', { ...data, replaces: oldId });
    void this.deleteRecord(albumId, oldId);
    return id;
  }

  /**
   * Photos: only their author may delete them. Expenses and settlements: any member
   * (as in Splitwise), since everyone shares the books.
   */
  async deleteRecord(albumId: string, id: string): Promise<boolean> {
    const rt = this.requireAlbum(albumId);
    const rec = rt.state.records[id];
    if (!rec || rec.deleted) return false;
    if (recordKind(rec) === 'photo') return this.deletePhoto(albumId, id);
    rec.deleted = true;
    this.persist(albumId);
    this.scheduleManifest(albumId);
    this.emit(albumId);
    return true;
  }

  /**
   * Shares this phone's background/nearby settings with every trip, so members can see
   * who syncs in the background or will get nearby alerts.
   */
  setCapabilities(caps: MemberCaps): void {
    const same = JSON.stringify(caps) === JSON.stringify(this.identity.caps ?? {});
    this.identity.caps = { ...caps };
    if (same) return;
    this.touchProfile();
    const now = Date.now();
    for (const rt of this.albums.values()) {
      rt.state.members[this.identity.deviceId] = this.selfMember(now);
      this.persist(rt.state.id);
      this.scheduleManifest(rt.state.id);
    }
    this.emit(null);
  }

  isNearbyMuted(albumId: string): boolean {
    return !!this.albums.get(albumId)?.state.local?.muteNearby;
  }

  /** Turns "member nearby" notifications off/on for one trip (this phone only). */
  setNearbyMuted(albumId: string, muted: boolean): void {
    const rt = this.requireAlbum(albumId);
    rt.state.local = { ...rt.state.local, muteNearby: muted };
    this.persist(albumId);
    this.emit(albumId);
  }

  isDisconnected(albumId: string): boolean {
    return !!this.albums.get(albumId)?.state.local?.disconnected;
  }

  /**
   * Disconnects this trip from everyone (this phone only): open connections close, and the
   * phone stops looking for, advertising and accepting the trip until it is reconnected.
   * Changes made meanwhile are kept and sync after reconnecting.
   */
  async setDisconnected(albumId: string, disconnected: boolean): Promise<void> {
    const rt = this.requireAlbum(albumId);
    let changed = this.applyDisconnected(rt, disconnected);
    if (!disconnected) changed = this.disconnectOthers(albumId) || changed;
    if (!changed) return;
    await this.republish();
    if (!disconnected) for (const p of this.peers.values()) this.connectPeer(p);
    this.emit(null);
  }

  /**
   * Troubleshooting: dials `host:port` directly, once per connected trip, without knowing who
   * is there (no discovery needed). If it's a member of one of those trips, the connection
   * is kept and the phone becomes a normal peer at that address. Resolves to the deviceIds
   * that connected. Failures are not counted as "can't connect" warnings.
   */
  async connectToAddress(host: string, port: number, timeoutMs = 8000): Promise<string[]> {
    if (!this.running) return [];
    const targets = [...this.albums.values()].filter((rt) => !rt.state.local?.disconnected);
    const results = await Promise.all(
      targets.map(async (rt) => {
        let socket;
        try {
          socket = await this.transport.connect({ deviceId: `addr:${host}`, host, port, tags: [rt.info.tag], via: 'tcp' });
        } catch {
          return null;
        }
        if (!this.running) {
          socket.close();
          return null;
        }
        return new Promise<string | null>((resolve) => {
          let settled = false;
          const done = (peerId: string | null) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(peerId);
          };
          const s = new Session(socket, this.hooks, true, { album: rt.info, peerId: `addr:${host}` });
          const timer = setTimeout(() => {
            s.close('no answer');
            done(null);
          }, timeoutMs);
          this.sessionData.set(s, { ...this.newSessionData(null), probe: { host, port, done } });
          s.start();
        });
      }),
    );
    const found = [...new Set(results.filter((r): r is string => !!r))];
    this.log(found.length ? `direct connect to ${host}:${port}: ${found.map((f) => f.slice(0, 6)).join(', ')}` : `direct connect to ${host}:${port}: nobody from our trips`);
    return found;
  }

  /** With oneActiveTrip: the trip that syncs (null when every trip is disconnected). */
  activeTripId(): string | null {
    const connected = [...this.albums.values()].filter((rt) => !rt.state.local?.disconnected);
    connected.sort((a, b) => b.state.createdAt - a.state.createdAt);
    return connected[0]?.state.id ?? null;
  }

  /** With oneActiveTrip, disconnects every trip except `keepId`. Returns whether any changed. */
  private disconnectOthers(keepId: string): boolean {
    if (!this.oneActiveTrip) return false;
    let changed = false;
    for (const rt of this.albums.values()) if (rt.state.id !== keepId) changed = this.applyDisconnected(rt, true) || changed;
    return changed;
  }

  /** Sets the flag and, when disconnecting, drops the trip's connections. No republish. */
  private applyDisconnected(rt: AlbumRuntime, disconnected: boolean): boolean {
    if (!!rt.state.local?.disconnected === disconnected) return false;
    const albumId = rt.state.id;
    rt.state.local = { ...rt.state.local, disconnected };
    this.persist(albumId);
    if (disconnected) {
      for (const s of [...this.sessionData.keys()]) if (s.album?.albumId === albumId) s.close('disconnected by user');
      for (const k of [...this.inflight.keys()]) if (k.startsWith(`${albumId}|`)) this.release(k);
      // Forget failures for this trip's peers so no stale "can't connect" warnings remain.
      for (const k of [...this.dialFailures.keys()]) {
        const id = k.split('|')[1];
        if ([...this.peers.values()].some((p) => p.deviceId === id && p.tags.includes(rt.info.tag))) this.dialFailures.delete(k);
      }
    }
    return true;
  }

  /** Album key + members, for computing Bluetooth beacon codes. */
  beaconInputs(): { albumId: string; name: string; key: Uint8Array; members: Member[]; muted: boolean; createdAt: number }[] {
    // Disconnected trips neither broadcast nor watch: the phone isn't syncing them.
    return [...this.albums.values()].filter((rt) => !rt.state.local?.disconnected).map((rt) => ({
      albumId: rt.state.id,
      name: rt.state.name,
      key: rt.info.key,
      members: Object.values(rt.state.members),
      muted: !!rt.state.local?.muteNearby,
      createdAt: rt.state.createdAt,
    }));
  }

  private selfMember(now: number): Member {
    return {
      deviceId: this.identity.deviceId,
      name: this.identity.name,
      lastSeen: now,
      ...(this.identity.platform ? { platform: this.identity.platform } : {}),
      ...(this.identity.caps ? { caps: { ...this.identity.caps } } : {}),
      ...(this.profileAt ? { profileAt: this.profileAt } : {}),
    };
  }

  /** Stamps a change to this phone's own name/settings, strictly after the previous one. */
  private touchProfile(): void {
    this.profileAt = Math.max(Date.now(), this.profileAt + 1);
  }

  /** Changes your display name; other members learn it on the next sync. */
  setName(name: string): void {
    const clean = name.trim().slice(0, 40);
    if (!clean) return;
    this.identity.name = clean;
    this.touchProfile();
    const now = Date.now();
    for (const rt of this.albums.values()) {
      rt.state.members[this.identity.deviceId] = this.selfMember(now);
      this.persist(rt.state.id);
      this.scheduleManifest(rt.state.id);
    }
    this.emit(null);
  }

  readFile(albumId: string, kind: FileKind, id: string): Promise<Uint8Array | null> {
    return this.store.readFile(albumId, kind, id);
  }

  // ---------------------------------------------------------------- discovery & dialing

  /**
   * Adds a peer we learned about outside discovery (e.g. a hotspot QR code). Sticky peers are
   * kept across stop/start and retried like discovered ones.
   */
  addPeer(p: PeerInfo, sticky = true): void {
    if (sticky) this.stickyPeers.set(peerKey(p), p);
    this.onPeer(p);
  }

  private onPeer(p: PeerInfo): void {
    if (p.deviceId === this.identity.deviceId) return;
    const key = peerKey(p);
    const known = this.peers.get(key);
    if (!known || known.host !== p.host || known.port !== p.port || known.tags.join() !== p.tags.join()) {
      const mine = new Set([...this.albums.values()].map((r) => r.info.tag));
      const shared = p.tags.filter((t) => mine.has(t)).length;
      const where = (p.via ?? 'tcp') === 'tcp' ? `${p.host}:${p.port}` : `via ${p.via}`;
      this.log(`peer ${p.deviceId.slice(0, 6)} ${where}, ${p.tags.length} album tag(s), ${shared} shared with us`);
    }
    this.peers.set(key, p);
    if (this.stickyPeers.has(key)) this.stickyPeers.set(key, p);
    if (this.running) this.connectPeer(p);
  }

  private connectPeer(p: PeerInfo): void {
    if (!this.running) return;
    for (const rt of this.albums.values()) {
      if (!p.tags.includes(rt.info.tag) || rt.state.local?.disconnected) continue;
      const key = pairKey(p.deviceId, rt.state.id);
      if (this.sessions.has(key) || this.dialing.has(key)) continue;
      void this.dial(p, rt, key);
    }
  }

  private async dial(p: PeerInfo, rt: AlbumRuntime, key: string): Promise<void> {
    this.dialing.add(key);
    let socket;
    try {
      socket = await this.transport.connect(p);
    } catch (e) {
      this.dialing.delete(key);
      this.noteDialFailure(p, String(e instanceof Error ? e.message : e));
      this.log(`connect to ${p.deviceId.slice(0, 6)} ${(p.via ?? 'tcp') === 'tcp' ? `at ${p.host}:${p.port}` : `via ${p.via}`} failed: ${e}`);
      return;
    }
    if (!this.running) {
      this.dialing.delete(key);
      socket.close();
      return;
    }
    const s = new Session(socket, this.hooks, true, { album: rt.info, peerId: p.deviceId });
    this.sessionData.set(s, this.newSessionData(key));
    s.start();
  }

  // ---------------------------------------------------------------- session events

  private onSessionReady(s: Session): void {
    const d = this.sessionData.get(s);
    if (d?.dialKey) this.dialing.delete(d.dialKey);
    if (!this.running) return s.close('engine stopped');
    const albumId = s.album!.albumId;
    const key = pairKey(s.peerId!, albumId);
    if (this.albums.get(albumId)?.state.local?.disconnected) return s.close('disconnected by user');

    const existing = this.sessions.get(key);
    if (existing && existing !== s) {
      if (this.preferExisting(existing, s)) {
        s.close('duplicate connection');
        return;
      }
      this.sessions.set(key, s);
      existing.close('duplicate connection (replaced)');
    } else {
      this.sessions.set(key, s);
    }
    this.log(`session ${s.label} ready for album ${albumId.slice(0, 6)} with ${s.peerName}`);
    if (d?.probe && s.peerId) {
      // A direct-address dial reached a member: remember them like a discovered peer.
      const tags = [...new Set([...(this.peers.get(peerKey({ deviceId: s.peerId, via: 'tcp' }))?.tags ?? []), s.album!.tag])];
      this.onPeer({ deviceId: s.peerId, host: d.probe.host, port: d.probe.port, tags, via: 'tcp' });
      d.probe.done(s.peerId);
    }
    for (const k of [...this.dialFailures.keys()]) if (k.endsWith(`|${s.peerId}`)) this.dialFailures.delete(k);
    this.versionMismatch.delete(s.peerId!);

    const rt = this.albums.get(albumId);
    if (!rt) return s.close('album gone');
    const now = Date.now();
    mergeMembers(rt.state.members, [
      this.selfMember(now),
      { deviceId: s.peerId!, name: s.peerName, lastSeen: now, platform: s.peerPlatform, caps: s.peerCaps as MemberCaps | undefined },
    ]);
    this.persist(albumId);
    this.sendManifest(s);
    const games = rt.games.all();
    if (games.length) void s.send({ t: 'game', events: games });
    this.emit(albumId);
  }

  /**
   * Both ends apply the same rule: keep the connection initiated by the smaller deviceId.
   * If both were initiated by the same side, the older one is stale, so keep the new one.
   */
  private preferExisting(existing: Session, incoming: Session): boolean {
    const preferred = this.identity.deviceId < incoming.peerId! ? this.identity.deviceId : incoming.peerId!;
    const exOk = existing.initiator === preferred;
    const inOk = incoming.initiator === preferred;
    return exOk && !inOk;
  }

  private noteDialFailure(p: PeerInfo, error: string): void {
    const k = peerKey(p);
    const f = this.dialFailures.get(k) ?? { count: 0, lastError: '' };
    f.count++;
    f.lastError = error;
    this.dialFailures.set(k, f);
    if (f.count === 3) this.emit(null);
  }

  private onSessionClose(s: Session): void {
    const d = this.sessionData.get(s);
    // A direct-address dial that turned out to duplicate an existing connection still found them.
    if (d?.probe) d.probe.done(s.closeReason?.startsWith('duplicate connection') && s.peerId && !s.peerId.startsWith('addr:') ? s.peerId : null);
    if (s.peerId && s.closeReason?.startsWith('version mismatch')) {
      const v = Number(/peer v(\d+)/.exec(s.closeReason)?.[1] ?? 0);
      if (!this.versionMismatch.has(s.peerId)) {
        this.versionMismatch.set(s.peerId, v);
        this.emit(null);
      }
    } else if (s.outbound && s.peerId && !s.everReady && this.running) {
      const p = [...this.peers.values()].find((x) => x.deviceId === s.peerId);
      if (p) this.noteDialFailure(p, s.closeReason ?? 'handshake failed');
    }
    this.sessionData.delete(s);
    if (d?.dialKey) this.dialing.delete(d.dialKey);
    const albumId = s.album?.albumId;
    if (s.peerId && albumId) {
      const key = pairKey(s.peerId, albumId);
      if (this.sessions.get(key) === s) this.sessions.delete(key);
    }
    if (d) for (const k of [...d.outstanding]) this.release(k);
    if (albumId && this.running) this.pullAlbum(albumId);
    if (albumId) this.emit(albumId);
  }

  private onSessionMessage(s: Session, msg: Message): void {
    const albumId = s.album!.albumId;
    if (this.sessions.get(pairKey(s.peerId!, albumId)) !== s) return;
    const h = msg.header;
    switch (h.t) {
      case 'manifest':
        return this.onManifest(s, h);
      case 'want':
        return this.onWant(s, h);
      case 'file':
        void this.onFile(s, h, msg.payload);
        return;
      case 'nofile':
        return this.onNoFile(s, h);
      case 'game':
        return this.onGameMessage(s, h);
      default:
        this.log(`ignoring message ${h.t}`);
    }
  }

  // ---------------------------------------------------------------- games

  /** The trip's group-game log (read-only use; add events with addGameEvent). */
  getGames(albumId: string): GameLog | null {
    return this.albums.get(albumId)?.games ?? null;
  }

  /**
   * Adds a game event by this phone and floods it to everyone connected. `game` is null
   * for a new game (the event's own id becomes the game id). A `state` event's seq is its
   * rev; an `act` gets the next seq for this phone. Returns null if the log refused it.
   */
  addGameEvent(albumId: string, game: string | null, type: 'state' | 'act', data: Record<string, unknown>): GameEvent | null {
    const rt = this.requireAlbum(albumId);
    const id = randomId(32);
    const gameId = game ?? id;
    const me = this.identity.deviceId;
    const seq = type === 'state' ? Number(data.rev) || 0 : rt.games.nextSeq(gameId, me);
    const ev: GameEvent = { id, game: gameId, by: me, seq, at: Date.now(), type, data };
    if (!rt.games.accept(ev)) return null;
    this.afterGameChange(rt, [ev], null);
    return ev;
  }

  private onGameMessage(s: Session, h: Message['header']): void {
    const rt = this.albums.get(s.album!.albumId);
    if (!rt) return;
    const events = Array.isArray(h.events) ? (h.events as GameEvent[]) : [];
    const fresh = events.slice(0, 5000).filter((e) => rt.games.accept(e));
    if (fresh.length) this.afterGameChange(rt, fresh, s);
  }

  private afterGameChange(rt: AlbumRuntime, fresh: GameEvent[], from: Session | null): void {
    rt.games.prune();
    // Forward right away (no debounce): games want snappy turns. Relaying is what lets
    // a phone two hops away play along.
    const live = fresh.filter((e) => rt.games.has(e.id));
    if (live.length) {
      for (const s of this.albumSessions(rt.state.id)) if (s !== from) void s.send({ t: 'game', events: live });
    }
    rt.state.games = rt.games.all();
    this.persist(rt.state.id);
    this.emit(rt.state.id);
  }

  // ---------------------------------------------------------------- manifest

  private sendManifest(s: Session): void {
    const rt = this.albums.get(s.album!.albumId);
    if (!rt || s.state !== 'ready') return;
    void s.send({
      t: 'manifest',
      members: Object.values(rt.state.members),
      records: Object.values(rt.state.records),
      haveThumbs: [...rt.haveThumbs],
      haveFull: [...rt.haveFull],
    });
  }

  /** Debounced re-broadcast to every open session of the album; this is what relays photos. */
  private scheduleManifest(albumId: string): void {
    if (!this.running || this.manifestTimers.has(albumId)) return;
    this.manifestTimers.set(
      albumId,
      setTimeout(() => {
        this.manifestTimers.delete(albumId);
        for (const s of this.albumSessions(albumId)) this.sendManifest(s);
      }, this.manifestDebounceMs),
    );
  }

  private onManifest(s: Session, h: Message['header']): void {
    const rt = this.albums.get(s.album!.albumId)!;
    const d = this.sessionData.get(s)!;
    const records = Array.isArray(h.records) ? (h.records as TripRecord[]) : [];
    const members = Array.isArray(h.members) ? h.members : [];
    const mr = mergeRecords(rt.state.records, records);
    const mc = mergeMembers(rt.state.members, members);
    for (const id of mr.newlyDeleted) void this.removeLocalFiles(rt, id);
    if (mr.changed || mc) {
      this.persist(rt.state.id);
      this.emit(rt.state.id);
      if (mr.changed) this.scheduleManifest(rt.state.id);
    }
    d.peerHaveThumbs = new Set(strings(h.haveThumbs));
    d.peerHaveFull = new Set(strings(h.haveFull));
    this.pull(s);
  }

  // ---------------------------------------------------------------- pulling

  private pullAlbum(albumId: string): void {
    for (const s of this.albumSessions(albumId)) this.pull(s);
  }

  /** Request every missing thumb this peer has, then missing full files one at a time. */
  private pull(s: Session): void {
    if (!this.running || s.state !== 'ready') return;
    const rt = this.albums.get(s.album!.albumId);
    const d = this.sessionData.get(s);
    if (!rt || !d) return;
    const albumId = rt.state.id;
    const live = Object.values(rt.state.records)
      .filter((r) => !r.deleted && recordKind(r) === 'photo')
      .sort((a, b) => b.createdAt - a.createdAt);

    for (const r of live) {
      if (rt.hidden.has(r.id)) continue;
      if (rt.haveThumbs.has(r.id) || !d.peerHaveThumbs.has(r.id)) continue;
      if (this.inflight.has(fileKey(albumId, 'thumb', r.id))) continue;
      this.request(s, 'thumb', r.id);
    }
    for (const k of d.outstanding) if (k.includes('|thumb|')) return;
    if (d.outstanding.size > 0) return;

    // Photos the user explicitly asked for first, then the rest (newest first).
    const wanted = live.filter((r) => this.wantsFull(rt, r.id)).sort((a, b) => Number(rt.forceFull.has(b.id)) - Number(rt.forceFull.has(a.id)));
    for (const r of wanted) {
      if (rt.haveFull.has(r.id) || !d.peerHaveFull.has(r.id)) continue;
      if (this.inflight.has(fileKey(albumId, 'full', r.id))) continue;
      this.request(s, 'full', r.id);
      return;
    }
  }

  private request(s: Session, kind: FileKind, id: string): void {
    const k = fileKey(s.album!.albumId, kind, id);
    this.inflight.set(k, s);
    this.sessionData.get(s)!.outstanding.add(k);
    void s.send({ t: 'want', kind, id });
    this.emit(s.album!.albumId);
  }

  private release(k: string): void {
    const owner = this.inflight.get(k);
    this.inflight.delete(k);
    if (owner) {
      const d = this.sessionData.get(owner);
      d?.outstanding.delete(k);
      const inc = d?.incoming.get(k);
      d?.incoming.delete(k);
      if (inc?.kind === 'full' && inc.flushed > 0) this.dropPart(inc);
    }
  }

  /** Deletes a half-downloaded file once its pending writes are done. */
  private dropPart(inc: Incoming): void {
    inc.chain = inc.chain.then(() => this.store.discardPart(inc.albumId, inc.kind, inc.id)).catch(() => {});
  }

  private async onFile(s: Session, h: Message['header'], chunk: Uint8Array): Promise<void> {
    const kind: FileKind = h.kind === 'full' ? 'full' : 'thumb';
    const id = String(h.id);
    const albumId = s.album!.albumId;
    const k = fileKey(albumId, kind, id);
    const d = this.sessionData.get(s);
    if (!d || this.inflight.get(k) !== s) return; // not requested from this peer

    // Everything up to the first await runs in message order.
    const inc: Incoming =
      d.incoming.get(k) ?? { albumId, kind, id, seq: 0, size: 0, chunks: [], buffered: 0, flushed: 0, chain: Promise.resolve(), failed: false };
    const max = kind === 'full' ? MAX_FILE_SIZE : MAX_THUMB_SIZE;
    if (h.seq !== inc.seq || inc.size + chunk.length > max) {
      this.log(`bad transfer of ${kind} ${id.slice(0, 8)}, dropping`);
      d.incoming.set(k, inc);
      this.release(k);
      this.peerHas(d, kind).delete(id);
      return this.pullAlbum(albumId);
    }
    inc.chunks.push(chunk.slice());
    inc.buffered += chunk.length;
    inc.size += chunk.length;
    const rtIn = this.albums.get(albumId);
    if (rtIn) rtIn.bytesIn += chunk.length;
    inc.seq++;
    d.incoming.set(k, inc);
    if (kind === 'full' && (inc.buffered >= FLUSH_BYTES || h.last)) {
      const data = concat(...inc.chunks);
      const at = inc.flushed;
      inc.chunks = [];
      inc.buffered = 0;
      inc.flushed += data.length;
      inc.chain = inc.chain
        .then(() => this.store.appendPart(albumId, kind, id, data, at))
        .catch((e) => {
          inc.failed = true;
          this.log(`writing ${id.slice(0, 8)} failed: ${e}`);
        });
    }
    if (!h.last) return;
    d.incoming.delete(k);

    const rt = this.albums.get(albumId);
    const rec = rt?.state.records[id];
    if (kind === 'full') {
      await inc.chain;
      const ok = !inc.failed && !!rt && !!rec && !rec.deleted;
      const hash = ok ? await this.store.hashPart(albumId, kind, id).catch(() => '') : '';
      if (!ok || hash !== id) {
        if (ok) this.log(`hash mismatch for ${id.slice(0, 8)} from ${s.label}`);
        await this.store.discardPart(albumId, kind, id).catch(() => {});
        this.release(k);
        if (!ok && (!rt || !rec || rec.deleted)) return;
        this.peerHas(d, kind).delete(id);
        return this.pullAlbum(albumId);
      }
    } else if (!rt || !rec || rec.deleted) {
      this.release(k);
      return;
    }
    try {
      if (kind === 'full') await this.store.commitPart(albumId, kind, id);
      else await this.store.writeFile(albumId, kind, id, concat(...inc.chunks));
      (kind === 'thumb' ? rt!.haveThumbs : rt!.haveFull).add(id);
      if (kind === 'full') rt!.forceFull.delete(id);
      // The user may have removed or hidden this photo while it was downloading.
      if (rt!.hidden.has(id) || (kind === 'full' && rt!.skipFull.has(id))) {
        (kind === 'thumb' ? rt!.haveThumbs : rt!.haveFull).delete(id);
        await this.store.deleteFile(albumId, kind, id).catch(() => {});
      }
    } catch (e) {
      this.log(`write failed: ${e}`);
    }
    this.release(k);
    // A deletion may have arrived while writing.
    if (rt!.state.records[id]?.deleted) await this.removeLocalFiles(rt!, id);
    this.scheduleManifest(albumId);
    this.emit(albumId);
    this.pullAlbum(albumId);
  }

  private onNoFile(s: Session, h: Message['header']): void {
    const kind = h.kind === 'full' ? 'full' : 'thumb';
    const id = String(h.id);
    const k = fileKey(s.album!.albumId, kind, id);
    if (this.inflight.get(k) !== s) return;
    this.release(k);
    this.peerHas(this.sessionData.get(s)!, kind).delete(id);
    this.pullAlbum(s.album!.albumId);
    this.emit(s.album!.albumId);
  }

  // ---------------------------------------------------------------- serving

  private onWant(s: Session, h: Message['header']): void {
    const d = this.sessionData.get(s)!;
    const kind: FileKind = h.kind === 'full' ? 'full' : 'thumb';
    const id = String(h.id);
    if (d.serveQueue.length > 10000) return;
    if (d.serveQueue.some((w) => w.kind === kind && w.id === id)) return;
    d.serveQueue.push({ kind, id });
    if (!d.serving) void this.serveLoop(s, d);
  }

  private async serveLoop(s: Session, d: SessionData): Promise<void> {
    d.serving = true;
    const albumId = s.album!.albumId;
    this.emit(albumId);
    try {
      while (d.serveQueue.length > 0 && s.state === 'ready') {
        const { kind, id } = d.serveQueue.shift()!;
        const rt = this.albums.get(albumId);
        const rec = rt?.state.records[id];
        const have = rt && (kind === 'thumb' ? rt.haveThumbs : rt.haveFull).has(id);
        const size = rec && !rec.deleted && have ? await this.store.fileSize(albumId, kind, id).catch(() => null) : null;
        if (!size) {
          await s.send({ t: 'nofile', kind, id });
          continue;
        }
        // Read a block at a time from storage and send it in chunks; never the whole file in memory.
        let seq = 0;
        let off = 0;
        let gone = false;
        while (off < size && s.state === 'ready') {
          const block = await this.store.readChunk(albumId, kind, id, off, Math.min(READ_BLOCK, size - off)).catch(() => null);
          if (!block || block.length === 0) {
            gone = true; // removed or deleted mid-send
            break;
          }
          for (let i = 0; i < block.length && s.state === 'ready'; i += CHUNK_SIZE) {
            const part = block.subarray(i, Math.min(i + CHUNK_SIZE, block.length));
            const last = off + i + part.length >= size;
            await s.send({ t: 'file', kind, id, seq, last }, part);
            seq++;
          }
          off += block.length;
        }
        if (gone && s.state === 'ready') await s.send({ t: 'nofile', kind, id });
      }
    } finally {
      d.serving = false;
      this.emit(albumId);
    }
  }

  // ---------------------------------------------------------------- helpers

  private async addRuntime(st: AlbumState): Promise<void> {
    const key = fromBase64(st.key);
    const [thumbs, full] = await Promise.all([
      this.store.listFiles(st.id, 'thumb'),
      this.store.listFiles(st.id, 'full'),
    ]);
    this.albums.set(st.id, {
      state: st,
      info: { albumId: st.id, key, tag: albumTag(key) },
      haveThumbs: new Set(thumbs.filter((id) => st.records[id] && !st.records[id].deleted)),
      haveFull: new Set(full.filter((id) => st.records[id] && !st.records[id].deleted)),
      skipFull: new Set(st.local?.skipFull ?? []),
      hidden: new Set(st.local?.hidden ?? []),
      forceFull: new Set(),
      bytesIn: 0,
      games: new GameLog(Array.isArray(st.games) ? st.games : []),
    });
    st.games = this.albums.get(st.id)!.games.all();
  }

  private async removeLocalFiles(rt: AlbumRuntime, id: string): Promise<void> {
    const albumId = rt.state.id;
    rt.haveThumbs.delete(id);
    rt.haveFull.delete(id);
    this.release(fileKey(albumId, 'thumb', id));
    this.release(fileKey(albumId, 'full', id));
    await Promise.all([
      this.store.deleteFile(albumId, 'thumb', id).catch(() => {}),
      this.store.deleteFile(albumId, 'full', id).catch(() => {}),
    ]);
  }

  private touchSelf(): void {
    const now = Date.now();
    for (const rt of this.albums.values()) {
      mergeMembers(rt.state.members, [this.selfMember(now)]);
    }
  }

  private async republish(): Promise<void> {
    if (!this.running) return;
    const tags = [...this.albums.values()].filter((r) => !r.state.local?.disconnected).map((r) => r.info.tag);
    try {
      await this.discovery.publish({ deviceId: this.identity.deviceId, port: this.port, tags });
      this.log(`advertising port ${this.port} with ${tags.length} album tag(s)`);
    } catch (e) {
      this.log(`publish failed: ${e}`);
    }
  }

  private albumSessions(albumId: string): Session[] {
    const out: Session[] = [];
    for (const [k, s] of this.sessions) if (k.endsWith(`|${albumId}`)) out.push(s);
    return out;
  }

  private peerHas(d: SessionData, kind: FileKind): Set<string> {
    return kind === 'thumb' ? d.peerHaveThumbs : d.peerHaveFull;
  }

  private newSessionData(dialKey: string | null): SessionData {
    return {
      dialKey,
      peerHaveThumbs: new Set(),
      peerHaveFull: new Set(),
      outstanding: new Set(),
      incoming: new Map(),
      serveQueue: [],
      serving: false,
    };
  }

  private requireAlbum(albumId: string): AlbumRuntime {
    const rt = this.albums.get(albumId);
    if (!rt) throw new Error(`unknown album ${albumId}`);
    return rt;
  }

  private persist(albumId: string): void {
    const rt = this.albums.get(albumId);
    if (rt) this.store.saveAlbum(rt.state);
  }

  private emit(albumId: string | null): void {
    for (const fn of this.listeners) {
      try {
        fn(albumId);
      } catch (e) {
        this.log(`listener error: ${e}`);
      }
    }
  }
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}
