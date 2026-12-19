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
  isValidExpense,
  pairwiseDebts,
  parseAmount,
  parsePercent,
  percentToInput,
  splitByPercent,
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

test('percent split adds up exactly and is deterministic', () => {
  assert.deepEqual(splitByPercent(1000, { a: 5000, b: 3000, c: 2000 }), { a: 500, b: 300, c: 200 });
  // 100 split in thirds: 33.34 / 33.33 / 33.33 -> leftover cent to the biggest remainder.
  assert.deepEqual(splitByPercent(100, { a: 3333, b: 3334, c: 3333 }), { a: 33, b: 34, c: 33 });
  const odd = splitByPercent(99999, { x: 3333, y: 3333, z: 3334 });
  assert.equal(Object.values(odd).reduce((a, b) => a + b, 0), 99999);
  assert.deepEqual(splitByPercent(1, { a: 5000, b: 5000 }), { a: 1 }, 'tie: by id; zero shares dropped');
  assert.deepEqual(splitByPercent(500, { a: 10000, b: 0 }), { a: 500 });
  assert.deepEqual(splitByPercent(500, {}), {});
});

test('parsePercent / percentToInput', () => {
  assert.equal(parsePercent('50'), 5000);
  assert.equal(parsePercent('33.33'), 3333);
  assert.equal(parsePercent('12.5 %'), 1250);
  assert.equal(parsePercent('100'), 10000);
  assert.equal(parsePercent('100.01'), null);
  assert.equal(parsePercent('abc'), null);
  assert.equal(parsePercent('1.234'), null);
  assert.equal(percentToInput(5000), '50');
  assert.equal(percentToInput(3333), '33.33');
  assert.equal(percentToInput(1250), '12.5');
  assert.equal(percentToInput(1205), '12.05');
});

test('percent expenses validate; unknown split modes are kept', () => {
  const base: ExpenseData = { title: 't', amount: 1000, currency: 'INR', paidBy: 'a', split: { a: 600, b: 400 }, splitMode: 'percent', percents: { a: 6000, b: 4000 }, date: 0 };
  assert.ok(isValidExpense(base));
  assert.ok(!isValidExpense({ ...base, percents: { a: 6000, b: 3000 } }), 'percents must total 100%');
  assert.ok(!isValidExpense({ ...base, percents: { a: 6000.5, b: 3999.5 } }));
  assert.ok(isValidExpense({ ...base, splitMode: 'shares' as ExpenseData['splitMode'], percents: undefined }));
  assert.ok(!isValidExpense({ ...base, split: { a: 600, b: 300 } }), 'shares must still add up');
});

test('pairwise debts: no simplifying, same net as simplified', () => {
  // A paid for B, B paid for C: simplified is C -> A, direct is B -> A and C -> B.
  const recs: TripRecord[] = [exp('A', 1000, { B: 1000 }), exp('B', 1000, { C: 1000 })];
  assert.deepEqual(suggestTransfers(computeBalances(recs)), [{ from: 'C', to: 'A', amount: 1000, currency: 'INR' }]);
  assert.deepEqual(pairwiseDebts(recs), [
    { from: 'B', to: 'A', amount: 1000, currency: 'INR' },
    { from: 'C', to: 'B', amount: 1000, currency: 'INR' },
  ]);

  // Debts both ways between two people net out; payer's own share is ignored.
  const both = [exp('A', 900, splitEqual(900, ['A', 'B', 'C'])), exp('B', 600, splitEqual(600, ['A', 'B']))];
  // B owes A 300 and A owes B 300: they cancel.
  assert.deepEqual(pairwiseDebts(both), [{ from: 'C', to: 'A', amount: 300, currency: 'INR' }]);

  // A payment pays down the pair's debt; overpaying flips it.
  const settle = (from: string, to: string, amount: number): TripRecord => ({
    ...exp(from, 1, { [from]: 1 }),
    kind: 'settlement',
    expense: undefined,
    settlement: { from, to, amount, currency: 'INR', date: 0 },
  });
  assert.deepEqual(pairwiseDebts([...recs, settle('B', 'A', 400)]), [
    { from: 'C', to: 'B', amount: 1000, currency: 'INR' },
    { from: 'B', to: 'A', amount: 600, currency: 'INR' },
  ]);
  assert.deepEqual(pairwiseDebts([exp('A', 1000, { B: 1000 }), settle('B', 'A', 1200)]), [{ from: 'A', to: 'B', amount: 200, currency: 'INR' }]);

  // Following the direct payments settles everyone, per currency.
  const multi = [...recs, exp('C', 500, { A: 250, C: 250 }, 'USD')];
  const after = [...multi, ...pairwiseDebts(multi).map((t) => ({ ...settle(t.from, t.to, t.amount), settlement: { ...t, date: 0 } }))];
  assert.deepEqual(computeBalances(after), {});
  assert.deepEqual(pairwiseDebts(after), []);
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
