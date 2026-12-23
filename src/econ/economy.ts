import { hexDistance } from '../hex/hex';
import { createRng } from '../rng';
import {
  ECON, GIANTS, RES, SIZES, amountsText, buildingDef, spotDef,
  type Amounts, type BuildingId, type Cost, type GiantDef, type ItemId, type ResId,
} from './data';
import { START_WEAPONS, bestLoad, loadPower, weaponDef, type HeroId, type WeaponDef } from './gear';
import { hexOf, nearOf, worldOf, type Place } from './world';

// The economy sandbox's rules (test-only), plain data with no drawing. Nothing is fought: clearing a place spends time
// and hands over its reward. The clock is in game turns, 100 to a day. Walking, clearing, building outposts and resting
// spend turns; camp menus do not. At the end of each day cleared places pay camp, camp eats, tools wear, guests come or go.
//
// The squad can only go where its pack lets it get back to camp or an outpost, so it is never stranded. Nothing stops it
// at an entrance: with too little strength it may fail, and with too little food it has to turn back.
// Camp and every outpost know the places within a day there and back. What is known of a place is in advisor.ts.

export interface Holding {
  /** Days of full work done on each thing it gives, which is what thins a giant. */
  worked: Amounts;
}

export interface Econ {
  seed: number;
  turn: number;
  /** Where the squad stands, and the hex it came from. */
  at: number;
  prev: number;
  /** 1 for each hex seen. */
  explored: Uint8Array;
  /** By place id: 1 for each place the scouts of camp or an outpost have found, and for each the squad has stood on. */
  scouted: Uint8Array;
  visited: Uint8Array;
  people: number;
  /** Rations the squad carries. 0 at camp and outposts, where it eats from the stores. */
  pack: number;
  /** Rations in the pack that were gathered on the way out of an empty camp. They do not go into the stores. */
  gathered: number;
  stores: Record<ResId, number>;
  /** Parts of a unit not paid or eaten yet, so small daily amounts add up. */
  owed: Record<string, number>;
  /** By place id. */
  holdings: Record<number, Holding>;
  /** Hexes with an outpost, in the order they were built. */
  outposts: number[];
  built: Record<BuildingId, number>;
  items: ItemId[];
  /** Weapons camp owns, by id. */
  weapons: string[];
  /** State of the tools, 100 to 0. */
  tools: number;
  /** Days in a row camp has gone short of food. */
  hungry: number;
  /** Days waited for the next guest. */
  waited: number;
  /** Dangerous places tried, so each roll of the dice is a new one and a run can be replayed. */
  tries: number;
  log: { day: number; text: string }[];
}

export function newEcon(seed: number): Econ {
  const stores = Object.fromEntries(RES.map((r) => [r.id, (ECON.startStores as Amounts)[r.id] ?? 0])) as Record<ResId, number>;
  const { camp, open, places } = worldOf(seed);
  return scout({
    seed, turn: 0, at: camp, prev: camp, explored: new Uint8Array(open.length), scouted: new Uint8Array(places.length), visited: new Uint8Array(places.length), people: ECON.startPeople, pack: 0, gathered: 0, stores, owed: {}, holdings: {},
    outposts: [], built: { workshop: 0, forge: 0, rack: 0, hut: 0 }, items: [], weapons: START_WEAPONS, tools: 100, hungry: 0, waited: 0, tries: 0, log: [],
  });
}

const note = (s: Econ, text: string): Econ => ({ ...s, log: [...s.log, { day: dayOf(s), text }] });
/** Days are counted from 1. */
export const dayOf = (s: Econ) => Math.floor(s.turn / ECON.turnsPerDay) + 1;
export const atCamp = (s: Econ) => s.at === worldOf(s.seed).camp;
export const bases = (s: Econ) => [worldOf(s.seed).camp, ...s.outposts];
export const atBase = (s: Econ) => atCamp(s) || s.outposts.includes(s.at);
export const isCleared = (s: Econ, p: Place) => !!s.holdings[p.id];
export const placeHere = (s: Econ): Place | undefined => worldOf(s.seed).places[worldOf(s.seed).placeAt[s.at]];
export const packSize = (s: Econ) => ECON.pack[s.built.rack] + (s.items.includes('bladder') ? ECON.bladderPack : 0);
export const beds = (s: Econ) => ECON.beds[s.built.hut];
export const capOf = (s: Econ, id: ResId) => (id === 'food' ? ECON.foodCap[s.built.rack] : ECON.materialCap[s.built.workshop]);
export const isWorn = (s: Econ) => s.tools < ECON.wornAt;
/** The heroes who go out. */
export const squadOf = (_s: Econ): HeroId[] => ['hunter', 'brewer'];
/** What a hero carries: the strongest of what camp owns. */
export const loadOf = (s: Econ, hero: HeroId): WeaponDef[] => bestLoad(s.weapons, hero);
/** The squad is as strong as the weapons it carries. */
export const strengthOf = (s: Econ) => squadOf(s).reduce((n, h) => n + loadPower(loadOf(s, h)), 0);
/** Everyone at camp now: the squad counts while it is home. */
export const peopleAtCamp = (s: Econ) => s.people - (atCamp(s) ? 0 : ECON.squad);

// ---- giants: which one lies where ----

const draws = new Map<number, GiantDef[]>();
/** The giants of a game, by corpse number. They are dealt six at a time, so the six corpses nearest home are all different. */
export function giantsOf(seed: number): GiantDef[] {
  let out = draws.get(seed);
  if (!out) {
    const rng = createRng(seed);
    out = [];
    while (out.length < worldOf(seed).corpses.length) {
      const deck = [...GIANTS];
      while (deck.length) out.push(deck.splice(Math.floor(rng() * deck.length), 1)[0]);
    }
    draws.set(seed, out);
  }
  return out;
}

export const giantAt = (s: Econ, p: Place): GiantDef | undefined => (p.corpse === undefined ? undefined : giantsOf(s.seed)[p.corpse]);
export const nameOf = (s: Econ, p: Place): string => giantAt(s, p)?.name ?? spotDef(p.spot!).name;

// ---- seeing and walking ----

/** The squad sees everything within its sight. */
function look(s: Econ): Econ {
  const sight = ECON.sight + (s.items.includes('lamp') ? 1 : 0);
  let explored: Uint8Array | null = null;
  let ring = [s.at];
  const met = new Set(ring);
  for (let d = 0; d <= sight; d++) {
    const next: number[] = [];
    for (const i of ring) {
      if (!s.explored[i]) (explored ??= s.explored.slice())[i] = 1;
      for (const n of nearOf(i)) if (n >= 0 && !met.has(n)) next.push((met.add(n), n));
    }
    ring = next;
  }
  return explored ? { ...s, explored } : s;
}

/** Steps out from a base that its scouts cover: half of what can be walked in the time they have. */
export const SCOUT_STEPS = Math.floor((ECON.scoutDays * ECON.turnsPerDay) / ECON.hexTurns / 2);

/** Scouts go out from the base the squad is at: every place they can walk to and back in a day is found, and the ground on the way is seen. */
function scout(s: Econ): Econ {
  const { open, placeAt } = worldOf(s.seed);
  const explored = s.explored.slice();
  const scouted = s.scouted.slice();
  const steps = new Map([[s.at, 0]]);
  for (const [i, d] of steps) {
    explored[i] = 1;
    if (placeAt[i] >= 0) scouted[placeAt[i]] = 1;
    for (const n of nearOf(i)) {
      if (n < 0) continue;
      explored[n] = 1;
      if (open[n] && d < SCOUT_STEPS && !blocks(s, i) && !steps.has(n)) steps.set(n, d + 1);
    }
  }
  // A place just past the last step has been seen, not scouted.
  return { ...s, explored, scouted };
}

/** An uncleared corpse can be walked up to but not through. */
function blocks(s: Econ, i: number): boolean {
  const p = worldOf(s.seed).places[worldOf(s.seed).placeAt[i]];
  return !!p && p.corpse !== undefined && !isCleared(s, p);
}

/** Whether a hex is on the side of the corpse the squad stands on that it came from. */
function sameSide(s: Econ, to: number): boolean {
  const beyond = placeHere(s)?.beyond;
  return beyond === undefined || (to === beyond) === (s.prev === beyond);
}

export interface Field {
  /** Steps from the nearest start, or -1. */
  dist: Int16Array;
  /** The hex one step nearer to it, or -1. */
  from: Int16Array;
}

/** Steps from some hexes to every hex the squad knows a way to. */
export function field(s: Econ, starts: number[]): Field {
  const { open } = worldOf(s.seed);
  const dist = new Int16Array(open.length).fill(-1);
  const from = new Int16Array(open.length).fill(-1);
  const queue = [...starts];
  for (const i of starts) dist[i] = 0;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const stuck = blocks(s, i);
    // Off a corpse the squad can only step back to the side it came from.
    if (stuck && !(i === s.at && q === 0)) continue;
    for (const n of nearOf(i)) {
      if (n < 0 || dist[n] >= 0 || !open[n] || !s.explored[n]) continue;
      if (stuck && !sameSide(s, n)) continue;
      dist[n] = dist[i] + 1;
      from[n] = i;
      queue.push(n);
    }
  }
  return { dist, from };
}

const homes = new WeakMap<Econ, Field>();
/** Steps from every known hex back to the nearest camp or outpost. */
export function homeField(s: Econ): Field {
  let f = homes.get(s);
  if (!f) homes.set(s, (f = field(s, bases(s))));
  return f;
}

const hexTurns = (s: Econ) => (s.items.includes('oilskin') ? ECON.oilskinHexTurns : ECON.hexTurns);
/** Rations the squad eats over that many turns away from a base. */
export const rationsFor = (turns: number) => (turns / ECON.turnsPerDay) * ECON.squad * ECON.eats;
const perHex = (s: Econ) => rationsFor(hexTurns(s));
const EPS = 1e-6;

/** What the pack would hold on leaving a base: full if the stores allow, keeping half a day of food for those at camp. */
function filledPack(s: Econ): number {
  const spare = s.stores.food - ((s.people - ECON.squad) * ECON.eats) / 2;
  return Math.floor(Math.max(ECON.foragePack, Math.min(packSize(s), spare)));
}
/** Rations at hand: the pack, or what it would be filled with. */
export const packNow = (s: Econ) => (atBase(s) ? filledPack(s) : s.pack);
/** Steps back to the nearest base from where the squad stands. */
function backSteps(s: Econ): number {
  return homeField(s).dist[blocks(s, s.at) ? s.prev : s.at] + (blocks(s, s.at) ? 1 : 0);
}

/** One step to a neighboring hex. The same state when the ground is closed or the pack would not get the squad back. */
export function step(s: Econ, to: number): Econ {
  if (!nearOf(s.at).includes(to) || !worldOf(s.seed).open[to] || !s.explored[to]) return s;
  if (blocks(s, s.at) && !sameSide(s, to)) return s;
  const base = to === worldOf(s.seed).camp || s.outposts.includes(to);
  const home = homeField(s).dist;
  const back = base ? 0 : blocks(s, to) ? home[blocks(s, s.at) ? s.prev : s.at] + 1 : home[to];
  const pack = packNow(s);
  if (back < 0 || pack + EPS < (1 + back) * perHex(s)) return s;
  const taken = atBase(s) ? Math.min(pack, s.stores.food) : 0;
  const out: Econ = { ...s, prev: s.at, pack, gathered: atBase(s) ? pack - taken : s.gathered, stores: { ...s.stores, food: s.stores.food - taken } };
  // The squad is on the road for the whole step, so it eats from the pack.
  const walked = elapse(out, hexTurns(s), true);
  const there = worldOf(s.seed).placeAt[to];
  const visited = there < 0 || s.visited[there] ? s.visited : s.visited.slice();
  if (there >= 0) visited[there] = 1;
  return look(settle({ ...walked, at: to, visited }));
}

/** At a base whatever is left in the pack goes into the stores, whole rations only. */
function settle(s: Econ): Econ {
  if (!atBase(s)) return s;
  return { ...s, pack: 0, gathered: 0, stores: { ...s.stores, food: s.stores.food + Math.max(0, Math.floor(s.pack - s.gathered + EPS)) } };
}

function pathIn(f: Field, to: number): number[] {
  const out: number[] = [];
  for (let i = to; i >= 0 && f.dist[i] > 0; i = f.from[i]) out.unshift(i);
  return out;
}

/** Whether the pack lasts along a path, filling up at every base on it, and always leaves the way back. */
function packLasts(s: Econ, path: number[]): boolean {
  const home = homeField(s).dist;
  const full = filledPack(s);
  let pack = packNow(s);
  let before = s.at;
  for (const i of path) {
    const base = i === worldOf(s.seed).camp || s.outposts.includes(i);
    const back = base ? 0 : blocks(s, i) ? home[before] + 1 : home[i];
    if (pack + EPS < (1 + back) * perHex(s)) return false;
    pack = base ? full : pack - perHex(s);
    before = i;
  }
  return true;
}

/** The way to a hex: the shortest, or one by way of a base when the pack needs filling. `far`: there is a way, but the pack will not last. */
export function route(s: Econ, to: number): { path: number[]; far: boolean } | null {
  const here = field(s, [s.at]);
  if (here.dist[to] < 0) return null;
  const direct = pathIn(here, to);
  if (packLasts(s, direct)) return { path: direct, far: false };
  const by = bases(s).filter((b) => b !== s.at && here.dist[b] >= 0).map((b) => {
    const on = field(s, [b]);
    return { total: here.dist[b] + on.dist[to], path: on.dist[to] < 0 ? [] : [...pathIn(here, b), ...pathIn(on, to)] };
  });
  const best = by.filter((x) => x.path.length && packLasts(s, x.path)).sort((a, b) => a.total - b.total)[0];
  return best ? { path: best.path, far: false } : { path: direct, far: true };
}

/** 1 for each known hex the squad can go to now and still get back. */
export function inReach(s: Econ): Uint8Array {
  const here = field(s, [s.at]).dist;
  const home = homeField(s).dist;
  const steps = Math.floor(packNow(s) / perHex(s) + EPS);
  const full = Math.floor(filledPack(s) / perHex(s) + EPS);
  return Uint8Array.from(here, (d, i) => (d >= 0 && home[i] >= 0 && (d + home[i] <= steps || 2 * home[i] <= full) ? 1 : 0));
}

/** Hexes the squad can still go out, keeping enough to get back. */
export const reachLeft = (s: Econ) => Math.max(0, Math.floor((packNow(s) / perHex(s) - backSteps(s)) / 2 + EPS));

/** Dirt roads: from each cleared place and each outpost to the nearest base, joined up on the way. Lists of hexes. */
export function roads(s: Econ): number[][] {
  const near = homeField(s);
  const out = worldOf(s.seed).places.filter((p) => isCleared(s, p) && near.dist[p.at] > 0).map((p) => [near.from[p.at], p.at, near] as const);
  const camp = s.outposts.length ? field({ ...s, at: worldOf(s.seed).camp }, [worldOf(s.seed).camp]) : near;
  const lines = [...out, ...s.outposts.map((i) => [camp.from[i], i, camp] as const)];
  const drawn = new Set<string>();
  const found: number[][] = [];
  for (const [, end, f] of lines) {
    const line = [end];
    for (let i = end; f.from[i] >= 0; i = f.from[i]) {
      const key = `${Math.min(i, f.from[i])}-${Math.max(i, f.from[i])}`;
      line.push(f.from[i]);
      if (drawn.has(key)) break;
      drawn.add(key);
    }
    if (line.length > 1) found.push(line);
  }
  return found;
}

// ---- what cleared places pay ----

/** Amounts for an ordinary place of its size, rounded to whole units or to halves. */
const scaled = (amounts: Amounts, p: Place, parts: number): Amounts =>
  Object.fromEntries((Object.entries(amounts) as [ResId, number][]).map(([r, n]) => [r, Math.max(1, Math.round(n * SIZES[p.size].pays * parts)) / parts]));

/** A giant's own part and its silk, which are the same thing for one that gives silk. */
const withSilk = (own: ResId, n: { own: number; silk: number }): Amounts => (own === 'silk' ? { silk: n.own + n.silk } : { [own]: n.own, silk: n.silk });

/** What a place gives on a full day before it thins. */
export function dailyOf(s: Econ, p: Place): Amounts {
  const g = giantAt(s, p);
  return g ? withSilk(g.gives, ECON.corpseDaily) : scaled(spotDef(p.spot!).daily, p, 2);
}

export function rewardOf(s: Econ, p: Place): Amounts {
  const g = giantAt(s, p);
  return g ? { ...withSilk(g.gives, ECON.corpseReward), ...(g.oddity ? { [g.oddity]: 1 } : {}) } : scaled(spotDef(p.spot!).reward, p, 1);
}

/** How rich a giant still is in one thing, from 1 down to its floor. Ordinary places never thin. */
export function richness(s: Econ, p: Place, res: ResId): number {
  return p.corpse === undefined ? 1 : Math.max(ECON.floor, 0.5 ** ((s.holdings[p.id]?.worked[res] ?? 0) / ECON.halfLife));
}

const selfTending = (p: Place) => !!p.spot && !!spotDef(p.spot).selfTending;
export const clearedPlaces = (s: Econ) => worldOf(s.seed).places.filter((p) => isCleared(s, p));

/**
 * The places with someone on them. Each outpost's crew takes the nearest ones, then everyone at camp takes the best
 * paying of the rest, one place each. A hungry camp sends nobody.
 */
export function tended(s: Econ): Set<number> {
  const out = new Set<number>();
  const open = clearedPlaces(s).filter((p) => !selfTending(p));
  for (const o of s.outposts) {
    const near = open.filter((p) => !out.has(p.id)).sort((a, b) => hexDistance(hexOf(a.at), hexOf(o)) - hexDistance(hexOf(b.at), hexOf(o)));
    for (const p of near.slice(0, ECON.outpostCrew)) out.add(p.id);
  }
  if (s.hungry > 0) return out;
  const worth = (p: Place) => (Object.entries(dailyOf(s, p)) as [ResId, number][]).reduce((n, [r, v]) => n + (s.stores[r] < capOf(s, r) ? v * richness(s, p, r) : 0), 0);
  for (const p of open.filter((x) => !out.has(x.id)).sort((a, b) => worth(b) - worth(a)).slice(0, peopleAtCamp(s))) out.add(p.id);
  return out;
}

/** What a place pays a day right now, before the stores' cap. */
export function payOf(s: Econ, p: Place, hands = tended(s)): Amounts {
  if (!isCleared(s, p)) return {};
  const daily = dailyOf(s, p);
  if (selfTending(p)) return daily;
  const share = (hands.has(p.id) ? 1 : ECON.untended) * (isWorn(s) ? ECON.wornPay : 1);
  return Object.fromEntries((Object.entries(daily) as [ResId, number][]).map(([r, n]) => [r, n * richness(s, p, r) * share]));
}

/** Everything camp takes in on a day like today. */
export function income(s: Econ): Amounts {
  const hands = tended(s);
  const out: Amounts = {};
  for (const p of clearedPlaces(s)) for (const [r, n] of Object.entries(payOf(s, p, hands)) as [ResId, number][]) out[r] = (out[r] ?? 0) + n;
  return out;
}

// ---- the clock ----

/** The end of a day: places pay, camp eats, tools wear, guests come or go. */
function endDay(s: Econ): Econ {
  let next: Econ = { ...s, stores: { ...s.stores }, owed: { ...s.owed }, holdings: { ...s.holdings } };
  const hands = tended(s);
  for (const p of clearedPlaces(s)) {
    const worked = { ...s.holdings[p.id].worked };
    for (const [r, n] of Object.entries(payOf(s, p, hands)) as [ResId, number][]) {
      // A full store takes nothing, so nothing is dug and a giant does not thin.
      const room = capOf(s, r) - next.stores[r];
      if (room <= 0) continue;
      const key = `${p.id}:${r}`;
      const due = (next.owed[key] ?? 0) + n;
      const whole = Math.floor(due + EPS);
      next.stores[r] += Math.min(whole, room);
      next.owed[key] = due - whole;
      worked[r] = (worked[r] ?? 0) + (hands.has(p.id) ? 1 : ECON.untended);
    }
    next.holdings[p.id] = { worked };
  }

  const due = Math.floor((next.owed.eat ?? 0) + EPS);
  next.owed.eat = (next.owed.eat ?? 0) - due;
  const short = next.stores.food < due;
  next.stores.food = Math.max(0, next.stores.food - due);
  next.hungry = short ? next.hungry + 1 : 0;
  if (short && next.hungry === 1) next = note(next, 'Camp ran short of food. Nobody from camp tends anything until it eats.');
  if (next.hungry >= ECON.guestLeavesAfter && next.people > ECON.startPeople) next = note({ ...next, people: next.people - 1, hungry: 1 }, 'A hungry guest left camp.');

  next.tools = Math.max(0, s.tools - ECON.wearPerDay);
  if (isWorn(next) && !isWorn(s)) next = note(next, 'The tools are worn. Cleared places pay half until they are fixed.');

  if (next.people < beds(next) && !short && next.stores.food >= next.people * ECON.eats) {
    next.waited += 1;
    if (next.waited >= ECON.guestEvery) next = note({ ...next, waited: 0, people: next.people + 1 }, 'Someone new moved into camp.');
  }
  return next;
}

/** Lets turns pass. `road`: the squad is walking, so it eats from the pack even if it set out from a base. */
function elapse(s: Econ, turns: number, road = !atBase(s)): Econ {
  let next = s;
  for (let left = Math.ceil(turns - EPS); left > 0; ) {
    const part = Math.min(left, ECON.turnsPerDay - (next.turn % ECON.turnsPerDay));
    left -= part;
    const eaters = road ? next.people - ECON.squad : next.people;
    next = {
      ...next,
      turn: next.turn + part,
      pack: road ? Math.max(0, next.pack - rationsFor(part)) : next.pack,
      owed: { ...next.owed, eat: (next.owed.eat ?? 0) + (part / ECON.turnsPerDay) * eaters * ECON.eats },
    };
    if (next.turn % ECON.turnsPerDay === 0) next = endDay(next);
  }
  return next;
}

// ---- clearing ----

export const clearTurns = (s: Econ, p: Place) =>
  Math.round(ECON.turnsPerDay * (p.spot ? spotDef(p.spot).clearDays * SIZES[p.size].time : ECON.corpseDays + p.danger * ECON.corpseDaysPerDanger) * (s.items.includes('claw') ? ECON.clawShare : 1));

/** The chance that the squad fails somewhere: more for each point of danger above its strength. */
export const riskOf = (s: Econ, p: Place) => Math.min(ECON.maxRisk, Math.max(0, p.danger - strengthOf(s)) * ECON.riskPerPoint);

/** Rations left for the work where the squad stands, once the walk to the nearest base is set aside. */
export const spareRations = (s: Econ) => Math.max(0, packNow(s) - backSteps(s) * perHex(s));
export const walkHomeRations = (s: Econ) => backSteps(s) * perHex(s);
/** Whether the spare rations last for clearing a place. */
export const foodLasts = (s: Econ, p: Place) => spareRations(s) + EPS >= rationsFor(clearTurns(s, p));

/** Someone lost on a failed corpse expedition: nobody with the charm, or when only the squad is left. */
export const losesPerson = (s: Econ, p: Place) => p.corpse !== undefined && !s.items.includes('charm') && s.people > ECON.squad;

/** The one-off find a place holds, or null when it has none left to give. */
export function findOf(s: Econ, p: Place): GiantDef['item'] | null {
  const item = giantAt(s, p)?.item;
  if (!item) return null;
  return ('id' in item ? s.items.includes(item.id) : s.weapons.includes(item.weapon)) ? null : item;
}
export const findName = (item: GiantDef['item']): { name: string; does: string } => ('id' in item ? item : weaponDef(item.weapon));

/**
 * The mock clear where the squad stands: time passes, then the place is camp's and its reward is handed over. The squad
 * turns back when its food runs out, and can fail when the place is more dangerous than it is strong. `sure` is the
 * playtest shortcut: no time, no food, no dice.
 */
export function clearHere(s: Econ, sure = false): Econ {
  const p = placeHere(s);
  if (!p || isCleared(s, p)) return s;
  const giant = giantAt(s, p);
  const what = giant ? 'giant' : nameOf(s, p).toLowerCase();
  let done = s;
  if (!sure) {
    if (!foodLasts(s, p)) {
      const turns = Math.floor((spareRations(s) / rationsFor(1)) + EPS);
      return note(elapse(s, turns), `The food ran low at the ${what}. The squad turned back with nothing.`);
    }
    done = elapse(s, clearTurns(s, p));
    const risk = riskOf(s, p);
    if (risk > 0) {
      const dice = createRng(s.seed * 31 + s.tries * 7919 + 1)();
      done = { ...done, tries: done.tries + 1 };
      if (dice < risk) {
        const lost = losesPerson(done, p);
        const back = walkHomeRations(s);
        done = { ...done, people: done.people - (lost ? 1 : 0), pack: back + Math.max(0, done.pack - back) / 2 };
        return note(done, `The squad was driven out of the ${what}. Half the spare rations are gone${lost ? ', and one person did not come back' : ''}.`);
      }
    }
  }
  const reward = rewardOf(s, p);
  const stores = { ...done.stores };
  for (const [r, n] of Object.entries(reward) as [ResId, number][]) stores[r] += n;
  const item = findOf(done, p);
  done = { ...done, stores, holdings: { ...done.holdings, [p.id]: { worked: {} } } };
  if (item && 'id' in item) done = { ...done, items: [...done.items, item.id] };
  else if (item) done = { ...done, weapons: [...done.weapons, item.weapon] };
  return look(note(done, `${nameOf(s, p)} cleared: ${amountsText(reward)}${item ? `, and the ${findName(item).name}` : ''}.`));
}

// ---- spending ----

export const canPay = (s: Econ, cost: Cost) => (Object.entries(cost) as [ResId, number][]).every(([r, n]) => s.stores[r] >= n);

function pay(s: Econ, cost: Cost): Econ {
  const stores = { ...s.stores };
  for (const [r, n] of Object.entries(cost) as [ResId, number][]) stores[r] -= n;
  return { ...s, stores };
}

/** The next level of a building, or undefined when it is finished. */
export const nextLevel = (s: Econ, id: BuildingId) => buildingDef(id).levels[s.built[id]];
export const canBuild = (s: Econ, id: BuildingId) => atCamp(s) && !!nextLevel(s, id) && canPay(s, nextLevel(s, id)!.cost);

/** Buying takes no turns. */
export function build(s: Econ, id: BuildingId): Econ {
  if (!canBuild(s, id)) return s;
  const level = s.built[id] + 1;
  return note({ ...pay(s, nextLevel(s, id)!.cost), built: { ...s.built, [id]: level } }, `Built: ${buildingDef(id).name}${level > 1 ? `, level ${level}` : ''}.`);
}

/** Whether camp's forge is good enough for a weapon it can make. */
export const forgeMakes = (s: Econ, w: WeaponDef) => w.forge !== undefined && s.built.forge >= w.forge;
export const canMake = (s: Econ, w: WeaponDef) => atCamp(s) && forgeMakes(s, w) && !s.weapons.includes(w.id) && canPay(s, w.cost!);

/** Makes a weapon at the forge. It takes no turns. */
export function makeWeapon(s: Econ, id: string): Econ {
  const w = weaponDef(id);
  if (!canMake(s, w)) return s;
  return note({ ...pay(s, w.cost!), weapons: [...s.weapons, id] }, `Made: ${w.name}.`);
}

export const canRepair = (s: Econ) => atCamp(s) && s.tools < 100 && canPay(s, ECON.repairCost);
export const repair = (s: Econ): Econ => (canRepair(s) ? note({ ...pay(s, ECON.repairCost), tools: 100 }, 'The tools are fixed.') : s);

export function outpostCost(s: Econ): Cost {
  const n = s.outposts.length;
  return { wood: ECON.outpostCost.wood! + n * ECON.outpostMore.wood!, stone: ECON.outpostCost.stone! + n * ECON.outpostMore.stone! };
}

/** What stands in the way of an outpost where the squad is, or null when it can be built. */
export function outpostBlock(s: Econ): string | null {
  const p = placeHere(s);
  if (!p || !isCleared(s, p)) return 'An outpost needs a cleared place.';
  if (bases(s).some((b) => hexDistance(hexOf(b), hexOf(s.at)) < ECON.outpostGap)) return `Too close to ${s.outposts.some((b) => hexDistance(hexOf(b), hexOf(s.at)) < ECON.outpostGap) ? 'another outpost' : 'camp'}.`;
  if (!canPay(s, outpostCost(s))) return `It costs ${amountsText(outpostCost(s))}.`;
  if (packNow(s) + EPS < rationsFor(ECON.outpostDays * ECON.turnsPerDay)) return 'The pack is too empty to stay and build.';
  return null;
}

/** Builds an outpost here, paid for from camp's stores. */
export function buildOutpost(s: Econ): Econ {
  if (outpostBlock(s)) return s;
  const done = elapse(pay(s, outpostCost(s)), ECON.outpostDays * ECON.turnsPerDay);
  const out = scout(settle({ ...done, outposts: [...done.outposts, s.at] }));
  const found = out.scouted.reduce((n, x, i) => n + (x && !s.scouted[i] ? 1 : 0), 0);
  return note(out, `Outpost built at the ${nameOf(s, placeHere(s)!).toLowerCase()}. Its scouts found ${found === 0 ? 'nothing new' : `${found} new ${found === 1 ? 'place' : 'places'}`}.`);
}

/** Days at camp or an outpost, resting. */
export const rest = (s: Econ, days: number): Econ => (atBase(s) ? elapse(s, days * ECON.turnsPerDay) : s);

/** The playtest shortcut: every store filled to its cap. */
export const fillStores = (s: Econ): Econ => ({ ...s, stores: Object.fromEntries(RES.map((r) => [r.id, r.kind === 'unknown' ? s.stores[r.id] : Math.max(s.stores[r.id], capOf(s, r.id))])) as Econ['stores'] });
