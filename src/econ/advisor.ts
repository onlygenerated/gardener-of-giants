import { ECON, RES, SIZES, type Amounts, type ResId } from './data';
import {
  atBase, canGrow, canMake, capOf, clearedPlaces, dailyOf, dayOf, emptyPlaces, foodLasts, guessTurns, growthOf, healthNow, healthOf, isCleared, isWorn, nameOf, holdsOf, leftIn, payOf, rationsFor, richness,
  packNow, spareRations, squadOf, strengthOf, tended, walkHomeRations, type Econ,
} from './economy';
import { weaponDef } from './gear';
import { visitorDef, type Person } from './people';
import { spotOnPage, worldOf, type Place } from './world';

// What the player is told, in plain words. The camp advisor makes rough guesses about ordinary places and warns at the
// entrance. Nothing here gives away more than the player may know: a corpse is only ever "bigger" and "more dangerous"
// until the squad stands before it, and nobody ever says how long one takes. Exact numbers belong to the playtest view.

/** unseen: under fog. unknown: seen from afar. scouted: found and sized up, by a base's scouts or by the squad. visited: the squad has stood there. */
export type Known = 'unseen' | 'unknown' | 'scouted' | 'visited' | 'cleared';

export function knownOf(s: Econ, p: Place): Known {
  if (isCleared(s, p)) return 'cleared';
  if (s.visited[p.id]) return 'visited';
  if (s.read[p.id]) return 'scouted';
  return s.explored[p.at] ? 'unknown' : 'unseen';
}

/** The name the player knows a place by. A giant's own name is learned by clearing it. */
export function titleOf(s: Econ, p: Place): string {
  const known = knownOf(s, p);
  if (known === 'cleared') return nameOf(s, p);
  if (known === 'unseen' || known === 'unknown') return 'Unknown place';
  if (p.corpse !== undefined) return known === 'visited' ? 'Unknown giant' : 'Something huge';
  return nameOf(s, p);
}

const DANGERS = ['A small beast or two', 'Some danger', 'Dangerous', 'Very dangerous'];
const TIMES: [number, string][] = [[0.1, 'An hour or two'], [0.25, 'A few hours'], [9, 'About a third of a day']];

/** How well a found place was sized up, from 1 to 3. */
export const EYES = ['', 'Vague', 'Rough', 'Clear'];

export interface Estimate {
  /** 1: only what kind of place it is. 2: also how big and how long it takes. 3: also how dangerous it is, how much lies in it and what it pays. */
  level: number;
  /** What it gives a day and what lies in it, without amounts. */
  gives: ResId[];
  holds: ResId[];
  size?: string;
  time?: string;
  danger?: string;
  safe?: boolean;
  /** Everything there is to carry out, less what the squad already has. */
  harvest?: Amounts;
  daily?: Amounts;
}

/** What is known of an ordinary place once it has been found. Standing there makes it clear. None for a corpse. */
export function estimateOf(s: Econ, p: Place): Estimate | null {
  const known = knownOf(s, p);
  if (p.corpse !== undefined || known === 'unseen' || known === 'unknown') return null;
  const level = known === 'scouted' ? s.read[p.id] : 3;
  const daily = dailyOf(s, p);
  const out: Estimate = { level, gives: Object.keys(daily) as ResId[], holds: Object.keys(holdsOf(s, p)) as ResId[] };
  if (level > 1) {
    const days = guessTurns(s, p) / ECON.turnsPerDay;
    out.size = SIZES[p.size].name;
    out.time = TIMES.find(([most]) => days <= most)![1];
  }
  if (level > 2) {
    out.danger = DANGERS[p.danger ? Math.min(DANGERS.length - 1, p.danger - ECON.placeDangerFirst + 1) : 0];
    out.safe = !p.danger;
    out.harvest = leftIn(s, p);
    out.daily = daily;
  }
  return out;
}

const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];

/** Where a place lies from the first camp: which way, and how long a walk over ground the squad knows (-1 for no way yet). */
export function whereOf(s: Econ, p: Place, steps: number): string {
  const [a, b] = [spotOnPage(worldOf(s.seed).camp), spotOnPage(p.at)];
  const way = COMPASS[(Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) + 8) % 8];
  if (steps < 0) return `${way[0].toUpperCase()}${way.slice(1)} of camp`;
  const days = (steps * ECON.hexTurns) / ECON.turnsPerDay;
  const walk = days < 0.4 ? 'A short walk' : days < 0.75 ? 'Half a day' : days < 1.25 ? 'A day' : `${Math.round(days * 2) / 2} days`;
  return `${walk} ${way} of camp`;
}

/** To the nearest half, as every amount a player plans with is shown: "3", "½", "3½". */
export function halves(n: number): string {
  const all = Math.round(n * 2);
  return `${Math.floor(all / 2) || (all % 2 ? '' : 0)}${all % 2 ? '½' : ''}`;
}

/** How the squad measures up to a place's creatures. How the fights go is up to the player. */
export function matchOf(s: Econ, p: Place): { word: string; tone: 'good' | 'warn' | 'bad' } {
  const gap = p.danger - strengthOf(s);
  if (!p.danger || gap <= -2) return { word: 'Easy', tone: 'good' };
  if (gap <= 0) return { word: 'Even', tone: 'warn' };
  return { word: gap <= 2 ? 'Hard' : 'Very hard', tone: 'bad' };
}

/** Spare food for fewer turns than this at a giant's entrance gets a warning, whichever giant it is, so the warning says nothing about how long it takes. */
const FEW_TURNS = 150;

export interface Rations {
  pack: number;
  /** The advisor's guess of what is eaten inside. Null for a giant, where nobody can say. */
  inside: number | null;
  home: number;
  /** What the other lines leave, worked out from the numbers as shown so that they add up. */
  left: number;
  /** Turns inside that the food lasts for with the walk home set aside. */
  turns: number;
  /** Too little for what the advisor guesses, or for a giant. */
  short: boolean;
}

/** What the pack holds at an entrance, and where it goes. */
export function rationsOf(s: Econ, p: Place): Rations {
  const half = (n: number) => Math.round(n * 2) / 2;
  const guess = p.corpse === undefined ? guessTurns(s, p) : null;
  const [pack, home] = [half(packNow(s)), half(walkHomeRations(s))];
  // Never shown as nothing: going in always costs some.
  const inside = guess === null ? null : Math.max(0.5, half(rationsFor(s, guess) * ECON.insideEats));
  const turns = Math.floor(spareRations(s) / (rationsFor(s, 1) * ECON.insideEats));
  return { pack, inside, home, left: Math.max(0, pack - home - (inside ?? 0)), turns, short: guess === null ? turns < FEW_TURNS : !foodLasts(s, guess) };
}

export interface HeadsUp {
  hurt: { who: Person; now: number; of: number }[];
  /** Nobody at camp is free to tend it, so it would pay half. */
  noHands: boolean;
  /** Worn tools: cleared places pay half. */
  worn: boolean;
}

/** Things to know before going in, next to the rations. None of them stops the squad. */
export const headsUpOf = (s: Econ, p: Place): HeadsUp => ({
  hurt: squadOf(s).map((who) => ({ who, now: healthNow(s, who), of: healthOf(s, who) })).filter((x) => x.now < x.of),
  noHands: p.spot !== 'garden' && !s.people.some((x) => x.job === 'free'),
  worn: isWorn(s),
});

/** Why a cleared place pays what it does, for the tags beside its yield. */
export function payStateOf(s: Econ, p: Place, hands: Set<number>): { self: boolean; idle: boolean; worn: boolean; thinning: boolean } {
  const self = p.spot === 'garden';
  return { self, idle: !self && !hands.has(p.id), worn: !self && isWorn(s), thinning: p.corpse !== undefined && Object.keys(dailyOf(s, p)).every((r) => richness(s, p, r as ResId) < 0.9) };
}

// ---- the stores ----

export interface Source {
  name: string;
  /** The cleared place it comes from. */
  place: Place;
  /** Nobody is on it, so it pays half. */
  idle: boolean;
  amount: number;
  /** The sum behind the amount, for the playtest view. */
  sum: string;
}

export interface Shelf {
  id: ResId;
  name: string;
  have: number;
  cap: number;
  /** What a day like today adds or takes, before the cap. */
  net: number;
  sources: Source[];
  /** What is eaten in a day, and by how many. */
  eaten: number;
  eaters: number;
  /** Some of it comes from a place nobody is on. */
  idle: boolean;
  /** Days until it is full at this rate: 0 when it is full now, null when it never will be. */
  fullIn: number | null;
  /** Days until it runs out, or null. */
  emptyIn: number | null;
  /** Only when something needs attention, else ''. */
  note: string;
  tone: 'warn' | 'bad';
}

/** A store counts as nearly full this many days before it is. */
const NEARLY_FULL = 3;
/** Food that lasts this many days or fewer needs attention. */
const FOOD_SOON = 5;

/** Up to two names, then "and 3 more". Two places of the same name are named once. */
function list(all: string[]): string {
  const names = [...new Set(all)];
  return names.length < 3 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}
const inDays = (n: number) => (n <= 1 ? 'tomorrow' : `in ${n} days`);
const upper = (text: string) => text[0].toUpperCase() + text.slice(1);
const lower = (p: Source) => (p.place.corpse !== undefined ? `the ${p.name}` : p.place.spot === 'garden' ? 'your garden' : `the ${p.name.toLowerCase()}`);

/** Camp's stores as shelves: how full, what tomorrow brings, and what needs attention. Giant parts never had or found are left out. */
export function shelvesOf(s: Econ): Shelf[] {
  const hands = tended(s);
  const cleared = clearedPlaces(s).map((p) => ({ p, pays: payOf(s, p, hands), full: dailyOf(s, p) }));
  const mouths = s.people.length - (atBase(s) ? 0 : squadOf(s).length);
  return RES.flatMap((r): Shelf[] => {
    const from = cleared.filter((x) => x.pays[r.id]);
    const have = s.stores[r.id];
    if (r.kind !== 'everyday' && !have && !from.length) return [];
    const cap = capOf(s, r.id);
    const sources = from.map(({ p, pays, full }): Source => {
      const rich = richness(s, p, r.id);
      const idle = p.spot !== 'garden' && !hands.has(p.id);
      const worn = p.spot !== 'garden' && isWorn(s);
      const sum = [`${full[r.id]}`, rich < 1 && `x${rich.toFixed(2)} left`, idle && `x${ECON.untended} untended`, worn && `x${ECON.wornPay} worn`].filter(Boolean).join(' ');
      return { name: nameOf(s, p), place: p, idle, amount: pays[r.id]!, sum };
    });
    const eaten = r.id === 'food' ? mouths * ECON.eats : 0;
    const net = sources.reduce((n, x) => n + x.amount, 0) - eaten;
    const fullIn = have >= cap ? 0 : net > 0 ? Math.ceil((cap - have) / net) : null;
    const emptyIn = net < 0 ? Math.ceil(have / -net) : null;
    const empty = sources.filter((x) => x.idle);
    const thin = sources.filter((x) => richness(s, x.place, r.id) < 0.5);
    let [note, tone]: [string, Shelf['tone']] = ['', 'warn'];
    if (emptyIn !== null) [note, tone] = have <= 0 ? ['Empty, and more is eaten than comes in', 'bad'] : [`Runs out ${inDays(emptyIn)}`, emptyIn <= FOOD_SOON ? 'bad' : 'warn'];
    else if (fullIn === 0 && net > 0) note = 'Full. What comes in goes to waste';
    else if (fullIn !== null && fullIn <= NEARLY_FULL) note = `Full ${inDays(fullIn)}`;
    else if (thin.length && thin.length === sources.length) [note, tone] = [`${upper(list(thin.map(lower)))} ${thin.length > 1 ? 'are' : 'is'} thinning${empty.length ? ', and nobody is on it' : ''}`, empty.length ? 'bad' : 'warn'];
    else if (empty.length) [note, tone] = [`Half pay: nobody is on ${list(empty.map(lower))}`, 'bad'];
    return [{ id: r.id, name: r.name, have, cap, net, sources, eaten, eaters: eaten ? mouths : 0, idle: empty.length > 0, fullIn, emptyIn, note, tone }];
  });
}

export const isNearlyFull = (x: Shelf) => x.fullIn !== null && x.fullIn <= NEARLY_FULL && x.net > 0;

/** A daily amount for the player, to the nearest half: "+4", "+½", "−2½". */
export function perDay(net: number): string {
  if (Math.abs(net) < 0.25) return net > 0.05 ? '+¼' : '+0';
  return `${net < 0 ? '−' : '+'}${halves(Math.abs(net))}`;
}

// ---- what needs the player at camp ----

export type Need = { id: 'tools' | 'visitor' | 'free' | 'level' | 'goal'; title: string; note: string; who?: Person } | { id: 'food' | 'full'; title: string; note: string; shelf: Shelf };

export const leavesIn = (days: number) => `Leaves in ${days} ${days === 1 ? 'day' : 'days'}`;

/** The short list at the top of the camp screen, most pressing first. */
export function needsOf(s: Econ): Need[] {
  const out: Need[] = [];
  const shelves = shelvesOf(s);
  const food = shelves.find((x) => x.id === 'food')!;
  if (food.emptyIn !== null && food.emptyIn <= FOOD_SOON) out.push({ id: 'food', title: food.have > 0 ? 'Food running low' : 'No food left', note: food.have > 0 ? `Gone ${inDays(food.emptyIn)}` : 'Clear a garden, orchard or stream', shelf: food });
  if (s.visitor) {
    const days = s.visitor.leaves - dayOf(s);
    out.push({ id: 'visitor', title: `${visitorDef(s.visitor.id).title} came to trade`, note: leavesIn(days) });
  }
  if (s.tools < ECON.toolsLow) out.push({ id: 'tools', title: isWorn(s) ? 'Tools are worn' : 'Tools wearing', note: isWorn(s) ? 'Places pay half' : 'Fix them' });
  const free = s.people.filter((x) => x.job === 'free');
  if (free.length && emptyPlaces(s).length) out.push({ id: 'free', title: free.length === 1 ? `The ${free[0].name} is free` : `${free.length} people are free`, note: 'Give them a place' });
  if (s.goal && canMake(s, weaponDef(s.goal))) out.push({ id: 'goal', title: `${weaponDef(s.goal).name} can be made`, note: 'Your goal' });
  for (const who of s.people.filter((x) => canGrow(s, x))) out.push({ id: 'level', title: `${who.name} can reach level ${growthOf(s, who.id).level + 1}`, note: '', who });
  // One card for the store that fills up first. The shelves under it show the rest.
  const full = shelves.filter((x) => x.id !== 'food' && isNearlyFull(x)).sort((a, b) => a.fullIn! - b.fullIn!)[0];
  if (full) out.push({ id: 'full', title: full.fullIn ? `${full.name} nearly full` : `${full.name} is full`, note: full.fullIn ? `Full ${inDays(full.fullIn)}` : 'More goes to waste', shelf: full });
  return out;
}
