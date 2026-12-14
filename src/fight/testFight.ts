import type { TerrainId } from '../board/terrain';
import { hexKey, type Hex } from '../hex/hex';
import { planFoes } from './ai';
import { updateExplored } from './sight';
import { boardFrom, makeUnit, rectangleHexes, type FightState } from './state';

// The milestone 2 test fight: two heroes against two placeholder creatures on a small portrait arena
// with boulders (block moving and sight), ferns (cover) and a pool (blocks moving, not sight).

export const ARENA = { cols: 7, rows: 11 };

/** The hex at column `col` (0 at the left) of row `row` (0 at the top) of the arena. */
export function arenaHex(col: number, row: number): Hex {
  const r = row - Math.floor(ARENA.rows / 2);
  return { q: -Math.floor(ARENA.cols / 2) - Math.floor(r / 2) + col, r };
}

const LAYOUT: [TerrainId, [number, number][]][] = [
  ['stone', [[1, 3], [4, 4], [2, 6], [5, 7], [6, 2]]],
  ['fern', [[0, 5], [1, 5], [3, 2], [4, 2], [3, 7], [4, 7], [0, 8]]],
  ['pool', [[5, 5], [6, 5], [6, 6]]],
  ['moss', [[2, 1], [1, 9], [6, 9], [3, 4]]],
];

export function newTestFight(seed: number = 1): FightState {
  const terrain: Record<string, TerrainId> = {};
  for (const [t, cells] of LAYOUT) for (const [c, r] of cells) terrain[hexKey(arenaHex(c, r))] = t;
  const s: FightState = {
    board: boardFrom(rectangleHexes(ARENA.cols, ARENA.rows), terrain),
    units: [
      makeUnit('hunter', 'hunter', arenaHex(2, 10)),
      makeUnit('brewer', 'brewer', arenaHex(4, 10)),
      makeUnit('thornback', 'thornback', arenaHex(2, 0)),
      makeUnit('spitter', 'spitter', arenaHex(5, 0)),
    ],
    round: 1,
    phase: 'plan',
    rng: seed >>> 0,
    explored: [],
  };
  updateExplored(s);
  planFoes(s);
  return s;
}
