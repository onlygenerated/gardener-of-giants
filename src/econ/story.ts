import type { GiantId } from './data';
import { giantAt, isCleared, placeHere, squadOf, type Econ } from './economy';
import type { Person } from './people';
import { worldOf } from './world';

// The game's story cards: short talks between the people who are there, each shown once a game. They are the old
// campaign's opening, its warm ground, its seed and its view from the hump (src/story/story.ts), told by whoever is in
// this game, since nobody here is the Hunter or the Brewer. Plain data and rules with no drawing.

export type StoryId = 'opening' | 'warm';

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
};

/** The card to show now, if any. */
export function storyDue(s: Econ, told: string[]): StoryId | null {
  const due = (id: StoryId, when: boolean) => when && !told.includes(id);
  if (s.inside || !s.people.length) return null;
  if (due('opening', s.turn === 0)) return 'opening';
  const beaten = worldOf(s.seed).places.some((p) => p.corpse !== undefined && isCleared(s, p));
  const here = placeHere(s);
  if (due('warm', !beaten && !!here && !!giantAt(s, here))) return 'warm';
  return null;
}

// What the squad says when a giant's heart falls, before it looks back over the whole of it (reveal.ts).

/** What suits each giant. The first one camp beats gets only the first of these, inside the longer talk. */
const GIANT_TALK: Record<GiantId, string[]> = {
  mossback: ['Those ridges were its back. We have been walking about on a boar.', 'The horns alone are longer than the way from camp to the woods.'],
  rootstag: ['A stag. All those roots were its legs, and the thicket up top was its antlers.', 'It must have stood so long that the ground took hold of it.'],
  mireback: ['Every little island out there was a rib, or the mud caught between two.', 'It lay down in the water and the water kept it.'],
  burrowback: ['The tunnels were its own digging. It went to sleep in the middle of one.', 'Plate over plate. No wonder we had to go round.'],
  puffwarden: ['All those sacs, and that vent. It was breathing spores over the whole valley.', 'Best not to think about how much of it we breathed.'],
  skywhale: ['Those cliffs were fins. This thing swam, up there, over all of us.', 'It came down a long way. Look how the tail broke.'],
};

/** The lines of the talk. The first one is the longest, and ends on what comes next. */
export const revealTalk = (giant: GiantId, first: boolean): string[] =>
  first
    ? [
        'It is over. Feel that? The pulse has stopped.',
        'The orchid had its roots round the heart. When it let go, the whole hill went quiet.',
        GIANT_TALK[giant][0],
        'It was a giant, all of it. The jungle grew over it, ribs and all.',
        'And out past the trees there is a pale patch, creeping toward camp, slowly, the way a stain spreads.',
      ]
    : GIANT_TALK[giant];

/** Who says what: at camp's start everyone who is there, later the squad. */
export function linesOf(s: Econ, id: StoryId): { who: Person; text: string }[] {
  const there = id === 'opening' ? s.people : squadOf(s);
  return STORY[id].lines.slice(0, there.length).map((text, i) => ({ who: there[i], text }));
}
