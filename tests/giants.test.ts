import { expect, it } from 'vitest';
import { giants } from '../src/gen/giants';
import { hornedMossback } from '../src/gen/horned';
import { CHAMBER_DEFS } from '../src/corpse/mossback';
import { walkFrom } from '../src/gen/generate';
import { hexKey } from '../src/hex/hex';

for (const name of giants) it(name + ' has connected paths and a protected summit', () => {
  const lower = new Set<string>(), middle = new Set<string>(), crown = new Set<string>();
  for (const seed of [42,10000,...Array.from({length: 20},(_,i) => i)]) {
    const map = hornedMossback(seed, CHAMBER_DEFS, name);
    const mask = map.board.cells.map(c => map.chamberOf.has(hexKey(c.hex)) ? '.' : '#').join('');
    crown.add(mask.slice(0,55*23));
    middle.add(mask.slice(55*30,55*46));
    lower.add(mask.slice(55*55));
    const full = walkFrom(map.mouth, map.board);
    const before = walkFrom(map.mouth, map.sealed!);
    expect(full.size, String(seed)).toBe(map.chamberOf.size);
    for (const c of map.chambers) if (c.at) {
      expect(map.chamberOf.get(hexKey(c.at)),c.id+seed).toBe(c.id);
      expect(before.has(hexKey(c.at)), c.id+seed).toBe(c.id !== 'k');
    }
    for (const f of map.finds) expect(before.has(hexKey(f.hex)), f.id+seed).toBe(f.id !== 'k-amber');
  }
  expect(crown.size).toBe(1);
  expect(middle.size).toBeGreaterThan(15);
  expect(lower.size).toBe(22);
});
