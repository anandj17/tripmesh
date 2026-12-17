import * as Network from 'expo-network';
import type { SyncEngine } from '../core';
import { diag } from './diagnostics';
import { tryLastHost } from './offlineNetwork';

/**
 * Decides when the engine should look for peers again from scratch.
 *
 * Bonjour browsers are bound to the network they started on. After the phone moves
 * between Wi-Fi networks (home Wi-Fi ⇄ a friend's offline hotspot ⇄ no Wi-Fi) they can go
 * quiet without an error, and the app shows "No one nearby" while everyone is right there.
 * So we restart discovery when:
 *  - the network type or this phone's IP address changes,
 *  - the app comes back to the foreground while sync kept running,
 *  - Bluetooth hears a trip member we aren't connected to,
 *  - and, as a slow safety net, every few minutes while trips have members but nobody is
 *    connected.
 */
export class Rediscovery {
  private lastKey: string | null = null;
  private lastRefresh = 0;
  private pending: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private lastWatchdog = Date.now();

  constructor(private engine: SyncEngine) {
    Network.addNetworkStateListener(() => void this.checkNetwork('network changed'));
    void this.checkNetwork(null);
    this.pollTimer = setInterval(() => {
      void this.checkNetwork('IP address changed');
      this.watchdog();
    }, 10_000);
  }

  /** App came to the foreground (the engine may have kept running in the background). */
  onForeground(): void {
    void this.checkNetwork(null);
    this.request('app opened', 20_000);
  }

  /** Bluetooth saw a trip member. Look for them if we aren't already connected. */
  onMemberNearby(deviceId: string): void {
    if (this.engine.debugSessions().some((s) => s.peerId === deviceId)) return;
    this.request(`Bluetooth heard ${deviceId.slice(0, 6)} but we aren't connected`, 30_000);
  }

  dispose(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.pending) clearTimeout(this.pending);
  }

  private async checkNetwork(reason: string | null): Promise<void> {
    let key: string;
    try {
      const [state, ip] = await Promise.all([Network.getNetworkStateAsync(), Network.getIpAddressAsync().catch(() => '')]);
      key = `${state.type ?? '?'}|${state.isConnected ? 1 : 0}|${ip}`;
    } catch {
      return;
    }
    const prev = this.lastKey;
    this.lastKey = key;
    if (prev === null || prev === key || !reason) return;
    diag.log(`network: ${prev} → ${key}`);
    // Let DHCP and the OS settle before browsing again; a network change always wins the rate limit.
    this.request(reason, 0, 1500);
    // The phone may have rejoined a saved offline network by itself; look for its host directly.
    setTimeout(() => void tryLastHost(this.engine), 3000);
  }

  private watchdog(): void {
    const now = Date.now();
    if (now - this.lastWatchdog < 180_000) return;
    this.lastWatchdog = now;
    if (!this.engine.isRunning || this.engine.debugSessions().length > 0) return;
    const others = this.engine.getAlbums().some((a) => !a.local?.disconnected && Object.keys(a.members).length > 1);
    if (others) this.request('nobody connected for a while', 120_000);
  }

  /** Refreshes after `delay` ms, unless another refresh happened in the last `minGap` ms. */
  private request(reason: string, minGap: number, delay = 0): void {
    if (!this.engine.isRunning) return;
    if (Date.now() - this.lastRefresh < minGap) return;
    if (this.pending) clearTimeout(this.pending);
    this.pending = setTimeout(() => {
      this.pending = null;
      this.lastRefresh = Date.now();
      void this.engine.refreshDiscovery(reason);
    }, delay);
  }
}
