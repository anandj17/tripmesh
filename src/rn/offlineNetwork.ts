import { PermissionsAndroid, Platform } from 'react-native';
import { Hotspot, HostInfo, LocalAddress } from '../../modules/tripmesh-native';
import { decodeNetInvite, encodeNetInvite, Invite, NetInvite, SyncEngine } from '../core';
import { diag } from './diagnostics';
import { getLastNet, hotspotCredentials, setLastNet } from './prefs';
import { probe } from './tcpTransport';

export type NetState =
  | { mode: 'idle' }
  | { mode: 'hosting'; ssid: string; password: string; qr: string; hosts: string[]; tripId?: string; fixed: boolean }
  | { mode: 'joined'; ssid: string; hostReachable: boolean };

let state: NetState = { mode: 'idle' };
/** Last problem worth telling the user about (e.g. the system stopped our hotspot). */
let lastWarning: string | null = null;
const listeners = new Set<() => void>();

function setState(s: NetState): void {
  state = s;
  listeners.forEach((fn) => fn());
}

export const offlineNetwork = {
  get state(): NetState {
    return state;
  },
  get lastWarning(): string | null {
    return lastWarning;
  },
  clearWarning(): void {
    lastWarning = null;
    listeners.forEach((fn) => fn());
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  /** Android 8+ with the native module present. */
  canHost(): boolean {
    return !!Hotspot && Platform.OS === 'android' && Hotspot.canHost();
  },
  canJoin(): boolean {
    return !!Hotspot;
  },
  /** The last joined network that keeps its name and password, for a scan-free rejoin. */
  lastNetwork(): NetInvite | null {
    const s = getLastNet();
    return s ? decodeNetInvite(s) : null;
  },
  forgetLastNetwork(): void {
    setLastNet(undefined);
    listeners.forEach((fn) => fn());
  },
};

Hotspot?.addListener('onHostStopped', ({ reason }) => {
  diag.log(`hotspot stopped: ${reason}`);
  if (state.mode === 'hosting') {
    lastWarning = `The offline network stopped: ${reason}`;
    setState({ mode: 'idle' });
  }
});
Hotspot?.addListener('onJoinLost', ({ ssid }) => {
  diag.log(`left network ${ssid}`);
  if (state.mode === 'joined') {
    lastWarning = `Disconnected from the offline network "${ssid}".`;
    setState({ mode: 'idle' });
  }
});

// ------------------------------------------------------------------ hosting (Android)

async function ensureHostPermission(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const v = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
  const perm =
    v >= 33 ? PermissionsAndroid.PERMISSIONS.NEARBY_WIFI_DEVICES : PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  const res = await PermissionsAndroid.request(perm, {
    title: 'Offline network',
    message:
      v >= 33
        ? 'TripMesh needs "Nearby devices" permission to create a Wi-Fi network for your group.'
        : 'Android requires Location permission (and Location turned on) to create a Wi-Fi network. TripMesh never reads your location.',
    buttonPositive: 'Continue',
  });
  if (res !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Permission denied. Allow it in Settings › Apps › TripMesh › Permissions.');
  }
}

/** Interfaces that look like a hotspot (access point) come first; Wi-Fi client/cellular last. */
function rankAddresses(addrs: LocalAddress[]): string[] {
  const score = (a: LocalAddress) => {
    const i = a.iface.toLowerCase();
    if (/^(ap|swlan|softap|wlan1|wigig)/.test(i)) return 0;
    if (/^wlan/.test(i)) return 1;
    if (/^(rmnet|ccmni|v4-|tun|dummy|p2p)/.test(i)) return 3;
    return 2;
  };
  return [...addrs]
    .filter((a) => !a.address.startsWith('127.'))
    .sort((a, b) => score(a) - score(b))
    .map((a) => a.address)
    .filter((v, i, arr) => arr.indexOf(v) === i);
}

function tripInvite(engine: SyncEngine, tripId?: string): Invite | undefined {
  const t = tripId ? engine.getAlbum(tripId) : null;
  return t ? { albumId: t.id, name: t.name, key: t.key } : undefined;
}

/**
 * Starts hosting. With a tripId, the code also carries that trip's invite, so one scan
 * puts a new member on the network and in the trip.
 */
export async function startHosting(engine: SyncEngine, tripId?: string): Promise<void> {
  if (!Hotspot || !offlineNetwork.canHost()) throw new Error('This phone cannot host an offline network.');
  await ensureHostPermission();
  // Same name and password every time (Android 13+), so phones that joined before
  // reconnect by themselves; older Android or a refusing system gets a random network.
  const creds = hotspotCredentials();
  const info: HostInfo = Hotspot.startHostFixed
    ? await Hotspot.startHostFixed(creds.ssid, creds.passphrase)
    : await Hotspot.startHost();
  const fixed = !!info.fixed && info.ssid === creds.ssid;
  if (!info.ssid) throw new Error('The hotspot started but Android did not report its name.');
  if (!engine.isRunning) await engine.start();
  const dbg = engine.debugInfo();
  const hosts = rankAddresses(info.addresses);
  const inv: NetInvite = {
    ssid: info.ssid,
    password: info.password ?? '',
    security: info.security,
    hosts,
    port: dbg.port,
    deviceId: engine.identity.deviceId,
    tags: dbg.albums.map((a) => a.tag),
    trip: tripInvite(engine, tripId),
    fixed,
  };
  diag.log(
    `hosting "${info.ssid}" (${info.security}${fixed ? ', fixed name' : ', random name'}) on ${hosts.join(', ') || 'no IPv4 yet'} port ${dbg.port}`,
  );
  setState({ mode: 'hosting', ssid: inv.ssid, password: inv.password, qr: encodeNetInvite(inv), hosts, tripId, fixed });
}

/** While hosting, switch which trip's invite the code carries (or none). */
export function setHostTrip(engine: SyncEngine, tripId?: string): void {
  if (state.mode !== 'hosting' || state.tripId === tripId) return;
  const inv = decodeNetInvite(state.qr);
  if (!inv) return;
  setState({ ...state, tripId, qr: encodeNetInvite({ ...inv, trip: tripInvite(engine, tripId) }) });
}

/** Re-reads the hotspot's addresses and album tags (e.g. after creating an album while hosting). */
export function refreshHostQr(engine: SyncEngine): void {
  if (state.mode !== 'hosting' || !Hotspot) return;
  const dbg = engine.debugInfo();
  const hosts = rankAddresses(Hotspot.localAddresses());
  const inv = decodeNetInvite(state.qr);
  if (!inv) return;
  const next = {
    ...inv,
    hosts: hosts.length ? hosts : inv.hosts,
    port: dbg.port,
    tags: dbg.albums.map((a) => a.tag),
    trip: tripInvite(engine, state.tripId),
  };
  setState({ ...state, hosts: next.hosts, qr: encodeNetInvite(next) });
}

export async function stopHosting(): Promise<void> {
  await Hotspot?.stopHost();
  diag.log('stopped hosting');
  setState({ mode: 'idle' });
}

// ------------------------------------------------------------------ joining (Android + iOS)

/**
 * Joins the host's hotspot, then finds the host by probing the addresses in the QR and
 * registers it with the engine (no Bonjour needed).
 */
export async function joinFromQr(
  engine: SyncEngine,
  inv: NetInvite,
  onStatus: (text: string) => void,
): Promise<{ reachable: boolean; tripId?: string }> {
  if (!Hotspot) throw new Error('This build has no offline network support.');
  onStatus(`Joining "${inv.ssid}"…`);
  await Hotspot.joinNetwork(inv.ssid, inv.password, inv.security);
  diag.log(`joined network "${inv.ssid}"`);
  if (!engine.isRunning) await engine.start();
  // Join the trip first, so the host's tags match and sync starts as soon as we connect.
  const tripId = inv.trip ? await engine.joinAlbum(inv.trip) : undefined;
  const tags = tripId ? [...new Set([...inv.tags, engine.debugInfo().albums.find((a) => a.id === tripId)!.tag])] : inv.tags;

  onStatus('Looking for the host phone…');
  const deadline = Date.now() + 30_000;
  let found: string | null = null;
  while (!found && Date.now() < deadline) {
    for (const host of inv.hosts) {
      try {
        const sock = await probe(host, inv.port, 2500);
        sock.destroy();
        found = host;
        break;
      } catch {
        // not this address (or DHCP not done yet)
      }
    }
    if (!found) await new Promise((r) => setTimeout(r, 1500));
  }
  const host = found ?? inv.hosts[0];
  if (host) {
    engine.addPeer({ deviceId: inv.deviceId, host, port: inv.port, tags, via: 'tcp' });
  }
  diag.log(found ? `host reachable at ${found}:${inv.port}` : `host not reachable yet; will keep retrying ${host}`);
  // A fixed network can be rejoined later without scanning (minus the trip key).
  if (inv.fixed) setLastNet(encodeNetInvite({ ...inv, trip: undefined, hosts: found ? [found, ...inv.hosts.filter((h) => h !== found)] : inv.hosts }));
  setState({ mode: 'joined', ssid: inv.ssid, hostReachable: !!found });
  return { reachable: !!found, tripId };
}

/** Joins the last fixed offline network again, without scanning its code. */
export async function rejoinLastNetwork(engine: SyncEngine, onStatus: (text: string) => void): Promise<{ reachable: boolean }> {
  const inv = offlineNetwork.lastNetwork();
  if (!inv) throw new Error('No saved offline network.');
  return joinFromQr(engine, inv, onStatus);
}

/**
 * After a network change: if we're back on the saved offline network (the phone rejoined it
 * by itself), find its host directly. Bonjour usually does too; this is quicker and works on
 * hotspots that drop multicast.
 */
export async function tryLastHost(engine: SyncEngine): Promise<void> {
  const inv = offlineNetwork.lastNetwork();
  if (!inv || !engine.isRunning || state.mode === 'hosting') return;
  for (const host of inv.hosts) {
    try {
      const sock = await probe(host, inv.port, 1500);
      sock.destroy();
      diag.log(`saved network host found at ${host}:${inv.port}`);
      engine.addPeer({ deviceId: inv.deviceId, host, port: inv.port, tags: inv.tags, via: 'tcp' }, false);
      return;
    } catch {
      // not on that network (or the host's address changed; Bonjour will find it)
    }
  }
}

export async function leaveNetwork(): Promise<void> {
  await Hotspot?.leaveNetwork();
  setState({ mode: 'idle' });
}
