import type { ActionId } from '../fight/rules';
import { createRng } from '../rng';
import type { Cost, ResId } from './data';

// The sandbox's people: the three who start camp, the guests who move in, the visitors who come to barter, and the
// things a Crafter makes. Nobody has a type: what sets people apart is their attributes, the skills they have learned
// and what they are sent to do. The words for all of it are listed in docs/proposals/economy.md.

/** What someone does: goes out with the squad, has a job at camp, is the Keeper of a cleared place (its id), or nothing yet. */
export type Job = 'trip' | CampJob | 'free' | number;
/** Work at camp, for one person each. Each asks for one attribute, and more is open to whoever has more of it. */
export type CampJob = 'crafter' | 'armorer' | 'ranger' | 'trader';

/**
 * The four attributes, each from 1 to 10. Strength: stone, health and harder hits. Agility: fiber and seeing farther.
 * Knack: wood, giant parts, crafting, and salves and bombs. Wits: food, trading and sizing up places.
 */
export type Attribute = 'strength' | 'agility' | 'knack' | 'wits';
export const ATTRIBUTES: Record<Attribute, string> = { strength: 'Strength', agility: 'Agility', knack: 'Knack', wits: 'Wits' };
export const ATTRIBUTE_IDS = Object.keys(ATTRIBUTES) as Attribute[];
export const CAMP_JOB_USES: Record<CampJob, Attribute> = { crafter: 'knack', armorer: 'strength', ranger: 'agility', trader: 'wits' };
/** What work has done for one attribute: points gained since they came, and days toward the next. */
export interface Practice {
  gained: number;
  days: number;
}

export type SkillId = 'fierce' | 'hardy' | 'tunnels' | 'sharpshot' | 'thrifty' | 'healer' | 'haggler' | 'mark';
export interface SkillDef {
  id: SkillId;
  name: string;
  /** Whoever has enough of this can learn it, in place of the other one of the same attribute. */
  attribute: Attribute;
  does: string;
}
/** Two for each attribute. Someone learns one of the two. What they add is SKILL. */
export const SKILLS: SkillDef[] = [
  { id: 'fierce', name: 'Fierce guard', attribute: 'strength', does: 'Drives infestations back twice as fast' },
  { id: 'hardy', name: 'Hardy', attribute: 'strength', does: '3 more health' },
  { id: 'tunnels', name: 'Tunnel nose', attribute: 'agility', does: 'Finds new layers half as fast again' },
  { id: 'sharpshot', name: 'Sharp shot', attribute: 'agility', does: '1 more damage on every shot' },
  { id: 'thrifty', name: 'Thrifty', attribute: 'knack', does: 'Uses one less material for anything they craft' },
  { id: 'healer', name: 'Healer', attribute: 'knack', does: 'Salves they use heal 2 more' },
  { id: 'haggler', name: 'Haggler', attribute: 'wits', does: 'One more trade with each visitor' },
  { id: 'mark', name: 'Mark', attribute: 'wits', does: 'Can mark a creature, so everyone hits it harder' },
];
export const skillDef = (id: SkillId): SkillDef => SKILLS.find((k) => k.id === id)!;
export const SKILL = { fierce: 2, hardy: 3, tunnels: 1.5, sharpshot: 1, thrifty: 1, healer: 2, haggler: 1 };

export type TraitId = 'brave' | 'keenEye' | 'steadyHands' | 'thickHide' | 'lightStep';
/** One for each person. No fight uses them yet, so no screen shows them. */
export const TRAITS: Record<TraitId, { name: string; does: string }> = {
  brave: { name: 'Brave', does: 'holds ground at a wind-up' },
  keenEye: { name: 'Keen Eye', does: 'spots sleeping creatures farther off' },
  steadyHands: { name: 'Steady Hands', does: 'aimed shots cost no extra time' },
  thickHide: { name: 'Thick Hide', does: 'poison does not stick' },
  lightStep: { name: 'Light Step', does: 'does not wake sleepers' },
};

export interface Person {
  /** Also the kind of hero they are inside a place, which only says how they look. */
  id: string;
  name: string;
  /** One of the three who started camp. They never leave, however hungry. */
  first?: boolean;
  color: string;
  attributes: Record<Attribute, number>;
  training?: Partial<Record<Attribute, Practice>>;
  skills: SkillId[];
  trait: TraitId;
  job: Job;
}

/** What is the same about someone in every game. Their name, attributes and skills are dealt anew (castOf). */
type Look = Pick<Person, 'id' | 'color' | 'trait'>;

/** The three who start camp. */
export const FIRST: Look[] = [
  { id: 'first', color: '#d9b48a', trait: 'brave' },
  { id: 'second', color: '#a9bd8c', trait: 'lightStep' },
  { id: 'third', color: '#9db7b4', trait: 'keenEye' },
];

/** Guests move in from this list, each game in an order of its own. */
export const GUESTS: Look[] = [
  { id: 'weaver', color: '#c9b3cf', trait: 'steadyHands' },
  { id: 'mason', color: '#c4bcae', trait: 'thickHide' },
  { id: 'fisher', color: '#a8c4d4', trait: 'lightStep' },
  { id: 'carver', color: '#d8a98f', trait: 'steadyHands' },
  { id: 'forager', color: '#bccb95', trait: 'keenEye' },
  { id: 'tanner', color: '#cfa77c', trait: 'thickHide' },
  { id: 'piper', color: '#e2c58c', trait: 'lightStep' },
  { id: 'mapmaker', color: '#b7c0dd', trait: 'keenEye' },
  { id: 'potter', color: '#d9b8a6', trait: 'steadyHands' },
  { id: 'drover', color: '#c7b98a', trait: 'brave' },
];

export interface VisitorDef extends Look {
  /** How they are announced. */
  title: string;
  says: string;
  /** What they take and what they carry. They ask for what camp has most of and offer what it has least of. */
  wants: ResId[];
  gives: ResId[];
  /** What they say of a thing nobody knows the use of. */
  odd: string;
  /** What they say when offered a bed after a trade, if they are the staying kind. */
  stays?: string;
  /** What they say otherwise. */
  leaves: string;
}

export const VISITORS: VisitorDef[] = [
  {
    id: 'silkPicker', title: 'The Silk Picker', color: '#ddd1b6', trait: 'steadyHands',
    says: 'Loose threads, dear. The giants are full of them. I\'ll take yours if you\'ve any.',
    wants: ['silk', 'fiber'], gives: ['bone', 'resin'],
    odd: 'I have seen one before, in a giant dead a hundred years. Keep it dry, dear, and keep it.',
    stays: 'A bed with a roof? Then I\'ll stop walking for a while.', leaves: 'Trade with me first, dear. Then we\'ll see.',
  },
  {
    id: 'tuskPeddler', title: 'The Tusk Peddler', color: '#d3a08c', trait: 'brave',
    says: 'Best goods this side of any corpse, friend. Never mind which corpse.',
    wants: ['wood', 'stone', 'silk'], gives: ['resin', 'spores', 'bone'],
    odd: 'That? Worth a fortune. No idea what it is, but worth a fortune.',
    stays: 'A bed, and customers next door? You have a deal.', leaves: 'Buy something, friend, and ask me again.',
  },
  {
    id: 'lostGardener', title: 'The Lost Gardener', color: '#d6d58f', trait: 'thickHide',
    says: 'I had a garden once. I still carry what grew in it.',
    wants: ['food', 'fiber'], gives: ['moss', 'spores'],
    odd: 'I don\'t know it. It never grew where I am from.',
    stays: 'You would let me? I would like to grow things again.', leaves: 'You\'re kind. I would rather give something first.',
  },
  {
    id: 'ropeSeller', title: 'The Rope Seller', color: '#c2cdb0', trait: 'lightStep',
    says: 'Everyone needs wood, stone and rope, and nobody ever has all three.',
    wants: ['wood', 'stone', 'fiber', 'bone', 'moss'], gives: ['wood', 'stone', 'fiber'],
    odd: 'People ask me about those on every road. Nobody has ever told me the answer.',
    leaves: 'The road is my bed. But thank you.',
  },
];

/** Names from nature, dealt out anew each game. None of them is something camp stores or a place on the map. */
export const NAMES = [
  'Alder', 'Ash', 'Aspen', 'Birch', 'Bracken', 'Bramble', 'Briar', 'Brook', 'Burdock', 'Clover', 'Cricket', 'Dove', 'Fern', 'Finch', 'Flint', 'Hazel', 'Heather', 'Heron',
  'Ivy', 'Juniper', 'Lark', 'Larch', 'Linden', 'Maple', 'Marten', 'Mallow', 'Myrtle', 'Newt', 'Nettle', 'Otter', 'Poppy', 'Robin', 'Rowan', 'Sage', 'Sedge', 'Sorrel',
  'Swift', 'Tansy', 'Teasel', 'Thistle', 'Willow', 'Wren', 'Yarrow',
];

/** What everyone starts with: this many points, and so many at least and at most in each attribute. From `skillAt` they know a skill. */
export const START = { points: 18, least: 2, most: 7, skillAt: 6 };
/** Every way to deal the points out. Each is as likely as any other. */
const SPREADS: Record<Attribute, number>[] = [];
for (let strength = START.least; strength <= START.most; strength++)
  for (let agility = START.least; agility <= START.most; agility++)
    for (let knack = START.least; knack <= START.most; knack++) {
      const wits = START.points - strength - agility - knack;
      if (wits >= START.least && wits <= START.most) SPREADS.push({ strength, agility, knack, wits });
    }

/** What someone is best at, or null when it is a tie. */
export function bestOf(a: Record<Attribute, number>): Attribute | null {
  const [one, two] = [...ATTRIBUTE_IDS].sort((x, y) => a[y] - a[x]);
  return a[one] > a[two] ? one : null;
}

type Someone = Omit<Person, 'job'>;
const casts = new Map<number, Map<string, Someone>>();
/** Everyone who could turn up in a game: who they are called, what they are good at and what they know when they come. */
function castOf(seed: number): Map<string, Someone> {
  const had = casts.get(seed);
  if (had) return had;
  const rng = createRng(seed * 101 + 43);
  const pick = <T>(from: T[]): T => from[Math.floor(rng() * from.length)];
  const names = [...NAMES];
  const best = new Set<Attribute>();
  const cast = new Map<string, Someone>();
  for (const { id, color, trait } of [...FIRST, ...GUESTS, ...VISITORS]) {
    const first = FIRST.some((x) => x.id === id);
    let attributes = pick(SPREADS);
    // The first three are each best at something else.
    for (let top = bestOf(attributes); first && (!top || best.has(top)); top = bestOf(attributes)) attributes = pick(SPREADS);
    if (first) best.add(bestOf(attributes)!);
    const skills = ATTRIBUTE_IDS.filter((a) => attributes[a] >= START.skillAt).map((a) => pick(SKILLS.filter((k) => k.attribute === a)).id);
    cast.set(id, { id, name: names.splice(Math.floor(rng() * names.length), 1)[0], ...(first && { first }), color, attributes, skills, trait });
  }
  casts.set(seed, cast);
  return cast;
}

/** Someone as they are when they come to camp. */
export const comer = (seed: number, id: string, job: Job = 'free'): Person => ({ ...castOf(seed).get(id)!, job });
/** The three who start camp. Two of them go out, and one is free. */
export const starters = (seed: number): Person[] => FIRST.map((x, i) => comer(seed, x.id, i < 2 ? 'trip' : 'free'));

export type GoodId = 'salve' | 'bomb' | 'torch' | 'strongSalve' | 'bigBomb' | 'whetstone';

export interface GoodDef {
  id: GoodId;
  name: string;
  does: string;
  /** The action it is in a fight (src/fight/rules.ts). The whetstone is none: it is used on the weapons, inside a place. */
  use?: ActionId;
  cost: Cost;
  /** Only a Crafter with this much Knack makes it. Without it anyone can make it by hand. */
  knack?: number;
  /** How much work it is for a Crafter, against a basic thing. */
  work: number;
}

/** Things made at camp and packed in the bag. Anyone in the squad can use one. */
export const GOODS: GoodDef[] = [
  { id: 'salve', name: 'Moss salve', does: 'Heals 4', use: 'salve', cost: { moss: 2 }, work: 1 },
  { id: 'bomb', name: 'Burr bomb', does: 'Slows foes', use: 'burrBomb', cost: { spores: 2 }, work: 1 },
  { id: 'torch', name: 'Resin torch', does: 'Burns vines', use: 'torch', cost: { resin: 1, fiber: 1 }, work: 1 },
  { id: 'strongSalve', name: 'Strong salve', does: 'Heals 8', use: 'strongSalve', cost: { moss: 3, silk: 1 }, knack: 4, work: 2 },
  { id: 'bigBomb', name: 'Big burr bomb', does: 'Hits harder, over a wider ground, and slows foes', use: 'bigBurr', cost: { spores: 3, bone: 1 }, knack: 6, work: 2 },
  { id: 'whetstone', name: 'Whetstone', does: 'Everyone hits for 1 more in one place', cost: { stone: 2, resin: 1 }, knack: 8, work: 2 },
];

export const goodDef = (id: GoodId): GoodDef => GOODS.find((g) => g.id === id)!;
/** What anyone can make by hand. */
export const BASICS = GOODS.filter((g) => !g.knack);
/** A count for each thing: none of anything but these. */
export const goodsOf = (some: Partial<Record<GoodId, number>> = {}): Record<GoodId, number> => ({ ...(Object.fromEntries(GOODS.map((g) => [g.id, 0])) as Record<GoodId, number>), ...some });

export const visitorDef = (id: string): VisitorDef => VISITORS.find((v) => v.id === id)!;
