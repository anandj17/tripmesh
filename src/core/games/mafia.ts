import { Act, BaseState, Ctx, GameDef, pick, present, shuffle, str, topVoted } from './common';

export type MafiaRole = 'mafia' | 'doctor' | 'detective' | 'villager';

export interface MafiaState extends BaseState {
  kind: 'mafia';
  /** roles -> night -> morning -> vote -> verdict -> night … -> over */
  phase: string;
  roles: Record<string, MafiaRole>;
  dead: string[];
  day: number;
  ready: string[];
  /**
   * Night choices. Every living player sends one (villagers pick a decoy), so nobody can
   * tell who has a night role from who is tapping.
   */
  night: Record<string, string>;
  /** Who the doctor saved last night (can't save the same person twice in a row). */
  lastSave?: string;
  /** Public result of the last night. */
  dawn?: { killed?: string; role?: MafiaRole };
  /** detective -> what they learned, in order (private to them). */
  checks: Record<string, { target: string; mafia: boolean }[]>;
  votes: Record<string, string>;
  verdict?: { out?: string; role?: MafiaRole; counts: Record<string, number> };
}

export const alive = (s: MafiaState) => present(s).filter((p) => !s.dead.includes(p));

export function mafiaCount(n: number, options: Record<string, number | boolean>): number {
  if (typeof options.mafia === 'number' && options.mafia > 0) return Math.min(options.mafia, Math.floor((n - 1) / 2));
  return n <= 6 ? 1 : n <= 10 ? 2 : 3;
}

function checkWin(s: MafiaState): boolean {
  const a = alive(s);
  const m = a.filter((p) => s.roles[p] === 'mafia').length;
  if (m === 0) {
    s.winner = 'town';
    s.result = 'Every member of the Mafia was found.';
  } else if (m >= a.length - m) {
    s.winner = 'mafia';
    s.result = 'The Mafia now matches the town in number.';
  } else return false;
  s.phase = 'over';
  return true;
}

function resolveNight(s: MafiaState, ctx: Ctx): void {
  const a = alive(s);
  const mafiaVotes: Record<string, string> = {};
  let save: string | undefined;
  for (const p of a) {
    const t = s.night[p];
    if (!t) continue;
    if (s.roles[p] === 'mafia') mafiaVotes[p] = t;
    else if (s.roles[p] === 'doctor') save = t;
    else if (s.roles[p] === 'detective') (s.checks[p] ??= []).push({ target: t, mafia: s.roles[t] === 'mafia' });
  }
  const { top } = topVoted(mafiaVotes);
  const target = top.length ? pick(top, ctx.rng) : undefined;
  s.lastSave = save;
  if (target && target !== save) {
    s.dead.push(target);
    s.dawn = { killed: target, role: s.roles[target] };
  } else {
    s.dawn = {};
  }
  s.night = {};
  if (!checkWin(s)) s.phase = 'morning';
}

/** Valid night choices for a player. */
export function nightTargets(s: MafiaState, p: string): string[] {
  const a = alive(s);
  switch (s.roles[p]) {
    case 'mafia':
      return a.filter((x) => s.roles[x] !== 'mafia');
    case 'doctor':
      return a.filter((x) => x !== s.lastSave);
    default:
      // Detectives check someone else. Villagers pick too (it doesn't count), so every
      // phone looks the same at night.
      return a.filter((x) => x !== p);
  }
}

function tally(s: MafiaState): void {
  const { top, counts } = topVoted(s.votes);
  const skips = counts.skip ?? 0;
  const out = top.length === 1 && counts[top[0]] > skips ? top[0] : undefined;
  if (out) s.dead.push(out);
  s.verdict = { out, role: out ? s.roles[out] : undefined, counts };
  s.votes = {};
  if (!checkWin(s)) s.phase = 'verdict';
}

export const mafia: GameDef<MafiaState> = {
  kind: 'mafia',
  title: 'Mafia',
  minPlayers: 5,
  maxPlayers: 20,
  defaultOptions: { mafia: 0, doctor: true, detective: true },

  start(s, ctx) {
    const players = shuffle(present(s), ctx.rng);
    const m = mafiaCount(players.length, s.options);
    s.roles = {};
    let i = 0;
    for (; i < m; i++) s.roles[players[i]] = 'mafia';
    if (s.options.doctor !== false) s.roles[players[i++]] = 'doctor';
    if (s.options.detective !== false) s.roles[players[i++]] = 'detective';
    for (; i < players.length; i++) s.roles[players[i]] = 'villager';
    s.dead = [];
    s.day = 0;
    s.ready = [];
    s.night = {};
    s.lastSave = undefined;
    s.dawn = undefined;
    s.checks = {};
    s.votes = {};
    s.verdict = undefined;
    s.phase = 'roles';
  },

  act(s, by, a: Act, ctx) {
    const host = by === s.host;
    const living = alive(s);
    switch (a.a) {
      case 'ready':
        if (s.phase === 'roles' && !s.ready.includes(by)) s.ready.push(by);
        if (s.phase === 'roles' && present(s).every((p) => s.ready.includes(p))) s.phase = 'night';
        return;
      case 'next':
        if (!host) return;
        if (s.phase === 'roles' || s.phase === 'verdict') {
          s.phase = 'night';
          s.night = {};
        } else if (s.phase === 'morning') {
          s.day++;
          s.phase = 'vote';
          s.votes = {};
        }
        return;
      case 'night': {
        if (s.phase !== 'night' || !living.includes(by)) return;
        const t = str(a.target, 64);
        const targets = nightTargets(s, by);
        if (targets.length ? !targets.includes(t) : t !== 'sleep') return;
        s.night[by] = t;
        if (living.every((p) => s.night[p])) resolveNight(s, ctx);
        return;
      }
      case 'resolve':
        if (host && s.phase === 'night') resolveNight(s, ctx);
        return;
      case 'vote': {
        const t = str(a.target, 64);
        if (s.phase !== 'vote' || !living.includes(by)) return;
        if (t !== 'skip' && (t === by || !living.includes(t))) return;
        s.votes[by] = t;
        if (living.every((p) => s.votes[p])) tally(s);
        return;
      }
      case 'tally':
        if (host && s.phase === 'vote') tally(s);
        return;
      case 'eliminate': {
        // One shared phone: the town voted out loud; `skip` means nobody goes.
        const who = str(a.who, 64);
        if (!host || s.phase !== 'vote' || (who !== 'skip' && !living.includes(who))) return;
        s.votes = { [by]: who };
        tally(s);
        return;
      }
    }
  },
};
