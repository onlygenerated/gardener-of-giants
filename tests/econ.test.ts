import { describe, expect, it } from 'vitest';
import { BUILDINGS, DEPTHS, ECON, FIBERS, FOODS, GIANTS, RES, SIZES, SPOTS, buildingDef, spotDef, type Amounts, type ResId } from '../src/econ/data';
import { itemDef } from '../src/corpse/mossback';
import { mapOf } from '../src/econ/inside';
import { findName, findWorth, siteExtra } from '../src/econ/sites';
import { estimateOf, halves, headsUpOf, knownOf, matchOf, needsOf, payStateOf, perDay, saidAt, shelvesOf, titleOf } from '../src/econ/advisor';
import {
  build, buildOutpost, canTrade, clearNow, clearedPlaces, dailyOf, dayOf, emptyPlaces, elapse, field, fillPlaces, giantAt, giantsOf, giveJob, guessTurns, hasLeft, holdsOf, homeField, income, isCleared, isHungry, isWorn, keepersOf, makeWeapon, mostOf, newEcon,
  HUNGER_NOTE, bank, choicesFor, goodCost, healthOf, jobBlock, learnSkill, loadOf, loadsOf, makeGood, makerOf, pickStrongest, pickWeapon, setGoal, wear, nameOf, offerBed, offerOf, outpostBlock, packGood, outpostCost, payOf, practiceOf, attributeFor, repair, rest, richness, roads, route, SCOUT_STEPS, skillsFor, settle, tradesLeft, lineUp, moveBlock, movePerson, squadOf, step, strengthOf, sum, trade, yieldOf, type Econ,
} from '../src/econ/economy';
import { START_WEAPONS, WEAPONS, bestLoad, loadPower } from '../src/econ/gear';
import { ATTRIBUTE_IDS, FIRST, GOODS, GUESTS, NAMES, SKILL, SKILLS, START, VISITORS, bestOf, comer, goodsOf, starters, visitorDef, type Job, type Person } from '../src/econ/people';
import { WORLD_SIZE, hexOf, nearOf, worldOf, type EconWorld, type Place } from '../src/econ/world';
import { hexDistance } from '../src/hex/hex';
import { turn, walkTo } from './econBot';
import { START_PEOPLE, guest, withA } from './econCast';

// The economy sandbox's rules: the one big map, what scouts find and what the player is told, walking, food and hunger,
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
const rich = (over: Partial<Econ> = {}): Econ => ({ ...newEcon(1), people: START_PEOPLE, explored: all, stores: full(), ...over });
/** The squad standing on a place, having come from the hex on the way home from it. */
function on(p: Place, over: Partial<Econ> = {}): Econ {
  const s = rich(over);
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
/** What an ordinary place holds by its kind and size alone. */
const scaledHolds = (p: Place): Amounts => Object.fromEntries(Object.entries(spotDef(p.spot!).holds).map(([r, n]) => [r, Math.max(1, Math.round(n * SIZES[p.size].pays))]));
const quarryAt = spot('quarry').at;
/** The first two ready to go out, and someone on each of these places. */
const busy = (...places: Place[]): Person[] => [...START_PEOPLE.slice(0, 2), ...places.map((p, i) => guest(GUESTS[i].id, p.id))];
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

  it('has both harder and easier places near camp in every game, with an easy garden', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const near = worldOf(seed).places.filter((p) => p.spot && p.far <= SCOUT_STEPS);
      expect(near.some((p) => p.danger === ECON.hardDanger), `seed ${seed}`).toBe(true);
      expect(near.some((p) => p.spot !== 'garden' && !p.danger), `seed ${seed}`).toBe(true);
      expect(near.find((p) => p.spot === 'garden')!.danger, `seed ${seed}`).toBe(0);
      for (const p of worldOf(seed).places) if (p.spot && p.far > SCOUT_STEPS) expect(p.danger, `seed ${seed}`).not.toBe(ECON.hardDanger);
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
    const s = on(site, { holdings: holdings([site, ...CORPSES]) });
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
  });
});

describe('walking', () => {
  it('goes to any ground the squad knows, however far, on an empty store', () => {
    const s = rich({ holdings: holdings(CORPSES), stores: full(0) });
    const far = [...WORLD.places].reverse().find((p) => p.spot)!;
    expect(route(s, far.at)!.length).toBeGreaterThan(40);
    const there = walkTo(s, far.at);
    expect(there.at).toBe(far.at);
    expect(isHungry(there)).toBe(true);
    expect(walkTo(there, WORLD.camp).at).toBe(WORLD.camp);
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

describe('food', () => {
  const day = (s: Econ) => elapse(s, ECON.turnsPerDay);

  it('is one store that feeds everyone, at camp or out', () => {
    const s = rich({ stores: { ...full(0), food: 30 } });
    const out = { ...s, at: quarryAt, prev: quarryAt };
    for (const x of [s, out, giveJob(s, 'third', 'trip')]) expect(day(x).stores.food).toBe(30 - 3 * ECON.eats);
  });

  it('running out is written once, stops the Keepers and sends guests away after two days', () => {
    const thicket = spot('thicket');
    let s = rich({ people: [...busy(thicket), guest('mason')], holdings: holdings([thicket]), stores: full(0) });
    expect(isHungry(s)).toBe(false);
    s = day(s);
    expect(isHungry(s)).toBe(true);
    expect(payOf(s, thicket)).toEqual(dailyOf(s, thicket));
    // Food coming in ends it at once.
    const fed = bank(s, { food: 3 });
    expect(isHungry(fed)).toBe(false);
    expect(payOf(fed, thicket).wood).toBeGreaterThan(payOf(s, thicket).wood!);
    expect(s.people.map((x) => x.id)).toContain('mason');
    s = day(s);
    expect(s.people.map((x) => x.id)).not.toContain('mason');
    s = day(day(s));
    expect(s.log.filter((l) => l.text === HUNGER_NOTE)).toHaveLength(1);
  });

  it('comes in a quarter faster from places with the drift bladder', () => {
    const s = rich({ holdings: holdings(home) });
    const with_ = { ...s, items: ['bladder' as const] };
    for (const p of home.filter((x) => dailyOf(s, x).food)) {
      expect(dailyOf(with_, p).food).toBeCloseTo(dailyOf(s, p).food! * ECON.bladderFood);
      expect(mostOf(with_, p).food).toBeCloseTo(mostOf(s, p).food! * ECON.bladderFood);
    }
    expect(dailyOf(with_, spot('thicket'))).toEqual(dailyOf(s, spot('thicket')));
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
    for (const x of yieldOf(crewed, site, 'crew')) expect(x.bonus).toBeCloseTo((mostOf(crewed, site)[x.id]! - x.base) / 2);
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
  it('stop nobody at the entrance, with a heads up when someone is hurt or hungry', () => {
    const s = on(near);
    expect(headsUpOf(s)).toEqual({ hurt: [], worn: false, hungry: false });
    expect(headsUpOf({ ...s, hungry: 1, stores: full(0) }).hungry).toBe(true);
    expect(headsUpOf({ ...s, wounds: { first: 3 } }).hurt).toMatchObject([{ who: { name: START_PEOPLE[0].name }, now: 13, of: 16 }]);
    expect(headsUpOf({ ...s, tools: 10 }).worn).toBe(true);
  });

  it('are weighed up by a squad member, the sharper the clearer, with no score', () => {
    const s = on(near);
    const word = (danger: number) => matchOf(s, { ...near, danger }).word;
    const you = strengthOf(s);
    expect([0, you - 2, you, you + 1, you + 3].map(word)).toEqual(['Easy', 'Easy', 'Even', 'Hard', 'Very hard']);
    for (const danger of [0, you - 2, you, you + 1, you + 3]) {
      const lines = [3, 4, 8].map((wits) => saidAt({ ...s, people: [withA(START_PEOPLE[0], { wits })] }, { ...near, danger }).line);
      expect(new Set(lines).size).toBe(3);
      expect(lines.join(' ')).not.toMatch(/\d/);
    }
    expect(saidAt(s, near).who.id).toBe('second');
    expect([0, 0.5, 3, 3.5, 2.2].map(halves)).toEqual(['0', '0.5', '3', '3.5', '2']);
  });

  it('can be cleared at once in the playtest view, whatever the danger, for giant parts and a unique find', () => {
    const s = on(near);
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
    expect([done.turn, done.people]).toEqual([s.turn, s.people]);
  });

  it('thin as they are worked, down to a floor, while ordinary places do not', () => {
    // The Weaver has all the Knack there is, so the giant gives the most it can.
    let s = rich({ people: [...START_PEOPLE.slice(0, 2), withA(guest('weaver', near.id), { knack: ECON.attributeTop })], holdings: holdings([near, spot('quarry')]), stores: { ...full(0), food: 60 } });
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

  it('say nothing of food running low, only that it has run out, and leave out giant parts never found', () => {
    const s = rich({ stores: { ...full(0), food: 12 } });
    expect(shelf(s, 'food')).toMatchObject({ net: -6, note: '' });
    expect(shelf({ ...s, hungry: 1, stores: full(0) }, 'food')).toMatchObject({ note: 'Hungry', tone: 'bad' });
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

  it('fill a hand each, or both, and anyone takes the stronger choice', () => {
    expect(bestLoad(['boneSpear', 'stoneSpear', 'huntingBow']).map((w) => w.id)).toEqual(['stoneSpear', 'huntingBow']);
    expect(bestLoad(['stoneSpear', 'longBow', 'emberSpear']).map((w) => w.id)).toEqual(['emberSpear']);
    expect(bestLoad([])).toEqual([]);
  });

  it('can match the most dangerous giant, and each has a way to camp', () => {
    const every = WEAPONS.map((w) => w.id);
    const one = bestLoad(every);
    expect(loadPower(one) + loadPower(bestLoad(every.filter((id) => !one.some((w) => w.id === id))))).toBeGreaterThanOrEqual(ECON.corpseDangerMost);
    const found = GIANTS.flatMap((g) => ('weapon' in g.item ? [g.item.weapon] : []));
    for (const w of WEAPONS) expect(START_WEAPONS.includes(w.id) || found.includes(w.id) || (!!w.cost && w.forge! <= buildingDef('forge').levels.length), w.id).toBe(true);
  });
});

describe('the materials', () => {
  it('are four everyday ones, iron and heartwood, five giant parts and two unknown', () => {
    expect(['everyday', 'deep', 'part', 'unknown'].map((k) => RES.filter((r) => r.kind === k).length)).toEqual([4, 2, 5, 2]);
  });

  it('are all given by some giant or place, and the unknown ones are asked for nowhere', () => {
    const given = new Set([...GIANTS.flatMap((g) => [g.gives, g.oddity, 'silk']), ...SPOTS.flatMap((p) => Object.keys(p.daily)), ...Object.values(DEPTHS).flatMap((d) => d.daily.flatMap((a) => Object.keys(a)))]);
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
  it('is the tools, then the store that fills up soonest, and never food', () => {
    expect(ids(rich({ stores: { ...full(0), food: 28 }, holdings: holdings([spot('garden')]), people: busy(spot('garden')) }))).toEqual([]);
    expect(ids(rich({ stores: { ...full(0), food: 5 } }))).toEqual([]);
    const all3 = rich({ tools: 60, holdings: holdings([spot('thicket')]), people: busy(spot('thicket')), stores: { ...full(0), food: 5, wood: 18 } });
    expect(ids(all3)).toEqual(['tools', 'full']);
    expect(needsOf(all3)[1]).toMatchObject({ title: 'Wood nearly full', note: 'Full tomorrow' });
  });

  it('says when the weapon you save for can be made, and when someone can learn a skill', () => {
    const s = rich({ goal: 'stoneSpear', people: [START_PEOPLE[0], withA(START_PEOPLE[1], { knack: START.skillAt })] });
    expect(ids(s)).toEqual(['skill']);
    const forged = { ...s, built: { ...s.built, forge: 1 } };
    expect(needsOf(forged)[0].title).toBe('Stone spear can be made');
    expect(makeWeapon(forged, 'stoneSpear').goal).toBeNull();
    expect(setGoal(s, 'stoneSpear').goal).toBeNull();
  });

  it('writes a daily change to the nearest half', () => {
    expect([4, 0.5, -2.5, 0.1, 0, -6].map(perDay)).toEqual(['+4', '+0.5', '−2.5', '+0.25', '+0', '−6']);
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
    expect(why({ ...s, hungry: 1, tools: 10, stores: full(0) })).toMatchObject({ keeper: s.people[2], hungry: true, worn: true });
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
    expect(yieldOf(s, fair, undefined)).toEqual([{ id: 'wood', base: 2.5, bonus: 0 }]);
    const best = withA(guest('weaver'), { knack: ECON.attributeTop });
    expect(yieldOf(s, fair, best)[0]).toMatchObject({ base: 2.5, bonus: 2.5 });
    expect(yieldOf(s, fair, guest('weaver'))[0].bonus).toBeCloseTo(2);
    for (const p of [...home, near]) for (const g of GUESTS) for (const x of yieldOf(s, p, guest(g.id, p.id))) {
      expect(x.bonus).toBeGreaterThan(0);
      expect(x.base + x.bonus).toBeLessThanOrEqual(mostOf(s, p)[x.id]! + 1e-9);
    }
  });

  it('cannot make the garden feed everyone, which gives 7 food without one', () => {
    expect(dailyOf(s, garden)).toEqual({ food: 7, fiber: 1 });
    expect(mostOf(s, garden)).toEqual({ food: 10, fiber: 2 });
    expect(giveJob(s, 'third', garden.id).people[2].job).toBe(garden.id);
  });

  it('need Strength for stone, Agility for fiber, Knack for wood and giant parts, and Wits for food', () => {
    expect(['stone', 'fiber', 'wood', 'resin', 'food'].map((r) => attributeFor(r as ResId))).toEqual(['strength', 'agility', 'knack', 'knack', 'wits']);
    const [mason, weaver, piper] = [guest('mason'), guest('weaver'), guest('piper')];
    expect(bonus(spot('quarry'), mason)).toBeGreaterThan(bonus(spot('quarry'), weaver));
    expect(bonus(thicket, weaver)).toBeGreaterThan(bonus(thicket, mason));
    expect(bonus(stream, piper)).toBeGreaterThan(bonus(stream, mason));
    expect(bonus(near, weaver)).toBeGreaterThan(bonus(near, mason));
  });

  it('are sent where they add the most', () => {
    const sent = fillPlaces({ ...s, holdings: holdings([thicket, stream]), people: [...START_PEOPLE.slice(0, 2), guest('mason'), guest('forager')] });
    expect(sent.people.slice(2).map((x) => x.job)).toEqual([thicket.id, stream.id]);
  });

  it('add nothing while camp is hungry, and the default goes on', () => {
    const kept = giveJob(s, 'third', stream.id);
    expect(payOf(kept, stream).food).toBeGreaterThan(dailyOf(s, stream).food!);
    expect(payOf({ ...kept, hungry: 1, stores: full(0) }, stream)).toEqual(dailyOf(s, stream));
  });
});

describe('training', () => {
  const [quarry, stream] = [spot('quarry'), spot('stream')];
  const s = rich({ holdings: holdings(home), stores: full(20) });
  const drover = (x: Econ) => x.people.find((p) => p.id === 'drover')!;
  const at = (job: Job, more: Partial<Econ> = {}) => ({ ...s, ...more, people: [...START_PEOPLE, guest('drover', job)] });
  /** Days pass with the stores topped up, so nobody goes hungry. */
  const work = (x: Econ, days: number) => {
    for (let i = 0; i < days; i++) x = rest({ ...x, stores: full(20) }, 1);
    return x;
  };

  it('gives a point after 5 days, and each one after it takes 2 days longer', () => {
    const start = at(quarry.id);
    expect(drover(work(start, 4)).attributes.strength).toBe(8);
    expect(practiceOf(drover(work(start, 4)), 'strength')).toEqual({ days: 4, of: ECON.trainDays });
    expect(drover(work(start, 5)).attributes.strength).toBe(9);
    const carver = { ...at('free'), people: [...START_PEOPLE, guest('carver', 'trader')] };
    const wits = (x: Econ) => x.people.find((p) => p.id === 'carver')!.attributes.wits;
    expect([4, 5, 11, 12, 21].map((d) => wits(work(carver, d)))).toEqual([2, 3, 3, 4, 5]);
  });

  it('stops at 10, trains only what the job uses, and nothing while camp is hungry', () => {
    expect(practiceOf(drover(work(at(quarry.id), 40)), 'strength')).toBeNull();
    expect(drover(work(at(quarry.id), 40)).attributes).toMatchObject({ strength: 10, agility: 4, knack: 2, wits: 4 });
    expect(drover(work(at('crafter'), 5)).attributes.knack).toBe(3);
    expect(drover(work(at('free'), 10)).training).toBeUndefined();
    expect(drover(rest(at(quarry.id, { stores: full(0), holdings: holdings([quarry]) }), 1)).training).toBeUndefined();
  });

  it('trains both attributes of a place that gives two things, each at half the pace', () => {
    const half = drover(work(at(stream.id), 8));
    expect([half.training!.wits, half.training!.agility]).toEqual([{ gained: 0, days: 4 }, { gained: 0, days: 4 }]);
  });

  it('counts a day out as a day of work, for the leader even on the road, and pays it out back at camp', () => {
    const out: Econ = { ...on(quarry), outing: { turns: ECON.turnsPerDay * 5, did: { second: ['agility', 'knack'] } } };
    const back = settle({ ...out, at: WORLD.camp });
    expect(back.people[0].attributes.wits).toBe(START_PEOPLE[0].attributes.wits + 1);
    expect(back.people[1].training).toEqual({ agility: { gained: 0, days: 2.5 }, knack: { gained: 0, days: 2.5 } });
    expect(back.people[2].training).toBeUndefined();
    expect(settle(back)).toEqual(back);
    const there = walkTo(rich({ holdings: holdings(home) }), quarry.at);
    expect(there.outing.turns).toBe(there.turn - newEcon(1).turn);
  });

  it('teaches someone in every job', () => {
    for (const job of ['crafter', 'trader', quarry.id, stream.id] as Job[]) expect(drover(work(at(job), 1)).training, String(job)).toBeDefined();
  });
});

describe('people', () => {
  const s = rich({ holdings: holdings(home) });
  const [thicket, quarry] = [spot('thicket'), spot('quarry')];

  it('are given one job each, and take it over from whoever had it', () => {
    const one = giveJob(s, 'third', thicket.id);
    expect([...keepersOf(one).keys()]).toEqual([thicket.id]);
    const moved = giveJob(one, 'third', quarry.id);
    expect([...keepersOf(moved).keys()]).toEqual([quarry.id]);
    const both = giveJob({ ...one, people: [...one.people, guest('mason')] }, 'mason', thicket.id);
    expect(both.people.map((x) => x.job)).toEqual(['trip', 'trip', 'free', thicket.id]);
    expect(giveJob(s, 'third', near.id)).toBe(s);
  });

  it('go to the best places when sent all at once, and leave those of an outpost crew alone', () => {
    const sent = fillPlaces({ ...s, people: [...START_PEOPLE, guest('mason')] });
    expect(keepersOf(sent).size).toBe(2);
    expect(emptyPlaces(sent)).toHaveLength(emptyPlaces(s).length - 2);
    const crewed = { ...s, outposts: [quarry.at] };
    const own = [...keepersOf(crewed).keys()];
    expect(own).toHaveLength(ECON.outpostCrew);
    expect(keepersOf(giveJob(crewed, 'third', own[0])).size).toBe(ECON.outpostCrew + 1);
  });

  it('go out one to three at a time, chosen at camp, and eat for as many as they are', () => {
    const three = giveJob(s, 'third', 'trip');
    expect(squadOf(three)).toHaveLength(3);
    expect(jobBlock({ ...three, people: [...three.people, guest('mason')] }, 'mason', 'trip')).toMatch(/full/);
    const alone = giveJob(s, 'first', 'free');
    expect(alone.lead).toBe('second');
    expect(jobBlock(alone, 'second', 'free')).toMatch(/has to go/);
    expect(jobBlock(on(quarry), 'second', 'free')).toMatch(/at camp/);
    expect(squadOf(lineUp(s, ['second', 'first'])).map((x) => x.id)).toEqual(['second', 'first']);
  });

  it('moves by dropping: a filled spot swaps the two, and whoever stands first leads', () => {
    const stream = spot('stream');
    const s = rich({ holdings: holdings(home) });
    const line = (x: Econ) => squadOf(x).map((p) => p.id);
    const job = (x: Econ, id: string) => x.people.find((p) => p.id === id)!.job;
    // A newcomer stands last, and a member dropped on an empty spot goes to the back.
    const three = movePerson(s, 'third', 'trip');
    expect(line(three)).toEqual(['first', 'second', 'third']);
    const back = movePerson(three, 'first', 'trip', '');
    expect(line(back)).toEqual(['second', 'third', 'first']);
    expect(back.lead).toBe('second');
    // Two members dropped on each other trade places, anywhere.
    expect(line(movePerson(three, 'third', 'trip', 'first'))).toEqual(['third', 'second', 'first']);
    expect(movePerson(three, 'third', 'trip', 'third')).toBe(three);
    // Someone outside takes the place of whoever they are dropped on, even when the squad is full or of one.
    const full = { ...three, people: [...three.people, guest('mason')] };
    expect(moveBlock(full, 'mason', 'trip')).toMatch(/full/);
    const swapped = movePerson(full, 'mason', 'trip', 'second');
    expect(line(swapped)).toEqual(['first', 'mason', 'third']);
    expect(job(swapped, 'second')).toBe('free');
    const alone = movePerson(s, 'second', 'free');
    const only = movePerson(movePerson(alone, 'third', stream.id), 'third', 'trip', 'first');
    expect(line(only)).toEqual(['third']);
    expect(job(only, 'first')).toBe(stream.id);
    // The other way round, a member dropped on a Keeper's place changes jobs with them.
    const kept = movePerson(s, 'third', thicket.id);
    const traded = movePerson(kept, 'first', thicket.id);
    expect(line(traded)).toEqual(['third', 'second']);
    expect(job(traded, 'first')).toBe(thicket.id);
    // Two Keepers swap places.
    const two = movePerson({ ...kept, people: [...kept.people, guest('mason')] }, 'mason', stream.id);
    const crossed = movePerson(two, 'mason', thicket.id);
    expect([job(crossed, 'mason'), job(crossed, 'third')]).toEqual([thicket.id, stream.id]);
    // The rules are the same as ever.
    expect(moveBlock(alone, 'first', 'free')).toMatch(/has to go/);
    expect(moveBlock(s, 'first', 'free')).toBeNull();
    const away = { ...kept, at: thicket.at };
    expect(moveBlock(away, 'third', 'trip', 'second')).toMatch(/at camp/);
    expect(moveBlock(away, 'first', thicket.id)).toMatch(/at camp/);
    expect(line(movePerson(away, 'second', 'trip', 'first'))).toEqual(['second', 'first']);
  });

  it('never carry the same weapon twice, and the last in line takes what the others leave', () => {
    const start = giveJob(s, 'third', 'trip');
    expect([strengthOf(s), strengthOf(start)]).toEqual([3, 4]);
    const armedGuest = { ...s, ...armed('emberSpear'), people: [...START_PEOPLE.slice(0, 2), guest('mason', 'trip')] };
    const carried = loadsOf(armedGuest).flatMap((x) => x.load.map((w) => w.id));
    expect(new Set(carried).size).toBe(carried.length);
    expect(loadsOf(armedGuest).map((x) => x.load.map((w) => w.id).sort())).toEqual([['emberSpear'], ['boneSpear', 'huntingBow'], ['huntingKnife', 'sling']]);
  });

  it('size up what they find as well as the sharpest of them can', () => {
    const blank = { ...s, holdings: {}, read: new Uint8Array(WORLD.places.length), finder: {} };
    const beside = (x: Econ) => step(x, nearOf(x.at).find((n) => n >= 0 && OPEN[n] === 1)!);
    const at = { ...blank, at: quarry.at, prev: quarry.at };
    const clear = beside(at);
    expect([clear.read[quarry.id], clear.finder[quarry.id]]).toEqual([3, START_PEOPLE[1].name]);
    const dull = [withA(START_PEOPLE[0], { wits: 3 })];
    const vague = beside({ ...at, people: dull });
    expect([vague.read[quarry.id], vague.finder[quarry.id]]).toEqual([1, START_PEOPLE[0].name]);
    expect(estimateOf(vague, quarry)).toEqual({ level: 1, gives: ['stone'], holds: ['stone'] });
    expect(estimateOf({ ...vague, read: vague.read.map((n) => n && 2) }, quarry)).toMatchObject({ size: expect.any(String), time: expect.any(String) });
    expect(estimateOf(clear, quarry)).toMatchObject({ safe: true, daily: yieldOf(s, quarry, undefined), harvest: holdsOf(s, quarry) });
    // A sharper look replaces a vague one, and a duller one changes nothing.
    expect(beside({ ...vague, at: quarry.at, people: START_PEOPLE }).finder[quarry.id]).toBe(START_PEOPLE[1].name);
    expect(beside({ ...clear, at: quarry.at, people: START_PEOPLE.slice(0, 1) }).finder[quarry.id]).toBe(START_PEOPLE[1].name);
  });
});

describe('people and gear', () => {
  const s = rich({ ...armed('emberSpear', 'longBow'), people: [...START_PEOPLE.slice(0, 2), guest('mason', 'trip')] });
  const held = (x: Econ, id: string) => loadsOf(x).find((l) => l.who.id === id)!.load.map((w) => w.id).sort();

  it('carry what the player picks, one of each and no more than two hands', () => {
    expect(held(s, 'first')).toEqual(['emberSpear']);
    const knife = pickWeapon(s, 'first', 'huntingKnife');
    expect(held(knife, 'first')).toEqual(['huntingKnife']);
    const bow = pickWeapon(knife, 'first', 'huntingBow');
    expect(held(bow, 'first')).toEqual(['huntingBow', 'huntingKnife']);
    expect(loadPower(loadOf(bow, bow.people[0]))).toBeLessThan(loadPower(loadOf(s, s.people[0])));
    expect(held(pickWeapon(bow, 'first', 'emberSpear'), 'first')).toEqual(['emberSpear']);
    expect(held(pickStrongest(bow, 'first'), 'first')).toEqual(['emberSpear']);
    // Taking it from someone leaves them to pick again.
    const taken = pickWeapon(bow, 'mason', 'huntingBow');
    expect(held(taken, 'mason')).toContain('huntingBow');
    expect(held(taken, 'first')).not.toContain('huntingBow');
    const all = loadsOf(taken).flatMap((x) => x.load.map((w) => w.id));
    expect(new Set(all).size).toBe(all.length);
  });

  it('take any weapon, but only what camp owns, and at camp', () => {
    expect(held(pickWeapon(s, 'second', 'boneSpear'), 'second')).toContain('boneSpear');
    expect(pickWeapon(s, 'first', 'ribLance')).toBe(s);
    const out = on(spot('quarry'));
    expect(pickWeapon(out, 'first', 'huntingKnife')).toBe(out);
    expect(choicesFor(s, 'ranged').map((w) => w.id)).toEqual(expect.arrayContaining(['huntingBow', 'gnarledStaff', 'longBow']));
  });

  it('share one of each armor', () => {
    const worn = wear(s, 'second', 'paddedHide');
    expect(worn.armor).toEqual({ second: 'paddedHide' });
    expect(healthOf(worn, START_PEOPLE[0])).toBe(healthOf(s, START_PEOPLE[0]) - 2);
    expect(wear(worn, 'second', null).armor).toEqual({});
  });

  it('make salves and bombs by hand, whoever has the most Knack', () => {
    const made = makeGood(s, 'salve');
    expect([made.goods.salve, made.stores.moss]).toEqual([1, s.stores.moss - GOODS[0].cost.moss!]);
    expect(makerOf(s).id).toBe('second');
    expect(makerOf({ ...s, people: [START_PEOPLE[0], guest('weaver')] }).id).toBe('weaver');
    expect(makeGood({ ...s, stores: full(0) }, 'salve').goods.salve).toBe(0);
  });
});

describe('who people are', () => {
  const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
  const total = (x: Person) => ATTRIBUTE_IDS.reduce((n, a) => n + x.attributes[a], 0);

  it('is dealt anew each game: 18 points, 2 to 7 in each, a skill for each 6 or more, and a name of their own', () => {
    for (const seed of seeds) {
      const everyone = [...FIRST, ...GUESTS, ...VISITORS].map((x) => comer(seed, x.id));
      expect(new Set(everyone.map((x) => x.name)).size).toBe(everyone.length);
      for (const x of everyone) {
        expect(total(x)).toBe(START.points);
        for (const a of ATTRIBUTE_IDS) {
          expect(x.attributes[a]).toBeGreaterThanOrEqual(START.least);
          expect(x.attributes[a]).toBeLessThanOrEqual(START.most);
          expect(x.skills.filter((id) => SKILLS.find((k) => k.id === id)!.attribute === a)).toHaveLength(x.attributes[a] >= START.skillAt ? 1 : 0);
        }
        expect(NAMES).toContain(x.name);
      }
    }
    expect(starters(4)).toEqual(starters(4));
    expect(new Set(seeds.map((seed) => starters(seed).map((x) => x.name).join())).size).toBeGreaterThan(190);
  });

  it('gives the first three each a different best attribute, and two of them go out', () => {
    for (const seed of seeds) {
      const three = starters(seed);
      expect(new Set(three.map((x) => bestOf(x.attributes))).size).toBe(3);
      expect(three.every((x) => bestOf(x.attributes))).toBe(true);
      expect(three.map((x) => x.job)).toEqual(['trip', 'trip', 'free']);
    }
    expect(newEcon(3).people).toEqual(starters(3));
  });

  it('keeps names clear of what is stored, made and found', () => {
    const things = [...RES.map((r) => r.name), ...SPOTS.map((x) => x.name), ...GIANTS.map((g) => g.name), ...WEAPONS.map((w) => w.name)].flatMap((n) => n.toLowerCase().split(' '));
    for (const n of NAMES) expect(things).not.toContain(n.toLowerCase());
    expect(new Set(NAMES).size).toBe(NAMES.length);
  });

  it('never makes the first three leave, however long they starve', () => {
    const s = rest({ ...newEcon(2), people: [...starters(2), guest('mason')], stores: full(0) }, 12);
    expect(s.people.map((x) => x.id)).toEqual(['first', 'second', 'third']);
  });
});

describe('skills', () => {
  const s = rich({ holdings: holdings(home) });
  const only = (x: Person, over: Partial<Econ> = {}): Econ => ({ ...s, ...over, people: [...START_PEOPLE.slice(0, 2), x] });

  it('come two to an attribute, one to choose at 6, for good', () => {
    for (const a of ATTRIBUTE_IDS) expect(SKILLS.filter((k) => k.attribute === a)).toHaveLength(2);
    const blank = { ...withA(guest('fisher'), { agility: START.skillAt - 1 }), skills: [] };
    expect(skillsFor(blank)).toEqual([]);
    const ready = withA(blank, { agility: START.skillAt, wits: START.skillAt });
    expect(skillsFor(ready).map((k) => k.id).sort()).toEqual(['haggler', 'mark', 'sharpshot', 'tunnels']);
    const one = learnSkill(only(ready), 'fisher', 'tunnels');
    expect(one.people[2].skills).toEqual(['tunnels']);
    expect(skillsFor(one.people[2]).map((k) => k.id).sort()).toEqual(['haggler', 'mark']);
    expect(learnSkill(one, 'fisher', 'sharpshot')).toBe(one);
    expect(learnSkill(one, 'fisher', 'hardy')).toBe(one);
  });

  it('make a difference at camp: health, one less material, and one more trade', () => {
    const plain = { ...guest('weaver', 'crafter'), skills: [] };
    expect(healthOf(s, { ...plain, skills: ['hardy'] })).toBe(healthOf(s, plain) + SKILL.hardy);
    expect(GOODS.map((g) => sum(goodCost(g.id, plain)))).toEqual(GOODS.map((g) => g.cost));
    const count = (a: Amounts) => Object.values(a).reduce((x, y) => x + y, 0);
    for (const g of GOODS) expect(count(goodCost(g.id, { ...plain, skills: ['thrifty'] }))).toBe(count(g.cost) - 1);
    const made = makeGood(only({ ...plain, skills: ['thrifty'] }), 'salve');
    expect(made.stores.moss).toBe(s.stores.moss - 1);
    const host = only({ ...guest('piper', 'trader'), skills: [] }, { visitor: { ...rest(rich(), ECON.visitEvery).visitor! } });
    const keen = { ...host, people: [...host.people.slice(0, 2), { ...host.people[2], skills: ['haggler' as const] }] };
    expect([tradesLeft(host), tradesLeft(keen)]).toEqual([ECON.visitTrades, ECON.visitTrades + 1]);
    expect(tradesLeft(trade(keen))).toBe(ECON.visitTrades);
  });
});

describe('camp jobs', () => {
  it('has a Crafter make things out of the stores, up to a few of each', () => {
    const s = rich({ people: [...START_PEOPLE.slice(0, 2), guest('weaver', 'crafter')], holdings: holdings([spot('garden')]), stores: full(20) });
    const made = rest(s, 10);
    expect(made.goods).toEqual(goodsOf({ salve: ECON.goodsKept, bomb: ECON.goodsKept, torch: ECON.goodsKept }));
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
    const stayed = offerBed({ ...host, visitor: { ...host.visitor, done: 1 } });
    expect(stayed.people.at(-1)).toEqual(comer(1, 'silkPicker'));
    // A title until they move in, and a name from then on.
    expect(visitorDef('silkPicker')).not.toHaveProperty('name');
    expect(stayed.log.at(-1)!.text).toContain(`The Silk Picker moved into camp, and goes by ${comer(1, 'silkPicker').name}`);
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
  expect(s.log.filter((l) => /food ran out|failed|left camp/.test(l.text))).toEqual([]);
});

describe('what is picked up', () => {
  const places = [1, 2, 3, 4, 5].flatMap((seed) => worldOf(seed).places.filter((p) => p.spot).map((p) => ({ s: newEcon(seed), p })));
  const lying = (s: Econ, p: Place) => mapOf(s, p).finds.map((f) => ({ id: f.id, name: findName(f.id), worth: findWorth(f.id)! }));

  it('has a name if it is food or fiber: one odd food in each food place, and up to three others', () => {
    const seen = new Set<string>();
    for (const { s, p } of places.filter((x) => FOODS[x.p.spot!])) {
      const food = lying(s, p).filter((x) => x.worth.food);
      const { common, odd } = FOODS[p.spot!]!;
      expect(food.filter((x) => x.name === odd), `place ${p.id}`).toHaveLength(1);
      const others = new Set(food.map((x) => x.name!).filter((n) => n !== odd));
      expect(others.size).toBeGreaterThan(0);
      expect(others.size).toBeLessThanOrEqual(3);
      for (const n of others) expect(common).toContain(n);
      for (const x of food) expect(itemDef(x.id).name).toBe(x.name);
      food.forEach((x) => seen.add(x.name!));
    }
    // Each place has a mix of its own.
    expect(seen.size).toBeGreaterThan(12);
  });

  it('adds up to what the place holds, with fiber in about one orchard in three on top of its food', () => {
    let fibrous = 0;
    const orchards = places.filter((x) => x.p.spot === 'orchard');
    for (const { s, p } of places) {
      const total: Amounts = sum(...lying(s, p).map((x) => x.worth));
      expect(total).toEqual(holdsOf(s, p));
      for (const x of lying(s, p)) if (x.worth.fiber) expect(FIBERS).toContain(x.name);
    }
    for (const { s, p } of orchards) {
      expect(holdsOf(s, p).food).toBe(sum(scaledHolds(p), siteExtra('orchard', p.size, p.danger)).food);
      if (holdsOf(s, p).fiber) fibrous++;
    }
    expect(fibrous).toBeGreaterThan(0);
    expect(fibrous).toBeLessThan(orchards.length / 2);
  });
});
