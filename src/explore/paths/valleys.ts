import { createContext, useContext } from 'react';
import type { Ground } from './land';

// The five kinds of valley. Worlds take turns through them, so the next world always looks and works differently.

export type ValleyKind = 'drowned' | 'moor' | 'forest' | 'bones' | 'steps';
const ORDER: ValleyKind[] = ['forest', 'drowned', 'moor', 'steps', 'bones'];
export const valleyOf = (seed: number): ValleyKind => ORDER[(((seed - 1) % 5) + 5) % 5];

export interface ValleyLook {
  name: string;
  line: string;
  /** The one rule that is different here, in approach A. */
  rule: string;
  ground: Ground[];
  /** Fog, sky top and bottom, far hill, near hill, field. */
  fog: [string, string, string];
  sky: [string, string];
  hills: [string, string, string];
  tint: Partial<Record<Ground, [string, string]>>;
  air: 'mist' | 'rain' | 'dust' | 'wind' | 'silk';
}
export const VALLEYS: Record<ValleyKind, ValleyLook> = {
  forest: {
    name: 'The Old Forest', line: 'Trees older than anyone\u2019s name for them, and fog that never lifts.', rule: 'You see 1 hex less far. Thickets give 2x wood',
    ground: ['wood', 'wood', 'wood', 'wood', 'wood', 'meadow', 'reeds', 'wood', 'rock', 'moor', 'wood', 'meadow'],
    fog: ['#a9b8a2', '#a0b099', '#b2bfaa'], sky: ['#8fae9f', '#dfe3bd'], hills: ['#7d9d80', '#5f8265', '#a7b27a'], tint: { wood: ['#8bab78', '#6c9060'], meadow: ['#c9d39a', '#b4c583'] }, air: 'mist',
  },
  drowned: {
    name: 'The Drowned Valley', line: 'The river gave up on its banks long ago. Everything here has wet feet.', rule: 'Every pool you wade through gives 1 food',
    ground: ['water', 'water', 'water', 'reeds', 'reeds', 'meadow', 'water', 'reeds', 'wood', 'water', 'meadow', 'reeds'],
    fog: ['#a5b8bd', '#9bafb5', '#afc0c3'], sky: ['#7f9fae', '#cfdcd6'], hills: ['#8fb0ad', '#6f9797', '#9fb594'], tint: { water: ['#8fc0c8', '#6fa9b5'], meadow: ['#c3d9ae', '#acc997'], reeds: ['#b9cd96', '#98b57c'] }, air: 'rain',
  },
  moor: {
    name: 'The Red Moor', line: 'Iron in the soil, iron in the water, and beasts with iron in their teeth.', rule: 'Every fight you win gives 2 iron',
    ground: ['moor', 'moor', 'moor', 'moor', 'rock', 'moor', 'meadow', 'rock', 'moor', 'reeds', 'moor', 'meadow'],
    fog: ['#c3a592', '#bb9b88', '#cab09d'], sky: ['#c06f55', '#f2c98f'], hills: ['#b58370', '#94614f', '#c49a72'], tint: { moor: ['#cf9782', '#ba7c69'], meadow: ['#dcc596', '#cdb07c'], rock: ['#bfa090', '#a88877'] }, air: 'dust',
  },
  steps: {
    name: 'The High Steps', line: 'Shelf above shelf of pale stone, and a road somebody cut straight through it.', rule: 'You walk 3 hexes a day, not 2',
    ground: ['rock', 'rock', 'rock', 'rock', 'meadow', 'rock', 'moor', 'rock', 'wood', 'meadow', 'rock', 'meadow'],
    fog: ['#c9c6c0', '#c0bdb7', '#d2cfc9'], sky: ['#86a7cf', '#eef0e6'], hills: ['#b7bac0', '#9a9ca3', '#cfc9b4'], tint: { rock: ['#dcd8cf', '#c5c0b6'], meadow: ['#d5dfb5', '#c3d29c'] }, air: 'wind',
  },
  bones: {
    name: 'The Bone Field', line: 'Giants came here to die. The wind smells of nothing, and carries threads.', rule: 'The wind brings 1 silk every 2 days',
    ground: ['meadow', 'meadow', 'moor', 'meadow', 'rock', 'meadow', 'reeds', 'meadow', 'moor', 'meadow', 'wood', 'meadow'],
    fog: ['#d3cbb7', '#cbc2ab', '#dad3c1'], sky: ['#a797b8', '#f6ead0'], hills: ['#cfc4b0', '#b3a68f', '#e3d8b8'], tint: { meadow: ['#ece5c4', '#ded4a9'], moor: ['#d6c2bf', '#c6adab'] }, air: 'silk',
  },
};
export const ValleyContext = createContext<ValleyKind>('forest');
export const useValley = () => VALLEYS[useContext(ValleyContext)];
