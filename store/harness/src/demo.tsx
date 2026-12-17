// Renders one real TripMesh screen in a state of the demo video (two phones in a Meghalaya trip).
// URL params:
//   os       ios | android            me    this phone's person: rohan | priya
//   screen   trips | newtrip | trip | network | scan | info | invite
//   notrip   1 = no trips yet         joined 1 = the other person is a member
//   mine     photos this person added (full size here)
//   theirs   photos the other person added that this phone shows
//   thumbs   how many of `theirs` have a preview here (default all); the rest show as loading
//   nearby   how many members are connected now
//   group    1 = all ten friends are members (for Trip details)
//   progress previews | full | sending   (fakes the sync panel)
//   toast    text of a toast to show     tone  success | info
import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Animated, Platform, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

const params = new URLSearchParams(location.search);
const num = (k: string, d = 0) => Number(params.get(k) ?? d);
const OS = (params.get('os') ?? 'ios') as 'ios' | 'android';
(Platform as { OS: string }).OS = OS;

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

import { encodeNetInvite, SyncEngine } from '../../../src/core';
import type { AlbumState, Store } from '../../../src/core';
import { offlineNetwork } from '../../../src/rn/offlineNetwork';
import { InviteScreen } from '../../../src/ui/InviteScreen';
import { NetworkScreen } from '../../../src/ui/NetworkScreen';
import { ScanScreen } from '../../../src/ui/ScanScreen';
import { colors } from '../../../src/ui/theme';
import { ToastProvider, useToast } from '../../../src/ui/toast';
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

/** Fictional people. Rohan (Android) and Priya (iPhone) are the two demo phones; ten in all, 4 Android and 6 iPhone. */
const PEOPLE = {
  rohan: { deviceId: 'rohan001', name: 'Rohan', platform: 'android' as const, scene: 'forest' },
  priya: { deviceId: 'priya001', name: 'Priya', platform: 'ios' as const, scene: 'mountains' },
};
const REST = [
  ['Arjun', 'android'], ['Kabir', 'android'], ['Neha', 'android'],
  ['Meera', 'ios'], ['Sana', 'ios'], ['Dev', 'ios'], ['Ishaan', 'ios'], ['Tara', 'ios'],
] as const;
const SSID = 'TripMesh-4K7Q';
const PASS = 'mawlynnong21';

/** Shows a toast once, on mount. */
function Toast({ text, tone }: { text: string; tone: 'success' | 'info' }) {
  const toast = useToast();
  useEffect(() => {
    toast(text, tone);
  }, []);
  return null;
}

async function main() {
  const meKey = (params.get('me') ?? 'priya') as keyof typeof PEOPLE;
  const me = PEOPLE[meKey];
  const other = PEOPLE[meKey === 'rohan' ? 'priya' : 'rohan'];
  const engine = new SyncEngine({
    identity: { deviceId: me.deviceId, name: me.name, platform: OS, caps: { bgSync: OS === 'android', alerts: true } },
    store: new MemoryStore(),
    transport: { listen: async () => 47300, connect: async () => { throw new Error('offline'); }, stopListening: async () => {} },
    discovery: { publish: async () => {}, onPeer: () => {}, onPeerLost: () => {}, stop: async () => {} },
  });
  await engine.init();
  await engine.start();

  const screen = params.get('screen') ?? 'trips';
  const uri = new Map<string, string>();
  let trip = '';
  if (params.get('notrip') !== '1') {
    trip = await engine.createAlbum('Meghalaya');
    const st = engine.getAlbum(trip)!;
    const now = Date.now();
    if (params.get('joined') === '1' || params.get('group') === '1') {
      st.members[other.deviceId] = { deviceId: other.deviceId, name: other.name, platform: other.platform, lastSeen: now };
    }
    if (params.get('group') === '1') {
      REST.forEach(([name, platform], i) => {
        st.members[`f${i}`] = { deviceId: `f${i}`, name, platform, lastSeen: now - (i + 1) * 3_600_000 };
      });
    }
    const theirs = num('theirs');
    const thumbs = num('thumbs', theirs);
    // Newest first in the grid: their photos are newer when they arrive after mine.
    const add = async (who: typeof me, i: number, at: number, hasThumb: boolean) => {
      const pid = await engine.addPhoto(trip, { full: new Uint8Array([who === me ? 1 : 2, i]), thumb: new Uint8Array([3, i]), width: 300, height: 300, createdAt: at });
      if (!pid) return;
      if (who !== me) Object.assign(st.records[pid], { author: who.deviceId, authorName: who.name });
      if (hasThumb) uri.set(pid, `photos/${who.scene}${i % 6}.svg`);
    };
    for (let i = 0; i < num('mine'); i++) await add(me, i, now - 900_000 - i * 60_000, true);
    for (let i = 0; i < theirs; i++) await add(other, i, now - i * 60_000, i < thumbs);
  }

  const nearby = num('nearby');
  engine.getStatus = () => ({ nearby, syncing: !!params.get('progress') });
  engine.debugSessions = () =>
    nearby ? [{ peerId: other.deviceId, albumId: trip, initiator: me.deviceId, via: 'tcp' }] : [];

  const theirs = num('theirs');
  const thumbs = num('thumbs', theirs);
  const progress = params.get('progress');
  const base = engine.getProgress.bind(engine);
  engine.getProgress = (id: string) => {
    const p = { ...base(id), thumbsMissing: 0, fullMissing: 0, downloading: [], uploading: 0 } as ReturnType<typeof base>;
    if (progress === 'previews') return { ...p, thumbsMissing: theirs - thumbs, fullMissing: theirs, downloading: [{ id: 'x', kind: 'thumb', received: 0 }] };
    if (progress === 'full') return { ...p, fullMissing: Math.ceil(theirs / 2), downloading: [{ id: 'x', kind: 'full', received: 2_400_000, total: 4_100_000 }] };
    if (progress === 'sending') return { ...p, uploading: num('mine') };
    return p;
  };

  const album = trip ? engine.getAlbum(trip) : null;
  const net = album
    ? encodeNetInvite({ ssid: SSID, password: PASS, security: 'wpa2', hosts: ['192.168.49.1'], port: 47300, deviceId: PEOPLE.rohan.deviceId, tags: [], fixed: true, trip: { albumId: album.id, name: album.name, key: album.key } as never })
    : '';
  if (screen === 'network') {
    Object.assign(offlineNetwork, { state: { mode: 'hosting', ssid: SSID, password: PASS, qr: net, hosts: ['192.168.49.1'], tripId: trip, fixed: true } });
  }
  // The iPhone's camera, pointed at Rohan's phone showing the network code.
  (globalThis as Record<string, unknown>).__camera = () => (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1d2b2e' }}>
      <View style={{ padding: 18, backgroundColor: '#fff', borderRadius: 18, transform: [{ rotate: '-4deg' }] }}>
        <QRCode value={net || 'tripmesh'} size={170} ecl="M" />
      </View>
      <View style={{ position: 'absolute', width: 250, height: 250, borderRadius: 24, borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)' }} />
    </View>
  );

  const fileStore = { uriFor: (_a: string, _k: string, id: string) => uri.get(id) ?? null } as never;
  const nav = { push() {}, pop() {}, replace() {}, popTo() {} };
  const el =
    screen === 'trips' || screen === 'newtrip' ? <TripsScreen engine={engine} nav={nav} />
    : screen === 'trip' ? <TripScreen engine={engine} store={fileStore} tripId={trip} tab="photos" nav={nav} />
    : screen === 'info' ? <TripInfoScreen engine={engine} tripId={trip} nav={nav} />
    : screen === 'invite' ? <InviteScreen engine={engine} tripId={trip} nav={nav} />
    : screen === 'network' ? <NetworkScreen engine={engine} nav={nav} />
    : screen === 'scan' ? <ScanScreen engine={engine} nav={nav} />
    : null;

  const toast = params.get('toast');
  createRoot(document.getElementById('root')!).render(
    <View style={{ width: num('w', 390), height: num('h', 844), backgroundColor: colors.bg, overflow: 'hidden' }}>
      <ToastProvider>
        {el}
        {toast ? <Toast text={toast} tone={(params.get('tone') as 'success' | 'info') ?? 'success'} /> : null}
      </ToastProvider>
    </View>,
  );

  if (screen === 'newtrip') {
    // Open the New trip sheet and type the name, like a person would.
    await new Promise((r) => setTimeout(r, 300));
    const byText = (t: string) => [...document.querySelectorAll<HTMLElement>('div,span')].reverse().find((e) => e.textContent === t);
    byText('New trip')?.click();
    await new Promise((r) => setTimeout(r, 300));
    const input = document.querySelector('input') as HTMLInputElement | null;
    if (input) {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, 'Meghalaya');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  (window as unknown as { __ready: boolean }).__ready = true;
}

main().catch((e) => {
  document.body.innerText = String(e?.stack ?? e);
});
