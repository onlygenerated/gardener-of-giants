import { armorById } from '../camp/items';
import { PATHS, canLevelUp, newProgress, pathFlasks, pathFor, type Progress } from '../camp/levels';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import type { CorpseState, Inside } from '../corpse/corpse';
import { hexDistance } from '../hex/hex';
import { createRng } from '../rng';
import {
  ECON, GIANTS, RES, SIZES, amountsText, buildingDef, spotDef,
  type Amounts, type BuildingId, type Cost, type GiantDef, type ItemId, type ResId,
} from './data';
import { START_WEAPONS, WEAPONS, bestLoad, canCarry, fits, loadPower, weaponDef, type WeaponDef } from './gear';
import { siteExtra } from './sites';
import { GOODS, GUESTS, START_PEOPLE, VISITORS, visitorDef, type GoodId, type Job, type Person } from './people';
import { hexOf, nearOf, worldOf, type Place } from './world';

// The economy sandbox's rules (test-only), plain data with no drawing. Every place is walked and fought through on a map
// of its own (inside.ts). The clock is in game turns, 100 to a day. Walking, every turn inside a place,
// building outposts and resting spend turns; camp menus do not. At the end of each day cleared places pay camp, camp eats, tools wear, guests come or go.
//
// The squad can only set out where its pack lets it get back to camp or an outpost. Inside a place it can stay longer than
// its food lasts. It can always walk home, but without food everyone loses health. Nothing stops it at an entrance.
// Camp and every outpost know the places within a day there and back. What is known of a place is in advisor.ts.
//
// Everyone at camp has a job the player gave them: out with the squad, the Keeper of a cleared place, crafting or trading.
// A cleared place gives its daily yield with nobody there, and a Keeper adds a bonus by their skill. Who is in the squad also decides how much it eats, how strong it is and how well it
// sizes up what it finds.

export interface Holding {
  /** Days of the most it can give, taken from each thing, which is what thins a giant. */
  worked: Amounts;
}

export interface Visitor {
  id: string;
  /** The day they leave. */
  leaves: number;
  want: ResId;
  give: ResId;
  /** Trades done, and still on offer. */
  done: number;
  left: number;
}

/** The squad inside a giant or an ordinary place. */
export interface Stay {
  /** The place's id. */
  place: number;
  now: Inside;
  /** The part of a turn not on the clock yet, with something that makes time inside pass slower. */
  part: number;
  /** Turns the leaders have taken since the squad went in. */
  acts: number;
  /** How things stood at the entrance, to tell afterwards what it came to. */
  since: { turn: number; log: number; pack: number; people: Person[] };
}

export interface Econ {
  seed: number;
  turn: number;
  /** Where the squad stands, and the hex it came from. */
  at: number;
  prev: number;
  /** 1 for each hex seen. */
  explored: Uint8Array;
  /** By place id: how well each found place was sized up, from 1 (vague) to 3 (clear). 0 for one not found. */
  read: Uint8Array;
  /** By place id: the name of who sized it up. None for the first places, which camp knows well. */
  finder: Record<number, string>;
  /** By place id: 1 for each place the squad has stood on. */
  visited: Uint8Array;
  people: Person[];
  /** Who leads the squad, by id. */
  lead: string;
  /** Rations the squad carries. 0 at camp and outposts, where it eats from the stores. */
  pack: number;
  /** Rations in the pack that were gathered on the way out of an empty camp. They do not go into the stores. */
  gathered: number;
  stores: Record<ResId, number>;
  /** Parts of a unit not paid or eaten yet, so small daily amounts add up. */
  owed: Record<string, number>;
  /** The place the squad is inside, if any, and what it left behind in the ones it walked out of, by place id. */
  inside: Stay | null;
  sites: Record<number, CorpseState>;
  /** What is still in the places the squad has been in, by place id. */
  left: Record<number, Amounts>;
  /** Who fell inside a place, by id. They never come again. */
  fallen: string[];
  /** Health lost, by person. A base makes everyone whole again. */
  wounds: Record<string, number>;
  /** Turns the squad has gone without food since it left a base. */
  starved: number;
  /** By place id. */
  holdings: Record<number, Holding>;
  /** Hexes with an outpost, in the order they were built. */
  outposts: number[];
  built: Record<BuildingId, number>;
  items: ItemId[];
  /** Weapons camp owns, by id. */
  weapons: string[];
  /** Weapons the player picked, by person. Someone without an entry takes the strongest there is. */
  picks: Record<string, string[]>;
  /** The armor each person wears, by its id in the campaign. */
  armor: Record<string, string>;
  /** Experience and level by person, as in the campaign. */
  growth: Record<string, Progress>;
  /** The weapon the player is saving for. */
  goal: string | null;
  /** Creatures seen, for the journal. */
  creatures: KindId[];
  /** Salves, bombs and torches camp owns, those with the squad too, how many of them the player wants in the bag, and what is in it on the road. */
  goods: Record<GoodId, number>;
  bag: Record<GoodId, number>;
  carry: Record<GoodId, number>;
  /** The part of a thing the Crafter has done. */
  crafting: number;
  /** Who is at camp to trade, days since the last one left, and how many have come. */
  visitor: Visitor | null;
  quiet: number;
  visits: number;
  /** State of the tools, 100 to 0. */
  tools: number;
  /** Days in a row camp has gone short of food. */
  hungry: number;
  /** Days waited for the next guest. */
  waited: number;
  log: { day: number; text: string }[];
}

export function newEcon(seed: number): Econ {
  const stores = Object.fromEntries(RES.map((r) => [r.id, (ECON.startStores as Amounts)[r.id] ?? 0])) as Record<ResId, number>;
  const { camp, open, places } = worldOf(seed);
  return scout({
    seed, turn: 0, at: camp, prev: camp, explored: new Uint8Array(open.length), read: new Uint8Array(places.length), finder: {}, visited: new Uint8Array(places.length), people: START_PEOPLE, lead: START_PEOPLE[0].id, pack: 0, gathered: 0, stores, owed: {}, inside: null, sites: {}, left: {}, fallen: [], wounds: {}, starved: 0, holdings: {},
    outposts: [], built: { workshop: 0, forge: 0, rack: 0, hut: 0 }, items: [], weapons: START_WEAPONS, picks: {}, armor: { hunter: 'paddedHide' }, growth: {}, goal: null, creatures: [], goods: { salve: 0, bomb: 0, torch: 0 }, bag: { salve: 0, bomb: 0, torch: 0 }, carry: { salve: 0, bomb: 0, torch: 0 },
    crafting: 0, visitor: null, quiet: 0, visits: 0, tools: 100, hungry: 0, waited: 0, log: [],
  }, true);
}

export const note = (s: Econ, text: string): Econ => ({ ...s, log: [...s.log, { day: dayOf(s), text }] });
/** Days are counted from 1. */
export const dayOf = (s: Econ) => Math.floor(s.turn / ECON.turnsPerDay) + 1;
export const atCamp = (s: Econ) => s.at === worldOf(s.seed).camp;
export const bases = (s: Econ) => [worldOf(s.seed).camp, ...s.outposts];
/** At camp or an outpost, and not inside the place the outpost stands at. */
export const atBase = (s: Econ) => !s.inside && (atCamp(s) || s.outposts.includes(s.at));
/** Nobody is left. The game is over. */
export const isOver = (s: Econ) => !s.people.length;
export const isCleared = (s: Econ, p: Place) => !!s.holdings[p.id];
export const placeHere = (s: Econ): Place | undefined => worldOf(s.seed).places[worldOf(s.seed).placeAt[s.at]];
export const packSize = (s: Econ) => ECON.pack[s.built.rack] + (s.items.includes('bladder') ? ECON.bladderPack : 0);
export const beds = (s: Econ) => ECON.beds[s.built.hut];
export const capOf = (s: Econ, id: ResId) => (id === 'food' ? ECON.foodCap[s.built.rack] : ECON.materialCap[s.built.workshop]);
export const isWorn = (s: Econ) => s.tools < ECON.wornAt;

// ---- people ----

/** Who goes out, the leader first. */
export const squadOf = (s: Econ): Person[] => s.people.filter((x) => x.job === 'trip').sort((a, b) => Number(b.id === s.lead) - Number(a.id === s.lead));
export const personOn = (s: Econ, job: Job): Person | undefined => s.people.find((x) => x.job === job);
/** The sharpest eye in the squad, who sizes up what it finds. */
export const sharpest = (s: Econ): Person => squadOf(s).reduce((a, b) => (b.wits > a.wits ? b : a));

/** What each of the squad carries: what the player picked for them, or else the strongest left, the heroes choosing first. */
export function loadsOf(s: Econ, squad = squadOf(s)): { who: Person; load: WeaponDef[] }[] {
  const picked = (x: Person) => (s.picks[x.id] ?? []).filter((id) => s.weapons.includes(id));
  let owned = s.weapons.filter((id) => !squad.some((x) => picked(x).includes(id)));
  const turnOf = (x: Person) => (x.hero ? ['hunter', 'brewer', 'spotter'].indexOf(x.hero) : 3);
  const loads = [...squad].sort((a, b) => turnOf(a) - turnOf(b)).map((who) => {
    const load = s.picks[who.id] ? picked(who).map(weaponDef) : bestLoad(owned, who.hero);
    owned = owned.filter((id) => !load.some((w) => w.id === id));
    return { who, load };
  });
  return squad.map((x) => loads.find((l) => l.who === x)!);
}
/** What one person carries, or would carry if they went along. */
export const loadOf = (s: Econ, who: Person): WeaponDef[] => loadsOf(s, who.job === 'trip' ? squadOf(s) : [...squadOf(s), who]).find((x) => x.who.id === who.id)!.load;

/** Puts a weapon in someone's hand. A two-handed one empties both, and whoever had it picks again from what is left. */
export function pickWeapon(s: Econ, id: string, weapon: string): Econ {
  const who = s.people.find((x) => x.id === id);
  const w = weaponDef(weapon);
  if (!who || !atCamp(s) || !s.weapons.includes(weapon) || !canCarry(w, who.hero)) return s;
  const kept = loadOf(s, who).filter((x) => w.hand !== 'two' && x.hand !== 'two' && x.hand !== w.hand && x.id !== weapon);
  const picks = Object.fromEntries(Object.entries(s.picks).filter(([, ids]) => !ids.includes(weapon)));
  return { ...s, picks: { ...picks, [id]: [...kept.map((x) => x.id), weapon] } };
}
/** Back to the strongest camp owns. */
export function pickStrongest(s: Econ, id: string): Econ {
  const { [id]: _, ...picks } = s.picks;
  return atCamp(s) ? { ...s, picks } : s;
}
/** Everything someone could hold in one hand, what camp owns first. */
export const choicesFor = (s: Econ, who: Person, hand: 'melee' | 'ranged'): WeaponDef[] =>
  WEAPONS.filter((w) => canCarry(w, who.hero) && fits(w, hand)).sort((a, b) => Number(s.weapons.includes(b.id)) - Number(s.weapons.includes(a.id)));

/** Camp has one of each armor, so whoever wore it before goes without. Null: plain clothes. */
export function wear(s: Econ, id: string, armor: string | null): Econ {
  if (!atCamp(s) || !s.people.some((x) => x.id === id)) return s;
  const others = Object.fromEntries(Object.entries(s.armor).filter(([who, a]) => who !== id && a !== armor));
  return { ...s, armor: armor ? { ...others, [id]: armor } : others };
}

export const growthOf = (s: Econ, id: string): Progress => s.growth[id] ?? newProgress();
/** Someone who has earned the next level and can take it. Only heroes have a path to follow. */
export const canGrow = (s: Econ, who: Person) => !!who.hero && canLevelUp(growthOf(s, who.id));
export function levelUp(s: Econ, id: string): Econ {
  const who = s.people.find((x) => x.id === id);
  if (!who?.hero || !atCamp(s) || !canGrow(s, who)) return s;
  const path = pathFor(who.hero)!;
  const now = growthOf(s, id);
  return note({ ...s, growth: { ...s.growth, [id]: { ...now, level: now.level + 1, path: path.id } } }, `The ${who.name} is a ${path.name} now.`);
}
/** What someone's armor, level and toughness add to the health of their kind, and what the charm adds for everyone. */
export const healthBonus = (s: Econ, who: Person) =>
  armorById(s.armor[who.id] ?? null).hpBonus + (PATHS[growthOf(s, who.id).path ?? '']?.hp ?? 0) + (who.hero ? 0 : (who.fight[2] - 1) * ECON.guestHealth) + (s.items.includes('charm') ? ECON.charmHealth : 0);
/** Health in a fight, when whole. */
export const healthOf = (s: Econ, who: Person) => UNIT_KINDS[who.id as KindId].hp + healthBonus(s, who);
/** Health as it stands. */
export const healthNow = (s: Econ, who: Person) => Math.max(1, healthOf(s, who) - (s.wounds[who.id] ?? 0));

/** The squad is as strong as the weapons it carries. */
export const strengthOf = (s: Econ) => loadsOf(s).reduce((n, x) => n + loadPower(x.load), 0);

/** Why someone cannot be given a job now, or null when they can. */
export function jobBlock(s: Econ, id: string, job: Job): string | null {
  const who = s.people.find((x) => x.id === id);
  if (!who) return 'Nobody by that name is here.';
  const squad = squadOf(s);
  if (who.job === 'trip' || job === 'trip') {
    if (!atCamp(s)) return 'Who goes out can only be changed at camp.';
    if (job !== 'trip' && squad.length === 1) return 'Someone has to go out.';
    if (job === 'trip' && who.job !== 'trip' && squad.length >= ECON.squadMost) return `The squad is full: ${ECON.squadMost} is the most.`;
  }
  if (typeof job === 'number' && !s.holdings[job]) return 'There is no work there.';
  return null;
}

/** Gives someone a job. Whoever had it is free. */
export function giveJob(s: Econ, id: string, job: Job): Econ {
  if (jobBlock(s, id, job)) return s;
  const one = job !== 'trip' && job !== 'free';
  const people = s.people.map((x) => (x.id === id ? { ...x, job } : one && x.job === job ? { ...x, job: 'free' as const } : x));
  const next = { ...s, people };
  return squadOf(next).some((x) => x.id === s.lead) ? next : { ...next, lead: squadOf(next)[0].id };
}
export const setLead = (s: Econ, id: string): Econ => (s.people.some((x) => x.id === id && x.job === 'trip') ? { ...s, lead: id } : s);

/** Cleared places with neither a Keeper nor an outpost's crew, those a Keeper could add the most to first. */
export function emptyPlaces(s: Econ): Place[] {
  const kept = keepersOf({ ...s, hungry: 0 });
  return clearedPlaces(s).filter((p) => !kept.has(p.id)).sort((a, b) => worthOf(s, b) - worthOf(s, a));
}
/** Makes everyone who is free a Keeper, each time the one and the place that add the most together. */
export function fillPlaces(s: Econ): Econ {
  let empty = emptyPlaces(s);
  let free = s.people.filter((x) => x.job === 'free');
  let next = s;
  while (empty.length && free.length) {
    const pairs = free.flatMap((who) => empty.map((p) => ({ who, p, adds: worthOf(s, p, who) })));
    const best = pairs.reduce((a, b) => (b.adds > a.adds + EPS ? b : a));
    next = giveJob(next, best.who.id, best.p.id);
    empty = empty.filter((p) => p !== best.p);
    free = free.filter((x) => x !== best.who);
  }
  return next;
}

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
  return sizeUp(explored ? { ...s, explored } : s, [...met]);
}

/** The sharpest in the squad sizes up the places on these hexes. A sharper look than the last one replaces it. */
function sizeUp(s: Econ, hexes: number[], first = false): Econ {
  const { placeAt } = worldOf(s.seed);
  const eye = sharpest(s);
  const level = first ? 3 : eye.wits;
  const found = hexes.map((i) => placeAt[i]).filter((id) => id >= 0 && s.read[id] < level);
  if (!found.length) return s;
  const read = s.read.slice();
  const finder = { ...s.finder };
  for (const id of found) {
    read[id] = level;
    if (!first) finder[id] = eye.name;
  }
  return { ...s, read, finder };
}

/** Steps out from a base that its scouts cover: half of what can be walked in the time they have. */
export const SCOUT_STEPS = Math.floor((ECON.scoutDays * ECON.turnsPerDay) / ECON.hexTurns / 2);

/** Scouts go out from the base the squad is at: every place they can walk to and back in a day is found, and the ground on the way is seen. `first`: around camp, which everyone knows well. */
function scout(s: Econ, first = false): Econ {
  const { open } = worldOf(s.seed);
  const explored = s.explored.slice();
  const steps = new Map([[s.at, 0]]);
  for (const [i, d] of steps) {
    explored[i] = 1;
    for (const n of nearOf(i)) {
      if (n < 0) continue;
      explored[n] = 1;
      if (open[n] && d < SCOUT_STEPS && !blocks(s, i) && !steps.has(n)) steps.set(n, d + 1);
    }
  }
  // A place just past the last step has been seen, not sized up.
  return sizeUp({ ...s, explored }, [...steps.keys()], first);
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
export const rationsFor = (s: Econ, turns: number) => (turns / ECON.turnsPerDay) * squadOf(s).length * ECON.eats;
const perHex = (s: Econ) => rationsFor(s, hexTurns(s));
const EPS = 1e-6;

/** What the pack would hold on leaving a base: full if the stores allow, keeping half a day of food for those at camp. */
function filledPack(s: Econ): number {
  const spare = s.stores.food - ((s.people.length - squadOf(s).length) * ECON.eats) / 2;
  return Math.floor(Math.max(ECON.foragePack, Math.min(packSize(s), spare)));
}
/** Rations at hand: the pack, or what it would be filled with. */
export const packNow = (s: Econ) => (atBase(s) ? filledPack(s) : s.pack);
/** Steps back to the nearest base from where the squad stands. */
function backSteps(s: Econ): number {
  return homeField(s).dist[blocks(s, s.at) ? s.prev : s.at] + (blocks(s, s.at) ? 1 : 0);
}

/** The squad takes along what the pack and the bag hold on leaving a base. Away from one it has them already. */
export function packUp(s: Econ): Econ {
  if (!atBase(s)) return s;
  const pack = packNow(s);
  const taken = Math.min(pack, s.stores.food);
  return { ...s, carry: inBag(s), pack, gathered: pack - taken, stores: { ...s.stores, food: s.stores.food - taken } };
}

/** One step to a neighboring hex. The same state when the ground is closed or the pack would not get the squad back. */
export function step(s: Econ, to: number): Econ {
  if (!nearOf(s.at).includes(to) || !worldOf(s.seed).open[to] || !s.explored[to]) return s;
  if (blocks(s, s.at) && !sameSide(s, to)) return s;
  const base = to === worldOf(s.seed).camp || s.outposts.includes(to);
  const home = homeField(s).dist;
  const back = base ? 0 : blocks(s, to) ? home[blocks(s, s.at) ? s.prev : s.at] + 1 : home[to];
  const pack = packNow(s);
  // Toward a base the squad can always go, even with nothing left to eat.
  if (back < 0 || (back >= backSteps(s) && pack + EPS < (1 + back) * perHex(s))) return s;
  const out: Econ = { ...packUp(s), prev: s.at };
  // The squad is on the road for the whole step, so it eats from the pack.
  const walked = elapse(out, hexTurns(s), true);
  const there = worldOf(s.seed).placeAt[to];
  const visited = there < 0 || s.visited[there] ? s.visited : s.visited.slice();
  if (there >= 0) visited[there] = 1;
  return look(settle({ ...walked, at: to, visited }));
}

/** At a base whatever is left in the pack goes into the stores, whole rations only. */
export function settle(s: Econ): Econ {
  if (!atBase(s)) return s;
  return { ...s, pack: 0, gathered: 0, wounds: {}, starved: 0, stores: { ...s.stores, food: s.stores.food + Math.max(0, Math.floor(s.pack - s.gathered + EPS)) } };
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
  let left = backSteps(s);
  for (const i of path) {
    const base = i === worldOf(s.seed).camp || s.outposts.includes(i);
    const back = base ? 0 : blocks(s, i) ? home[before] + 1 : home[i];
    if (back >= left && pack + EPS < (1 + back) * perHex(s)) return false;
    pack = base ? full : Math.max(0, pack - perHex(s));
    before = i;
    left = back;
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
export const reachLeft = (s: Econ) => (isOver(s) ? 0 : Math.max(0, Math.floor((packNow(s) / perHex(s) - backSteps(s)) / 2 + EPS)));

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

/** Amounts for an ordinary place of its size, rounded to whole units or to parts of one. */
const scaled = (amounts: Amounts, p: Place, parts: number): Amounts =>
  Object.fromEntries((Object.entries(amounts) as [ResId, number][]).map(([r, n]) => [r, Math.max(1, Math.round(n * SIZES[p.size].pays * parts)) / parts]));

/** A giant's own part and its silk, which are the same thing for one that gives silk. */
const withSilk = (own: ResId, n: { own: number; silk: number }): Amounts => (own === 'silk' ? { silk: n.own + n.silk } : { [own]: n.own, silk: n.silk });

/** Each amount changed by a rule of its own. */
const mapped = (a: Amounts, to: (r: ResId, n: number) => number): Amounts => Object.fromEntries((Object.entries(a) as [ResId, number][]).map(([r, n]) => [r, to(r, n)]));

/** What a place gives a day with nobody there, before it thins. */
export function dailyOf(s: Econ, p: Place): Amounts {
  const g = giantAt(s, p);
  return g ? withSilk(g.gives, ECON.corpseDaily) : scaled(spotDef(p.spot!).daily, p, 4);
}
/** What it would give with the best Keeper there could be, before it thins. */
export function mostOf(s: Econ, p: Place): Amounts {
  const most = p.spot && spotDef(p.spot).most;
  return most ? scaled(most, p, 4) : mapped(dailyOf(s, p), (_, n) => n * ECON.keeperMost);
}

/** Amounts put together, leaving out what there is none of. */
export function sum(...all: Amounts[]): Amounts {
  const out: Amounts = {};
  for (const a of all) for (const [r, n] of Object.entries(a) as [ResId, number][]) if (n) out[r] = (out[r] ?? 0) + n;
  return out;
}

/** Everything there is to carry out of a place nobody has touched. Its map (inside.ts) holds exactly this. */
export function holdsOf(s: Econ, p: Place): Amounts {
  const g = giantAt(s, p);
  if (!g) return sum(scaled(spotDef(p.spot!).holds, p, 1), siteExtra(p.spot!, p.size, p.danger));
  return sum(withSilk(g.gives, ECON.corpseHolds), g.oddity ? { [g.oddity]: 1 } : {}, { [g.gives]: ECON.corpseLying[g.gives] ?? 0 }, ECON.corpseAlways);
}
/** What is still in it, after what the squad took and what was lost with those who fell. */
export const leftIn = (s: Econ, p: Place): Amounts => s.left[p.id] ?? holdsOf(s, p);
export const hasLeft = (s: Econ, p: Place) => Object.keys(leftIn(s, p)).length > 0;

/** How rich a giant still is in one thing, from 1 down to its floor. Ordinary places never thin. */
export function richness(s: Econ, p: Place, res: ResId): number {
  return p.corpse === undefined ? 1 : Math.max(ECON.floor, 0.5 ** ((s.holdings[p.id]?.worked[res] ?? 0) / ECON.halfLife));
}

export const clearedPlaces = (s: Econ) => worldOf(s.seed).places.filter((p) => isCleared(s, p));

/** Someone camp sent, or an outpost's crew. */
export type Keeper = Person | 'crew';

/** Someone's skill for one thing. */
export const skillOf = (who: Person, r: ResId): number => {
  const { skill } = RES.find((x) => x.id === r)!;
  return skill === 'knack' ? who.knack : who.fight[skill === 'strength' ? 0 : 1];
};
/** The share of the best bonus a Keeper brings, from 0 to 1. */
const keeperShare = (k: Keeper, r: ResId) => (k === 'crew' ? ECON.crewShare : skillOf(k, r) / ECON.skillTop[RES.find((x) => x.id === r)!.skill]);

/** What someone adds a day as the Keeper of a place, before it thins. */
const bonusOf = (s: Econ, p: Place, k: Keeper): Amounts => {
  const daily = dailyOf(s, p);
  return mapped(mostOf(s, p), (r, n) => (n - daily[r]!) * keeperShare(k, r));
};

/** What a Keeper would add to a place a day, all told: this one, or the best there could be. Stores that are full count for nothing. */
const worthOf = (s: Econ, p: Place, who?: Person) => {
  const adds = who ? bonusOf(s, p, who) : mapped(mostOf(s, p), (r, n) => n - dailyOf(s, p)[r]!);
  return (Object.entries(adds) as [ResId, number][]).reduce((n, [r, v]) => n + (s.stores[r] < capOf(s, r) ? v * richness(s, p, r) : 0), 0);
};

/**
 * Who keeps each place, by its id: the Keepers the player chose, and for each outpost its crew at the nearest places
 * without one. The Keepers of a hungry camp add nothing, so they are left out. Outpost crews feed themselves.
 */
export function keepersOf(s: Econ): Map<number, Keeper> {
  const mine = new Map<number, Keeper>(s.people.flatMap((x) => (typeof x.job === 'number' && isCleared(s, worldOf(s.seed).places[x.job]) ? [[x.job, x] as const] : [])));
  const crews = crewed(s, mine);
  return s.hungry > 0 ? crews : new Map([...mine, ...crews]);
}
function crewed(s: Econ, taken: Map<number, Keeper>): Map<number, Keeper> {
  const out = new Map<number, Keeper>();
  if (!s.outposts.length) return out;
  const open = clearedPlaces(s).filter((p) => !taken.has(p.id));
  for (const o of s.outposts) {
    const near = open.filter((p) => !out.has(p.id)).sort((a, b) => hexDistance(hexOf(a.at), hexOf(o)) - hexDistance(hexOf(b.at), hexOf(o)));
    for (const p of near.slice(0, ECON.outpostCrew)) out.set(p.id, 'crew');
  }
  return out;
}

const needsTools = (p: Place) => !p.spot || !spotDef(p.spot).noTools;
/** Worn tools cut what this place gives. */
export const isSlowed = (s: Econ, p: Place) => isWorn(s) && needsTools(p);

export interface YieldRow {
  id: ResId;
  /** With nobody there, what the Keeper adds to that, and what the best Keeper with sound tools would bring it to. */
  base: number;
  bonus: number;
  most: number;
}

/** What a place gives a day as rich as it is now, before the stores' cap. */
export function yieldOf(s: Econ, p: Place, keeper: Keeper | undefined): YieldRow[] {
  const most = mostOf(s, p);
  const bonus = keeper ? bonusOf(s, p, keeper) : {};
  const tools = isSlowed(s, p) ? ECON.wornPay : 1;
  return (Object.entries(dailyOf(s, p)) as [ResId, number][]).map(([id, n]) => {
    const rich = richness(s, p, id);
    return { id, base: n * rich * tools, bonus: (bonus[id] ?? 0) * rich * tools, most: most[id]! * rich };
  });
}

/** What a cleared place pays a day right now, before the stores' cap. */
export const payOf = (s: Econ, p: Place, keepers = keepersOf(s)): Amounts =>
  isCleared(s, p) ? Object.fromEntries(yieldOf(s, p, keepers.get(p.id)).map((x) => [x.id, x.base + x.bonus])) : {};

/** Everything camp takes in on a day like today. */
export function income(s: Econ): Amounts {
  const keepers = keepersOf(s);
  const out: Amounts = {};
  for (const p of clearedPlaces(s)) for (const [r, n] of Object.entries(payOf(s, p, keepers)) as [ResId, number][]) out[r] = (out[r] ?? 0) + n;
  return out;
}

// ---- the clock ----

/** The end of a day: places pay, camp eats, tools wear, guests come or go. */
function endDay(s: Econ): Econ {
  let next: Econ = { ...s, stores: { ...s.stores }, owed: { ...s.owed }, holdings: { ...s.holdings } };
  const keepers = keepersOf(s);
  for (const p of clearedPlaces(s)) {
    const worked = { ...s.holdings[p.id].worked };
    const adds = keepers.has(p.id) ? bonusOf(s, p, keepers.get(p.id)!) : {};
    for (const [r, n] of Object.entries(payOf(s, p, keepers)) as [ResId, number][]) {
      // A full store takes nothing, so nothing is dug and a giant does not thin.
      const room = capOf(s, r) - next.stores[r];
      if (room <= 0) continue;
      const key = `${p.id}:${r}`;
      const due = (next.owed[key] ?? 0) + n;
      const whole = Math.floor(due + EPS);
      next.stores[r] += Math.min(whole, room);
      next.owed[key] = due - whole;
      worked[r] = (worked[r] ?? 0) + (dailyOf(s, p)[r]! + (adds[r] ?? 0)) / mostOf(s, p)[r]!;
    }
    next.holdings[p.id] = { worked };
  }

  const due = Math.floor((next.owed.eat ?? 0) + EPS);
  next.owed.eat = (next.owed.eat ?? 0) - due;
  const short = next.stores.food < due;
  next.stores.food = Math.max(0, next.stores.food - due);
  next.hungry = short ? next.hungry + 1 : 0;
  if (short && next.hungry === 1) next = note(next, 'Camp ran short of food. Keepers add nothing until it eats.');
  const guest = next.people.filter((x) => !x.hero && x.job !== 'trip').at(-1);
  if (next.hungry >= ECON.guestLeavesAfter && guest) next = note({ ...next, people: next.people.filter((x) => x !== guest), hungry: 1 }, `The ${guest.name} was hungry and left camp.`);

  next.tools = Math.max(0, s.tools - ECON.wearPerDay);
  if (isWorn(next) && !isWorn(s)) next = note(next, 'The tools are worn. Cleared places give half until they are fixed.');

  if (next.people.length < beds(next) && !short && next.stores.food >= next.people.length * ECON.eats) {
    next.waited += 1;
    if (next.waited >= ECON.guestEvery) next = moveIn({ ...next, waited: 0 });
  }
  return visits(craft(next));
}

/** The next guest: the first from this game's own order who is not here already. */
function moveIn(s: Econ): Econ {
  const from = Math.floor(createRng(s.seed * 17 + 5)() * GUESTS.length);
  const who = GUESTS.map((_, i) => GUESTS[(from + i * 3) % GUESTS.length]).find((g) => !s.people.some((x) => x.id === g.id) && !s.fallen.includes(g.id));
  return who ? note({ ...s, people: [...s.people, { ...who, job: 'free' }] }, `The ${who.name} moved into camp.`) : s;
}

/** The Crafter's day: whatever there is least of and camp can pay for. */
function craft(s: Econ): Econ {
  const who = personOn(s, 'crafter');
  if (!who || s.hungry > 0) return s;
  let next = { ...s, crafting: s.crafting + who.knack * ECON.craftPerKnack };
  while (next.crafting + EPS >= 1) {
    const what = GOODS.filter((g) => next.goods[g.id] < ECON.goodsKept && canPay(next, g.cost)).sort((a, b) => next.goods[a.id] - next.goods[b.id])[0];
    // With nothing to make, the day's work is not saved up.
    if (!what) return { ...next, crafting: 0 };
    next = note(addGood({ ...pay(next, what.cost), crafting: next.crafting - 1 }, what.id), `The ${who.name} made a ${what.name.toLowerCase()}.`);
  }
  return next;
}

/** Visitors leave and come. One who has moved in does not come again. */
function visits(s: Econ): Econ {
  if (s.visitor) return dayOf(s) >= s.visitor.leaves ? { ...s, visitor: null, quiet: 0 } : s;
  const quiet = s.quiet + 1;
  if (quiet < (personOn(s, 'trader') ? ECON.visitEveryTrader : ECON.visitEvery)) return { ...s, quiet };
  const all = VISITORS.filter((v) => !s.people.some((x) => x.id === v.id) && !s.fallen.includes(v.id));
  const who = all[(Math.floor(createRng(s.seed * 13 + 7)() * VISITORS.length) + s.visits) % all.length];
  const want = [...who.wants].sort((a, b) => s.stores[b] - s.stores[a])[0];
  const give = who.gives.filter((r) => r !== want).sort((a, b) => s.stores[a] - s.stores[b])[0];
  return note({ ...s, quiet, visits: s.visits + 1, visitor: { id: who.id, leaves: dayOf(s) + ECON.visitDays, want, give, done: 0, left: ECON.visitTrades } }, `${who.title} came to trade.`);
}

/** Health hunger has cost so far on this trip. */
export const hungerOf = (s: Econ) => Math.floor(s.starved / ECON.starveTurns + EPS);

/** Without food everyone in the squad loses health, but never the last of it. */
function starve(s: Econ, turns: number): Econ {
  const next = { ...s, starved: s.starved + turns };
  const hurt = hungerOf(next) - hungerOf(s);
  if (!hurt) return next;
  const wounds = { ...s.wounds };
  for (const x of squadOf(s)) wounds[x.id] = Math.min(healthOf(s, x) - 1, (wounds[x.id] ?? 0) + hurt);
  return { ...next, wounds };
}

/** Lets turns pass. `road`: the squad is walking, so it eats from the pack even if it set out from a base. `share`: how much of its rations it needs. */
export function elapse(s: Econ, turns: number, road = !atBase(s), share = 1): Econ {
  let next = s;
  for (let left = Math.ceil(turns - EPS); left > 0; ) {
    const part = Math.min(left, ECON.turnsPerDay - (next.turn % ECON.turnsPerDay));
    left -= part;
    const packBefore = next.pack;
    const eaters = next.people.length - (road ? squadOf(next).length : 0);
    next = {
      ...next,
      turn: next.turn + part,
      pack: road ? Math.max(0, next.pack - rationsFor(s, part) * share) : next.pack,
      owed: { ...next.owed, eat: (next.owed.eat ?? 0) + (part / ECON.turnsPerDay) * eaters * ECON.eats },
    };
    const eaten = rationsFor(next, part) * share;
    if (road && eaten > packBefore + EPS) next = starve(next, part * (1 - packBefore / eaten));
    if (next.turn % ECON.turnsPerDay === 0) next = endDay(next);
  }
  return next;
}

// ---- clearing ----

/** Turns an ordinary place takes, as the camp advisor guesses. What counts is every turn inside (inside.ts). */
export const guessTurns = (s: Econ, p: Place) =>
  Math.round(spotDef(p.spot!).clearTurns * SIZES[p.size].time * (p.danger ? ECON.wildTime : 1) * (s.items.includes('claw') ? ECON.clawShare : 1));

/** Rations left for the work where the squad stands, once the walk to the nearest base is set aside. */
export const spareRations = (s: Econ) => Math.max(0, packNow(s) - backSteps(s) * perHex(s));
export const walkHomeRations = (s: Econ) => backSteps(s) * perHex(s);
/** Whether the spare rations last for this many turns inside a place. */
export const foodLasts = (s: Econ, turns: number) => spareRations(s) + EPS >= rationsFor(s, turns) * ECON.insideEats;

/** The one-off find a place holds, or null when it has none left to give. */
export function findOf(s: Econ, p: Place): GiantDef['item'] | null {
  const item = giantAt(s, p)?.item;
  if (!item) return null;
  return ('id' in item ? s.items.includes(item.id) : s.weapons.includes(item.weapon)) ? null : item;
}
export const findName = (item: GiantDef['item']): { name: string; does: string } => ('id' in item ? item : weaponDef(item.weapon));

/** Puts what the squad carried out into the stores. */
export function bank(s: Econ, got: Amounts): Econ {
  const stores = { ...s.stores };
  for (const [r, n] of Object.entries(got) as [ResId, number][]) stores[r] += n;
  return { ...s, stores };
}

/** The playtest shortcut: the place the squad stands at is cleared with no time, no food and no fight, and everything in it goes to camp. The real way is to go in (inside.ts). */
export function clearNow(s: Econ): Econ {
  const p = placeHere(s);
  return !p || isCleared(s, p) ? s : win({ ...bank(s, leftIn(s, p)), left: { ...s.left, [p.id]: {} } }, p);
}

/** A place is camp's, and it pays by the day from now on. Clearing it gives nothing else: what lies in it has to be carried out. */
export function win(s: Econ, p: Place): Econ {
  const item = findOf(s, p);
  let done: Econ = { ...learn(s, p), holdings: { ...s.holdings, [p.id]: { worked: {} } } };
  if (item && 'id' in item) done = { ...done, items: [...done.items, item.id] };
  else if (item) done = { ...done, weapons: [...done.weapons, item.weapon] };
  return look(note(done, `${nameOf(s, p)} cleared${item ? `. The squad found the ${findName(item).name}` : ''}.`));
}

/** Everyone who went gains experience. */
function learn(s: Econ, p: Place): Econ {
  const growth = { ...s.growth };
  for (const { id } of squadOf(s)) {
    const now = growthOf(s, id);
    growth[id] = { ...now, xp: now.xp + (p.corpse === undefined ? ECON.xpPlace : ECON.xpCorpse) };
  }
  return { ...s, growth };
}

/** Creatures the squad has seen go in the journal. */
export const meet = (s: Econ, kinds: KindId[]): Econ => (kinds.every((k) => s.creatures.includes(k)) ? s : { ...s, creatures: [...new Set([...s.creatures, ...kinds])] });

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
  return note({ ...pay(s, w.cost!), weapons: [...s.weapons, id], goal: s.goal === id ? null : s.goal }, `Made: ${w.name}.`);
}

/** Sets the weapon to save for, or clears it. */
export const setGoal = (s: Econ, id: string): Econ => ({ ...s, goal: s.goal === id ? null : id });

/** Who makes things by hand: the Brewer, or without one whoever has the most Knack. */
export const makerOf = (s: Econ): Person => s.people.find((x) => x.hero === 'brewer') ?? s.people.reduce((a, b) => (b.knack > a.knack ? b : a));
const goodDef = (id: GoodId) => GOODS.find((g) => g.id === id)!;
export const canMakeGood = (s: Econ, id: GoodId) => atCamp(s) && canPay(s, goodDef(id).cost);
/** Makes one by hand. It takes no turns. */
export function makeGood(s: Econ, id: GoodId): Econ {
  if (!canMakeGood(s, id)) return s;
  return note(addGood(pay(s, goodDef(id).cost), id), `The ${makerOf(s).name} made a ${goodDef(id).name.toLowerCase()}.`);
}

export const canRepair = (s: Econ) => atCamp(s) && s.tools < 100 && canPay(s, ECON.repairCost);
export const repair = (s: Econ): Econ => (canRepair(s) ? note({ ...pay(s, ECON.repairCost), tools: 100 }, 'The tools are fixed.') : s);

export function outpostCost(s: Econ): Cost {
  const n = s.outposts.length;
  return { wood: ECON.outpostCost.wood! + n * ECON.outpostMore.wood!, stone: ECON.outpostCost.stone! + n * ECON.outpostMore.stone! };
}

/** The cost bars say what is missing, so the card does not repeat this. */
export const OUTPOST_SHORT = 'Camp has too little to build it.';

/** What stands in the way of an outpost where the squad is, or null when it can be built. */
export function outpostBlock(s: Econ): string | null {
  const p = placeHere(s);
  if (!p || !isCleared(s, p)) return 'An outpost needs a cleared place.';
  if (bases(s).some((b) => hexDistance(hexOf(b), hexOf(s.at)) < ECON.outpostGap)) return `Too close to ${s.outposts.some((b) => hexDistance(hexOf(b), hexOf(s.at)) < ECON.outpostGap) ? 'another outpost' : 'camp'}.`;
  if (!canPay(s, outpostCost(s))) return OUTPOST_SHORT;
  if (packNow(s) + EPS < rationsFor(s, ECON.outpostDays * ECON.turnsPerDay)) return 'The pack is too empty to stay and build.';
  return null;
}

/** Builds an outpost here, paid for from camp's stores. */
export function buildOutpost(s: Econ): Econ {
  if (outpostBlock(s)) return s;
  const done = elapse(pay(s, outpostCost(s)), ECON.outpostDays * ECON.turnsPerDay);
  const out = scout(settle({ ...done, outposts: [...done.outposts, s.at] }));
  const found = out.read.reduce((n, x, i) => n + (x && !s.read[i] ? 1 : 0), 0);
  return note(out, `Outpost built at the ${nameOf(s, placeHere(s)!).toLowerCase()}. Its scouts found ${found === 0 ? 'nothing new' : `${found} new ${found === 1 ? 'place' : 'places'}`}.`);
}

// ---- visitors and the bag ----

/** Someone has to be there to trade: the squad, or a Trader. */
export const canDeal = (s: Econ) => !!s.visitor && (atCamp(s) || !!personOn(s, 'trader'));

/** What the visitor takes and gives in one trade. A Trader with more Charm gets more. */
export function offerOf(s: Econ, v: Visitor): { take: number; get: number } {
  const kind = (r: ResId) => (RES.find((x) => x.id === r)!.kind === 'everyday' ? 'day' : 'part');
  const table = ECON.barter[`${kind(v.want)}${v.give && kind(v.give) === 'day' ? 'Day' : 'Part'}`];
  const [take, get] = table[personOn(s, 'trader')?.charm ?? 0];
  return { take, get };
}
export const canTrade = (s: Econ) => canDeal(s) && s.visitor!.left > 0 && s.stores[s.visitor!.want] >= offerOf(s, s.visitor!).take;

export function trade(s: Econ): Econ {
  if (!canTrade(s)) return s;
  const v = s.visitor!;
  const { take, get } = offerOf(s, v);
  const paid = pay(s, { [v.want]: take });
  return note({ ...paid, stores: { ...paid.stores, [v.give]: paid.stores[v.give] + get }, visitor: { ...v, done: v.done + 1, left: v.left - 1 } }, `Traded ${amountsText({ [v.want]: take })} for ${amountsText({ [v.give]: get })}.`);
}

/** Offers the visitor a spare bed. The staying kind says yes after a trade. */
export function offerBed(s: Econ): Econ {
  const def = s.visitor && visitorDef(s.visitor.id);
  if (!def?.stays || !canDeal(s) || !s.visitor!.done || s.people.length >= beds(s)) return s;
  const { id, name, color, knack, wits, charm, fight, trait } = def;
  return note({ ...s, visitor: null, quiet: 0, people: [...s.people, { id, name, color, knack, wits, charm, fight, trait, job: 'free' }] }, `${def.title} moved into camp.`);
}

/** How much the bag holds. A Salvemaker in the squad finds room for one more. */
export const bagRoom = (s: Econ) => ECON.bag + Math.max(0, ...squadOf(s).map((x) => pathFlasks(growthOf(s, x.id).path)));

/** What is in the squad's bag. At a base it is filled from camp's stock with what the player wants in it. */
export function inBag(s: Econ): Record<GoodId, number> {
  if (!atBase(s)) return s.carry;
  let room = bagRoom(s);
  const out = { ...s.bag };
  for (const g of GOODS) room -= out[g.id] = Math.min(s.bag[g.id], s.goods[g.id], room);
  return out;
}

/** How many of a thing go in the bag: no more than camp has, or than the bag holds. */
export function packGood(s: Econ, id: GoodId, n: number): Econ {
  const now = inBag(s);
  const others = Object.entries(now).reduce((sum, [k, v]) => sum + (k === id ? 0 : v), 0);
  return { ...s, bag: { ...now, [id]: Math.max(0, Math.min(n, s.goods[id], bagRoom(s) - others)) } };
}

/** One more of a thing. It goes in the bag while there is room for it. */
function addGood(s: Econ, id: GoodId): Econ {
  const made = { ...s, goods: { ...s.goods, [id]: s.goods[id] + 1 } };
  if (!atBase(s) || Object.values(inBag(s)).reduce((a, b) => a + b, 0) >= bagRoom(s)) return made;
  return { ...made, bag: { ...inBag(s), [id]: inBag(s)[id] + 1 } };
}

/** Days at camp or an outpost, resting. */
export const rest = (s: Econ, days: number): Econ => (atBase(s) ? elapse(s, days * ECON.turnsPerDay) : s);

/** The playtest shortcut: every store filled to its cap. */
export const fillStores = (s: Econ): Econ => ({ ...s, stores: Object.fromEntries(RES.map((r) => [r.id, r.kind === 'unknown' ? s.stores[r.id] : Math.max(s.stores[r.id], capOf(s, r.id))])) as Econ['stores'] });
