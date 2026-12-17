import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Network from 'expo-network';
import type { SyncEngine } from '../core';
import { diag } from '../rn/diagnostics';
import { offlineNetwork } from '../rn/offlineNetwork';
import type { IconName, Tone } from './components';
import { plural } from './format';
import { useEngineVersion } from './useEngine';

export type IssueAction = 'openSettings' | 'network' | 'diagnostics' | 'dismissWarning';

export interface Issue {
  id: string;
  tone: 'negative' | 'warning' | 'info';
  title: string;
  body?: string;
  action?: { kind: IssueAction; label: string };
}

export interface Status {
  text: string;
  tone: Tone;
  icon?: IconName;
}

// ---- device network type (Wi-Fi or not), shared by all screens
let netType: string = 'UNKNOWN';
const netListeners = new Set<() => void>();
Network.getNetworkStateAsync()
  .then((s) => {
    netType = s.type ?? 'UNKNOWN';
    netListeners.forEach((f) => f());
  })
  .catch(() => {});
Network.addNetworkStateListener((s) => {
  netType = s.type ?? 'UNKNOWN';
  netListeners.forEach((f) => f());
});

/** True when this phone is on Wi-Fi (or on/hosting an offline network). */
export function isOnWifi(): boolean {
  return netType === Network.NetworkStateType.WIFI || offlineNetwork.state.mode !== 'idle';
}

function nameOf(engine: SyncEngine, deviceId: string): string {
  for (const a of engine.getAlbums()) {
    const m = a.members[deviceId];
    if (m?.name) return m.name;
  }
  return 'A nearby phone';
}

/** Re-renders on anything that can change connection health. */
function useHealthTick(engine: SyncEngine, tripId?: string): void {
  useEngineVersion(engine, tripId);
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    netListeners.add(bump);
    const unsubDiag = diag.subscribe(bump);
    const unsubNet = offlineNetwork.subscribe(bump);
    const timer = setInterval(bump, 4000);
    return () => {
      netListeners.delete(bump);
      unsubDiag();
      unsubNet();
      clearInterval(timer);
    };
  }, []);
}

/** Problems, most serious first. With tripId, peer problems are limited to that trip. */
export function useHealth(engine: SyncEngine, tripId?: string): { issues: Issue[]; status: Status } {
  useHealthTick(engine, tripId);
  const issues: Issue[] = [];
  const net = offlineNetwork.state;
  const conn = engine.connectionIssues();
  const info = engine.debugInfo();
  const tripTag = tripId ? info.albums.find((a) => a.id === tripId)?.tag : undefined;
  const relevant = (deviceId: string) =>
    !tripTag || info.peers.some((p) => p.deviceId === deviceId && p.tags.includes(tripTag));

  if (diag.engineError) {
    issues.push({
      id: 'engine',
      tone: 'negative',
      title: "Sync couldn't start",
      body: diag.engineError,
      action: { kind: 'diagnostics', label: 'See details' },
    });
  }
  if (Platform.OS === 'ios' && diag.localNetwork === 'denied') {
    issues.push({
      id: 'localNetwork',
      tone: 'negative',
      title: 'Local Network access is off',
      body: "TripMesh can't see phones on your Wi-Fi. Turn on Local Network for TripMesh in Settings.",
      action: { kind: 'openSettings', label: 'Open Settings' },
    });
  }
  for (const v of conn.versionMismatch) {
    if (!relevant(v.deviceId) && tripTag) continue;
    const newer = v.theirVersion > v.ourVersion;
    issues.push({
      id: `version-${v.deviceId}`,
      tone: 'negative',
      title: `${nameOf(engine, v.deviceId)} has ${newer ? 'a newer' : 'an older'} TripMesh`,
      body: newer ? 'Update TripMesh on this phone to sync with them.' : 'Ask them to update TripMesh to sync with you.',
    });
  }
  if (offlineNetwork.lastWarning) {
    issues.push({
      id: 'netWarning',
      tone: 'warning',
      title: offlineNetwork.lastWarning,
      action: { kind: 'dismissWarning', label: 'Dismiss' },
    });
  }
  const onWifi = netType === Network.NetworkStateType.WIFI || net.mode !== 'idle';
  if (!onWifi && engine.getAlbums().length > 0 && netType !== 'UNKNOWN') {
    issues.push(
      Platform.OS === 'ios'
        ? {
            id: 'noWifi',
            tone: 'info',
            title: 'Not on Wi-Fi',
            body: 'Nearby iPhones can still sync. For Android phones, join the same Wi-Fi or an offline network.',
            action: { kind: 'network', label: 'Offline network' },
          }
        : {
            id: 'noWifi',
            tone: 'warning',
            title: 'Not on Wi-Fi',
            body: 'Join the same Wi-Fi as your group, or create an offline network. No internet needed.',
            action: { kind: 'network', label: 'Offline network' },
          },
    );
  } else if (diag.published.startsWith('FAILED') && net.mode === 'idle') {
    issues.push({
      id: 'publish',
      tone: 'warning',
      title: 'Other phones may not find this one',
      body: "Announcing this phone on Wi-Fi failed. You can still connect to others, or use an offline network.",
      action: { kind: 'diagnostics', label: 'See details' },
    });
  }
  for (const u of conn.unreachable) {
    if (!relevant(u.deviceId)) continue;
    issues.push({
      id: `unreachable-${u.deviceId}`,
      tone: 'warning',
      title: `Can't connect to ${nameOf(engine, u.deviceId)}`,
      body:
        u.via === 'mpc'
          ? 'Keep both iPhones close with Wi-Fi and Bluetooth on.'
          : 'This Wi-Fi may block phone-to-phone connections (common on hotel and public Wi-Fi). Try an offline network.',
      action: u.via === 'mpc' ? undefined : { kind: 'network', label: 'Offline network' },
    });
  }

  return { issues, status: tripId ? tripStatus(engine, tripId) : globalStatus(engine) };
}

function tripStatus(engine: SyncEngine, tripId: string): Status {
  if (!engine.isRunning) return { text: 'Paused', tone: 'neutral', icon: 'pause' };
  if (engine.isDisconnected(tripId)) return { text: 'Disconnected', tone: 'accent', icon: 'pause-circle-outline' };
  const { nearby, syncing } = engine.getStatus(tripId);
  if (nearby > 0) {
    return syncing
      ? { text: `Syncing with ${plural(nearby, 'person', 'people')}`, tone: 'primary', icon: 'sync' }
      : { text: `${nearby} nearby · up to date`, tone: 'positive', icon: 'checkmark-circle' };
  }
  const memberIds = Object.keys(engine.getAlbum(tripId)?.members ?? {});
  // Bluetooth heard someone from this trip, but we have no connection yet (discovery is
  // restarted when that happens, so this is usually brief).
  const heard = memberIds.filter((id) => Date.now() - (diag.bluetoothSeen.get(id) ?? 0) < 120_000);
  if (heard.length > 0) {
    const who = heard.length === 1 ? engine.memberName(tripId, heard[0]) : plural(heard.length, 'person', 'people');
    return { text: `${who} ${heard.length === 1 ? 'is' : 'are'} nearby · connecting`, tone: 'primary', icon: 'bluetooth' };
  }
  const members = memberIds.length;
  return members > 1
    ? { text: 'No one nearby', tone: 'neutral', icon: 'radio-outline' }
    : { text: 'Only you so far', tone: 'neutral', icon: 'person-outline' };
}

function globalStatus(engine: SyncEngine): Status {
  const net = offlineNetwork.state;
  if (net.mode === 'hosting') return { text: 'Hosting offline network', tone: 'primary', icon: 'radio-outline' };
  if (net.mode === 'joined') return { text: `On “${net.ssid}”`, tone: 'primary', icon: 'radio-outline' };
  const people = new Set(engine.debugInfo().sessions.map((s) => s.peerId)).size;
  if (people > 0) return { text: `${plural(people, 'phone')} connected`, tone: 'positive', icon: 'checkmark-circle' };
  return netType === Network.NetworkStateType.WIFI
    ? { text: 'On Wi-Fi', tone: 'neutral', icon: 'wifi-outline' }
    : { text: 'Not on Wi-Fi', tone: 'neutral', icon: 'cloud-offline-outline' };
}
