import { test } from 'node:test';
import assert from 'node:assert/strict';
import nodeNet from 'node:net';
import {
  albumTag,
  concat,
  decodeInvite,
  encodeFrame,
  encodeInvite,
  encodeMessage,
  fromBase64,
  FRAME_PLAIN,
  FRAME_SEALED,
  FrameDecoder,
  randomBytes,
  seal,
  sha256Hex,
  toBase64,
  equalBytes,
} from '../src/core';
import { Device, FakeNetwork, fakePhoto, makeDevice, sleep, waitFor } from './harness';

async function inviteFor(owner: Device, albumId: string) {
  const st = owner.engine.getAlbum(albumId)!;
  const inv = decodeInvite(encodeInvite({ albumId: st.id, name: st.name, key: st.key }));
  assert.ok(inv, 'invite round-trips');
  return inv;
}

function hasAll(d: Device, albumId: string, ids: string[]) {
  return ids.every((id) => d.engine.hasFile(albumId, 'thumb', id) && d.engine.hasFile(albumId, 'full', id));
}

async function stopAll(...ds: Device[]) {
  await Promise.all(ds.map((d) => d.engine.stop()));
}

test('photos relay A -> B -> C while A is offline, including full files', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice');
  const B = await makeDevice(net, 'Bob');
  const C = await makeDevice(net, 'Cara');
  try {
    const album = await A.engine.createAlbum('Beach trip');
    const inv = await inviteFor(A, album);
    await B.engine.joinAlbum(inv);
    await C.engine.joinAlbum(inv);

    // 3 photos, one larger than several 256 KB chunks.
    const photos = [fakePhoto(1_100_000), fakePhoto(300_000), fakePhoto(10)];
    const ids: string[] = [];
    for (const p of photos) ids.push((await A.engine.addPhoto(album, p))!);

    await A.engine.start();
    await B.engine.start();
    await waitFor(() => hasAll(B, album, ids), 'B has all photos from A');

    await A.engine.stop();
    await C.engine.start();
    await waitFor(() => hasAll(C, album, ids), 'C has all photos via B');

    photos.forEach((p, i) => {
      assert.ok(equalBytes(C.store.file(album, 'full', ids[i])!, p.full), 'full bytes match');
      assert.ok(equalBytes(C.store.file(album, 'thumb', ids[i])!, p.thumb), 'thumb bytes match');
      assert.equal(sha256Hex(C.store.file(album, 'full', ids[i])!), ids[i]);
    });
    const recs = C.engine.getPhotos(album);
    assert.equal(recs.length, 3);
    assert.ok(recs.every((r) => r.author === A.engine.identity.deviceId && r.authorName === 'Alice'));
    const memberNames = Object.values(C.engine.getAlbum(album)!.members).map((m) => m.name).sort();
    assert.deepEqual(memberNames, ['Alice', 'Bob', 'Cara'], 'C learns about A through B');
  } finally {
    await stopAll(A, B, C);
  }
});

test('deletion relays the same way and removes files', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice');
  const B = await makeDevice(net, 'Bob');
  const C = await makeDevice(net, 'Cara');
  try {
    const album = await A.engine.createAlbum('Wedding');
    const inv = await inviteFor(A, album);
    await B.engine.joinAlbum(inv);
    await C.engine.joinAlbum(inv);
    const keep = (await A.engine.addPhoto(album, fakePhoto(50_000)))!;
    const gone = (await A.engine.addPhoto(album, fakePhoto(400_000)))!;

    // Everyone gets both photos.
    await A.engine.start();
    await B.engine.start();
    await C.engine.start();
    await waitFor(() => hasAll(B, album, [keep, gone]) && hasAll(C, album, [keep, gone]), 'initial sync');
    await C.engine.stop();

    // Only the author may delete.
    assert.equal(await B.engine.deletePhoto(album, gone), false);
    assert.equal(await A.engine.deletePhoto(album, gone), true);
    assert.equal(A.store.file(album, 'full', gone), undefined);

    await waitFor(() => B.engine.getAlbum(album)!.records[gone].deleted, 'B sees tombstone');
    await waitFor(() => !B.store.file(album, 'full', gone) && !B.store.file(album, 'thumb', gone), 'B removed files');

    await A.engine.stop();
    await C.engine.start();
    await waitFor(() => C.engine.getAlbum(album)!.records[gone].deleted, 'C sees tombstone via B');
    await waitFor(() => !C.store.file(album, 'full', gone) && !C.store.file(album, 'thumb', gone), 'C removed files');
    assert.ok(hasAll(C, album, [keep]), 'other photo untouched');
    assert.deepEqual(C.engine.getPhotos(album).map((r) => r.id), [keep]);
  } finally {
    await stopAll(A, B, C);
  }
});

test('a device with the wrong album key is rejected', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice');
  const M = await makeDevice(net, 'Mallory');
  try {
    const album = await A.engine.createAlbum('Private');
    await A.engine.addPhoto(album, fakePhoto(1000));
    const real = await inviteFor(A, album);
    // Same album id and name, different key.
    await M.engine.joinAlbum({ ...real, key: toBase64(randomBytes(32)) });

    await A.engine.start();
    await M.engine.start();
    await sleep(1500);
    assert.equal(A.engine.getStatus(album).nearby, 0);
    assert.equal(M.engine.getStatus(album).nearby, 0);
    assert.equal(M.engine.getPhotos(album).length, 0);
    assert.equal(Object.keys(A.engine.getAlbum(album)!.members).length, 1, 'Mallory never became a member');

    // An attacker who learned the public tag but not the key: handshake passes, decryption fails.
    const port = (A.engine as unknown as { port: number }).port;
    const tag = albumTag(fromBase64(real.key));
    const closed = await new Promise<boolean>((resolve) => {
      const sock = nodeNet.connect(port, '127.0.0.1');
      const dec = new FrameDecoder();
      let gotAck = false;
      sock.on('connect', () => {
        const hello = encodeMessage({ t: 'hello', v: 1, tag, from: 'ff'.repeat(16), nonce: toBase64(randomBytes(16)) });
        sock.write(encodeFrame(concat(new Uint8Array([FRAME_PLAIN]), hello)));
      });
      sock.on('data', (b: Buffer) => {
        for (const f of dec.push(new Uint8Array(b))) {
          if (f[0] === FRAME_PLAIN && !gotAck) {
            gotAck = true;
            const bogus = seal(randomBytes(32), encodeMessage({ t: 'hi', name: 'evil' }));
            sock.write(encodeFrame(concat(new Uint8Array([FRAME_SEALED]), bogus)));
          }
        }
      });
      sock.on('close', () => resolve(gotAck));
      sock.on('error', () => {});
      setTimeout(() => {
        sock.destroy();
        resolve(false);
      }, 5000);
    });
    assert.ok(closed, 'server acked hello, then closed after the bad sealed frame');
    assert.equal(Object.keys(A.engine.getAlbum(album)!.members).length, 1);
  } finally {
    await stopAll(A, M);
  }
});

test('duplicate connections between two peers resolve to one', async () => {
  const net = new FakeNetwork();
  const small = '00' + '11'.repeat(15);
  const big = 'ff' + '11'.repeat(15);
  const A = await makeDevice(net, 'Alice', big);
  const B = await makeDevice(net, 'Bob', small);
  try {
    const album = await A.engine.createAlbum('Dupes');
    await B.engine.joinAlbum(await inviteFor(A, album));
    const id = (await A.engine.addPhoto(album, fakePhoto(700_000)))!;

    // Both start together, so both see each other and dial at about the same time.
    await Promise.all([A.engine.start(), B.engine.start()]);
    await waitFor(() => hasAll(B, album, [id]), 'sync over the surviving connection');
    await sleep(1200); // several retry rounds

    assert.equal(A.engine.countSessions(small, album), 1);
    assert.equal(B.engine.countSessions(big, album), 1);
    assert.deepEqual(A.engine.debugSessions().map((s) => s.initiator), [small], 'A kept the one B (smaller id) dialed');
    assert.deepEqual(B.engine.debugSessions().map((s) => s.initiator), [small], 'B kept the same one');
  } finally {
    await stopAll(A, B);
  }
});

test('disconnecting a trip stops syncing until it is reconnected', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice');
  const B = await makeDevice(net, 'Bob');
  try {
    const album = await A.engine.createAlbum('Hills');
    await B.engine.joinAlbum(await inviteFor(A, album));
    await A.engine.start();
    await B.engine.start();
    await waitFor(() => A.engine.getStatus(album).nearby === 1 && B.engine.getStatus(album).nearby === 1, 'A and B connect');

    await B.engine.setDisconnected(album, true);
    assert.equal(B.engine.isDisconnected(album), true);
    await waitFor(() => A.engine.getStatus(album).nearby === 0 && B.engine.getStatus(album).nearby === 0, 'both sides drop the session');

    // A keeps retrying, but nothing reconnects and no photo crosses while B is disconnected.
    const id = (await A.engine.addPhoto(album, fakePhoto(1000)))!;
    await sleep(1200);
    assert.equal(B.engine.getStatus(album).nearby, 0);
    assert.equal(B.engine.hasFile(album, 'thumb', id), false);
    assert.equal(A.engine.connectionIssues().unreachable.length, 0, 'no "can\'t connect" warning on the other side');

    await B.engine.setDisconnected(album, false);
    await waitFor(() => hasAll(B, album, [id]), 'B syncs after reconnecting');
  } finally {
    await stopAll(A, B);
  }
});

test('looking again after discovery went quiet reconnects (network switch)', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'A');
  const B = await makeDevice(net, 'B');
  const album = await A.engine.createAlbum('Trip');
  await B.engine.joinAlbum(await inviteFor(A, album));
  const discA = (A.engine as unknown as { discovery: { deaf: boolean } }).discovery;
  const discB = (B.engine as unknown as { discovery: { deaf: boolean } }).discovery;
  discA.deaf = true;
  discB.deaf = true;
  try {
    await A.engine.start();
    await B.engine.start();
    await sleep(600);
    assert.equal(A.engine.debugSessions().length, 0, 'deaf browsers find nobody');
    await A.engine.refreshDiscovery('test');
    await waitFor(() => A.engine.debugSessions().length > 0 && B.engine.debugSessions().length > 0, 'connected after refresh');
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop()]);
  }
});

test('only one trip is active at a time; switching moves syncing to the other trip', async () => {
  const net = new FakeNetwork();
  const one = { oneActiveTrip: true };
  const A = await makeDevice(net, 'A', undefined, undefined, one);
  const B = await makeDevice(net, 'B', undefined, undefined, one);
  try {
    const goa = await A.engine.createAlbum('Goa');
    const manali = await A.engine.createAlbum('Manali');
    // Creating a trip makes it the active one.
    assert.equal(A.engine.activeTripId(), manali);
    assert.equal(A.engine.isDisconnected(goa), true);
    assert.equal(A.engine.beaconInputs().length, 1, 'only the active trip broadcasts');

    await B.engine.joinAlbum(await inviteFor(A, goa));
    await B.engine.joinAlbum(await inviteFor(A, manali));
    assert.equal(B.engine.activeTripId(), manali, 'joining makes the trip active');

    await A.engine.start();
    await B.engine.start();
    await waitFor(() => A.engine.debugSessions().some((s) => s.albumId === manali), 'Manali syncs');
    assert.ok(A.engine.debugSessions().every((s) => s.albumId === manali), 'Goa does not sync');

    // Both switch to Goa: Manali's connection closes and Goa's opens.
    await A.engine.setDisconnected(goa, false);
    await B.engine.setDisconnected(goa, false);
    assert.equal(A.engine.isDisconnected(manali), true);
    await waitFor(
      () => A.engine.debugSessions().some((s) => s.albumId === goa) && A.engine.debugSessions().every((s) => s.albumId === goa),
      'only Goa syncs after switching',
    );
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop()]);
  }
});

test('upgrading to one active trip keeps the newest connected trip active', async () => {
  const net = new FakeNetwork();
  const old = await makeDevice(net, 'Old');
  const first = await old.engine.createAlbum('First');
  await sleep(5);
  const second = await old.engine.createAlbum('Second');
  assert.equal(old.engine.isDisconnected(first), false, 'without the rule both stay connected');
  const upgraded = await makeDevice(net, 'Old', old.engine.identity.deviceId, undefined, { oneActiveTrip: true, store: old.store });
  assert.equal(upgraded.engine.activeTripId(), second);
  assert.equal(upgraded.engine.isDisconnected(first), true);
});

test('connecting to an address directly works without discovery, and ignores strangers', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'A');
  const B = await makeDevice(net, 'B');
  const C = await makeDevice(net, 'C');
  const album = await A.engine.createAlbum('Trip');
  await B.engine.joinAlbum(await inviteFor(A, album));
  await C.engine.createAlbum('Someone else’s trip');
  for (const d of [A, B, C]) (d.engine as unknown as { discovery: { deaf: boolean } }).discovery.deaf = true;
  try {
    await Promise.all([A.engine.start(), B.engine.start(), C.engine.start()]);
    await sleep(400);
    assert.equal(A.engine.debugSessions().length, 0, 'nobody found by discovery');

    assert.deepEqual(await A.engine.connectToAddress('127.0.0.1', C.engine.debugInfo().port, 3000), [], 'a phone from another trip is not connected');
    assert.equal(A.engine.connectionIssues().unreachable.length, 0, 'no warnings from troubleshooting dials');

    const found = await A.engine.connectToAddress('127.0.0.1', B.engine.debugInfo().port, 3000);
    assert.deepEqual(found, [B.engine.identity.deviceId]);
    await waitFor(() => B.engine.debugSessions().some((s) => s.peerId === A.engine.identity.deviceId), 'B connected to A');
    assert.ok(A.engine.debugInfo().peers.some((p) => p.deviceId === B.engine.identity.deviceId), 'B is now a known peer');
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop(), C.engine.stop()]);
  }
});

test('videos sync like photos and keep their media type and length', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice');
  const B = await makeDevice(net, 'Bob');
  try {
    const album = await A.engine.createAlbum('Trip');
    await B.engine.joinAlbum(await inviteFor(A, album));
    // An MP4 starts with a box whose type is "ftyp".
    const clip = fakePhoto(2_000_000);
    clip.full.set([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70], 0);
    const id = (await A.engine.addPhoto(album, { ...clip, media: 'video', duration: 12.5 }))!;
    const still = (await A.engine.addPhoto(album, fakePhoto(1000)))!;
    // Adding the same clip again keeps one copy.
    assert.equal(await A.engine.addPhoto(album, { ...clip, media: 'video', duration: 12.5 }), id);
    assert.equal(A.engine.getPhotos(album).length, 2);

    await A.engine.start();
    await B.engine.start();
    await waitFor(() => hasAll(B, album, [id, still]), 'B has the video and the photo');

    const rec = B.engine.getAlbum(album)!.records[id];
    assert.equal(rec.media, 'video');
    assert.equal(rec.duration, 12.5);
    assert.equal(B.engine.getAlbum(album)!.records[still].media, undefined);
    assert.ok(equalBytes(B.store.file(album, 'full', id)!, clip.full), 'video bytes match');
  } finally {
    await stopAll(A, B);
  }
});

test('big files stream to storage in parts and arrive intact', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice');
  const B = await makeDevice(net, 'Bob');
  try {
    const album = await A.engine.createAlbum('Trip');
    await B.engine.joinAlbum(await inviteFor(A, album));
    // Several 2 MB writes and a short last one; not a multiple of the 256 KB chunk.
    const clip = fakePhoto(5_500_123);
    const id = (await A.engine.addPhoto(album, { ...clip, media: 'video', duration: 90 }))!;
    await A.engine.start();
    await B.engine.start();
    await waitFor(() => hasAll(B, album, [id]), 'B has the big file');
    assert.ok(equalBytes(B.store.file(album, 'full', id)!, clip.full), 'bytes match');
    assert.equal(B.store.parts.size, 0, 'no part files left behind');
    assert.equal(B.engine.getAlbum(album)!.records[id].size, 5_500_123);
  } finally {
    await stopAll(A, B);
  }
});
