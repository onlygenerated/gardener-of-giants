import { describe, expect, it } from 'vitest';
import {
  DIRECTIONS,
  boardBounds,
  directionAt,
  hexDistance,
  hexFootprint,
  hexKey,
  hexToPixel,
  hexesInRange,
  neighbor,
  neighbors,
  parseHexKey,
  pixelToHex,
} from '../src/hex/hex';
import { board } from '../src/theme';
import { rectangleHexes } from '../src/fight/state';

describe('hex grid', () => {
  it('has six distinct neighbors, each one step away', () => {
    const h = { q: 2, r: -1 };
    const ns = neighbors(h);
    expect(new Set(ns.map(hexKey)).size).toBe(6);
    for (const n of ns) expect(hexDistance(h, n)).toBe(1);
  });

  it('wraps direction numbers', () => {
    expect(neighbor({ q: 0, r: 0 }, 6)).toEqual(DIRECTIONS[0]);
    expect(neighbor({ q: 0, r: 0 }, -1)).toEqual(DIRECTIONS[5]);
  });

  it('measures distance along the grid', () => {
    expect(hexDistance({ q: 0, r: 0 }, { q: 3, r: -1 })).toBe(3);
    expect(hexDistance({ q: -2, r: 2 }, { q: 2, r: -2 })).toBe(4);
  });

  it('builds a disc of 3r(r+1)+1 hexes', () => {
    for (const r of [0, 1, 3, 8]) {
      const disc = hexesInRange({ q: 0, r: 0 }, r);
      expect(disc).toHaveLength(3 * r * (r + 1) + 1);
      expect(new Set(disc.map(hexKey)).size).toBe(disc.length);
      for (const h of disc) expect(hexDistance(h, { q: 0, r: 0 })).toBeLessThanOrEqual(r);
    }
  });

  it('round-trips keys', () => {
    expect(parseHexKey(hexKey({ q: -3, r: 7 }))).toEqual({ q: -3, r: 7 });
  });

  it('finds the hex under every hex center and near its edges', () => {
    const size = 27;
    for (const h of hexesInRange({ q: 0, r: 0 }, 6)) {
      const c = hexToPixel(h, size);
      expect(pixelToHex(c, size)).toEqual(h);
      // Points well inside the hex, toward each corner, still land on it.
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 90);
        const p = { x: c.x + Math.cos(a) * size * 0.8, y: c.y + Math.sin(a) * size * 0.8 };
        expect(pixelToHex(p, size)).toEqual(h);
      }
    }
  });

  it('picks the neighbor just across a shared edge', () => {
    const size = 30;
    const a = hexToPixel({ q: 0, r: 0 }, size);
    const b = hexToPixel({ q: 1, r: 0 }, size);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    expect(pixelToHex({ x: mid.x - 1, y: mid.y }, size)).toEqual({ q: 0, r: 0 });
    expect(pixelToHex({ x: mid.x + 1, y: mid.y }, size)).toEqual({ q: 1, r: 0 });
  });

  it('never returns negative zero', () => {
    const h = pixelToHex({ x: -0.1, y: -0.1 }, 27);
    expect(Object.is(h.q, -0)).toBe(false);
    expect(Object.is(h.r, -0)).toBe(false);
  });

  it('keeps phone hexes at least 44 px across both ways', () => {
    const f = hexFootprint(board.hexSizePhone);
    expect(Math.min(f.width, f.height)).toBeGreaterThanOrEqual(44);
  });

  it('bounds a single hex by its footprint', () => {
    const b = boardBounds([{ q: 0, r: 0 }], 10);
    expect(b.maxX - b.minX).toBeCloseTo(20);
    expect(b.maxY - b.minY).toBeCloseTo(hexFootprint(10).height);
  });
});

describe('flat-top hexes (Dec 18)', () => {
  it('stacks a column straight up and down: north and south are the same x', () => {
    const c = hexToPixel({ q: 2, r: -1 }, 10);
    const south = hexToPixel(neighbor({ q: 2, r: -1 }, 1), 10);
    const north = hexToPixel(neighbor({ q: 2, r: -1 }, 4), 10);
    expect(south.x).toBeCloseTo(c.x);
    expect(north.x).toBeCloseTo(c.x);
    expect(south.y).toBeGreaterThan(c.y);
    expect(north.y).toBeLessThan(c.y);
  });

  it('names the direction nearest an angle, so arcs and lines point the right way', () => {
    for (let d = 0; d < 6; d++) {
      const p = hexToPixel(DIRECTIONS[d], 1);
      const a = Math.atan2(p.y, p.x);
      expect(directionAt(a)).toBe(d);
      expect(directionAt(a + 0.4)).toBe(d);
      expect(directionAt(a - 0.4)).toBe(d);
    }
  });

  it('lays a rectangle out as straight columns, odd columns half a hex lower, listed row by row', () => {
    const cols = 5;
    const rows = 4;
    const hexes = rectangleHexes(cols, rows);
    expect(new Set(hexes.map(hexKey)).size).toBe(cols * rows);
    const at = (c: number, w: number) => hexToPixel(hexes[w * cols + c], 10);
    const height = hexFootprint(10).height;
    for (let c = 0; c < cols; c++) {
      for (let w = 1; w < rows; w++) {
        expect(at(c, w).x).toBeCloseTo(at(c, 0).x);
        expect(at(c, w).y - at(c, w - 1).y).toBeCloseTo(height);
      }
      if (c > 0) expect(at(c, 0).y - at(c - 1, 0).y).toBeCloseTo(c % 2 ? height / 2 : -height / 2);
    }
  });
});
