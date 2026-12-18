import { describe, expect, it } from 'vitest';
import { TEST_BOARD, cellAt, createTestBoard, hexIndex, isEdge, terrainOf, withGround, withTerrain } from '../src/board/board';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { lineOfSight } from '../src/fight/sight';
import { hexKey, neighbor, neighbors, type Hex } from '../src/hex/hex';
import { TERRAIN } from '../src/board/terrain';
import { sprites } from '../src/art/sprites';
import { colors } from '../src/theme';

describe('test board', () => {
  it('fills a full disc with known terrain', () => {
    const b = createTestBoard();
    const r = TEST_BOARD.radius;
    expect(b.cells).toHaveLength(3 * r * (r + 1) + 1);
    for (const c of b.cells) expect(TERRAIN[c.terrain]).toBeDefined();
    expect(cellAt(b, { q: 0, r: 0 })).toBeDefined();
    expect(cellAt(b, { q: r + 1, r: 0 })).toBeUndefined();
  });

  it('is the same board for the same seed', () => {
    expect(createTestBoard(7).cells).toEqual(createTestBoard(7).cells);
    expect(createTestBoard(7).cells).not.toEqual(createTestBoard(8).cells);
  });

  it('uses more than one kind of ground', () => {
    const kinds = new Set(createTestBoard().cells.map((c) => c.terrain));
    expect(kinds.size).toBeGreaterThan(2);
  });

  it('draws every terrain with a theme color and an art sprite', () => {
    for (const t of Object.values(TERRAIN)) {
      expect(colors[t.wash]).toMatch(/^#/);
      expect(sprites[t.sprite]).toBeDefined();
    }
  });
});

// Engine step 1: numbered hexes, neighbors worked out once, a change copies only the terrain list.
describe('board state', () => {
  const board = MOSSBACK_MAP.board;

  it('numbers every hex in cell order and finds it again', () => {
    board.cells.forEach((c, i) => {
      expect(hexIndex(board, c.hex)).toBe(i);
      expect(terrainOf(board, c.hex)).toBe(c.terrain);
      expect(cellAt(board, c.hex)).toBe(c);
    });
    expect(hexIndex(board, { q: -50, r: -50 })).toBe(-1);
    expect(terrainOf(board, { q: 999, r: 0 })).toBeUndefined();
  });

  it('works out each hex\'s neighbors and the rim once, as the hex math gives them', () => {
    const { layout } = board;
    board.cells.forEach((c, i) => {
      const expected = neighbors(c.hex).map((n) => hexIndex(board, n));
      expect([...layout.neighbors.slice(i * 6, i * 6 + 6)]).toEqual(expected);
      expect(isEdge(board, c.hex)).toBe(expected.some((n) => n < 0));
    });
  });

  it('copies only the terrain on a change, shares the numbering, and leaves the old board as it was', () => {
    const h = board.cells.find((c) => c.terrain === 'heartFloor')!.hex;
    const next = withTerrain(board, h, 'pollen');
    expect(next).not.toBe(board);
    expect(next.layout).toBe(board.layout);
    expect(terrainOf(next, h)).toBe('pollen');
    expect(terrainOf(board, h)).toBe('heartFloor');
    expect(withGround(board, [[h, 'heartFloor']])).toBe(board);
    expect(next.byKey.get(hexKey(h))!.terrain).toBe('pollen');
  });

  it('keeps sight lines through ground that does not block sight, and works them out again when it does', () => {
    const seeThrough = (bd: typeof board, h: Hex) => !!terrainOf(bd, h) && !TERRAIN[terrainOf(bd, h)!].blocksSight;
    // Three open hexes in a straight line: a, the one between, and b.
    const a = board.cells.map((c) => c.hex).find((h) => seeThrough(board, h) && seeThrough(board, neighbor(h, 1)) && seeThrough(board, neighbor(neighbor(h, 1), 1)))!;
    const mid = neighbor(a, 1);
    const b = neighbor(mid, 1);
    expect(lineOfSight(board, a, b)).toBe(true);
    const drifted = withTerrain(board, mid, 'pollen');
    expect(drifted.sightKey).toBe(board.sightKey);
    expect(lineOfSight(drifted, a, b)).toBe(true);
    const walled = withTerrain(board, mid, 'vines');
    expect(walled.sightKey).not.toBe(board.sightKey);
    expect(lineOfSight(walled, a, b)).toBe(false);
    expect(lineOfSight(board, a, b)).toBe(true);
  });
});
