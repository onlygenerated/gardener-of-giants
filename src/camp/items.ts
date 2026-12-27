import { ACTIONS, UNIT_KINDS, type ActionId, type KindId } from '../fight/rules';

// Camp's data (milestone 6): resources, gear, the Brewer's kit and the two things you can plan for. Every number
// camp uses lives in CAMP, so balance is an edit and not a search. Gear changes what a hero brings into a fight:
// weapons give the hero its blows and shots, armor takes damage off every hit (at a price), and the Brewer's flasks are
// the bombs and salves made from what the squad gathered.
//
// Two weapon slots (Phil, Dec 17): each hero holds a melee weapon and a ranged weapon. A two-handed weapon fills both.

export type ResourceId = 'resin' | 'sporeSacs' | 'sinew' | 'bone' | 'moss';

export const RESOURCES: { id: ResourceId; name: string; /** For a count of one. */ one: string; note: string }[] = [
  { id: 'resin', name: 'Amber resin', one: 'amber resin', note: 'Sticky and slow to harden. Salves are made from it, and the garden will yield it.' },
  { id: 'sporeSacs', name: 'Spore sacs', one: 'spore sac', note: 'Puffed pods from the jungle. The Brewer turns them into bombs.' },
  { id: 'sinew', name: 'Sinew', one: 'sinew', note: 'Tough strands from beasts. Good for bowstrings and bindings.' },
  { id: 'bone', name: 'Bone', one: 'bone', note: 'Light, hard and easy to shape.' },
  { id: 'moss', name: 'Moss', one: 'moss', note: 'Packs wounds and burns slowly when dry.' },
];

export type Cost = Partial<Record<ResourceId, number>>;

/** Which slot a weapon fills: the melee hand, the ranged hand, or both (two-handed). */
export type Hand = 'melee' | 'ranged' | 'two';

export interface WeaponDef {
  id: string;
  name: string;
  /** The one hero kind who can carry it. */
  hero: KindId;
  hand: Hand;
  /** The blows and shots it gives. A melee action (ACTIONS.melee) is used by bumping; the rest are fired. */
  actions: ActionId[];
  note: string;
  /** Not in the stockpile at the start: it has to be crafted (milestone 12). */
  craft?: boolean;
  /** Its shots set moss and fungus creatures burning. */
  ignites?: boolean;
}

export const WEAPONS: WeaponDef[] = [
  { id: 'huntingBow', name: 'Hunting bow', hero: 'hunter', hand: 'ranged', actions: ['quick', 'aimed'], note: 'The Hunter\'s own bow. Quick and Aimed shots, a fair reach.' },
  { id: 'shortBow', name: 'Short bow', hero: 'hunter', hand: 'ranged', actions: ['snap', 'steady'], note: 'Faster to draw and softer to hit with. Shorter reach, so the Hunter has to be closer.' },
  { id: 'boneSpear', name: 'Bone spear', hero: 'hunter', hand: 'melee', actions: ['spearThrust'], note: 'A long shaft with a bone point. Reaches two hexes, so it can strike past a companion or before a creature closes in.' },
  { id: 'huntingKnife', name: 'Hunting knife', hero: 'hunter', hand: 'melee', actions: ['knife'], note: 'Short and quick. Only for a creature right next to the Hunter.' },
  { id: 'gnarledStaff', name: 'Gnarled staff', hero: 'brewer', hand: 'two', actions: ['staffBlow', 'quick'], note: 'The Brewer\'s walking staff, two-handed: a blow up close and a Quick shot of thrown stones.' },
  { id: 'herbSickle', name: 'Herb sickle', hero: 'brewer', hand: 'melee', actions: ['sickle'], note: 'One-handed, so the Brewer can carry the blowgun too.' },
  { id: 'blowgun', name: 'Blowgun', hero: 'brewer', hand: 'ranged', actions: ['dart'], note: 'A dart takes almost no time and reaches far, but barely hurts.' },
  { id: 'slingJavelins', name: 'Sling and javelins', hero: 'spotter', hand: 'ranged', actions: ['sling', 'javelin'], note: 'A sling for quick work and javelins for the big throws.' },
  { id: 'hatchet', name: 'Hatchet', hero: 'spotter', hand: 'melee', actions: ['hatchet'], note: 'A slow, heavy chop for a creature that gets too close.' },
  { id: 'emberSpear', name: 'Ember spear', hero: 'hunter', hand: 'two', actions: ['emberJab', 'emberThrow'], craft: true, ignites: true, note: 'Two-handed, with a fire-sap tip. Its hits set moss and fungus creatures burning: 2 a round for 3 rounds. The jab reaches two hexes; the throw is its ranged attack.' },
  { id: 'heavyJavelins', name: 'Heavy javelins', hero: 'spotter', hand: 'two', actions: ['heavyJavelin'], note: 'Two-handed: one slow, hard throw that reaches as far as a javelin and hits harder. No sling, and only bare hands up close.' },
];

/** The economy sandbox's own weapons (docs/proposals/economy.md, src/econ/gear.ts). The campaign never offers them. */
export const SANDBOX_WEAPONS: WeaponDef[] = [
  { id: 'sling', name: 'Sling', hero: 'spotter', hand: 'ranged', actions: ['sling', 'heavyStone'], note: 'Small stones thrown far, or one heavy one.' },
  { id: 'stoneSpear', name: 'Stone spear', hero: 'hunter', hand: 'melee', actions: ['stoneThrust'], note: 'A heavy point that goes through hide. Reaches two hexes.' },
  { id: 'longBow', name: 'Long bow', hero: 'hunter', hand: 'ranged', actions: ['longQuick', 'longAimed'], note: 'Shoots a hex farther than the hunting bow, and harder.' },
  { id: 'ironSpear', name: 'Iron spear', hero: 'hunter', hand: 'melee', actions: ['ironThrust'], note: 'Keeps its edge in the thickest hide. Reaches two hexes.' },
  { id: 'crossbow', name: 'Crossbow', hero: 'spotter', hand: 'ranged', actions: ['bolt', 'fullDraw'], note: 'A light bolt, or a slow one at full draw.' },
  { id: 'heartShield', name: 'Heartwood shield', hero: 'hunter', hand: 'melee', actions: ['shieldShove'], note: 'Hits on whoever holds it do 1 less. A shove up close.' },
  { id: 'heartBow', name: 'Heartwood bow', hero: 'hunter', hand: 'ranged', actions: ['heartQuick', 'heartAimed'], note: 'Quick, light shots, or a slow one from very far.' },
  { id: 'sparkSpear', name: 'Ember spear', hero: 'hunter', hand: 'two', actions: ['sparkJab', 'sparkThrow'], ignites: true, note: 'Two-handed. Its hits set moss and fungus creatures burning.' },
  { id: 'boundStaff', name: 'Silk-bound staff', hero: 'brewer', hand: 'two', actions: ['boundBlow', 'boundStones'], note: 'Light and springy: its blows are quick.' },
  { id: 'sporeFlail', name: 'Spore flail', hero: 'brewer', hand: 'two', actions: ['flailBlow', 'sacThrow'], note: 'Every hit bursts a sac over the foes next to it.' },
  { id: 'ribLance', name: 'Rib lance', hero: 'hunter', hand: 'two', actions: ['lanceThrust', 'lanceThrow'], note: 'Two-handed and long. Nothing hits harder.' },
  { id: 'antlerStaff', name: 'Antler staff', hero: 'brewer', hand: 'two', actions: ['antlerBlow', 'antlerStones'], note: 'Strikes hard and never splinters.' },
];

/** What each hero holds when nobody has chosen otherwise (two weapon slots). A two-handed weapon is named in both. */
export const START_WEAPONS: Record<'hunter' | 'brewer' | 'spotter', { melee: string; ranged: string }> = {
  hunter: { melee: 'boneSpear', ranged: 'huntingBow' },
  brewer: { melee: 'gnarledStaff', ranged: 'gnarledStaff' },
  spotter: { melee: 'hatchet', ranged: 'slingJavelins' },
};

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
  { id: 'paddedHide', name: 'Padded hide', armor: 0, hpBonus: 2, note: 'Layers of boiled hide.' },
  { id: 'barkPlate', name: 'Bark plate', armor: 1, hpBonus: -2, note: 'Heavy, but it takes the edge off every hit. Hits of 1 still do 1.' },
];

/** Only the economy sandbox's Armorer makes this one. The campaign never offers it. */
export const SANDBOX_ARMORS: ArmorDef[] = [{ id: 'boneMail', name: 'Bone mail', armor: 1, hpBonus: 0, note: 'Small plates of bone on silk. As tough as bark, and light.' }];

/** Plain clothes: no armor, no bonus. Always on hand, so it is not an item in the stockpile. */
export const FIELD_CLOTHES: ArmorDef = { id: 'fieldClothes', name: 'Field clothes', armor: 0, hpBonus: 0, note: 'Plain clothes.' };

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
  const w = WEAPONS.find((x) => x.id === id) ?? SANDBOX_WEAPONS.find((x) => x.id === id);
  if (!w) throw new Error(`Unknown weapon ${id}`);
  return w;
}

export function armorById(id: ArmorId | null): ArmorDef {
  if (id === null) return FIELD_CLOTHES;
  const a = ARMORS.find((x) => x.id === id) ?? SANDBOX_ARMORS.find((x) => x.id === id);
  if (!a) throw new Error(`Unknown armor ${id}`);
  return a;
}

export function weaponsFor(hero: KindId): WeaponDef[] {
  return WEAPONS.filter((w) => w.hero === hero);
}

/** Weapons that can go in a slot: that hand's own, and two-handed ones. */
export function fitsHand(w: WeaponDef, slot: 'melee' | 'ranged'): boolean {
  return w.hand === slot || w.hand === 'two';
}

/** A hero's starting weapons: its melee and ranged ids, the same id twice for a two-handed weapon. */
export function startWeapons(hero: KindId): { melee: string | null; ranged: string | null } {
  return START_WEAPONS[hero as keyof typeof START_WEAPONS] ?? { melee: null, ranged: null };
}

/** The melee blow a hero strikes with when it walks into a creature: its melee weapon's, or bare hands. */
export function meleeAction(kit: ActionId[]): ActionId {
  return kit.find((a) => ACTIONS[a].melee) ?? 'hit';
}

/**
 * A hero kind's kit with what its two hands hold: the kind's own shots are replaced by the ranged weapon's, in the same
 * place in the list, then the melee weapon's blow, or bare hands with no melee weapon. A two-handed weapon gives both.
 */
export function kitWith(hero: KindId, melee: WeaponDef | null, ranged: WeaponDef | null): ActionId[] {
  const base = UNIT_KINDS[hero].actions;
  const first = base.findIndex((a) => ACTIONS[a].effect === 'shot');
  const rest = base.filter((a) => ACTIONS[a].effect !== 'shot');
  const at = first < 0 ? rest.length : Math.min(first, rest.length);
  const held = [...new Set([...(ranged?.actions ?? []), ...(melee?.actions ?? [])])];
  const kit = [...rest.slice(0, at), ...held, ...rest.slice(at)];
  return kit.some((a) => ACTIONS[a].melee) ? kit : [...kit, 'hit'];
}

/** A hero's kit with one weapon in hand: a ranged one alone, or a two-handed one. Kept for the arena and old tests. */
export function kitWithWeapon(hero: KindId, weapon: WeaponDef): ActionId[] {
  return weapon.hand === 'melee' ? kitWith(hero, weapon, null) : kitWith(hero, weapon.hand === 'two' ? weapon : null, weapon);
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
