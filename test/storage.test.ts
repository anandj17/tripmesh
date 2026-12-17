import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeInvite, decodeNetInvite, encodeInvite, encodeNetInvite } from '../src/core';
import { Device, FakeLinkHub, FakeNetwork, fakePhoto, makeDevice, makeMixedDevice, sleep, waitFor } from './harness';

async function group(platforms: ('ios' | 'android')[]) {
  const net = new FakeNetwork();
  const devices: Device[] = [];
  for (const [i, p] of platforms.entries()) devices.push(await makeDevice(net, `P${i}`, undefined, p));
  const trip = await devices[0].engine.createAlbum('Trip');
  const st = devices[0].engine.getAlbum(trip)!;
  const inv = decodeInvite(encodeInvite({ albumId: st.id, name: st.name, key: st.key }))!;
  for (const d of devices.slice(1)) await d.engine.joinAlbum(inv);
  return { devices, trip };
}

const stopAll = (ds: Device[]) => Promise.all(ds.map((d) => d.engine.stop()));
const id = (d: Device) => d.engine.identity.deviceId;

test("members learn each other's phone type, also through relays", async () => {
  const { devices, trip } = await group(['ios', 'android', 'android']);
  const [A, B, C] = devices;
  try {
    await A.engine.start();
    await B.engine.start();
    await waitFor(() => B.engine.getAlbum(trip)!.members[id(A)]?.platform === 'ios', 'B sees A is an iPhone');
    assert.equal(A.engine.getAlbum(trip)!.members[id(B)]?.platform, 'android');
    await A.engine.stop();
    await C.engine.start();
    await waitFor(() => C.engine.getAlbum(trip)!.members[id(A)]?.platform === 'ios', 'C learns it via B');
    assert.equal(B.engine.debugSessions()[0].via, 'tcp');
  } finally {
    await stopAll(devices);
  }
});

test('removing full-size copies keeps previews, is not undone by sync, and can be reversed per photo', async () => {
  const { devices, trip } = await group(['ios', 'android']);
  const [A, B] = devices;
  try {
    const p1 = (await A.engine.addPhoto(trip, fakePhoto(300_000)))!;
    const p2 = (await A.engine.addPhoto(trip, fakePhoto(300_000)))!;
    await A.engine.start();
    await B.engine.start();
    await waitFor(() => B.engine.hasFile(trip, 'full', p1) && B.engine.hasFile(trip, 'full', p2), 'B has both');
    const before = await B.engine.storageUsage(trip);
    assert.ok(before.fullBytes >= 600_000);

    assert.equal(await B.engine.removeFromDevice(trip, [p1], 'full'), 1);
    assert.equal(B.store.file(trip, 'full', p1), undefined);
    assert.ok(B.store.file(trip, 'thumb', p1), 'preview kept');
    assert.equal(B.engine.isFullSkipped(trip, p1), true);
    await sleep(800); // several manifests and retries
    assert.equal(B.engine.hasFile(trip, 'full', p1), false, 'not downloaded again on its own');
    const after = await B.engine.storageUsage(trip);
    assert.ok(after.fullBytes < before.fullBytes);
    assert.equal(B.engine.getProgress(trip).fullSkipped, 1);

    assert.equal(B.engine.downloadFull(trip, p1), true, 'A is connected and has it');
    await waitFor(() => B.engine.hasFile(trip, 'full', p1), 'downloaded on request');
    assert.equal(A.engine.hasFile(trip, 'full', p1), true, 'A unaffected throughout');
  } finally {
    await stopAll(devices);
  }
});

test('hidden photos disappear from this phone only, and can be restored', async () => {
  const { devices, trip } = await group(['android', 'android']);
  const [A, B] = devices;
  try {
    const p = (await A.engine.addPhoto(trip, fakePhoto(50_000)))!;
    await A.engine.start();
    await B.engine.start();
    await waitFor(() => B.engine.hasFile(trip, 'full', p), 'B has it');
    await B.engine.removeFromDevice(trip, [p], 'hide');
    assert.equal(B.engine.getPhotos(trip).length, 0);
    assert.equal(B.engine.getHiddenPhotos(trip).length, 1);
    assert.equal(B.store.file(trip, 'thumb', p), undefined);
    await sleep(600);
    assert.equal(B.engine.hasFile(trip, 'thumb', p), false, 'stays hidden');
    assert.equal(A.engine.getPhotos(trip).length, 1, 'still there for A');

    // Survives a restart (stored in the trip's local prefs).
    await B.engine.stop();
    await B.engine.start();
    await sleep(600);
    assert.equal(B.engine.getPhotos(trip).length, 0);

    B.engine.restorePhotos(trip, [p]);
    await waitFor(() => B.engine.hasFile(trip, 'full', p) && B.engine.getPhotos(trip).length === 1, 'restored');
  } finally {
    await stopAll(devices);
  }
});

test('with auto-download off, only previews sync; progress reports what is waiting', async () => {
  const { devices, trip } = await group(['ios', 'ios']);
  const [A, B] = devices;
  try {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await A.engine.addPhoto(trip, fakePhoto(100_000)))!);
    B.engine.setAutoFull(trip, false);
    await A.engine.start();
    await B.engine.start();
    await waitFor(() => ids.every((x) => B.engine.hasFile(trip, 'thumb', x)), 'previews arrive');
    await sleep(500);
    assert.ok(ids.every((x) => !B.engine.hasFile(trip, 'full', x)), 'no full photos');
    let prog = B.engine.getProgress(trip);
    assert.equal(prog.photos, 3);
    assert.equal(prog.thumbsMissing, 0);
    assert.equal(prog.fullMissing, 0);
    assert.equal(prog.fullSkipped, 3);

    B.engine.downloadFull(trip, ids[1]);
    await waitFor(() => B.engine.hasFile(trip, 'full', ids[1]), 'one on demand');
    prog = B.engine.getProgress(trip);
    assert.equal(prog.fullSkipped, 2);
    assert.ok(prog.bytesIn >= 100_000);

    B.engine.setAutoFull(trip, true);
    await waitFor(() => B.engine.getProgress(trip).fullMissing === 0 && ids.every((x) => B.engine.hasFile(trip, 'full', x)), 'rest after turning it on');
  } finally {
    await stopAll(devices);
  }
});

test('leaving a trip deletes it from this phone only', async () => {
  const { devices, trip } = await group(['android', 'ios']);
  const [A, B] = devices;
  try {
    const p = (await A.engine.addPhoto(trip, fakePhoto(20_000)))!;
    await A.engine.start();
    await B.engine.start();
    await waitFor(() => B.engine.hasFile(trip, 'full', p), 'B has it');
    await B.engine.leaveTrip(trip);
    assert.equal(B.engine.getAlbum(trip), null);
    assert.equal(B.store.albums.size, 0);
    assert.equal(B.store.files.size, 0);
    await waitFor(() => A.engine.getStatus(trip).nearby === 0, 'A no longer connected to B for this trip');
    await sleep(600);
    assert.equal(A.engine.getStatus(trip).nearby, 0, 'and B does not reconnect');
    assert.equal(A.engine.getPhotos(trip).length, 1);
  } finally {
    await stopAll(devices);
  }
});

test('sessions report their transport (Wi-Fi vs iPhone peer-to-peer)', async () => {
  const hub = new FakeLinkHub();
  const linkNet = new FakeNetwork('link');
  const A = await makeMixedDevice('A', { link: { net: linkNet, hub } });
  const B = await makeMixedDevice('B', { link: { net: linkNet, hub } });
  try {
    const trip = await A.engine.createAlbum('T');
    const st = A.engine.getAlbum(trip)!;
    await B.engine.joinAlbum({ albumId: st.id, name: st.name, key: st.key });
    await Promise.all([A.engine.start(), B.engine.start()]);
    await waitFor(() => A.engine.debugSessions().length === 1, 'connected');
    assert.equal(A.engine.debugSessions()[0].via, 'mpc');
    assert.equal(B.engine.debugSessions()[0].via, 'mpc');
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop()]);
  }
});

test('a network code can carry a trip invite', () => {
  const trip = { albumId: 'abc123', name: 'Goa', key: Buffer.alloc(32, 7).toString('base64') };
  const base = { ssid: 'X', password: 'y', security: 'wpa2' as const, hosts: ['10.0.0.1'], port: 47300, deviceId: 'd', tags: [] };
  assert.deepEqual(decodeNetInvite(encodeNetInvite({ ...base, trip })), { ...base, trip });
  assert.deepEqual(decodeNetInvite(encodeNetInvite(base)), base);
  // A host that keeps its network name says so; older codes simply lack the flag.
  assert.deepEqual(decodeNetInvite(encodeNetInvite({ ...base, fixed: true })), { ...base, fixed: true });
  assert.equal(decodeNetInvite(encodeNetInvite({ ...base, fixed: false }))!.fixed, undefined);
});

test("a member's own rename wins even when another phone's clock runs ahead", async () => {
  const { mergeMembers } = await import('../src/core/merge');
  // B saw A at B's clock time 5000 (B runs ahead) and recorded A's old name.
  const local: Record<string, import('../src/core').Member> = {
    a: { deviceId: 'a', name: 'Alice', lastSeen: 5000, profileAt: 900 },
  };
  // A renames at its own clock time 1000, which is "earlier" than B's lastSeen.
  assert.equal(mergeMembers(local, [{ deviceId: 'a', name: 'Alice K', lastSeen: 1000, profileAt: 1000 }]), true);
  assert.equal(local.a.name, 'Alice K');
  assert.equal(local.a.lastSeen, 5000, 'lastSeen keeps the max');
  // An observer's entry (no profileAt) never overrides a profile stamped by the member.
  mergeMembers(local, [{ deviceId: 'a', name: 'Alice', lastSeen: 9000 }]);
  assert.equal(local.a.name, 'Alice K');
  assert.equal(local.a.lastSeen, 9000);
  // Older app versions (no profileAt anywhere) keep the newer-lastSeen rule.
  const legacy: Record<string, import('../src/core').Member> = { b: { deviceId: 'b', name: 'Bo', lastSeen: 10 } };
  mergeMembers(legacy, [{ deviceId: 'b', name: 'Bob', lastSeen: 20 }]);
  assert.equal(legacy.b.name, 'Bob');
});
