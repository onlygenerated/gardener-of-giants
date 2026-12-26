import { giantAt, isCleared, placeHere, squadOf, type Econ } from './economy';
import type { Person } from './people';
import { worldOf } from './world';

// The game's story cards: short talks between the people who are there, each shown once a game. They are the old
// campaign's opening, its warm ground, its seed and its view from the hump (src/story/story.ts), told by whoever is in
// this game, since nobody here is the Hunter or the Brewer. Plain data and rules with no drawing.

export type StoryId = 'opening' | 'warm' | 'quiet';

interface Moment {
  title: string;
  /** One line a person, the leader first. With fewer people there the last lines go unsaid, so each has to make sense without them. */
  lines: string[];
  /** The button that closes it. */
  go: string;
}

export const STORY: Record<StoryId, Moment> = {
  opening: {
    title: 'A new camp',
    lines: [
      'Dry ground, and nobody has picked it over. We can make a camp of this.',
      'See how everything here leans one way? Something out there is drinking the land dry. I want to know what.',
      'We eat first. There is food and wood close by. The huge shapes farther out can wait until we are ready for them.',
    ],
    go: 'Start the camp',
  },
  // At the first giant, before going in.
  warm: {
    title: 'Warm ground',
    lines: [
      'The ground is warm. Warm like a sleeping animal, and it rises and falls.',
      'Nothing grows warm like this by itself. Those ridges are too even to be rock. They curve like ribs.',
      'Hold still. Feel that through your boots? That is a pulse. Slow, and very big.',
    ],
    go: 'Go on',
  },
  // After the first giant is cleared.
  quiet: {
    title: 'What lay under the hill',
    lines: [
      'It was a giant, all of it. The jungle grew over it, ribs and all.',
      'The orchid had its roots round the heart. When it let go, the whole hill went quiet.',
      'I looked back from the top. There is a pale patch past the trees, creeping toward camp, slowly, the way a stain spreads.',
    ],
    go: 'Go on',
  },
};

/** The card to show now, if any. */
export function storyDue(s: Econ, told: string[]): StoryId | null {
  const due = (id: StoryId, when: boolean) => when && !told.includes(id);
  if (s.inside || !s.people.length) return null;
  if (due('opening', s.turn === 0)) return 'opening';
  const beaten = worldOf(s.seed).places.some((p) => p.corpse !== undefined && isCleared(s, p));
  if (due('quiet', beaten)) return 'quiet';
  const here = placeHere(s);
  if (due('warm', !beaten && !!here && !!giantAt(s, here))) return 'warm';
  return null;
}

/** Who says what: at camp's start everyone who is there, later the squad. */
export function linesOf(s: Econ, id: StoryId): { who: Person; text: string }[] {
  const there = id === 'opening' ? s.people : squadOf(s);
  return STORY[id].lines.slice(0, there.length).map((text, i) => ({ who: there[i], text }));
}
