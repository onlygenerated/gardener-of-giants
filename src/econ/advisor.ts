import { ECON, RES, SIZES, spotDef, type Amounts, type ResId } from './data';
import {
  atBase, canGrow, canMake, capOf, clearTurns, clearedPlaces, dailyOf, dayOf, emptyPlaces, foodLasts, growthOf, healthNow, healthOf, isCleared, isWorn, nameOf, payOf, rationsFor, rewardOf, richness,
  spareRations, squadOf, strengthOf, tended, type Econ,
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

const DANGERS = ['Looks quiet', 'Some danger', 'Dangerous', 'Very dangerous'];
const TIMES: [number, string][] = [[0.2, 'An hour or two'], [0.35, 'A few hours'], [0.7, 'About half a day'], [9, 'About a day']];

/** How well a found place was sized up, from 1 to 3. */
export const EYES = ['', 'Vague', 'Rough', 'Clear'];

export interface Estimate {
  /** 1: only what kind of place it is. 2: also how big and how long it takes. 3: also how dangerous it is and what it pays. */
  level: number;
  /** What it gives, without amounts. */
  gives: ResId[];
  size?: string;
  time?: string;
  danger?: string;
  safe?: boolean;
  reward?: Amounts;
  daily?: Amounts;
}

/** What is known of an ordinary place once it has been found. Standing there makes it clear. None for a corpse. */
export function estimateOf(s: Econ, p: Place): Estimate | null {
  const known = knownOf(s, p);
  if (p.corpse !== undefined || known === 'unseen' || known === 'unknown') return null;
  const level = known === 'scouted' ? s.read[p.id] : 3;
  const daily = dailyOf(s, p);
  const out: Estimate = { level, gives: Object.keys(daily) as ResId[] };
  if (level > 1) {
    const days = spotDef(p.spot!).clearDays * SIZES[p.size].time;
    out.size = SIZES[p.size].name;
    out.time = TIMES.find(([most]) => days <= most)![1];
  }
  if (level > 2) {
    out.danger = DANGERS[p.danger ? Math.min(DANGERS.length - 1, p.danger - ECON.placeDangerFirst + 1) : 0];
    out.safe = !p.danger;
    out.reward = rewardOf(s, p);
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

/** How often a trip with this risk goes wrong, in words. */
export function chanceWords(risk: number): string {
  if (risk <= 0) return 'You are strong enough for this.';
  if (risk < 0.5) return 'Risky: about 1 in 3 trips like this fail.';
  return risk < 0.8 ? 'Very risky: about 2 in 3 trips like this fail.' : 'Far too dangerous for now: almost every trip like this fails.';
}

const one = (n: number) => String(Math.round(n * 10) / 10);
export const rationWords = (n: number) => `${one(n)} ${one(n) === '1' ? 'ration' : 'rations'}`;

/** How the squad measures up to a giant's creatures, in words. How the fights go is up to the player. */
export function matchWords(s: Econ, p: Place): string {
  const gap = p.danger - strengthOf(s);
  if (gap <= -2) return 'You are more than a match for what lives in there.';
  if (gap <= 0) return 'An even match. Watch your health.';
  return gap <= 2 ? 'What lives in there is stronger than you.' : 'What lives in there is far stronger than you.';
}

/** Spare food for fewer turns than this at a giant's entrance gets a warning, whichever giant it is, so the warning says nothing about how long it takes. */
const FEW_TURNS = 150;

/** Things to know before going in. None of them stops the squad. */
export function warningsOf(s: Econ, p: Place): string[] {
  const out: string[] = [];
  const hurt = squadOf(s).filter((x) => healthNow(s, x) < healthOf(s, x));
  if (hurt.length && p.corpse !== undefined) out.push(`Hurt: ${hurt.map((x) => `the ${x.name} (${healthNow(s, x)} of ${healthOf(s, x)} health)`).join(', ')}. Camp or an outpost makes them whole.`);
  const spare = spareRations(s);
  if (p.corpse !== undefined) {
    const turns = Math.floor(spare / (rationsFor(s, 1) * ECON.insideEats));
    if (turns < FEW_TURNS) out.push(`Food for only ${turns} turns inside, with the walk home set aside. With nothing to eat everyone weakens, a little at a time.`);
  } else if (!foodLasts(s, p)) {
    out.push(`This takes ${rationWords(rationsFor(s, clearTurns(s, p)))} and there is only ${one(spare)} to spare. The squad would turn back with nothing.`);
  }
  if (p.spot !== 'garden' && !s.people.some((x) => x.job === 'free')) out.push('Nobody at camp is free, so this will pay half until you put someone on it.');
  if (isWorn(s)) out.push('The tools are worn. Cleared places pay half until they are fixed.');
  return out;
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
  const halves = Math.round(Math.abs(net) * 2);
  if (!halves) return net > 0.05 ? '+¼' : '+0';
  return `${net < 0 ? '−' : '+'}${Math.floor(halves / 2) || ''}${halves % 2 ? '½' : ''}`;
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
