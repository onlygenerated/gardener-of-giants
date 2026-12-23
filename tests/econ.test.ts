import { describe, expect, it } from 'vitest';
import { BUILDINGS, ECON, GIANTS, RES, SIZES, SPOTS, buildingDef, spotDef, type ResId } from '../src/econ/data';
import { estimateOf, halves, headsUpOf, knownOf, matchOf, needsOf, payStateOf, perDay, rationsOf, shelvesOf, titleOf } from '../src/econ/advisor';
import {
  build, buildOutpost, canTrade, clearNow, clearedPlaces, dailyOf, dayOf, emptyPlaces, field, fillPlaces, giantAt, giantsOf, giveJob, guessTurns, hasLeft, holdsOf, homeField, inReach, income, isCleared, isWorn, keepersOf, makeWeapon, mostOf, newEcon,
  canGrow, choicesFor, growthOf, healthOf, jobBlock, levelUp, loadOf, loadsOf, makeGood, makerOf, pickStrongest, pickWeapon, setGoal, wear, nameOf, offerBed, offerOf, outpostBlock, packGood, outpostCost, packNow, packSize, payOf, rationsFor, reachLeft, repair, rest, richness, roads, route, SCOUT_STEPS, setLead, squadOf, step, strengthOf, trade, yieldOf, type Econ,
} from '../src/econ/economy';
import { START_WEAPONS, WEAPONS, bestLoad, loadPower } from '../src/econ/gear';
import { GOODS, GUESTS, START_PEOPLE, VISITORS, type Job, type Person } from '../src/econ/people';
import { WORLD_SIZE, hexOf, nearOf, worldOf, type EconWorld, type Place } from '../src/econ/world';
import { XP } from '../src/camp/levels';
import { hexDistance } from '../src/hex/hex';
import { turn, walkTo } from './econBot';

// The economy sandbox's rules: the one big map, what scouts find and what the player is told, how far a pack goes,
// outposts, what cleared places pay, and what happens to a squad that goes in unprepared.

/** The rules are tested in the world of seed 1. */
const WORLD = worldOf(1);
const { corpses: CORPSES, open: OPEN } = WORLD;
/** The ordinary places nearest camp, one of each of the first kinds among them. */
const home = WORLD.places.filter((p) => p.spot && p.far <= SCOUT_STEPS);
const spot = (id: string) => home.find((p) => p.spot === id)!;
const all = new Uint8Array(OPEN.length).fill(1);
const full = (n = 60) => Object.fromEntries(RES.map((r) => [r.id, n])) as Record<ResId, number>;
const holdings = (places: Place[]) => Object.fromEntries(places.map((p) => [p.id, { worked: {} }]));
/** A game with the whole map known and full stores. */
const rich = (over: Partial<Econ> = {}): Econ => ({ ...newEcon(1), explored: all, stores: full(), ...over });
/** The squad standing on a place, having come from the hex on the way home from it. */
function on(p: Place, over: Partial<Econ> = {}): Econ {
  const s = rich({ pack: 20, ...over });
  const prev = nearOf(p.at).find((n) => n >= 0 && OPEN[n] === 1 && homeField(s).dist[n] >= 0 && n !== p.beyond)!;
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
const quarryAt = spot('quarry').at;
const guest = (id: string, job: Job = 'free'): Person => ({ ...GUESTS.find((g) => g.id === id)!, job });
/** The first two heroes ready to go out, and someone on each of these places. */
const busy = (...places: Place[]): Person[] => [...START_PEOPLE.slice(0, 2), ...places.map((p, i) => ({ ...GUESTS[i], job: p.id }))];
const armed = (...ids: string[]) => ({ weapons: [...START_WEAPONS, ...ids] });
/** What a camp with its first forge can carry, from everyday stuff alone. */
const FORGE_1 = strengthOf({ ...newEcon(1), ...armed('stoneSpear', 'longBow') });

describe('the overland', () => {
  const seeds = Array.from({ length: 60 }, (_, i) => i + 1);

  it('is a new land for each seed, and the same one for the same seed', () => {
    const lands = seeds.map((seed) => worldOf(seed).board.terrain.join(''));
    expect(new Set(lands).size).toBe(seeds.length);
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

  it('has a way to every place, some of it only through a corpse', () => {
    for (const seed of seeds) {
      const w = worldOf(seed);
      const met = flood(w, true);
      for (const p of w.places) expect(met.has(p.at), `seed ${seed}, place ${p.id}`).toBe(true);
      const free = flood(w, false);
      expect(w.places.some((p) => !free.has(p.at)), `seed ${seed}`).toBe(true);
    }
  });

  it('puts the first places and a corpse within the first scouted ring', () => {
    for (const seed of seeds) {
      const s = newEcon(seed);
      const found = worldOf(seed).places.filter((p) => s.read[p.id]);
      expect(found.map((p) => p.spot ?? 'corpse'), `seed ${seed}`).toEqual(expect.arrayContaining(['garden', 'thicket', 'quarry', 'stream', 'orchard', 'corpse']));
    }
  });

  it('is more dangerous the farther a place is from the first camp', () => {
    for (const seed of seeds) {
      const { corpses, places } = worldOf(seed);
      corpses.forEach((p, i) => i && expect(p.danger, `seed ${seed}`).toBeGreaterThanOrEqual(corpses[i - 1].danger));
      expect(corpses[0].danger).toBeLessThanOrEqual(FORGE_1);
      for (const p of places) if (p.spot && p.far <= SCOUT_STEPS) expect(p.danger, `seed ${seed}`).toBeLessThanOrEqual(strengthOf(newEcon(1)));
    }
  });

  it('deals the giants anew for each seed, with the six nearest all different', () => {
    for (let seed = 1; seed <= 20; seed++) expect(new Set(giantsOf(seed).slice(0, 6).map((g) => g.id)).size).toBe(6);
    expect(giantsOf(5)).toEqual(giantsOf(5));
    expect(new Set(Array.from({ length: 20 }, (_, i) => giantsOf(i + 1)[0].id)).size).toBeGreaterThan(3);
  });
});

describe('scouting', () => {
  it('starts with every place within a day there and back of camp, and no other', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = newEcon(seed);
      const w = worldOf(seed);
      const steps = field(s, [w.camp]).dist;
      for (const p of w.places) expect(s.read[p.id], `seed ${seed}, place ${p.id}`).toBe(steps[p.at] >= 0 && steps[p.at] <= SCOUT_STEPS ? 3 : 0);
    }
    expect(SCOUT_STEPS * 2 * ECON.hexTurns).toBe(ECON.scoutDays * ECON.turnsPerDay);
  });

  it('covers the same ring around a new outpost', () => {
    const site = WORLD.places.find((p) => p.spot && p.far > 2 * SCOUT_STEPS)!;
    const s = on(site, { holdings: holdings([site, ...CORPSES]), pack: 40 });
    const built = buildOutpost(s);
    const steps = field(built, [site.at]).dist;
    const fresh = WORLD.places.filter((p) => built.read[p.id] && !s.read[p.id]);
    expect(fresh.length).toBeGreaterThan(0);
    for (const p of WORLD.places) if (steps[p.at] >= 0 && steps[p.at] <= SCOUT_STEPS) expect(built.read[p.id]).toBe(3);
    for (const p of fresh) expect(steps[p.at]).toBeLessThanOrEqual(SCOUT_STEPS);
  });

  it('tells more about a place step by step, and nothing about how big or dangerous a corpse is', () => {
    const quarry = spot('quarry');
    const s = { ...newEcon(1), explored: all, read: new Uint8Array(WORLD.places.length) };
    const known = (p: Place, over: Partial<Econ> = {}) => [knownOf({ ...s, ...over }, p), titleOf({ ...s, ...over }, p), !!estimateOf({ ...s, ...over }, p)];
    const one = Uint8Array.from(WORLD.places, () => 1);
    expect(known(quarry, { explored: new Uint8Array(OPEN.length) })).toEqual(['unseen', 'Unknown place', false]);
    expect(known(quarry)).toEqual(['unknown', 'Unknown place', false]);
    expect(known(quarry, { read: one })).toEqual(['scouted', 'Quarry', true]);
    expect(known(near)).toEqual(['unknown', 'Unknown place', false]);
    expect(known(near, { read: one })).toEqual(['scouted', 'Something huge', false]);
    expect(known(near, { visited: one })).toEqual(['visited', 'Unknown giant', false]);
    expect(known(near, { holdings: holdings([near]) })).toEqual(['cleared', giantAt(s, near)!.name, false]);
    // The warnings at the entrance are the same whichever giant it is, so they give nothing away.
    for (const pack of [2, 5, 20]) {
      const there = on(near, { pack });
      const told = (p: Place) => [headsUpOf(there), rationsOf(there, p)];
      expect(told({ ...near, danger: 9 })).toEqual(told(near));
      expect(rationsOf(there, near).inside).toBeNull();
    }
  });
});

describe('reach', () => {
  it('lets the pack decide how far the squad goes, and never strands it', () => {
    const s = rich();
    const far = [...WORLD.places].reverse().find((p) => p.spot)!;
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
    const pass = CORPSES.find((p) => p.beyond !== undefined)!;
    const beyond = pass.beyond!;
    const s = on(pass);
    expect(s.prev).not.toBe(beyond);
    expect(step(s, beyond)).toBe(s);
    expect(step(s, s.prev).at).toBe(s.prev);
    expect(step({ ...s, holdings: holdings([pass]) }, beyond).at).toBe(beyond);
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
    expect(outpostBlock({ ...there, stores: full(0) })).toMatch(/too little/);
  });

  it('have a crew that keeps the nearest places as an average Keeper, even when camp is hungry', () => {
    const hungry = { ...s, hungry: 1 };
    expect(keepersOf(hungry).size).toBe(0);
    const crewed = { ...hungry, outposts: [site.at] };
    expect(keepersOf(crewed).get(site.id)).toBe('crew');
    expect(keepersOf(crewed).size).toBe(ECON.outpostCrew);
    for (const x of yieldOf(crewed, site, 'crew')) expect(x.bonus).toBeCloseTo((x.most - x.base) / 2);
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
  it('stop nobody at the entrance, with a warning when food is short or someone is hurt', () => {
    const s = on(near, { pack: 20 });
    expect(headsUpOf(s)).toEqual({ hurt: [], worn: false });
    expect(rationsOf(s, near).short).toBe(false);
    expect(rationsOf({ ...s, pack: 1.5 }, near).short).toBe(true);
    expect(headsUpOf({ ...s, wounds: { hunter: 3 } }).hurt).toMatchObject([{ who: { name: 'Hunter' }, now: 11, of: 14 }]);
    expect(headsUpOf({ ...s, tools: 10 }).worn).toBe(true);
  });

  it('are weighed up in a word, and the rations at any entrance add up as shown', () => {
    const s = on(near);
    const word = (danger: number) => matchOf(s, { ...near, danger }).word;
    const you = strengthOf(s);
    expect([0, you - 2, you, you + 1, you + 3].map(word)).toEqual(['Easy', 'Easy', 'Even', 'Hard', 'Very hard']);
    for (const p of home) for (const pack of [2.4, 5, 9]) {
      const x = rationsOf(on(p, { pack }), p);
      expect(x.left).toBe(Math.max(0, x.pack - x.inside! - x.home));
    }
    expect([0, 0.5, 3, 3.5, 2.2].map(halves)).toEqual(['0', '½', '3', '3½', '2']);
  });

  it('can be cleared at once in the playtest view, whatever the danger, for giant parts and a unique find', () => {
    const s = on(near, { pack: 1.5 });
    const done = clearNow(s);
    expect(isCleared(done, near)).toBe(true);
    const giant = giantAt(s, near)!;
    const { item } = giant;
    if ('id' in item) expect(done.items).toEqual([item.id]);
    else expect(done.weapons).toContain(item.weapon);
    // Nobody walks it, so everything in it goes to camp. What the squad already took is not paid again.
    for (const [r, n] of Object.entries(holdsOf(s, near)) as [ResId, number][]) expect(done.stores[r]).toBe(s.stores[r] + n);
    expect(hasLeft(done, near)).toBe(false);
    expect(clearNow({ ...s, left: { [near.id]: { silk: 1 } } }).stores).toEqual({ ...s.stores, silk: s.stores.silk + 1 });
    for (const p of WORLD.places.filter((x) => x.spot)) for (const r of Object.keys(payOf({ ...s, holdings: holdings([p]) }, p))) if (r !== 'silk') expect(RES.find((x) => x.id === r)!.kind).toBe('everyday');
    expect([done.turn, done.people, done.pack]).toEqual([s.turn, s.people, s.pack]);
  });

  it('thin as they are worked, down to a floor, while ordinary places do not', () => {
    // The Weaver has all the Knack there is, so the giant gives the most it can.
    let s = rich({ people: [...START_PEOPLE.slice(0, 2), guest('weaver', near.id)], holdings: holdings([near, spot('quarry')]), stores: { ...full(0), food: 60 } });
    const gives = giantAt(s, near)!.gives;
    expect(payOf(s, near)).toEqual(mostOf(s, near));
    const alone = rest({ ...s, people: START_PEOPLE }, ECON.halfLife);
    s = rest(s, ECON.halfLife);
    expect(richness(s, near, gives)).toBeCloseTo(0.5);
    expect(richness(alone, near, gives)).toBeCloseTo(0.5 ** 0.5);
    s = { ...s, holdings: { ...s.holdings, [near.id]: { worked: { [gives]: 100 } } } };
    expect(richness(s, near, gives)).toBe(ECON.floor);
    expect(payOf(s, spot('quarry'))).toEqual(dailyOf(s, spot('quarry')));
  });
});

describe('ordinary places', () => {
  it('pay more and take longer the bigger they are', () => {
    const s = rich();
    const [small, fair, large] = SIZES.map((_, size) => ({ ...spot('quarry'), size }));
    expect(dailyOf(s, fair)).toEqual(spotDef('quarry').daily);
    expect(dailyOf(s, small).stone!).toBeLessThan(dailyOf(s, fair).stone!);
    expect(dailyOf(s, large).stone!).toBeGreaterThan(dailyOf(s, fair).stone!);
    expect(guessTurns(s, large)).toBeGreaterThan(guessTurns(s, small));
  });
});

describe('the store shelves', () => {
  const shelf = (s: Econ, id: ResId) => shelvesOf(s).find((x) => x.id === id);
  it('add up to what the next day really brings', () => {
    let s = rich({ holdings: holdings(home), stores: { ...full(0), food: 5 } });
    for (const x of shelvesOf(s)) expect(x.net, x.id).toBeCloseTo((income(s)[x.id] ?? 0) - (x.id === 'food' ? s.people.length * ECON.eats : 0));
    const net = shelf(s, 'wood')!.net;
    for (let n = 0; n < 2; n++) s = rest(s, 1);
    expect(Math.abs(s.stores.wood - 2 * net)).toBeLessThanOrEqual(home.length);
  });

  it('warn of food running out and of full stores, and leave out giant parts never found', () => {
    const s = rich({ stores: { ...full(0), food: 12 } });
    expect(shelf(s, 'food')).toMatchObject({ net: -6, emptyIn: 2, note: 'Runs out in 2 days', tone: 'bad' });
    expect(shelf(s, 'resin')).toBeUndefined();
    const heaped = rich({ holdings: holdings([spot('thicket')]), stores: full(20) });
    expect(shelf(heaped, 'wood')!.note).toMatch(/goes to waste/);
  });
});

describe('weapons', () => {
  it('are what makes the squad strong, and the forge only lets camp make them', () => {
    const s = rich({ built: { workshop: 0, forge: 0, rack: 0, hut: 0 } });
    expect(makeWeapon(s, 'stoneSpear')).toBe(s);
    const forge = build(s, 'forge');
    expect(forge.built.forge).toBe(1);
    expect(strengthOf(forge)).toBe(strengthOf(s));
    const made = makeWeapon(forge, 'stoneSpear');
    expect(strengthOf(made)).toBeGreaterThan(strengthOf(forge));
    expect(made.stores.stone).toBe(forge.stores.stone - 4);
    expect(makeWeapon(made, 'stoneSpear')).toBe(made);
    expect(makeWeapon(made, 'emberSpear')).toBe(made);
  });

  it('fill a hand each, or both, and a hero takes the stronger choice', () => {
    expect(bestLoad(['boneSpear', 'stoneSpear', 'huntingBow'], 'hunter').map((w) => w.id)).toEqual(['stoneSpear', 'huntingBow']);
    expect(bestLoad(['stoneSpear', 'longBow', 'emberSpear'], 'hunter').map((w) => w.id)).toEqual(['emberSpear']);
    expect(bestLoad([], 'brewer')).toEqual([]);
  });

  it('can match the most dangerous giant, and each has a way to camp', () => {
    const every = WEAPONS.map((w) => w.id);
    expect(loadPower(bestLoad(every, 'hunter')) + loadPower(bestLoad(every, 'brewer'))).toBeGreaterThanOrEqual(ECON.corpseDangerMost);
    const found = GIANTS.flatMap((g) => ('weapon' in g.item ? [g.item.weapon] : []));
    for (const w of WEAPONS) expect(START_WEAPONS.includes(w.id) || found.includes(w.id) || (!!w.cost && w.forge! <= buildingDef('forge').levels.length), w.id).toBe(true);
  });
});

describe('the materials', () => {
  it('are four everyday ones, five giant parts and two unknown', () => {
    expect(['everyday', 'part', 'unknown'].map((k) => RES.filter((r) => r.kind === k).length)).toEqual([4, 5, 2]);
  });

  it('are all given by some giant or place, and the unknown ones are asked for nowhere', () => {
    const given = new Set([...GIANTS.flatMap((g) => [g.gives, g.oddity, 'silk']), ...SPOTS.flatMap((p) => Object.keys(p.daily))]);
    for (const r of RES) expect(given.has(r.id), r.id).toBe(true);
    const costs = [...BUILDINGS.flatMap((b) => b.levels.map((l) => l.cost)), ...WEAPONS.map((w) => w.cost ?? {}), ECON.repairCost, ECON.outpostCost];
    for (const c of costs) for (const r of Object.keys(c)) expect(RES.find((x) => x.id === r)!.kind).not.toBe('unknown');
  });

  it('count both shares for a giant that gives silk', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const s = newEcon(seed);
      const whale = worldOf(seed).corpses.find((p) => giantAt(s, p)!.id === 'skywhale')!;
      expect(dailyOf(s, whale)).toEqual({ silk: ECON.corpseDaily.own + ECON.corpseDaily.silk });
    }
  });
});

describe('what needs you at camp', () => {
  const ids = (s: Econ) => needsOf(s).map((n) => n.id);
  it('is food first, then the tools, then the store that fills up soonest', () => {
    expect(ids(rich({ stores: { ...full(0), food: 28 }, holdings: holdings([spot('garden')]), people: busy(spot('garden')) }))).toEqual([]);
    expect(ids(rich({ stores: { ...full(0), food: 5 } }))).toEqual(['food']);
    const all3 = rich({ tools: 60, holdings: holdings([spot('thicket')]), people: busy(spot('thicket')), stores: { ...full(0), food: 5, wood: 18 } });
    expect(ids(all3)).toEqual(['food', 'tools', 'full']);
    expect(needsOf(all3)[2]).toMatchObject({ title: 'Wood nearly full', note: 'Full tomorrow' });
  });

  it('says when the weapon you save for can be made, and when someone can reach a level', () => {
    const s = rich({ goal: 'stoneSpear', growth: { hunter: { xp: XP.level2, level: 1, path: null } } });
    expect(ids(s)).toEqual(['level']);
    const forged = { ...s, built: { ...s.built, forge: 1 } };
    expect(needsOf(forged)[0].title).toBe('Stone spear can be made');
    expect(makeWeapon(forged, 'stoneSpear').goal).toBeNull();
    expect(setGoal(s, 'stoneSpear').goal).toBeNull();
  });

  it('writes a daily change to the nearest half', () => {
    expect([4, 0.5, -2.5, 0.1, 0, -6].map(perDay)).toEqual(['+4', '+½', '−2½', '+¼', '+0', '−6']);
  });
});

describe('camp', () => {
  it('lives on the garden alone', () => {
    const s = rest({ ...newEcon(1), holdings: holdings([spot('garden')]), stores: full(0) }, 40);
    expect(s.people).toHaveLength(3);
    expect(s.hungry).toBe(0);
    expect(dayOf(s)).toBe(41);
  });

  it('gives half with worn tools, but not less for want of a Keeper, and says why', () => {
    const thicket = spot('thicket');
    const s = rich({ people: busy(thicket), holdings: holdings(home), stores: { ...full(0), food: 30 } });
    expect([...keepersOf(s).keys()]).toEqual([thicket.id]);
    const why = (x: Econ) => payStateOf(x, thicket, keepersOf(x));
    expect(why(s)).toEqual({ keeper: s.people[2], hungry: false, worn: false, thinning: false });
    expect(why({ ...s, people: START_PEOPLE })).toEqual({ keeper: undefined, hungry: false, worn: false, thinning: false });
    expect(why({ ...s, hungry: 1, tools: 10 })).toMatchObject({ keeper: s.people[2], hungry: true, worn: true });
    expect(payOf({ ...s, tools: 10 }, spot('garden'))).toEqual(payOf(s, spot('garden')));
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
    expect(rest(s, ECON.guestEvery).people).toHaveLength(4);
    const starved = rest({ ...s, people: [...START_PEOPLE, guest('mason'), guest('weaver')], stores: full(0) }, 10);
    expect(starved.people).toEqual(START_PEOPLE);
  });
});

describe('Keepers', () => {
  const s = rich({ holdings: holdings([...home, near]) });
  const [garden, thicket, stream] = [spot('garden'), spot('thicket'), spot('stream')];
  const bonus = (p: Place, who: Person) => yieldOf(s, p, who).reduce((n, x) => n + x.bonus, 0);

  it('add to a default yield, up to double it', () => {
    const fair = { ...thicket, size: 1 };
    expect(yieldOf(s, fair, undefined)).toEqual([{ id: 'wood', base: 2.5, bonus: 0, most: 5 }]);
    const best = { ...guest('mason'), fight: [5, 1, 1] as [number, number, number] };
    expect(yieldOf(s, fair, best)[0]).toMatchObject({ base: 2.5, bonus: 2.5 });
    expect(yieldOf(s, fair, guest('mason'))[0].bonus).toBeCloseTo(2);
    for (const p of [...home, near]) for (const g of GUESTS) for (const x of yieldOf(s, p, { ...g, job: p.id })) {
      expect(x.bonus).toBeGreaterThan(0);
      expect(x.base + x.bonus).toBeLessThanOrEqual(x.most + 1e-9);
    }
  });

  it('cannot make the garden feed everyone, which gives 7 food without one', () => {
    expect(dailyOf(s, garden)).toEqual({ food: 7, fiber: 1 });
    expect(mostOf(s, garden)).toEqual({ food: 10, fiber: 2 });
    expect(giveJob(s, 'spotter', garden.id).people[2].job).toBe(garden.id);
  });

  it('need Strength for wood and stone, Agility for food and fiber, and Knack for giant parts', () => {
    const [mason, forager, weaver] = [guest('mason'), guest('forager'), guest('weaver')];
    expect(bonus(thicket, mason)).toBeGreaterThan(bonus(thicket, forager));
    expect(bonus(stream, forager)).toBeGreaterThan(bonus(stream, mason));
    expect(bonus(near, weaver)).toBeGreaterThan(bonus(near, mason));
  });

  it('are sent where they add the most', () => {
    const sent = fillPlaces({ ...s, holdings: holdings([thicket, stream]), people: [...START_PEOPLE.slice(0, 2), guest('mason'), guest('forager')] });
    expect(sent.people.slice(2).map((x) => x.job)).toEqual([thicket.id, stream.id]);
  });

  it('add nothing while camp is hungry, and the default goes on', () => {
    const kept = giveJob(s, 'spotter', stream.id);
    expect(payOf(kept, stream).food).toBeGreaterThan(dailyOf(s, stream).food!);
    expect(payOf({ ...kept, hungry: 1 }, stream)).toEqual(dailyOf(s, stream));
  });
});

describe('people', () => {
  const s = rich({ holdings: holdings(home) });
  const [thicket, quarry] = [spot('thicket'), spot('quarry')];

  it('are given one job each, and take it over from whoever had it', () => {
    const one = giveJob(s, 'spotter', thicket.id);
    expect([...keepersOf(one).keys()]).toEqual([thicket.id]);
    const moved = giveJob(one, 'spotter', quarry.id);
    expect([...keepersOf(moved).keys()]).toEqual([quarry.id]);
    const both = giveJob({ ...one, people: [...one.people, guest('mason')] }, 'mason', thicket.id);
    expect(both.people.map((x) => x.job)).toEqual(['trip', 'trip', 'free', thicket.id]);
    expect(giveJob(s, 'spotter', near.id)).toBe(s);
  });

  it('go to the best places when sent all at once, and leave those of an outpost crew alone', () => {
    const sent = fillPlaces({ ...s, people: [...START_PEOPLE, guest('mason')] });
    expect(keepersOf(sent).size).toBe(2);
    expect(emptyPlaces(sent)).toHaveLength(emptyPlaces(s).length - 2);
    const crewed = { ...s, outposts: [quarry.at] };
    const own = [...keepersOf(crewed).keys()];
    expect(own).toHaveLength(ECON.outpostCrew);
    expect(keepersOf(giveJob(crewed, 'spotter', own[0])).size).toBe(ECON.outpostCrew + 1);
  });

  it('go out one to three at a time, chosen at camp, and eat for as many as they are', () => {
    const three = giveJob(s, 'spotter', 'trip');
    expect(squadOf(three)).toHaveLength(3);
    expect(rationsFor(three, ECON.turnsPerDay)).toBe(3 * ECON.eats);
    expect(jobBlock({ ...three, people: [...three.people, guest('mason')] }, 'mason', 'trip')).toMatch(/full/);
    const alone = giveJob(s, 'hunter', 'free');
    expect(alone.lead).toBe('brewer');
    expect(inReach(alone).reduce((a, b) => a + b, 0)).toBeGreaterThan(inReach(s).reduce((a, b) => a + b, 0));
    expect(jobBlock(alone, 'brewer', 'free')).toMatch(/has to go/);
    expect(jobBlock(on(quarry), 'brewer', 'free')).toMatch(/at camp/);
    expect(squadOf(setLead(s, 'brewer')).map((x) => x.id)).toEqual(['brewer', 'hunter']);
  });

  it('never carry the same weapon twice, and a guest takes what the heroes leave', () => {
    const start = giveJob(s, 'spotter', 'trip');
    expect(strengthOf(start)).toBe(4);
    const armedGuest = { ...s, ...armed('emberSpear'), people: [...START_PEOPLE.slice(0, 2), guest('mason', 'trip')] };
    const carried = loadsOf(armedGuest).flatMap((x) => x.load.map((w) => w.id));
    expect(new Set(carried).size).toBe(carried.length);
    expect(loadsOf(armedGuest)[2].load.map((w) => w.id).sort()).toEqual(['boneSpear', 'huntingBow']);
  });

  it('size up what they find as well as the sharpest of them can', () => {
    const blank = { ...s, holdings: {}, read: new Uint8Array(WORLD.places.length), finder: {} };
    const beside = (x: Econ) => step({ ...x, pack: 20 }, nearOf(x.at).find((n) => n >= 0 && OPEN[n] === 1)!);
    const at = { ...blank, at: quarry.at, prev: quarry.at };
    const clear = beside(at);
    expect([clear.read[quarry.id], clear.finder[quarry.id]]).toEqual([3, 'Brewer']);
    const vague = beside({ ...at, people: START_PEOPLE.slice(0, 1) });
    expect([vague.read[quarry.id], vague.finder[quarry.id]]).toEqual([1, 'Hunter']);
    expect(estimateOf(vague, quarry)).toEqual({ level: 1, gives: ['stone'], holds: ['stone'] });
    expect(estimateOf({ ...vague, read: vague.read.map((n) => n && 2) }, quarry)).toMatchObject({ size: expect.any(String), time: expect.any(String) });
    expect(estimateOf(clear, quarry)).toMatchObject({ safe: true, daily: yieldOf(s, quarry, undefined), harvest: holdsOf(s, quarry) });
    // A sharper look replaces a vague one, and a duller one changes nothing.
    expect(beside({ ...vague, at: quarry.at, people: START_PEOPLE }).finder[quarry.id]).toBe('Brewer');
    expect(beside({ ...clear, at: quarry.at, people: START_PEOPLE.slice(0, 1) }).finder[quarry.id]).toBe('Brewer');
  });
});

describe('heroes and gear', () => {
  const s = rich({ ...armed('emberSpear', 'longBow'), people: [...START_PEOPLE.slice(0, 2), guest('mason', 'trip')] });
  const held = (x: Econ, id: string) => loadsOf(x).find((l) => l.who.id === id)!.load.map((w) => w.id).sort();

  it('carry what the player picks, one of each and no more than two hands', () => {
    expect(held(s, 'hunter')).toEqual(['emberSpear']);
    const knife = pickWeapon(s, 'hunter', 'huntingKnife');
    expect(held(knife, 'hunter')).toEqual(['huntingKnife']);
    const bow = pickWeapon(knife, 'hunter', 'huntingBow');
    expect(held(bow, 'hunter')).toEqual(['huntingBow', 'huntingKnife']);
    expect(strengthOf(bow)).not.toBe(strengthOf(s));
    expect(held(pickWeapon(bow, 'hunter', 'emberSpear'), 'hunter')).toEqual(['emberSpear']);
    expect(held(pickStrongest(bow, 'hunter'), 'hunter')).toEqual(['emberSpear']);
    // Taking it from the hunter leaves the hunter to pick again.
    const taken = pickWeapon(bow, 'mason', 'huntingBow');
    expect(held(taken, 'mason')).toContain('huntingBow');
    expect(held(taken, 'hunter')).not.toContain('huntingBow');
    const all = loadsOf(taken).flatMap((x) => x.load.map((w) => w.id));
    expect(new Set(all).size).toBe(all.length);
  });

  it('only take what they know, what camp owns, and at camp', () => {
    expect(pickWeapon(s, 'brewer', 'boneSpear')).toBe(s);
    expect(pickWeapon(s, 'hunter', 'ribLance')).toBe(s);
    const out = on(spot('quarry'));
    expect(pickWeapon(out, 'hunter', 'huntingKnife')).toBe(out);
    expect(choicesFor(s, START_PEOPLE[1], 'ranged').every((w) => w.hand === 'two' && w.hero === 'brewer')).toBe(true);
    expect(loadOf(s, START_PEOPLE[2]).map((w) => w.id)).toEqual(['longBow']);
  });

  it('share one of each armor', () => {
    const worn = wear(s, 'brewer', 'paddedHide');
    expect(worn.armor).toEqual({ brewer: 'paddedHide' });
    expect(healthOf(worn, START_PEOPLE[0])).toBe(healthOf(s, START_PEOPLE[0]) - 2);
    expect(wear(worn, 'brewer', null).armor).toEqual({});
  });

  it('grow by going along, and take their level at camp', () => {
    const done = clearNow(on(near));
    expect(growthOf(done, 'hunter').xp).toBe(ECON.xpCorpse);
    expect(growthOf(done, 'spotter').xp).toBe(0);
    const ready = { ...s, growth: { hunter: { xp: XP.level2, level: 1, path: null }, mason: { xp: 99, level: 1, path: null } } };
    expect(ready.people.filter((x) => canGrow(ready, x)).map((x) => x.id)).toEqual(['hunter']);
    const grown = levelUp(ready, 'hunter');
    expect(growthOf(grown, 'hunter')).toMatchObject({ level: 2, path: 'tracker' });
    expect(healthOf(grown, START_PEOPLE[0])).toBe(healthOf(ready, START_PEOPLE[0]) + 2);
    expect(levelUp(grown, 'hunter')).toBe(grown);
    expect(strengthOf(grown)).toBe(strengthOf(ready));
  });

  it('make salves and bombs by hand, without the Brewer if need be', () => {
    const made = makeGood(s, 'salve');
    expect([made.goods.salve, made.stores.moss]).toEqual([1, s.stores.moss - GOODS[0].cost.moss!]);
    expect(makerOf(s).id).toBe('brewer');
    expect(makerOf({ ...s, people: [START_PEOPLE[0], guest('weaver')] }).id).toBe('weaver');
    expect(makeGood({ ...s, stores: full(0) }, 'salve').goods.salve).toBe(0);
  });
});

describe('camp jobs', () => {
  it('has a Crafter make things out of the stores, up to a few of each', () => {
    const s = rich({ people: [...START_PEOPLE.slice(0, 2), guest('weaver', 'crafter')], holdings: holdings([spot('garden')]), stores: full(20) });
    const made = rest(s, 10);
    expect(made.goods).toEqual({ salve: ECON.goodsKept, bomb: ECON.goodsKept, torch: ECON.goodsKept });
    expect(made.stores.moss).toBe(20 - ECON.goodsKept * GOODS[0].cost.moss!);
    expect(rest({ ...s, stores: { ...full(0), food: 30 } }, 3).goods.salve).toBe(0);
    let bag = made;
    for (const g of GOODS) bag = packGood(bag, g.id, 9);
    expect(Object.values(bag.bag).reduce((a, b) => a + b, 0)).toBe(ECON.bag);
  });

  it('brings visitors who trade, sooner and better with a Trader, and who may stay', () => {
    const until = (s: Econ) => {
      let n = 0;
      while (!s.visitor && n++ < 20) s = rest(s, 1);
      return { s, n };
    };
    const base = rich({ stores: full(20) });
    const plain = until(base);
    const keen = until({ ...base, people: [...START_PEOPLE.slice(0, 2), guest('piper', 'trader')] });
    expect([plain.n, keen.n]).toEqual([ECON.visitEvery, ECON.visitEveryTrader]);
    for (const { s } of [plain, keen]) {
      const v = s.visitor!;
      const { take, get } = offerOf(s, v);
      const done = trade(s);
      expect(done.stores[v.want]).toBe(s.stores[v.want] - take);
      expect(done.stores[v.give]).toBe(s.stores[v.give] + get);
    }
    const [a, b] = [plain.s, { ...plain.s, people: keen.s.people }].map((s) => offerOf(s, plain.s.visitor!));
    expect(b.get / b.take).toBeGreaterThan(a.get / a.take);
    expect(rest(plain.s, ECON.visitDays).visitor).toBeNull();
    // Away from camp nobody can trade without a Trader there.
    const out = { ...plain.s, at: quarryAt, prev: quarryAt };
    expect([canTrade(out), canTrade({ ...out, people: keen.s.people })]).toEqual([false, true]);
    const host = { ...plain.s, visitor: { ...plain.s.visitor!, id: 'silkPicker' }, built: { ...plain.s.built, hut: 1 } };
    expect(offerBed(host)).toBe(host);
    expect(offerBed({ ...host, visitor: { ...host.visitor, done: 1 } }).people.at(-1)).toMatchObject({ id: 'silkPicker', job: 'free' });
  });

  it('never trade for something nobody knows the use of', () => {
    for (const v of VISITORS) for (const r of [...v.wants, ...v.gives]) expect(RES.find((x) => x.id === r)!.kind).not.toBe('unknown');
  });
});

it.each([3, 4, 5])('can be played from a bare camp into the giants without a shortage (seed %i)', (seed) => {
  let s = newEcon(seed);
  while (dayOf(s) < 50) {
    const next = turn(s);
    expect(next).not.toBe(s);
    s = next;
  }
  const corpses = clearedPlaces(s).filter((p) => p.corpse !== undefined);
  expect(corpses.length).toBeGreaterThanOrEqual(4);
  expect(s.outposts.length).toBeGreaterThanOrEqual(2);
  expect(s.log.filter((l) => /short of food|failed|left camp/.test(l.text))).toEqual([]);
});
