import type { SpriteId } from '../art/sprites';
import type { colors } from '../theme';

// Placeholder ground types for the milestone 1 test board. Real terrain rules (roots, spores, vines)
// arrive in milestone 4; these only give the board something to draw and the tap something to report.

export type TerrainId = 'meadow' | 'fern' | 'moss' | 'stone' | 'pool';

export interface Terrain {
  id: TerrainId;
  name: string;
  /** One line for the details view. */
  note: string;
  wash: keyof typeof colors;
  sprite: SpriteId;
}

export const TERRAIN: Record<TerrainId, Terrain> = {
  meadow: { id: 'meadow', name: 'Meadow', note: 'Short grass. Easy going.', wash: 'bone', sprite: 'meadow' },
  fern: { id: 'fern', name: 'Fern brake', note: 'Waist-high fronds.', wash: 'fern', sprite: 'fern' },
  moss: { id: 'moss', name: 'Moss bank', note: 'Soft, damp, faintly warm.', wash: 'moss', sprite: 'moss' },
  stone: { id: 'stone', name: 'Boulder', note: 'A lichen-crusted stone.', wash: 'stone', sprite: 'stone' },
  pool: { id: 'pool', name: 'Still pool', note: 'Clear water, oddly warm.', wash: 'water', sprite: 'pool' },
};
