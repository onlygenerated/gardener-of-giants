import { describe, expect, it } from 'vitest';
import { worldOf } from '../../econ/world';
import { giantSpot, follow, newRun, weakLine, weakOf, RUN, type RunEcon } from './giant';
import { giveRole, roleFor } from './roles';
import { rest } from './rules';

// Rules behind the fixes from the second full run's playtest notes.

/** A run with a Trader who can order, and everyone fed. */
const trading = (): RunEcon => {
  const s = newRun(3);
  return { ...s, people: s.people.map((x, i) => (i ? x : { ...x, job: 'trader' as const, attributes: { ...x.attributes, wits: 10 } })) };
};
const day = (s: RunEcon) => follow(rest({ ...s, stores: { ...s.stores, food: 50 } }, 1));

describe('after a visitor leaves', () => {
  it('asks a Trader who can order what the next one should bring', () => {
    let s = trading();
    for (let i = 0; i < 20 && !s.visitor; i++) s = day(s);
    expect(s.visitor).toBeTruthy();
    expect(s.run.askOrder).toBeFalsy();
    for (let i = 0; i < 20 && s.visitor; i++) s = day(s);
    expect(s.run.askOrder).toBe(true);
  });
});

describe('the living giant on the map', () => {
  it('has no place until camp hears of it, and then wakes where it lay', () => {
    const before = newRun(3);
    expect(giantSpot(before)).toBeUndefined();
    let s = before;
    for (let i = 0; i < RUN.wakeDay; i++) s = day(s);
    expect(s.run.news.some((n) => n.map)).toBe(true);
    expect(s.run.path[0]).toBe(s.run.lair);
    const id = worldOf(s.seed).places.find((p) => p.at === s.run.lair)!.id;
    expect(s.run.trampled.filter((x) => x === id)).toHaveLength(1);
  });
});

describe('the weakness, in words', () => {
  it('says what it counts now and what one more would make it, with no multiple under 1', () => {
    let s = newRun(3);
    const { id, name } = roleFor(weakOf(s.seed));
    expect(weakLine(s)).toContain(`do 2x to this giant. 1 ${name} would make it 2.75x.`);
    s = giveRole(s, s.people[0].id, id);
    expect(weakLine(s)).toContain(`do 2.75x to this giant with 1 ${name}. 2 would make it 3.5x.`);
  });
});
