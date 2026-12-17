import { concat, readU32, writeU32 } from './bytes';
import type { PeerInfo, Socket, Transport } from './types';

/**
 * A reliable, ordered message pipe to named peers, such as Apple's MultipeerConnectivity.
 * One link per peer; MuxTransport carries many virtual connections over it.
 */
export interface PeerLink {
  /** Resolves once a link to the peer is up; rejects if it can't be set up. */
  ensureConnected(peer: string): Promise<void>;
  /** Sends one message; throws if the peer isn't connected. */
  send(peer: string, data: Uint8Array): void;
  onMessage(cb: (peer: string, data: Uint8Array) => void): void;
  onDisconnected(cb: (peer: string) => void): void;
}

const OPEN = 1;
const DATA = 2;
const CLOSE = 3;
/** Who sent a frame, relative to the virtual connection: its opener or its acceptor. */
const FROM_OPENER = 0;
const FROM_ACCEPTOR = 1;

interface VConn {
  peer: string;
  id: number;
  opener: boolean;
  dataCbs: ((d: Uint8Array) => void)[];
  closeCbs: (() => void)[];
  pending: Uint8Array[];
  closed: boolean;
  socket: Socket;
}

/**
 * Virtual TCP-like connections over a PeerLink.
 * Frame: [type u8][role u8][connId u32][payload].
 */
export class MuxTransport implements Transport {
  private conns = new Map<string, VConn>();
  private acceptor: ((s: Socket) => void) | null = null;
  private nextId = 1;

  constructor(private link: PeerLink) {
    link.onMessage((peer, data) => this.onMessage(peer, data));
    link.onDisconnected((peer) => {
      for (const c of [...this.conns.values()]) if (c.peer === peer) this.closeLocal(c);
    });
  }

  async listen(onConnection: (s: Socket) => void): Promise<number> {
    this.acceptor = onConnection;
    return 0;
  }

  async stopListening(): Promise<void> {
    this.acceptor = null;
    for (const c of [...this.conns.values()]) this.closeConn(c);
  }

  async connect(peer: PeerInfo): Promise<Socket> {
    await this.link.ensureConnected(peer.host);
    const id = this.nextId++ >>> 0;
    const c = this.makeConn(peer.host, id, true);
    this.link.send(peer.host, frame(OPEN, FROM_OPENER, id));
    return c.socket;
  }

  private key(peer: string, id: number, opener: boolean): string {
    return `${opener ? 'l' : 'r'}:${id}@${peer}`;
  }

  private makeConn(peer: string, id: number, opener: boolean): VConn {
    const c: VConn = { peer, id, opener, dataCbs: [], closeCbs: [], pending: [], closed: false, socket: null! };
    c.socket = {
      send: async (data) => {
        if (c.closed) throw new Error('connection closed');
        this.link.send(peer, frame(DATA, opener ? FROM_OPENER : FROM_ACCEPTOR, id, data));
      },
      onData: (cb) => {
        c.dataCbs.push(cb);
        const queued = c.pending.splice(0);
        for (const d of queued) cb(d);
      },
      onClose: (cb) => {
        if (c.closed) cb();
        else c.closeCbs.push(cb);
      },
      close: () => this.closeConn(c),
    };
    this.conns.set(this.key(peer, id, opener), c);
    return c;
  }

  /** Close and tell the other side. */
  private closeConn(c: VConn): void {
    if (c.closed) return;
    try {
      this.link.send(c.peer, frame(CLOSE, c.opener ? FROM_OPENER : FROM_ACCEPTOR, c.id));
    } catch {
      // link already down
    }
    this.closeLocal(c);
  }

  private closeLocal(c: VConn): void {
    if (c.closed) return;
    c.closed = true;
    this.conns.delete(this.key(c.peer, c.id, c.opener));
    for (const cb of c.closeCbs.splice(0)) cb();
  }

  private onMessage(peer: string, data: Uint8Array): void {
    if (data.length < 6) return;
    const type = data[0];
    const role = data[1];
    const id = readU32(data, 2);
    const payload = data.subarray(6);
    // A frame from the opener belongs to a connection the remote side opened, and vice versa.
    const localIsOpener = role === FROM_ACCEPTOR;
    const existing = this.conns.get(this.key(peer, id, localIsOpener));

    if (type === OPEN && role === FROM_OPENER) {
      if (existing) this.closeLocal(existing);
      if (!this.acceptor) {
        try {
          this.link.send(peer, frame(CLOSE, FROM_ACCEPTOR, id));
        } catch {
          // ignore
        }
        return;
      }
      const c = this.makeConn(peer, id, false);
      this.acceptor(c.socket);
      return;
    }
    if (!existing) return;
    if (type === DATA) {
      const copy = payload.slice();
      if (existing.dataCbs.length === 0) existing.pending.push(copy);
      else for (const cb of existing.dataCbs) cb(copy);
    } else if (type === CLOSE) {
      this.closeLocal(existing);
    }
  }
}

function frame(type: number, role: number, id: number, payload?: Uint8Array): Uint8Array {
  const head = concat(new Uint8Array([type, role]), writeU32(id));
  return payload ? concat(head, payload) : head;
}
