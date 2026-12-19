// Renders one real TripMesh screen with sample data. URL params:
//   screen = onboarding | trips | trip | info | invite | network | expenses | split | settle | games
//   os     = ios | android   (platform labels and advice follow it)
//   w, h   = viewport in CSS px (default 390×844)
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Animated, Platform, View } from 'react-native';

const params = new URLSearchParams(location.search);
const OS = (params.get('os') ?? 'ios') as 'ios' | 'android';
(Platform as { OS: string }).OS = OS; // before the screens read it

// Screenshots: every animation jumps to its end state so nothing is caught mid-fade.
// Loops (drifting clouds, pulses) stay at rest.
type Anim = { start(cb?: (r: { finished: boolean }) => void): void; stop(): void; reset(): void };
const settle = (v: Animated.Value, cfg: { toValue: number }): Anim => ({
  start(cb) {
    v.setValue(cfg.toValue);
    cb?.({ finished: true });
  },
  stop() {},
  reset() {},
});
const A = Animated as unknown as Record<string, unknown>;
A.timing = settle;
A.spring = settle;
A.loop = (): Anim => ({ start() {}, stop() {}, reset() {} });

import { splitByPercent, splitEqual, SyncEngine } from '../../../src/core';
import type { ExpenseData } from '../../../src/core';
import type { AlbumState, Store } from '../../../src/core';
import { offlineNetwork } from '../../../src/rn/offlineNetwork';
import { sceneFor, SCENES } from '../../../src/ui/art/Scenes';
import { InviteScreen } from '../../../src/ui/InviteScreen';
import { ExpenseEditScreen } from '../../../src/ui/ExpenseEditScreen';
import { NetworkScreen } from '../../../src/ui/NetworkScreen';
import { SettleUpScreen } from '../../../src/ui/SettleUpScreen';
import { TroubleshootScreen } from '../../../src/ui/TroubleshootScreen';
import { OnboardingScreen } from '../../../src/ui/OnboardingScreen';
import { colors } from '../../../src/ui/theme';
import { ToastProvider } from '../../../src/ui/toast';
import { TripInfoScreen } from '../../../src/ui/TripInfoScreen';
import { TripScreen } from '../../../src/ui/TripScreen';
import { TripsScreen } from '../../../src/ui/TripsScreen';

class MemoryStore implements Store {
  albums = new Map<string, AlbumState>();
  files = new Map<string, Uint8Array>();
  async loadAlbums() { return [...this.albums.values()]; }
  saveAlbum(s: AlbumState) { this.albums.set(s.id, s); }
  async listFiles(a: string, k: string) { return [...this.files.keys()].filter((x) => x.startsWith(`${a}|${k}|`)).map((x) => x.split('|')[2]); }
  async readFile(a: string, k: string, id: string) { return this.files.get(`${a}|${k}|${id}`) ?? null; }
  async writeFile(a: string, k: string, id: string, d: Uint8Array) { this.files.set(`${a}|${k}|${id}`, d); }
  async deleteFile(a: string, k: string, id: string) { this.files.delete(`${a}|${k}|${id}`); }
  async usage() { return { thumbBytes: 0, fullBytes: 0 }; }
  async deleteAlbum() {}
}

const screen = params.get('screen') ?? 'trips';
const W = Number(params.get('w') ?? 390);
const H = Number(params.get('h') ?? 844);

/** Fictional sample people. */
const FRIENDS = [
  { deviceId: 'f1', name: 'Kabir Mehta', platform: 'android' },
  { deviceId: 'f2', name: 'Meera Iyer', platform: 'ios' },
  { deviceId: 'f3', name: 'Arjun Rao', platform: 'android' },
  { deviceId: 'f4', name: 'Sana Khan', platform: 'ios' },
  { deviceId: 'f5', name: 'Dev Patel', platform: 'ios' },
] as const;

const TRIPS: [name: string, members: number, photos: number][] = [
  ['Goa with the college gang', 5, 15],
  ['Manali winter escape', 3, 9],
  ['Rajasthan road trip', 4, 6],
  ['Coorg weekend camping', 2, 4],
];

async function main() {
  const engine = new SyncEngine({
    identity: { deviceId: 'me000000', name: 'Riya Sharma', platform: OS, caps: { bgSync: OS === 'android', alerts: true } },
    store: new MemoryStore(),
    transport: { listen: async () => 1, connect: async () => { throw new Error('offline'); }, stopListening: async () => {} },
    discovery: { publish: async () => {}, onPeer: () => {}, onPeerLost: () => {}, stop: async () => {} },
  });
  await engine.init();
  await engine.start();

  const ids: string[] = [];
  const uri = new Map<string, string>();
  const all = SCENES.flatMap((k) => [0, 1, 2, 3, 4, 5].map((i) => `photos/${k}${i}.svg`));
  for (const [name, nMembers, nPhotos] of [...TRIPS].reverse()) {
    const id = await engine.createAlbum(name);
    ids.unshift(id);
    const st = engine.getAlbum(id)!;
    for (const f of FRIENDS.slice(0, nMembers)) st.members[f.deviceId] = { ...f, lastSeen: Date.now() - 3_600_000 };
    const own = sceneFor(name, id);
    for (let i = 0; i < nPhotos; i++) {
      const pid = await engine.addPhoto(id, { full: new Uint8Array([1, i]), thumb: new Uint8Array([2, i]), width: 300, height: 300, createdAt: Date.now() - i * 60_000 });
      // Mostly the trip's own scene, with a few others mixed in.
      if (pid) uri.set(pid, i < 6 ? `photos/${own}${i}.svg` : all[(i * 7) % all.length]);
    }
  }
  const goa = ids[0];

  // Goa's books: equal, exact and percent splits, and one payment back.
  const ME = 'me000000';
  const everyone = [ME, ...FRIENDS.map((f) => f.deviceId)];
  const day = 86_400_000;
  const spend = (title: string, rupees: number, paidBy: string, daysAgo: number, how: Pick<ExpenseData, 'split' | 'splitMode' | 'percents'>) =>
    engine.addRecord(goa, 'expense', { title, amount: rupees * 100, currency: 'INR', paidBy, date: Date.now() - daysAgo * day, ...how } satisfies ExpenseData);
  const villa = { [ME]: 2000, f1: 2000, f2: 2000, f3: 1500, f4: 1500, f5: 1000 };
  const villaId = spend('Villa in Anjuna, 3 nights', 18000, 'f2', 3, { split: splitByPercent(1_800_000, villa), splitMode: 'percent', percents: villa });
  spend('Scooters and fuel', 7200, 'f1', 3, { split: splitEqual(720_000, everyone), splitMode: 'equal' });
  spend('Parasailing at Calangute', 6000, 'f3', 2, { split: { [ME]: 200_000, f1: 200_000, f3: 200_000 }, splitMode: 'exact' });
  spend('Beach shack dinner', 9600, ME, 1, { split: splitEqual(960_000, everyone), splitMode: 'equal' });
  spend('Sunset cruise tickets', 2400, ME, 0, { split: splitEqual(240_000, [ME, 'f2', 'f4', 'f5']), splitMode: 'equal' });
  engine.addRecord(goa, 'settlement', { from: 'f5', to: 'f2', amount: 200_000, currency: 'INR', date: Date.now() - 1 * day });
  // Pretend three friends are nearby on the first trip and one on the second.
  engine.getStatus = (id: string) => ({ nearby: id === goa ? 3 : id === ids[1] ? 1 : 0, syncing: false });
  engine.debugSessions = () =>
    FRIENDS.slice(0, 3).map((f) => ({ peerId: f.deviceId, albumId: goa, initiator: 'me000000', via: OS === 'ios' && f.platform === 'ios' ? 'mpc' : 'tcp' }));

  if (screen === 'network') {
    Object.assign(offlineNetwork, {
      state: { mode: 'hosting', ssid: 'TripMesh-Goa', password: 'sunset-4821', qr: `tripmesh-net:TripMesh-Goa:sunset-4821:${goa}`, hosts: ['192.168.49.1'], tripId: goa },
    });
  }

  const fileStore = { uriFor: (_a: string, _k: string, id: string) => uri.get(id) ?? null } as never;
  const nav = { push() {}, pop() {}, replace() {}, popTo() {} };
  const el =
    screen === 'onboarding' ? <OnboardingScreen onDone={() => {}} />
    : screen === 'trips' ? <TripsScreen engine={engine} nav={nav} />
    : screen === 'trip' ? <TripScreen engine={engine} store={fileStore} tripId={goa} tab="photos" nav={nav} />
    : screen === 'info' ? <TripInfoScreen engine={engine} tripId={goa} nav={nav} />
    : screen === 'invite' ? <InviteScreen engine={engine} tripId={goa} nav={nav} />
    : screen === 'network' ? <NetworkScreen engine={engine} nav={nav} />
    : screen === 'expenses' ? <TripScreen engine={engine} store={fileStore} tripId={goa} tab="expenses" nav={nav} />
    : screen === 'split' ? <ExpenseEditScreen engine={engine} tripId={goa} expenseId={villaId} nav={nav} />
    : screen === 'settle' ? <SettleUpScreen engine={engine} tripId={goa} nav={nav} />
    : screen === 'games' ? <TripScreen engine={engine} store={fileStore} tripId={goa} tab="games" nav={nav} />
    : screen === 'troubleshoot' ? <TroubleshootScreen engine={engine} nav={nav} tripId={goa} />
    : null;

  createRoot(document.getElementById('root')!).render(
    <View style={{ width: W, height: H, backgroundColor: colors.bg, overflow: 'hidden' }}>
      <ToastProvider>{el}</ToastProvider>
    </View>,
  );
}

main().catch((e) => {
  document.body.innerText = String(e?.stack ?? e);
});
