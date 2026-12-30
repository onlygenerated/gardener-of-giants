import type { SpriteId } from '../art/sprites';
import type { KindId } from '../fight/rules';
import type { Attribute } from './people';

// The game's numbers. Everything the economy uses is in this file, so
// balance is an edit and not a search. The plan behind them is the draft in docs/proposals/economy.md.

/**
 * Everyday stuff comes from ordinary places, iron from the mines under some quarries, heartwood from the great trees in some thickets, and giant parts only from giants. Two are still unknown: camp keeps
 * them, and nobody can say yet what they are for.
 */
export type ResId = 'food' | 'wood' | 'stone' | 'fiber' | 'resin' | 'moss' | 'spores' | 'bone' | 'silk' | 'quill' | 'pearl' | 'iron' | 'heartwood';
export type Cost = Partial<Record<ResId, number>>;
export type Amounts = Partial<Record<ResId, number>>;

export const RES: { id: ResId; name: string; /** For a narrow row. */ short?: string; kind: 'everyday' | 'deep' | 'part' | 'unknown'; /** What makes someone a good Keeper of it. */ attribute: Attribute }[] = [
  { id: 'food', name: 'Food', kind: 'everyday', attribute: 'wits' },
  { id: 'wood', name: 'Wood', kind: 'everyday', attribute: 'knack' },
  { id: 'stone', name: 'Stone', kind: 'everyday', attribute: 'strength' },
  { id: 'fiber', name: 'Fiber', kind: 'everyday', attribute: 'agility' },
  { id: 'iron', name: 'Iron', kind: 'deep', attribute: 'strength' },
  { id: 'heartwood', name: 'Heartwood', kind: 'deep', attribute: 'knack' },
  { id: 'resin', name: 'Amber resin', short: 'Resin', kind: 'part', attribute: 'knack' },
  { id: 'moss', name: 'Moss', kind: 'part', attribute: 'knack' },
  { id: 'spores', name: 'Spore sacs', kind: 'part', attribute: 'knack' },
  { id: 'bone', name: 'Bone', kind: 'part', attribute: 'knack' },
  { id: 'silk', name: 'Silk', kind: 'part', attribute: 'knack' },
  { id: 'quill', name: 'Curled quill', kind: 'unknown', attribute: 'knack' },
  { id: 'pearl', name: 'Bog pearl', kind: 'unknown', attribute: 'knack' },
];

export type GiantId = 'mossback' | 'rootstag' | 'mireback' | 'burrowback' | 'puffwarden' | 'skywhale';
export type ItemId = 'lamp' | 'charm' | 'claw' | 'bladder' | 'oilskin' | ArtifactId;
export type ArtifactId = 'lantern' | 'bell';

export interface GiantDef {
  id: GiantId;
  name: string;
  sprite: SpriteId;
  /** The giant part it gives, next to the silk that all of them give. */
  gives: ResId;
  /** Something nobody knows the use of, one in each of this kind. */
  oddity?: ResId;
  /** Found in the first of its kind to be cleared: a thing that helps from then on, or a weapon. */
  item: { id: ItemId; name: string; does: string } | { weapon: string };
  /** Lives near the way in, where the other giants have a moss boar. */
  resident?: { foes: KindId[]; intro: string };
}

export const GIANTS: GiantDef[] = [
  { id: 'mossback', name: 'Mossback', sprite: 'hill', gives: 'resin', oddity: 'quill', item: { id: 'lamp', name: 'Resin lamp', does: 'The squad sees 1 hex farther.' } },
  { id: 'rootstag', name: 'Rootstag', sprite: 'deer', gives: 'bone', item: { weapon: 'antlerStaff' } },
  { id: 'mireback', name: 'Mireback', sprite: 'rib', gives: 'moss', oddity: 'pearl', resident: { foes: ['vineSnake'], intro: 'One of the vines lets go of its branch, and it has eyes.' }, item: { id: 'charm', name: 'Pearl charm', does: 'Everyone in the squad has 2 more health.' } },
  { id: 'burrowback', name: 'Burrowback', sprite: 'glowBeetle', gives: 'bone', item: { id: 'claw', name: 'Digging claw', does: 'Each turn the squad spends inside a place counts as 0.75x of a turn on the day clock. It does nothing in a fight.' } },
  { id: 'puffwarden', name: 'Puffwarden', sprite: 'puffcap', gives: 'spores', item: { id: 'bladder', name: 'Drift bladder', does: 'Food places give 1.25x.' } },
  { id: 'skywhale', name: 'Skywhale', sprite: 'lookout', gives: 'silk', item: { id: 'oilskin', name: 'Oilskin boots', does: 'Walking takes 0.8x the time.' } },
];

/** Found on the boss of a mine or a great tree, each once in a game. */
export const ARTIFACTS: { id: ArtifactId; name: string; does: string }[] = [
  { id: 'lantern', name: 'Deep lantern', does: 'Keepers find new levels 1.5x as fast.' },
  { id: 'bell', name: 'Warning bell', does: 'Infestations grow 0.5x as fast.' },
];

export type SpotId = 'garden' | 'orchard' | 'stream' | 'thicket' | 'reeds' | 'quarry' | 'ruins';

/** An ordinary place: quick to clear, steady, and it never thins. `holds` is what lies in a fair-sized one, next to `siteExtra`. */
export interface SpotDef {
  id: SpotId;
  name: string;
  sprite: SpriteId;
  note: string;
  /** Turns inside with what lies in sight picked up, as the camp advisor guesses for a fair-sized one near camp. What counts is every turn. */
  clearTurns: number;
  holds: Amounts;
  /** What it gives a day with nobody there. The best Keeper there could be makes that `ECON.keeperMost` times as much, or `most`. */
  daily: Amounts;
  most?: Amounts;
  /** Gives as much with worn tools. */
  noTools?: boolean;
}

export const SPOTS: SpotDef[] = [
  { id: 'garden', name: 'Your garden', sprite: 'garden', note: 'Old beds, gone to seed.', clearTurns: 33, holds: { food: 6, fiber: 2 }, daily: { food: 7, fiber: 1 }, most: { food: 10, fiber: 2 }, noTools: true },
  { id: 'orchard', name: 'Orchard', sprite: 'bloom', note: 'Old fruit trees, still bearing.', clearTurns: 33, holds: { food: 8 }, daily: { food: 2.5 } },
  { id: 'stream', name: 'Stream', sprite: 'vein', note: 'Fish, and grass for rope along the banks.', clearTurns: 33, holds: { food: 4, fiber: 2 }, daily: { food: 1.5, fiber: 0.75 } },
  { id: 'thicket', name: 'Thicket', sprite: 'thicket', note: 'Straight young trunks.', clearTurns: 33, holds: { wood: 6 }, daily: { wood: 2.5 } },
  { id: 'reeds', name: 'Reed bed', sprite: 'vines', note: 'Tall reeds, good for rope and packs.', clearTurns: 33, holds: { fiber: 6 }, daily: { fiber: 2 } },
  { id: 'quarry', name: 'Quarry', sprite: 'stone', note: 'Clean stone close to the surface.', clearTurns: 33, holds: { stone: 5 }, daily: { stone: 1.75 } },
  { id: 'ruins', name: 'Ruins', sprite: 'mouth', note: 'Someone lived here once. Most of it is there to take.', clearTurns: 33, holds: { wood: 8, stone: 8, silk: 1 }, daily: { wood: 0.5, stone: 0.5 } },
];

/**
 * What the food and fiber lying in a place are called. Each place has three of its foods and one of the odd one. They all
 * feed the same.
 */
export const FOODS: Partial<Record<SpotId, { common: string[]; odd: string }>> = {
  garden: { common: ['Snap peas', 'Squash', 'Runner beans', 'Beets', 'Sweet corn', 'Tomatoes'], odd: 'Moonbeans' },
  orchard: { common: ['Plums', 'Pears', 'Figs', 'Crabapples', 'Walnuts', 'Quince'], odd: 'Drumfruit' },
  stream: { common: ['Trout', 'Crayfish', 'Watercress', 'Cattail roots', 'Duck eggs'], odd: 'Glass eels' },
};
export const FIBERS = ['Flax', 'Inner bark', 'Rushes'];

/** How big an ordinary place is. Its clear time, what lies in it and its daily pay are all multiplied. */
export const SIZES = [
  { name: 'Small', time: 0.6, pays: 0.6 },
  { name: 'Fair-sized', time: 1, pays: 1 },
  { name: 'Large', time: 1.4, pays: 1.5 },
];

/**
 * A kind of place that may hide more layers (depths.ts). To give another kind of place depth: an entry here, and what its
 * layers look like and who lives there in LAYERS (sites.ts).
 */
export interface DepthDef {
  /** What the place is called once its second layer is found. */
  name: string;
  /** What each layer gives a day once it is cleared, in place of the one before, for a fair-sized one with nobody there. The first is the place's own. */
  daily: Amounts[];
  /** What lies in the layers after the first. */
  holds: Amounts[];
  /** What the boss drops if it leaves no artifact, and how much more for each giant camp has cleared. */
  haul: Amounts;
  haulPerGiant: Amounts;
  /** The way to the second layer and to the third, for a heading or a card. */
  ways: [string, string];
  /** The same two on the map's label, in one word. */
  way: string;
  /** What the log says when each is found. The place's name follows. */
  found: [string, string];
  /** The work that goes on, and what a place overrun does not do. */
  work: string;
  idle: string;
  /** Which way the next layer lies and its creatures come from, and what going there and coming back is. */
  from: string;
  go: string;
  back: string;
  /** Where the boss is, after "The boss". */
  boss: string;
}

export const DEPTHS: Partial<Record<SpotId, DepthDef>> = {
  quarry: {
    name: 'Mine',
    daily: [{}, { stone: 2.25, iron: 0.75 }, { stone: 2.75, iron: 1.5 }],
    holds: [{}, { stone: 5, iron: 4 }, { stone: 4, iron: 6 }],
    haul: { iron: 8, silk: 2, bone: 3 },
    haulPerGiant: { iron: 1, silk: 0.5, bone: 0.5 },
    ways: ['Tunnel', 'Deeper tunnel'],
    way: 'tunnel',
    found: ['A tunnel was found under', 'A way further down was found in'],
    work: 'Mining',
    idle: 'Nothing is mined',
    from: 'below',
    go: 'Go down',
    back: 'Go up',
    boss: 'at the bottom of this mine',
  },
  thicket: {
    name: 'Great tree',
    daily: [{}, { wood: 3.25, heartwood: 0.75 }, { wood: 4, heartwood: 1.5 }],
    holds: [{}, { wood: 6, heartwood: 4 }, { wood: 5, heartwood: 6 }],
    haul: { heartwood: 8, silk: 2, bone: 3 },
    haulPerGiant: { heartwood: 1, silk: 0.5, bone: 0.5 },
    ways: ['Way up', 'Higher way up'],
    way: 'way up',
    found: ['A great tree was found in', 'A way further up was found in'],
    work: 'Cutting',
    idle: 'No wood is cut',
    from: 'above',
    go: 'Climb up',
    back: 'Climb down',
    boss: 'at the top of this tree',
  },
};

export type BuildingId = 'workshop' | 'forge' | 'rack' | 'hut';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  /** What each level costs, and what camp has once it stands. */
  levels: { cost: Cost; gives: string }[];
}

export const BUILDINGS: BuildingDef[] = [
  {
    id: 'workshop',
    name: 'Workshop',
    levels: [
      { cost: { wood: 10, stone: 6 }, gives: 'Room for 30 of each material.' },
      { cost: { wood: 18, stone: 14, bone: 2 }, gives: 'Room for 45 of each material.' },
      { cost: { wood: 30, stone: 24, silk: 4, bone: 6 }, gives: 'Room for 60 of each material.' },
    ],
  },
  {
    id: 'forge',
    name: 'Forge',
    levels: [
      { cost: { wood: 6, stone: 8 }, gives: 'Makes a stone spear and a long bow.' },
      { cost: { wood: 14, stone: 20, silk: 4 }, gives: 'Makes an ember spear and a silk-bound staff.' },
      { cost: { wood: 20, stone: 32, silk: 8, bone: 4 }, gives: 'Makes a spore flail.' },
      { cost: { wood: 30, stone: 45, silk: 14, bone: 6 }, gives: 'Makes a rib lance.' },
    ],
  },
  {
    id: 'rack',
    name: 'Drying rack',
    levels: [
      { cost: { wood: 10, fiber: 6 }, gives: 'Camp stores 50 food.' },
      { cost: { wood: 16, fiber: 16, moss: 4 }, gives: 'Camp stores 75 food.' },
      { cost: { wood: 24, fiber: 28, silk: 4, moss: 8 }, gives: 'Camp stores 100 food.' },
    ],
  },
  {
    id: 'hut',
    name: 'Guest hut',
    levels: [
      { cost: { wood: 12, fiber: 8, stone: 6 }, gives: 'Beds for 5.' },
      { cost: { wood: 20, fiber: 16, stone: 12, silk: 2 }, gives: 'Beds for 7.' },
      { cost: { wood: 32, fiber: 28, stone: 20, silk: 8 }, gives: 'Beds for 10.' },
    ],
  },
];

export const ECON = {
  /**
   * One turn is a move inside any place. A day is about `dayPerCorpse` times what a giant takes, to the heart and out
   * again: 134 turns on average over 174 random ones (tests/econDay.test.ts), so 200.
   */
  turnsPerDay: 200,
  dayPerCorpse: 1.5,
  startPeople: 3,
  /** The most who go out together. One always goes. */
  squadMost: 3,
  startStores: { food: 20, wood: 8, stone: 4, fiber: 4 } as Amounts,
  /** Food one person eats in a day. */
  eats: 2,
  /** Turns to walk one hex. */
  hexTurns: 10,
  oilskinHexTurns: 8,
  /** Hexes the squad sees on the overland. */
  sight: 3,
  /** By the drying rack's level. */
  foodCap: [30, 50, 75, 100],
  /** By the workshop's level. */
  materialCap: [20, 30, 45, 60],
  /** Danger of a corpse: this much near the first camp, and one more for every so many steps from it, up to a most. */
  corpseDangerNear: 4,
  corpseDangerSteps: 9,
  corpseDangerMost: 11,
  /** Danger of an ordinary place: none near camp, then this much, and about one more for every so many steps. */
  placeDangerFirst: 3,
  placeDangerSteps: 30,
  /** Days there and back from camp or a new outpost that its scouts cover. */
  scoutDays: 1,
  /** What the digging claw makes of each turn inside a place, on the day clock. */
  clawShare: 0.75,
  /** Health the pearl charm gives everyone, what everyone has before Strength, what each point of Strength adds, and the Strength and Agility that make one hit harder and see farther. */
  charmHealth: 2,
  baseHealth: 5,
  strengthHealth: 1,
  strongAt: 8,
  keenAt: 8,
  /** From this Knack, a salve someone uses heals this much more, and their bomb slows this many rounds longer. */
  deftAt: 8,
  deftHeal: 1,
  deftSlow: 1,
  /** The Wits it takes to size up a place roughly, and clearly. */
  eyeAt: [4, 8],
  /** Health of the weak creatures in ordinary places near camp, against the campaign's. */
  weakHealth: 0.5,
  /**
   * Harder places near camp. Their danger, which no other ordinary place has. Their creatures' health against the
   * campaign's (between the weak ones and those far out), what each blow does on top, and the chance that a clearing
   * holds a second kind. And how much of the easy places near camp are made harder.
   */
  hardDanger: 2,
  hardHealth: 0.7,
  hardBlows: 1,
  hardSecond: 0.45,
  hardShare: 0.5,
  /** The advisor's guess of the time in a dangerous place, against one of the same size near camp: it has more clearings. */
  wildTime: 1.7,
  /** Lies in every ordinary place on top of what it holds, for every two clearings, and about how much lies in one spot. */
  siteExtra: 2,
  findSize: 3,
  /** Health of the other creatures against the campaign's: at danger 0, and more for each point. */
  foeHealth: 0.4,
  foeHealthPerDanger: 0.2,
  /** Damage added to each of their blows: this much for each point of danger above the first number. */
  foeHarderFrom: 1.6,
  foeHarderPerDanger: 0.42,
  /** One orchard in this many has fiber lying in it, on top of its food. */
  fiberOrchards: 3,
  orchardFiber: 2,
  /** What the drift bladder makes of the food that places give a day. */
  bladderFood: 1.25,
  /** Taken off each blow and shot of a hungry squad, never below 1. It costs no health. */
  hungryWeak: 1,
  /**
   * What a giant holds, all of it to be carried out: its own part and silk, how much of that the creature at its heart
   * leaves behind, and what else lies in every giant or drops from its other creatures (LOOT and USEFUL in inside.ts).
   * The rest of its own part and silk lies in the side rooms. `corpseLying` is what its map already has of its own part.
   */
  corpseHolds: { own: 6, silk: 3 },
  heartHolds: { own: 4, silk: 2 },
  /** One more creature lives in a side room of every giant, this many hexes or more off the way to its heart, and leaves this much of the giant's own part on top. */
  extraOff: 8,
  extraDrop: 2,
  corpseAlways: { resin: 1, bone: 2, spores: 3 } as Amounts,
  corpseLying: { resin: 7, moss: 2, bone: 1, spores: 1 } as Amounts,
  /** With nobody there. */
  corpseDaily: { own: 1.5, silk: 0.5 },
  /** Days at the most a giant can give after which it gives half as much, and the least it ever gives, as a share. Giving less thins it slower. */
  halfLife: 4,
  floor: 0.1,
  /** An outpost, bought where the squad stands. Each one after the first costs `outpostMore` on top. */
  outpostCost: { wood: 10, stone: 8 } as Amounts,
  outpostMore: { wood: 2, stone: 2 } as Amounts,
  outpostDays: 0.25,
  /** Least hexes between two bases. */
  outpostGap: 6,
  /** Nearest cleared places without a Keeper that an outpost's crew keeps. */
  outpostCrew: 2,
  /** By the guest hut's level. */
  beds: [3, 5, 7, 10],
  guestEvery: 2,
  /** Days in a row without enough food before a guest leaves. The first three never do. */
  guestLeavesAfter: 2,
  /** What the best Keeper there could be makes of a place's daily yield. Others add a share of that bonus, by their attributes. */
  keeperMost: 2,
  /** Where every attribute ends. A Keeper at the end of it brings the whole bonus. */
  attributeTop: 10,
  /**
   * Days of work for the first point someone gains in an attribute, and how many more each one after it takes. A day out
   * counts as a day of work. Whoever uses two attributes in a day trains both, each at half the pace.
   */
  trainDays: 5,
  trainMore: 2,
  /** The share of the bonus an outpost's crew brings, as an average Keeper. */
  crewShare: 0.5,
  /** Tools start at 100 and lose this a day. Under `wornAt` places give `wornPay` of their yield. */
  wearPerDay: 5,
  /** Under this the camp screen asks for them to be fixed. */
  toolsLow: 75,
  wornAt: 50,
  wornPay: 0.5,
  repairCost: { wood: 3, stone: 2 } as Cost,
  /** Iron tools: what they cost, the forge they need, and how much of the usual wear they take. */
  ironTools: { cost: { wood: 4, iron: 6 } as Cost, forge: 1, wear: 0.5 },
  /** Mines under quarries, great trees in thickets, and whatever else has layers (depths.ts). What differs between them is in DEPTHS. Lists by layer start with the place itself. */
  depth: {
    /** The share of quarries and thickets that hide more, and of the large ones far from camp that do, the share with the second layer open from the start: 1 in 4 of all of those. */
    share: 0.5,
    openShare: 0.5,
    /** Danger: this much more than the place's own, and at least so much. */
    dangerMore: [0, 1, 2],
    dangerLeast: [0, 3, 4],
    /** Clearings by the place's size. The last layer has one more, for the boss. */
    rooms: [2, 3, 3],
    /** Time in each layer against the usual for a dangerous place of its size. */
    time: [1, 1.1, 1.5],
    /** Turns to walk through a clear layer to the next one and back again. */
    passTurns: 40,
    /** The boss's health against the other creatures of its layer. */
    bossHealth: 1.5,
    /** Days the best explorer there could be takes to find the second layer, and the third. */
    exploreDays: [3, 5],
    /** Days until one nobody guards is overrun, and days the best guard takes to drive all of an infestation back. */
    overrunDays: 18,
    driveBackDays: 5,
    /** The early warning: how far along an infestation is by then. */
    warnAt: 0.5,
    /** What a Keeper does of what is not their focus: of their yield bonus, of the search, and how much of the creatures the strongest there could be holds off. */
    offYield: 0.5,
    offExplore: 0.35,
    offGuard: 0.8,
    /** What the two artifacts do to the search and to infestations. */
    lantern: 1.5,
    bell: 0.5,
    /** The boss leaves an artifact this often, more for each giant camp has cleared, up to a most. */
    artifactFirst: 0.3,
    artifactPerGiant: 0.08,
    artifactMost: 0.8,
    /** Or else a haul (DEPTHS), with more for each giant, up to so many. */
    haulGiants: 8,
  },
  /** An Armorer finishes a piece in this many days, divided by their Strength: 4 days with 6. */
  armorWork: 24,
  /** For each point of the Ranger's Agility: how much slower infestations grow (at 8 an unguarded mine or great tree lasts 33 days in place of 18), and the food or fiber they bring a day. */
  rangerSlow: 1 / 18,
  rangerBrings: 0.125,
  /** The Wits a Trader needs to order something, for visitors to sell iron and silk, and for one to sell an artifact now and then. */
  trader: { orderAt: 4, metalAt: 8, artifactAt: 10 },
  /** How often a visitor has an artifact for such a Trader, while there is one nobody has found, and what it costs. */
  artifactChance: 0.35,
  artifactPrice: { silk: 10, bone: 10 } as Amounts,
  /** Days between visitors, without and with a Trader, how long one stays, and how often one will trade. */
  visitEvery: 5,
  visitEveryTrader: 3,
  visitDays: 2,
  visitTrades: 3,
  /**
   * What a visitor takes and gives in one trade, by half the Trader's Wits, rounded down (first with no Trader): giant parts for giant
   * parts, everyday stuff for a giant part, a giant part for everyday stuff, everyday stuff for everyday stuff.
   */
  barter: {
    partPart: [[3, 2], [2, 2], [2, 2], [2, 2], [2, 3], [2, 3]],
    dayPart: [[6, 1], [5, 1], [4, 1], [4, 1], [3, 1], [3, 1]],
    partDay: [[1, 3], [1, 4], [1, 5], [1, 5], [1, 6], [1, 6]],
    dayDay: [[4, 2], [3, 2], [2, 2], [2, 2], [2, 3], [2, 3]],
  } as Record<'partPart' | 'dayPart' | 'partDay' | 'dayDay', [number, number][]>,
  /** What a whetstone adds to every blow and shot. */
  whetstone: 1,
  /** Basic things a Crafter makes in a day, for each point of Knack, and how many of each kind they keep in stock. */
  craftPerKnack: 0.25,
  goodsKept: 3,
  /** The most things the bag holds together. */
  bag: 4,
} as const;

export const spotDef = (id: SpotId): SpotDef => SPOTS.find((x) => x.id === id)!;
export const giantDef = (id: GiantId): GiantDef => GIANTS.find((x) => x.id === id)!;
export const buildingDef = (id: BuildingId): BuildingDef => BUILDINGS.find((x) => x.id === id)!;
export const resName = (id: ResId): string => RES.find((x) => x.id === id)!.name.toLowerCase();

/** "8 wood, 1.5 fiber". */
export function amountsText(a: Cost): string {
  return (Object.entries(a) as [ResId, number][]).filter(([, n]) => n > 0).map(([id, n]) => `${Math.round(n * 100) / 100} ${resName(id)}`).join(', ');
}
