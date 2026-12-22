// The economy sandbox's numbers (test-only, opened from the Lab). Everything the mock economy uses is in this file, so
// balance is an edit and not a search. The plan behind them is the draft in docs/proposals/economy.md.

export type ResId = 'food' | 'moss' | 'bristle' | 'bark' | 'silk' | 'heartwood' | 'peat' | 'shell' | 'sporeSacs' | 'skyOil';
export type Amounts = Partial<Record<ResId, number>>;

export const RES: { id: ResId; name: string }[] = [
  { id: 'food', name: 'Food' },
  { id: 'moss', name: 'Moss' },
  { id: 'bristle', name: 'Bristle' },
  { id: 'bark', name: 'Bark' },
  { id: 'silk', name: 'Silk' },
  { id: 'heartwood', name: 'Heartwood' },
  { id: 'peat', name: 'Peat' },
  { id: 'shell', name: 'Shell' },
  { id: 'sporeSacs', name: 'Spore sacs' },
  { id: 'skyOil', name: 'Sky oil' },
];

export type RegionId = 'home' | 'far';
/** The places that can be cleared. */
export type SiteId = 'garden' | 'mossback' | 'rootstag' | 'mireback' | 'burrowback' | 'puffwarden' | 'skywhale';

export interface SiteDef {
  id: SiteId;
  name: string;
  region: RegionId;
  note: string;
  /** Days the mock clear takes. */
  clearDays: number;
  /** Handed over once, as if the player had fought through and carried it out. */
  reward: Amounts;
  /** Paid to camp each day once cleared, while the place is still rich. */
  daily: Amounts;
  /** Days of full work after which the place pays half as much. None: it never thins. */
  halfLife?: number;
  /** The thinnest it gets, as a share of `daily`. */
  floor?: number;
  /** Pays in full without a hand from camp, and whatever state the tools are in. */
  selfTending?: boolean;
  /** Must be cleared first. */
  needs?: SiteId;
}

export const SITES: SiteDef[] = [
  { id: 'garden', name: 'Your garden', region: 'home', note: 'Food and moss forever. Enough to keep a bare camp alive.', clearDays: 1, reward: { food: 4, moss: 2 }, daily: { food: 3, moss: 1 }, selfTending: true },
  { id: 'mossback', name: 'The Mossback', region: 'home', note: 'Rich at first, then it runs thin. The way to the far side.', clearDays: 3, reward: { bristle: 8, bark: 8, silk: 2 }, daily: { bristle: 2, bark: 2, silk: 0.25 }, halfLife: 12, floor: 0.2, needs: 'garden' },
  { id: 'rootstag', name: 'Rootstag', region: 'far', note: 'A forked crown of hard old wood, with nuts in the roots.', clearDays: 3, reward: { heartwood: 6, food: 6 }, daily: { heartwood: 1.5, food: 1 }, halfLife: 14, floor: 0.1 },
  { id: 'mireback', name: 'Mireback', region: 'far', note: 'A sunken giant. Peat to burn and eels to smoke.', clearDays: 4, reward: { peat: 6, food: 10 }, daily: { peat: 1.5, food: 2 }, halfLife: 20, floor: 0.1 },
  { id: 'burrowback', name: 'Burrowback', region: 'far', note: 'Concentric shell plates. Slow to clear, slow to run out.', clearDays: 5, reward: { shell: 8, bark: 4 }, daily: { shell: 1.5, bark: 0.5 }, halfLife: 24, floor: 0.1 },
  { id: 'puffwarden', name: 'Puffwarden', region: 'far', note: 'A ring of gas sacs. A lot at once, soon gone.', clearDays: 4, reward: { sporeSacs: 10, moss: 4 }, daily: { sporeSacs: 2, moss: 1 }, halfLife: 10, floor: 0.1 },
  { id: 'skywhale', name: 'Skywhale', region: 'far', note: 'The farthest and longest climb. Oil, and silk that is hardly frayed.', clearDays: 6, reward: { skyOil: 6, silk: 6 }, daily: { skyOil: 1, silk: 0.5 }, halfLife: 30, floor: 0.1 },
];

export type BuildingId = 'rack' | 'hut' | 'workshop' | 'outpost';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  /** What each level costs, and what the camp has once it stands. */
  levels: { cost: Amounts; gives: string }[];
}

export const BUILDINGS: BuildingDef[] = [
  {
    id: 'rack',
    name: 'Drying rack',
    levels: [
      { cost: { bark: 6, bristle: 6 }, gives: 'The pack holds 22 rations and camp stores 70 food. The garden gives 1 more food a day.' },
      { cost: { peat: 8, heartwood: 4 }, gives: 'The pack holds 28 rations and camp stores 100 food. The garden gives 2 more food a day.' },
    ],
  },
  {
    id: 'hut',
    name: 'Guest hut',
    levels: [
      { cost: { bark: 10, bristle: 8, moss: 6 }, gives: 'Beds for 5. A guest comes every 4 days while there is a bed and food.' },
      { cost: { heartwood: 8, peat: 4, moss: 8 }, gives: 'Beds for 7.' },
    ],
  },
  {
    id: 'workshop',
    name: 'Workshop',
    levels: [
      { cost: { bark: 10, bristle: 8, silk: 2 }, gives: 'Cleared giants pay a quarter more. Camp stores 30 of each material.' },
      { cost: { shell: 8, sporeSacs: 6 }, gives: 'Cleared giants pay half as much again. Camp stores 40 of each material.' },
    ],
  },
  {
    id: 'outpost',
    name: 'Outpost',
    levels: [
      { cost: { bark: 12, bristle: 6, silk: 3 }, gives: 'On the far side of the Mossback. Travel past it takes half the time, and the pack is filled there from camp.' },
      { cost: { skyOil: 6, heartwood: 4, shell: 4 }, gives: 'Its crew tends two places past the Mossback.' },
    ],
  },
];

export const ECON = {
  turnsPerDay: 100,
  /** People at the start: the squad and one who keeps camp. */
  startPeople: 3,
  /** Heroes who go out together. */
  squad: 2,
  startStores: { food: 16, moss: 4, bark: 4 } as Amounts,
  /** Food one person eats in a day, at camp from the stores and on the road from the pack. */
  eats: 1,
  /** Turns to walk one hex, and past the Mossback once the outpost stands. */
  hexTurns: 20,
  outpostHexTurns: 10,
  /** Turns to walk through the cleared Mossback, either way. */
  passTurns: 50,
  /** With an empty pack, walking and clearing take this many times as long. Nobody starves. */
  hungryPace: 2,
  /** Indexed by the drying rack's level. */
  packRations: [14, 22, 28],
  foodCap: [40, 70, 100],
  rackFood: [0, 1, 2],
  /** Indexed by the workshop's level. */
  materialCap: [20, 30, 40],
  payBonus: [1, 1.25, 1.5],
  /** Indexed by the guest hut's level. */
  beds: [3, 5, 7],
  guestEvery: 4,
  /** Days in a row without enough food before a guest leaves. The first three never do. */
  guestLeavesAfter: 3,
  /** Places the outpost's crew tends by itself, by its level. */
  outpostHands: [0, 0, 2],
  /** A place nobody tends pays this share, and thins as much slower. */
  untended: 0.5,
  /** Tools start at 100 and lose this a day, and more for each building level. Under `wornAt` cleared giants pay `wornPay`. */
  wearPerDay: 2,
  wearPerLevel: 0.25,
  wornAt: 50,
  wornPay: 0.5,
  repairCost: { bark: 3, moss: 3 } as Amounts,
} as const;

export function siteDef(id: SiteId): SiteDef {
  return SITES.find((x) => x.id === id)!;
}

export function buildingDef(id: BuildingId): BuildingDef {
  return BUILDINGS.find((x) => x.id === id)!;
}

export function resName(id: ResId): string {
  return RES.find((x) => x.id === id)!.name;
}

/** "8 bristle, 8 bark, 2 silk". */
export function amountsText(a: Amounts): string {
  return (Object.entries(a) as [ResId, number][]).filter(([, n]) => n > 0).map(([id, n]) => `${n} ${resName(id).toLowerCase()}`).join(', ');
}
