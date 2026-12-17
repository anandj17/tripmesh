import { Act, BaseState, GameDef, pick, present, shuffle, str, topVoted } from './common';
import { LOCATIONS } from './words';

export interface ImposterState extends BaseState {
  kind: 'imposter';
  /** play -> vote -> (lastguess) -> over; the imposter can jump to `guess` from play */
  phase: string;
  location?: string;
  /** Everyone's role at the location ('' for the imposter). */
  roles: Record<string, string>;
  imposter: string;
  /** Asks the first question. */
  first: string;
  /** Host clock; round timer for display. */
  endsAt: number;
  votes: Record<string, string>;
  accused?: string;
  counts?: Record<string, number>;
  guess?: string;
  /** Locations in play (the imposter picks from these). */
  places: string[];
}

export const LOCATION_NAMES = LOCATIONS.map((l) => l.name);

function imposterGuess(s: ImposterState, g: string): void {
  s.guess = g;
  if (g === s.location) {
    s.winner = 'imposter';
    s.result = `The imposter worked out the location: ${s.location}.`;
  } else {
    s.winner = 'group';
    s.result = `The imposter guessed ${g}, but it was ${s.location}.`;
  }
  s.phase = 'over';
}

function tally(s: ImposterState): void {
  const { top, counts } = topVoted(s.votes);
  s.counts = counts;
  s.accused = top.length === 1 ? top[0] : undefined;
  if (!s.accused) {
    s.winner = 'imposter';
    s.result = 'The vote was split, so the imposter slipped away.';
    s.phase = 'over';
  } else if (s.accused !== s.imposter) {
    s.winner = 'imposter';
    s.result = 'The group accused an innocent player.';
    s.phase = 'over';
  } else {
    // Caught, but the imposter gets one last chance to name the place.
    s.phase = 'lastguess';
  }
}

export const imposter: GameDef<ImposterState> = {
  kind: 'imposter',
  title: 'Imposter',
  minPlayers: 3,
  maxPlayers: 12,
  defaultOptions: { minutes: 8 },

  start(s, ctx) {
    const players = present(s);
    // A board of 16 places, always including the real one.
    const places = shuffle(LOCATIONS, ctx.rng).slice(0, 16);
    const loc = pick(places, ctx.rng);
    s.places = places.map((l) => l.name).sort();
    s.location = loc.name;
    s.imposter = pick(players, ctx.rng);
    const roles = shuffle(loc.roles, ctx.rng);
    s.roles = {};
    let i = 0;
    for (const p of players) s.roles[p] = p === s.imposter ? '' : roles[i++ % roles.length];
    s.first = pick(players, ctx.rng);
    const minutes = typeof s.options.minutes === 'number' ? s.options.minutes : 8;
    s.endsAt = ctx.now + minutes * 60_000;
    s.votes = {};
    s.accused = undefined;
    s.counts = undefined;
    s.guess = undefined;
    s.phase = 'play';
  },

  act(s, by, a: Act) {
    const players = present(s);
    switch (a.a) {
      case 'callvote':
        if (by === s.host && s.phase === 'play') {
          s.phase = 'vote';
          s.votes = {};
        }
        return;
      case 'vote': {
        const t = str(a.target, 64);
        if (s.phase !== 'vote' || !players.includes(by) || t === by || !players.includes(t)) return;
        s.votes[by] = t;
        if (players.every((p) => s.votes[p])) tally(s);
        return;
      }
      case 'tally':
        if (by === s.host && s.phase === 'vote') tally(s);
        return;
      case 'accuse': {
        // One shared phone: the group agreed out loud on who to accuse.
        const who = str(a.who, 64);
        if (by !== s.host || s.phase !== 'vote' || !players.includes(who)) return;
        s.votes = { [by]: who };
        tally(s);
        return;
      }
      case 'guess': {
        const g = str(a.location, 64);
        if (by !== s.imposter || !s.places.includes(g)) return;
        if (s.phase === 'play' || s.phase === 'vote' || s.phase === 'lastguess') imposterGuess(s, g);
        return;
      }
    }
  },
};
