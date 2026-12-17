import type { CampState } from '../camp/camp';
import { recruit } from '../camp/camp';
import type { KindId } from '../fight/rules';

// The story (milestone 11): the wilting garden hook, the Brewer joining, and the short pauses where the heroes
// talk about what they find. Plain data and rules with no drawing, so they can be tested without a browser.
//
// Lines come from the heroes, never a narrator, and depend on who is in the squad: each moment lists what each
// hero would say, and only the heroes who are there speak. A run with the Hunter and the Brewer shows 15 lines
// (3 at the garden, then 2 each at the warm ground, the moving moss, the rib ridge, the heartbeat, the seed and
// the view from the hump). Each is dismissed with one tap. Every line is in this file so the writing is one edit.

export interface Line {
  who: KindId;
  text: string;
}

export type MomentId = 'hook' | 'hillWait' | 'warm' | 'moss' | 'ribs' | 'heartbeat' | 'seed' | 'hump' | 'arrival';

export interface Moment {
  title: string;
  /** What each hero says, in the order the talk goes. A line is shown only when its hero is in the squad. */
  lines: Line[];
}

export const MOMENTS: Record<MomentId, Moment> = {
  // At the wilting garden, the first time the squad walks there (milestone 19; milestone 20 moves it into the garden). The Brewer is not in the squad yet, so every line shows.
  hook: {
    title: 'The wilting garden',
    lines: [
      { who: 'brewer', text: 'Stop. Do not water that. The leaves are not dying from the tips, they are dying from the root. Something is drinking this ground dry.' },
      { who: 'hunter', text: 'Who are you? ...Never mind. You know plants. What is it?' },
      { who: 'brewer', text: 'Not a blight. The sickness runs uphill. Follow the warm ground north and it ends at that green hill. Take me with you and I will show you.' },
    ],
  },
  // On the hill before anyone who knows plants has joined.
  hillWait: {
    title: 'The Mossback hill',
    lines: [
      { who: 'hunter', text: 'Warm ground, and the moss moves when I look away. I am not going in blind. Someone who knows plants should see this first.' },
      { who: 'spotter', text: 'The ground here is warm, and it is steady, like breathing. I would not go in without someone who knows plants.' },
    ],
  },
  // On the hill, the first time the squad could go in.
  warm: {
    title: 'Warm ground',
    lines: [
      { who: 'hunter', text: 'The ground is warm. Warm like a sleeping animal, and it rises and falls.' },
      { who: 'brewer', text: 'Nothing grows warm like this by itself. Something under this hill is alive.' },
      { who: 'spotter', text: 'Warm even through my boots. I do not like how steady it is.' },
    ],
  },
  // Walking into the lynx run.
  moss: {
    title: 'Moving moss',
    lines: [
      { who: 'hunter', text: 'That moss was not there a minute ago. It keeps pace with us. Weapons ready.' },
      { who: 'brewer', text: 'It leans when we pass. Slowly, like it is listening.' },
      { who: 'spotter', text: 'Something is walking in the moss. One set of paws, and it is very good at not being seen.' },
    ],
  },
  // Walking onto the rib ridge.
  ribs: {
    title: 'The rib ridge',
    lines: [
      { who: 'hunter', text: 'Those ridges are too even. Three, four, five of them, like the ribs of a boat.' },
      { who: 'brewer', text: 'Or the ribs of something. Mind your feet. I would rather not step on anything that remembers.' },
      { who: 'spotter', text: 'The ridges curve the same way all along. Nothing grows to a plan unless it was made to.' },
    ],
  },
  // Walking into the vein tunnels, on the way to the heart.
  heartbeat: {
    title: 'A heartbeat',
    lines: [
      { who: 'hunter', text: 'Hold still. Feel that through your boots? That is a pulse. Slow, and very big.' },
      { who: 'brewer', text: 'The tunnels narrow the way veins do. We are walking toward the source of it.' },
      { who: 'spotter', text: 'The glow brightens every time the floor beats. Keep to the middle.' },
    ],
  },
  // After the orchid falls and the cutting comes free.
  seed: {
    title: 'The seed',
    lines: [
      { who: 'hunter', text: 'It came loose in my hand. Glowing, and warm, like the ground on the hill.' },
      { who: 'brewer', text: 'It is a cutting, a living one. The orchid was holding it against the heart. I do not know what we have just taken.' },
      { who: 'spotter', text: 'It glows brighter when the floor beats. Wrap it well.' },
    ],
  },
  // From the hump lookout: the reveal.
  hump: {
    title: 'The view from the hump',
    lines: [
      { who: 'hunter', text: 'Look at the shape of it. A long back, a ridge of ribs, and that could almost be a head, half buried. We have been walking on a body.' },
      { who: 'brewer', text: 'A giant. The jungle grew over a giant. And look past the trees: a pale patch, spreading toward home.' },
      { who: 'spotter', text: 'I can see the patch from here. It is creeping toward camp, slowly, the way a stain spreads.' },
    ],
  },
  // At camp, when the guest hut is built and the Spotter walks in (milestone 12). The Spotter is the one arriving, so
  // the Spotter's lines always show and the others answer if they are alive.
  arrival: {
    title: 'A guest at camp',
    lines: [
      { who: 'spotter', text: 'Your hut is the only roof for a day\'s walk. I saw the green hill from the road, and the pale patch creeping out of it. Whoever tends this camp is the one fighting it. I would like to help.' },
      { who: 'hunter', text: 'A Spotter. Good. We have been shooting at what we can see, and you can see a lot farther than that.' },
      { who: 'brewer', text: 'The patch is slow, but it does not stop. A third pair of eyes, and a steady hand with a sling, is more than we hoped for.' },
      { who: 'spotter', text: 'Then show me the garden, and the hill. I have watched that ground sicken for a season, and I want to see what is under it.' },
    ],
  },
};

/** The lines of a moment that the squad can say: only heroes who are there speak. */
export function linesFor(id: MomentId, squad: KindId[]): Line[] {
  return MOMENTS[id].lines.filter((l) => squad.includes(l.who));
}

/** What the game remembers about the story. Saved with the rest of the game. */
export interface StoryState {
  /** Moments on the overworld that have been shown: 'hook' and 'warm'. Moments inside the Mossback are kept in the corpse. */
  seen: string[];
  /** Creatures seen so far, in the order they were first seen. Each has a journal entry. */
  bestiary: KindId[];
}

export function newStory(): StoryState {
  return { seen: [], bestiary: [] };
}

/** Things the story remembers: every moment, and the end screen having been shown. */
export type StoryMark = MomentId | 'ending';

export function hasSeen(s: StoryState, id: StoryMark): boolean {
  return s.seen.includes(id);
}

export function markSeen(s: StoryState, id: StoryMark): StoryState {
  return hasSeen(s, id) ? s : { ...s, seen: [...s.seen, id] };
}

/**
 * The hook is due until the Brewer has joined: the first walk to the wilting garden plays it (milestone 19, a stand-in
 * until milestone 20 makes clearing the garden the way he joins). A game that already has the Brewer never sees it.
 */
export function hookPending(s: StoryState, roster: KindId[]): boolean {
  return !hasSeen(s, 'hook') && !roster.includes('brewer');
}

/** The Brewer joins at level 1 and goes on the next outing, so camp has the pair ready to equip. */
export function joinBrewer(camp: CampState): CampState {
  const next = recruit(camp, 'brewer');
  if (next.going.includes('brewer')) return next;
  return { ...next, going: next.roster.filter((h) => h === 'brewer' || next.going.includes(h)) };
}

/** Adds creatures to the journal. Returns the same state when nothing is new. */
export function addToBestiary(s: StoryState, kinds: KindId[]): StoryState {
  const fresh = [...new Set(kinds.map(entryKind))].filter((k) => !s.bestiary.includes(k) && ENTRY_KINDS.includes(k));
  return fresh.length ? { ...s, bestiary: [...s.bestiary, ...fresh] } : s;
}

/** The journal entry for a creature: a feeding root is written up with the orchid it grows from. */
export function entryKind(kind: KindId): KindId {
  return kind === 'feedRoot' ? 'orchid' : kind;
}

/** Creatures with a journal entry, in the order the journal lists them: outside, then inside the Mossback. */
export const ENTRY_KINDS: KindId[] = ['boar', 'deer', 'mossBoar', 'vineSnake', 'puffcap', 'glowBeetle', 'mossLynx', 'orchid'];

/** A field note for each creature: where it lives and what the squad noticed. The numbers and the tactic come from UNIT_KINDS. */
export const FIELD_NOTES: Record<string, { where: string; note: string }> = {
  boar: { where: 'The meadows round camp, and the hill\'s foot', note: 'A boar that has let moss grow on its back. It is not afraid of people.' },
  deer: { where: 'The forest edge', note: 'Walks softly. The insects nesting in its antlers do the fighting.' },
  mossBoar: { where: 'The belly of the Mossback', note: 'A boar that has lived inside the body so long its moss has toughened like bark.' },
  vineSnake: { where: 'Hanging vines', note: 'Looks like one more vine until it moves.' },
  puffcap: { where: 'Rotten logs and damp ground', note: 'A mushroom that has learned to walk. Do not stand next to it when it goes.' },
  glowBeetle: { where: 'Rotten logs', note: 'Small, bright, and never alone.' },
  mossLynx: { where: 'The flank of the Mossback', note: 'Lives in the moss and moves with it. It kept pace with us a long while before we saw why.' },
  orchid: { where: 'The heart hollow', note: 'Grips the heart with thick roots and feeds from it. Cut its roots and the fight is fair.' },
};
