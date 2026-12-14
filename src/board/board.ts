import { hexDistance, hexKey, hexesInRange, neighbors, type Hex } from '../hex/hex';
import { createRng } from '../rng';
import type { TerrainId } from './terrain';

export interface Cell {
  hex: Hex;
  terrain: TerrainId;
}

export interface Board {
  cells: Cell[];
  byKey: Map<string, Cell>;
}

export function makeBoard(cells: Cell[]): Board {
  return { cells, byKey: new Map(cells.map((c) => [hexKey(c.hex), c])) };
}

export function cellAt(board: Board, h: Hex): Cell | undefined {
  return board.byKey.get(hexKey(h));
}

/** A copy of the board with one hex turned into another terrain (a cut vine). The old board is left as it was. */
export function withTerrain(board: Board, h: Hex, terrain: TerrainId): Board {
  const key = hexKey(h);
  return makeBoard(board.cells.map((c) => (hexKey(c.hex) === key ? { hex: c.hex, terrain } : c)));
}

/** True for a hex on the rim of the board: at least one of its six neighbors is off the board. A squad can retreat from here. */
export function isEdge(board: Board, h: Hex): boolean {
  return !!cellAt(board, h) && neighbors(h).some((n) => !cellAt(board, n));
}

/** Tunables for the milestone 1 test board. */
export const TEST_BOARD = {
  radius: 8,
  seed: 1213,
  /** Patches of fern, moss and water, each spreading this many steps from its center. */
  patches: 14,
  patchReach: [1, 2] as const,
  /** Single boulders scattered over the board. */
  boulders: 9,
};

/**
 * A round test board of meadow with seeded patches of fern, moss and pools and a few boulders.
 * Big enough that it does not fit a phone screen, so scrolling gets exercised.
 */
export function createTestBoard(seed: number = TEST_BOARD.seed, radius: number = TEST_BOARD.radius): Board {
  const rng = createRng(seed);
  const hexes = hexesInRange({ q: 0, r: 0 }, radius);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)];
  const patchKinds: TerrainId[] = ['fern', 'fern', 'moss', 'moss', 'pool'];
  const patches = Array.from({ length: TEST_BOARD.patches }, () => ({
    center: pick(hexes),
    terrain: pick(patchKinds),
    reach: TEST_BOARD.patchReach[0] + Math.floor(rng() * (TEST_BOARD.patchReach[1] - TEST_BOARD.patchReach[0] + 1)),
  }));
  const boulders = new Set(Array.from({ length: TEST_BOARD.boulders }, () => hexKey(pick(hexes))));

  const cells = hexes.map((h): Cell => {
    if (boulders.has(hexKey(h))) return { hex: h, terrain: 'stone' };
    let best: { terrain: TerrainId; d: number } | undefined;
    for (const p of patches) {
      const d = hexDistance(h, p.center);
      if (d <= p.reach && (!best || d < best.d)) best = { terrain: p.terrain, d };
    }
    return { hex: h, terrain: best ? best.terrain : 'meadow' };
  });
  return makeBoard(cells);
}
