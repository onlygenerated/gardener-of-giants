import type { Cost, ResId } from './data';
import type { HeroId } from './gear';

// The sandbox's people: the three who start camp, the guests who move in, the visitors who come to barter, and the
// things a Crafter makes. The stats for camp are the design doc's (docs/mvp-prd.md, "Stats, traits and roles").

/** What someone does: goes out with the squad, has a job at camp, tends a cleared place (its id), or nothing yet. */
export type Job = 'trip' | 'crafter' | 'trader' | 'free' | number;

export interface Person {
  id: string;
  name: string;
  /** One of the campaign's heroes, with weapons of their own. The others carry what the heroes leave. */
  hero?: HeroId;
  color: string;
  /** Each from 1 to 3. Knack: how fast they craft. Wits: how well they size up new places. Charm: how well they barter. */
  knack: number;
  wits: number;
  charm: number;
  job: Job;
}

type Someone = Omit<Person, 'job'>;

export const START_PEOPLE: Person[] = [
  { id: 'hunter', name: 'Hunter', hero: 'hunter', color: '#d9b48a', knack: 1, wits: 1, charm: 2, job: 'trip' },
  { id: 'brewer', name: 'Brewer', hero: 'brewer', color: '#a9bd8c', knack: 2, wits: 3, charm: 1, job: 'trip' },
  { id: 'spotter', name: 'Spotter', hero: 'spotter', color: '#9db7b4', knack: 1, wits: 2, charm: 1, job: 'free' },
];

/** Guests move in from this list, each game in an order of its own. */
export const GUESTS: Someone[] = [
  { id: 'weaver', name: 'Weaver', color: '#c9b3cf', knack: 3, wits: 1, charm: 1 },
  { id: 'mason', name: 'Mason', color: '#c4bcae', knack: 2, wits: 1, charm: 1 },
  { id: 'fisher', name: 'Fisher', color: '#a8c4d4', knack: 1, wits: 2, charm: 1 },
  { id: 'carver', name: 'Carver', color: '#d8a98f', knack: 3, wits: 1, charm: 1 },
  { id: 'forager', name: 'Forager', color: '#bccb95', knack: 1, wits: 2, charm: 2 },
  { id: 'tanner', name: 'Tanner', color: '#cfa77c', knack: 2, wits: 1, charm: 1 },
  { id: 'piper', name: 'Piper', color: '#e2c58c', knack: 1, wits: 1, charm: 3 },
  { id: 'mapmaker', name: 'Mapmaker', color: '#b7c0dd', knack: 1, wits: 3, charm: 1 },
  { id: 'potter', name: 'Potter', color: '#d9b8a6', knack: 2, wits: 1, charm: 2 },
  { id: 'drover', name: 'Drover', color: '#c7b98a', knack: 1, wits: 1, charm: 2 },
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
    id: 'silkPicker', name: 'Silk Picker', title: 'The Silk Picker', color: '#ddd1b6', knack: 1, wits: 3, charm: 2,
    says: 'Loose threads, dear. The giants are full of them. I\'ll take yours if you\'ve any.',
    wants: ['silk', 'fiber'], gives: ['bone', 'resin'],
    odd: 'I have seen one before, in a giant dead a hundred years. Keep it dry, dear, and keep it.',
    stays: 'A bed with a roof? Then I\'ll stop walking for a while.', leaves: 'Trade with me first, dear. Then we\'ll see.',
  },
  {
    id: 'tuskPeddler', name: 'Peddler', title: 'The Tusk Peddler', color: '#d3a08c', knack: 1, wits: 1, charm: 3,
    says: 'Best goods this side of any corpse, friend. Never mind which corpse.',
    wants: ['wood', 'stone', 'silk'], gives: ['resin', 'spores', 'bone'],
    odd: 'That? Worth a fortune. No idea what it is, but worth a fortune.',
    stays: 'A bed, and customers next door? You have a deal.', leaves: 'Buy something, friend, and ask me again.',
  },
  {
    id: 'lostGardener', name: 'Gardener', title: 'The Lost Gardener', color: '#d6d58f', knack: 3, wits: 1, charm: 1,
    says: 'I had a garden once. I still carry what grew in it.',
    wants: ['food', 'fiber'], gives: ['moss', 'spores'],
    odd: 'I don\'t know it. It never grew where I am from.',
    stays: 'You would let me? I would like to grow things again.', leaves: 'You\'re kind. I would rather give something first.',
  },
  {
    id: 'ropeSeller', name: 'Rope Seller', title: 'The Rope Seller', color: '#c2cdb0', knack: 1, wits: 2, charm: 2,
    says: 'Everyone needs wood, stone and rope, and nobody ever has all three.',
    wants: ['wood', 'stone', 'fiber', 'bone', 'moss'], gives: ['wood', 'stone', 'fiber'],
    odd: 'People ask me about those on every road. Nobody has ever told me the answer.',
    leaves: 'The road is my bed. But thank you.',
  },
];

export type GoodId = 'salve' | 'bomb' | 'torch';

/** Things made at camp and packed in the bag. They do nothing yet, since nothing is fought here. */
export const GOODS: { id: GoodId; name: string; does: string; cost: Cost }[] = [
  { id: 'salve', name: 'Moss salve', does: 'Heals', cost: { moss: 2 } },
  { id: 'bomb', name: 'Burr bomb', does: 'Slows', cost: { spores: 2 } },
  { id: 'torch', name: 'Resin torch', does: 'Burns vines', cost: { resin: 1, fiber: 1 } },
];

export const visitorDef = (id: string): VisitorDef => VISITORS.find((v) => v.id === id)!;
