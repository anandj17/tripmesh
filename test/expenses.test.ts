import { test } from 'node:test';
import assert from 'node:assert/strict';
import nodeNet from 'node:net';
import {
  amountToInput,
  computeBalances,
  concat,
  decodeInvite,
  decodeMessage,
  encodeFrame,
  encodeInvite,
  encodeMessage,
  ExpenseData,
  FRAME_PLAIN,
  FrameDecoder,
  parseAmount,
  PROTOCOL_VERSION,
  randomBytes,
  splitEqual,
  suggestTransfers,
  toBase64,
  TripRecord,
} from '../src/core';
import { Device, FakeNetwork, makeDevice, sleep, waitFor } from './harness';

const exp = (paidBy: string, amount: number, split: Record<string, number>, currency = 'INR'): TripRecord => ({
  id: '0'.repeat(64),
  kind: 'expense',
  author: paidBy,
  authorName: paidBy,
  createdAt: 0,
  deleted: false,
  expense: { title: 't', amount, currency, paidBy, split, splitMode: 'exact', date: 0 },
});

test('equal split hands out leftover cents so shares add up', () => {
  assert.deepEqual(splitEqual(1000, ['a', 'b', 'c']), { a: 334, b: 333, c: 333 });
  assert.deepEqual(splitEqual(5, ['a', 'b']), { a: 3, b: 2 });
  assert.deepEqual(splitEqual(900, ['a', 'a', 'b']), { a: 450, b: 450 }, 'duplicates ignored');
  assert.deepEqual(splitEqual(100, []), {});
});

test('balances, settle-up suggestions and settlements', () => {
  const recs: TripRecord[] = [
    exp('A', 3000, splitEqual(3000, ['A', 'B', 'C'])), // A paid for everyone
    exp('B', 600, splitEqual(600, ['A', 'B'])), // B paid for A and B
  ];
  const bal = computeBalances(recs);
  assert.deepEqual(bal, { INR: { A: 1700, B: -700, C: -1000 } });
  assert.deepEqual(suggestTransfers(bal), [
    { from: 'C', to: 'A', amount: 1000, currency: 'INR' },
    { from: 'B', to: 'A', amount: 700, currency: 'INR' },
  ]);

  recs.push({
    ...exp('C', 1, { C: 1 }),
    kind: 'settlement',
    expense: undefined,
    settlement: { from: 'C', to: 'A', amount: 1000, currency: 'INR', date: 0 },
  });
  assert.deepEqual(computeBalances(recs), { INR: { A: 700, B: -700 } });

  recs.push(exp('B', 2000, { A: 1000, B: 1000 }, 'USD'));
  const multi = computeBalances(recs);
  assert.deepEqual(multi.USD, { A: -1000, B: 1000 }, 'currencies are kept apart');
  assert.equal(suggestTransfers(multi).length, 2);

  const deleted = recs.map((r) => ({ ...r, deleted: true }));
  assert.deepEqual(computeBalances(deleted), {});
});

test('amount parsing', () => {
  assert.equal(parseAmount('12'), 1200);
  assert.equal(parseAmount('12.5'), 1250);
  assert.equal(parseAmount('1,234.56'), 123456);
  assert.equal(parseAmount(' 0.01 '), 1);
  assert.equal(parseAmount('12.345'), null);
  assert.equal(parseAmount('-5'), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount(''), null);
  assert.equal(amountToInput(123456), '1234.56');
  assert.equal(amountToInput(1200), '12');
});

async function trio() {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice');
  const B = await makeDevice(net, 'Bob');
  const C = await makeDevice(net, 'Cara');
  const trip = await A.engine.createAlbum('Goa');
  const st = A.engine.getAlbum(trip)!;
  const inv = decodeInvite(encodeInvite({ albumId: st.id, name: st.name, key: st.key }))!;
  await B.engine.joinAlbum(inv);
  await C.engine.joinAlbum(inv);
  return { A, B, C, trip };
}

const ids = (d: Device) => d.engine.identity.deviceId;

test('expenses sync, relay, can be edited and deleted by any member', async () => {
  const { A, B, C, trip } = await trio();
  try {
    const people = [ids(A), ids(B), ids(C)];
    const dinner: ExpenseData = {
      title: 'Dinner',
      amount: 3000,
      currency: 'INR',
      paidBy: ids(A),
      split: splitEqual(3000, people),
      splitMode: 'equal',
      date: Date.now(),
    };
    const id = A.engine.addRecord(trip, 'expense', dinner);
    assert.throws(() => A.engine.addRecord(trip, 'expense', { ...dinner, amount: 1 }), /invalid expense/);

    await A.engine.start();
    await B.engine.start();
    await waitFor(() => B.engine.getRecords(trip, 'expense').length === 1, 'B gets the expense');
    await A.engine.stop();

    // B edits it (A offline): a replacement record plus a tombstone.
    const newId = B.engine.replaceExpense(trip, id, { ...dinner, amount: 3300, split: splitEqual(3300, people) });
    await C.engine.start();
    await waitFor(
      () => C.engine.getRecords(trip, 'expense').map((r) => r.id).join() === newId,
      'C sees only the edited expense, relayed by B',
    );
    assert.equal(C.engine.getAlbum(trip)!.records[id].deleted, true);
    assert.deepEqual(computeBalances(Object.values(C.engine.getAlbum(trip)!.records)), {
      INR: { [ids(A)]: 2200, [ids(B)]: -1100, [ids(C)]: -1100 },
    });

    // Anyone can delete an expense (unlike photos).
    assert.equal(await C.engine.deleteRecord(trip, newId), true);
    await waitFor(() => B.engine.getRecords(trip, 'expense').length === 0, 'deletion reaches B');
  } finally {
    await Promise.all([A, B, C].map((d) => d.engine.stop()));
  }
});

test('invalid records are dropped and unknown future kinds are relayed', async () => {
  const { A, B, C, trip } = await trio();
  try {
    const st = A.engine.getAlbum(trip)!;
    const future: TripRecord = {
      id: 'f'.repeat(64),
      kind: 'itinerary',
      author: ids(A),
      authorName: 'Alice',
      createdAt: 1,
      deleted: false,
      ...({ itinerary: { title: 'Fort Aguada', at: 123 } } as object),
    };
    const broken: TripRecord = { ...future, id: 'e'.repeat(64), kind: 'expense' }; // no expense payload
    // Simulate records written by a newer version of the app on A.
    st.records[future.id] = future;
    st.records[broken.id] = broken;

    await A.engine.start();
    await B.engine.start();
    await waitFor(() => !!B.engine.getAlbum(trip)!.records[future.id], 'B stores the unknown kind');
    assert.equal(B.engine.getAlbum(trip)!.records[broken.id], undefined, 'malformed expense rejected');
    assert.equal(B.engine.getPhotos(trip).length, 0, 'unknown kinds are not shown as photos');
    await A.engine.stop();

    await C.engine.start();
    await waitFor(() => !!C.engine.getAlbum(trip)!.records[future.id], 'C gets it via B, though B cannot read it');
  } finally {
    await Promise.all([A, B, C].map((d) => d.engine.stop()));
  }
});

test('a peer on another protocol version is told why and shows up as a warning', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice');
  try {
    const trip = await A.engine.createAlbum('Trip');
    await A.engine.start();
    const { port, albums } = A.engine.debugInfo();
    const oldPeer = 'ab'.repeat(16);
    const reply = await new Promise<Record<string, unknown> | null>((resolve) => {
      const sock = nodeNet.connect(port, '127.0.0.1');
      const dec = new FrameDecoder();
      let got: Record<string, unknown> | null = null;
      sock.on('connect', () => {
        const hello = encodeMessage({ t: 'hello', v: 1, tag: albums[0].tag, from: oldPeer, nonce: toBase64(randomBytes(16)) });
        sock.write(encodeFrame(concat(new Uint8Array([FRAME_PLAIN]), hello)));
      });
      sock.on('data', (b: Buffer) => {
        for (const f of dec.push(new Uint8Array(b))) got = decodeMessage(f.subarray(1)).header;
      });
      sock.on('close', () => resolve(got));
      sock.on('error', () => {});
      setTimeout(() => {
        sock.destroy();
        resolve(got);
      }, 3000);
    });
    assert.deepEqual(reply, { t: 'error', code: 'version', v: PROTOCOL_VERSION });
    await waitFor(() => A.engine.connectionIssues().versionMismatch.length === 1, 'warning recorded');
    assert.deepEqual(A.engine.connectionIssues().versionMismatch[0], { deviceId: oldPeer, theirVersion: 1, ourVersion: PROTOCOL_VERSION });
    await sleep(10);
    assert.ok(trip);
  } finally {
    await A.engine.stop();
  }
});

test('renaming yourself reaches other members', async () => {
  const { A, B, trip } = await trio();
  try {
    await A.engine.start();
    await B.engine.start();
    await waitFor(() => B.engine.memberName(trip, ids(A)) === 'Alice', 'B knows Alice');
    A.engine.setName('Alice K');
    await waitFor(() => B.engine.memberName(trip, ids(A)) === 'Alice K', 'B sees the new name');
  } finally {
    await Promise.all([A.engine.stop(), B.engine.stop()]);
  }
});
