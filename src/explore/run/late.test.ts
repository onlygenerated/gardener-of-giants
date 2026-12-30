import { describe, expect, it } from 'vitest';
import { hidesMore } from '../../econ/depths';
import { hexOf, worldOf } from '../../econ/world';
import { hexDistance } from '../../hex/hex';
import { DEFENSES, defenseDef } from './defenses';
import { RUN, canDefend, defend, defensesOf, follow, giantHex, isAwake, newRun, toldNews, type RunEcon } from './giant';
import { newEcon, rest, route } from './rules';

const day = (s: RunEcon) => {
  let next = follow(rest({ ...s, stores: { ...s.stores, food: 50 } }, 1));
  while (next.run.news.length) next = toldNews(next);
  return next;
};
/** The giant has just stood up. */
const awake = (seed: number) => {
  let s = newRun(seed);
  while (!isAwake(s)) s = day(s);
  return s;
};
const quarries = (seed: number) => worldOf(seed).places.filter((p) => p.spot === 'quarry');

describe('iron late in a run', () => {
  it('lies under one of the two nearest quarries, and the game keeps its own draw', () => {
    const near = (s: RunEcon | ReturnType<typeof newEcon>) => quarries(s.seed).slice(0, 2).some((p) => hidesMore(s, p));
    const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
    expect(seeds.every((n) => near(newRun(n)))).toBe(true);
    expect(seeds.every((n) => near(newEcon(n)))).toBe(false);
  });
  it('is opened off the giant\'s way, where the squad can walk, when the giant wakes and camp has no mine', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const s = awake(seed);
      const p = worldOf(seed).places[s.run.split!];
      expect(p.spot).toBe('quarry');
      expect(s.depths[p.id]).toMatchObject({ found: 2, waiting: true });
      expect(route(s, p.at)).not.toBeNull();
      expect(s.run.path.every((h) => hexDistance(hexOf(h), hexOf(p.at)) > RUN.tramples)).toBe(true);
    }
  });
  it('is left as it is when camp has a mine that the giant misses, and told of once', () => {
    let s = newRun(3);
    // The one that would have been opened, found before.
    const id = awake(3).run.split!;
    s = { ...s, holdings: { [id]: { worked: {} } }, depths: { [id]: { found: 2, waiting: true, focus: 'guard', explored: 0, infested: 0, lost: 0 } } };
    while (!isAwake(s)) s = follow(rest({ ...s, stores: { ...s.stores, food: 50 } }, 1));
    expect(s.run.split).toBe(-1);
    expect(s.run.news.some((n) => n.place !== undefined)).toBe(false);
    expect(s.depths[id].found).toBe(2);
  });
});

describe('outpost defenses', () => {
  const rich = (s: RunEcon): RunEcon => ({ ...s, stores: { ...s.stores, wood: 60, stone: 60, fiber: 60, iron: 60, heartwood: 60, silk: 40 } });
  /** An outpost this many hexes from the giant, which stands still. */
  const beside = (far: number) => {
    const s = rich(awake(3));
    const at = worldOf(3).places.find((p) => hexDistance(hexOf(p.at), hexOf(giantHex(s))) === far)?.at ?? -1;
    const here = giantHex(s);
    return { s: { ...s, outposts: [at], run: { ...s.run, kind: 'mossback' as const, path: Array(4000).fill(here) } } as RunEcon, at };
  };
  const spotAt = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i).map(beside).find((x) => x.at >= 0)!;

  it('need the giant to be known of, room and what they cost, but not the squad', () => {
    const { s, at } = spotAt(2, RUN.reach);
    expect(s.at).not.toBe(at);
    const one = defend(s, 'jaws', at);
    expect(one.stores.iron).toBe(60 - defenseDef('jaws').cost.iron!);
    expect(canDefend(defend(one, 'horn', at), 'stakes', at)).toBe(false);
    expect(canDefend({ ...s, stores: { ...s.stores, iron: 0 } }, 'jaws', at)).toBe(false);
    expect(canDefend({ ...newRun(3), outposts: [at], stores: s.stores }, 'jaws', at)).toBe(false);
  });
  it('work every day it is in reach once they stand, with nobody there', () => {
    const { s, at } = spotAt(2, RUN.reach);
    let t = defend(defend(s, 'stakes', at), 'horn', at);
    for (let i = 0; i < 2; i++) t = day(t);
    expect(t.run.health).toBe(RUN.health);
    t = day(t);
    expect(t.run.health).toBe(RUN.health - defenseDef('stakes').harm!);
    expect(t.run.calm).toBe(defenseDef('horn').calm);
    t = day(t);
    expect(t.run.held).toEqual({ harm: 2 * defenseDef('stakes').harm!, calm: 2 * defenseDef('horn').calm!, silk: 0 });
  });
  it('gather silk, and do nothing out of reach', () => {
    const { s, at } = spotAt(2, RUN.reach);
    let t = day(defend(s, 'comb', at));
    t = day(t);
    expect(t.stores.silk).toBe(s.stores.silk + defenseDef('comb').silk!);
    const far = spotAt(RUN.reach + 1, 20);
    let u = defend(far.s, 'stakes', far.at);
    for (let i = 0; i < 4; i++) u = day(u);
    expect(u.run.health).toBe(RUN.health);
  });
  it('are gone when the giant walks over the outpost, and can finish it', () => {
    const { s, at } = spotAt(2, RUN.reach);
    const over = { ...defend(s, 'stakes', at), run: { ...defend(s, 'stakes', at).run, path: Array(400).fill(at) } };
    expect(defensesOf(day(over))).toEqual([]);
    let t = defend(s, 'stakes', at);
    t = { ...t, run: { ...t.run, health: 200 } };
    for (let i = 0; i < 3; i++) t = follow(rest({ ...t, stores: { ...t.stores, food: 50 } }, 1));
    expect(t.run.over).toMatchObject({ won: true, how: 'down', camp: false, outposts: true });
  });
  it('each cost something else, so there is one for whatever camp has', () => {
    const main = DEFENSES.map((d) => Object.entries(d.cost).sort((a, b) => b[1] - a[1])[0][0]);
    expect(new Set(main.slice(0, 4)).size).toBe(4);
  });
});
