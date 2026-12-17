import { Platform } from 'react-native';
import Zeroconf, { ImplType, Service } from 'react-native-zeroconf';
import type { Advertisement, Discovery, PeerInfo } from '../core';
import { diag } from './diagnostics';
import { buildPeerInfo, parsePeerTags } from './txt';

const TYPE = 'tripmesh';
const PROTOCOL = 'tcp';
// Android: prefer the embedded mDNSResponder (behaves like iOS, updates TXT in place) and fall
// back to the system NsdManager if it can't start. Both speak standard mDNS, so mixed is fine.
let implType: ImplType | undefined = Platform.OS === 'android' ? ImplType.DNSSD : undefined;

/**
 * Bonjour discovery for `_tripmesh._tcp`. Service name = deviceId;
 * TXT: d = deviceId, t0, t1, ... = comma-separated album tags.
 */
export class ZeroconfDiscovery implements Discovery {
  private zc: Zeroconf | null = null;
  private publishedName: string | null = null;
  private publishedPort = 0;
  private lastAd: Advertisement | null = null;
  private scanning = false;
  private nameToId = new Map<string, string>();
  private peerCbs: ((p: PeerInfo) => void)[] = [];
  private lostCbs: ((id: string) => void)[] = [];

  onPeer(cb: (p: PeerInfo) => void): void {
    this.peerCbs.push(cb);
  }

  onPeerLost(cb: (id: string) => void): void {
    this.lostCbs.push(cb);
  }

  async publish(ad: Advertisement): Promise<void> {
    this.lastAd = ad;
    const zc = this.ensure();
    const txt = buildPeerInfo(ad.deviceId, ad.tags);
    if (this.publishedName && this.publishedPort === ad.port) {
      try {
        await zc.updateService(this.publishedName, { txt, implType });
        return;
      } catch {
        await zc.unpublishService(this.publishedName, implType).catch(() => null);
        this.publishedName = null;
      }
    }
    // Browse even if publishing fails, so we can still find (and dial) others.
    if (!this.scanning) {
      zc.scan({ type: TYPE, protocol: PROTOCOL, implType });
      this.scanning = true;
      diag.log(`bonjour: browsing _${TYPE}._${PROTOCOL}${implType ? ` (${implType})` : ''}`);
    }
    try {
      const svc = await zc.publishService({ type: TYPE, protocol: PROTOCOL, name: ad.deviceId, port: ad.port, txt, implType });
      this.publishedName = svc.name;
      this.publishedPort = ad.port;
      diag.published = `yes, as "${svc.name.slice(0, 12)}…" on port ${ad.port}`;
    } catch (e) {
      diag.published = `FAILED: ${describe(e)}`;
      diag.log(`bonjour: publish failed: ${describe(e)}`);
      if (implType === ImplType.DNSSD) {
        diag.log('bonjour: DNSSD unavailable, switching to Android NSD');
        try {
          zc.stop(ImplType.DNSSD);
        } catch {
          // scan never started
        }
        this.scanning = false;
        implType = ImplType.NSD;
        return this.publish(ad);
      }
      throw e;
    }
  }

  /**
   * Drops the Bonjour browser and advertisement and starts fresh. After a network switch
   * the old ones can stay bound to the previous network and never report anyone again.
   */
  async restart(): Promise<string[]> {
    const ad = this.lastAd;
    await this.stop();
    if (ad) await this.publish(ad);
    diag.log('bonjour: restarted browsing and advertising');
    return ['tcp'];
  }

  async stop(): Promise<void> {
    const zc = this.zc;
    if (!zc) return;
    this.zc = null;
    if (this.scanning) zc.stop(implType);
    this.scanning = false;
    if (this.publishedName) await zc.unpublishService(this.publishedName, implType).catch(() => null);
    this.publishedName = null;
    zc.removeDeviceListeners();
    zc.removeAllListeners();
    this.nameToId.clear();
  }

  private ensure(): Zeroconf {
    if (this.zc) return this.zc;
    const zc = new Zeroconf();
    zc.on('resolved', (s) => this.onResolved(s));
    zc.on('remove', (name) => {
      const id = this.nameToId.get(name);
      if (!id) return;
      this.nameToId.delete(name);
      this.lostCbs.forEach((cb) => cb(id));
    });
    zc.on('found', (name) => diag.log(`bonjour: found "${name.slice(0, 12)}…", resolving`));
    zc.on('error', (e) => diag.log(`bonjour error: ${describe(e)}`));
    this.zc = zc;
    return zc;
  }

  private onResolved(s: Service): void {
    const txt = s.txt ?? {};
    const deviceId = String(txt.d ?? s.name);
    const host = s.ipv4?.[0] ?? s.addresses?.[0] ?? s.host?.replace(/\.$/, '');
    if (!host || !s.port) {
      diag.log(`bonjour: "${s.name.slice(0, 12)}…" resolved without address/port, ignoring`);
      return;
    }
    const tags = parsePeerTags(txt);
    this.nameToId.set(s.name, deviceId);
    const peer: PeerInfo = { deviceId, host, port: s.port, tags };
    this.peerCbs.forEach((cb) => cb(peer));
  }
}


function describe(e: unknown): string {
  const err = e as { domain?: string; code?: string | number; message?: string } | null;
  if (!err) return 'unknown error';
  const where = err.domain ? `${err.domain} ${err.code ?? ''}`.trim() : String(err.code ?? '');
  const hint =
    err.code === -65570 ? ' (iOS Local Network permission denied)' : err.code === -65555 ? ' (service type missing from NSBonjourServices)' : '';
  return `${where ? `[${where}] ` : ''}${err.message ?? String(e)}${hint}`;
}
