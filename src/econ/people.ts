import type { ActionId } from '../fight/rules';
import type { Cost, ResId } from './data';
import type { HeroId } from './gear';

// The sandbox's people: the three who start camp, the guests who move in, the visitors who come to barter, and the
// things a Crafter makes. The stats for camp are the design doc's (docs/mvp-prd.md, "Stats, traits and roles").

/** What someone does: goes out with the squad, has a job at camp, is the Keeper of a cleared place (its id), or nothing yet. */
export type Job = 'trip' | 'crafter' | 'trader' | 'free' | number;

/**
 * The four skills, each from 1 to 5. Strength: stone, health and harder hits. Agility: fiber and seeing farther. Knack:
 * wood, giant parts, crafting, and salves and bombs. Wits: food, trading and sizing up places.
 */
export type Skill = 'strength' | 'agility' | 'knack' | 'wits';
export const SKILLS: Record<Skill, string> = { strength: 'Strength', agility: 'Agility', knack: 'Knack', wits: 'Wits' };
/** What work has done for one skill: points gained since they came, and days toward the next. */
export interface Practice {
  gained: number;
  days: number;
}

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
  id: string;
  name: string;
  /** One of the campaign's heroes, with weapons of their own. The others carry what the heroes leave. */
  hero?: HeroId;
  color: string;
  skills: Record<Skill, number>;
  training?: Partial<Record<Skill, Practice>>;
  trait: TraitId;
  job: Job;
}

type Someone = Omit<Person, 'job'>;

export const START_PEOPLE: Person[] = [
  { id: 'hunter', name: 'Hunter', hero: 'hunter', color: '#d9b48a', skills: { strength: 3, agility: 2, knack: 1, wits: 2 }, trait: 'brave', job: 'trip' },
  { id: 'brewer', name: 'Brewer', hero: 'brewer', color: '#a9bd8c', skills: { strength: 2, agility: 2, knack: 2, wits: 4 }, trait: 'lightStep', job: 'trip' },
  { id: 'spotter', name: 'Spotter', hero: 'spotter', color: '#9db7b4', skills: { strength: 2, agility: 4, knack: 1, wits: 2 }, trait: 'keenEye', job: 'free' },
];

/** Guests move in from this list, each game in an order of its own. */
export const GUESTS: Someone[] = [
  { id: 'weaver', name: 'Weaver', color: '#c9b3cf', skills: { strength: 2, agility: 3, knack: 4, wits: 1 }, trait: 'steadyHands' },
  { id: 'mason', name: 'Mason', color: '#c4bcae', skills: { strength: 4, agility: 1, knack: 2, wits: 1 }, trait: 'thickHide' },
  { id: 'fisher', name: 'Fisher', color: '#a8c4d4', skills: { strength: 2, agility: 3, knack: 1, wits: 2 }, trait: 'lightStep' },
  { id: 'carver', name: 'Carver', color: '#d8a98f', skills: { strength: 2, agility: 3, knack: 4, wits: 1 }, trait: 'steadyHands' },
  { id: 'forager', name: 'Forager', color: '#bccb95', skills: { strength: 2, agility: 4, knack: 1, wits: 2 }, trait: 'keenEye' },
  { id: 'tanner', name: 'Tanner', color: '#cfa77c', skills: { strength: 3, agility: 2, knack: 2, wits: 1 }, trait: 'thickHide' },
  { id: 'piper', name: 'Piper', color: '#e2c58c', skills: { strength: 2, agility: 3, knack: 1, wits: 4 }, trait: 'lightStep' },
  { id: 'mapmaker', name: 'Mapmaker', color: '#b7c0dd', skills: { strength: 2, agility: 2, knack: 1, wits: 4 }, trait: 'keenEye' },
  { id: 'potter', name: 'Potter', color: '#d9b8a6', skills: { strength: 3, agility: 2, knack: 2, wits: 2 }, trait: 'steadyHands' },
  { id: 'drover', name: 'Drover', color: '#c7b98a', skills: { strength: 4, agility: 2, knack: 1, wits: 2 }, trait: 'brave' },
];

export interface VisitorDef extends Someone {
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
    id: 'silkPicker', name: 'Silk Picker', title: 'The Silk Picker', color: '#ddd1b6', skills: { strength: 1, agility: 2, knack: 1, wits: 4 }, trait: 'steadyHands',
    says: 'Loose threads, dear. The giants are full of them. I\'ll take yours if you\'ve any.',
    wants: ['silk', 'fiber'], gives: ['bone', 'resin'],
    odd: 'I have seen one before, in a giant dead a hundred years. Keep it dry, dear, and keep it.',
    stays: 'A bed with a roof? Then I\'ll stop walking for a while.', leaves: 'Trade with me first, dear. Then we\'ll see.',
  },
  {
    id: 'tuskPeddler', name: 'Peddler', title: 'The Tusk Peddler', color: '#d3a08c', skills: { strength: 3, agility: 2, knack: 1, wits: 4 }, trait: 'brave',
    says: 'Best goods this side of any corpse, friend. Never mind which corpse.',
    wants: ['wood', 'stone', 'silk'], gives: ['resin', 'spores', 'bone'],
    odd: 'That? Worth a fortune. No idea what it is, but worth a fortune.',
    stays: 'A bed, and customers next door? You have a deal.', leaves: 'Buy something, friend, and ask me again.',
  },
  {
    id: 'lostGardener', name: 'Gardener', title: 'The Lost Gardener', color: '#d6d58f', skills: { strength: 3, agility: 2, knack: 4, wits: 1 }, trait: 'thickHide',
    says: 'I had a garden once. I still carry what grew in it.',
    wants: ['food', 'fiber'], gives: ['moss', 'spores'],
    odd: 'I don\'t know it. It never grew where I am from.',
    stays: 'You would let me? I would like to grow things again.', leaves: 'You\'re kind. I would rather give something first.',
  },
  {
    id: 'ropeSeller', name: 'Rope Seller', title: 'The Rope Seller', color: '#c2cdb0', skills: { strength: 2, agility: 3, knack: 1, wits: 2 }, trait: 'lightStep',
    says: 'Everyone needs wood, stone and rope, and nobody ever has all three.',
    wants: ['wood', 'stone', 'fiber', 'bone', 'moss'], gives: ['wood', 'stone', 'fiber'],
    odd: 'People ask me about those on every road. Nobody has ever told me the answer.',
    leaves: 'The road is my bed. But thank you.',
  },
];

export type GoodId = 'salve' | 'bomb' | 'torch';

/** Things made at camp and packed in the bag, and the action each is in a fight (src/fight/rules.ts). Anyone in the squad can use one. */
export const GOODS: { id: GoodId; name: string; does: string; use: ActionId; cost: Cost }[] = [
  { id: 'salve', name: 'Moss salve', does: 'Heals 4', use: 'salve', cost: { moss: 2 } },
  { id: 'bomb', name: 'Burr bomb', does: 'Slows foes', use: 'burrBomb', cost: { spores: 2 } },
  { id: 'torch', name: 'Resin torch', does: 'Burns vines', use: 'torch', cost: { resin: 1, fiber: 1 } },
];

export const visitorDef = (id: string): VisitorDef => VISITORS.find((v) => v.id === id)!;
