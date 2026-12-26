import { weaponById } from '../camp/items';
import type { Cost } from './data';

// The sandbox's weapons. The forge only makes weapons, and the squad's strength is the power of what it carries. Some
// of the first ones are the campaign's own, and the rest are the sandbox's. Anyone can use any of them. What they do in a fight is in
// src/camp/items.ts and src/fight/rules.ts.

export interface WeaponDef {
  id: string;
  name: string;
  /** Which hand it takes. A two-handed weapon fills both. */
  hand: 'melee' | 'ranged' | 'two';
  /** How far it strikes: 1 for next to you, 2 for a hex farther, 3 for far off. */
  reach: 1 | 2 | 3;
  /** What it adds to the squad's strength while it is carried. */
  power: number;
  /** How it fights: the weapon of this id in src/camp/items.ts, where its numbers are. Its own id when missing. */
  fights?: string;
  /** Taken off every hit while it is held, as armor does. */
  armor?: number;
  does: string;
  /** Made at a forge of this level, for this. Neither for a weapon camp starts with or one that is found. */
  forge?: number;
  cost?: Cost;
}

export const WEAPONS: WeaponDef[] = [
  { id: 'boneSpear', name: 'Bone spear', hand: 'melee', reach: 2, power: 1, does: 'Strikes past a companion.' },
  { id: 'huntingKnife', name: 'Hunting knife', hand: 'melee', reach: 1, power: 0.5, does: 'Quick, but only right next to you.' },
  { id: 'huntingBow', name: 'Hunting bow', hand: 'ranged', reach: 3, power: 1, does: 'Quick and aimed shots.' },
  { id: 'gnarledStaff', name: 'Gnarled staff', hand: 'two', reach: 1, power: 1, does: 'A blow up close, and thrown stones.' },
  { id: 'sling', name: 'Sling', hand: 'ranged', reach: 3, power: 0.5, does: 'Small stones thrown far, or one heavy one.' },
  { id: 'stoneSpear', name: 'Stone spear', hand: 'melee', reach: 2, power: 2, does: 'A heavy point that goes through hide.', forge: 1, cost: { wood: 3, stone: 4 } },
  { id: 'longBow', name: 'Long bow', hand: 'ranged', reach: 3, power: 2, does: 'Shoots farther and hits harder.', forge: 1, cost: { wood: 4, fiber: 4 } },
  { id: 'ironSpear', name: 'Iron spear', hand: 'melee', reach: 2, power: 3, does: 'Keeps its edge in the thickest hide.', forge: 2, cost: { wood: 4, iron: 4 } },
  { id: 'crossbow', name: 'Crossbow', hand: 'ranged', reach: 3, power: 3, does: 'Slow to load at full draw. Nothing shoots harder.', forge: 2, cost: { wood: 4, fiber: 4, iron: 5 } },
  { id: 'heartShield', name: 'Heartwood shield', hand: 'melee', reach: 1, power: 2, armor: 1, does: 'Takes the edge off every hit, and shoves back.', forge: 2, cost: { fiber: 3, heartwood: 5 } },
  { id: 'heartBow', name: 'Heartwood bow', hand: 'ranged', reach: 3, power: 3, does: 'Springs back at once, and shoots farthest at full draw.', forge: 2, cost: { fiber: 4, heartwood: 6 } },
  { id: 'emberSpear', name: 'Ember spear', hand: 'two', reach: 2, power: 5, fights: 'sparkSpear', does: 'Sets moss creatures burning.', forge: 2, cost: { resin: 3, bone: 3 } },
  { id: 'boundStaff', name: 'Silk-bound staff', hand: 'two', reach: 1, power: 2, does: 'Light and springy, for quick blows.', forge: 2, cost: { wood: 4, silk: 3 } },
  { id: 'sporeFlail', name: 'Spore flail', hand: 'two', reach: 1, power: 4, does: 'Every hit bursts a sac over the foes next to it.', forge: 3, cost: { wood: 6, spores: 5, silk: 4 } },
  { id: 'ribLance', name: 'Rib lance', hand: 'two', reach: 2, power: 7, does: 'A giant\'s own rib, long enough to reach a heart.', forge: 4, cost: { bone: 10, resin: 6, silk: 6 } },
  { id: 'antlerStaff', name: 'Antler staff', hand: 'two', reach: 1, power: 3, does: 'Found in a Rootstag. It strikes hard and never splinters.' },
];

/** What the Armorer makes, and what it takes. What each does is in src/camp/items.ts. */
export const ARMOR: { id: string; /** The Strength the Armorer needs. */ strength: number; cost: Cost }[] = [
  { id: 'paddedHide', strength: 4, cost: { fiber: 5 } },
  { id: 'barkPlate', strength: 6, cost: { wood: 5, resin: 2 } },
  { id: 'boneMail', strength: 8, cost: { bone: 4, silk: 3 } },
];

/** What the first three have when a game starts. */
export const START_ARMOR: Record<string, number> = { paddedHide: 1, barkPlate: 1 };
export const START_WEAPONS = ['boneSpear', 'huntingKnife', 'huntingBow', 'gnarledStaff', 'sling'];

/** Its blows and shots, for the attack table. */
export const attacksOf = (w: WeaponDef) => weaponById(w.fights ?? w.id).actions;

export const weaponDef = (id: string): WeaponDef => WEAPONS.find((w) => w.id === id)!;

/** The strongest someone can carry out of these: a two-handed weapon, or one in each hand, which wins a tie. */
export function bestLoad(owned: string[]): WeaponDef[] {
  const best = (hand: WeaponDef['hand']) => WEAPONS.filter((w) => w.hand === hand && owned.includes(w.id)).sort((a, b) => b.power - a.power)[0];
  const pair = [best('melee'), best('ranged')].filter((w) => w !== undefined);
  const two = best('two');
  return two && two.power > loadPower(pair) ? [two] : pair;
}

export const loadPower = (load: WeaponDef[]) => load.reduce((n, w) => n + w.power, 0);

/** Whether a weapon goes in a hand: that hand's own, or a two-handed one. */
export const fits = (w: WeaponDef, hand: 'melee' | 'ranged') => w.hand === hand || w.hand === 'two';
