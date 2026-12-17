import { PermissionsAndroid, Platform } from 'react-native';
import { Background } from '../../modules/tripmesh-native';
import type { SyncEngine } from '../core';
import { diag } from './diagnostics';
import { getSyncSettings, subscribeSyncSettings } from './prefs';

export type BgState =
  | { mode: 'off' }
  | { mode: 'unsupported' }
  | { mode: 'running'; text: string }
  | { mode: 'stopped'; reason: 'idle' | 'user' | 'system' }
  | { mode: 'error'; message: string };

const IOS_GRACE_MS = 25_000;

/**
 * Keeps syncing after the app leaves the screen:
 *  - Android: a foreground service (with notification) keeps everything running; it stops
 *    after the chosen time with nobody nearby, or when the user taps Stop.
 *  - iOS: only finishes transfers in progress (~30 s the system allows).
 */
export class BackgroundSync {
  state: BgState = { mode: 'off' };
  private appActive = true;
  private idleSince: number | null = null;
  private idleTimer: ReturnType<typeof setInterval> | null = null;
  private iosTimer: ReturnType<typeof setInterval> | null = null;
  private iosStarted = 0;
  private lastText = '';
  private listeners = new Set<() => void>();
  private tickScheduled = false;

  constructor(private engine: SyncEngine) {
    Background?.addListener('onServiceStopped', ({ reason }) => {
      diag.log(`background sync stopped (${reason})`);
      this.clearIdleTimer();
      if (this.state.mode === 'running') {
        this.set({ mode: 'stopped', reason: reason === 'user' ? 'user' : 'system' });
      }
      if (!this.appActive) void this.engine.stop();
    });
    Background?.addListener('onBackgroundExpiring', () => this.finishIos());
    engine.subscribe(() => this.scheduleTick());
    subscribeSyncSettings(() => {
      if (!getSyncSettings().bgSync && this.serviceRunning()) this.stopService('user');
      else if (getSyncSettings().bgSync && this.appActive) void this.ensureService();
      this.emit();
    });
  }

  /** Android 8+ with the native module. */
  supported(): boolean {
    return Platform.OS === 'android' && !!Background?.supportsService();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  async onForeground(): Promise<void> {
    this.appActive = true;
    this.idleSince = null;
    this.clearIdleTimer();
    this.finishIos(false);
    if (getSyncSettings().bgSync) await this.ensureService();
  }

  /** Returns true if the engine should keep running now that the app is in the background. */
  onBackground(): boolean {
    this.appActive = false;
    if (this.serviceRunning()) {
      this.idleSince = null;
      this.clearIdleTimer();
      this.idleTimer = setInterval(() => this.tick(), 30_000);
      this.tick();
      return true;
    }
    if (Platform.OS === 'ios' && this.transfersActive() && Background?.beginBackgroundTask()) {
      diag.log('finishing transfers in the background');
      this.iosStarted = Date.now();
      this.iosTimer = setInterval(() => {
        if (!this.transfersActive() || Date.now() - this.iosStarted > IOS_GRACE_MS) this.finishIos();
      }, 1000);
      return true;
    }
    return false;
  }

  /** Android notification permission (13+) is needed to see the service notification. */
  async requestPermission(): Promise<boolean> {
    if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return true;
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return r === PermissionsAndroid.RESULTS.GRANTED;
  }

  private serviceRunning(): boolean {
    return this.supported() && !!Background?.isServiceRunning();
  }

  private async ensureService(): Promise<void> {
    if (!this.supported()) {
      this.set({ mode: 'unsupported' });
      return;
    }
    if (this.serviceRunning()) return;
    try {
      const text = this.describe();
      await Background!.startService('TripMesh', text);
      this.lastText = text;
      this.set({ mode: 'running', text });
      diag.log('background sync service started');
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      this.set({ mode: 'error', message });
      diag.log(`background sync could not start: ${message}`);
    }
  }

  private stopService(reason: 'idle' | 'user'): void {
    Background?.stopService();
    this.clearIdleTimer();
    this.set(reason === 'user' && !getSyncSettings().bgSync ? { mode: 'off' } : { mode: 'stopped', reason });
  }

  private scheduleTick(): void {
    if (this.tickScheduled) return;
    this.tickScheduled = true;
    setTimeout(() => {
      this.tickScheduled = false;
      this.tick();
    }, 1500);
  }

  private tick(): void {
    if (!this.serviceRunning()) return;
    const busy = this.transfersActive();
    Background!.setBusy(busy);
    const text = this.describe();
    if (text !== this.lastText) {
      Background!.updateService('TripMesh', text);
      this.lastText = text;
      this.set({ mode: 'running', text });
    }
    if (this.appActive) return;
    const connected = this.engine.debugSessions().length > 0;
    if (connected || busy) {
      this.idleSince = null;
      return;
    }
    this.idleSince ??= Date.now();
    const limit = getSyncSettings().bgStopAfterMin;
    if (limit > 0 && Date.now() - this.idleSince > limit * 60_000) {
      diag.log(`background sync: nobody nearby for ${limit} min, stopping`);
      this.stopService('idle');
      void this.engine.stop();
    }
  }

  private describe(): string {
    const peers = new Set(this.engine.debugSessions().map((s) => s.peerId));
    const names = [...peers].map((id) => this.nameOf(id));
    if (this.transfersActive()) {
      return names.length ? `Syncing with ${list(names)}` : 'Syncing photos';
    }
    if (names.length) return `Connected to ${list(names)} · up to date`;
    return 'Looking for trip members nearby';
  }

  private nameOf(id: string): string {
    for (const a of this.engine.getAlbums()) {
      const n = a.members[id]?.name;
      if (n) return n;
    }
    return 'someone';
  }

  private transfersActive(): boolean {
    return this.engine.getAlbums().some((a) => {
      const p = this.engine.getProgress(a.id);
      return p.downloading.length > 0 || p.uploading > 0;
    });
  }

  /** Ends the iOS grace period; pauses sync if the app is still in the background. */
  private finishIos(stopEngine = true): void {
    const hadTask = this.iosTimer !== null;
    if (this.iosTimer) clearInterval(this.iosTimer);
    this.iosTimer = null;
    if (stopEngine && !this.appActive) {
      diag.log('background time over, pausing sync');
      void this.engine.stop().finally(() => Background?.endBackgroundTask());
    } else if (hadTask) {
      Background?.endBackgroundTask();
    }
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) clearInterval(this.idleTimer);
    this.idleTimer = null;
  }

  private set(s: BgState): void {
    this.state = s;
    this.emit();
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }
}

function list(names: string[]): string {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}
