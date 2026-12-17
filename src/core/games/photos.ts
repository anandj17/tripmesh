import { Act, BaseState, Ctx, GameDef, PhotoRef, present, shuffle, str } from './common';

/** Shared by both photo games: rounds of one photo each, then a scoreboard. */
interface PhotoRoundsState extends BaseState {
  /** question -> answer -> question … -> over */
  phase: string;
  round: number;
  scores: Record<string, number>;
  /** Host clock when the current question went up. */
  askedAt: number;
}

// ------------------------------------------------------------------ Whose photo?

export interface WhosePhotoState extends PhotoRoundsState {
  kind: 'whosephoto';
  items: { photo: string; author: string; choices: string[] }[];
  /** player -> guessed author (current round) */
  answers: Record<string, string>;
}

/** Photos spread across photographers: take turns between authors, random within each. */
function spreadByAuthor(photos: PhotoRef[], n: number, rng: () => number): PhotoRef[] {
  const byAuthor = new Map<string, PhotoRef[]>();
  for (const p of shuffle(photos, rng)) byAuthor.set(p.author, [...(byAuthor.get(p.author) ?? []), p]);
  const out: PhotoRef[] = [];
  const authors = shuffle([...byAuthor.keys()], rng);
  while (out.length < n && authors.some((a) => byAuthor.get(a)!.length)) {
    for (const a of authors) {
      const next = byAuthor.get(a)!.shift();
      if (next && out.length < n) out.push(next);
    }
  }
  return shuffle(out, rng);
}

/** Players who can answer this round of "Whose photo?" (not the photographer). */
export function whoseAnswerers(s: WhosePhotoState): string[] {
  const item = s.items[s.round];
  return present(s).filter((p) => p !== item?.author);
}

function revealWhose(s: WhosePhotoState): void {
  const item = s.items[s.round];
  for (const [p, guess] of Object.entries(s.answers)) if (guess === item.author) s.scores[p] = (s.scores[p] ?? 0) + 1;
  s.phase = 'answer';
}

/** One shared phone: the host taps who got it right, a point each. */
function awardPoints(s: PhotoRoundsState, award: unknown): void {
  if (!Array.isArray(award)) return;
  for (const p of new Set(award)) if (typeof p === 'string' && present(s).includes(p)) s.scores[p] = (s.scores[p] ?? 0) + 1;
}

function finish(s: PhotoRoundsState): void {
  const ranked = present(s).sort((a, b) => (s.scores[b] ?? 0) - (s.scores[a] ?? 0));
  const best = s.scores[ranked[0]] ?? 0;
  const winners = ranked.filter((p) => (s.scores[p] ?? 0) === best);
  s.winner = winners.join(',');
  s.result = best === 0 ? 'Nobody scored this time.' : winners.length > 1 ? 'A tie at the top!' : `${s.names[winners[0]] ?? 'Someone'} wins!`;
  s.phase = 'over';
}

function nextRound(s: PhotoRoundsState, total: number, ctx: Ctx): void {
  if (s.round + 1 >= total) return finish(s);
  s.round++;
  s.askedAt = ctx.now;
  s.phase = 'question';
}

export const whosePhoto: GameDef<WhosePhotoState> = {
  kind: 'whosephoto',
  title: 'Whose photo?',
  minPlayers: 2,
  maxPlayers: 30,
  defaultOptions: { rounds: 10 },

  cannotStart(_s, ctx) {
    const authors = new Set(ctx.photos.map((p) => p.author));
    if (ctx.photos.length < 3 || authors.size < 2) return 'Needs at least 3 trip photos taken by 2 or more people.';
    return null;
  },

  start(s, ctx) {
    const rounds = typeof s.options.rounds === 'number' ? s.options.rounds : 10;
    const allAuthors = [...new Set(ctx.photos.map((p) => p.author))];
    s.items = spreadByAuthor(ctx.photos, rounds, ctx.rng).map((p) => {
      const others = shuffle(allAuthors.filter((a) => a !== p.author), ctx.rng).slice(0, 5);
      return { photo: p.id, author: p.author, choices: shuffle([p.author, ...others], ctx.rng) };
    });
    s.round = 0;
    s.scores = {};
    s.answers = {};
    s.askedAt = ctx.now;
    s.phase = 'question';
  },

  act(s, by, a: Act, ctx) {
    const host = by === s.host;
    switch (a.a) {
      case 'answer': {
        const t = str(a.author, 64);
        const item = s.items[s.round];
        if (s.phase !== 'question' || !item || !whoseAnswerers(s).includes(by) || !item.choices.includes(t)) return;
        s.answers[by] = t;
        if (whoseAnswerers(s).every((p) => s.answers[p])) revealWhose(s);
        return;
      }
      case 'reveal':
        if (host && s.phase === 'question') revealWhose(s);
        return;
      case 'next':
        if (host && s.phase === 'answer') {
          awardPoints(s, a.award);
          s.answers = {};
          nextRound(s, s.items.length, ctx);
        }
        return;
    }
  },
};

// ------------------------------------------------------------------ Where was this?

/** How long the close-up takes to zoom all the way out. */
export const ZOOM_MS = 20_000;

export interface WhereWasThisState extends PhotoRoundsState {
  kind: 'wherewasthis';
  /** fx, fy: the close-up's focus point (0..1 of the photo). */
  items: { photo: string; author: string; choices: string[]; fx: number; fy: number }[];
  /** player -> their pick and how long they took (ms) */
  answers: Record<string, { pick: string; ms: number }>;
  /** Points each player got in the current round. */
  gained: Record<string, number>;
}

/** Up to 100 points: 50 for being right, plus up to 50 for being quick. */
export function wherePoints(ms: number): number {
  const t = Math.min(Math.max(ms, 0), ZOOM_MS);
  return 50 + Math.round(50 * (1 - t / ZOOM_MS));
}

function revealWhere(s: WhereWasThisState): void {
  const item = s.items[s.round];
  s.gained = {};
  for (const [p, ans] of Object.entries(s.answers)) {
    if (ans.pick !== item.photo) continue;
    const pts = wherePoints(ans.ms);
    s.gained[p] = pts;
    s.scores[p] = (s.scores[p] ?? 0) + pts;
  }
  s.phase = 'answer';
}

export const whereWasThis: GameDef<WhereWasThisState> = {
  kind: 'wherewasthis',
  title: 'Where was this?',
  minPlayers: 2,
  maxPlayers: 30,
  defaultOptions: { rounds: 8 },

  cannotStart(_s, ctx) {
    return ctx.photos.length < 4 ? 'Needs at least 4 trip photos.' : null;
  },

  start(s, ctx) {
    const rounds = typeof s.options.rounds === 'number' ? s.options.rounds : 8;
    const pool = shuffle(ctx.photos, ctx.rng);
    s.items = pool.slice(0, Math.min(rounds, pool.length)).map((p) => {
      const decoys = shuffle(pool.filter((x) => x.id !== p.id), ctx.rng).slice(0, 3);
      return {
        photo: p.id,
        author: p.author,
        choices: shuffle([p.id, ...decoys.map((d) => d.id)], ctx.rng),
        fx: 0.25 + ctx.rng() * 0.5,
        fy: 0.25 + ctx.rng() * 0.5,
      };
    });
    s.round = 0;
    s.scores = {};
    s.answers = {};
    s.gained = {};
    s.askedAt = ctx.now;
    s.phase = 'question';
  },

  act(s, by, a: Act, ctx) {
    const host = by === s.host;
    switch (a.a) {
      case 'answer': {
        const pickId = str(a.photo, 64);
        const item = s.items[s.round];
        if (s.phase !== 'question' || !item || !present(s).includes(by) || s.answers[by] || !item.choices.includes(pickId)) return;
        if (Number(a.round) !== s.round) return;
        const ms = typeof a.ms === 'number' && Number.isFinite(a.ms) ? a.ms : ZOOM_MS;
        s.answers[by] = { pick: pickId, ms };
        if (present(s).every((p) => s.answers[p])) revealWhere(s);
        return;
      }
      case 'reveal':
        if (host && s.phase === 'question') revealWhere(s);
        return;
      case 'next':
        if (host && s.phase === 'answer') {
          awardPoints(s, a.award);
          s.answers = {};
          s.gained = {};
          nextRound(s, s.items.length, ctx);
        }
        return;
    }
  },
};
