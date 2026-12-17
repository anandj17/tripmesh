import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAct,
  createGame,
  Ctx,
  GameEvent,
  GameLog,
  GameState,
  getGame,
  GAMES,
  GameKind,
  ImposterState,
  MafiaState,
  MrWhiteState,
  mrWhiteCounts,
  nightTargets,
  randomId,
  sendAct,
  startGameHost,
  wherePoints,
  WhereWasThisState,
  WhosePhotoState,
} from '../src/core';
import { FakeNetwork, makeDevice, waitFor } from './harness';

// Deterministic randomness for rule tests.
function seeded(seed = 1) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

function ctx(photos: { id: string; author: string }[] = []): Ctx {
  return { rng: seeded(7), now: 1_000_000, photos };
}

/** A lobby with players p0..p(n-1), p0 hosting. */
function lobby(kind: GameKind, n: number): GameState {
  const players = Array.from({ length: n }, (_, i) => `p${i}`);
  return {
    kind,
    host: 'p0',
    rev: 0,
    step: 0,
    phase: 'lobby',
    players,
    names: Object.fromEntries(players.map((p) => [p, p.toUpperCase()])),
    left: [],
    seen: {},
    options: { ...GAMES[kind].defaultOptions },
    createdAt: 0,
    games: 0,
  };
}

const act = (s: GameState, by: string, a: Record<string, unknown>, c = ctx()) => applyAct(s, by, { step: s.step, ...a } as never, c);

// ------------------------------------------------------------------ log

const ev = (o: Partial<GameEvent>): GameEvent => ({
  id: randomId(32),
  game: 'a'.repeat(64),
  by: 'p1',
  seq: 1,
  at: Date.now(),
  type: 'act',
  data: {},
  ...o,
});

test('game log: newer states replace older ones and drop applied acts, for good', () => {
  const log = new GameLog();
  const s1 = ev({ type: 'state', by: 'h', seq: 1, data: { seen: {} } });
  const a1 = ev({ seq: 1 });
  const a2 = ev({ seq: 2 });
  assert.ok(log.accept(s1));
  assert.ok(log.accept(a1));
  assert.ok(log.accept(a2));
  assert.equal(log.nextSeq(s1.game, 'p1'), 3);
  const s2 = ev({ type: 'state', by: 'h', seq: 2, data: { seen: { p1: 1 } } });
  assert.ok(log.accept(s2));
  assert.ok(!log.has(s1.id) && !log.has(a1.id) && log.has(a2.id));
  assert.ok(!log.accept(s1), 'an older state never comes back');
  assert.ok(!log.accept({ ...a1 }), 'an applied act never comes back');
  assert.ok(!log.accept(ev({ at: Date.now() - 13 * 3600_000 })), 'too old');
  assert.ok(!log.accept({ ...ev({}), id: 'nope' } as GameEvent), 'invalid');
  assert.equal(log.pendingActs(s1.game).get('p1')?.length, 1);
});

// ------------------------------------------------------------------ Mr. White

test('Mr. White: deals words, votes, runoff, and Mr. White can steal the win', () => {
  assert.deepEqual(mrWhiteCounts(4, {}), { und: 0, white: 1 });
  assert.deepEqual(mrWhiteCounts(6, {}), { und: 1, white: 1 });
  assert.deepEqual(mrWhiteCounts(10, {}), { und: 2, white: 1 });
  assert.deepEqual(mrWhiteCounts(4, { und: 3, white: 2 }), { und: 0, white: 1 }, 'clamped');

  const s = lobby('mrwhite', 6) as MrWhiteState & GameState;
  act(s, 'p0', { a: 'start' });
  assert.equal(s.phase, 'reveal');
  const roles = Object.values(s.roles);
  assert.equal(roles.filter((r) => r === 'white').length, 1);
  assert.equal(roles.filter((r) => r === 'und').length, 1);
  assert.notEqual(s.roles[s.order[0]], 'white', 'Mr. White never speaks first');
  for (const p of s.players) act(s, p, { a: 'ready' });
  assert.equal(s.phase, 'clues');
  act(s, 'p0', { a: 'next' });
  assert.equal(s.phase, 'vote');

  // A 3-3 tie goes to a runoff between the two.
  const white = s.players.find((p) => s.roles[p] === 'white')!;
  const civ = s.players.find((p) => s.roles[p] === 'civ')!;
  s.players.forEach((p, i) => act(s, p, { a: 'vote', target: i % 2 ? (p === white ? civ : white) : p === civ ? white : civ }));
  assert.deepEqual(new Set(s.runoff), new Set([white, civ]));
  assert.equal(s.phase, 'vote');
  for (const p of s.players) act(s, p, { a: 'vote', target: p === white ? civ : white });
  assert.equal(s.phase, 'guess');
  assert.deepEqual(s.out, [white]);
  act(s, civ, { a: 'guess', word: 'nope' }); // only Mr. White guesses
  assert.equal(s.phase, 'guess');
  act(s, white, { a: 'guess', word: ` ${s.civWord!.toUpperCase()} ` });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'white');
});

test('Mr. White: civilians win once every infiltrator is out', () => {
  const s = lobby('mrwhite', 5) as MrWhiteState & GameState;
  act(s, 'p0', { a: 'start' });
  act(s, 'p0', { a: 'next' }); // reveal -> clues
  const stale = s.step;
  act(s, 'p0', { a: 'next' }); // clues -> vote
  applyAct(s, 'p0', { a: 'next', step: stale }, ctx()); // a double tap does nothing
  assert.equal(s.phase, 'vote');
  const out = (who: string) => {
    for (const p of s.players.filter((x) => !s.out.includes(x))) act(s, p, { a: 'vote', target: p === who ? s.players.find((x) => x !== who && !s.out.includes(x))! : who });
  };
  const und = s.players.find((p) => s.roles[p] === 'und')!;
  out(und);
  assert.equal(s.phase, 'out');
  act(s, 'p0', { a: 'next' });
  act(s, 'p0', { a: 'next' });
  const white = s.players.find((p) => s.roles[p] === 'white')!;
  out(white);
  act(s, white, { a: 'guess', word: 'wrong' });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'civ');
});

// ------------------------------------------------------------------ Imposter

test('Imposter: catching the imposter gives them a last guess', () => {
  const s = lobby('imposter', 4) as ImposterState & GameState;
  act(s, 'p0', { a: 'start' }, ctx());
  assert.equal(s.phase, 'play');
  assert.ok(s.places.includes(s.location!));
  assert.equal(s.roles[s.imposter], '');
  assert.ok(Object.entries(s.roles).every(([p, r]) => p === s.imposter || r));
  act(s, 'p1', { a: 'callvote' }); // only the host
  assert.equal(s.phase, 'play');
  act(s, 'p0', { a: 'callvote' });
  for (const p of s.players) act(s, p, { a: 'vote', target: p === s.imposter ? s.players.find((x) => x !== p)! : s.imposter });
  assert.equal(s.phase, 'lastguess');
  act(s, s.imposter, { a: 'guess', location: s.places.find((l) => l !== s.location)! });
  assert.equal(s.winner, 'group');
});

// ------------------------------------------------------------------ Mafia

test('Mafia: night kill, doctor save, detective check, day vote and win', () => {
  const s = lobby('mafia', 5) as MafiaState & GameState;
  act(s, 'p0', { a: 'start' });
  const byRole = (r: string) => s.players.filter((p) => s.roles[p] === r);
  assert.equal(byRole('mafia').length, 1);
  assert.equal(byRole('doctor').length, 1);
  assert.equal(byRole('detective').length, 1);
  for (const p of s.players) act(s, p, { a: 'ready' });
  assert.equal(s.phase, 'night');

  const [m] = byRole('mafia');
  const [doc] = byRole('doctor');
  const [det] = byRole('detective');
  const victim = byRole('villager')[0];
  // Night 1: the doctor saves the victim.
  act(s, m, { a: 'night', target: m }); // can't target a fellow mafia
  assert.equal(s.night[m], undefined);
  act(s, m, { a: 'night', target: victim });
  act(s, doc, { a: 'night', target: victim });
  act(s, det, { a: 'night', target: m });
  for (const p of byRole('villager')) act(s, p, { a: 'night', target: nightTargets(s, p)[0] });
  assert.equal(s.phase, 'morning');
  assert.deepEqual(s.dawn, {});
  assert.deepEqual(s.checks[det], [{ target: m, mafia: true }]);
  assert.ok(!nightTargets(s, doc).includes(victim), 'no saving the same person twice in a row');

  // Day 1: the town votes the mafia out.
  act(s, 'p0', { a: 'next' });
  assert.equal(s.phase, 'vote');
  for (const p of s.players) act(s, p, { a: 'vote', target: p === m ? victim : m });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'town');
});

test('Mafia: skips beat a weak accusation', () => {
  const s = lobby('mafia', 6) as MafiaState & GameState;
  act(s, 'p0', { a: 'start' });
  act(s, 'p0', { a: 'next' });
  for (const p of s.players) act(s, p, { a: 'night', target: nightTargets(s, p)[0] ?? 'sleep' });
  act(s, 'p0', { a: 'next' });
  const living = s.players.filter((p) => !s.dead.includes(p));
  living.forEach((p, i) => act(s, p, { a: 'vote', target: i < 2 && p !== living[5] ? living[living.length - 1] : 'skip' }));
  if (s.phase !== 'over') {
    assert.equal(s.phase, 'verdict');
    assert.equal(s.verdict?.out, undefined);
  }
});

// ------------------------------------------------------------------ photo games

const photos = ['a', 'a', 'b', 'b', 'c', 'a'].map((author, i) => ({ id: String(i).repeat(64).slice(0, 64), author }));

test("Whose photo?: needs photos from 2+ people; photographers sit out their own", () => {
  const s = lobby('whosephoto', 3) as WhosePhotoState & GameState;
  act(s, 'p0', { a: 'start' }, ctx([photos[0], photos[1]]));
  assert.equal(s.phase, 'lobby', "can't start with one photographer");
  act(s, 'p0', { a: 'option', key: 'rounds', value: 4 });
  act(s, 'p0', { a: 'start' }, ctx(photos));
  assert.equal(s.items.length, 4);
  assert.ok(new Set(s.items.map((i) => i.author)).size >= 2, 'spread across photographers');
  const item = s.items[0];
  for (const p of s.players) act(s, p, { a: 'answer', author: item.author });
  assert.equal(s.phase, 'answer');
  assert.equal(s.scores.p1, 1);
  act(s, 'p0', { a: 'next' });
  assert.equal(s.round, 1);
  assert.equal(s.phase, 'question');
});

test('Where was this?: quicker right answers score more', () => {
  assert.equal(wherePoints(0), 100);
  assert.equal(wherePoints(20_000), 50);
  const s = lobby('wherewasthis', 2) as WhereWasThisState & GameState;
  act(s, 'p0', { a: 'start' }, ctx(photos));
  assert.equal(s.items[0].choices.length, 4);
  const item = s.items[0];
  act(s, 'p0', { a: 'answer', photo: item.photo, ms: 2000, round: 0 });
  act(s, 'p1', { a: 'answer', photo: item.choices.find((c) => c !== item.photo), ms: 100, round: 0 });
  assert.equal(s.phase, 'answer');
  assert.equal(s.scores.p0, 95);
  assert.equal(s.scores.p1 ?? 0, 0);
});

// ------------------------------------------------------------------ over the network

test('a game syncs between phones, relays, and the host applies moves in order', async () => {
  const net = new FakeNetwork();
  const A = await makeDevice(net, 'Alice');
  const B = await makeDevice(net, 'Bob');
  const C = await makeDevice(net, 'Cara');
  const stops: (() => void)[] = [];
  try {
    const trip = await A.engine.createAlbum('Games night');
    const st = A.engine.getAlbum(trip)!;
    const inv = { albumId: st.id, name: st.name, key: st.key };
    await B.engine.joinAlbum(inv);
    await C.engine.joinAlbum(inv);
    for (const d of [A, B, C]) stops.push(startGameHost(d.engine));
    await Promise.all([A.engine.start(), B.engine.start(), C.engine.start()]);

    const game = createGame(A.engine, trip, 'imposter')!;
    await waitFor(() => !!getGame(B.engine, trip, game) && !!getGame(C.engine, trip, game), 'lobby reaches everyone');
    sendAct(B.engine, trip, game, { a: 'join', name: 'Bob' });
    sendAct(C.engine, trip, game, { a: 'join', name: 'Cara' });
    await waitFor(() => getGame(C.engine, trip, game)?.players.length === 3, 'joins applied by the host');

    sendAct(A.engine, trip, game, { a: 'start' });
    await waitFor(() => getGame(B.engine, trip, game)?.phase === 'play', 'game starts everywhere');
    const s = getGame(C.engine, trip, game) as unknown as ImposterState;
    assert.equal(Object.keys(s.roles).length, 3);

    // The host leaves; Bob takes over and calls the vote.
    await A.engine.stop();
    const { takeOver } = await import('../src/core');
    assert.ok(takeOver(B.engine, trip, game));
    sendAct(B.engine, trip, game, { a: 'callvote' });
    await waitFor(() => getGame(C.engine, trip, game)?.phase === 'vote', 'new host runs the game');
    assert.equal(getGame(C.engine, trip, game)?.host, B.engine.identity.deviceId);

    // State survives a restart (persisted with the trip).
    const again = await makeDevice(net, 'Cara2', undefined, undefined, { store: C.store });
    assert.equal(getGame(again.engine, trip, game)?.phase, 'vote');
  } finally {
    stops.forEach((f) => f());
    await Promise.all([A, B, C].map((d) => d.engine.stop()));
  }
});

test('game moves relay through a phone in the middle (A and C never connect)', async () => {
  const { FakeLinkHub, makeMixedDevice } = await import('./harness');
  const wifi = new FakeNetwork();
  const linkNet = new FakeNetwork('link');
  const hub = new FakeLinkHub();
  const A = await makeMixedDevice('Alice', { tcp: wifi });
  const B = await makeMixedDevice('Bob', { tcp: wifi, link: { net: linkNet, hub } });
  const C = await makeMixedDevice('Cara', { link: { net: linkNet, hub } });
  const stops = [A, B, C].map((d) => startGameHost(d.engine));
  try {
    const trip = await A.engine.createAlbum('Relay');
    const st = A.engine.getAlbum(trip)!;
    const inv = { albumId: st.id, name: st.name, key: st.key };
    await B.engine.joinAlbum(inv);
    await C.engine.joinAlbum(inv);
    await Promise.all([A.engine.start(), B.engine.start(), C.engine.start()]);
    const game = createGame(A.engine, trip, 'whosephoto')!;
    await waitFor(() => !!getGame(C.engine, trip, game), 'lobby reaches C through B');
    sendAct(C.engine, trip, game, { a: 'join', name: 'Cara' });
    await waitFor(() => getGame(C.engine, trip, game)?.players.includes(C.engine.identity.deviceId) ?? false, "C's join reaches the host and back");
    assert.equal(A.engine.debugSessions().some((x) => x.peerId === C.engine.identity.deviceId), false, 'A and C were never connected');
  } finally {
    stops.forEach((f) => f());
    await Promise.all([A, B, C].map((d) => d.engine.stop()));
  }
});

test('pass one phone: the phone records group decisions and runs the night', async () => {
  const { newPassGame, passAct, PASS_HOST } = await import('../src/core');
  const people = ['Ann', 'Ben', 'Cy', 'Dee', 'Eve'].map((name, i) => ({ id: `x${i}`, name }));
  const c = ctx();

  // Mr. White: the group votes out loud; one tap eliminates.
  let w = newPassGame('mrwhite', people) as MrWhiteState & GameState;
  w = passAct(w, { a: 'start' }, c) as typeof w;
  assert.equal(w.phase, 'reveal');
  w = passAct(passAct(w, { a: 'next' }, c), { a: 'next' }, c) as typeof w;
  assert.equal(w.phase, 'vote');
  const white = w.players.find((p) => w.roles[p] === 'white')!;
  w = passAct(w, { a: 'eliminate', who: white }, c) as typeof w;
  assert.equal(w.phase, 'guess');
  w = passAct(w, { a: 'guess', word: w.civWord! }, c, white) as typeof w;
  assert.equal(w.winner, 'white');

  // Imposter: accuse the imposter, who then gets a last guess.
  let im = passAct(newPassGame('imposter', people.slice(0, 3)), { a: 'start' }, c) as ImposterState & GameState;
  im = passAct(passAct(im, { a: 'callvote' }, c), { a: 'accuse', who: im.imposter }, c) as typeof im;
  assert.equal(im.phase, 'lastguess');

  // Mafia: each player takes the phone at night; the town skips the vote.
  let m = passAct(newPassGame('mafia', people), { a: 'start' }, c) as MafiaState & GameState;
  m = passAct(m, { a: 'next' }, c) as typeof m;
  assert.equal(m.phase, 'night');
  for (const p of m.players) m = passAct(m, { a: 'night', target: nightTargets(m, p)[0] }, c, p) as typeof m;
  assert.ok(m.phase === 'morning' || m.phase === 'over');
  if (m.phase === 'morning') {
    m = passAct(passAct(m, { a: 'next' }, c), { a: 'eliminate', who: 'skip' }, c) as typeof m;
    assert.equal(m.phase, 'verdict');
    assert.equal(m.verdict?.out, undefined);
  }
  assert.ok(!m.players.includes(PASS_HOST));

  // Photo games: tap who got it right.
  let ph = passAct(newPassGame('whosephoto', people.slice(0, 2)), { a: 'start' }, ctx(photos)) as WhosePhotoState & GameState;
  ph = passAct(ph, { a: 'reveal' }, c) as typeof ph;
  ph = passAct(ph, { a: 'next', award: ['x0', 'x0', 'nobody'] }, c) as typeof ph;
  assert.deepEqual(ph.scores, { x0: 1 });
  assert.equal(ph.round, 1);
});
