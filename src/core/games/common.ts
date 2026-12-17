import { randomBytes } from '../crypto';

export type GameKind = 'mrwhite' | 'imposter' | 'mafia' | 'whosephoto' | 'wherewasthis';

/** Fields every game's state has. Each game adds its own. */
export interface BaseState {
  kind: GameKind;
  /** deviceId of the phone running the rules. */
  host: string;
  rev: number;
  /** Bumped on each phase change, so a stale tap (a double "next") can't skip ahead. */
  step: number;
  phase: string;
  /** Joined players, in join order. */
  players: string[];
  names: Record<string, string>;
  /** Players who left mid-game; they no longer block votes or turns. */
  left: string[];
  /** deviceId -> seq of the last act the host applied. */
  seen: Record<string, number>;
  options: Record<string, number | boolean>;
  createdAt: number;
  /** Rounds played since the lobby (for "play again"). */
  games: number;
  /** Why the game ended, for the "over" screen. */
  result?: string;
  /** Team or player that won (game-specific). */
  winner?: string;
  /** Set when the host ended the game early. */
  ended?: boolean;
}

export interface PhotoRef {
  id: string;
  author: string;
}

export interface Ctx {
  rng: () => number;
  now: number;
  /** Trip photos this host can show (for photo games). */
  photos: PhotoRef[];
}

export interface Act {
  a: string;
  [k: string]: unknown;
}

export interface GameDef<S extends BaseState = BaseState> {
  kind: GameKind;
  title: string;
  minPlayers: number;
  maxPlayers: number;
  defaultOptions: Record<string, number | boolean>;
  /** Why the game can't start yet (beyond player counts), or null. */
  cannotStart?(s: S, ctx: Ctx): string | null;
  /** Deals roles etc. Called from the lobby, or from "over" to play again. Must reset all game fields. */
  start(s: S, ctx: Ctx): void;
  /** Applies one player's act (common acts are handled before this). */
  act(s: S, by: string, a: Act, ctx: Ctx): void;
}

// ------------------------------------------------------------------ helpers

export function cryptoRng(): number {
  const b = randomBytes(4);
  return (((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0) / 4294967296;
}

export function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pick<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

/** Players still in the game (not left). */
export function present(s: BaseState): string[] {
  return s.players.filter((p) => !s.left.includes(p));
}

/** Counts votes; returns the ids with the most votes (ties give several). Ignores `skip`. */
export function topVoted(votes: Record<string, string>): { top: string[]; counts: Record<string, number> } {
  const counts: Record<string, number> = {};
  for (const t of Object.values(votes)) counts[t] = (counts[t] ?? 0) + 1;
  let max = 0;
  for (const [t, c] of Object.entries(counts)) if (t !== 'skip' && c > max) max = c;
  const top = max === 0 ? [] : Object.keys(counts).filter((t) => t !== 'skip' && counts[t] === max);
  return { top, counts };
}

/** Lowercase letters and digits only, for comparing typed guesses. */
export function normalizeWord(w: string): string {
  return w
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export const str = (v: unknown, max = 80): string => (typeof v === 'string' ? v.slice(0, max) : '');
