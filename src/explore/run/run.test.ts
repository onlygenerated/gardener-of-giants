import { describe, expect, it } from 'vitest';
import { turn, walkTo } from '../../../tests/econBot';
import { worldOf } from '../../econ/world';
import { playRun, type Style } from './bot';
import { FIGHT, strike, type Foe } from './fight';
import { RUN, buildMachine, plans, daysToCamp, foeOf, hintOf, weakOf, weakTimes, doStrike, endTry, follow, isAwake, isHushed, newRun, setHold, setRow, startPart, startTry, stopLine, toldNews, type RunEcon } from './giant';
import { ECON } from '../../econ/data';
import { beds, newEcon, nextLevel } from './rules';
import { INVENTED, P, PARTS, WAYS, offered, type PartId } from './parts';
import { giveRole, lineRate, onRole, speedOf } from './roles';
import { rest } from './rules';
import { read, write } from './store';

const walker = { turn, walkTo };
const foe: Foe = { health: 1000, most: 1000, calm: 0, need: 1000, poison: 0, nature: null, weak: null };
const waited = (days: number, seed = 3) => {
  let s = newRun(seed);
  for (let i = 0; i < days; i++) s = follow(rest(s, 1));
  return s;
};
/** The giant stands at camp. */
const arrived = (seed = 3): RunEcon => {
  let s = waited(RUN.wakeDay, seed);
  while (!s.run.arrived && !s.run.over) s = follow(rest({ ...s, stores: { ...s.stores, food: 50 } }, 1));
  while (s.run.news.length) s = toldNews(s);
  return s;
};

describe('the parts', () => {
  it('are 24, with 8 on each map and some of every way', () => {
    expect(PARTS).toHaveLength(24);
    for (let seed = 1; seed < 60; seed++) {
      const here = offered(seed);
      expect(new Set(here).size).toBe(8);
      expect(here.filter((id) => (INVENTED as PartId[]).includes(id))).toEqual([]);
      for (const way of WAYS) expect(PARTS.some((p) => p.way === way && here.includes(p.id))).toBe(true);
    }
  });
  it('set each other off from left to right', () => {
    const one = (parts: ('point' | 'borer' | 'echo')[], bond = 1) => strike(foe, [{ who: 'a', parts, bond }], 0).harm;
    expect(one(['borer', 'point'])).toBe(P.borer + P.point + P.borerAdds);
    expect(one(['point', 'borer'])).toBe(P.point + P.borer);
    expect(one(['point', 'echo'])).toBe(P.point * 2);
    expect(one(['point', 'point'], FIGHT.friend)).toBe(Math.round(P.point * FIGHT.friend) * 2);
  });
  it('count double against a weakness, and plain weapons barely scratch', () => {
    expect(strike({ ...foe, weak: 'machine' }, [{ machine: 'ballista' }], 0).harm).toBe(P.ballista * 2);
    expect(strike(foe, [{ who: 'a', parts: [null, null], bond: 1 }], 0).harm).toBe(FIGHT.scratch * 2);
  });
});

describe('the machines camp thinks up', () => {
  it('need no plan once the giant is known of, and take iron or heartwood', () => {
    const before = newRun(3);
    expect(plans(before)).toEqual([]);
    const known = { ...before, run: { ...before.run, named: 0 }, stores: { ...before.stores, wood: 20, iron: 20, heartwood: 20 }, at: worldOf(3).camp };
    expect(plans(known)).toEqual(INVENTED);
    expect(INVENTED.every((id) => RUN.machine[id].cost.iron || RUN.machine[id].cost.heartwood)).toBe(true);
    const built = buildMachine(known, 'ram');
    expect(built.run.machines).toHaveLength(1);
    expect(built.stores.iron).toBe(20 - RUN.machine.ram.cost.iron!);
  });
  it('hit, poison and calm, and a loom adds to silk parts after it', () => {
    expect(strike(foe, [{ machine: 'ram' }], 0).harm).toBe(P.ram);
    expect(strike(foe, [{ machine: 'pot' }], 0).harm).toBe(P.pot);
    expect(strike(foe, [{ machine: 'gong' }], 0).calm).toBe(P.gong);
    expect(strike(foe, [{ machine: 'loom' }, { who: 'a', parts: ['cord', null], bond: 1 }], 0).calm).toBe(P.cord + P.loom);
  });
});

describe('the giant', () => {
  it('wakes on day 25 at the latest, and nobody knows what its parts are for before', () => {
    const before = waited(RUN.wakeDay - 2);
    expect(isAwake(before)).toBe(false);
    expect(isHushed(before)).toBe(true);
    const after = waited(RUN.wakeDay);
    expect(isAwake(after)).toBe(true);
    expect(isHushed(after)).toBe(false);
    expect(Math.round(daysToCamp(after))).toBeGreaterThanOrEqual(RUN.walkDays - 1);
  });
  it('comes to camp, and the run is lost when it cannot be stopped', () => {
    let s = arrived();
    expect(s.at).toBe(worldOf(s.seed).camp);
    s = startTry(s, s.people.map((x) => x.id));
    while (!s.run.over) s = doStrike(s);
    expect(s.run.over).toMatchObject({ won: false, camp: true });
  });
  it('is down at 0 health, and steered away when its calm is full', () => {
    const s = arrived();
    const team = s.people.map((x) => x.id).slice(0, 3);
    const hurt = startTry({ ...s, run: { ...s.run, health: 3 } }, team);
    expect(doStrike(hurt).run.over).toMatchObject({ won: true, how: 'down' });
    const calm = startTry(setHold({ ...s, run: { ...s.run, calm: RUN.need - 1, kind: 'mossback' } }, { [team[0]]: ['cord', null] }), team);
    expect(doStrike(calm).run.over).toMatchObject({ won: true, how: 'steered', way: 'silk' });
  });
  it('keeps the harm from a try', () => {
    const s = arrived();
    let t: RunEcon = { ...s, run: { ...s.run, arrived: false, kind: 'mossback' as const, path: Array(400).fill(s.at) }, outposts: [s.at] };
    t = startTry(t, [s.people[0].id]);
    t = { ...t, run: { ...t.run, hold: { [s.people[0].id]: ['teeth', 'point'] } } };
    t = doStrike(setRow(t, t.run.fight!.row));
    const { health } = t.run;
    expect(health).toBeLessThan(RUN.health);
    expect(endTry(t).run.health).toBe(health);
  });
});

it('is saved and read back', () => {
  const s = waited(28);
  s.run.geared = [];
  expect(read(write({ s, orders: {} as never, told: ['x'] }))?.s).toEqual(s);
});

describe('the roles', () => {
  const camp = (): RunEcon => {
    const s = waited(3);
    return { ...s, stores: { ...s.stores, bone: 40, stone: 40 }, run: { ...s.run, named: s.turn, parts: { point: 1 } } };
  };
  /** The first of them goes out, and this many of the rest carve bone. */
  const carvers = (n: number) => {
    const s = camp();
    const home = { ...s, people: s.people.map((x, i) => ({ ...x, job: i ? ('free' as const) : ('trip' as const) })) };
    return home.people.slice(1, 1 + n).reduce((a, x) => giveRole(a, x.id, 'carver'), home);
  };
  it('take any number of people, and their speeds add up', () => {
    const two = carvers(2);
    expect(onRole(two, 'fight')).toHaveLength(2);
    expect(lineRate(two, 'fight')).toBeGreaterThan(lineRate(carvers(1), 'fight'));
    expect(lineRate(two, 'fight')).toBeCloseTo(onRole(two, 'fight').reduce((n, x) => n + speedOf(x, 'fight'), 0));
  });
  it('go on making the part chosen, and train as they work', () => {
    let s = startPart(carvers(1), 'point');
    expect(s.stores.bone).toBe(40 - RUN.make.fight.bone!);
    for (let i = 0; i < 12; i++) s = follow(rest({ ...s, stores: { ...s.stores, food: 50 } }, 1));
    expect(s.run.parts.point).toBeGreaterThan(3);
    expect(onRole(s, 'fight')[0].training?.strength).toBeDefined();
  });
  it('never leave the squad empty, and give back what a stopped line held', () => {
    const alone = carvers(0);
    expect(giveRole(alone, alone.people[0].id, 'carver')).toBe(alone);
    const s = carvers(1);
    expect(stopLine(startPart(s, 'point'), 'fight').stores).toEqual(s.stores);
  });
});

describe('matching sets', () => {
  const row = (parts: PartId[]) => strike(foe, [{ who: 'a', parts, bond: 1 }], 0);
  it('count 2x from 3 of a way side by side', () => {
    expect(row(['point', 'point']).harm).toBe(P.point * 2);
    expect(row(['point', 'point', 'point']).harm).toBe(P.point * 3 * FIGHT.setTimes);
    expect(row(['point', 'point', 'cord', 'point']).harm).toBe(P.point * 3);
  });
  it('counts an Echo shell as a fight part and a Winding crank as a machine', () => {
    expect(row(['point', 'echo', 'point']).set[0]).toEqual([true, true, true]);
    expect(row(['crank', 'ballista', 'thrower']).set[0]).toEqual([true, true, true]);
  });
});

describe('whole runs', () => {
  const styles: Style[] = [{ early: true }, { only: 'fight', early: false }, { only: 'silk', early: true }, { only: 'machine', early: false }];
  it.each(styles)('end in a win or a loss: %o', (style) => {
    for (const seed of [4, 11]) expect(playRun(seed, style, walker).run.over).not.toBeNull();
  }, 60_000);
});

describe('more people for a run', () => {
  it('has more beds and a cheaper hut, and leaves the game as it was', () => {
    const run = newRun(3);
    const game = newEcon(3);
    expect([0, 1, 2, 3].map((hut) => beds({ ...run, built: { ...run.built, hut } }))).toEqual([3, 6, 9, 12]);
    expect([0, 1, 2, 3].map((hut) => beds({ ...game, built: { ...game.built, hut } }))).toEqual([...ECON.beds]);
    expect(nextLevel(run, 'hut').cost.wood).toBeLessThan(nextLevel(game, 'hut').cost.wood!);
    expect(read(write({ s: { ...run, tune: undefined }, orders: undefined as never, told: [] }))!.s.tune).toEqual(run.tune);
  });
  it('counts the weakness for more with each person in the role that suits it', () => {
    const s = { ...newRun(3), run: { ...newRun(3).run, heard: 1 } };
    const way = weakOf(s.seed);
    const role = { fight: 'carver', silk: 'weaver', machine: 'engineer' }[way] as 'carver' | 'weaver' | 'engineer';
    const two = s.people.slice(1).reduce((n, x) => giveRole(n, x.id, role), s);
    expect(weakTimes(two)).toBe(FIGHT.weak + 2 * FIGHT.helper);
    expect(foeOf(two).weakTimes).toBe(weakTimes(two));
    for (let seed = 1; seed < 40; seed++) {
      expect(new Set(hintOf(seed)).size).toBe(2);
      expect(hintOf(seed)).toContain(weakOf(seed));
    }
  });
});
