import './polyfills';
import { AppState, AppStateStatus, Platform } from 'react-native';
import Zeroconf from 'react-native-zeroconf';
import { Multipeer } from '../../modules/tripmesh-native';
import {
  CompositeDiscovery,
  CompositeTransport,
  Discovery,
  Identity,
  MuxTransport,
  startGameHost,
  SyncEngine,
  Transport,
} from '../core';
import { FileStore } from './fileStore';
import { TcpTransport } from './tcpTransport';
import { BackgroundSync } from './background';
import { diag } from './diagnostics';
import { NearbyBeacons } from './nearby';
import { Rediscovery } from './rediscover';
import { getSyncSettings, subscribeSyncSettings } from './prefs';
import { MultipeerDiscovery, MultipeerLink } from './multipeer';
import { ZeroconfDiscovery } from './zeroconfDiscovery';

export interface Services {
  engine: SyncEngine;
  store: FileStore;
  background: BackgroundSync;
  nearby: NearbyBeacons;
}

let services: Services | null = null;

/**
 * Creates the engine once. It runs while the app is open; in the background it keeps
 * running only if BackgroundSync says so (Android service, or iOS finishing transfers).
 */
export async function startServices(identity: Identity): Promise<Services> {
  if (services) return services;
  const store = new FileStore();
  const log = (m: string) => diag.log(m);

  // Wi-Fi (any network, including an offline hotspot) everywhere; plus Apple's
  // peer-to-peer link between iPhones, which needs no network at all.
  const transports: Record<string, Transport> = { tcp: new TcpTransport() };
  const discoveries: Record<string, Discovery> = { tcp: new ZeroconfDiscovery() };
  if (Platform.OS === 'ios' && Multipeer) {
    const link = new MultipeerLink(Multipeer);
    transports.mpc = new MuxTransport(link);
    discoveries.mpc = new MultipeerDiscovery(Multipeer, link);
  }
  diag.transports = Object.keys(transports);

  const engine = new SyncEngine({
    identity: { ...identity, platform: Platform.OS === 'ios' ? 'ios' : 'android' },
    store,
    transport: new CompositeTransport(transports, log),
    discovery: new CompositeDiscovery(discoveries, log),
    log,
    oneActiveTrip: true,
  });
  await engine.init();
  // Runs the rules of group games this phone hosts.
  startGameHost(engine);
  const background = new BackgroundSync(engine);
  const nearby = new NearbyBeacons(engine);
  // Restart discovery after network switches, and when Bluetooth hears someone we can't see.
  const rediscovery = new Rediscovery(engine);
  nearby.onMember = (id) => rediscovery.onMemberNearby(id);
  services = { engine, store, background, nearby };

  // Let the group see this phone's background/nearby settings.
  const shareCaps = () => {
    const s = getSyncSettings();
    engine.setCapabilities({ bgSync: s.bgSync && background.supported(), beacon: s.beacon && nearby.supported(), alerts: s.alerts && nearby.supported() });
  };
  shareCaps();
  subscribeSyncSettings(shareCaps);

  const onChange = (s: AppStateStatus) => {
    nearby.setAppActive(s === 'active');
    if (s === 'active') {
      void background.onForeground();
      void checkLocalNetwork();
      const wasRunning = engine.isRunning;
      engine
        .start()
        .then(() => {
          diag.engineError = null;
          // Sync kept running in the background; the network may have changed meanwhile.
          if (wasRunning) rediscovery.onForeground();
        })
        .catch((e) => {
          diag.engineError = e instanceof Error ? e.message : String(e);
          diag.log(`engine start failed: ${diag.engineError}`);
        });
    } else if (s === 'background') {
      store.flush();
      if (!background.onBackground()) engine.stop().catch(() => {});
    }
  };
  AppState.addEventListener('change', onChange);
  if (AppState.currentState === 'active' || AppState.currentState == null) onChange('active');
  return services;
}

/** On iOS this shows the Local Network prompt the first time; afterwards it reports the answer. */
export async function checkLocalNetwork(): Promise<string> {
  if (Platform.OS !== 'ios') {
    diag.localNetwork = 'n/a (Android)';
    return diag.localNetwork;
  }
  const zc = new Zeroconf();
  try {
    diag.localNetwork = await zc.checkLocalNetworkAccess({ type: 'tripmesh', protocol: 'tcp' });
  } catch (e) {
    diag.localNetwork = `check failed: ${e}`;
  } finally {
    zc.removeDeviceListeners();
  }
  diag.log(`iOS Local Network access: ${diag.localNetwork}`);
  return diag.localNetwork;
}
