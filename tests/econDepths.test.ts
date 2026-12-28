import { describe, expect, it } from 'vitest';
import { newCorpse, walkable } from '../src/corpse/corpse';
import { needsOf, titleOf } from '../src/econ/advisor';
import { ARTIFACTS, ECON, RES, spotDef, type ResId } from '../src/econ/data';
import {
  clearNow, dailyOf, exploreIn, findLayer, giveJob, holdsOf, homeField, income, isCleared, keepersOf, knowsIron, leftIn, makeTools, makeWeapon, needsClearing, newEcon, overrun, overrunIn, payOf, rest, setFocus, usedBy, wearOf, yieldOf, knowsWeapon, ordersOf, pickWeapon, type Econ,
} from '../src/econ/economy';
import { enter, gearOf, goOn, hasWon, isWon, leave, mapOf, moreBeyond, roomsToWin, stairsBlock, stillIn, takeStairs } from '../src/econ/inside';
import { DEEPEST, dangerOf, hasFocus, hidesMore, infestRate, isOverrun, isSettled, clearedLayers, depthOf, layerKey, prizeOf, startsOpen, layerWaits, withDepth } from '../src/econ/depths';
import { isBossRoom } from '../src/econ/sites';
import { weaponDef } from '../src/econ/gear';
import { SKILL, type Person } from '../src/econ/people';
import { nearOf, worldOf, type Place } from '../src/econ/world';
import { at } from './econAt';
import { START_PEOPLE, guest } from './econCast';
import { throughLevels, wayTo } from './econWalk';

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
    // The next point is far off for this one, so the pace holds, and they find no tunnel meanwhile.
    const s = held(mine, { ...guest('mason'), attributes: { ...guest('mason').attributes, agility: 0 }, training: { strength: { gained: 30, days: 0 } } });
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

  it('leave the map as it was but for who lives there, which finds no tunnel and forgets no search', () => {
    // The squad cleared it, and picked up one thing.
    const open = at(SEED, mine, { people: trio });
    const map = mapOf(open, mine);
    const rooms = map.chambers.filter((ch) => ch.fight).map((ch) => ch.id);
    const site = { ...newCorpse(1, map), cleared: rooms, taken: [map.finds[0].id], explored: ['0,0'] };
    const s = withDepth({ ...held(mine), sites: { [mine.id]: site }, left: { [mine.id]: stillIn(map, site) } }, mine, { explored: 0.4 });
    const lost = overrun(s, mine);
    const again = mapOf(lost, mine);
    expect([again.board.layout.hexes, again.finds, again.mouth]).toEqual([map.board.layout.hexes, map.finds, map.mouth]);
    expect(again.chambers.map((ch) => ch.hexes)).toEqual(map.chambers.map((ch) => ch.hexes));
    expect(again.chambers.map((ch) => ch.fight)).not.toEqual(map.chambers.map((ch) => ch.fight));
    expect(lost.sites[mine.id]).toEqual({ ...site, cleared: [] });
    expect(leftIn(lost, mine)).toEqual(stillIn(map, site));
    expect(dangerOf(lost, mine)).toBeGreaterThanOrEqual(ECON.hardDanger);
    const back = clearNow(lost);
    expect([isCleared(back, mine), layerWaits(back, mine), depthOf(back, mine).found, depthOf(back, mine).explored, depthOf(back, mine).infested]).toEqual([true, false, 1, 0.4, 0]);
    expect(back.log.at(-1)!.text).toBe('Quarry won back.');
  });
});

describe('a mine', () => {
  it('goes from quarry to boss: work goes on when a tunnel is found, and each layer cleared gives more', () => {
    let s = setFocus(held(mine, guest('forager')), mine, 'explore');
    const pay = [dailyOf(s, mine)];
    for (const layer of [2, DEEPEST]) {
      s = setFocus(s, mine, 'explore');
      const wait = exploreIn(s, mine)!;
      s = days(withDepth(s, mine, { infested: 0 }), wait);
      expect([layerWaits(s, mine), depthOf(s, mine).found, titleOf(s, mine)]).toEqual([true, layer, 'Mine']);
      expect(s.log.filter((l) => l.kind === 'layer').at(-1)!.text).toMatch(/Mining goes on/);
      // It pays as before, and an explorer with nothing to explore brings all of their bonus.
      expect(dailyOf(s, mine)).toEqual(pay.at(-1));
      const rows = yieldOf(s, mine, s.people[2]);
      expect(rows[0].bonus).toBeCloseTo(rows[0].base * (s.people[2].attributes.strength / ECON.attributeTop));
      expect(exploreIn(s, mine)).toBeNull();
      expect(needsClearing(s, mine)).toBe(true);
      // Creatures build up meanwhile.
      expect(depthOf(days(s, 2), mine).infested).toBeGreaterThan(depthOf(s, mine).infested);
      s = clearNow({ ...s, at: mine.at });
      expect(depthOf(s, mine).infested).toBe(0);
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

  it('is overrun while a new layer waits too: work stops, and the squad clears that layer', () => {
    const s = findLayer(held(mine), mine);
    const lost = days(s, overrunIn(s, mine)!);
    expect([isOverrun(lost, mine), depthOf(lost, mine).found, clearedLayers(lost, mine), payOf(lost, mine)]).toEqual([true, 2, 1, {}]);
    expect(lost.log.at(-1)!.text).toMatch(/clear its deepest level/);
    const back = clearNow({ ...lost, at: mine.at });
    expect([isCleared(back, mine), clearedLayers(back, mine), layerWaits(back, mine)]).toEqual([true, 2, false]);
    expect(dailyOf(back, mine).iron).toBeGreaterThan(0);
  });

  it('keeps a map for every layer, with stairs only where there is a next one', () => {
    let s = held(mine);
    expect(mapOf(s, mine, 1).stairs).toBeUndefined();
    const first = mapOf(s, mine, 1);
    s = findLayer(s, mine);
    const up = mapOf(s, mine, 1);
    expect({ ...up, stairs: undefined }).toEqual(first);
    expect(walkable(up.stairs!, up)).toBe(true);
    expect(wayTo(up.mouth, up.stairs!, up).length).toBeGreaterThan(5);
    const down = mapOf(s, mine, 2);
    expect([down.stairs, down === up]).toEqual([undefined, false]);
    s = findLayer(clearNow(s), mine);
    expect(mapOf(s, mine, 2).stairs).toBeDefined();
    expect(mapOf(s, mine, 2).finds).toEqual(down.finds);
  });

  it('is walked through by its stairs, which wait for the level to be clear, and every step counts', () => {
    const strong = [...newEcon(SEED).weapons, 'stoneSpear', 'longBow', 'boundStaff', 'ironSpear', 'crossbow'];
    let s = enter(findLayer(held(mine, undefined, { people: trio, weapons: strong }), mine));
    expect([s.inside!.level, isWon(s), stairsBlock(s), moreBeyond(s, false), hasWon(s)]).toEqual([1, true, null, true, false]);
    // Nobody is about on the clear level, and the squad knows its way.
    expect(s.inside!.now.corpse.dungeon!.units.every((u) => u.side === 'hero')).toBe(true);
    const { stairs, mouth } = mapOf(s, mine);
    expect(s.inside!.now.corpse.explored).toContain(`${stairs!.q},${stairs!.r}`);
    const carrying = { ...s.inside!.now, corpse: { ...s.inside!.now.corpse, pack: ['stone-3-9'] } };
    s = takeStairs(goOn(s, carrying), 1);
    expect([s.inside!.level, s.inside!.now.corpse.at, s.inside!.now.corpse.pack]).toEqual([2, mapOf(s, mine, 2).mouth, ['stone-3-9']]);
    expect(stairsBlock(s)).not.toBeNull();
    expect(takeStairs(s, 1)).toBe(s);
    const back = takeStairs(s, -1);
    expect([back.inside!.level, back.inside!.now.corpse.at, back.turn]).toEqual([1, stairs, s.turn]);
    const out = throughLevels(s);
    expect([out.inside!.level, out.inside!.now.corpse.at, hasWon(out)]).toEqual([1, mouth, true]);
    expect(out.turn - s.turn).toBeGreaterThanOrEqual(2 * wayTo(mapOf(s, mine, 2).mouth, mapOf(s, mine, 2).chambers.at(-1)!.at!, mapOf(s, mine, 2)).length + wayTo(stairs!, mouth, mapOf(s, mine, 1)).length - 20);
    const home = leave(out);
    expect([clearedLayers(home, mine), layerWaits(home, mine)]).toEqual([2, false]);
    expect(Object.keys(home.sites).sort()).toEqual([layerKey(mine, 1), layerKey(mine, 2)].sort());
  });

  it('starts with two levels in about 1 in 4 of the large places far from camp, and nobody can tell before the first is clear', () => {
    const large = Array.from({ length: 60 }, (_, i) => newEcon(i + 1)).flatMap((s) => worldOf(s.seed).places.filter((p) => (p.spot === 'quarry' || p.spot === 'thicket') && p.size === 2 && p.danger >= ECON.placeDangerFirst).map((p) => ({ s, p })));
    const open = large.filter(({ s, p }) => startsOpen(s, p));
    expect(open.length / large.length).toBeGreaterThan(0.18);
    expect(open.length / large.length).toBeLessThan(0.36);
    const { s: from, p } = open.find((x) => x.p.spot === 'quarry')!;
    const s = at(from.seed, p, { people: trio, visited: new Uint8Array(from.visited.length).fill(1) });
    expect([titleOf(s, p), dangerOf(s, p), clearedLayers(s, p), depthOf(s, p).found, isOverrun(s, p)]).toEqual(['Quarry', p.danger, 0, 2, false]);
    expect(dailyOf(s, p).iron).toBeUndefined();
    const one = clearNow(s);
    expect([isCleared(one, p), layerWaits(one, p), titleOf(one, p)]).toEqual([true, true, 'Mine']);
    expect(one.log.slice(-2).map((l) => l.kind)).toEqual(['cleared', 'layer']);
    expect(Object.values(payOf(one, p)).every((n) => n > 0)).toBe(true);
    // Both in one go.
    const both = clearNow(one);
    expect([clearedLayers(both, p), dailyOf(both, p).iron! > 0]).toEqual([2, true]);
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
      const inside = throughLevels(enter({ ...s, wounds: {} }));
      expect(hasWon(inside)).toBe(true);
      expect(roomsToWin(inside).length).toBeGreaterThanOrEqual(2);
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

describe('great trees', () => {
  const thickets = (seed: number) => worldOf(seed).places.filter((p) => p.spot === 'thicket' && p.size === 1 && !p.danger);
  /** The first game with a thicket of each kind among its easy ones. */
  const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((n) => new Set(thickets(n).map((p) => hidesMore(newEcon(n), p))).size === 2)!;
  const tree = thickets(seed).find((p) => hidesMore(newEcon(seed), p))!;
  const bare = thickets(seed).find((p) => !hidesMore(newEcon(seed), p))!;
  const holding = (p: Place, keeper?: Person, over: Partial<Econ> = {}) =>
    at(seed, p, { stores: full(20), holdings: { [p.id]: { worked: {} } }, people: [...START_PEOPLE.slice(0, 2), ...(keeper ? [{ ...keeper, job: p.id }] : [])], ...over });
  const pass = (s: Econ, n: number) => {
    for (let i = 0; i < n; i++) s = rest({ ...s, at: worldOf(seed).camp, stores: full(20) }, 1);
    return s;
  };

  it('stand in about half of all thickets, and nobody can tell which', () => {
    const found = Array.from({ length: 60 }, (_, i) => newEcon(i + 1)).flatMap((s) => worldOf(s.seed).places.filter((p) => p.spot === 'thicket').map((p) => hidesMore(s, p)));
    expect(found.filter(Boolean).length / found.length).toBeGreaterThan(0.42);
    expect(found.filter(Boolean).length / found.length).toBeLessThan(0.58);
    for (const p of [tree, bare]) {
      const s = holding(p, guest('forager'));
      expect([titleOf(s, p), hasFocus(s, p), exploreIn(s, p)]).toEqual(['Thicket', true, exploreIn(holding(tree, guest('forager')), tree)]);
      expect(dailyOf(s, p)).toEqual(spotDef('thicket').daily);
    }
  });

  it('are not in every thicket: a plain one is never overrun, pays its Keeper in full, and says so once searched', () => {
    let s = setFocus(holding(bare, guest('forager')), bare, 'explore');
    s = pass(s, exploreIn(s, bare)!);
    expect([isSettled(s, bare), layerWaits(s, bare), titleOf(s, bare)]).toEqual([true, false, 'Thicket']);
    expect(s.log.at(-1)!.text).toMatch(/Nothing lies above/);
    expect(isCleared(pass(holding(bare), 60), bare)).toBe(true);
    const k = guest('forager');
    expect(yieldOf(holding(bare, k), bare, k)[0].bonus).toBeCloseTo(spotDef('thicket').daily.wood! * (k.attributes.knack / ECON.attributeTop));
  });

  it('are climbed layer by layer: the wood goes on while each waits, and there is more of it and heartwood after', () => {
    let s = holding(tree, guest('forager'));
    expect(knowsWeapon(s, weaponDef('heartBow'))).toBe(true);
    expect(knowsWeapon({ ...s, stores: { ...s.stores, heartwood: 0 } }, weaponDef('heartBow'))).toBe(false);
    const pay = [dailyOf(s, tree)];
    for (const layer of [2, DEEPEST]) {
      s = setFocus(s, tree, 'explore');
      s = pass(withDepth(s, tree, { infested: 0 }), exploreIn(s, tree)!);
      expect([layerWaits(s, tree), depthOf(s, tree).found, titleOf(s, tree)]).toEqual([true, layer, 'Great tree']);
      s = withDepth(s, tree, { infested: 0 });
      expect(s.log.map((l) => l.text).join()).toMatch(layer === 2 ? /A great tree was found in the thicket\. Cutting goes on/ : /A way further up was found in the great tree/);
      expect(payOf({ ...s, tools: 100 }, tree).wood).toBeGreaterThanOrEqual(pay.at(-1)!.wood!);
      expect(needsOf(s)).toContainEqual(expect.objectContaining({ id: 'depth', title: layer === 2 ? 'Way up found' : 'Higher way up found', note: 'Clear it for a higher yield' }));
      s = clearNow({ ...s, at: tree.at });
      pay.push(dailyOf(s, tree));
    }
    for (const r of ['wood', 'heartwood'] as const) for (const i of [1, 2]) expect(pay[i][r]).toBeGreaterThan(pay[i - 1][r] ?? 0);
    expect(knowsWeapon({ ...s, stores: { ...s.stores, heartwood: 0 } }, weaponDef('heartBow'))).toBe(true);
    expect(knowsIron({ ...s, stores: { ...s.stores, iron: 0 } })).toBe(false);
    expect([isSettled(s, tree), isCleared(pass(s, 60), tree)]).toEqual([true, true]);
  });

  it('are overrun when nobody guards them, later with a Ranger at camp, and can be won back', () => {
    const s = holding(tree);
    expect(overrunIn(s, tree)).toBe(ECON.depth.overrunDays);
    expect(overrunIn({ ...s, people: [...s.people, { ...guest('forager'), job: 'ranger' }] }, tree)!).toBeGreaterThan(ECON.depth.overrunDays);
    const lost = pass(s, ECON.depth.overrunDays);
    expect([isOverrun(lost, tree), isCleared(lost, tree), payOf(lost, tree)]).toEqual([true, false, {}]);
    const back = clearNow({ ...lost, at: tree.at });
    expect([isCleared(back, tree), back.log.at(-1)!.text]).toEqual([true, 'Thicket won back.']);
  });

  it('train a Keeper by their focus: Knack for wood, Agility to explore, Strength to guard', () => {
    const who = guest('mason');
    const uses = (['yield', 'explore', 'guard'] as const).map((f) => usedBy(setFocus(holding(tree, who), tree, f), { ...who, job: tree.id }));
    expect(uses).toEqual([['knack'], ['agility'], ['strength']]);
  });

  it('can be fought through to the crown and retaken by a squad with heartwood in its hands', () => {
    let s = holding(tree, undefined, { people: trio, weapons: [...newEcon(seed).weapons, 'stoneSpear', 'longBow', 'heartShield', 'heartBow'] });
    for (const change of [findLayer, overrun, findLayer]) {
      const inside = throughLevels(enter({ ...change(s, tree), wounds: {} }));
      expect(hasWon(inside)).toBe(true);
      s = leave(inside);
      expect(needsClearing(s, tree)).toBe(false);
    }
    expect(isSettled(s, tree)).toBe(true);
    expect(mapOf(s, tree).chambers.at(-1)!.name).toBe('The crown');
  });

  it('leave heartwood in the haul, and iron only in mines', () => {
    const hauls = (p: Place) => Array.from({ length: 60 }, (_, i) => prizeOf({ ...newEcon(seed), seed: i }, p, 2).haul).filter((x) => x);
    expect(hauls(tree).every((x) => x!.heartwood! > 0 && !x!.iron)).toBe(true);
    expect(hauls(mine).every((x) => x!.iron! > 0 && !x!.heartwood)).toBe(true);
  });
});

describe('heartwood', () => {
  it('makes a bow, and a shield that takes 1 off every hit on whoever holds it, on top of their armor', () => {
    const rich: Econ = { ...newEcon(SEED), people: trio, stores: full(20), built: { workshop: 0, forge: 2, rack: 0, hut: 0 } };
    const s = makeWeapon(makeWeapon(rich, 'heartBow'), 'heartShield');
    expect(s.weapons).toEqual(expect.arrayContaining(['heartBow', 'heartShield']));
    const [who] = trio;
    const bare = { ...s, armor: {} };
    expect(gearOf(pickWeapon(bare, who.id, 'heartShield'), who).armor).toBe(gearOf(pickWeapon(bare, who.id, 'huntingKnife'), who).armor! + 1);
    expect(gearOf(pickWeapon({ ...bare, armor: { [who.id]: 'barkPlate' } }, who.id, 'heartShield'), who).armor).toBe(2);
  });

  it('never comes from a visitor', () => {
    const s: Econ = { ...newEcon(SEED), people: [...START_PEOPLE, { ...guest('mason'), job: 'trader', attributes: { strength: 1, agility: 1, knack: 1, wits: 10 } }] };
    expect(ordersOf(s)).toContain('iron');
    expect(ordersOf(s)).not.toContain('heartwood');
  });
});
