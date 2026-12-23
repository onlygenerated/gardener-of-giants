import type { Cost } from './data';

// The sandbox's weapons. The forge only makes weapons, and the squad's strength is the power of what it carries. The
// ones a hero starts with and the Ember spear are the campaign's own (src/camp/items.ts). The rest are the sandbox's.

export type HeroId = 'hunter' | 'brewer' | 'spotter';

export interface WeaponDef {
  id: string;
  name: string;
  hero: HeroId;
  /** Which hand it takes. A two-handed weapon fills both. */
  hand: 'melee' | 'ranged' | 'two';
  /** How far it strikes: 1 for next to you, 2 for a hex farther, 3 for far off. */
  reach: 1 | 2 | 3;
  /** What it adds to the squad's strength while it is carried. */
  power: number;
  /** How it fights inside a giant: like this weapon of the campaign's, with this much more damage. A stand-in for the sandbox's own until they get numbers of their own. */
  like: string;
  more?: number;
  does: string;
  /** Made at a forge of this level, for this. Neither for a weapon the hero starts with or one that is found. */
  forge?: number;
  cost?: Cost;
}

export const WEAPONS: WeaponDef[] = [
  { id: 'boneSpear', name: 'Bone spear', hero: 'hunter', hand: 'melee', reach: 2, power: 1, like: 'boneSpear', does: 'Strikes past a companion.' },
  { id: 'huntingKnife', name: 'Hunting knife', hero: 'hunter', hand: 'melee', reach: 1, power: 1, like: 'huntingKnife', does: 'Quick, but only right next to you.' },
  { id: 'huntingBow', name: 'Hunting bow', hero: 'hunter', hand: 'ranged', reach: 3, power: 1, like: 'huntingBow', does: 'Quick and aimed shots.' },
  { id: 'gnarledStaff', name: 'Gnarled staff', hero: 'brewer', hand: 'two', reach: 1, power: 1, like: 'gnarledStaff', does: 'A blow up close, and thrown stones.' },
  { id: 'sling', name: 'Sling', hero: 'spotter', hand: 'ranged', reach: 3, power: 1, like: 'slingJavelins', does: 'Small stones, thrown fast.' },
  { id: 'stoneSpear', name: 'Stone spear', hero: 'hunter', hand: 'melee', reach: 2, power: 2, like: 'boneSpear', more: 1, does: 'A heavy point that goes through hide.', forge: 1, cost: { wood: 3, stone: 4 } },
  { id: 'longBow', name: 'Long bow', hero: 'hunter', hand: 'ranged', reach: 3, power: 2, like: 'huntingBow', more: 1, does: 'Shoots farther and hits harder.', forge: 1, cost: { wood: 4, fiber: 4 } },
  { id: 'emberSpear', name: 'Ember spear', hero: 'hunter', hand: 'two', reach: 2, power: 5, like: 'emberSpear', more: 1, does: 'Sets moss creatures burning.', forge: 2, cost: { resin: 3, bone: 3 } },
  { id: 'boundStaff', name: 'Silk-bound staff', hero: 'brewer', hand: 'two', reach: 1, power: 2, like: 'gnarledStaff', more: 1, does: 'Light and springy, for quick blows.', forge: 2, cost: { wood: 4, silk: 3 } },
  { id: 'sporeFlail', name: 'Spore flail', hero: 'brewer', hand: 'two', reach: 1, power: 4, like: 'gnarledStaff', more: 3, does: 'Every blow bursts a sac.', forge: 3, cost: { wood: 6, spores: 5, silk: 4 } },
  { id: 'ribLance', name: 'Rib lance', hero: 'hunter', hand: 'two', reach: 2, power: 7, like: 'emberSpear', more: 2, does: 'A giant\'s own rib, long enough to reach a heart.', forge: 4, cost: { bone: 10, resin: 6, silk: 6 } },
  { id: 'antlerStaff', name: 'Antler staff', hero: 'brewer', hand: 'two', reach: 1, power: 3, like: 'gnarledStaff', more: 2, does: 'Found in a Rootstag. It strikes hard and never splinters.' },
];

/** What the first three have when a game starts. */
export const START_WEAPONS = ['boneSpear', 'huntingKnife', 'huntingBow', 'gnarledStaff', 'sling'];

export const weaponDef = (id: string): WeaponDef => WEAPONS.find((w) => w.id === id)!;

/** Heroes carry their own kind, and the Spotter any bow the Hunter leaves. Someone who is no hero takes anything. */
export const canCarry = (w: WeaponDef, hero?: HeroId) => !hero || w.hero === hero || (hero === 'spotter' && w.hand === 'ranged');

/** The strongest someone can carry out of these: a two-handed weapon, or one in each hand. */
export function bestLoad(owned: string[], hero?: HeroId): WeaponDef[] {
  const best = (hand: WeaponDef['hand']) => WEAPONS.filter((w) => canCarry(w, hero) && w.hand === hand && owned.includes(w.id)).sort((a, b) => b.power - a.power)[0];
  const pair = [best('melee'), best('ranged')].filter((w) => w !== undefined);
  const two = best('two');
  return two && two.power >= loadPower(pair) ? [two] : pair;
}

export const loadPower = (load: WeaponDef[]) => load.reduce((n, w) => n + w.power, 0);

/** Whether a weapon goes in a hand: that hand's own, or a two-handed one. */
export const fits = (w: WeaponDef, hand: 'melee' | 'ranged') => w.hand === hand || w.hand === 'two';
