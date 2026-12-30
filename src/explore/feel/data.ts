// Every tunable number and word for the feel sandbox.

export type FoeKind = 'beetle' | 'moth' | 'heron' | 'mole' | 'hare' | 'toad';
export type HeroKind = 'finch' | 'sage' | 'bramble';
export type AreaKind = 'orchard' | 'reeds' | 'quarry' | 'stream' | 'thicket' | 'ruins' | 'meadow' | 'hollow';

export const FIGHT = {
  radius: 4,
  /** Creatures on the board at once. The rest wait and come in one at a time as others fall. */
  atOnce: 3,
  /** Health each person gets back when a waiting creature comes in: a breath between waves. */
  breath: 3,
  heroMove: 3,
  heroHealth: 12,
  /** Damage each round from poison and from burning, and how long burning lasts. */
  poisonDamage: 1,
  burnDamage: 2,
  burnRounds: 2,
  fireStep: 1,
  fireRounds: 3,
  gasRounds: 3,
  /** Chance each round that fire jumps to a dry grass hex next to it. */
  spread: 0.3,
  /** Fire touching gas: damage to everyone standing in that gas. */
  gasBlast: 3,
  wallSlam: 2,
};

export interface Act {
  id: string;
  name: string;
  line: string;
  icon: 'bow' | 'flame' | 'dart' | 'pot' | 'club' | 'sweep';
  range: number;
  damage: number;
  poison?: number;
  fire?: number;
  push?: number;
  around?: boolean;
  /** Can be aimed at open ground. */
  ground?: boolean;
  /** Rounds before it can be used again. */
  rest?: number;
}

export const HEROES: Record<HeroKind, { name: string; coat: string; mark: string; acts: [Act, Act] }> = {
  finch: {
    name: 'Finch',
    coat: '#b5673a',
    mark: '#f2c14e',
    acts: [
      { id: 'bow', name: 'Shoot', line: 'An arrow', icon: 'bow', range: 5, damage: 3 },
      { id: 'firearrow', name: 'Fire arrow', line: 'Lights one hex', icon: 'flame', range: 5, damage: 1, fire: 0, ground: true, rest: 2 },
    ],
  },
  sage: {
    name: 'Sage',
    coat: '#5f7d4f',
    mark: '#c9e07a',
    acts: [
      { id: 'dart', name: 'Poison dart', line: 'Adds 3 poison', icon: 'dart', range: 4, damage: 1, poison: 3 },
      { id: 'pot', name: 'Fire pot', line: 'Lights 7 hexes', icon: 'pot', range: 4, damage: 1, fire: 1, ground: true, rest: 3 },
    ],
  },
  bramble: {
    name: 'Bramble',
    coat: '#4f7f8c',
    mark: '#ff9d6b',
    acts: [
      { id: 'club', name: 'Club', line: 'Knocks back 1 hex', icon: 'club', range: 1, damage: 4, push: 1 },
      { id: 'sweep', name: 'Sweep', line: 'Hits all around', icon: 'sweep', range: 1, damage: 3, push: 1, around: true, rest: 2 },
    ],
  },
};
export const HERO_KINDS: HeroKind[] = ['finch', 'sage', 'bramble'];

export interface FoeInfo {
  name: string;
  health: number;
  does: string;
  beat: string;
  glyph: string;
}

export const FOES: Record<FoeKind, FoeInfo> = {
  beetle: {
    name: 'Latchhorn',
    health: 14,
    does: 'Its shell stops all but 1 damage from the front. It grabs whoever it reaches and squeezes.',
    beat: 'Hit it from behind, burn or poison it. Knocking it back frees whoever it holds.',
    glyph: '#f0a52c',
  },
  moth: {
    name: 'Duskwing',
    health: 11,
    does: 'Marks a straight line, then flies it, leaving poison dust on every hex it crosses.',
    beat: 'Step off its line. It cannot resist a flame: light one near it and it flies in. Dust explodes when lit.',
    glyph: '#ff6a9a',
  },
  heron: {
    name: 'Stiltlance',
    health: 11,
    does: 'Keeps its distance, marks a line of 4 hexes, then spears everyone on it a round later.',
    beat: 'Step off the red line. Stand next to it and it has to hop away instead. Fire on the ground cannot reach it.',
    glyph: '#58d6c9',
  },
  mole: {
    name: 'Underfang',
    health: 11,
    does: 'Digs where nothing can reach it, then bursts up under the marked hex.',
    beat: 'Move off the mark. If it comes up under nobody it is dazed and takes double damage. It cannot come up in water.',
    glyph: '#ff7a45',
  },
  hare: {
    name: 'Echo hare',
    health: 13,
    does: 'Takes every step you take, the opposite way. Throws back whatever last hurt it.',
    beat: 'Walk so that it walks into fire. Poison and fire hurt it without giving it anything to throw.',
    glyph: '#b48cff',
  },
  toad: {
    name: 'Bogdrum',
    health: 14,
    does: 'Pulls people in with its tongue. Each blow swells it, and at 3 it bursts and fills 2 hexes around with poison.',
    beat: 'Poison and burning never swell it. Or swell it next to its friends and step back.',
    glyph: '#c6e24a',
  },
};
export const FOE_KINDS = Object.keys(FOES) as FoeKind[];

export interface AreaLook {
  a: string;
  b: string;
  grass: string;
  blade: string;
  rock: string;
  rockTop: string;
  water: string;
  side: string;
  back: string;
  grassShare: number;
  rockShare: number;
  waterShare: number;
}

export const AREAS: Record<AreaKind, AreaLook> = {
  orchard: { a: '#ddd2a6', b: '#d3c897', grass: '#b9c47e', blade: '#74893f', rock: '#7a6a4c', rockTop: '#a4bd63', water: '#8fbcb8', side: '#8c7850', back: '#c4bd8c', grassShare: 0.3, rockShare: 0.07, waterShare: 0.03 },
  reeds: { a: '#cfcfa4', b: '#c4c698', grass: '#c9b964', blade: '#8f7c2f', rock: '#6f6a52', rockTop: '#9a946f', water: '#7fb3b3', side: '#77714b', back: '#a9b38b', grassShare: 0.24, rockShare: 0.04, waterShare: 0.16 },
  quarry: { a: '#d8cdb8', b: '#cdc1aa', grass: '#bcb88b', blade: '#7f7c4c', rock: '#857c6e', rockTop: '#bdb3a0', water: '#8fb0b5', side: '#86796a', back: '#b8ad99', grassShare: 0.08, rockShare: 0.15, waterShare: 0.02 },
  stream: { a: '#d6d7b4', b: '#cacda6', grass: '#aac389', blade: '#5f8a55', rock: '#74776a', rockTop: '#a9ad9c', water: '#6fb0bd', side: '#74805d', back: '#a5bba0', grassShare: 0.16, rockShare: 0.05, waterShare: 0.2 },
  thicket: { a: '#b7bd8d', b: '#abb282', grass: '#8fae6a', blade: '#476a37', rock: '#4c4a35', rockTop: '#5f8550', water: '#6f9f97', side: '#565b3a', back: '#7f9165', grassShare: 0.36, rockShare: 0.11, waterShare: 0.02 },
  ruins: { a: '#d6c6bd', b: '#cab8b0', grass: '#b0b28d', blade: '#6f7550', rock: '#8a7280', rockTop: '#c3a9b2', water: '#8aa6bd', side: '#7c6670', back: '#ad9da0', grassShare: 0.12, rockShare: 0.12, waterShare: 0.05 },
  meadow: { a: '#e3cf9f', b: '#d9c391', grass: '#d3c060', blade: '#9a7f28', rock: '#8a6f50', rockTop: '#b59a75', water: '#90b9b0', side: '#95794f', back: '#cdb880', grassShare: 0.32, rockShare: 0.04, waterShare: 0.07 },
  hollow: { a: '#7f8f8c', b: '#73847f', grass: '#4fa07c', blade: '#1c6b52', rock: '#3c3f55', rockTop: '#7a6fb0', water: '#3aa0b8', side: '#33403f', back: '#3f5554', grassShare: 0.2, rockShare: 0.08, waterShare: 0.08 },
};
