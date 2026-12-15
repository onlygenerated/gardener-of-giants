import { ACTIONS, UNIT_KINDS, type ActionId, type KindId } from '../fight/rules';

// Camp's data (milestone 6): resources, gear, the Brewer's kit and the two things you can plan for. Every number
// camp uses lives in CAMP, so balance is an edit and not a search. Gear changes what a hero brings into a fight:
// a weapon swaps the hero's shots, armor takes damage off every hit (at a price), and the Brewer's flasks are
// the bombs and salves made from what the squad gathered.

export type ResourceId = 'resin' | 'sporeSacs' | 'sinew' | 'bone' | 'moss';

export const RESOURCES: { id: ResourceId; name: string; /** For a count of one. */ one: string; note: string }[] = [
  { id: 'resin', name: 'Amber resin', one: 'amber resin', note: 'Sticky and slow to harden. Salves are made from it, and the garden will yield it.' },
  { id: 'sporeSacs', name: 'Spore sacs', one: 'spore sac', note: 'Puffed pods from the jungle. The Brewer turns them into bombs.' },
  { id: 'sinew', name: 'Sinew', one: 'sinew', note: 'Tough strands from beasts. Good for bowstrings and bindings.' },
  { id: 'bone', name: 'Bone', one: 'bone', note: 'Light, hard and easy to shape.' },
  { id: 'moss', name: 'Moss', one: 'moss', note: 'Packs wounds and burns slowly when dry.' },
];

export type Cost = Partial<Record<ResourceId, number>>;

export interface WeaponDef {
  id: string;
  name: string;
  /** The one hero kind who can carry it. */
  hero: KindId;
  /** The shots it gives, in place of the hero kind's own shots. */
  actions: ActionId[];
  note: string;
  /** Not in the stockpile at the start: it has to be crafted (milestone 12). */
  craft?: boolean;
  /** Its shots set moss and fungus creatures burning. */
  ignites?: boolean;
}

export const WEAPONS: WeaponDef[] = [
  { id: 'huntingBow', name: 'Hunting bow', hero: 'hunter', actions: ['quick', 'aimed'], note: 'The Hunter\'s own bow. Quick and Aimed shots, a fair reach.' },
  { id: 'shortBow', name: 'Short bow', hero: 'hunter', actions: ['snap', 'steady'], note: 'Faster to draw and softer to hit with. Shorter reach, so the Hunter has to be closer.' },
  { id: 'gnarledStaff', name: 'Gnarled staff', hero: 'brewer', actions: ['quick'], note: 'The Brewer\'s walking staff, with a Quick shot of thrown stones.' },
  { id: 'blowgun', name: 'Blowgun', hero: 'brewer', actions: ['dart'], note: 'A dart takes almost no time and reaches far, but barely hurts.' },
  { id: 'slingJavelins', name: 'Sling and javelins', hero: 'spotter', actions: ['sling', 'javelin'], note: 'A sling for quick work and javelins for the big throws.' },
  { id: 'emberSpear', name: 'Ember spear', hero: 'hunter', actions: ['emberJab', 'emberThrow'], craft: true, ignites: true, note: 'A fire-sap tip. Its hits set moss and fungus creatures burning: 2 a round for 3 rounds. Shorter reach than the bow.' },
  { id: 'heavyJavelins', name: 'Heavy javelins', hero: 'spotter', actions: ['heavyJavelin'], note: 'One slow, hard throw that reaches as far as a javelin and hits harder. No sling.' },
];

export interface ArmorDef {
  id: string;
  name: string;
  /** Taken off every hit, to a least of 1. */
  armor: number;
  /** Added to the hero's hit points. */
  hpBonus: number;
  note: string;
}

export const ARMORS: ArmorDef[] = [
  { id: 'paddedHide', name: 'Padded hide', armor: 0, hpBonus: 2, note: 'Layers of boiled hide. 2 more hit points.' },
  { id: 'barkPlate', name: 'Bark plate', armor: 1, hpBonus: -2, note: 'Takes 1 off every hit, but it is heavy and the hero has 2 fewer hit points. Hits of 1 still do 1.' },
];

/** Plain clothes: no armor, no bonus. Always on hand, so it is not an item in the stockpile. */
export const FIELD_CLOTHES: ArmorDef = { id: 'fieldClothes', name: 'Field clothes', armor: 0, hpBonus: 0, note: 'Plain clothes. Nothing taken off, nothing added.' };

export const CAMP = {
  /** What the stockpile holds when the game starts. */
  startResources: { resin: 4, sporeSacs: 3, sinew: 2, bone: 2, moss: 3 } as Record<ResourceId, number>,
  /** Pieces of gear in the stockpile at the start. */
  startGear: [...WEAPONS.filter((w) => !w.craft).map((w) => w.id), ...ARMORS.map((a) => a.id)],
  /** Most flasks (bombs and salves together) the Brewer can carry out. */
  flaskCap: 4,
  /** What a bomb and a salve are made from. They are spent when the squad leaves and unused ones come back. */
  bombCost: { sporeSacs: 1 } as Cost,
  salveCost: { resin: 1 } as Cost,
  /** Item slots each hero has for finds inside a corpse (milestone 8). */
  itemSlots: 3,
  hut: {
    name: 'Guest hut',
    note: 'A place to sleep for a traveler who has heard of your camp. Building it brings the Spotter in. Paid for with the garden\'s resin.',
    cost: { resin: 12 } as Cost,
  },
  /**
   * The Mossback garden (milestone 12). It wakes when the heart is cleared and yields amber resin each time the squad
   * comes home. Level 1 yields more. `yield` is indexed by garden level.
   */
  garden: {
    name: 'Mossback garden',
    note: 'The cleared Mossback, quiet now. Sap seeps from the heart and the moss grows back thick.',
    yield: [2, 4],
    maxLevel: 1,
    /** The price of the first upgrade, paid from the harvest of the run. */
    upgradeCost: { moss: 2, bone: 2, sinew: 1 } as Cost,
  },
  emberSpear: {
    name: 'Ember spear',
    note: 'A Hunter\'s spear tipped with a fire-sap bulb. Sets fungus and moss creatures burning.',
    recipe: { sinew: 3, bone: 2, moss: 2, resin: 2 } as Cost,
  },
};

export type WeaponId = string;
export type ArmorId = string;

export function weaponById(id: WeaponId): WeaponDef {
  const w = WEAPONS.find((x) => x.id === id);
  if (!w) throw new Error(`Unknown weapon ${id}`);
  return w;
}

export function armorById(id: ArmorId | null): ArmorDef {
  if (id === null) return FIELD_CLOTHES;
  const a = ARMORS.find((x) => x.id === id);
  if (!a) throw new Error(`Unknown armor ${id}`);
  return a;
}

export function weaponsFor(hero: KindId): WeaponDef[] {
  return WEAPONS.filter((w) => w.hero === hero);
}

/** The weapon a hero carries when nobody has chosen another: the first of its own. */
export function defaultWeapon(hero: KindId): WeaponDef {
  return weaponsFor(hero)[0];
}

/** A hero kind's kit with its shots swapped for the weapon's, in the same place in the list. */
export function kitWithWeapon(hero: KindId, weapon: WeaponDef): ActionId[] {
  const base = UNIT_KINDS[hero].actions;
  const first = base.findIndex((a) => ACTIONS[a].effect === 'shot');
  const rest = base.filter((a) => ACTIONS[a].effect !== 'shot');
  const at = first < 0 ? rest.length : Math.min(first, rest.length);
  return [...rest.slice(0, at), ...weapon.actions, ...rest.slice(at)];
}

/** One line on what an action does, for gear cards: "Quick shot: 2 damage, range 4, 20 ticks". */
export function describeShot(id: ActionId): string {
  const a = ACTIONS[id];
  return `${a.name}: ${a.damage} damage, range ${a.range}, ${a.cost} ticks`;
}

export function costText(cost: Cost): string {
  return (Object.entries(cost) as [ResourceId, number][])
    .filter(([, n]) => n > 0)
    .map(([id, n]) => {
      const r = RESOURCES.find((x) => x.id === id)!;
      return `${n} ${n === 1 ? r.one : r.name.toLowerCase()}`;
    })
    .join(', ');
}

/** What armor does, in a few words: "Takes 1 off each hit, 2 fewer HP". */
export function maxHpNote(a: ArmorDef): string {
  const parts: string[] = [];
  if (a.armor) parts.push(`takes ${a.armor} off each hit`);
  if (a.hpBonus) parts.push(`${Math.abs(a.hpBonus)} ${a.hpBonus > 0 ? 'more' : 'fewer'} HP`);
  const text = parts.length ? parts.join(', ') : 'no bonus';
  return text.charAt(0).toUpperCase() + text.slice(1);
}
