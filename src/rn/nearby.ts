import { PermissionsAndroid, Platform } from 'react-native';
import { Beacon, BeaconStatus } from '../../modules/tripmesh-native';
import { beaconDay, DAY_MS, planBeacons, planFingerprint, SyncEngine } from '../core';
import { diag } from './diagnostics';
import { getSyncSettings, subscribeSyncSettings } from './prefs';

/**
 * Bluetooth "member nearby" beacons: keeps what this phone broadcasts / watches for in step
 * with its trips, members and settings. Native code does the radio work and notifications.
 */
export class NearbyBeacons {
  status: BeaconStatus | null = null;
  lastError: string | null = null;
  lastSeen = new Map<string, number>();
  private fingerprint = '';
  private scheduled = false;
  private dayTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  /** Called when Bluetooth hears a trip member (by deviceId). */
  onMember: ((deviceId: string) => void) | null = null;

  constructor(private engine: SyncEngine) {
    if (!Beacon) return;
    Beacon.addListener('onNearby', ({ key, deviceId }) => {
      const id = deviceId || key;
      this.lastSeen.set(key, Date.now());
      diag.bluetoothSeen.set(id, Date.now());
      diag.log(`bluetooth: member ${id.slice(0, 6)} nearby`);
      this.onMember?.(id);
      this.emit();
    });
    Beacon.addListener('onError', ({ message }) => {
      this.lastError = message;
      diag.log(`bluetooth: ${message}`);
      this.emit();
    });
    engine.subscribe(() => this.schedule());
    subscribeSyncSettings(() => {
      this.fingerprint = '';
      this.schedule(0);
    });
    this.schedule(0);
    this.scheduleDayRollover();
  }

  supported(): boolean {
    return !!Beacon;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setAppActive(active: boolean): void {
    Beacon?.setAppActive(active);
    if (active) {
      this.fingerprint = ''; // Bluetooth may have been switched on meanwhile
      this.schedule(0);
    }
  }

  /**
   * Asks for what a feature needs. Returns an error message, or null when granted.
   * iOS asks for Bluetooth by itself the first time beacons start.
   */
  async requestPermissions(feature: 'beacon' | 'alerts'): Promise<string | null> {
    if (!Beacon) return 'This version of the app has no Bluetooth support.';
    if (Platform.OS === 'android') {
      const v = Number(Platform.Version);
      const perms: string[] = [];
      if (v >= 31) perms.push(feature === 'beacon' ? PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE : PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN);
      else if (feature === 'alerts') perms.push(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
      if (feature === 'alerts' && v >= 33) perms.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      if (perms.length === 0) return null;
      const res = await PermissionsAndroid.requestMultiple(perms as Parameters<typeof PermissionsAndroid.requestMultiple>[0]);
      const denied = Object.entries(res).filter(([, r]) => r !== PermissionsAndroid.RESULTS.GRANTED);
      if (denied.length === 0) return null;
      return feature === 'beacon'
        ? 'Allow "Nearby devices" for TripMesh in Settings to broadcast over Bluetooth.'
        : 'Allow "Nearby devices" and notifications for TripMesh in Settings to get nearby alerts.';
    }
    if (feature === 'alerts') {
      const ok = await Beacon.requestNotifications();
      if (!ok) return 'Allow notifications for TripMesh in Settings to get nearby alerts.';
    }
    return null;
  }

  async refreshStatus(): Promise<void> {
    if (!Beacon) return;
    try {
      this.status = await Beacon.status();
    } catch {
      this.status = null;
    }
    this.emit();
  }

  private schedule(delay = 2000): void {
    if (this.scheduled) return;
    this.scheduled = true;
    setTimeout(() => {
      this.scheduled = false;
      void this.apply();
    }, delay);
  }

  private async apply(): Promise<void> {
    if (!Beacon) return;
    // Don't keep "nearby" alerts for people we're already connected to.
    Beacon.setSuppressed([...new Set(this.engine.debugSessions().map((s) => s.peerId))]);

    const s = getSyncSettings();
    const plan = planBeacons(this.engine.beaconInputs(), this.engine.identity.deviceId, Date.now());
    const effective = { advertise: s.beacon ? plan.advertise : [], watch: s.alerts ? plan.watch : [] };
    const fp = planFingerprint(effective);
    if (fp === this.fingerprint) return;
    this.fingerprint = fp;
    try {
      const r = await Beacon.apply(effective.advertise, effective.watch as unknown as Record<string, string>[]);
      this.lastError = r.ok ? null : r.reason === 'bluetooth_off' ? 'Bluetooth is off' : (r.errors ?? []).join('; ') || 'Bluetooth unavailable';
      diag.log(`bluetooth: broadcasting ${r.advertising ?? 0}, watching ${effective.watch.length} codes${r.ok ? '' : ` (${this.lastError})`}`);
      if (!r.ok) this.fingerprint = ''; // try again on the next change
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : String(e);
      this.fingerprint = '';
    }
    await this.refreshStatus();
  }

  /** Beacon codes rotate at midnight UTC. */
  private scheduleDayRollover(): void {
    if (this.dayTimer) clearTimeout(this.dayTimer);
    const next = (beaconDay(Date.now()) + 1) * DAY_MS + 60_000;
    this.dayTimer = setTimeout(() => {
      this.fingerprint = '';
      this.schedule(0);
      this.scheduleDayRollover();
    }, Math.max(60_000, next - Date.now()));
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }
}
