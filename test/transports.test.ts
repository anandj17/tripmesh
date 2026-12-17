import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeInvite, encodeInvite, equalBytes, sha256Hex } from '../src/core';
import {
  Device,
  FakeLinkHub,
  FakeNetwork,
  fakePhoto,
  makeDevice,
  makeMixedDevice,
  sleep,
  waitFor,
} from './harness';

async function shareAlbum(owner: Device, ...others: Device[]): Promise<string> {
  const id = await owner.engine.createAlbum('Offline trip');
  const st = owner.engine.getAlbum(id)!;
  const inv = decodeInvite(encodeInvite({ albumId: st.id, name: st.name, key: st.key }))!;
  for (const o of others) await o.engine.joinAlbum(inv);
  return id;
}

const hasAll = (d: Device, album: string, ids: string[]) =>
  ids.every((id) => d.engine.hasFile(album, 'thumb', id) && d.engine.hasFile(album, 'full', id));

test('photos sync over a Multipeer-style message link (no IP network)', async () => {
  const hub = new FakeLinkHub();
  const net = new FakeNetwork('link');
  const A = await makeMixedDevice('Alice', { link: { net, hub } });
  const B = await makeMixedDevice('Bob', { link: { net, hub } });
  try {
    const album = await shareAlbum(A, B);
    const photos = [fakePhoto(900_000), fakePhoto(20_000)];
    const ids: string[] = [];
    for (const p of photos) ids.push((await A.engine.addPhoto(album, p))!);

    await Promise.all([A.engine.start(), B.engine.start()]);
    await waitFor(() => hasAll(B, album, ids), 'B has A photos over the link');
    photos.forEach((p, i) => assert.ok(equalBytes(B.store.file(album, 'full', ids[i])!, p.full)));

    await sleep(1000); // retries must not pile up duplicate sessions
    assert.equal(A.engine.countSessions(B.engine.identity.deviceId, album), 1);
    assert.equal(B.engine.countSessions(A.engine.identity.deviceId, album), 1);
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop()]);
  }
});

test('relay across transports: link-only A -> B (link + Wi-Fi) -> Wi-Fi-only C', async () => {
  const hub = new FakeLinkHub();
  const linkNet = new FakeNetwork('link');
  const wifi = new FakeNetwork('ip');
  const A = await makeMixedDevice('Alice (iPhone, no Wi-Fi)', { link: { net: linkNet, hub } });
  const B = await makeMixedDevice('Bob (iPhone on Wi-Fi)', { link: { net: linkNet, hub }, tcp: wifi });
  const C = await makeMixedDevice('Cara (Android on Wi-Fi)', { tcp: wifi });
  try {
    const album = await shareAlbum(A, B, C);
    const id = (await A.engine.addPhoto(album, fakePhoto(600_000)))!;
    await Promise.all([A.engine.start(), B.engine.start(), C.engine.start()]);

    await waitFor(() => hasAll(C, album, [id]), 'C gets A photo through B');
    assert.equal(sha256Hex(C.store.file(album, 'full', id)!), id);
    await waitFor(() => B.engine.getStatus(album).nearby === 2, 'B sees both A and C');
    assert.equal(A.engine.getStatus(album).nearby, 1);
    assert.equal(C.engine.getStatus(album).nearby, 1);
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop(), C.engine.stop()]);
  }
});

test('a dropped link closes the session and reconnects when back in range', async () => {
  const hub = new FakeLinkHub();
  const net = new FakeNetwork('link');
  const A = await makeMixedDevice('Alice', { link: { net, hub } });
  const B = await makeMixedDevice('Bob', { link: { net, hub } });
  try {
    const album = await shareAlbum(A, B);
    const first = (await A.engine.addPhoto(album, fakePhoto(10_000)))!;
    await Promise.all([A.engine.start(), B.engine.start()]);
    await waitFor(() => hasAll(B, album, [first]), 'first photo');

    hub.leave(A.engine.identity.deviceId);
    await waitFor(() => B.engine.getStatus(album).nearby === 0, 'B notices A left');
    const second = (await A.engine.addPhoto(album, fakePhoto(10_000)))!;
    await sleep(500);
    assert.equal(B.engine.hasFile(album, 'full', second), false);

    hub.enter(A.engine.identity.deviceId);
    await waitFor(() => hasAll(B, album, [second]), 'second photo after reconnect');
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop()]);
  }
});

test('a peer added by hand (hotspot QR) syncs without discovery and survives restart', async () => {
  // Separate networks: discovery never lets them see each other, like mDNS blocked on a hotspot.
  const A = await makeDevice(new FakeNetwork(), 'Host');
  const B = await makeDevice(new FakeNetwork(), 'Guest');
  try {
    const album = await shareAlbum(A, B);
    const one = (await A.engine.addPhoto(album, fakePhoto(50_000)))!;
    await Promise.all([A.engine.start(), B.engine.start()]);
    await sleep(500);
    assert.equal(B.engine.getStatus(album).nearby, 0, 'no discovery between them');

    const info = A.engine.debugInfo();
    B.engine.addPeer({
      deviceId: A.engine.identity.deviceId,
      host: '127.0.0.1',
      port: info.port,
      tags: info.albums.map((a) => a.tag),
      via: 'tcp',
    });
    await waitFor(() => hasAll(B, album, [one]), 'B syncs with the hand-added host');

    await B.engine.stop();
    const two = (await A.engine.addPhoto(album, fakePhoto(50_000)))!;
    await B.engine.start();
    await waitFor(() => hasAll(B, album, [two]), 'sticky peer reconnects after restart');
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop()]);
  }
});

test('offline network QR round-trips and rejects other codes', async () => {
  const { encodeNetInvite, decodeNetInvite } = await import('../src/core');
  const inv = {
    ssid: 'AndroidShare_1234',
    password: 'p@ss wörd',
    security: 'wpa2' as const,
    hosts: ['192.168.43.1', '10.0.0.5'],
    port: 47300,
    deviceId: 'ab'.repeat(16),
    tags: ['0123456789abcdef'],
  };
  assert.deepEqual(decodeNetInvite(encodeNetInvite(inv)), inv);
  assert.equal(decodeNetInvite('tripmesh:1:abc'), null);
  assert.equal(decodeNetInvite('tripmesh-net:1:!!!'), null);
});

test('codes shared before the rename (tripsync:…) still work', async () => {
  const { decodeInvite, decodeNetInvite, encodeInvite, encodeNetInvite } = await import('../src/core');
  const inv = { albumId: 'a1', name: 'Goa', key: Buffer.alloc(32, 3).toString('base64') };
  const fresh = encodeInvite(inv);
  assert.ok(fresh.startsWith('tripmesh:1:'));
  assert.deepEqual(decodeInvite(fresh.replace('tripmesh:1:', 'tripsync:1:')), inv);
  const net = { ssid: 'S', password: 'p', security: 'wpa2' as const, hosts: [], port: 1, deviceId: 'd', tags: [] };
  const n = encodeNetInvite(net);
  assert.ok(n.startsWith('tripmesh-net:1:'));
  assert.deepEqual(decodeNetInvite(n.replace('tripmesh-net:1:', 'tripsync-net:1:')), net);
});
