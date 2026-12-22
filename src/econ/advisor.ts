import { ECON, RES, SIZES, resName, spotDef, type ResId } from './data';
import {
  atBase, capOf, clearTurns, clearedPlaces, dailyOf, foodLasts, isCleared, isWorn, losesPerson, nameOf, payOf, peopleAtCamp, rationsFor, richness,
  spareRations, tended, type Econ,
} from './economy';
import { spotOnPage, worldOf, type Place } from './world';

// What the player is told, in plain words. The camp advisor makes rough guesses about ordinary places and warns at the
// entrance. Nothing here gives away more than the player may know: a corpse is only ever "bigger" and "more dangerous"
// until the squad stands before it, and nobody ever says how long one takes. Exact numbers belong to the playtest view.

/** unseen: under fog. unknown: seen from afar. scouted: found by a base's scouts. visited: the squad has stood there. */
export type Known = 'unseen' | 'unknown' | 'scouted' | 'visited' | 'cleared';

export function knownOf(s: Econ, p: Place): Known {
  if (isCleared(s, p)) return 'cleared';
  if (s.visited[p.id]) return 'visited';
  if (s.scouted[p.id]) return 'scouted';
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

const DANGERS = ['Looks quiet', 'Some danger', 'Dangerous', 'Very dangerous'];
const TIMES: [number, string][] = [[0.2, 'An hour or two'], [0.35, 'A few hours'], [0.7, 'About half a day'], [9, 'About a day']];

export interface Estimate {
  size: string;
  danger: string;
  time: string;
}

/** The advisor's rough guess at an ordinary place, once scouts or the squad have been there. None for a corpse. */
export function estimateOf(s: Econ, p: Place): Estimate | null {
  const known = knownOf(s, p);
  if (p.corpse !== undefined || known === 'unseen' || known === 'unknown') return null;
  const days = spotDef(p.spot!).clearDays * SIZES[p.size].time;
  return { size: SIZES[p.size].name, danger: DANGERS[Math.min(DANGERS.length - 1, p.danger)], time: TIMES.find(([most]) => days <= most)![1] };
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

/** How often a trip with this risk goes wrong, in words. */
export function chanceWords(risk: number): string {
  if (risk <= 0) return 'You are strong enough for this.';
  if (risk < 0.5) return 'Risky: about 1 in 3 trips like this fail.';
  return risk < 0.8 ? 'Very risky: about 2 in 3 trips like this fail.' : 'Far too dangerous for now: almost every trip like this fails.';
}

const one = (n: number) => String(Math.round(n * 10) / 10);
export const rationWords = (n: number) => `${one(n)} ${one(n) === '1' ? 'ration' : 'rations'}`;

/** What the squad stands to lose if it is driven out. */
export const lossWords = (s: Econ, p: Place) => `Half the spare rations${losesPerson(s, p) ? ' and one of your people' : ''}.`;

/** Spare food under this at a giant's entrance gets a warning, whichever giant it is, so the warning says nothing about how long it takes. */
const LITTLE_FOOD = 6;

/** Things to know before going in. None of them stops the squad. */
export function warningsOf(s: Econ, p: Place): string[] {
  const out: string[] = [];
  const spare = spareRations(s);
  if (p.corpse !== undefined) {
    if (spare < LITTLE_FOOD) out.push(`Only ${rationWords(spare)} to spare. If the food runs low inside, the squad turns back with nothing.`);
  } else if (!foodLasts(s, p)) {
    out.push(`This takes ${rationWords(rationsFor(clearTurns(s, p)))} and there is only ${one(spare)} to spare. The squad would turn back with nothing.`);
  }
  const open = clearedPlaces(s).filter((x) => x.spot !== 'garden').length;
  const crews = s.outposts.length * ECON.outpostCrew;
  if (p.spot !== 'garden' && open >= peopleAtCamp(s) + crews) out.push('Everyone at camp already tends a place, so one more will pay half until someone new joins.');
  if (isWorn(s)) out.push('The tools are worn. Cleared places pay half until they are fixed.');
  return out;
}

// ---- the stores ----

export interface Source {
  name: string;
  /** Why it pays what it pays, in plain words, or '' when it pays in full. */
  why: string;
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
  eaten: number;
  note: string;
  tone: 'soft' | 'warn' | 'bad';
}

/** Up to two names, then "and 3 more". Two places of the same name are named once. */
function list(all: string[]): string {
  const names = [...new Set(all)];
  return names.length < 3 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}
const inDays = (n: number) => (n <= 1 ? 'tomorrow' : `in ${n} days`);
const lower = (name: string, giant: boolean) => (giant ? `the ${name}` : name === 'Your garden' ? 'your garden' : `the ${name.toLowerCase()}`);

/** Camp's stores as shelves: how full, what tomorrow brings, and what to know about it. Things never had or found are left out. */
export function shelvesOf(s: Econ): Shelf[] {
  const hands = tended(s);
  const cleared = clearedPlaces(s).map((p) => ({ p, pays: payOf(s, p, hands), full: dailyOf(s, p) }));
  const eaten = (atBase(s) ? s.people : s.people - ECON.squad) * ECON.eats;
  return RES.flatMap((r): Shelf[] => {
    const from = cleared.filter((x) => x.pays[r.id]);
    const have = s.stores[r.id];
    const practical = !r.strange && r.id !== 'silk';
    if (!practical && !have && !from.length) return [];
    const cap = capOf(s, r.id);
    const sources = from.map(({ p, pays, full }): Source => {
      const rich = richness(s, p, r.id);
      const idle = p.spot !== 'garden' && !hands.has(p.id);
      const worn = p.spot !== 'garden' && isWorn(s);
      const why = [idle && 'nobody tends it', worn && 'worn tools', rich < 0.9 && 'thinning'].filter(Boolean).join(', ');
      const sum = [`${full[r.id]}`, rich < 1 && `x${rich.toFixed(2)} left`, idle && `x${ECON.untended} untended`, worn && `x${ECON.wornPay} worn`].filter(Boolean).join(' ');
      return { name: nameOf(s, p), why, amount: pays[r.id]!, sum };
    });
    const out = r.id === 'food' ? eaten : 0;
    const net = sources.reduce((n, x) => n + x.amount, 0) - out;
    const idle = from.filter(({ p }) => p.spot !== 'garden' && !hands.has(p.id)).map(({ p }) => lower(nameOf(s, p), !p.spot));
    const names = from.map(({ p }) => lower(nameOf(s, p), !p.spot));
    const daysFull = Math.ceil((cap - have) / net);
    let [note, tone]: [string, Shelf['tone']] = ['', 'soft'];
    if (net < 0) [note, tone] = have <= 0 ? ['Empty, and more is eaten than comes in.', 'bad'] : [`Runs out ${inDays(Math.ceil(have / -net))}.`, have / -net <= 5 ? 'bad' : 'warn'];
    else if (have >= cap && net > 0) [note, tone] = ['Full. What comes in goes to waste.', 'warn'];
    else if (net > 0 && daysFull <= 3) [note, tone] = [`Full ${inDays(daysFull)}. Use some, or it goes to waste.`, 'warn'];
    else if (idle.length) [note, tone] = [`Half pay: nobody is free to tend ${list(idle)}.`, 'warn'];
    else if (from.length && from.every(({ p }) => p.corpse !== undefined && richness(s, p, r.id) < 0.9)) note = `${from.length > 1 ? 'The giants are' : `${names[0][0].toUpperCase()}${names[0].slice(1)} is`} thinning.`;
    else if (from.length) note = `From ${list(names)}${out ? `, less ${out} eaten` : ''}.`;
    else note = r.strange ? 'Nothing brings this in now.' : `Nothing brings ${resName(r.id).toLowerCase()} in yet.`;
    return [{ id: r.id, name: r.name, have, cap, net, sources, eaten: out, note, tone }];
  });
}

/** A daily amount for the player: whole numbers, and "a little" for less. */
export function perDay(net: number): string {
  const n = Math.round(net);
  if (n) return `${n > 0 ? '+' : ''}${n}`;
  return net > 0.05 ? 'a little' : net < -0.05 ? 'a little less' : '+0';
}
