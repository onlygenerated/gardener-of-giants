import { ECON, RES, SIZES, type Amounts, type ResId } from './data';
import {
  canMake, capOf, overrunIn, clearedPlaces, dayOf, emptyPlaces, forage, guessTurns, healthNow, healthOf, isCleared, isHungry, isSlowed, isWorn, keepersOf, nameOf, holdsOf, leftIn, richness,
  eyeOf, sharpest, skillsFor, squadOf, strengthOf, yieldOf, type Econ, type Keeper, type YieldRow,
} from './economy';
import { weaponDef } from './gear';
import { dangerOf, depthDef, isOverrun, depthOf, layerWaits } from './depths';
import { visitorDef, type Person } from './people';
import { spotOnPage, worldOf, type Place } from './world';

// What the player is told, in plain words. The camp advisor makes rough guesses about ordinary places, and at an entrance
// someone in the squad says what they make of it. Nothing here gives away more than the player may know: a corpse is only ever "bigger" and "more dangerous"
// until the squad stands before it, and nobody ever says how long one takes. Exact numbers belong to the playtest view.

/** unseen: under fog. unknown: seen from afar. scouted: found and sized up, by a base's scouts or by the squad. visited: the squad has stood there. */
export type Known = 'unseen' | 'unknown' | 'scouted' | 'visited' | 'cleared';

export function knownOf(s: Econ, p: Place): Known {
  if (isCleared(s, p)) return 'cleared';
  if (s.visited[p.id]) return 'visited';
  // An older save may hold places sized up from a hex that was never seen.
  if (s.read[p.id] && s.explored[p.at]) return 'scouted';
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
const TIMES: [number, string][] = [[0.1, 'An hour or two'], [0.25, 'A few hours'], [9, 'About 0.3 days']];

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
  /** With nobody there. */
  daily?: YieldRow[];
}

/** What is known of an ordinary place once it has been found. Standing there makes it clear. None for a corpse. */
export function estimateOf(s: Econ, p: Place): Estimate | null {
  const known = knownOf(s, p);
  if (p.corpse !== undefined || known === 'unseen' || known === 'unknown') return null;
  // Nobody has seen what lies in a new layer.
  const level = known === 'scouted' ? s.read[p.id] : layerWaits(s, p) ? 2 : 3;
  // Worn tools are a matter of today, not of the place.
  const daily = yieldOf({ ...s, tools: 100 }, p, undefined);
  const out: Estimate = { level, gives: daily.map((x) => x.id), holds: Object.keys(layerWaits(s, p) ? depthDef(p)!.holds[depthOf(s, p).found - 1] : holdsOf(s, p)) as ResId[] };
  if (level > 1) {
    const days = guessTurns(s, p) / ECON.turnsPerDay;
    out.size = SIZES[p.size].name;
    out.time = TIMES.find(([most]) => days <= most)![1];
  }
  if (level > 2) {
    const danger = dangerOf(s, p);
    out.danger = DANGERS[danger ? Math.max(1, Math.min(DANGERS.length - 1, danger - ECON.placeDangerFirst + 1)) : 0];
    out.safe = !danger;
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
  const walk = days < 0.4 ? 'A short walk' : days < 0.75 ? '0.5 days' : days < 1.25 ? '1 day' : `${halves(days)} days`;
  return `${walk} ${way} of camp`;
}

/** To the nearest half, as every amount a player plans with is shown: "3", "0.5", "3.5". */
export function halves(n: number): string {
  return `${Math.round(n * 2) / 2}`;
}

/** How the squad measures up to a place's creatures. How the fights go is up to the player. */
export function matchOf(s: Econ, p: Place): { word: string; tone: 'good' | 'warn' | 'bad' } {
  const danger = dangerOf(s, p);
  const gap = danger - strengthOf(s);
  if (!danger || gap <= -2) return { word: 'Easy', tone: 'good' };
  if (gap <= 0) return { word: 'Even', tone: 'warn' };
  return { word: gap <= 2 ? 'Hard' : 'Very hard', tone: 'bad' };
}

/**
 * What someone says at an entrance, in place of any score: the sharpest in the squad, who says more the sharper they are.
 * By how the squad measures up (matchOf), then by how well they read it (eyeOf), from 1 to 3.
 */
const SAID: Record<string, string[]> = {
  Easy: ['Looks all right, I think.', 'Nothing in there we cannot handle.', 'Only small trouble here. We are well armed for it.'],
  Even: ['I am not sure about this one.', 'This will be a real fight.', 'We are about evenly matched. Salves would help.'],
  Hard: ['I do not like how quiet it is.', 'Whatever is in there may be too much for us.', 'We are out-armed here. Better weapons first would be wise.'],
  'Very hard': ['Something feels very wrong here.', 'This is far more than we can handle.', 'Not all of us would come out. Come back with much better weapons.'],
};

export function saidAt(s: Econ, p: Place): { who: Person; line: string } {
  const who = sharpest(s);
  return { who, line: SAID[matchOf(s, p).word][eyeOf(who) - 1] };
}

export interface HeadsUp {
  hurt: { who: Person; now: number; of: number }[];
  /** Worn tools: cleared places give less. */
  worn: boolean;
  /** No food: the squad hits weaker. */
  hungry: boolean;
}

/** Things to know before going in. None of them stops the squad. */
export const headsUpOf = (s: Econ): HeadsUp => ({
  hurt: squadOf(s).map((who) => ({ who, now: healthNow(s, who), of: healthOf(s, who) })).filter((x) => x.now < x.of),
  worn: isWorn(s),
  hungry: isHungry(s),
});

/** Who keeps a cleared place and what cuts its yield, for the tags beside it. A hungry Keeper is there but adds nothing. */
export function payStateOf(s: Econ, p: Place, keepers: Map<number, Keeper>): { keeper?: Keeper; hungry: boolean; worn: boolean; thinning: boolean } {
  const mine = s.people.find((x) => x.job === p.id);
  const gives = yieldOf(s, p, undefined);
  return { keeper: mine ?? keepers.get(p.id), hungry: !!mine && isHungry(s), worn: isSlowed(s, p), thinning: p.corpse !== undefined && gives.every((x) => richness(s, p, x.id) < 0.9) };
}

// ---- the stores ----

export interface Source {
  name: string;
  /** The cleared place it comes from. Null: the Ranger brings it. */
  place: Place | null;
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
  /** Days until it is full at this rate: 0 when it is full now, null when it never will be. */
  fullIn: number | null;
  /** Only when something needs attention, else ''. */
  note: string;
  tone: 'warn' | 'bad';
}

/** A store counts as nearly full this many days before it is. */
const NEARLY_FULL = 3;

const exact = (n: number) => String(Math.round(n * 100) / 100);
/** Up to two names, then "and 3 more". Two places of the same name are named once. */
function list(all: string[]): string {
  const names = [...new Set(all)];
  return names.length < 3 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}
const inDays = (n: number) => (n <= 1 ? 'tomorrow' : `in ${n} days`);
const upper = (text: string) => text[0].toUpperCase() + text.slice(1);
const lower = (p: { name: string; place: Place }) => (p.place.corpse !== undefined ? `the ${p.name}` : p.place.spot === 'garden' ? 'your garden' : `the ${p.name.toLowerCase()}`);

/** Camp's stores as shelves: how full, what tomorrow brings, and what needs attention. Giant parts never had or found are left out. */
export function shelvesOf(s: Econ): Shelf[] {
  const keepers = keepersOf(s);
  const cleared = clearedPlaces(s).map((p) => ({ p, gives: yieldOf(s, p, keepers.get(p.id)) }));
  const mouths = s.people.length;
  const found = forage(s);
  return RES.flatMap((r): Shelf[] => {
    const from = cleared.flatMap(({ p, gives }) => gives.filter((x) => x.id === r.id).map((x) => ({ p, x })));
    const have = s.stores[r.id];
    if (r.kind !== 'everyday' && !have && !from.length) return [];
    const cap = capOf(s, r.id);
    const places = from.map(({ p, x }): Source & { place: Place } => {
      const rich = richness(s, p, r.id);
      const sum = [`${exact(x.base)} default`, x.bonus && `+ ${exact(x.bonus)} Keeper`, rich < 1 && `(x${rich.toFixed(2)} left)`, isSlowed(s, p) && `(x${ECON.wornPay} worn)`].filter(Boolean).join(' ');
      return { name: nameOf(s, p), place: p, amount: x.base + x.bonus, sum };
    });
    const sources: Source[] = found?.id === r.id ? [...places, { name: 'Ranger', place: null, amount: found.amount, sum: `${exact(found.amount)} forage` }] : places;
    const eaten = r.id === 'food' ? mouths * ECON.eats : 0;
    const net = sources.reduce((n, x) => n + x.amount, 0) - eaten;
    const fullIn = have >= cap ? 0 : net > 0 ? Math.ceil((cap - have) / net) : null;
    const thin = places.filter((x) => richness(s, x.place, r.id) < 0.5);
    let [note, tone]: [string, Shelf['tone']] = ['', 'warn'];
    // Nothing warns that food is running low. The mark shows once it has run out.
    if (r.id === 'food' && isHungry(s)) [note, tone] = ['Hungry', 'bad'];
    else if (fullIn === 0 && net > 0) note = 'Full. What comes in goes to waste';
    else if (fullIn !== null && fullIn <= NEARLY_FULL) note = `Full ${inDays(fullIn)}`;
    else if (thin.length && thin.length === sources.length) [note, tone] = [`${upper(list(thin.map(lower)))} ${thin.length > 1 ? 'are' : 'is'} thinning`, 'warn'];
    return [{ id: r.id, name: r.name, have, cap, net, sources, eaten, eaters: eaten ? mouths : 0, fullIn, note, tone }];
  });
}

export const isNearlyFull = (x: Shelf) => x.fullIn !== null && x.fullIn <= NEARLY_FULL && x.net > 0;

/** A daily amount for the player, to the nearest half: "+4", "+0.5", "−2.5". */
export function perDay(net: number): string {
  if (Math.abs(net) < 0.25) return net > 0.05 ? '+0.25' : '+0';
  return `${net < 0 ? '−' : '+'}${halves(Math.abs(net))}`;
}

/** A daily amount with no sign: "2.5". */
export const aDay = (n: number) => perDay(n).slice(1);

export interface Change {
  id: ResId;
  /** What a place gives a day now, and what it would with someone else as its Keeper. */
  before: number;
  after: number;
}
/** What making someone the Keeper of a place would change. Hunger is left out: it is told apart. */
export function changeOf(s: Econ, p: Place, who: Person): Change[] {
  const after = yieldOf(s, p, who);
  return yieldOf(s, p, keepersOf({ ...s, hungry: 0 }).get(p.id)).map((x, i) => ({ id: x.id, before: x.base + x.bonus, after: after[i].base + after[i].bonus }));
}
/** "2.5 → 4 (1.6x)". The times is worked out from the two numbers shown, so it can be checked by eye. */
export function changeText({ before, after }: Change): string {
  const [a, b] = [aDay(before), aDay(after)];
  return `${a} → ${b}${Number(a) > 0 ? ` (${Math.round((Number(b) / Number(a)) * 10) / 10}x)` : ''}`;
}

/** How many times its own yield a place gives with an outpost's crew, for each thing it gives. */
export function crewTimes(s: Econ, p: Place): { id: ResId; times: number }[] {
  return yieldOf({ ...s, tools: 100 }, p, 'crew').filter((x) => x.base > 0).map((x) => ({ id: x.id, times: Math.round(((x.base + x.bonus) / x.base) * 10) / 10 }));
}

// ---- what needs the player at camp ----

export type Need = { id: 'jobs' | 'hungry' | 'tools' | 'visitor' | 'free' | 'skill' | 'goal'; title: string; note: string; who?: Person } | { id: 'depth'; title: string; note: string; place: Place } | { id: 'full'; title: string; note: string; shelf: Shelf };

export const leavesIn = (days: number) => `Leaves in ${days} ${days === 1 ? 'day' : 'days'}`;

/** The short list at the top of the camp screen, most pressing first. */
export function needsOf(s: Econ): Need[] {
  const out: Need[] = [];
  const shelves = shelvesOf(s);
  const jobless = s.jobless?.length ?? 0;
  if (jobless) out.push({ id: 'jobs', title: jobless === 1 ? '1 person needs a job' : `${jobless} people need a job`, note: 'Choose what they do' });
  if (isHungry(s)) out.push({ id: 'hungry', title: 'The food ran out', note: 'The squad hits weaker, and Keepers add nothing' });
  if (s.visitor) {
    const days = s.visitor.leaves - dayOf(s);
    out.push({ id: 'visitor', title: `${visitorDef(s.visitor.id).title} came to trade`, note: leavesIn(days) });
  }
  const keepers = keepersOf(s);
  for (const p of worldOf(s.seed).places) {
    if (!s.depths[p.id]) continue;
    const name = nameOf(s, p);
    const days = overrunIn(s, p, keepers.get(p.id));
    const infested = depthOf(s, p).infested >= ECON.depth.warnAt && days !== null;
    if (isOverrun(s, p)) out.push({ id: 'depth', title: `${name} overrun`, note: depthOf(s, p).found > 1 ? 'Clear its deepest level' : 'Clear it again', place: p });
    else if (infested) out.push({ id: 'depth', title: `${name} infested`, note: `Overrun ${inDays(days)}`, place: p });
    else if (layerWaits(s, p)) out.push({ id: 'depth', title: `${depthDef(p)!.ways[depthOf(s, p).found - 2]} found`, note: 'Clear it for a higher yield', place: p });
  }
  if (s.tools < ECON.toolsLow) out.push({ id: 'tools', title: isWorn(s) ? 'Tools are worn' : 'Tools wearing', note: isWorn(s) ? `Places give ${ECON.wornPay}x` : 'Fix them' });
  const free = s.people.filter((x) => x.job === 'free');
  if (free.length && emptyPlaces(s).length) out.push({ id: 'free', title: free.length === 1 ? `${free[0].name} is free` : `${free.length} people are free`, note: `Make ${free.length === 1 ? 'them a Keeper' : 'them Keepers'}` });
  if (s.goal && canMake(s, weaponDef(s.goal))) out.push({ id: 'goal', title: `${weaponDef(s.goal).name} can be made`, note: 'Your goal' });
  for (const who of s.people.filter((x) => skillsFor(x).length)) out.push({ id: 'skill', title: `${who.name} can learn a skill`, note: '', who });
  // One card for the store that fills up first. The shelves under it show the rest.
  const full = shelves.filter((x) => x.id !== 'food' && isNearlyFull(x)).sort((a, b) => a.fullIn! - b.fullIn!)[0];
  if (full) out.push({ id: 'full', title: full.fullIn ? `${full.name} nearly full` : `${full.name} is full`, note: full.fullIn ? `Full ${inDays(full.fullIn)}` : 'More goes to waste', shelf: full });
  return out;
}
