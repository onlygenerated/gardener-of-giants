import { it, expect } from 'vitest';
import { mossbackMap } from '../src/corpse/mossback';
import { walkFrom } from '../src/gen/generate';
import { hexKey } from '../src/hex/hex';
import { TERRAIN } from '../src/board/terrain';
import { arrive } from '../src/corpse/corpse';
import { fightOf, homeOf, leaderTurn, playTurn } from '../src/corpse/dungeon';
import { DEFAULT_LAB, labStart } from '../src/lab/lab';

it('joins every path, keeps the horns stable and seals the neck until victory', () => {
  const first = mossbackMap(1);
  const mask = (map: typeof first) => map.board.cells.map(c => TERRAIN[c.terrain].blocksMove ? c.terrain : '.');
  const initial = mask(first);
  const chests = new Set<string>();
  const routes = new Set<string>();
  for (let seed=1; seed<=60; seed++) {
    const map = mossbackMap(seed);
    const walls = mask(map);
    const head = (cells: string[]) => cells.slice(0,43*24).filter((_, i) => i % 43 < 19 || i < 43*15);
    expect(head(walls)).toEqual(head(initial));
    chests.add(walls.slice(43*26,43*40).join(''));
    routes.add(walls.slice(43*48).join(''));
    const full = walkFrom(map.mouth,map.board);
    const before = walkFrom(map.mouth,map.sealed!);
    expect(full.size, 'connected '+seed).toBe(map.chamberOf.size);
    for (const c of map.chambers) {
      if (c.at) {
        expect(map.chamberOf.get(hexKey(c.at)), c.id+seed).toBe(c.id);
        expect(before.has(hexKey(c.at)), c.id+seed).toBe(c.id!=='k');
      }
    }
    for (const f of map.finds) expect(before.has(hexKey(f.hex)), f.id+seed).toBe(f.id!=='k-amber');
  }
  expect(chests.size).toBe(60);
  expect(routes.size).toBe(60);
});


it('opens the neck when the orchid falls and places amber apart from the lookout', () => {
  const map = mossbackMap(5);
  const start = labStart({ ...DEFAULT_LAB, seed: 5, start: 'a' }, map);
  const dungeon = start.corpse.dungeon!;
  const units = dungeon.units.map(u => homeOf(u.id) === 'j' ? { ...u, alive: false, hp: 0 } : u);
  const lastTurn = { ...start, corpse: { ...start.corpse, dungeon: { ...dungeon, units } } };
  const { inside } = playTurn(lastTurn, leaderTurn(lastTurn, map) ? { type: 'wait' } : undefined, map);
  const amber = map.finds.find(f => f.id === 'k-amber')!;
  const lookout = map.chambers.find(c => c.id === 'k')!.at!;
  const reachable = walkFrom(map.mouth, fightOf(inside.corpse, map).board);
  expect(reachable.has(hexKey(amber.hex))).toBe(true);
  expect(reachable.has(hexKey(lookout))).toBe(true);
  const pickup = arrive(inside, amber.hex, map);
  expect(pickup.inside.corpse.taken).toContain('k-amber');
  expect(arrive(pickup.inside, lookout, map).events).toContainEqual(expect.objectContaining({ kind: 'moment', moment: 'hump' }));
});
