import type { SpriteId } from '../art/sprites';
import { LIVING } from '../fight/rules';
import type { colors } from '../theme';

// Ground types. Milestone 1 drew them; milestone 2 gave them the three fight properties below, and
// milestone 4 added living terrain: roots that slow, spore patches that hurt, and vines that block sight
// and can be cut. The numbers behind the living ones are in LIVING (rules.ts).

export type TerrainId =
  | 'meadow'
  | 'fern'
  | 'moss'
  | 'stone'
  | 'pool'
  | 'roots'
  | 'spores'
  | 'vines'
  | 'cutVines'
  // The heart hollow (milestone 10): drifting pollen over the beating floor.
  | 'pollen'
  // Overland battle rooms (milestone 15): the mud and high grass modifiers lay these down.
  | 'mud'
  | 'grass'
  // Inside a corpse (milestone 8): walls of growth, rib and flesh, and the floors deeper in.
  | 'thicket'
  | 'rib'
  | 'flesh'
  | 'vein'
  | 'heartFloor';

export interface Terrain {
  id: TerrainId;
  name: string;
  /** One line for the details view. */
  note: string;
  wash: keyof typeof colors;
  sprite: SpriteId;
  /** Units cannot stand on or move through it. */
  blocksMove: boolean;
  /** Sight lines, shots and spit stop at it. */
  blocksSight: boolean;
  /** A unit standing here is in cover: ranged hits from farther than one hex do less damage. */
  cover: boolean;
  /** Extra ticks a move pays for entering this hex (roots). */
  drag?: number;
  /** Damage a unit takes for standing here as a round ends (spore patches). */
  hurts?: number;
  /** A creature that hides in undergrowth cannot be seen from afar while it stands here (vines, moss). */
  hides?: boolean;
  /** A Cut turns this hex into the terrain named here. */
  cutInto?: TerrainId;
}

/** Terrain that is part of the living terrain milestone: the three kinds a fight has to reckon with. */
export const LIVING_TERRAIN: TerrainId[] = ['roots', 'spores', 'vines'];

export const TERRAIN: Record<TerrainId, Terrain> = {
  meadow: { id: 'meadow', name: 'Meadow', note: 'Short grass. Easy going.', wash: 'bone', sprite: 'meadow', blocksMove: false, blocksSight: false, cover: false },
  fern: { id: 'fern', name: 'Fern brake', note: 'Waist-high fronds. Cover: shots from afar do half.', wash: 'fern', sprite: 'fern', blocksMove: false, blocksSight: false, cover: true },
  moss: { id: 'moss', name: 'Moss bank', note: 'Soft, damp, faintly warm. A moss lynx can lie unseen in it.', wash: 'moss', sprite: 'moss', blocksMove: false, blocksSight: false, cover: false, hides: true },
  stone: { id: 'stone', name: 'Boulder', note: 'A lichen-crusted stone. Blocks the way and the view.', wash: 'stone', sprite: 'stone', blocksMove: true, blocksSight: true, cover: false },
  pool: { id: 'pool', name: 'Still pool', note: 'Clear water, oddly warm. Too deep to wade, easy to shoot across.', wash: 'water', sprite: 'pool', blocksMove: true, blocksSight: false, cover: false },
  roots: { id: 'roots', name: 'Grasping roots', note: `Knotted roots that drag at your feet. Stepping in costs ${LIVING.rootDrag} extra ticks, for anyone.`, wash: 'root', sprite: 'roots', blocksMove: false, blocksSight: false, cover: false, drag: LIVING.rootDrag },
  spores: { id: 'spores', name: 'Spore patch', note: `A drifting cloud over the ground. Anyone standing in it as the round ends takes ${LIVING.sporeDamage}. Puffcaps are unharmed.`, wash: 'spore', sprite: 'spores', blocksMove: false, blocksSight: false, cover: false, hurts: LIVING.sporeDamage },
  vines: { id: 'vines', name: 'Hanging vines', note: 'A thick curtain. Blocks sight and shots, and a vine snake can hide in it. A hero next to it can Cut it down.', wash: 'vine', sprite: 'vines', blocksMove: false, blocksSight: true, cover: false, hides: true, cutInto: 'cutVines' },
  thicket: { id: 'thicket', name: 'Dense growth', note: 'Trunks, roots and leaves packed too tight to pass or see through.', wash: 'thicket', sprite: 'thicket', blocksMove: true, blocksSight: true, cover: false },
  rib: { id: 'rib', name: 'Rib ridge', note: 'A long curved ridge under the moss, smooth and hard. Too steep to climb, too high to see over.', wash: 'boneDeep', sprite: 'rib', blocksMove: true, blocksSight: true, cover: false },
  flesh: { id: 'flesh', name: 'Glistening wall', note: 'Wet, warm and faintly ridged, like the inside of something. No way through.', wash: 'flesh', sprite: 'flesh', blocksMove: true, blocksSight: true, cover: false },
  vein: { id: 'vein', name: 'Vein tunnel floor', note: 'Slick and ridged, and it narrows the deeper it goes.', wash: 'veinFloor', sprite: 'vein', blocksMove: false, blocksSight: false, cover: false },
  heartFloor: { id: 'heartFloor', name: 'Beating floor', note: 'The ground rises and falls under your feet in a slow, steady beat.', wash: 'heart', sprite: 'heartFloor', blocksMove: false, blocksSight: false, cover: false },
  pollen: { id: 'pollen', name: 'Pollen cloud', note: `Pale pollen drifting over the beating floor. Anyone standing in it as the round ends takes ${LIVING.pollenDamage}. It drifts a hex along the wind each round.`, wash: 'pollen', sprite: 'pollen', blocksMove: false, blocksSight: false, cover: false, hurts: LIVING.pollenDamage },
  mud: { id: 'mud', name: 'Mud', note: `Churned, sucking mud. Stepping in costs ${LIVING.mudDrag} extra ticks, for anyone.`, wash: 'mud', sprite: 'mud', blocksMove: false, blocksSight: false, cover: false, drag: LIVING.mudDrag },
  grass: { id: 'grass', name: 'High grass', note: 'Grass taller than a deer. Cover: shots from afar do half, for heroes and beasts alike.', wash: 'grass', sprite: 'grass', blocksMove: false, blocksSight: false, cover: true, hides: true },
  cutVines: { id: 'cutVines', name: 'Cut vines', note: 'Limp, hacked-down vines. Open ground now.', wash: 'fern', sprite: 'cutVines', blocksMove: false, blocksSight: false, cover: false },
};
