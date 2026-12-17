import { Act, BaseState, Ctx, GameDef, normalizeWord, pick, present, shuffle, str, topVoted } from './common';
import { WORD_PAIRS } from './words';

export type MrWhiteRole = 'civ' | 'und' | 'white';

export interface MrWhiteState extends BaseState {
  kind: 'mrwhite';
  /** reveal -> clues -> vote -> out -> (guess) -> clues … -> over */
  phase: string;
  civWord?: string;
  undWord?: string;
  roles: Record<string, MrWhiteRole>;
  /** Eliminated, in order. */
  out: string[];
  round: number;
  /** Speaking order for this round (players still in). */
  order: string[];
  ready: string[];
  votes: Record<string, string>;
  /** Set during a tie-break vote: only these can be voted for. */
  runoff?: string[];
  /** The latest vote's outcome. */
  last?: { who?: string; role?: MrWhiteRole; counts: Record<string, number> };
  /** Mr. White's last-chance guess. */
  guess?: string;
}

const inGame = (s: MrWhiteState) => present(s).filter((p) => !s.out.includes(p));

/** How many undercovers and Mr. Whites for n players (options override). */
export function mrWhiteCounts(n: number, options: Record<string, number | boolean>): { und: number; white: number } {
  let white = typeof options.white === 'number' && options.white >= 0 ? options.white : 1;
  let und = typeof options.und === 'number' && options.und >= 0 ? options.und : n >= 9 ? 2 : n >= 5 ? 1 : 0;
  // Civilians must clearly outnumber the infiltrators.
  while (und + white > 0 && n - (und + white) < Math.max(2, und + white + 1)) {
    if (und > 0) und--;
    else white--;
  }
  return { und, white };
}

function speakingOrder(s: MrWhiteState, rng: () => number): string[] {
  const order = shuffle(inGame(s), rng);
  // Mr. White never has to speak first.
  if (order.length > 1 && s.roles[order[0]] === 'white') {
    const i = order.findIndex((p) => s.roles[p] !== 'white');
    if (i > 0) [order[0], order[i]] = [order[i], order[0]];
  }
  return order;
}

function checkWin(s: MrWhiteState): boolean {
  const alive = inGame(s);
  const imps = alive.filter((p) => s.roles[p] !== 'civ').length;
  const civs = alive.length - imps;
  if (imps === 0) {
    s.winner = 'civ';
    s.result = 'The civilians found every infiltrator.';
  } else if (civs <= 1) {
    s.winner = 'imp';
    s.result = 'The infiltrators survived until the end.';
  } else return false;
  s.phase = 'over';
  return true;
}

function tally(s: MrWhiteState): void {
  const { top, counts } = topVoted(s.votes);
  if (top.length === 1) {
    const who = top[0];
    s.out.push(who);
    s.last = { who, role: s.roles[who], counts };
    s.runoff = undefined;
    s.votes = {};
    if (s.roles[who] === 'white') {
      s.phase = 'guess';
      return;
    }
    if (!checkWin(s)) s.phase = 'out';
    return;
  }
  if (!s.runoff && top.length > 1) {
    s.runoff = top;
    s.votes = {};
    s.last = { counts };
    return;
  }
  // A tie again (or nobody voted): nobody leaves this round.
  s.last = { counts };
  s.runoff = undefined;
  s.votes = {};
  s.phase = 'out';
}

export const mrWhite: GameDef<MrWhiteState> = {
  kind: 'mrwhite',
  title: 'Mr. White',
  minPlayers: 4,
  maxPlayers: 20,
  defaultOptions: { white: 1, und: -1 },

  start(s, ctx) {
    const players = present(s);
    const [civWord, undWord] = shuffle(pick(WORD_PAIRS, ctx.rng), ctx.rng) as [string, string];
    const { und, white } = mrWhiteCounts(players.length, s.options);
    const dealt = shuffle(players, ctx.rng);
    s.roles = {};
    dealt.forEach((p, i) => (s.roles[p] = i < white ? 'white' : i < white + und ? 'und' : 'civ'));
    s.civWord = civWord;
    s.undWord = undWord;
    s.out = [];
    s.round = 1;
    s.ready = [];
    s.votes = {};
    s.runoff = undefined;
    s.last = undefined;
    s.guess = undefined;
    s.order = speakingOrder(s, ctx.rng);
    s.phase = 'reveal';
  },

  act(s, by, a: Act, ctx: Ctx) {
    const host = by === s.host;
    const alive = inGame(s);
    switch (a.a) {
      case 'ready':
        if (s.phase === 'reveal' && !s.ready.includes(by)) s.ready.push(by);
        if (s.phase === 'reveal' && alive.every((p) => s.ready.includes(p))) s.phase = 'clues';
        return;
      case 'next':
        if (!host) return;
        if (s.phase === 'reveal') s.phase = 'clues';
        else if (s.phase === 'clues') {
          s.phase = 'vote';
          s.votes = {};
        } else if (s.phase === 'out') {
          s.round++;
          s.order = speakingOrder(s, ctx.rng);
          s.last = undefined;
          s.phase = 'clues';
        }
        return;
      case 'vote': {
        const t = str(a.target, 64);
        if (s.phase !== 'vote' || !alive.includes(by) || t === by || !alive.includes(t)) return;
        if (s.runoff && !s.runoff.includes(t)) return;
        s.votes[by] = t;
        if (alive.every((p) => s.votes[p])) tally(s);
        return;
      }
      case 'tally':
        if (host && s.phase === 'vote') tally(s);
        return;
      case 'eliminate': {
        // One shared phone: the group voted out loud and the host records who goes.
        const who = str(a.who, 64);
        if (!host || s.phase !== 'vote' || !alive.includes(who)) return;
        s.votes = { [by]: who };
        s.runoff = undefined;
        tally(s);
        return;
      }
      case 'guess': {
        if (s.phase !== 'guess' || s.last?.who !== by) return;
        const g = str(a.word, 60).trim();
        if (!g) return;
        s.guess = g;
        if (normalizeWord(g) === normalizeWord(s.civWord ?? '')) {
          s.winner = 'white';
          s.result = `Mr. White guessed the word: ${s.civWord}.`;
          s.phase = 'over';
        } else if (!checkWin(s)) s.phase = 'out';
        return;
      }
    }
  },
};
