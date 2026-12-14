import type { SpriteId } from '../art/sprites';
import type { colors } from '../theme';

// Ground types. Milestone 1 drew them; milestone 2 gives them the three fight properties below.
// Living terrain (roots, spores, vines) arrives in milestone 4.

export type TerrainId = 'meadow' | 'fern' | 'moss' | 'stone' | 'pool';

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
}

export const TERRAIN: Record<TerrainId, Terrain> = {
  meadow: { id: 'meadow', name: 'Meadow', note: 'Short grass. Easy going.', wash: 'bone', sprite: 'meadow', blocksMove: false, blocksSight: false, cover: false },
  fern: { id: 'fern', name: 'Fern brake', note: 'Waist-high fronds. Cover: shots from afar do half.', wash: 'fern', sprite: 'fern', blocksMove: false, blocksSight: false, cover: true },
  moss: { id: 'moss', name: 'Moss bank', note: 'Soft, damp, faintly warm.', wash: 'moss', sprite: 'moss', blocksMove: false, blocksSight: false, cover: false },
  stone: { id: 'stone', name: 'Boulder', note: 'A lichen-crusted stone. Blocks the way and the view.', wash: 'stone', sprite: 'stone', blocksMove: true, blocksSight: true, cover: false },
  pool: { id: 'pool', name: 'Still pool', note: 'Clear water, oddly warm. Too deep to wade, easy to shoot across.', wash: 'water', sprite: 'pool', blocksMove: true, blocksSight: false, cover: false },
};
