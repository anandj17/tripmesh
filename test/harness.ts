import net from 'node:net';
import { randomBytes } from 'node:crypto';
import {
  Advertisement,
  CompositeDiscovery,
  CompositeTransport,
  MuxTransport,
  PeerLink,
  AlbumState,
  Discovery,
  FileKind,
  PeerInfo,
  sha256Hex,
  Socket,
  Store,
  SyncEngine,
  Transport,
} from '../src/core';

// ------------------------------------------------------------------ store

export class MemoryStore implements Store {
  albums = new Map<string, string>();
  files = new Map<string, Uint8Array>();

  async loadAlbums(): Promise<AlbumState[]> {
    return [...this.albums.values()].map((s) => JSON.parse(s));
  }
  saveAlbum(state: AlbumState): void {
    this.albums.set(state.id, JSON.stringify(state));
  }
  async listFiles(albumId: string, kind: FileKind): Promise<string[]> {
    const prefix = `${albumId}/${kind}/`;
    return [...this.files.keys()].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
  }
  async readFile(albumId: string, kind: FileKind, id: string): Promise<Uint8Array | null> {
    return this.files.get(`${albumId}/${kind}/${id}`) ?? null;
  }
  async writeFile(albumId: string, kind: FileKind, id: string, data: Uint8Array): Promise<void> {
    this.files.set(`${albumId}/${kind}/${id}`, data.slice());
  }
  async deleteFile(albumId: string, kind: FileKind, id: string): Promise<void> {
    this.files.delete(`${albumId}/${kind}/${id}`);
  }
  parts = new Map<string, Uint8Array>();
  async fileSize(albumId: string, kind: FileKind, id: string): Promise<number | null> {
    return this.files.get(`${albumId}/${kind}/${id}`)?.length ?? null;
  }
  async readChunk(albumId: string, kind: FileKind, id: string, offset: number, length: number): Promise<Uint8Array | null> {
    const f = this.files.get(`${albumId}/${kind}/${id}`);
    return f ? f.slice(offset, offset + length) : null;
  }
  async appendPart(albumId: string, kind: FileKind, id: string, data: Uint8Array, offset: number): Promise<void> {
    const k = `${albumId}/${kind}/${id}`;
    const cur = offset === 0 ? new Uint8Array(0) : (this.parts.get(k) ?? new Uint8Array(0));
    if (cur.length !== offset) throw new Error(`part ${id.slice(0, 8)} has ${cur.length} bytes, asked to write at ${offset}`);
    const next = new Uint8Array(offset + data.length);
    next.set(cur);
    next.set(data, offset);
    this.parts.set(k, next);
  }
  async hashPart(albumId: string, kind: FileKind, id: string): Promise<string> {
    return sha256Hex(this.parts.get(`${albumId}/${kind}/${id}`) ?? new Uint8Array(0));
  }
  async commitPart(albumId: string, kind: FileKind, id: string): Promise<void> {
    const k = `${albumId}/${kind}/${id}`;
    const p = this.parts.get(k);
    if (!p) throw new Error('no part');
    this.files.set(k, p);
    this.parts.delete(k);
  }
  async discardPart(albumId: string, kind: FileKind, id: string): Promise<void> {
    this.parts.delete(`${albumId}/${kind}/${id}`);
  }
  async usage(albumId: string): Promise<{ thumbBytes: number; fullBytes: number }> {
    let thumbBytes = 0;
    let fullBytes = 0;
    for (const [k, v] of this.files) {
      if (k.startsWith(`${albumId}/thumb/`)) thumbBytes += v.length;
      if (k.startsWith(`${albumId}/full/`)) fullBytes += v.length;
    }
    return { thumbBytes, fullBytes };
  }
  async deleteAlbum(albumId: string): Promise<void> {
    this.albums.delete(albumId);
    for (const k of [...this.files.keys()]) if (k.startsWith(`${albumId}/`)) this.files.delete(k);
  }
  file(albumId: string, kind: FileKind, id: string): Uint8Array | undefined {
    return this.files.get(`${albumId}/${kind}/${id}`);
  }
}

// ------------------------------------------------------------------ transport

export function wrapNetSocket(sock: net.Socket): Socket {
  return {
    send: (data) =>
      new Promise((resolve, reject) => {
        if (sock.destroyed) return reject(new Error('socket destroyed'));
        sock.write(data, (err) => (err ? reject(err) : resolve()));
      }),
    onData: (cb) => sock.on('data', (b: Buffer) => cb(new Uint8Array(b.buffer, b.byteOffset, b.length))),
    onClose: (cb) => sock.on('close', () => cb()),
    close: () => sock.destroy(),
  };
}

export class NodeTransport implements Transport {
  private server: net.Server | null = null;
  private accepted = new Set<net.Socket>();

  listen(onConnection: (s: Socket) => void): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = net.createServer((sock) => {
        sock.on('error', () => {});
        this.accepted.add(sock);
        sock.on('close', () => this.accepted.delete(sock));
        onConnection(wrapNetSocket(sock));
      });
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        this.server = server;
        resolve((server.address() as net.AddressInfo).port);
      });
    });
  }

  connect(peer: PeerInfo): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const sock = net.connect(peer.port, peer.host);
      sock.once('connect', () => {
        sock.removeListener('error', reject);
        sock.on('error', () => {});
        resolve(wrapNetSocket(sock));
      });
      sock.once('error', reject);
    });
  }

  stopListening(): Promise<void> {
    for (const s of this.accepted) s.destroy();
    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => resolve());
      this.server = null;
    });
  }
}

// ------------------------------------------------------------------ discovery

/** Simulates one Wi-Fi network: every published device sees every other one. */
export class FakeNetwork {
  /** For message-link networks the peer's "host" is its link name (= deviceId), not an IP. */
  constructor(private kind: 'ip' | 'link' = 'ip') {}

  private nodes = new Map<string, { ad: Advertisement; d: FakeDiscovery }>();
  private members = new Set<FakeDiscovery>();

  join(d: FakeDiscovery): void {
    this.members.add(d);
  }

  publish(d: FakeDiscovery, ad: Advertisement): void {
    this.nodes.set(ad.deviceId, { ad, d });
    const info = this.toPeer(ad);
    for (const other of this.members) if (other !== d && other.active) other.deliver(info);
    for (const n of this.nodes.values()) if (n.d !== d) d.deliver(this.toPeer(n.ad));
  }

  unpublish(d: FakeDiscovery): void {
    for (const [id, n] of this.nodes) {
      if (n.d !== d) continue;
      this.nodes.delete(id);
      for (const other of this.members) if (other !== d) other.deliverLost(id);
    }
  }

  private toPeer(ad: Advertisement): PeerInfo {
    const host = this.kind === 'ip' ? '127.0.0.1' : ad.deviceId;
    return { deviceId: ad.deviceId, host, port: this.kind === 'ip' ? ad.port : 0, tags: [...ad.tags] };
  }
}

export class FakeDiscovery implements Discovery {
  active = false;
  /** Simulates a browser that went quiet after a network change: hears nobody until restarted. */
  deaf = false;
  private lastAd: Advertisement | null = null;
  private peerCbs: ((p: PeerInfo) => void)[] = [];
  private lostCbs: ((id: string) => void)[] = [];

  constructor(private net: FakeNetwork) {
    net.join(this);
  }
  async publish(ad: Advertisement): Promise<void> {
    this.active = true;
    this.lastAd = ad;
    this.net.publish(this, ad);
  }
  async restart(): Promise<string[]> {
    await this.stop();
    this.deaf = false;
    if (this.lastAd) await this.publish(this.lastAd);
    return ['tcp'];
  }
  onPeer(cb: (p: PeerInfo) => void): void {
    this.peerCbs.push(cb);
  }
  onPeerLost(cb: (id: string) => void): void {
    this.lostCbs.push(cb);
  }
  async stop(): Promise<void> {
    this.active = false;
    this.net.unpublish(this);
  }
  deliver(p: PeerInfo): void {
    if (!this.active || this.deaf) return;
    setTimeout(() => this.peerCbs.forEach((cb) => cb(p)), 0);
  }
  deliverLost(id: string): void {
    setTimeout(() => this.lostCbs.forEach((cb) => cb(id)), 0);
  }
}

// ------------------------------------------------------------------ message links

/**
 * Simulates MultipeerConnectivity: named peers exchange ordered, reliable messages.
 * Links exist only between peers that are both "in range".
 */
export class FakeLinkHub {
  private nodes = new Map<string, FakeLink>();

  link(name: string): FakeLink {
    const l = new FakeLink(name, this);
    this.nodes.set(name, l);
    return l;
  }
  get(name: string): FakeLink | undefined {
    const n = this.nodes.get(name);
    return n && n.inRange ? n : undefined;
  }
  /** Takes a device out of range: every link to it drops. */
  leave(name: string): void {
    const me = this.nodes.get(name);
    if (!me) return;
    me.inRange = false;
    for (const other of this.nodes.values()) if (other !== me) other.drop(name);
    for (const other of this.nodes.values()) if (other !== me) me.drop(other.name);
  }
  enter(name: string): void {
    const me = this.nodes.get(name);
    if (me) me.inRange = true;
  }
}

export class FakeLink implements PeerLink {
  inRange = true;
  private connected = new Set<string>();
  private msgCbs: ((peer: string, d: Uint8Array) => void)[] = [];
  private discCbs: ((peer: string) => void)[] = [];

  constructor(readonly name: string, private hub: FakeLinkHub) {}

  async ensureConnected(peer: string): Promise<void> {
    const other = this.hub.get(peer);
    if (!this.inRange || !other) throw new Error(`peer ${peer} not in range`);
    this.connected.add(peer);
    other.connected.add(this.name);
  }
  send(peer: string, data: Uint8Array): void {
    const other = this.hub.get(peer);
    if (!this.connected.has(peer) || !other) throw new Error('not connected');
    const copy = data.slice();
    setTimeout(() => other.msgCbs.forEach((cb) => cb(this.name, copy)), 0);
  }
  onMessage(cb: (peer: string, d: Uint8Array) => void): void {
    this.msgCbs.push(cb);
  }
  onDisconnected(cb: (peer: string) => void): void {
    this.discCbs.push(cb);
  }
  drop(peer: string): void {
    if (!this.connected.delete(peer)) return;
    this.discCbs.forEach((cb) => cb(peer));
  }
}

// ------------------------------------------------------------------ devices

export interface Device {
  name: string;
  engine: SyncEngine;
  store: MemoryStore;
}

let counter = 0;

/** deviceId can be forced so tests can control which id is "smaller". */
export async function makeDevice(
  network: FakeNetwork,
  name: string,
  deviceId?: string,
  platform?: 'ios' | 'android',
  extra: { oneActiveTrip?: boolean; store?: MemoryStore } = {},
): Promise<Device> {
  const store = extra.store ?? new MemoryStore();
  const id = deviceId ?? `${(++counter).toString(16).padStart(2, '0')}${randomBytes(15).toString('hex')}`;
  const engine = new SyncEngine({
    oneActiveTrip: extra.oneActiveTrip,
    identity: { deviceId: id, name, platform },
    store,
    transport: new NodeTransport(),
    discovery: new FakeDiscovery(network),
    retryMs: 400,
    manifestDebounceMs: 30,
    log: process.env.DEBUG ? (m) => console.log(`[${name}] ${m}`) : undefined,
  });
  await engine.init();
  return { name, engine, store };
}

/**
 * A device with any mix of transports: `tcp` (a Wi-Fi network) and/or `link`
 * (a Multipeer-style message link plus its own discovery network).
 */
export async function makeMixedDevice(
  name: string,
  opts: { tcp?: FakeNetwork; link?: { net: FakeNetwork; hub: FakeLinkHub } },
): Promise<Device> {
  const store = new MemoryStore();
  const id = `${(++counter).toString(16).padStart(2, '0')}${randomBytes(15).toString('hex')}`;
  const transports: Record<string, Transport> = {};
  const discoveries: Record<string, Discovery> = {};
  if (opts.tcp) {
    transports.tcp = new NodeTransport();
    discoveries.tcp = new FakeDiscovery(opts.tcp);
  }
  if (opts.link) {
    transports.mpc = new MuxTransport(opts.link.hub.link(id));
    discoveries.mpc = new FakeDiscovery(opts.link.net);
  }
  const log = process.env.DEBUG ? (m: string) => console.log(`[${name}] ${m}`) : undefined;
  const engine = new SyncEngine({
    identity: { deviceId: id, name },
    store,
    transport: new CompositeTransport(transports, log),
    discovery: new CompositeDiscovery(discoveries, log),
    retryMs: 400,
    manifestDebounceMs: 30,
    log,
  });
  await engine.init();
  return { name, engine, store };
}

export function fakePhoto(size: number) {
  return {
    full: new Uint8Array(randomBytes(size)),
    thumb: new Uint8Array(randomBytes(4000)),
    width: 4000,
    height: 3000,
  };
}

export async function waitFor(cond: () => boolean, what: string, timeoutMs = 10000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for: ${what}`);
    await sleep(20);
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
