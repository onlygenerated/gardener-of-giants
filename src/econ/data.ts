import type { SpriteId } from '../art/sprites';

// The economy sandbox's numbers (test-only, opened from the Lab). Everything the mock economy uses is in this file, so
// balance is an edit and not a search. The plan behind them is the draft in docs/proposals/economy.md.

/** Practical stuff comes from ordinary places. Strange stuff comes only from giants: silk from all, the rest from one kind each. */
export type ResId = 'food' | 'wood' | 'stone' | 'fiber' | 'silk' | 'amber' | 'heartwood' | 'pearl' | 'shell' | 'drift' | 'skyOil';
/** A cost can also ask for `any`: that many of any one-giant materials, in any mix. */
export type Cost = Partial<Record<ResId | 'any', number>>;
export type Amounts = Partial<Record<ResId, number>>;

export const RES: { id: ResId; name: string; strange?: boolean }[] = [
  { id: 'food', name: 'Food' },
  { id: 'wood', name: 'Wood' },
  { id: 'stone', name: 'Stone' },
  { id: 'fiber', name: 'Fiber' },
  { id: 'silk', name: 'Silk' },
  { id: 'amber', name: 'Sun amber', strange: true },
  { id: 'heartwood', name: 'Heartwood', strange: true },
  { id: 'pearl', name: 'Bog pearl', strange: true },
  { id: 'shell', name: 'Shell plate', strange: true },
  { id: 'drift', name: 'Drift spores', strange: true },
  { id: 'skyOil', name: 'Sky oil', strange: true },
];

export type GiantId = 'mossback' | 'rootstag' | 'mireback' | 'burrowback' | 'puffwarden' | 'skywhale';
export type ItemId = 'lamp' | 'staff' | 'charm' | 'claw' | 'bladder' | 'oilskin';

export interface GiantDef {
  id: GiantId;
  name: string;
  sprite: SpriteId;
  /** The strange material only this kind gives. */
  gives: ResId;
  /** Found in the first of its kind to be cleared. */
  item: { id: ItemId; name: string; does: string };
}

export const GIANTS: GiantDef[] = [
  { id: 'mossback', name: 'Mossback', sprite: 'hill', gives: 'amber', item: { id: 'lamp', name: 'Sun amber lamp', does: 'The squad sees 1 hex farther.' } },
  { id: 'rootstag', name: 'Rootstag', sprite: 'deer', gives: 'heartwood', item: { id: 'staff', name: 'Antler staff', does: 'Strength goes up by 1.' } },
  { id: 'mireback', name: 'Mireback', sprite: 'rib', gives: 'pearl', item: { id: 'charm', name: 'Pearl charm', does: 'A failed expedition no longer costs a person.' } },
  { id: 'burrowback', name: 'Burrowback', sprite: 'glowBeetle', gives: 'shell', item: { id: 'claw', name: 'Digging claw', does: 'Clearing takes a quarter less time.' } },
  { id: 'puffwarden', name: 'Puffwarden', sprite: 'puffcap', gives: 'drift', item: { id: 'bladder', name: 'Drift bladder', does: 'The pack holds 5 more rations.' } },
  { id: 'skywhale', name: 'Skywhale', sprite: 'lookout', gives: 'skyOil', item: { id: 'oilskin', name: 'Oilskin boots', does: 'Walking takes a fifth less time.' } },
];

export type SpotId = 'garden' | 'orchard' | 'stream' | 'thicket' | 'reeds' | 'quarry' | 'ruins';

/** An ordinary place: quick to clear, steady, and it never thins. */
export interface SpotDef {
  id: SpotId;
  name: string;
  sprite: SpriteId;
  note: string;
  clearDays: number;
  reward: Amounts;
  daily: Amounts;
  /** Pays in full without a hand from camp, and whatever state the tools are in. */
  selfTending?: boolean;
}

export const SPOTS: SpotDef[] = [
  { id: 'garden', name: 'Your garden', sprite: 'garden', note: 'Feeds the first three people and looks after itself.', clearDays: 0.25, reward: { food: 6, fiber: 2 }, daily: { food: 7, fiber: 1 }, selfTending: true },
  { id: 'orchard', name: 'Orchard', sprite: 'bloom', note: 'Old fruit trees, still bearing.', clearDays: 0.25, reward: { food: 8 }, daily: { food: 5 } },
  { id: 'stream', name: 'Stream', sprite: 'vein', note: 'Fish, and grass for rope along the banks.', clearDays: 0.25, reward: { food: 4, fiber: 2 }, daily: { food: 3, fiber: 1.5 } },
  { id: 'thicket', name: 'Thicket', sprite: 'thicket', note: 'Straight young trunks.', clearDays: 0.25, reward: { wood: 6 }, daily: { wood: 5 } },
  { id: 'reeds', name: 'Reed bed', sprite: 'vines', note: 'Tall reeds, good for rope and packs.', clearDays: 0.25, reward: { fiber: 6 }, daily: { fiber: 4 } },
  { id: 'quarry', name: 'Quarry', sprite: 'stone', note: 'Clean stone close to the surface.', clearDays: 0.25, reward: { stone: 5 }, daily: { stone: 3.5 } },
  { id: 'ruins', name: 'Ruins', sprite: 'mouth', note: 'Someone lived here once. Most of it is there to take.', clearDays: 0.5, reward: { wood: 8, stone: 8, silk: 1 }, daily: { wood: 1, stone: 1 } },
];

/** How big an ordinary place is. Its clear time, reward and daily pay are all multiplied. */
export const SIZES = [
  { name: 'Small', time: 0.6, pays: 0.6 },
  { name: 'Fair-sized', time: 1, pays: 1 },
  { name: 'Large', time: 2, pays: 1.5 },
];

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
      { cost: { wood: 18, stone: 14, any: 4 }, gives: 'Room for 45 of each material.' },
      { cost: { wood: 30, stone: 24, silk: 4, any: 8 }, gives: 'Room for 60 of each material.' },
    ],
  },
  {
    id: 'forge',
    name: 'Forge',
    levels: [
      { cost: { wood: 8, stone: 12, fiber: 4 }, gives: 'Strength 3.' },
      { cost: { wood: 14, stone: 20, silk: 4, any: 6 }, gives: 'Strength 5.' },
      { cost: { wood: 20, stone: 32, silk: 8, any: 12 }, gives: 'Strength 7.' },
      { cost: { wood: 30, stone: 45, silk: 14, any: 20 }, gives: 'Strength 9.' },
    ],
  },
  {
    id: 'rack',
    name: 'Drying rack',
    levels: [
      { cost: { wood: 10, fiber: 6 }, gives: 'The pack holds 9 rations. Camp stores 50 food.' },
      { cost: { wood: 16, fiber: 16, any: 4 }, gives: 'The pack holds 14 rations. Camp stores 75 food.' },
      { cost: { wood: 24, fiber: 28, silk: 4, any: 8 }, gives: 'The pack holds 20 rations. Camp stores 100 food.' },
    ],
  },
  {
    id: 'hut',
    name: 'Guest hut',
    levels: [
      { cost: { wood: 12, fiber: 8, stone: 6 }, gives: 'Beds for 5.' },
      { cost: { wood: 20, fiber: 16, stone: 12, any: 4 }, gives: 'Beds for 7.' },
      { cost: { wood: 32, fiber: 28, stone: 20, any: 8 }, gives: 'Beds for 10.' },
    ],
  },
];

export const ECON = {
  turnsPerDay: 100,
  startPeople: 3,
  /** Heroes who go out together. Camp never drops below this. */
  squad: 2,
  startStores: { food: 20, wood: 8, stone: 4, fiber: 4 } as Amounts,
  /** Food one person eats in a day. */
  eats: 2,
  /** Turns to walk one hex. */
  hexTurns: 5,
  oilskinHexTurns: 4,
  /** Hexes the squad sees on the overland. */
  sight: 3,
  /** Rations in a full pack, by the drying rack's level. */
  pack: [5, 9, 14, 20],
  bladderPack: 5,
  /** The squad can always scrape this much together, so an empty camp is never stuck. */
  foragePack: 3,
  foodCap: [30, 50, 75, 100],
  /** By the workshop's level. */
  materialCap: [20, 30, 45, 60],
  /** By the forge's level. */
  strength: [1, 3, 5, 7, 9],
  /** Chance of failing for each point of danger above strength, and the most it can be. */
  riskPerPoint: 0.35,
  maxRisk: 0.95,
  /** Danger of a corpse: this much near the first camp, and one more for every so many steps from it, up to a most. */
  corpseDangerNear: 2,
  corpseDangerSteps: 9,
  corpseDangerMost: 9,
  /** Danger of an ordinary place: about one for every so many steps. */
  placeDangerSteps: 30,
  /** Days there and back from camp or a new outpost that its scouts cover. */
  scoutDays: 1,
  /** Days to clear a corpse: a base and a bit for each point of danger. */
  corpseDays: 0.5,
  corpseDaysPerDanger: 0.1,
  clawShare: 0.75,
  corpseReward: { own: 6, silk: 3 },
  corpseDaily: { own: 3, silk: 1 },
  /** Days of full work after which a giant pays half as much, and the least it ever pays, as a share. */
  halfLife: 4,
  floor: 0.1,
  /** An outpost, bought where the squad stands. Each one after the first costs `outpostMore` on top. */
  outpostCost: { wood: 10, stone: 8 } as Amounts,
  outpostMore: { wood: 2, stone: 2 } as Amounts,
  outpostDays: 0.25,
  /** Least hexes between two bases. */
  outpostGap: 6,
  /** Nearest cleared places an outpost's crew tends. */
  outpostCrew: 2,
  /** By the guest hut's level. */
  beds: [3, 5, 7, 10],
  guestEvery: 2,
  /** Days in a row without enough food before a guest leaves. The first three never do. */
  guestLeavesAfter: 2,
  /** A place nobody tends pays this share, and a giant thins as much slower. */
  untended: 0.5,
  /** Tools start at 100 and lose this a day. Under `wornAt` every tended place pays `wornPay`. */
  wearPerDay: 5,
  wornAt: 50,
  wornPay: 0.5,
  repairCost: { wood: 3, stone: 2 } as Cost,
} as const;

export const spotDef = (id: SpotId): SpotDef => SPOTS.find((x) => x.id === id)!;
export const giantDef = (id: GiantId): GiantDef => GIANTS.find((x) => x.id === id)!;
export const buildingDef = (id: BuildingId): BuildingDef => BUILDINGS.find((x) => x.id === id)!;
export const resName = (id: ResId | 'any'): string => (id === 'any' ? 'any giant material' : RES.find((x) => x.id === id)!.name.toLowerCase());

/** "8 wood, 1.5 fiber". */
export function amountsText(a: Cost): string {
  return (Object.entries(a) as [ResId | 'any', number][]).filter(([, n]) => n > 0).map(([id, n]) => `${Math.round(n * 100) / 100} ${resName(id)}`).join(', ');
}
