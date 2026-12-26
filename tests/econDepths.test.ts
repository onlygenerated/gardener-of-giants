import { describe, expect, it } from 'vitest';
import { newCorpse } from '../src/corpse/corpse';
import { needsOf, titleOf } from '../src/econ/advisor';
import { ARTIFACTS, ECON, RES, spotDef, type ResId } from '../src/econ/data';
import {
  clearNow, dailyOf, exploreIn, findLayer, giveJob, holdsOf, homeField, income, isCleared, keepersOf, knowsIron, leftIn, makeTools, makeWeapon, needsClearing, newEcon, overrun, overrunIn, payOf, rest, setFocus, usedBy, wearOf, yieldOf, type Econ,
} from '../src/econ/economy';
import { enter, isWon, leave, mapOf, roomsToWin, stillIn } from '../src/econ/inside';
import { DEEPEST, dangerOf, hasFocus, hidesMore, infestRate, isOverrun, isSettled, depthOf, prizeOf, layerWaits, withDepth } from '../src/econ/depths';
import { isBossRoom } from '../src/econ/sites';
import { SKILL, type Person } from '../src/econ/people';
import { nearOf, worldOf, type Place } from '../src/econ/world';
import { START_PEOPLE, guest } from './econCast';
import { throughIt, wayTo } from './econWalk';

// Places with layers: which quarries hide a mine and which thickets a great tree, what a Keeper does there, infestations,
// new layers and the boss. The rules are the same for both, so most are tried on quarries and the rest on thickets.

const quarriesOf = (seed: number) => worldOf(seed).places.filter((p) => p.spot === 'quarry' && p.size === 1 && !p.danger);
/** The first game with a quarry of each kind among its easy ones. */
const SEED = Array.from({ length: 50 }, (_, i) => i + 1).find((seed) => new Set(quarriesOf(seed).map((p) => hidesMore(newEcon(seed), p))).size === 2)!;
const WORLD = worldOf(SEED);
const all = new Uint8Array(WORLD.open.length).fill(1);
const full = (n: number) => Object.fromEntries(RES.map((r) => [r.id, n])) as Record<ResId, number>;
const mine = quarriesOf(SEED).find((p) => hidesMore(newEcon(SEED), p))!;
const plain = quarriesOf(SEED).find((p) => !hidesMore(newEcon(SEED), p))!;
/** The squad at a quarry or thicket camp holds, with this Keeper there. */
function held(p: Place, keeper?: Person, over: Partial<Econ> = {}): Econ {
  const s: Econ = { ...newEcon(SEED), explored: all, stores: full(20), holdings: { [p.id]: { worked: {} } }, people: [...START_PEOPLE.slice(0, 2), ...(keeper ? [{ ...keeper, job: p.id }] : [])], ...over };
  const prev = nearOf(p.at).find((n) => n >= 0 && WORLD.open[n] === 1 && homeField(s).dist[n] >= 0)!;
  return { ...s, at: p.at, prev };
}
/** Days pass at camp, with the stores topped up so nobody goes hungry. */
function days(s: Econ, n: number): Econ {
  for (let i = 0; i < n; i++) s = rest({ ...s, at: WORLD.camp, stores: full(20) }, 1);
  return s;
}
const trio = START_PEOPLE.map((x): Person => ({ ...x, job: 'trip' }));

describe('quarries', () => {
  it('hide a mine about half the time, and look the same either way', () => {
    const found = Array.from({ length: 60 }, (_, i) => newEcon(i + 1)).flatMap((s) => worldOf(s.seed).places.filter((p) => p.spot === 'quarry').map((p) => hidesMore(s, p)));
    expect(found.filter(Boolean).length / found.length).toBeGreaterThan(0.42);
    expect(found.filter(Boolean).length / found.length).toBeLessThan(0.58);
    for (const p of [mine, plain]) {
      const s = held(p, guest('mason'));
      expect([titleOf(s, p), hasFocus(s, p), exploreIn(s, p)]).toEqual(['Quarry', true, exploreIn(held(mine, guest('mason')), mine)]);
      expect(dailyOf(s, p)).toEqual(dailyOf(newEcon(SEED), p));
    }
    expect(hidesMore(newEcon(SEED), WORLD.places.find((p) => p.spot === 'orchard')!)).toBe(false);
  });

  it('pay a Keeper who mines what they always did, and half the bonus with another focus', () => {
    const s = held(mine, guest('mason'));
    const bonus = (x: Econ) => yieldOf(x, mine, keepersOf(x).get(mine.id))[0].bonus;
    expect(bonus(s)).toBeCloseTo(spotDef('quarry').daily.stone! * (8 / ECON.attributeTop));
    for (const f of ['explore', 'guard'] as const) expect(bonus(setFocus(s, mine, f))).toBeCloseTo(bonus(s) * ECON.depth.offYield);
  });

  it('are explored a little by any Keeper, faster by an agile one and by a specialist', () => {
    const time = (id: string, focus: 'yield' | 'explore') => exploreIn(setFocus(held(mine, guest(id)), mine, focus), mine)!;
    expect(time('forager', 'yield')).toBeLessThan(time('mason', 'yield'));
    expect(time('forager', 'explore')).toBeLessThan(time('forager', 'yield'));
    expect(exploreIn(held(mine), mine)).toBeNull();
    const s = setFocus(held(mine, guest('forager')), mine, 'explore');
    expect(exploreIn({ ...s, items: ['lantern'] }, mine)!).toBeLessThan(exploreIn(s, mine)!);
    expect(usedBy(s, s.people[2])).toEqual(['agility']);
    expect(usedBy(held(mine, guest('mason')), guest('mason', mine.id))).toEqual(['strength']);
  });

  it('with nothing below never see an infestation, and once searched give their Keeper back to mining', () => {
    let s = setFocus(held(plain, guest('forager')), plain, 'explore');
    s = days(s, exploreIn(s, plain)!);
    expect(depthOf(s, plain).infested).toBe(0);
    expect([isSettled(s, plain), layerWaits(s, plain), hasFocus(s, plain)]).toEqual([true, false, false]);
    expect(s.log.at(-1)!.text).toMatch(/Nothing lies below/);
    expect(yieldOf(s, plain, s.people[2])[0].bonus).toBeCloseTo(dailyOf(s, plain).stone! * (s.people[2].attributes.strength / ECON.attributeTop));
    expect(days(held(plain), 60).holdings[plain.id]).toBeDefined();
  });
});

describe('infestations', () => {
  it('build up over a mine, faster with a weak Keeper and fastest with none, and slower with the bell', () => {
    const [none, weak, strong] = [held(mine), held(mine, guest('fisher')), held(mine, guest('mason'))].map((s) => overrunIn(s, mine)!);
    expect(none).toBe(ECON.depth.overrunDays);
    expect(weak).toBeGreaterThan(none);
    expect(strong).toBeGreaterThan(weak);
    expect(overrunIn({ ...held(mine), items: ['bell'] }, mine)).toBe(none / ECON.depth.bell);
  });

  it('are held off by a specialist guard for as long as it takes, and driven back', () => {
    const s = setFocus(withDepth(held(mine, guest('fisher')), mine, { infested: 0.6 }), mine, 'guard');
    const later = days(s, 30);
    expect(isCleared(later, mine)).toBe(true);
    expect([depthOf(later, mine).infested, overrunIn(later, mine)]).toEqual([0, null]);
  });

  it('are driven back twice as fast by a fierce guard, and tunnels found sooner by someone with a nose for them', () => {
    const guards = (['hardy', 'fierce'] as const).map((k) => setFocus(withDepth(held(mine, { ...guest('mason'), skills: [k] }), mine, { infested: 0.9 }), mine, 'guard'));
    const [slow, fast] = guards.map((s) => 0.9 - depthOf(days(s, 1), mine).infested);
    expect(slow).toBeGreaterThan(0);
    expect(fast).toBeCloseTo(slow * SKILL.fierce);
    // Being fierce only helps to drive back what is there: elsewhere it still builds up as fast.
    const [a, b] = (['hardy', 'fierce'] as const).map((k) => overrunIn(held(mine, { ...guest('fisher'), skills: [k] }), mine));
    expect(a).toBe(b);
    const [blunt, keen] = (['sharpshot', 'tunnels'] as const).map((k) => exploreIn(setFocus(held(mine, { ...guest('forager'), skills: [k] }), mine, 'explore'), mine)!);
    expect(keen).toBeLessThan(blunt);
  });

  it('warn halfway, then overrun the place: no yield, and the Keeper flees to camp', () => {
    // The next point is far off for this one, so the pace holds.
    const s = held(mine, { ...guest('mason'), training: { strength: { gained: 30, days: 0 } } });
    const left = overrunIn(s, mine)!;
    const early = days(s, Math.ceil(left * ECON.depth.warnAt));
    expect(early.log.filter((l) => /nobody guards/.test(l.text))).toHaveLength(1);
    expect(needsOf(early)).toContainEqual(expect.objectContaining({ id: 'depth', title: 'Quarry infested' }));
    const done = days(s, left);
    expect([isOverrun(done, mine), isCleared(done, mine), done.people[2].job]).toEqual([true, false, 'free']);
    expect([payOf(done, mine), income(done).stone]).toEqual([{}, undefined]);
    expect(giveJob(done, 'mason', mine.id)).toBe(done);
    expect(needsOf(done)[0]).toMatchObject({ id: 'depth', title: 'Quarry overrun' });
  });

  it('can be cleared again on a new map with what was left there, which finds no tunnel and forgets no search', () => {
    const s = withDepth(held(mine), mine, { explored: 0.4 });
    const before = mapOf(s, mine);
    const lost = overrun({ ...s, left: { [mine.id]: { stone: 2 } } }, mine);
    expect(mapOf(lost, mine)).not.toBe(before);
    expect(leftIn(lost, mine)).toEqual({ stone: 2 });
    expect(stillIn(mapOf(lost, mine), newCorpse(1, mapOf(lost, mine)))).toEqual({ stone: 2 });
    expect(dangerOf(lost, mine)).toBeGreaterThanOrEqual(ECON.hardDanger);
    const back = clearNow(lost);
    expect([isCleared(back, mine), layerWaits(back, mine), depthOf(back, mine).found, depthOf(back, mine).explored, depthOf(back, mine).infested]).toEqual([true, false, 1, 0.4, 0]);
    expect(back.log.at(-1)!.text).toBe('Quarry won back.');
  });
});

describe('a mine', () => {
  it('goes from quarry to boss: each tunnel stops mining, and each layer cleared gives more', () => {
    let s = setFocus(held(mine, guest('forager')), mine, 'explore');
    const pay = [dailyOf(s, mine)];
    for (const layer of [2, DEEPEST]) {
      s = setFocus(s, mine, 'explore');
      const wait = exploreIn(s, mine)!;
      s = days(withDepth(s, mine, { infested: 0 }), wait);
      expect([layerWaits(s, mine), depthOf(s, mine).found, titleOf(s, mine)]).toEqual([true, layer, 'Mine']);
      expect(Object.values(payOf(s, mine)).every((n) => n === 0)).toBe(true);
      // Nothing gets worse while it waits.
      const later = days(s, 40);
      expect(depthOf(later, mine)).toEqual(depthOf(s, mine));
      expect(needsClearing(later, mine)).toBe(true);
      s = clearNow({ ...later, at: mine.at });
      expect(layerWaits(s, mine)).toBe(false);
      pay.push(dailyOf(s, mine));
    }
    expect(pay[1].iron).toBeGreaterThan(0);
    expect(pay[2].iron).toBeGreaterThan(pay[1].iron!);
    expect(pay[1].stone).toBeGreaterThan(pay[0].stone!);
    // The boss is dead: no more infestations, however long nobody guards it.
    expect([isSettled(s, mine), infestRate(s, mine, null)]).toEqual([true, 0]);
    expect(isCleared(days(s, 60), mine)).toBe(true);
  });

  it('takes longer to search the second time', () => {
    const s = setFocus(held(mine, guest('forager')), mine, 'explore');
    expect(exploreIn(withDepth(s, mine, { found: 2 }), mine)!).toBeGreaterThan(exploreIn(s, mine)!);
  });

  it('gets infested again before its last layer is found, and can be overrun there too', () => {
    const s = withDepth(held(mine), mine, { found: 2 });
    const lost = days(s, overrunIn(s, mine)!);
    expect([isOverrun(lost, mine), depthOf(lost, mine).found]).toEqual([true, 2]);
    expect(dailyOf(clearNow({ ...lost, at: mine.at }), mine).iron).toBeGreaterThan(0);
  });

  it('changes nothing while the squad is inside', () => {
    const s = enter(withDepth(held(mine, guest('forager')), mine, { infested: 0.99, explored: 0.99 }));
    expect(s.inside).not.toBeNull();
    expect(depthOf(rest({ ...s, inside: { ...s.inside! }, at: WORLD.camp, outposts: [] }, 0), mine)).toEqual(depthOf(s, mine));
  });

  it('holds what it says on every layer, all of it within reach, with the boss alone in the last room', () => {
    for (const seed of [1, 2, 3, 4]) for (const p of worldOf(seed).places.filter((x) => hidesMore(newEcon(seed), x))) {
      let s: Econ = { ...newEcon(seed), holdings: { [p.id]: { worked: {} } } };
      for (const layer of [2, DEEPEST]) {
        s = findLayer(s, p);
        const map = mapOf(s, p);
        expect(stillIn(map, newCorpse(1, map)), `${seed} ${p.id} ${layer}`).toEqual(holdsOf(s, p));
        for (const f of map.finds) expect(wayTo(map.mouth, f.hex, map).length).toBeGreaterThan(0);
        for (const ch of map.chambers.slice(1)) expect(wayTo(map.mouth, ch.at!, map).length).toBeGreaterThan(0);
        const last = map.chambers.filter((ch) => ch.fight).at(-1)!;
        expect(isBossRoom(last.name)).toBe(layer === DEEPEST);
        if (layer === DEEPEST) expect(last.fight!.foes).toHaveLength(1);
        s = withDepth(s, p, { waiting: false });
      }
    }
  });

  it('can be fought through and retaken by a squad that is ready for it', () => {
    let s = held(mine, undefined, { people: trio, weapons: [...newEcon(SEED).weapons, 'stoneSpear', 'longBow', 'boundStaff', 'ironSpear', 'crossbow'] });
    for (const change of [findLayer, overrun, findLayer]) {
      s = change(s, mine);
      expect(needsClearing(s, mine)).toBe(true);
      const inside = throughIt(enter({ ...s, wounds: {} }), mapOf(s, mine));
      expect(isWon(inside)).toBe(true);
      expect(roomsToWin(inside).length).toBeGreaterThanOrEqual(3 - Number(change === overrun));
      s = leave(inside);
      expect([needsClearing(s, mine), s.fallen]).toEqual([false, []]);
    }
    expect(isSettled(s, mine)).toBe(true);
  });

  it('ends in an artifact or a haul, better the more giants are cleared, and each artifact once', () => {
    const count = (giants: number) => {
      const all = Array.from({ length: 300 }, (_, i) => prizeOf({ ...newEcon(SEED), seed: i }, mine, giants));
      for (const x of all) expect(!!x.artifact).toBe(!x.haul);
      return { artifacts: all.filter((x) => x.artifact).length, iron: all.find((x) => x.haul)!.haul!.iron! };
    };
    expect(count(5).artifacts).toBeGreaterThan(count(0).artifacts);
    expect(count(5).iron).toBeGreaterThan(count(0).iron);
    const owned = { ...newEcon(SEED), items: ARTIFACTS.map((a) => a.id) };
    expect(prizeOf(owned, mine, 9).artifact).toBeUndefined();
    const s = clearNow(withDepth(held(mine), mine, { found: 3, waiting: true, artifact: 'bell' }));
    expect(s.items).toEqual(['bell']);
  });
});

describe('iron', () => {
  it('is hidden until camp has seen some, and makes weapons and tools that wear half as fast', () => {
    const s: Econ = { ...newEcon(SEED), stores: { ...full(20), iron: 0 }, built: { workshop: 0, forge: 2, rack: 0, hut: 0 } };
    expect(knowsIron(s)).toBe(false);
    const rich = { ...s, stores: full(20) };
    expect(knowsIron(rich)).toBe(true);
    for (const id of ['ironSpear', 'crossbow']) expect(makeWeapon(rich, id).weapons).toContain(id);
    expect(makeTools(s)).toBe(s);
    const tools = makeTools(rich);
    expect([tools.tools, wearOf(tools)]).toEqual([100, wearOf(rich) * ECON.ironTools.wear]);
    expect(rest(tools, 4).tools).toBe(100 - 4 * wearOf(tools));
    expect(makeTools(tools)).toBe(tools);
  });
});
