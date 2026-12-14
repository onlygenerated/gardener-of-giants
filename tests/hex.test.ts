import { describe, expect, it } from 'vitest';
import {
  DIRECTIONS,
  boardBounds,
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

  it('keeps phone hexes at least 44 px wide', () => {
    expect(hexFootprint(board.hexSizePhone).width).toBeGreaterThanOrEqual(44);
  });

  it('bounds a single hex by its footprint', () => {
    const b = boardBounds([{ q: 0, r: 0 }], 10);
    expect(b.maxX - b.minX).toBeCloseTo(hexFootprint(10).width);
    expect(b.maxY - b.minY).toBeCloseTo(20);
  });
});
