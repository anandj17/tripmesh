import type { GameKind } from '../../core';
import type { IconName } from '../components';

export interface GameInfo {
  kind: GameKind;
  title: string;
  tagline: string;
  icon: IconName;
  color: string;
  soft: string;
  players: string;
  time: string;
  rules: string[];
}

export const CATALOG: GameInfo[] = [
  {
    kind: 'mrwhite',
    title: 'Mr. White',
    tagline: 'Everyone gets a secret word except Mr. White, who has to bluff.',
    icon: 'eye-off-outline',
    color: '#7C3AED',
    soft: '#F1EAFE',
    players: '4–20 players',
    time: '10–20 min',
    rules: [
      'Most players (civilians) get the same secret word. An undercover player gets a similar but different word, and doesn’t know it.',
      'Mr. White gets no word at all and must bluff.',
      'Each round, take turns in the order shown and say one word or short clue about your word, out loud.',
      'Then everyone votes on their phone for who to eliminate. A tie goes to a re-vote between the tied players.',
      'If Mr. White is voted out, they get one guess at the civilians’ word. A correct guess wins the game.',
      'Civilians win by eliminating every infiltrator. Infiltrators win if only one civilian is left.',
    ],
  },
  {
    kind: 'imposter',
    title: 'Imposter',
    tagline: 'Everyone knows the location except the imposter, who has to work it out.',
    icon: 'help-buoy-outline',
    color: '#0891B2',
    soft: '#E3F5FA',
    players: '3–12 players',
    time: '8–10 min',
    rules: [
      'Everyone except the imposter sees the same location and a role there.',
      'The first player asks anyone a question about the place. Whoever answers asks the next question.',
      'Be vague enough that the imposter can’t work out the location, but clear enough to prove you know it.',
      'At any time, the imposter can reveal themselves and guess the location. A correct guess wins for the imposter.',
      'When time is up or the group is ready, the host calls a vote. If the group catches the imposter, the imposter gets one last guess.',
    ],
  },
  {
    kind: 'mafia',
    title: 'Mafia',
    tagline: 'A hidden Mafia picks people off at night. Find them before it’s too late.',
    icon: 'moon-outline',
    color: '#DC2626',
    soft: '#FDECEC',
    players: '5–20 players',
    time: '15–30 min',
    rules: [
      'Everyone gets a secret role: Mafia, Doctor, Detective or Villager. Members of the Mafia know each other.',
      'Night: everyone looks at their phone. The Mafia picks someone to eliminate, the Doctor picks someone to protect, and the Detective checks one player. Villagers tap any name too (it doesn’t count), so nobody can tell who is doing what.',
      'Morning: the app shows who, if anyone, didn’t survive.',
      'Day: discuss, then vote someone out, or skip the vote.',
      'The town wins when every member of the Mafia is out. The Mafia wins when it matches the rest of the town in number.',
      'Your phone runs the night, so nobody has to sit out as narrator.',
    ],
  },
  {
    kind: 'whosephoto',
    title: 'Whose photo?',
    tagline: 'A photo from the trip appears. Guess who took it.',
    icon: 'camera-outline',
    color: '#F26B3A',
    soft: '#FFEEE6',
    players: '2+ players',
    time: '5 min',
    rules: [
      'Each round shows a random photo from this trip’s shared album.',
      'Guess which member took it. The photographer sits out that round, but no hints!',
      'Each correct guess scores a point. The highest score after the last round wins.',
    ],
  },
  {
    kind: 'wherewasthis',
    title: 'Where was this?',
    tagline: 'A close-up from the trip slowly zooms out. Spot the photo first.',
    icon: 'scan-outline',
    color: '#0F766E',
    soft: '#E3F4F1',
    players: '2+ players',
    time: '5 min',
    rules: [
      'Each round starts with a close-up of a trip photo that slowly zooms out.',
      'Pick the photo it comes from out of four choices.',
      'A right answer scores 50 points, plus up to 50 more for answering quickly. You get one pick per round.',
    ],
  },
];

export const gameInfo = (k: GameKind): GameInfo => CATALOG.find((g) => g.kind === k)!;
