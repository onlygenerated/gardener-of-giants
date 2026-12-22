import { hexDistance } from '../hex/hex';
import { createRng } from '../rng';
import {
  ECON, GIANTS, RES, amountsText, buildingDef, spotDef,
  type Amounts, type BuildingId, type Cost, type GiantDef, type ItemId, type ResId,
} from './data';
import { hexOf, nearOf, worldOf, type Place } from './world';

// The economy sandbox's rules (test-only), plain data with no drawing. Nothing is fought: clearing a place spends time
// and hands over its reward. The clock is in game turns, 100 to a day. Walking, clearing, building outposts and resting
// spend turns; camp menus do not. At the end of each day cleared places pay camp, camp eats, tools wear, guests come or go.
//
// The squad can only go where its pack lets it get back to camp or an outpost, so it is never stranded. A corpse takes a
// kit, and the squad may fail when the corpse is more dangerous than camp is strong.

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
  people: number;
  /** Rations the squad carries. 0 at camp and outposts, where it eats from the stores. */
  pack: number;
  /** Rations in the pack that were gathered on the way out of an empty camp. They do not go into the stores. */
  gathered: number;
  stores: Record<ResId, number>;
  kits: number;
  /** Parts of a unit not paid or eaten yet, so small daily amounts add up. */
  owed: Record<string, number>;
  /** By place id. */
  holdings: Record<number, Holding>;
  /** Hexes with an outpost, in the order they were built. */
  outposts: number[];
  built: Record<BuildingId, number>;
  items: ItemId[];
  /** State of the tools, 100 to 0. */
  tools: number;
  /** Days in a row camp has gone short of food. */
  hungry: number;
  /** Days waited for the next guest. */
  waited: number;
  /** Corpse expeditions tried, so each roll of the dice is a new one and a run can be replayed. */
  tries: number;
  log: { day: number; text: string }[];
}

export function newEcon(seed: number): Econ {
  const stores = Object.fromEntries(RES.map((r) => [r.id, (ECON.startStores as Amounts)[r.id] ?? 0])) as Record<ResId, number>;
  const { camp, open } = worldOf(seed);
  return look({
    seed, turn: 0, at: camp, prev: camp, explored: new Uint8Array(open.length), people: ECON.startPeople, pack: 0, gathered: 0, stores, kits: 0, owed: {}, holdings: {},
    outposts: [], built: { workshop: 0, forge: 0, rack: 0, hut: 0 }, items: [], tools: 100, hungry: 0, waited: 0, tries: 0, log: [],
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
export const strengthOf = (s: Econ) => ECON.strength[s.built.forge] + (s.items.includes('staff') ? 1 : 0);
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

/** An uncleared corpse can be walked up to but not through. */
function blocks(s: Econ, i: number): boolean {
  const p = worldOf(s.seed).places[worldOf(s.seed).placeAt[i]];
  return !!p && p.corpse !== undefined && !isCleared(s, p);
}

export interface Field {
  /** Steps from the nearest start, or -1. */
  dist: Int16Array;
  /** The hex one step nearer to it, or -1. */
  from: Int16Array;
}

/** Steps from some hexes to every hex the squad knows a way to. */
export function field(s: Econ, starts: number[]): Field {
  const { open, regionOf } = worldOf(s.seed);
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
      if (stuck && regionOf[n] !== regionOf[s.prev]) continue;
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
  if (blocks(s, s.at) && worldOf(s.seed).regionOf[to] !== worldOf(s.seed).regionOf[s.prev]) return s;
  const base = to === worldOf(s.seed).camp || s.outposts.includes(to);
  const home = homeField(s).dist;
  const back = base ? 0 : blocks(s, to) ? home[blocks(s, s.at) ? s.prev : s.at] + 1 : home[to];
  const pack = packNow(s);
  if (back < 0 || pack + EPS < (1 + back) * perHex(s)) return s;
  const taken = atBase(s) ? Math.min(pack, s.stores.food) : 0;
  const out: Econ = { ...s, prev: s.at, pack, gathered: atBase(s) ? pack - taken : s.gathered, stores: { ...s.stores, food: s.stores.food - taken } };
  // The squad is on the road for the whole step, so it eats from the pack.
  const walked = elapse(out, hexTurns(s), true);
  return look(settle({ ...walked, at: to }));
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

/** What a place gives on a full day before it thins. */
export function dailyOf(s: Econ, p: Place): Amounts {
  const g = giantAt(s, p);
  return g ? { [g.gives]: ECON.corpseDaily.own, silk: ECON.corpseDaily.silk } : spotDef(p.spot!).daily;
}

export function rewardOf(s: Econ, p: Place): Amounts {
  const g = giantAt(s, p);
  return g ? { [g.gives]: ECON.corpseReward.own, silk: ECON.corpseReward.silk } : spotDef(p.spot!).reward;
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
  Math.round(ECON.turnsPerDay * (p.spot ? spotDef(p.spot).clearDays : ECON.corpseDays + p.danger * ECON.corpseDaysPerDanger) * (s.items.includes('claw') ? ECON.clawShare : 1));

/** The chance that a corpse expedition fails. */
export const riskOf = (s: Econ, p: Place) => Math.min(ECON.maxRisk, Math.max(0, p.danger - strengthOf(s)) * ECON.riskPerPoint);

/** What stands in the way of clearing the place the squad is on, or null when it can start. */
export function clearBlock(s: Econ, p: Place): string | null {
  if (s.at !== p.at || isCleared(s, p)) return 'The squad is not there.';
  if (p.corpse !== undefined && s.kits < 1) return s.built.workshop ? 'It takes an expedition kit. The workshop at camp makes them.' : 'It takes an expedition kit. Build a workshop at camp to make them.';
  const need = rationsFor(clearTurns(s, p)) + backSteps(s) * perHex(s);
  if (packNow(s) + EPS < need) return `It takes ${Math.ceil(need * 10 - EPS) / 10} rations to clear this and get back. The pack has ${Math.floor(packNow(s) * 10) / 10}.`;
  return null;
}

/** The mock clear: time passes, then the place is camp's and its reward is handed over. A corpse can go wrong. */
export function clearHere(s: Econ): Econ {
  const p = placeHere(s);
  if (!p || clearBlock(s, p)) return s;
  const giant = giantAt(s, p);
  const name = nameOf(s, p);
  let done = elapse(s, clearTurns(s, p));
  if (giant) {
    const roll = createRng(s.seed * 31 + s.tries * 7919 + 1)();
    done = { ...done, kits: done.kits - 1, tries: done.tries + 1 };
    if (roll < riskOf(s, p)) {
      const back = backSteps(s) * perHex(s);
      const safe = s.items.includes('charm') || done.people <= ECON.squad;
      done = { ...done, people: done.people - (safe ? 0 : 1), pack: back + Math.max(0, done.pack - back) / 2 };
      return note(done, `The expedition into the giant failed. The kit and half the spare rations are gone${safe ? '' : ', and one person did not come back'}.`);
    }
  }
  const reward = rewardOf(s, p);
  const stores = { ...done.stores };
  for (const [r, n] of Object.entries(reward) as [ResId, number][]) stores[r] += n;
  const item = giant && !done.items.includes(giant.item.id) ? giant.item : null;
  done = { ...done, stores, holdings: { ...done.holdings, [p.id]: { worked: {} } }, items: item ? [...done.items, item.id] : done.items };
  return look(note(done, `${name} cleared: ${amountsText(reward)}${item ? `, and the ${item.name}` : ''}.`));
}

// ---- spending ----

const strange = (s: Econ) => RES.filter((r) => r.strange).reduce((n, r) => n + s.stores[r.id], 0);
export const haveOf = (s: Econ, r: ResId | 'any') => (r === 'any' ? strange(s) : s.stores[r]);
export const canPay = (s: Econ, cost: Cost) => (Object.entries(cost) as [ResId | 'any', number][]).every(([r, n]) => haveOf(s, r) >= n);

function pay(s: Econ, cost: Cost): Econ {
  const stores = { ...s.stores };
  for (const [r, n] of Object.entries(cost) as [ResId | 'any', number][]) {
    if (r !== 'any') stores[r] -= n;
    // Any giant material will do: take from whatever there is most of.
    else for (let i = 0; i < n; i++) stores[RES.filter((x) => x.strange).reduce((a, b) => (stores[b.id] > stores[a.id] ? b : a)).id] -= 1;
  }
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

export const canRepair = (s: Econ) => atCamp(s) && s.tools < 100 && canPay(s, ECON.repairCost);
export const repair = (s: Econ): Econ => (canRepair(s) ? note({ ...pay(s, ECON.repairCost), tools: 100 }, 'The tools are fixed.') : s);

export const canMakeKit = (s: Econ) => atCamp(s) && s.kits < ECON.kitsHeld[s.built.workshop] && canPay(s, ECON.kitCost);
export const makeKit = (s: Econ): Econ => (canMakeKit(s) ? { ...pay(s, ECON.kitCost), kits: s.kits + 1 } : s);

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
  return note(settle({ ...done, outposts: [...done.outposts, s.at] }), `Outpost built at the ${nameOf(s, placeHere(s)!).toLowerCase()} in ${worldOf(s.seed).regions[worldOf(s.seed).regionOf[s.at]].name}.`);
}

/** Days at camp or an outpost, resting. */
export const rest = (s: Econ, days: number): Econ => (atBase(s) ? elapse(s, days * ECON.turnsPerDay) : s);

