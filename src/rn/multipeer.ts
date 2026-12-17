import { Multipeer, MultipeerState } from '../../modules/tripmesh-native';
import { Advertisement, Discovery, fromBase64, PeerInfo, PeerLink, toBase64 } from '../core';
import { diag } from './diagnostics';
import { buildPeerInfo, parsePeerTags } from './txt';

type MultipeerModule = NonNullable<typeof Multipeer>;

const CONNECT_TIMEOUT_MS = 20_000;
/** If the peer that should invite (smaller id) hasn't after this long, invite anyway. */
const INVITE_FALLBACK_MS = 20_000;
/** Multipeer discovery info is small (~400 bytes), so cap the tags we advertise. */
const MAX_TAGS = 16;

/**
 * MultipeerConnectivity as a PeerLink: one MCSession per nearby iPhone, carrying
 * MuxTransport's virtual connections. Peers are named by deviceId.
 */
export class MultipeerLink implements PeerLink {
  myId = '';
  private states = new Map<string, MultipeerState>();
  private everConnected = new Set<string>();
  private foundAt = new Map<string, number>();
  private waiters = new Map<string, (() => void)[]>();
  private msgCbs: ((peer: string, data: Uint8Array) => void)[] = [];
  private discCbs: ((peer: string) => void)[] = [];
  readonly peerFoundCbs: ((peer: string, info: Record<string, string>) => void)[] = [];
  readonly peerLostCbs: ((peer: string) => void)[] = [];

  constructor(private mod: MultipeerModule) {
    mod.addListener('onPeerFound', ({ peer, info }) => {
      if (!this.foundAt.has(peer)) this.foundAt.set(peer, Date.now());
      this.peerFoundCbs.forEach((cb) => cb(peer, info ?? {}));
    });
    mod.addListener('onPeerLost', ({ peer }) => {
      this.foundAt.delete(peer);
      this.peerLostCbs.forEach((cb) => cb(peer));
    });
    mod.addListener('onPeerState', ({ peer, state }) => this.onState(peer, state));
    mod.addListener('onData', ({ peer, data }) => {
      let bytes: Uint8Array;
      try {
        bytes = fromBase64(data);
      } catch {
        return;
      }
      this.msgCbs.forEach((cb) => cb(peer, bytes));
    });
    mod.addListener('onError', ({ message }) => diag.log(`multipeer: ${message}`));
  }

  async ensureConnected(peer: string): Promise<void> {
    if (this.mod.state(peer) === 'connected') return;
    // Both sides inviting at once confuses MultipeerConnectivity, so the smaller id invites.
    const waited = Date.now() - (this.foundAt.get(peer) ?? Date.now());
    const shouldInvite = this.myId < peer || waited > INVITE_FALLBACK_MS;
    if (shouldInvite && this.states.get(peer) !== 'connecting') {
      this.mod.invite(peer); // throws if the peer isn't nearby any more
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        remove();
        reject(new Error('multipeer connect timeout'));
      }, CONNECT_TIMEOUT_MS);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      const list = this.waiters.get(peer) ?? [];
      list.push(done);
      this.waiters.set(peer, list);
      const remove = () => {
        const l = this.waiters.get(peer);
        if (l) this.waiters.set(peer, l.filter((f) => f !== done));
      };
    });
  }

  send(peer: string, data: Uint8Array): void {
    this.mod.send(peer, toBase64(data));
  }

  onMessage(cb: (peer: string, data: Uint8Array) => void): void {
    this.msgCbs.push(cb);
  }

  onDisconnected(cb: (peer: string) => void): void {
    this.discCbs.push(cb);
  }

  private onState(peer: string, state: MultipeerState): void {
    this.states.set(peer, state);
    if (state === 'connected') {
      this.everConnected.add(peer);
      diag.log(`multipeer: linked with ${peer.slice(0, 6)}`);
      const list = this.waiters.get(peer) ?? [];
      this.waiters.delete(peer);
      list.forEach((f) => f());
    } else if (state === 'notConnected' && this.everConnected.delete(peer)) {
      diag.log(`multipeer: link to ${peer.slice(0, 6)} dropped`);
      this.discCbs.forEach((cb) => cb(peer));
    }
  }
}

/** Finds nearby iPhones through MultipeerConnectivity (works without any Wi-Fi network). */
export class MultipeerDiscovery implements Discovery {
  private running = false;
  private peerCbs: ((p: PeerInfo) => void)[] = [];
  private lostCbs: ((id: string) => void)[] = [];

  constructor(
    private mod: MultipeerModule,
    private link: MultipeerLink,
  ) {
    link.peerFoundCbs.push((peer, info) => {
      if (!this.running) return;
      const deviceId = String(info.d ?? peer);
      this.peerCbs.forEach((cb) => cb({ deviceId, host: peer, port: 0, tags: parsePeerTags(info) }));
    });
    link.peerLostCbs.push((peer) => this.lostCbs.forEach((cb) => cb(peer)));
  }

  async publish(ad: Advertisement): Promise<void> {
    this.link.myId = ad.deviceId;
    this.mod.start(ad.deviceId, buildPeerInfo(ad.deviceId, ad.tags, MAX_TAGS));
    if (!this.running) diag.log('multipeer: advertising and browsing');
    this.running = true;
  }

  onPeer(cb: (p: PeerInfo) => void): void {
    this.peerCbs.push(cb);
  }

  onPeerLost(cb: (id: string) => void): void {
    this.lostCbs.push(cb);
  }

  async stop(): Promise<void> {
    this.running = false;
    this.mod.stop();
  }
}
