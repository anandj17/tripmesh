import { NativeModule, requireOptionalNativeModule } from 'expo';

export interface LocalAddress {
  address: string;
  iface: string;
}

export type WifiSecurity = 'open' | 'wpa2' | 'wpa3';

export interface HostInfo {
  ssid: string;
  password: string;
  security: WifiSecurity;
  /** True when the hotspot uses the fixed name/password asked for (startHostFixed). */
  fixed?: boolean;
  addresses: LocalAddress[];
}

type HotspotEvents = {
  onHostStopped: (e: { reason: string }) => void;
  onJoinLost: (e: { ssid: string }) => void;
};

declare class TripmeshHotspotModule extends NativeModule<HotspotEvents> {
  /** Android 8+: true. iOS: false (apps can't host). */
  canHost(): boolean;
  isHosting(): boolean;
  /** Android: starts a local-only hotspot (no internet, no mobile data). */
  startHost(): Promise<HostInfo>;
  /**
   * Android 13+: starts it with this name and password, so phones that joined before
   * reconnect by themselves. Falls back to a random network (fixed = false). Missing in
   * builds from before it was added.
   */
  startHostFixed?(ssid: string, passphrase: string): Promise<HostInfo>;
  stopHost(): Promise<void>;
  /** Joins a Wi-Fi network; on Android also routes this app's sockets over it. */
  joinNetwork(ssid: string, password: string, security: WifiSecurity): Promise<void>;
  leaveNetwork(): Promise<void>;
  localAddresses(): LocalAddress[];
}

/** null when the native module isn't in the build (e.g. Expo Go, tests). */
export const Hotspot = requireOptionalNativeModule<TripmeshHotspotModule>('TripmeshHotspot');

export type MultipeerState = 'connected' | 'connecting' | 'notConnected';

type MultipeerEvents = {
  onPeerFound: (e: { peer: string; info: Record<string, string> }) => void;
  onPeerLost: (e: { peer: string }) => void;
  onPeerState: (e: { peer: string; state: MultipeerState }) => void;
  /** base64 payload */
  onData: (e: { peer: string; data: string }) => void;
  onError: (e: { message: string }) => void;
};

declare class TripmeshMultipeerModule extends NativeModule<MultipeerEvents> {
  start(deviceId: string, info: Record<string, string>): void;
  stop(): void;
  invite(peer: string): void;
  send(peer: string, base64: string): void;
  disconnect(peer: string): void;
  state(peer: string): MultipeerState;
}

/** iOS only (MultipeerConnectivity); null on Android. */
export const Multipeer = requireOptionalNativeModule<TripmeshMultipeerModule>('TripmeshMultipeer');

// ------------------------------------------------------------------ background

type BackgroundEvents = {
  /** Android: the background service stopped ('user' tapped Stop, or the system stopped it). */
  onServiceStopped: (e: { reason: string }) => void;
  /** iOS: the extra background time is about to run out. */
  onBackgroundExpiring: () => void;
};

declare class TripmeshBackgroundModule extends NativeModule<BackgroundEvents> {
  /** Android 8+: a foreground service can keep sync running. iOS: false. */
  supportsService(): boolean;
  isServiceRunning(): boolean;
  startService(title: string, text: string): Promise<void>;
  updateService(title: string, text: string): void;
  /** Hold a wake lock while files are moving. */
  setBusy(busy: boolean): void;
  stopService(): void;
  /** iOS: ask for ~30 s to finish transfers after leaving the app. */
  beginBackgroundTask(): boolean;
  endBackgroundTask(): void;
}

export const Background = requireOptionalNativeModule<TripmeshBackgroundModule>('TripmeshBackground');

// ------------------------------------------------------------------ bluetooth beacons

export interface BeaconWatchEntry {
  uuid: string;
  key: string;
  tripId: string;
  deviceId: string;
  title: string;
  body: string;
}

export interface BeaconStatus {
  bluetooth: 'on' | 'off' | 'unauthorized' | 'undetermined' | 'unsupported' | 'unknown';
  notifications: 'granted' | 'denied' | 'undetermined';
  advertising: number;
  scanning: boolean;
}

type BeaconEvents = {
  onNearby: (e: { key: string; tripId: string; deviceId: string }) => void;
  onError: (e: { message: string }) => void;
};

declare class TripmeshBeaconModule extends NativeModule<BeaconEvents> {
  status(): Promise<BeaconStatus>;
  /** Replaces what this phone broadcasts and watches for. Empty lists turn that part off. */
  apply(
    advertise: string[],
    watch: Record<string, string>[],
  ): Promise<{ ok: boolean; reason?: string; advertising?: number; scanning?: boolean; errors?: string[] }>;
  /** Members we're already connected to: no "nearby" notification for them. */
  setSuppressed(keys: string[]): void;
  setAppActive(active: boolean): void;
  /** iOS: asks for notification permission. Android: reports it (ask via PermissionsAndroid). */
  requestNotifications(): Promise<boolean>;
}

export const Beacon = requireOptionalNativeModule<TripmeshBeaconModule>('TripmeshBeacon');

export interface CompressedVideo {
  uri: string;
  width: number;
  height: number;
  /** seconds */
  duration: number;
  /** false when the video was already small and is returned as it was */
  compressed: boolean;
}

type VideoEvents = {
  onProgress: (e: { uri: string; progress: number }) => void;
};

declare class TripmeshVideoModule extends NativeModule<VideoEvents> {
  /** Android: H.264 MP4, short side at most maxShortSide px, about videoBitrate bits/s. */
  compress(uri: string, maxShortSide: number, videoBitrate: number): Promise<CompressedVideo>;
  cancel(): Promise<void>;
}

/** Android only (iOS compresses in the photo picker); null in builds from before it was added. */
export const VideoCompressor = requireOptionalNativeModule<TripmeshVideoModule>('TripmeshVideo');
