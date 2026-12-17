import type { SyncEngine } from '../engine';
import { Act, BaseState, cryptoRng, Ctx, GameDef, GameKind, PhotoRef, present, str } from './common';
import type { GameEvent } from './log';
import { imposter } from './imposter';
import { mafia } from './mafia';
import { mrWhite } from './mrwhite';
import { whereWasThis, whosePhoto } from './photos';

export const GAMES: Record<GameKind, GameDef<any>> = {
  mrwhite: mrWhite,
  imposter,
  mafia,
  whosephoto: whosePhoto,
  wherewasthis: whereWasThis,
};

export type GameState = BaseState & Record<string, any>;

export interface GameSummary {
  id: string;
  state: GameState;
  /** Host clock of the newest state. */
  updatedAt: number;
}

export function isGameKind(k: unknown): k is GameKind {
  return typeof k === 'string' && k in GAMES;
}

function asState(e: GameEvent | undefined): GameState | null {
  if (!e || e.type !== 'state' || !isGameKind(e.data.kind) || !Array.isArray(e.data.players)) return null;
  return e.data as GameState;
}

/** The trip's games, newest first. */
export function listGames(engine: SyncEngine, tripId: string): GameSummary[] {
  const log = engine.getGames(tripId);
  if (!log) return [];
  const out: GameSummary[] = [];
  for (const e of log.all()) {
    if (e.type !== 'state') continue;
    const state = asState(e);
    if (state) out.push({ id: e.game, state, updatedAt: e.at });
  }
  return out.sort((a, b) => b.state.createdAt - a.state.createdAt);
}

export function getGame(engine: SyncEngine, tripId: string, gameId: string): GameState | null {
  return asState(engine.getGames(tripId)?.latestState(gameId));
}

/** Acts this phone sent that the host hasn't applied yet (to show "sending…"). */
export function myPendingActs(engine: SyncEngine, tripId: string, gameId: string): Act[] {
  const list = engine.getGames(tripId)?.pendingActs(gameId).get(engine.identity.deviceId) ?? [];
  return list.map((e) => e.data as Act);
}

/** Opens a lobby for a new game, hosted by this phone. Returns the game id. */
export function createGame(engine: SyncEngine, tripId: string, kind: GameKind): string | null {
  const me = engine.identity.deviceId;
  const state: GameState = {
    kind,
    host: me,
    rev: 0,
    step: 0,
    phase: 'lobby',
    players: [me],
    names: { [me]: engine.identity.name },
    left: [],
    seen: {},
    options: { ...GAMES[kind].defaultOptions },
    createdAt: Date.now(),
    games: 0,
  };
  const ev = engine.addGameEvent(tripId, null, 'state', state);
  return ev?.game ?? null;
}

/** Sends a move. The host applies it (even when that's this phone). */
export function sendAct(engine: SyncEngine, tripId: string, gameId: string, act: Act): void {
  const s = getGame(engine, tripId, gameId);
  engine.addGameEvent(tripId, gameId, 'act', { ...act, step: s?.step ?? 0 });
}

/** Makes this phone the host (when the host's phone has gone). */
export function takeOver(engine: SyncEngine, tripId: string, gameId: string): boolean {
  const s = getGame(engine, tripId, gameId);
  if (!s) return false;
  const next = { ...clone(s), host: engine.identity.deviceId, rev: s.rev + 1 };
  return !!engine.addGameEvent(tripId, gameId, 'state', next);
}

export function photoRefs(engine: SyncEngine, tripId: string): PhotoRef[] {
  return engine
    .getPhotos(tripId)
    .filter((p) => engine.hasFile(tripId, 'thumb', p.id))
    .map((p) => ({ id: p.id, author: p.author }));
}

export function canStart(s: GameState, ctx: Ctx): string | null {
  const def = GAMES[s.kind];
  const n = present(s).length;
  if (n < def.minPlayers) return `Needs at least ${def.minPlayers} players.`;
  if (n > def.maxPlayers) return `At most ${def.maxPlayers} players.`;
  return def.cannotStart?.(s, ctx) ?? null;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Applies one act to a copy of the state the host holds. Pure apart from ctx.rng. */
export function applyAct(s: GameState, by: string, a: Act, ctx: Ctx): void {
  const def = GAMES[s.kind];
  const host = by === s.host;
  const phase = s.phase;
  const stepOk = a.step === undefined || a.step === s.step;
  switch (a.a) {
    case 'join':
      if (s.phase === 'lobby' && !s.players.includes(by) && s.players.length < def.maxPlayers) {
        s.players.push(by);
        s.names[by] = str(a.name, 40) || 'Player';
      } else if (s.left.includes(by)) {
        s.left = s.left.filter((p) => p !== by);
      }
      break;
    case 'leave':
      if (host && s.phase === 'lobby') {
        s.ended = true;
        s.result = 'The host closed the lobby.';
        s.phase = 'over';
      } else if (s.phase === 'lobby' || s.phase === 'over') s.players = s.players.filter((p) => p !== by);
      else if (s.players.includes(by) && !s.left.includes(by)) s.left.push(by);
      break;
    case 'kick': {
      const who = str(a.who, 64);
      if (host && who !== s.host && (s.phase === 'lobby' || s.phase === 'over')) s.players = s.players.filter((p) => p !== who);
      break;
    }
    case 'option':
      if (host && s.phase === 'lobby' && typeof a.key === 'string' && (typeof a.value === 'number' || typeof a.value === 'boolean')) {
        s.options[a.key.slice(0, 20)] = a.value;
      }
      break;
    case 'start':
      if (host && stepOk && (s.phase === 'lobby' || s.phase === 'over') && !canStart(s, ctx)) {
        // Players who left don't come back for the next game.
        s.players = present(s);
        s.left = [];
        s.result = undefined;
        s.winner = undefined;
        s.ended = undefined;
        s.games++;
        def.start(s, ctx);
      }
      break;
    case 'lobby':
      if (host && s.phase === 'over') {
        s.phase = 'lobby';
        s.players = present(s);
        s.left = [];
      }
      break;
    case 'end':
      if (host && s.phase !== 'over') {
        s.ended = true;
        s.result = 'The host ended the game.';
        s.winner = undefined;
        s.phase = 'over';
      }
      break;
    default:
      if (stepOk && s.phase !== 'lobby' && s.phase !== 'over') def.act(s, by, a, ctx);
  }
  if (s.phase !== phase) s.step++;
}

/**
 * Runs the rules for games this phone hosts: applies new moves in order and publishes
 * the result. Call once per engine; returns a stop function.
 */
export function startGameHost(engine: SyncEngine, rng: () => number = cryptoRng): () => void {
  let scheduled = false;
  const run = () => {
    scheduled = false;
    const me = engine.identity.deviceId;
    for (const trip of engine.getAlbums()) {
      const log = engine.getGames(trip.id);
      if (!log) continue;
      for (const g of listGames(engine, trip.id)) {
        if (g.state.host !== me) continue;
        const pending = log.pendingActs(g.id);
        if (pending.size === 0) continue;
        const s = clone(g.state);
        const ctx: Ctx = { rng, now: Date.now(), photos: [] };
        if (s.kind === 'whosephoto' || s.kind === 'wherewasthis') ctx.photos = photoRefs(engine, trip.id);
        let applied = false;
        // Apply each player's moves in their own order; a gap waits for the missing one.
        for (const [by, acts] of pending) {
          for (const e of acts) {
            const seen = s.seen[by] ?? 0;
            if (e.seq !== seen + 1) break;
            applyAct(s, by, e.data as Act, ctx);
            s.seen[by] = e.seq;
            applied = true;
          }
        }
        if (!applied) continue;
        s.rev = g.state.rev + 1;
        engine.addGameEvent(trip.id, g.id, 'state', s);
      }
    }
  };
  const unsub = engine.subscribe(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(run, 0);
  });
  setTimeout(run, 0);
  return unsub;
}

// ------------------------------------------------------------------ one shared phone

/**
 * Pass-the-phone games run the same rules on one phone, with no syncing. The phone itself
 * is the host (not a player), and players are just names typed in.
 */
export const PASS_HOST = 'pass-host';

export function newPassGame(kind: GameKind, players: { id: string; name: string }[], options?: Record<string, number | boolean>): GameState {
  return {
    kind,
    host: PASS_HOST,
    rev: 0,
    step: 0,
    phase: 'lobby',
    players: players.map((p) => p.id),
    names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    left: [],
    seen: {},
    options: { ...GAMES[kind].defaultOptions, ...options },
    createdAt: Date.now(),
    games: 0,
  };
}

/** Applies a move to a copy of a pass-the-phone game (`by` defaults to the phone). */
export function passAct(s: GameState, a: Act, ctx: Ctx, by: string = PASS_HOST): GameState {
  const next = clone(s);
  applyAct(next, by, { ...a, step: next.step }, ctx);
  return next;
}
