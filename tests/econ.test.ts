import { describe, expect, it } from 'vitest';
import { BUILDINGS, ECON, RES, SITES, siteDef, type BuildingId, type SiteId } from '../src/econ/data';
import {
  HOME_GOAL, atCamp, build, canBuild, canClear, clearSite, dayOf, isCleared, isWorn, moveToward, newEcon, outing, packSize, payOf, reached, repair, rest,
  richness, tended, tripTurns, turnsFor, type Econ, type Goal,
} from '../src/econ/economy';
import { REGIONS, whereIs } from '../src/econ/maps';
import { findPath } from '../src/overworld/world';

// The economy sandbox's rules: the clock, what cleared places pay, upkeep, thinning, buildings and the way to Region 2.

function go(s: Econ, goal: Goal): Econ {
  let at = s;
  for (let n = 0; n < 200 && !reached(at, goal); n++) {
    const next = moveToward(at, goal);
    if (next === at) break;
    at = next;
  }
  return at;
}
const clear = (s: Econ, id: SiteId) => clearSite(go(s, whereIs(id)), id);
/** A camp at day 1 that already holds these places and plenty of food. */
function holding(ids: SiteId[], over: Partial<Econ> = {}): Econ {
  const s = newEcon();
  return { ...s, holdings: Object.fromEntries(ids.map((id) => [id, { since: 1, worked: {} }])), ...over, stores: { ...s.stores, ...over.stores } };
}

describe('economy sandbox', () => {
  it('has a way to every place on both maps, and Region 2 only through the cleared Mossback', () => {
    for (const r of Object.values(REGIONS)) for (const p of r.map.places) if (p.hex !== r.gate) expect(findPath(r.gate, p.hex, r.map), p.id).not.toBeNull();
    const s = newEcon();
    for (const d of SITES) expect(tripTurns(s, whereIs(d.id)) === null, d.id).toBe(d.region === 'far');
    const stuck = go(s, whereIs('rootstag'));
    expect(stuck.region).toBe('home');
    const open = go(holding(['garden', 'mossback']), whereIs('rootstag'));
    expect(open.region).toBe('far');
    expect(canClear(open, 'rootstag')).toBe(true);
  });

  it('spends turns on walking by distance, and none on camp menus', () => {
    const s = newEcon();
    const at = go(s, whereIs('garden'));
    expect(at.turn).toBe(tripTurns(s, whereIs('garden')));
    const rich = holding([], { stores: Object.fromEntries(RES.map((r) => [r.id, 20])) as Econ['stores'], tools: 60 });
    expect(repair(build(rich, 'rack')).turn).toBe(0);
  });

  it('clears a place by spending its days, hands over the reward once, and then it pays every day', () => {
    const at = go(newEcon(), whereIs('garden'));
    const done = clearSite(at, 'garden');
    expect(done.turn - at.turn).toBe(100);
    expect(done.stores.moss).toBe(at.stores.moss + 2);
    expect(clearSite(done, 'garden')).toBe(done);
    const home = go(done, HOME_GOAL);
    expect(rest(home, 4).stores.moss).toBe(home.stores.moss + 4);
  });

  it('will not clear the Mossback before the garden, or a place from afar', () => {
    expect(canClear(go(newEcon(), whereIs('mossback')), 'mossback')).toBe(false);
    expect(canClear(newEcon(), 'garden')).toBe(false);
  });

  it('keeps a bare camp fed on the garden forever', () => {
    const s = rest(holding(['garden'], { stores: { food: 0 } as Econ['stores'] }), 300);
    expect(s.hungry).toBe(0);
    expect(s.people).toBe(ECON.startPeople);
    expect(payOf(s, 'garden').food).toBe(3);
  });

  it('never strands a squad with no food: it only goes slower', () => {
    const empty = { ...newEcon(), stores: { ...newEcon().stores, food: 0 } };
    const at = go(empty, whereIs('garden'));
    expect(at.turn).toBe(ECON.hungryPace * tripTurns(empty, whereIs('garden'))!);
    expect(isCleared(clearSite(at, 'garden'), 'garden')).toBe(true);
    // A pack that runs out halfway: the fed half at full pace, the rest at half pace.
    expect(turnsFor({ ...at, pack: 2 }, 200)).toBe(300);
  });

  it('eats a ration a day for each of the squad on the road, and puts the rest back at camp', () => {
    const s = holding([]);
    const out = moveToward(s, whereIs('garden'));
    expect(out.pack).toBeCloseTo(14 - (ECON.squad * ECON.hexTurns) / 100);
    expect(out.stores.food).toBe(2);
    const back = moveToward(out, HOME_GOAL);
    expect(atCamp(back)).toBe(true);
    expect(back.pack).toBe(0);
    expect(back.stores.food).toBe(15);
  });

  it('thins a giant with work down to its floor, and never the garden', () => {
    const d = siteDef('mossback');
    const s = holding(['garden', 'mossback']);
    const spend = (x: Econ) => ({ ...x, tools: 100, stores: { ...x.stores, bristle: 0, bark: 0, silk: 0, moss: 0 } });
    let later = s;
    for (let i = 0; i < d.halfLife!; i++) later = spend(rest(later, 1));
    expect(richness(later, d, 'bark')).toBeCloseTo(0.5);
    for (let i = 0; i < 200; i++) later = spend(rest(later, 1));
    expect(richness(later, d, 'bark')).toBe(d.floor);
    expect(payOf(later, 'mossback').bark).toBeCloseTo(2 * d.floor!);
  });

  it('stops at the cap, and a full store leaves the giant as it was', () => {
    const s = holding(['garden', 'mossback'], { stores: { bark: 20 } as Econ['stores'] });
    const later = rest(s, 5);
    expect(later.stores.bark).toBe(20);
    expect(later.holdings.mossback!.worked.bark).toBeUndefined();
    expect(later.holdings.mossback!.worked.bristle).toBe(5);
  });

  it('pays half without a hand or with worn tools', () => {
    const s = holding(['garden', 'mossback', 'mireback', 'burrowback', 'skywhale']);
    expect(tended(s).size).toBe(3);
    const idle = SITES.find((d) => isCleared(s, d.id) && !d.selfTending && !tended(s).has(d.id))!;
    expect(payOf(s, idle.id).silk).toBeCloseTo(idle.daily.silk! / 2);
    const worn = { ...s, tools: ECON.wornAt - 1 };
    expect(isWorn(worn)).toBe(true);
    expect(payOf(worn, 'mireback').peat).toBeCloseTo(payOf(s, 'mireback').peat! / 2);
    expect(payOf(worn, 'garden')).toEqual(payOf(s, 'garden'));
  });

  it('brings guests to the hut and loses them when camp goes hungry, but never the first three', () => {
    const hut = holding(['garden'], { built: { rack: 0, hut: 1, workshop: 0, outpost: 0 }, stores: { food: 40 } as Econ['stores'] });
    const full = rest(hut, 2 * ECON.guestEvery);
    expect(full.people).toBe(5);
    // The garden feeds three, so five eat the stores down and the guests go.
    let least = full.people;
    let later = full;
    for (let i = 0; i < 120; i++) {
      later = rest(later, 1);
      least = Math.min(least, later.people);
    }
    expect(least).toBeGreaterThanOrEqual(ECON.startPeople);
    expect(least).toBeLessThan(5);
  });

  it('shortens travel past the Mossback with the outpost and fills the pack there', () => {
    const s = holding(['garden', 'mossback'], { stores: { food: 40, bark: 12, bristle: 6, silk: 3 } as Econ['stores'] });
    const up = build(s, 'outpost');
    expect(tripTurns(s, whereIs('skywhale'))! - tripTurns(up, whereIs('skywhale'))!).toBe(findPath(REGIONS.far.gate, whereIs('skywhale').hex, REGIONS.far.map)!.length * (ECON.hexTurns - ECON.outpostHexTurns));
    // Filled on arrival, less the last step's meal.
    expect(go(up, whereIs('gate')).pack).toBeGreaterThan(packSize(up) - 1);
    expect(go(s, whereIs('gate')).pack).toBeLessThan(packSize(s) - 3);
    expect(canBuild({ ...s, holdings: {} }, 'outpost')).toBe(false);
  });

  it('can be played to the end: seven places and every building, growing as it goes', () => {
    const want: BuildingId[] = ['rack', 'outpost', 'hut', 'workshop'];
    const shop = (s: Econ) => {
      let at = isWorn(s) || s.tools < 65 ? repair(s) : s;
      for (const level of [0, 1]) for (const b of want) if (at.built[b] === level) at = build(at, b);
      return at;
    };
    let s = newEcon();
    for (const d of SITES) {
      for (let i = 0; i < 15 && ((d.region === 'far' && !s.built.rack) || s.stores.food < Math.min(packSize(s), outing(s, d.id)!.rations)); i++) s = shop(rest(s, 1));
      s = shop(go(clear(s, d.id), HOME_GOAL));
      expect(isCleared(s, d.id), d.id).toBe(true);
    }
    for (let i = 0; i < 30 && BUILDINGS.some((b) => s.built[b.id] < 2); i++) s = shop(rest(s, 1));
    expect(s.built).toEqual({ rack: 2, hut: 2, workshop: 2, outpost: 2 });
    expect(s.people).toBe(7);
    expect(dayOf(s)).toBeLessThan(100);
    for (const r of RES) expect(s.stores[r.id], r.id).toBeGreaterThanOrEqual(0);
  });
});
