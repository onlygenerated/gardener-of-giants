import { expect, it } from 'vitest';
import { clearedPlaces, dayOf } from './rules';
import { playAhead } from './ahead';
import { aheadBlock, daysToCamp, giantHex, inSight, isAwake, openRun } from './giant';
import { read, write } from './store';

it('plays a new game on to a giant on explored ground, with camp still standing', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const from = openRun(seed);
    expect(aheadBlock(from)).toBeNull();
    const s = playAhead(from)!;
    expect(s, `map ${seed}`).not.toBeNull();
    expect([isAwake(s), s.run.arrived, s.run.over, s.explored[giantHex(s)]]).toEqual([true, false, null, 1]);
    expect(daysToCamp(s)).toBeGreaterThan(0);
    expect(clearedPlaces(s).length).toBeGreaterThan(3);
    expect([s.unread.length, s.run.news.length, 'memory' in s]).toEqual([0, 0, false]);
    expect(aheadBlock(s)).toMatch(/already on your map/);
    expect(inSight(read(write({ s, orders: {} as never, told: [] }))!.s)).toBe(true);
  }
}, 30_000);

it('goes on from the game as it is, not from a new one', () => {
  const s = playAhead({ ...openRun(4), turn: 2000 })!;
  expect(s.seed).toBe(4);
  expect(dayOf(s)).toBeGreaterThan(11);
});
