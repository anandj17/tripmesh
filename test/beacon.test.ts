import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beaconDay, beaconUuid, DAY_MS, planBeacons, BeaconTrip } from '../src/core';
import { FakeNetwork, makeDevice, waitFor } from './harness';

const key = (n: number) => new Uint8Array(32).fill(n);
const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/;

test('beacon codes: valid UUIDs, stable for a day, distinct per member, trip and day', () => {
  const u = beaconUuid(key(1), 'alice', 100);
  assert.match(u, UUID);
  assert.equal(beaconUuid(key(1), 'alice', 100), u);
  assert.notEqual(beaconUuid(key(1), 'bob', 100), u);
  assert.notEqual(beaconUuid(key(2), 'alice', 100), u, 'different trip key');
  assert.notEqual(beaconUuid(key(1), 'alice', 101), u, 'rotates daily');
  assert.equal(beaconDay(5 * DAY_MS + 10), 5);
});

test('beacon plan: my codes to send, others to watch (incl. neighbouring days), mutes and caps', () => {
  const now = 1000 * DAY_MS + 5;
  const m = (id: string, seen: number) => ({ deviceId: id, name: id.toUpperCase(), lastSeen: seen });
  const trips: BeaconTrip[] = [
    { albumId: 't1', name: 'Goa', key: key(1), members: [m('me', 9), m('bob', 5), m('cara', 7)], muted: false, createdAt: 2 },
    { albumId: 't2', name: 'Work', key: key(2), members: [m('me', 9), m('dan', 1)], muted: true, createdAt: 1 },
  ];
  const plan = planBeacons(trips, 'me', now);
  assert.deepEqual(plan.advertise, [beaconUuid(key(1), 'me', 1000), beaconUuid(key(2), 'me', 1000)], 'muting only stops alerts, not my beacon');
  assert.equal(plan.watch.length, 6, 'bob and cara x 3 days; dan is in a muted trip');
  assert.ok(plan.watch.every((w) => w.deviceId !== 'me'));
  assert.equal(plan.watch[0].deviceId, 'cara', 'most recently seen first');
  assert.ok(plan.watch.some((w) => w.uuid === beaconUuid(key(1), 'bob', 999)), 'yesterday tolerated');
  assert.equal(plan.watch.find((w) => w.deviceId === 'bob')!.title, 'BOB is nearby');
  assert.match(plan.watch[0].body, /Goa/);

  const capped = planBeacons(trips, 'me', now, { maxAdvertise: 1, maxWatch: 4 });
  assert.equal(capped.advertise.length, 1);
  assert.equal(capped.watch.length, 4);
});

test("members see each other's background and nearby settings", async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice', undefined, 'android');
  const B = await makeDevice(net, 'Bob', undefined, 'ios');
  try {
    const trip = await A.engine.createAlbum('Trip');
    const st = A.engine.getAlbum(trip)!;
    await B.engine.joinAlbum({ albumId: st.id, name: st.name, key: st.key });
    A.engine.setCapabilities({ bgSync: true, beacon: true, alerts: false });
    await A.engine.start();
    await B.engine.start();
    const aId = A.engine.identity.deviceId;
    await waitFor(() => B.engine.getAlbum(trip)!.members[aId]?.caps?.bgSync === true, 'B sees Alice syncs in the background');
    assert.deepEqual(B.engine.getAlbum(trip)!.members[aId].caps, { bgSync: true, beacon: true, alerts: false });
    A.engine.setCapabilities({ bgSync: false, beacon: true, alerts: true });
    await waitFor(() => B.engine.getAlbum(trip)!.members[aId]?.caps?.bgSync === false, 'changes reach B');

    assert.equal(B.engine.isNearbyMuted(trip), false);
    B.engine.setNearbyMuted(trip, true);
    assert.equal(B.engine.beaconInputs()[0].muted, true);
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop()]);
  }
});
