import { describe, expect, it } from 'vitest';
import { TEST_BOARD, cellAt, createTestBoard } from '../src/board/board';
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
