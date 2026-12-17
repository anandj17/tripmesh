import { concat, fromBase64, toBase64 } from './bytes';
import { deriveSessionKey, HANDSHAKE_NONCE_LEN, open, randomBytes, seal } from './crypto';
import {
  decodeMessage,
  encodeFrame,
  encodeMessage,
  FRAME_PLAIN,
  FRAME_SEALED,
  FrameDecoder,
  Message,
} from './framing';
import type { Logger, Socket } from './types';

/**
 * v2: records have kinds (photo, expense, settlement, …).
 * v3: renamed to TripMesh (new session-key label and service names).
 */
export const PROTOCOL_VERSION = 3;
const HANDSHAKE_TIMEOUT_MS = 10_000;
const PING_INTERVAL_MS = 15_000;
const IDLE_TIMEOUT_MS = 45_000;

export interface AlbumKeyInfo {
  albumId: string;
  key: Uint8Array;
  tag: string;
}

export interface SessionHooks {
  myId: string;
  myName: () => string;
  myPlatform: () => string | undefined;
  myCaps: () => Record<string, boolean> | undefined;
  findByTag(tag: string): AlbumKeyInfo | null;
  onReady(s: Session): void;
  onMessage(s: Session, msg: Message): void;
  onClose(s: Session): void;
  log: Logger;
}

type State = 'hello' | 'keyed' | 'ready' | 'closed';

let nextSessionNo = 1;

/**
 * One encrypted connection about one album.
 *
 * Handshake: client -> HELLO {v, tag, from, nonce} (plaintext)
 *            server -> HELLO_ACK {from, nonce} (plaintext)
 *            both   -> sealed `hi` {name}; a decryption failure means a wrong key.
 */
export class Session {
  readonly no = nextSessionNo++;
  state: State = 'hello';
  /** Why the session closed (for user-facing warnings). */
  closeReason: string | null = null;
  /** True once the handshake completed. */
  everReady = false;
  private draining = false;
  peerId: string | null;
  peerName = '';
  peerPlatform: 'ios' | 'android' | undefined;
  peerCaps: Record<string, unknown> | undefined;
  album: AlbumKeyInfo | null;

  private key: Uint8Array | null = null;
  private myNonce = randomBytes(HANDSHAKE_NONCE_LEN);
  private decoder = new FrameDecoder();
  private lastRecv = Date.now();
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private socket: Socket,
    private hooks: SessionHooks,
    readonly outbound: boolean,
    target?: { album: AlbumKeyInfo; peerId: string },
  ) {
    this.album = target?.album ?? null;
    this.peerId = target?.peerId ?? null;
    socket.onData((d) => this.onData(d));
    socket.onClose(() => this.close('socket closed'));
  }

  /** The device that opened the TCP connection. */
  get initiator(): string | null {
    return this.outbound ? this.hooks.myId : this.peerId;
  }

  /** 'tcp' (Wi-Fi) or 'mpc' (iPhone peer-to-peer). */
  get via(): string {
    return this.socket.via ?? 'tcp';
  }

  get label(): string {
    return `#${this.no}${this.outbound ? '>' : '<'}${(this.peerId ?? '?').slice(0, 6)}`;
  }

  start(): void {
    this.handshakeTimer = setTimeout(() => {
      if (this.state !== 'ready') this.close('handshake timeout');
    }, HANDSHAKE_TIMEOUT_MS);
    if (this.outbound) {
      this.sendPlain({
        t: 'hello',
        v: PROTOCOL_VERSION,
        tag: this.album!.tag,
        from: this.hooks.myId,
        nonce: toBase64(this.myNonce),
      });
    }
  }

  send(header: Message['header'], payload?: Uint8Array): Promise<void> {
    if (this.state === 'closed' || !this.key) return Promise.resolve();
    const body = concat(new Uint8Array([FRAME_SEALED]), seal(this.key, encodeMessage(header, payload)));
    return this.socket.send(encodeFrame(body)).catch(() => this.close('send failed'));
  }

  close(reason: string): void {
    if (this.state === 'closed') return;
    this.hooks.log(`session ${this.label} closed: ${reason}`);
    this.state = 'closed';
    this.closeReason = reason;
    if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    try {
      this.socket.close();
    } catch {
      // already closed
    }
    this.hooks.onClose(this);
  }

  private sendPlain(header: Message['header']): void {
    const body = concat(new Uint8Array([FRAME_PLAIN]), encodeMessage(header));
    this.socket.send(encodeFrame(body)).catch(() => this.close('send failed'));
  }

  private onData(data: Uint8Array): void {
    if (this.state === 'closed' || this.draining) return;
    this.lastRecv = Date.now();
    let frames: Uint8Array[];
    try {
      frames = this.decoder.push(data);
    } catch (e) {
      return this.close(String(e));
    }
    for (const f of frames) {
      if ((this.state as State) === 'closed' || this.draining) return; // a previous frame may have closed us
      try {
        this.onFrame(f);
      } catch (e) {
        return this.close(`bad frame: ${e}`);
      }
    }
  }

  private onFrame(frame: Uint8Array): void {
    if (frame.length < 1) throw new Error('empty frame');
    const kind = frame[0];
    const body = frame.subarray(1);

    if (kind === FRAME_PLAIN) {
      if (this.state !== 'hello') throw new Error('plaintext after handshake');
      const { header } = decodeMessage(body);
      if (this.outbound) this.onHelloAck(header);
      else this.onHello(header);
      return;
    }

    if (kind !== FRAME_SEALED || !this.key) throw new Error('unexpected sealed frame');
    let plain: Uint8Array;
    try {
      plain = open(this.key, body);
    } catch {
      return this.close('decryption failed (wrong album key)');
    }
    const msg = decodeMessage(plain);
    if (this.state === 'keyed') {
      if (msg.header.t !== 'hi') throw new Error('expected hi');
      this.peerName = String(msg.header.name ?? '').slice(0, 64);
      const pf = msg.header.platform;
      this.peerPlatform = pf === 'ios' || pf === 'android' ? pf : undefined;
      const caps = msg.header.caps;
      this.peerCaps = caps && typeof caps === 'object' ? (caps as Record<string, unknown>) : undefined;
      this.state = 'ready';
      this.everReady = true;
      if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
      this.startPing();
      this.hooks.onReady(this);
      return;
    }
    if (msg.header.t === 'ping') return;
    this.hooks.onMessage(this, msg);
  }

  private onHello(h: Message['header']): void {
    if (h.t !== 'hello') throw new Error('bad hello');
    const from = String(h.from ?? '');
    if (!from || from === this.hooks.myId) return this.close('hello from self or anonymous');
    if (h.v !== PROTOCOL_VERSION) {
      this.peerId = from;
      // Tell the peer why, and close only once that reply has been flushed.
      const reason = `version mismatch: peer v${Number(h.v) || 0}`;
      const body = concat(new Uint8Array([FRAME_PLAIN]), encodeMessage({ t: 'error', code: 'version', v: PROTOCOL_VERSION }));
      this.draining = true; // ignore anything else the peer sends meanwhile
      this.socket
        .send(encodeFrame(body))
        .catch(() => {})
        .finally(() => this.close(reason));
      return;
    }
    const album = this.hooks.findByTag(String(h.tag ?? ''));
    if (!album) return this.close('unknown album tag');
    const nonceC = fromBase64(String(h.nonce ?? ''));
    if (nonceC.length !== HANDSHAKE_NONCE_LEN) throw new Error('bad nonce');
    this.peerId = from;
    this.album = album;
    this.sendPlain({ t: 'hello_ack', from: this.hooks.myId, nonce: toBase64(this.myNonce) });
    this.key = deriveSessionKey(album.key, nonceC, this.myNonce);
    this.state = 'keyed';
    this.send({ t: 'hi', name: this.hooks.myName(), platform: this.hooks.myPlatform(), caps: this.hooks.myCaps() });
  }

  private onHelloAck(h: Message['header']): void {
    if (h.t === 'error' && h.code === 'version') {
      return this.close(`version mismatch: peer v${Number(h.v) || 0}`);
    }
    if (h.t !== 'hello_ack') throw new Error('bad hello_ack');
    const from = String(h.from ?? '');
    if (!from || from === this.hooks.myId) return this.close('ack from self');
    // Discovery told us who we were dialing; the address may now belong to someone else.
    if (this.peerId && from !== this.peerId) this.hooks.log(`peer at address is ${from}, expected ${this.peerId}`);
    this.peerId = from;
    const nonceS = fromBase64(String(h.nonce ?? ''));
    if (nonceS.length !== HANDSHAKE_NONCE_LEN) throw new Error('bad nonce');
    this.key = deriveSessionKey(this.album!.key, this.myNonce, nonceS);
    this.state = 'keyed';
    this.send({ t: 'hi', name: this.hooks.myName(), platform: this.hooks.myPlatform(), caps: this.hooks.myCaps() });
  }

  private startPing(): void {
    this.pingTimer = setInterval(() => {
      if (Date.now() - this.lastRecv > IDLE_TIMEOUT_MS) return this.close('idle timeout');
      this.send({ t: 'ping' });
    }, PING_INTERVAL_MS);
  }
}
