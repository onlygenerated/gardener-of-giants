import { weaponById } from '../camp/items';
import type { Cost } from './data';

// The sandbox's weapons. The forge only makes weapons, and the squad's strength is the power of what it carries. The ones the
// Hunter and the Brewer start with are the campaign's own. The rest are the sandbox's. What they do in a fight is in
// src/camp/items.ts and src/fight/rules.ts.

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
  /** How it fights: the weapon of this id in src/camp/items.ts, where its numbers are. Its own id when missing. */
  fights?: string;
  does: string;
  /** Made at a forge of this level, for this. Neither for a weapon the hero starts with or one that is found. */
  forge?: number;
  cost?: Cost;
}

export const WEAPONS: WeaponDef[] = [
  { id: 'boneSpear', name: 'Bone spear', hero: 'hunter', hand: 'melee', reach: 2, power: 1, does: 'Strikes past a companion.' },
  { id: 'huntingKnife', name: 'Hunting knife', hero: 'hunter', hand: 'melee', reach: 1, power: 1, does: 'Quick, but only right next to you.' },
  { id: 'huntingBow', name: 'Hunting bow', hero: 'hunter', hand: 'ranged', reach: 3, power: 1, does: 'Quick and aimed shots.' },
  { id: 'gnarledStaff', name: 'Gnarled staff', hero: 'brewer', hand: 'two', reach: 1, power: 1, does: 'A blow up close, and thrown stones.' },
  { id: 'sling', name: 'Sling', hero: 'spotter', hand: 'ranged', reach: 3, power: 1, does: 'Small stones thrown far, or one heavy one.' },
  { id: 'stoneSpear', name: 'Stone spear', hero: 'hunter', hand: 'melee', reach: 2, power: 2, does: 'A heavy point that goes through hide.', forge: 1, cost: { wood: 3, stone: 4 } },
  { id: 'longBow', name: 'Long bow', hero: 'hunter', hand: 'ranged', reach: 3, power: 2, does: 'Shoots farther and hits harder.', forge: 1, cost: { wood: 4, fiber: 4 } },
  { id: 'ironSpear', name: 'Iron spear', hero: 'hunter', hand: 'melee', reach: 2, power: 3, does: 'Keeps its edge in the thickest hide.', forge: 2, cost: { wood: 4, iron: 4 } },
  { id: 'crossbow', name: 'Crossbow', hero: 'spotter', hand: 'ranged', reach: 3, power: 3, does: 'Slow to load at full draw. Nothing shoots harder.', forge: 2, cost: { wood: 4, fiber: 4, iron: 5 } },
  { id: 'emberSpear', name: 'Ember spear', hero: 'hunter', hand: 'two', reach: 2, power: 5, fights: 'sparkSpear', does: 'Sets moss creatures burning.', forge: 2, cost: { resin: 3, bone: 3 } },
  { id: 'boundStaff', name: 'Silk-bound staff', hero: 'brewer', hand: 'two', reach: 1, power: 2, does: 'Light and springy, for quick blows.', forge: 2, cost: { wood: 4, silk: 3 } },
  { id: 'sporeFlail', name: 'Spore flail', hero: 'brewer', hand: 'two', reach: 1, power: 4, does: 'Every hit bursts a sac over the foes next to it.', forge: 3, cost: { wood: 6, spores: 5, silk: 4 } },
  { id: 'ribLance', name: 'Rib lance', hero: 'hunter', hand: 'two', reach: 2, power: 7, does: 'A giant\'s own rib, long enough to reach a heart.', forge: 4, cost: { bone: 10, resin: 6, silk: 6 } },
  { id: 'antlerStaff', name: 'Antler staff', hero: 'brewer', hand: 'two', reach: 1, power: 3, does: 'Found in a Rootstag. It strikes hard and never splinters.' },
];

/** What the first three have when a game starts. */
export const START_WEAPONS = ['boneSpear', 'huntingKnife', 'huntingBow', 'gnarledStaff', 'sling'];

/** Its blows and shots, for the attack table. */
export const attacksOf = (w: WeaponDef) => weaponById(w.fights ?? w.id).actions;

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
