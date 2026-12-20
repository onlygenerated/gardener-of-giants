import { describe, expect, it } from 'vitest';
import { floorVariants, type DungeonArt } from '../src/art/terrain';
import { makeBoard, withTerrain } from '../src/board/board';

const route = Array.from({ length: 101 }, (_, r) => ({ q: 0, r }));
const board = makeBoard(route.map((hex) => ({ hex, terrain: 'meadow' })));
const art: DungeonArt = { site: 'garden', seed: 147, entry: route[0], end: route[100] };

describe('decorative floor variants', () => {
  it('keeps each mark in place on an identical layout and after cutting vines', () => {
    const before = withTerrain(board, route[47], 'vines');
    const after = withTerrain(before, route[47], 'cutVines');
    const marks = floorVariants(before, art);
    expect(floorVariants(after, { ...art })).toEqual(marks);
    expect(floorVariants(before, { ...art, seed: 148 })).not.toEqual(marks);
  });

  it('makes vivid details increasingly common while leaving quiet tiles near the end', () => {
    const marks = floorVariants(board, art);
    const vivid = (band: Uint8Array) => band.filter((variant) => variant >= 8).length;
    const start = marks.slice(0, 25);
    const end = marks.slice(-25);
    expect(vivid(start)).toBeLessThan(vivid(end));
    expect(vivid(end)).toBeLessThan(end.length);
  });
});
