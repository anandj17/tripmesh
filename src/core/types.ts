export type FileKind = 'thumb' | 'full';

/**
 * Kinds of things a trip holds. Records of kinds this build doesn't know (from newer
 * versions) are still stored and relayed, just not shown, so new features spread safely.
 */
export type RecordKind = 'photo' | 'expense' | 'settlement';

/** Money is always an integer number of minor units (cents, paise). */
export interface ExpenseData {
  title: string;
  amount: number;
  /** ISO 4217 code, e.g. INR, USD */
  currency: string;
  paidBy: string;
  /** deviceId -> share in minor units; shares sum to amount */
  split: Record<string, number>;
  splitMode: 'equal' | 'exact' | 'percent';
  /** splitMode 'percent': deviceId -> basis points (100% = 10000), summing to 10000; kept so edits show what was typed */
  percents?: Record<string, number>;
  /** when it happened (ms) */
  date: number;
  /** id of the expense this one edits (that one is tombstoned) */
  replaces?: string;
}

export interface SettlementData {
  from: string;
  to: string;
  amount: number;
  currency: string;
  date: number;
}

export interface TripRecord {
  /** photos: sha256 hex of the full file; other kinds: 32 random bytes, hex */
  id: string;
  /** absent = 'photo' (records from before kinds existed) */
  kind?: RecordKind | string;
  author: string;
  authorName: string;
  createdAt: number;
  deleted: boolean;
  /** photo */
  width?: number;
  height?: number;
  /** photo: full-size file bytes (for progress and storage estimates) */
  size?: number;
  /** photo: 'video' for a video clip (the full file is an MP4, the thumb a JPEG frame); absent = still photo */
  media?: 'video';
  /** video: length in seconds */
  duration?: number;
  expense?: ExpenseData;
  settlement?: SettlementData;
}

/** @deprecated use TripRecord */
export type PhotoRecord = TripRecord;

export const recordKind = (r: TripRecord): string => r.kind ?? 'photo';

export type Platform = 'ios' | 'android';

export interface Member {
  deviceId: string;
  name: string;
  lastSeen: number;
  /** Which kind of phone, so the app can suggest how to connect. */
  platform?: Platform;
  /** This member's background/nearby settings, shared so the group knows what to expect. */
  caps?: MemberCaps;
  /**
   * When the member last changed their own name/settings, by their own clock. Only the
   * member sets it, so profile details order correctly even when other phones (which also
   * write `lastSeen`) have clocks that run ahead. Absent from older app versions.
   */
  profileAt?: number;
}

export interface MemberCaps {
  /** Android: keeps syncing in the background (foreground service). */
  bgSync?: boolean;
  /** Broadcasts a Bluetooth "I'm nearby" beacon to trip members. */
  beacon?: boolean;
  /** Gets a notification when a trip member is nearby. */
  alerts?: boolean;
}

/** Per-phone choices about a trip. Stored locally, never synced. */
export interface LocalTripPrefs {
  /** Download full-size photos automatically (default true). */
  autoFull?: boolean;
  /** Photos whose full-size copy this phone removed and doesn't want back automatically. */
  skipFull?: string[];
  /** Photos hidden on this phone (no files kept at all). */
  hidden?: string[];
  /** No "member nearby" notifications for this trip. */
  muteNearby?: boolean;
  /** The user disconnected this trip: no syncing with anyone until they reconnect. */
  disconnected?: boolean;
}

export interface AlbumState {
  id: string;
  name: string;
  /** base64 of the 32-byte album key */
  key: string;
  createdAt: number;
  records: Record<string, PhotoRecord>;
  members: Record<string, Member>;
  /** This phone's own storage choices for the trip (not synced). */
  local?: LocalTripPrefs;
  /** Recent group-game events (see core/games). Sent only to live sessions, never in manifests. */
  games?: import('./games/log').GameEvent[];
}

export interface Identity {
  deviceId: string;
  name: string;
  platform?: Platform;
  caps?: MemberCaps;
}

/** Persistence. Implementations may debounce saveAlbum. */
export interface Store {
  loadAlbums(): Promise<AlbumState[]>;
  saveAlbum(state: AlbumState): void;
  /** Ids of the files of this kind present for the album. */
  listFiles(albumId: string, kind: FileKind): Promise<string[]>;
  readFile(albumId: string, kind: FileKind, id: string): Promise<Uint8Array | null>;
  writeFile(albumId: string, kind: FileKind, id: string, data: Uint8Array): Promise<void>;
  deleteFile(albumId: string, kind: FileKind, id: string): Promise<void>;
  // Streaming, so big files (original-quality videos) never sit in memory whole.
  /** Size in bytes of a stored file, or null if it isn't here. */
  fileSize(albumId: string, kind: FileKind, id: string): Promise<number | null>;
  /** Up to `length` bytes from `offset` (fewer at the end), or null if the file isn't here. */
  readChunk(albumId: string, kind: FileKind, id: string, offset: number, length: number): Promise<Uint8Array | null>;
  /** Writes part of a download at `offset`; offset 0 starts the part over. */
  appendPart(albumId: string, kind: FileKind, id: string, data: Uint8Array, offset: number): Promise<void>;
  /** sha256 (hex) of the part downloaded so far. */
  hashPart(albumId: string, kind: FileKind, id: string): Promise<string>;
  /** Turns a finished part into the stored file. */
  commitPart(albumId: string, kind: FileKind, id: string): Promise<void>;
  /** Throws away a part (download dropped or bad). */
  discardPart(albumId: string, kind: FileKind, id: string): Promise<void>;
  /** Stores a file already on this phone (moved or copied in) under this id. The app's store has it; tests may not. */
  importFile?(albumId: string, kind: FileKind, id: string, uri: string): Promise<void>;
  /** Bytes used by the album's files on this phone. */
  usage(albumId: string): Promise<{ thumbBytes: number; fullBytes: number }>;
  /** Removes everything stored for the album. */
  deleteAlbum(albumId: string): Promise<void>;
}

/** A bidirectional byte stream (one TCP connection). */
export interface Socket {
  /** Resolves once the data has been handed to the OS (flow control). */
  send(data: Uint8Array): Promise<void>;
  onData(cb: (data: Uint8Array) => void): void;
  onClose(cb: () => void): void;
  close(): void;
  /** Transport that carried this connection ('tcp', 'mpc'); set by CompositeTransport. */
  via?: string;
}

export interface Transport {
  /** Starts a server; resolves with the port it listens on. */
  listen(onConnection: (socket: Socket) => void): Promise<number>;
  connect(peer: PeerInfo): Promise<Socket>;
  stopListening(): Promise<void>;
}

export interface PeerInfo {
  deviceId: string;
  /** IP address for TCP; the link-level peer name for message-link transports. */
  host: string;
  port: number;
  tags: string[];
  /** Which transport reaches this peer. Defaults to 'tcp'. */
  via?: string;
}

export interface Advertisement {
  deviceId: string;
  port: number;
  tags: string[];
}

export interface Discovery {
  /** Starts advertising (or updates an existing advertisement) and browsing. */
  publish(ad: Advertisement): Promise<void>;
  onPeer(cb: (peer: PeerInfo) => void): void;
  onPeerLost(cb: (deviceId: string, via?: string) => void): void;
  stop(): Promise<void>;
  /**
   * Optional: tear down and restart browsing/advertising (e.g. after the phone changed
   * networks, when OS-level browsers can go quiet). Resolves to the `via` names it
   * restarted, whose previously found peers the caller should forget.
   */
  restart?(): Promise<string[]>;
}

export interface Logger {
  (msg: string): void;
}
