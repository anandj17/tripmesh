/**
 * Game events: a small log, separate from trip records, that phones flood to each other
 * while a game is on. Nothing here is sent in manifests, so games never bloat a trip.
 *
 * Each game has one host phone that runs the rules. Players send `act` events (join,
 * vote, …); the host applies them in order and publishes the whole game as a `state`
 * event with a higher `rev`. Everyone shows the newest state.
 *
 * Acceptance rules only ever get stricter (a newer state, a later clock), so an event
 * dropped once is dropped everywhere and can't bounce around the mesh.
 */
export interface GameEvent {
  /** 64 hex chars, random. */
  id: string;
  /** The game: the id of its first state event. */
  game: string;
  /** deviceId of the author. */
  by: string;
  /** Per-author counter within the game, from 1 (acts) or the state's rev (states). */
  seq: number;
  /** Author's clock (ms). */
  at: number;
  type: 'state' | 'act';
  data: Record<string, unknown>;
}

/** Events older than this are dropped, so finished games fade out on their own. */
export const GAME_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_FUTURE_MS = 60 * 60 * 1000;
const MAX_EVENT_JSON = 24 * 1024;
const MAX_EVENTS = 3000;

const HEX64 = /^[0-9a-f]{64}$/;

export function isValidGameEvent(e: unknown): e is GameEvent {
  if (!e || typeof e !== 'object') return false;
  const o = e as Record<string, unknown>;
  if (typeof o.id !== 'string' || !HEX64.test(o.id)) return false;
  if (typeof o.game !== 'string' || !HEX64.test(o.game)) return false;
  if (typeof o.by !== 'string' || o.by.length === 0 || o.by.length > 64) return false;
  if (typeof o.seq !== 'number' || !Number.isSafeInteger(o.seq) || o.seq < 0) return false;
  if (typeof o.at !== 'number' || !Number.isFinite(o.at)) return false;
  if (o.type !== 'state' && o.type !== 'act') return false;
  if (!o.data || typeof o.data !== 'object' || Array.isArray(o.data)) return false;
  try {
    return JSON.stringify(e).length <= MAX_EVENT_JSON;
  } catch {
    return false;
  }
}

/** The state event that wins: higher rev, then (for two takeovers at once) the larger author id. */
function newer(a: GameEvent, b: GameEvent): boolean {
  return a.seq > b.seq || (a.seq === b.seq && a.by > b.by);
}

function seenOf(state: GameEvent | undefined, by: string): number {
  const seen = state?.data.seen as Record<string, number> | undefined;
  return typeof seen?.[by] === 'number' ? seen[by] : 0;
}

export class GameLog {
  private events = new Map<string, GameEvent>();
  /** game id -> its newest state event */
  private latest = new Map<string, GameEvent>();

  constructor(initial: GameEvent[] = [], now = Date.now()) {
    for (const e of initial) this.accept(e, now);
  }

  all(): GameEvent[] {
    return [...this.events.values()];
  }

  get size(): number {
    return this.events.size;
  }

  has(id: string): boolean {
    return this.events.has(id);
  }

  latestState(game: string): GameEvent | undefined {
    return this.latest.get(game);
  }

  /** Adds an event if it's valid and still matters. Returns true if it was new. */
  accept(e: GameEvent, now = Date.now()): boolean {
    if (!isValidGameEvent(e) || this.events.has(e.id)) return false;
    if (e.at < now - GAME_TTL_MS || e.at > now + MAX_FUTURE_MS) return false;
    const cur = this.latest.get(e.game);
    if (e.type === 'state') {
      if (cur && !newer(e, cur)) return false;
      if (this.events.size >= MAX_EVENTS && !cur) return false;
      if (cur) this.events.delete(cur.id);
      this.latest.set(e.game, e);
      this.events.set(e.id, e);
      // Acts the new state has already applied are done with.
      for (const x of [...this.events.values()]) {
        if (x.game === e.game && x.type === 'act' && x.seq <= seenOf(e, x.by)) this.events.delete(x.id);
      }
      return true;
    }
    if (e.seq <= seenOf(cur, e.by)) return false;
    if (this.events.size >= MAX_EVENTS) return false;
    this.events.set(e.id, e);
    return true;
  }

  /** Drops expired events. Returns true if anything went. */
  prune(now = Date.now()): boolean {
    let changed = false;
    for (const e of [...this.events.values()]) {
      if (e.at >= now - GAME_TTL_MS) continue;
      this.events.delete(e.id);
      if (this.latest.get(e.game)?.id === e.id) this.latest.delete(e.game);
      changed = true;
    }
    return changed;
  }

  /** Acts of one game not yet applied by its newest state, per author in seq order. */
  pendingActs(game: string): Map<string, GameEvent[]> {
    const cur = this.latest.get(game);
    const out = new Map<string, GameEvent[]>();
    for (const e of this.events.values()) {
      if (e.game !== game || e.type !== 'act' || e.seq <= seenOf(cur, e.by)) continue;
      const list = out.get(e.by) ?? [];
      list.push(e);
      out.set(e.by, list);
    }
    for (const list of out.values()) list.sort((a, b) => a.seq - b.seq);
    return out;
  }

  /** The next act seq for this author in this game. */
  nextSeq(game: string, by: string): number {
    let max = seenOf(this.latest.get(game), by);
    for (const e of this.events.values()) if (e.game === game && e.by === by && e.type === 'act') max = Math.max(max, e.seq);
    return max + 1;
  }
}
