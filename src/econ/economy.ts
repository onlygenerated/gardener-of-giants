import { hexEquals, type Hex } from '../hex/hex';
import { findPath, placeAt } from '../overworld/world';
import { BUILDINGS, ECON, RES, SITES, amountsText, buildingDef, siteDef, type Amounts, type BuildingId, type RegionId, type ResId, type SiteDef, type SiteId } from './data';
import { CAMP_HEX, REGIONS, whereIs, type EconPlaceId } from './maps';

// The economy sandbox's rules (test-only), plain data with no drawing. Nothing is fought: clearing a place spends its
// days and hands over its reward. The clock is in game turns, 100 to a day. Walking, clearing and resting spend turns;
// camp menus do not. At the end of each day every cleared place pays camp, camp eats, tools wear and guests come or go.

export interface Holding {
  /** The day it was cleared. */
  since: number;
  /** Days of full work done on each thing it gives, which is what thins it. */
  worked: Amounts;
}

export interface Econ {
  turn: number;
  region: RegionId;
  at: Hex;
  people: number;
  /** Rations the squad carries. 0 at camp, where it eats from the stores. */
  pack: number;
  stores: Record<ResId, number>;
  /** Parts of a unit not paid or eaten yet, so small daily amounts add up. */
  owed: Record<string, number>;
  holdings: Partial<Record<SiteId, Holding>>;
  built: Record<BuildingId, number>;
  /** State of the tools, 100 to 0. */
  tools: number;
  /** Days in a row camp has gone short of food. */
  hungry: number;
  /** Days waited for the next guest. */
  waited: number;
  log: { day: number; text: string }[];
}

export interface Goal {
  region: RegionId;
  hex: Hex;
}

export const HOME_GOAL: Goal = { region: 'home', hex: CAMP_HEX };

export function newEcon(): Econ {
  const stores = Object.fromEntries(RES.map((r) => [r.id, (ECON.startStores as Amounts)[r.id] ?? 0])) as Record<ResId, number>;
  return {
    turn: 0,
    region: 'home',
    at: CAMP_HEX,
    people: ECON.startPeople,
    pack: 0,
    stores,
    owed: {},
    holdings: {},
    built: { rack: 0, hut: 0, workshop: 0, outpost: 0 },
    tools: 100,
    hungry: 0,
    waited: 0,
    log: [],
  };
}

const note = (s: Econ, text: string): Econ => ({ ...s, log: [...s.log, { day: dayOf(s), text }] });
/** Days are counted from 1. */
export const dayOf = (s: Econ) => Math.floor(s.turn / ECON.turnsPerDay) + 1;
export const atCamp = (s: Econ) => s.region === 'home' && hexEquals(s.at, CAMP_HEX);
export const isCleared = (s: Econ, id: SiteId) => !!s.holdings[id];
export const packSize = (s: Econ) => ECON.packRations[s.built.rack];
export const beds = (s: Econ) => ECON.beds[s.built.hut];
export const capOf = (s: Econ, id: ResId) => (id === 'food' ? ECON.foodCap[s.built.rack] : ECON.materialCap[s.built.workshop]);
export const isWorn = (s: Econ) => s.tools < ECON.wornAt;
const outpostUp = (s: Econ) => s.built.outpost > 0;
/** Everyone at camp now: the squad counts while it is home. */
export const peopleAtCamp = (s: Econ) => s.people - (atCamp(s) ? 0 : ECON.squad);
export const placeHere = (s: Econ): EconPlaceId | undefined => placeAt(s.at, REGIONS[s.region].map)?.id;

// ---- what cleared places pay ----

/** How rich a place still is in one thing, from 1 down to its floor. */
export function richness(s: Econ, d: SiteDef, res: ResId): number {
  if (!d.halfLife) return 1;
  return Math.max(d.floor ?? 0, 0.5 ** ((s.holdings[d.id]?.worked[res] ?? 0) / d.halfLife));
}

/** Units a day a place gives with a hand on it and good tools, before the workshop. */
function rawPay(s: Econ, d: SiteDef): number {
  return (Object.keys(d.daily) as ResId[]).reduce((sum, r) => sum + d.daily[r]! * richness(s, d, r), 0);
}

/**
 * The places with someone on them. The outpost's crew takes the best paying places past the Mossback, then everyone at
 * camp takes the best of the rest, one place each. A hungry camp sends nobody.
 */
export function tended(s: Econ): Set<SiteId> {
  const out = new Set<SiteId>();
  const open = SITES.filter((d) => isCleared(s, d.id) && !d.selfTending).sort((a, b) => rawPay(s, b) - rawPay(s, a));
  for (const d of open.filter((x) => x.region === 'far').slice(0, ECON.outpostHands[s.built.outpost])) out.add(d.id);
  if (s.hungry === 0) for (const d of open.filter((x) => !out.has(x.id)).slice(0, peopleAtCamp(s))) out.add(d.id);
  return out;
}

/** What a place pays a day right now, before the stores' cap. */
export function payOf(s: Econ, id: SiteId, hands = tended(s)): Amounts {
  const d = siteDef(id);
  if (!isCleared(s, id)) return {};
  const out: Amounts = {};
  for (const r of Object.keys(d.daily) as ResId[]) {
    out[r] = d.selfTending
      ? d.daily[r]! + (r === 'food' ? ECON.rackFood[s.built.rack] : 0)
      : d.daily[r]! * richness(s, d, r) * (hands.has(id) ? 1 : ECON.untended) * (isWorn(s) ? ECON.wornPay : 1) * ECON.payBonus[s.built.workshop];
  }
  return out;
}

/** Everything camp takes in on a day like today. */
export function income(s: Econ): Amounts {
  const hands = tended(s);
  const out: Amounts = {};
  for (const d of SITES) for (const [r, n] of Object.entries(payOf(s, d.id, hands)) as [ResId, number][]) out[r] = (out[r] ?? 0) + n;
  return out;
}

// ---- the clock ----

/** The end of a day: places pay, camp eats, tools wear, guests come or go. */
function endDay(s: Econ): Econ {
  let next: Econ = { ...s, stores: { ...s.stores }, owed: { ...s.owed }, holdings: { ...s.holdings } };
  const hands = tended(s);
  for (const d of SITES) {
    const pay = payOf(s, d.id, hands);
    const old = s.holdings[d.id];
    if (!old) continue;
    const worked = { ...old.worked };
    for (const [r, n] of Object.entries(pay) as [ResId, number][]) {
      // A full store takes nothing, so nothing is dug and the place does not thin.
      const room = capOf(s, r) - next.stores[r];
      if (room <= 0) continue;
      const key = `${d.id}:${r}`;
      const due = (next.owed[key] ?? 0) + n;
      const whole = Math.floor(due + 1e-9);
      next.stores[r] += Math.min(whole, room);
      next.owed[key] = due - whole;
      worked[r] = (worked[r] ?? 0) + (hands.has(d.id) ? 1 : ECON.untended);
    }
    next.holdings[d.id] = { ...old, worked };
  }

  const due = Math.floor((next.owed.eat ?? 0) + 1e-9);
  next.owed.eat = (next.owed.eat ?? 0) - due;
  const short = next.stores.food < due;
  next.stores.food = Math.max(0, next.stores.food - due);
  next.hungry = short ? next.hungry + 1 : 0;
  if (short && next.hungry === 1) next = note(next, 'Camp ran short of food. Nobody tends the cleared places until it eats.');
  if (next.hungry >= ECON.guestLeavesAfter && next.people > ECON.startPeople) next = note({ ...next, people: next.people - 1, hungry: 1 }, 'A hungry guest left camp.');

  const levels = BUILDINGS.reduce((n, b) => n + s.built[b.id], 0);
  next.tools = Math.max(0, s.tools - ECON.wearPerDay - levels * ECON.wearPerLevel);
  if (isWorn(next) && !isWorn(s)) next = note(next, 'The tools are worn. Cleared giants pay half until they are fixed.');

  if (next.people < beds(next) && !short && next.stores.food >= next.people) {
    next.waited += 1;
    if (next.waited >= ECON.guestEvery) next = note({ ...next, waited: 0, people: next.people + 1 }, 'A guest moved into the hut.');
  }
  return next;
}

/** Lets turns pass where the squad stands. */
function elapse(s: Econ, turns: number): Econ {
  let next = s;
  for (let left = Math.ceil(turns); left > 0; ) {
    const step = Math.min(left, ECON.turnsPerDay - (next.turn % ECON.turnsPerDay));
    left -= step;
    const days = step / ECON.turnsPerDay;
    next = {
      ...next,
      turn: next.turn + step,
      pack: atCamp(next) ? next.pack : Math.max(0, next.pack - days * ECON.squad * ECON.eats),
      owed: { ...next.owed, eat: (next.owed.eat ?? 0) + days * peopleAtCamp(next) * ECON.eats },
    };
    if (next.turn % ECON.turnsPerDay === 0) next = endDay(next);
  }
  return next;
}

/** Turns some work or walking really takes: twice as long for the part after the pack runs out. */
export function turnsFor(s: Econ, effort: number): number {
  const fed = (s.pack * ECON.turnsPerDay) / (ECON.squad * ECON.eats);
  return Math.ceil(effort <= fed + 1e-6 ? effort : fed + (effort - fed) * ECON.hungryPace);
}

/** Rations the squad eats over that many turns on the road. */
export const rationsFor = (turns: number) => (turns / ECON.turnsPerDay) * ECON.squad * ECON.eats;

// ---- travel ----

export const hexTurns = (s: Econ, region: RegionId) => (region === 'far' && outpostUp(s) ? ECON.outpostHexTurns : ECON.hexTurns);

/** Fills the pack from the stores, leaving two days of food for whoever is at camp. */
function fillPack(s: Econ): Econ {
  const spare = Math.max(0, s.stores.food - 2 * (s.people - ECON.squad) * ECON.eats);
  const take = Math.floor(Math.min(packSize(s) - s.pack, spare));
  return take > 0 ? { ...s, pack: s.pack + take, stores: { ...s.stores, food: s.stores.food - take } } : s;
}

/** Back at camp the rest of the pack goes into the stores, whole rations only. */
function arrive(s: Econ): Econ {
  if (atCamp(s)) return { ...s, pack: 0, stores: { ...s.stores, food: s.stores.food + Math.floor(s.pack) } };
  return outpostUp(s) && placeHere(s) === 'gate' ? fillPack(s) : s;
}

/** The hexes still to walk toward a goal on this map, ending at the way through when the goal is on the other one. */
export function pathToward(s: Econ, goal: Goal): Hex[] {
  const r = REGIONS[s.region];
  const to = goal.region === s.region ? goal.hex : r.gate;
  return findPath(s.at, to, r.map) ?? [];
}

export function reached(s: Econ, goal: Goal): boolean {
  return s.region === goal.region && hexEquals(s.at, goal.hex);
}

/** One move toward a goal: a hex, or the walk through the cleared Mossback. The same state when there is no way. */
export function moveToward(s: Econ, goal: Goal): Econ {
  if (reached(s, goal)) return s;
  const path = pathToward(s, goal);
  if (path.length) {
    const out = atCamp(s) ? fillPack(s) : s;
    // The squad is on the road from the first turn of the step, so it eats from the pack.
    const moved = { ...out, at: path[0] };
    const turns = turnsFor(out, hexTurns(s, s.region));
    return arrive(atCamp(moved) ? { ...elapse(out, turns), at: path[0] } : elapse(moved, turns));
  }
  if (goal.region === s.region || !isCleared(s, 'mossback') || !hexEquals(s.at, REGIONS[s.region].gate)) return s;
  const passed = elapse(s, turnsFor(s, ECON.passTurns));
  return arrive({ ...passed, region: goal.region, at: REGIONS[goal.region].gate });
}

/** Turns to reach a goal with enough in the pack, or null when there is no way yet. */
export function tripTurns(s: Econ, goal: Goal): number | null {
  if (reached(s, goal)) return 0;
  const here = pathToward(s, goal);
  const walk = here.length * hexTurns(s, s.region);
  if (goal.region === s.region) return here.length ? walk : null;
  if (!isCleared(s, 'mossback')) return null;
  const there = REGIONS[goal.region];
  const rest = findPath(there.gate, goal.hex, there.map) ?? [];
  return walk + ECON.passTurns + rest.length * hexTurns(s, goal.region);
}

/** A whole outing from camp to a place: the walk there, the clear if it still needs one, and the walk back. Null when there is no way yet. */
export function outing(s: Econ, id: SiteId): { turns: number; rations: number } | null {
  const out = tripTurns({ ...s, region: 'home', at: CAMP_HEX }, whereIs(id));
  if (out === null) return null;
  const turns = 2 * out + (isCleared(s, id) ? 0 : siteDef(id).clearDays * ECON.turnsPerDay);
  return { turns, rations: Math.ceil(rationsFor(turns) - 1e-9) };
}

// ---- what the player does ----

export function canClear(s: Econ, id: SiteId): boolean {
  const d = siteDef(id);
  return placeHere(s) === id && !isCleared(s, id) && (!d.needs || isCleared(s, d.needs));
}

/** The mock clear: the days pass, then the place is camp's and its reward is handed over. Food goes in the pack first. */
export function clearSite(s: Econ, id: SiteId): Econ {
  if (!canClear(s, id)) return s;
  const d = siteDef(id);
  const done = elapse(s, turnsFor(s, d.clearDays * ECON.turnsPerDay));
  const stores = { ...done.stores };
  for (const [r, n] of Object.entries(d.reward) as [ResId, number][]) stores[r] += n;
  const toPack = Math.min(d.reward.food ?? 0, Math.max(0, Math.floor(packSize(done) - done.pack)));
  stores.food -= toPack;
  return note({ ...done, stores, pack: done.pack + toPack, holdings: { ...done.holdings, [id]: { since: dayOf(done), worked: {} } } }, `${d.name} cleared: ${amountsText(d.reward)}.`);
}

/** Days at camp, resting. */
export function rest(s: Econ, days: number): Econ {
  return atCamp(s) ? elapse(s, days * ECON.turnsPerDay) : s;
}

export function canPay(s: Econ, cost: Amounts): boolean {
  return (Object.entries(cost) as [ResId, number][]).every(([r, n]) => s.stores[r] >= n);
}

function pay(s: Econ, cost: Amounts): Econ {
  const stores = { ...s.stores };
  for (const [r, n] of Object.entries(cost) as [ResId, number][]) stores[r] -= n;
  return { ...s, stores };
}

/** The next level of a building, or undefined when it is finished. */
export function nextLevel(s: Econ, id: BuildingId) {
  return buildingDef(id).levels[s.built[id]];
}

export function canBuild(s: Econ, id: BuildingId): boolean {
  const next = nextLevel(s, id);
  return !!next && atCamp(s) && (id !== 'outpost' || isCleared(s, 'mossback')) && canPay(s, next.cost);
}

/** Buying takes no turns. */
export function build(s: Econ, id: BuildingId): Econ {
  if (!canBuild(s, id)) return s;
  const paid = pay(s, nextLevel(s, id)!.cost);
  const level = s.built[id] + 1;
  return note({ ...paid, built: { ...s.built, [id]: level } }, `Built: ${buildingDef(id).name}${level > 1 ? `, level ${level}` : ''}.`);
}

export function canRepair(s: Econ): boolean {
  return atCamp(s) && s.tools < 100 && canPay(s, ECON.repairCost);
}

export function repair(s: Econ): Econ {
  return canRepair(s) ? note({ ...pay(s, ECON.repairCost), tools: 100 }, 'The tools are fixed.') : s;
}
