import { describe, expect, it } from 'vitest';
import { ECON, RES, type ResId } from '../src/econ/data';
import {
  build, buildOutpost, canMakeKit, clearBlock, clearHere, clearTurns, clearedPlaces, dayOf, giantAt, giantsOf, homeField, inReach, income, isCleared, isWorn, makeKit, newEcon,
  nameOf, outpostBlock, outpostCost, packNow, packSize, payOf, reachLeft, repair, rest, richness, riskOf, roads, route, step, strengthOf, tended, type Econ,
} from '../src/econ/economy';
import { GRID, WORLD_SIZE, hexOf, nearOf, worldOf, type EconWorld, type Place } from '../src/econ/world';
import { hexDistance } from '../src/hex/hex';
import { turn, walkTo } from './econBot';

// The economy sandbox's rules: the one big map, how far a pack goes, outposts, what cleared places pay, and what a
// giant's corpse asks before it lets anyone in.

/** The rules are tested in the world of seed 1. */
const WORLD = worldOf(1);
const { corpses: CORPSES, open: OPEN } = WORLD;
const home = WORLD.places.filter((p) => p.region === WORLD.home && p.spot);
const spot = (id: string) => home.find((p) => p.spot === id)!;
const all = new Uint8Array(OPEN.length).fill(1);
const full = (n = 60) => Object.fromEntries(RES.map((r) => [r.id, n])) as Record<ResId, number>;
const holdings = (places: Place[]) => Object.fromEntries(places.map((p) => [p.id, { worked: {} }]));
/** A game with the whole map known and full stores. */
const rich = (over: Partial<Econ> = {}): Econ => ({ ...newEcon(1), explored: all, stores: full(), ...over });
/** The squad standing on a place, having come from the hex on the way home from it. */
function on(p: Place, over: Partial<Econ> = {}): Econ {
  const s = rich({ pack: 20, ...over });
  const prev = nearOf(p.at).find((n) => n >= 0 && OPEN[n] === 1 && homeField(s).dist[n] >= 0)!;
  return { ...s, at: p.at, prev };
}
/** Every hex that can be walked to from camp, with corpses in the way or not. */
function flood(w: EconWorld, through: boolean): Set<number> {
  const met = new Set([w.camp]);
  for (const i of met) {
    if (!through && w.places[w.placeAt[i]]?.corpse !== undefined) continue;
    for (const n of nearOf(i)) if (n >= 0 && w.open[n]) met.add(n);
  }
  return met;
}
const near = CORPSES[0];

describe('the overland', () => {
  const seeds = Array.from({ length: 120 }, (_, i) => i + 1);

  it('is a new land for each seed, and the same one for the same seed', () => {
    const lands = seeds.map((seed) => worldOf(seed).board.terrain.join(''));
    expect(new Set(lands).size).toBe(seeds.length);
    expect(new Set(seeds.map((seed) => worldOf(seed).home)).size).toBe(4);
    expect(newEcon(9).at).toBe(worldOf(9).camp);
  });

  it('is closed all the way round its edge', () => {
    for (const seed of seeds) {
      const { open } = worldOf(seed);
      for (let n = 0; n < WORLD_SIZE; n++) {
        for (const i of [n, (WORLD_SIZE - 1) * WORLD_SIZE + n, n * WORLD_SIZE, n * WORLD_SIZE + WORLD_SIZE - 1]) expect(open[i], `seed ${seed}`).toBe(0);
      }
    }
  });

  it('has 16 regions, each with one or two corpses and three to five ordinary places, and home in a corner', () => {
    for (const seed of seeds) {
      const w = worldOf(seed);
      expect(w.regions).toHaveLength(GRID * GRID);
      expect(new Set(w.regions.map((r) => r.name)).size).toBe(GRID * GRID);
      expect([0, GRID - 1, GRID * (GRID - 1), GRID * GRID - 1]).toContain(w.home);
      expect(w.regionOf[w.camp]).toBe(w.home);
      w.regions.forEach((r, i) => {
        const here = w.places.filter((p) => p.region === i);
        const corpses = here.filter((p) => p.corpse !== undefined).length;
        const label = `seed ${seed}, ${r.name}`;
        expect([1, 2], label).toContain(corpses);
        expect([3, 4, 5], label).toContain(here.length - corpses);
        for (const p of here) expect(w.regionOf[p.at], label).toBe(i);
      });
    }
  });

  it('has a way to every place, some of it only through a corpse, and no way across a closed border', () => {
    for (const seed of seeds) {
      const w = worldOf(seed);
      const met = flood(w, true);
      for (const p of w.places) expect(met.has(p.at), `seed ${seed}, place ${p.id}`).toBe(true);
      const free = flood(w, false);
      expect(w.places.some((p) => !free.has(p.at)), `seed ${seed}`).toBe(true);
      // Steps from one region into another happen only where a border has a way across, and at a pass only by its corpse.
      const ways = new Map(w.borders.map((b) => [`${b.a}-${b.b}`, b.kind]));
      for (const i of met) for (const n of nearOf(i)) {
        if (n < 0 || !w.open[n] || w.regionOf[i] >= w.regionOf[n]) continue;
        const kind = ways.get(`${w.regionOf[i]}-${w.regionOf[n]}`);
        expect(['open', 'pass'], `seed ${seed}, ${i} to ${n}`).toContain(kind);
        if (kind === 'pass') expect([i, n].some((x) => w.places[w.placeAt[x]]?.pass), `seed ${seed}, ${i} to ${n}`).toBe(true);
      }
    }
  });

  it('starts under fog', () => {
    const s = newEcon(1);
    expect(s.explored.reduce((a, b) => a + b, 0)).toBeLessThan(40);
    expect(step(s, nearOf(WORLD.camp).find((n) => OPEN[n] === 1)!).explored).not.toEqual(s.explored);
  });

  it('deals the giants anew for each seed, with the six nearest all different', () => {
    for (let seed = 1; seed <= 20; seed++) expect(new Set(giantsOf(seed).slice(0, 6).map((g) => g.id)).size).toBe(6);
    expect(giantsOf(5)).toEqual(giantsOf(5));
    expect(new Set(Array.from({ length: 20 }, (_, i) => giantsOf(i + 1)[0].id)).size).toBeGreaterThan(3);
  });
});

describe('reach', () => {
  it('lets the pack decide how far the squad goes, and never strands it', () => {
    const s = rich();
    const far = WORLD.places.find((p) => p.region === GRID * GRID - 1 - WORLD.home && p.spot)!;
    expect(route({ ...s, holdings: holdings(CORPSES) }, far.at)!.far).toBe(true);
    // Straight away from camp until no step is allowed: there is still enough to get home.
    let at = s;
    const goal = WORLD.places[far.id].at;
    for (let n = 0; n < 100; n++) {
      const next = step({ ...at, holdings: holdings(CORPSES) }, route({ ...at, holdings: holdings(CORPSES) }, goal)!.path[0]);
      if (next.at === at.at) break;
      at = next;
    }
    expect(at.at).not.toBe(WORLD.camp);
    expect(reachLeft(at)).toBe(0);
    expect(walkTo(at, WORLD.camp).at).toBe(WORLD.camp);
  });

  it('grows with the drying rack and with an outpost', () => {
    const count = (s: Econ) => inReach(s).reduce((a, b) => a + b, 0);
    const s = rich({ holdings: holdings(home) });
    const rack = { ...s, built: { ...s.built, rack: 1 } };
    expect(packSize(rack)).toBeGreaterThan(packSize(s));
    expect(count(rack)).toBeGreaterThan(count(s));
    expect(Math.max(...home.map((p) => count({ ...s, outposts: [p.at] })))).toBeGreaterThan(count(s));
  });

  it('fills the pack from the stores, puts the rest back, and makes no food out of nothing', () => {
    const s = newEcon(1);
    const out = step(s, nearOf(s.at).find((n) => OPEN[n] === 1)!);
    expect(out.stores.food).toBe(20 - ECON.pack[0]);
    const back = step(out, WORLD.camp);
    expect(back.stores.food).toBeLessThanOrEqual(20);
    let poor: Econ = { ...s, stores: { ...s.stores, food: 0 } };
    expect(packNow(poor)).toBe(ECON.foragePack);
    for (let n = 0; n < 6; n++) poor = step(step(poor, nearOf(WORLD.camp).find((x) => OPEN[x] === 1)!), WORLD.camp);
    expect(poor.stores.food).toBe(0);
  });

  it('stops at an uncleared corpse and goes through a cleared one', () => {
    const pass = CORPSES.find((p) => p.pass)!;
    const s = on(pass);
    const beyond = nearOf(pass.at).filter((n) => n >= 0 && OPEN[n] === 1 && WORLD.regionOf[n] !== WORLD.regionOf[s.prev]);
    expect(beyond.length).toBeGreaterThan(0);
    for (const n of beyond) expect(step(s, n)).toBe(s);
    expect(step(s, s.prev).at).toBe(s.prev);
    expect(step({ ...s, holdings: holdings([pass]) }, beyond[0]).at).toBe(beyond[0]);
  });
});

describe('outposts', () => {
  const s = rich({ holdings: holdings(home) });
  const site = [...home].sort((a, b) => hexDistance(hexOf(b.at), hexOf(WORLD.camp)) - hexDistance(hexOf(a.at), hexOf(WORLD.camp)))[0];
  it('go up on a cleared place away from other bases, and cost more each time', () => {
    const there = on(site, { holdings: s.holdings });
    const built = buildOutpost(there);
    expect(built.outposts).toEqual([site.at]);
    expect(built.stores.wood).toBe(there.stores.wood - ECON.outpostCost.wood!);
    expect(outpostCost(built).wood).toBeGreaterThan(outpostCost(there).wood!);
    expect(outpostBlock(built)).toMatch(/Too close/);
    expect(outpostBlock(on(site))).toMatch(/cleared/);
    expect(outpostBlock({ ...there, stores: full(0) })).toMatch(/costs/);
  });

  it('have a crew that tends the nearest places, even when camp is hungry', () => {
    const hungry = { ...s, hungry: 1 };
    expect(tended(hungry).size).toBe(0);
    expect(tended({ ...hungry, outposts: [site.at] })).toContain(site.id);
    expect(tended({ ...hungry, outposts: [site.at] }).size).toBe(ECON.outpostCrew);
  });

  it('are joined to every cleared place by roads that end at a base or another road', () => {
    const at = { ...s, outposts: [site.at] };
    const lines = roads(at);
    const met = new Set([WORLD.camp]);
    for (let n = 0; n < lines.length; n++) for (const line of lines) if (line.some((i) => met.has(i))) line.forEach((i) => met.add(i));
    for (const p of clearedPlaces(at)) expect(met.has(p.at), nameOf(at, p)).toBe(true);
    for (const line of lines) for (let i = 1; i < line.length; i++) expect(nearOf(line[i - 1])).toContain(line[i]);
  });
});

describe('giants', () => {
  it('take less than a day for the first one, and longer the farther out they lie', () => {
    const s = rich();
    expect(clearTurns(s, near)).toBeLessThan(ECON.turnsPerDay);
    const last = CORPSES.reduce((a, b) => (b.danger > a.danger ? b : a));
    expect(clearTurns(s, last)).toBeGreaterThan(clearTurns(s, near));
  });

  it('need a kit, which needs a workshop', () => {
    expect(clearBlock(on(near), near)).toMatch(/kit/);
    expect(clearHere(on(near))).toMatchObject({ holdings: {} });
    const s = rich();
    expect(canMakeKit(s)).toBe(false);
    const shop = makeKit(build(s, 'workshop'));
    expect(shop.kits).toBe(1);
    expect(canMakeKit(shop)).toBe(false);
  });

  it('are safe with enough strength, and give strange materials and a unique item', () => {
    const s = on(near, { kits: 1, built: { workshop: 1, forge: 1, rack: 0, hut: 0 } });
    expect(strengthOf(s)).toBeGreaterThanOrEqual(near.danger);
    expect(riskOf(s, near)).toBe(0);
    const done = clearHere(s);
    const giant = giantAt(s, near)!;
    expect(isCleared(done, near)).toBe(true);
    expect(done.kits).toBe(0);
    expect(done.items).toEqual([giant.item.id]);
    expect(done.stores[giant.gives]).toBeGreaterThan(s.stores[giant.gives]);
    for (const p of WORLD.places.filter((x) => x.spot)) for (const r of Object.keys(payOf({ ...s, holdings: holdings([p]) }, p))) expect(RES.find((x) => x.id === r)!.strange).toBeFalsy();
  });

  it('can beat a camp that is not ready: the kit, half the spare rations and a person are lost', () => {
    const last = CORPSES.reduce((a, b) => (b.danger > a.danger ? b : a));
    // Enough of the way home known and opened for the squad to be standing there.
    const s = on(last, { kits: 1, people: 5, holdings: holdings(CORPSES.filter((p) => p !== last)), outposts: [WORLD.places.find((p) => p.region === last.region && p.spot)!.at] });
    expect(riskOf(s, last)).toBe(ECON.maxRisk);
    const lost = [0, 1, 2, 3, 4].map((tries) => clearHere({ ...s, tries })).find((x) => !isCleared(x, last))!;
    expect(lost.kits).toBe(0);
    expect(lost.people).toBe(4);
    expect(lost.pack).toBeLessThan(s.pack - 1);
    expect(walkTo(lost, s.outposts[0]).at).toBe(s.outposts[0]);
    const two = [0, 1, 2, 3, 4].map((tries) => clearHere({ ...s, tries, people: 2 })).find((x) => !isCleared(x, last))!;
    expect(two.people).toBe(2);
  });

  it('thin as they are worked, down to a floor, while ordinary places do not', () => {
    let s = rich({ holdings: holdings([near, spot('quarry')]), stores: { ...full(0), food: 60 } });
    const gives = giantAt(s, near)!.gives;
    s = rest(s, ECON.halfLife);
    expect(richness(s, near, gives)).toBeCloseTo(0.5);
    s = { ...s, holdings: { ...s.holdings, [near.id]: { worked: { [gives]: 100 } } } };
    expect(richness(s, near, gives)).toBe(ECON.floor);
    expect(payOf(s, spot('quarry')).stone).toBe(3.5);
  });
});

describe('camp', () => {
  it('lives on the garden alone', () => {
    const s = rest({ ...newEcon(1), holdings: holdings([spot('garden')]), stores: full(0) }, 40);
    expect(s.people).toBe(3);
    expect(s.hungry).toBe(0);
    expect(dayOf(s)).toBe(41);
  });

  it('pays half where nobody works or the tools are worn', () => {
    const s = rich({ people: 2, holdings: holdings(home), stores: { ...full(0), food: 30 } });
    const hands = tended(s);
    expect(hands.size).toBe(2);
    const idle = home.find((p) => p.spot !== 'garden' && !hands.has(p.id))!;
    const [r, n] = Object.entries(payOf(s, idle))[0] as [ResId, number];
    expect(n).toBe(payOf({ ...s, people: 9 }, idle)[r]! / 2);
    const worn = { ...s, tools: 10 };
    expect(isWorn(worn)).toBe(true);
    expect(income(worn).wood).toBe(income(s).wood! / 2);
    expect(repair({ ...worn, stores: full() }).tools).toBe(100);
  });

  it('never stores more than it has room for out of daily pay', () => {
    const s = rest(rich({ holdings: holdings(home), stores: { ...full(0), food: 20 } }), 20);
    expect(s.stores.wood).toBe(ECON.materialCap[0]);
    expect(s.stores.food).toBeLessThanOrEqual(ECON.foodCap[0]);
  });

  it('gains guests when it has beds and food, and loses them when it starves', () => {
    const s = rich({ built: { workshop: 0, forge: 0, rack: 0, hut: 1 } });
    expect(rest(s, ECON.guestEvery).people).toBe(4);
    const starved = rest({ ...s, people: 5, stores: full(0) }, 10);
    expect(starved.people).toBe(ECON.startPeople);
  });
});

it.each([3, 4, 5])('can be played from a bare camp into the giants without a shortage (seed %i)', (seed) => {
  let s = newEcon(seed);
  while (dayOf(s) < 40) {
    const next = turn(s);
    expect(next).not.toBe(s);
    s = next;
  }
  const corpses = clearedPlaces(s).filter((p) => p.corpse !== undefined);
  expect(corpses.length).toBeGreaterThanOrEqual(4);
  expect(s.outposts.length).toBeGreaterThanOrEqual(2);
  expect(s.log.filter((l) => /short of food|failed|left camp/.test(l.text))).toEqual([]);
});
