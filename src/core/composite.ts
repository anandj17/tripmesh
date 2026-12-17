import type { Advertisement, Discovery, Logger, PeerInfo, Socket, Transport } from './types';

/** Routes connections to the transport named by PeerInfo.via ('tcp' by default). */
export class CompositeTransport implements Transport {
  constructor(
    private transports: Record<string, Transport>,
    private log: Logger = () => {},
  ) {}

  /** Listens on every transport; returns the TCP port (0 if there's no TCP). */
  async listen(onConnection: (s: Socket) => void): Promise<number> {
    let port = 0;
    let ok = 0;
    for (const [via, t] of Object.entries(this.transports)) {
      try {
        const p = await t.listen((s) => {
          s.via = via;
          onConnection(s);
        });
        if (via === 'tcp') port = p;
        ok++;
      } catch (e) {
        this.log(`${via}: listen failed: ${e}`);
      }
    }
    if (ok === 0) throw new Error('no transport could listen');
    return port;
  }

  connect(peer: PeerInfo): Promise<Socket> {
    const via = peer.via ?? 'tcp';
    const t = this.transports[via];
    if (!t) return Promise.reject(new Error(`no transport for ${via}`));
    return t.connect(peer).then((s) => {
      s.via = via;
      return s;
    });
  }

  async stopListening(): Promise<void> {
    await Promise.all(Object.values(this.transports).map((t) => t.stopListening().catch(() => {})));
  }
}

/** Runs several discovery mechanisms; tags each found peer with its transport. */
export class CompositeDiscovery implements Discovery {
  constructor(
    private discoveries: Record<string, Discovery>,
    private log: Logger = () => {},
  ) {}

  /** Succeeds if at least one mechanism could publish. */
  async publish(ad: Advertisement): Promise<void> {
    const entries = Object.entries(this.discoveries);
    const results = await Promise.allSettled(entries.map(([, d]) => d.publish(ad)));
    results.forEach((r, i) => {
      if (r.status === 'rejected') this.log(`${entries[i][0]}: publish failed: ${r.reason}`);
    });
    if (results.every((r) => r.status === 'rejected')) throw new Error('no discovery could publish');
  }

  onPeer(cb: (p: PeerInfo) => void): void {
    for (const [via, d] of Object.entries(this.discoveries)) d.onPeer((p) => cb({ ...p, via }));
  }

  onPeerLost(cb: (deviceId: string, via?: string) => void): void {
    for (const [via, d] of Object.entries(this.discoveries)) d.onPeerLost((id) => cb(id, via));
  }

  async stop(): Promise<void> {
    await Promise.all(Object.values(this.discoveries).map((d) => d.stop().catch(() => {})));
  }

  /** Restarts the mechanisms that support it; returns their names. */
  async restart(): Promise<string[]> {
    const done: string[] = [];
    for (const [via, d] of Object.entries(this.discoveries)) {
      if (!d.restart) continue;
      try {
        await d.restart();
        done.push(via);
      } catch (e) {
        this.log(`${via}: restart failed: ${e}`);
      }
    }
    return done;
  }
}
