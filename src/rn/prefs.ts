import { Directory, File, Paths } from 'expo-file-system';
import { getLocales } from 'expo-localization';
import { randomId } from '../core';

/** Small per-device preferences (not synced). */
interface Prefs {
  currency?: string;
  /** Android: keep syncing in the background. */
  bgSync?: boolean;
  /** Stop background sync after this many minutes with nobody nearby; 0 = never. */
  bgStopAfterMin?: number;
  /** Broadcast a Bluetooth "I'm nearby" beacon to trip members. */
  beacon?: boolean;
  /** Notify me when a trip member is nearby. */
  alerts?: boolean;
  /** Android host: this phone's offline network name and password, reused every time. */
  hotspot?: { ssid: string; passphrase: string };
  /** The last offline network this phone joined that keeps its name (encoded, no trip key). */
  lastNet?: string;
  /** Videos this phone adds: shrunk to 720p (default) or sent as they are. */
  videoQuality?: VideoQuality;
  /** Settle up: suggest the fewest payments (default) or show who owes whom directly. */
  simplifyDebts?: boolean;
}

export type VideoQuality = 'compressed' | 'original';

export interface SyncSettings {
  bgSync: boolean;
  bgStopAfterMin: number;
  beacon: boolean;
  alerts: boolean;
}

const settingsListeners = new Set<() => void>();

const dir = new Directory(Paths.document, 'tripmesh');
const file = new File(dir, 'prefs.json');
let cached: Prefs | null = null;

function load(): Prefs {
  if (cached) return cached;
  try {
    cached = file.exists ? JSON.parse(file.textSync()) : {};
  } catch {
    cached = {};
  }
  return cached!;
}

function save(p: Prefs): void {
  cached = p;
  try {
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    if (!file.exists) file.create();
    file.writeSync(JSON.stringify(p));
  } catch (e) {
    console.warn('saving prefs failed', e);
  }
}

export function defaultCurrency(): string {
  const saved = load().currency;
  if (saved) return saved;
  try {
    const c = getLocales()[0]?.currencyCode;
    if (c && /^[A-Z]{3}$/.test(c)) return c;
  } catch {
    // fall through
  }
  return 'USD';
}

export function rememberCurrency(currency: string): void {
  save({ ...load(), currency });
}

export function getSimplifyDebts(): boolean {
  return load().simplifyDebts ?? true;
}

export function setSimplifyDebts(on: boolean): void {
  save({ ...load(), simplifyDebts: on });
}

/**
 * This phone's offline network name and password, made once. Random rather than derived
 * from the deviceId, which other phones on a Wi-Fi can see.
 */
export function hotspotCredentials(): { ssid: string; passphrase: string } {
  const p = load();
  if (p.hotspot) return p.hotspot;
  const hotspot = { ssid: `TripMesh-${randomId(2).toUpperCase()}`, passphrase: randomId(8) };
  save({ ...p, hotspot });
  return hotspot;
}

export function getVideoQuality(): VideoQuality {
  return load().videoQuality === 'original' ? 'original' : 'compressed';
}

export function setVideoQuality(q: VideoQuality): void {
  save({ ...load(), videoQuality: q });
}

export function getLastNet(): string | undefined {
  return load().lastNet;
}

export function setLastNet(encoded: string | undefined): void {
  save({ ...load(), lastNet: encoded });
}

export function getSyncSettings(): SyncSettings {
  const p = load();
  return {
    bgSync: !!p.bgSync,
    bgStopAfterMin: p.bgStopAfterMin ?? 60,
    beacon: !!p.beacon,
    alerts: !!p.alerts,
  };
}

export function setSyncSettings(patch: Partial<SyncSettings>): void {
  save({ ...load(), ...patch });
  settingsListeners.forEach((fn) => fn());
}

export function subscribeSyncSettings(fn: () => void): () => void {
  settingsListeners.add(fn);
  return () => settingsListeners.delete(fn);
}
