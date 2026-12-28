// Approach A: the rules inside the walking giant. No drawing here, so the rules can be tested without a browser.
import { DIRECTIONS, hexDistance, hexRound, type Hex } from '../../hex/hex';
import { COLS, ROOMS, ROWS } from './rooms';

export type Kind = 'warden' | 'hunter' | 'roper' | 'mite' | 'clinger' | 'hog' | 'guard' | 'driver' | 'stone';
export type HeroKind = 'warden' | 'hunter' | 'roper';

export const TUNE = {
  turnsPerStep: 2,
  turnsPerStepLoose: 1,
  slide: 3,
  bump: 1,
  bile: 2,
  fall: 2,
  stone: 2,
  shove: 2,
  stumble: 2,
  moss: 2,
  /** Health everyone gets back between rooms. */
  rest: 1,
};

export const STATS: Record<Kind, { name: string; health: number; move: number; damage: number; range: number; about: string }> = {
  warden: { name: 'Warden', health: 7, move: 3, damage: 1, range: 1, about: 'Shoves a creature 2 hexes away.' },
  hunter: { name: 'Hunter', health: 5, move: 3, damage: 2, range: 4, about: 'Shoots up to 4 hexes.' },
  roper: { name: 'Roper', health: 6, move: 3, damage: 1, range: 4, about: 'Drags a creature up to 3 hexes closer.' },
  mite: { name: 'Mite', health: 2, move: 2, damage: 1, range: 1, about: 'Weak. Slides with every step.' },
  clinger: { name: 'Clinger', health: 2, move: 1, damage: 1, range: 3, about: 'Spits from 3 hexes. Never slides.' },
  hog: { name: 'Gall hog', health: 5, move: 2, damage: 2, range: 1, about: 'Tough. Let the giant throw it.' },
  guard: { name: 'Colonizer', health: 3, move: 2, damage: 1, range: 2, about: 'A guard with a long spear. Reaches 2 hexes.' },
  driver: { name: 'The driver', health: 8, move: 2, damage: 2, range: 1, about: 'Steers the giant with stolen silk.' },
  stone: { name: 'Gallstone', health: 99, move: 0, damage: 2, range: 0, about: 'Rolls when the giant leans and does 2 damage.' },
};

/** The places on the giant's way, and the step that reaches each one. */
export const PLACES = [
  { name: 'Orchard', step: 6 },
  { name: 'Quarry', step: 10 },
  { name: 'Outpost', step: 14 },
];

export type Find = 'hooks' | 'ram' | 'arms' | 'boots' | 'heart';
export const FINDS: Record<Find, { name: string; about: string }> = {
  hooks: { name: 'Rib hooks', about: 'A step throws your people 1 hex, not 3.' },
  ram: { name: 'Bone spurs', about: 'Creatures thrown into something take 2 more damage.' },
  arms: { name: 'Long hafts', about: 'Your people hit 1 hex farther.' },
  boots: { name: 'Sticky soles', about: 'Your people walk 1 hex farther.' },
  heart: { name: 'Heart moss', about: 'Your people get 2 more health, now and at most.' },
};

export interface Unit {
  id: number;
  kind: Kind;
  c: number;
  r: number;
  health: number;
  max: number;
  hero: boolean;
  moved: boolean;
  acted: boolean;
  braced: boolean;
  /** Heroes only: through the way on. */
  out: boolean;
}

export type Event =
  | { type: 'move' | 'slide'; ms: number }
  | { type: 'lift'; ms: number }
  | { type: 'step'; ms: number; lean: number }
  | { type: 'hurt'; ms: number; id: number; amount: number; c: number; r: number }
  | { type: 'fall'; ms: number; id: number; c: number; r: number }
  | { type: 'shot'; ms: number; from: [number, number]; to: [number, number]; kind: Kind }
  | { type: 'place'; ms: number; name: string }
  | { type: 'say'; ms: number; text: string }
  | { type: 'room'; ms: number };

/** An event with the board as it stood right after it, so the screen can play them one by one. */
export interface Shown {
  ev: Event;
  state: State;
}

export interface State {
  seed: number;
  /** 0 to 3, how deep they are. */
  room: number;
  /** Which layout in ROOMS. */
  plan: number;
  mirror: boolean;
  grid: string[];
  strips: { c: number; tiles: string[] }[];
  off: number;
  units: Unit[];
  nextId: number;
  turn: number;
  /** Turns left before the giant's next step. */
  toStep: number;
  steps: number;
  /** The next leans, nearest first. */
  leans: number[];
  lost: string[];
  phase: 'play' | 'won' | 'over';
  why: string;
  finds: Find[];
  /** The ways on, once everyone is out of a room. Each leads to a room and has a find lying in it. */
  offer: { plan: number; find: Find }[];
  /** Spindlings cut out of their cocoons. Each one costs the driver 1 health. */
  freed: number;
}


function rand(s: State): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const toHex = (c: number, r: number): Hex => ({ q: c, r: r - (c - (c & 1)) / 2 });
export const fromHex = (h: Hex): [number, number] => [h.q, h.r + (h.q - (h.q & 1)) / 2];
export function next(c: number, r: number, dir: number): [number, number] {
  const h = toHex(c, r);
  return fromHex({ q: h.q + DIRECTIONS[dir]!.q, r: h.r + DIRECTIONS[dir]!.r });
}
export const dist = (a: { c: number; r: number }, b: { c: number; r: number }) => hexDistance(toHex(a.c, a.r), toHex(b.c, b.r));

export function tile(s: State, c: number, r: number, off = s.off): string {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return '#';
  const strip = s.strips.find((x) => x.c === c);
  if (strip) return strip.tiles[r + 2 - off] ?? '#';
  return s.grid[r * COLS + c]!;
}
function setTile(s: State, c: number, r: number, t: string) {
  if (!s.strips.some((x) => x.c === c)) s.grid[r * COLS + c] = t;
}
const solid = (t: string) => t === '#' || t === 'N' || t === 'R' || t === 'C';
export const unitAt = (s: State, c: number, r: number) => s.units.find((u) => !u.out && u.health > 0 && u.c === c && u.r === r);
export const heroes = (s: State) => s.units.filter((u) => u.hero);
const reins = (s: State) => s.grid.filter((t) => t === 'R').length;
export const strapped = (s: State, u: Unit) => u.kind === 'driver' && reins(s) > 0;

/** Nothing can throw this unit when the giant steps. */
export function held(s: State, u: Unit): boolean {
  if (u.braced || u.kind === 'clinger' || strapped(s, u) || tile(s, u.c, u.r) === 'o') return true;
  return u.hero && s.units.some((o) => o.hero && o.braced && !o.out && o.health > 0 && dist(o, u) === 1);
}

export const clone = (s: State): State => ({
  ...s,
  grid: [...s.grid],
  strips: s.strips,
  units: s.units.map((u) => ({ ...u })),
  leans: [...s.leans],
  lost: [...s.lost],
  finds: [...s.finds],
  offer: [...s.offer],
});

class Tape {
  shown: Shown[] = [];
  s: State;
  constructor(s: State) {
    this.s = s;
  }
  add(ev: Event) {
    this.shown.push({ ev, state: clone(this.s) });
  }
}

const KINDS: Record<string, Kind> = { m: 'mite', c: 'clinger', h: 'hog', g: 'guard', b: 'stone', D: 'driver' };

/** Which rein pulls the giant which way: the left one left, the right one right, the middle one straight up or down. */
const pulls = (c: number) => (c < 4 ? [2, 3] : c > 4 ? [0, 5] : [1, 4]);

/** With reins in hand the driver leans the giant the way that would hurt your people most from where they stand. */
function drive(s: State): number {
  const can = s.grid.flatMap((t, i) => (t === 'R' ? pulls(i % COLS) : []));
  let best = can[0]!;
  let score = -1;
  for (const d of can) {
    const t = new Tape(clone({ ...s, leans: [d, d] }));
    throwAll(t, d);
    let v = rand(s) * 0.9;
    for (const h of heroes(t.s)) v += (s.units.find((u) => u.id === h.id)?.health ?? 0) - h.health;
    if (v > score) [score, best] = [v, d];
  }
  return best;
}

function pickLean(s: State, left: boolean): number {
  if (s.room === 3 && reins(s) > 0) return drive(s);
  const list = ROOMS[s.plan]!.leans[left ? 0 : 1];
  // The first direction in each list is the plain left or right lean, and the most common.
  const d = rand(s) < 0.6 ? list[0]! : list[Math.floor(rand(s) * list.length)]!;
  return d;
}

function addUnit(s: State, kind: Kind, c: number, r: number, health?: number): Unit {
  const max = STATS[kind].health;
  const hero = kind === 'warden' || kind === 'hunter' || kind === 'roper';
  const u: Unit = { id: s.nextId++, kind, c, r, health: health ?? max, max, hero, moved: false, acted: false, braced: false, out: false };
  s.units.push(u);
  return u;
}

function enter(s: State, room: number, plan?: number) {
  const plans = ROOMS.map((_, i) => i).filter((i) => ROOMS[i]!.depth === room);
  s.plan = plan ?? plans[Math.floor(rand(s) * plans.length)]!;
  const def = ROOMS[s.plan]!;
  const crew = heroes(s);
  s.room = room;
  s.mirror = rand(s) < 0.5;
  s.off = 0;
  s.units = [];
  const flip = (row: string) => (s.mirror ? [...row].reverse().join('') : row);
  s.grid = def.grid.flatMap((row) => [...flip(row)]);
  s.strips = Object.entries(def.strips).map(([c, tiles]) => ({ c: s.mirror ? COLS - 1 - Number(c) : Number(c), tiles: [...tiles] }));
  const starts: [number, number][] = [];
  s.grid.forEach((t, i) => {
    const c = i % COLS;
    const r = Math.floor(i / COLS);
    if (t === 'S') starts.push([c, r]);
    const letter = t === '?' ? def.pool[Math.floor(rand(s) * def.pool.length)]! : t;
    if (KINDS[letter]) addUnit(s, KINDS[letter]!, c, r);
    if (t === 'S' || t === '?' || KINDS[t]) s.grid[i] = '.';
  });
  crew.forEach((h, i) => {
    const [c, r] = starts[i]!;
    s.units.push({ ...h, c, r, out: false, moved: false, acted: false, braced: false, health: room ? Math.min(h.max, Math.max(h.health + TUNE.rest, 2)) : h.max });
  });
  const driver = s.units.find((u) => u.kind === 'driver');
  if (driver) driver.health = driver.max = STATS.driver.health - s.freed;
  const left = rand(s) < 0.5;
  s.leans = [pickLean(s, left), pickLean(s, !left)];
  s.toStep = TUNE.turnsPerStep;
}

export function start(seed: number, crew: HeroKind[] = ['warden', 'hunter'], room = 0): State {
  const s: State = {
    seed, room: 0, plan: 0, mirror: false, grid: [], strips: [], off: 0, units: [], nextId: 1, turn: 1, toStep: 3, steps: 0,
    leans: [], lost: [], phase: 'play', why: '', finds: [], offer: [], freed: 0,
  };
  for (const kind of crew) addUnit(s, kind, 0, 0);
  enter(s, room);
  return s;
}

function hurt(t: Tape, u: Unit, amount: number, ms = 220) {
  if (u.kind === 'stone' || u.health <= 0 || amount <= 0) return;
  if (strapped(t.s, u)) {
    t.add({ type: 'say', ms: 500, text: 'The silk shields the driver. Cut the reins first.' });
    return;
  }
  u.health = Math.max(0, u.health - amount);
  t.add({ type: 'hurt', ms, id: u.id, amount, c: u.c, r: u.r });
  if (u.health === 0 && u.kind === 'driver') {
    t.s.phase = 'won';
  }
}

function drop(t: Tape, u: Unit) {
  const { c, r } = u;
  if (!u.hero) {
    u.health = 0;
    t.add({ type: 'fall', ms: 320, id: u.id, c, r });
    if (u.kind === 'driver') t.s.phase = 'won';
    return;
  }
  t.add({ type: 'fall', ms: 320, id: u.id, c, r });
  // A hero climbs back out on the nearest free floor, hurt.
  let best: [number, number] | null = null;
  let bestD = 99;
  for (let rr = 0; rr < ROWS; rr++)
    for (let cc = 0; cc < COLS; cc++) {
      if (tile(t.s, cc, rr) !== '.' || unitAt(t.s, cc, rr)) continue;
      const d = dist({ c, r }, { c: cc, r: rr });
      if (d < bestD) [bestD, best] = [d, [cc, rr]];
    }
  if (best) [u.c, u.r] = best;
  hurt(t, u, TUNE.fall);
}

/** Slides or shoves one unit. Being thrown into something hurts both. Already standing against it does not. */
function slide(t: Tape, u: Unit, dir: number, far: number) {
  const s = t.s;
  const spurs = !u.hero && s.finds.includes('ram') ? 2 : 0;
  let went = 0;
  let burned = false;
  let bumped: Unit | null = null;
  let wall = false;
  while (went < far) {
    const [c, r] = next(u.c, u.r, dir);
    const to = tile(s, c, r);
    if (solid(to)) {
      wall = true;
      break;
    }
    const other = unitAt(s, c, r);
    if (other) {
      bumped = other;
      break;
    }
    u.c = c;
    u.r = r;
    went++;
    if (to === 'O') break;
    if (to === '~') burned = true;
    if (to === 'o') break;
  }
  if (went) t.add({ type: 'slide', ms: 70 + went * 45 });
  if (tile(s, u.c, u.r) === 'O') return drop(t, u);
  if (burned) hurt(t, u, TUNE.bile, 120);
  if (went && bumped) {
    hurt(t, bumped, u.kind === 'stone' ? TUNE.stone : TUNE.bump, 120);
    hurt(t, u, (bumped.kind === 'stone' ? TUNE.stone : TUNE.bump) + spurs, 120);
  } else if (went && wall) hurt(t, u, TUNE.bump + spurs, 120);
  arrive(t, u);
}

function arrive(t: Tape, u: Unit) {
  if (!u.hero || u.health <= 0) return;
  const at = tile(t.s, u.c, u.r);
  if (at === 'X') u.out = true;
  if (at === '+' && u.health < u.max) {
    const gain = Math.min(TUNE.moss, u.max - u.health);
    u.health += gain;
    setTile(t.s, u.c, u.r, '.');
    t.add({ type: 'say', ms: 200, text: `Moss: ${STATS[u.kind].name} gets ${gain} health back.` });
  }
}

function slosh(s: State, lean: number) {
  const pools: [number, number][] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (tile(s, c, r) === '~') pools.push([c, r]);
  pools.sort((a, b) => along(b[0], b[1], lean) - along(a[0], a[1], lean));
  for (const [c, r] of pools) {
    const [nc, nr] = next(c, r, lean);
    if (s.strips.some((x) => x.c === nc) || tile(s, nc, nr) !== '.') continue;
    setTile(s, c, r, '.');
    setTile(s, nc, nr, '~');
  }
}

const along = (c: number, r: number, dir: number) => {
  const a = Math.PI / 6 + (dir * Math.PI) / 3;
  return c * 1.5 * Math.cos(a) + (r + (c & 1) / 2) * Math.sqrt(3) * Math.sin(a);
};

function shiftAll(s: State, lean: number) {
  const by = s.off === 0 ? 2 : -2;
  s.off += by;
  for (const u of s.units) if (s.strips.some((x) => x.c === u.c) && !u.out && u.health > 0) u.r += by;
  slosh(s, lean);
}

function tossAll(t: Tape, lean: number) {
  const s = t.s;
  const loose = s.units.filter((u) => !u.out && u.health > 0 && !held(s, u));
  loose.sort((a, b) => along(b.c, b.r, lean) - along(a.c, a.r, lean));
  const wet = s.units.filter((u) => !u.out && u.health > 0 && held(s, u) && tile(s, u.c, u.r) === '~' && u.kind !== 'clinger');
  for (const u of loose) if (u.health > 0) slide(t, u, lean, u.hero && s.finds.includes('hooks') ? 1 : TUNE.slide);
  for (const u of wet) hurt(t, u, TUNE.bile, 120);
}

function throwAll(t: Tape, lean: number) {
  shiftAll(t.s, lean);
  tossAll(t, lean);
}

/** One step of the giant: the muscle columns slide, the bile slops, and everything loose is thrown to the low side. */
function giantStep(t: Tape) {
  const s = t.s;
  t.add({ type: 'lift', ms: 560 });
  const lean = s.leans.shift()!;
  shiftAll(s, lean);
  s.leans.push(pickLean(s, [1, 2, 3].includes(s.leans[0]!) ? false : true));
  s.toStep = s.room === 3 && reins(s) === 0 ? TUNE.turnsPerStepLoose : TUNE.turnsPerStep;
  s.steps++;
  t.add({ type: 'step', ms: 520, lean });
  tossAll(t, lean);
  for (const place of PLACES)
    if (place.step === s.steps && !s.lost.includes(place.name)) {
      s.lost.push(place.name);
      t.add({ type: 'place', ms: 1300, name: place.name });
    }
  if (s.steps >= PLACES[PLACES.length - 1]!.step && s.phase === 'play') {
    s.phase = 'over';
    s.why = 'The giant has walked over all three places.';
  }
}

const moveOf = (s: State, u: Unit) => STATS[u.kind].move + (u.hero && s.finds.includes('boots') ? 1 : 0);
export const rangeOf = (s: State, u: Unit) => STATS[u.kind].range + (u.hero && s.finds.includes('arms') ? 1 : 0);

/** Hexes a unit can walk to, with the number of steps. */
export function reach(s: State, u: Unit, move = moveOf(s, u), wary = false): Map<string, { c: number; r: number; n: number; from: string | null }> {
  const out = new Map([[`${u.c},${u.r}`, { c: u.c, r: u.r, n: 0, from: null as string | null }]]);
  const queue = [{ c: u.c, r: u.r, n: 0 }];
  for (let at = queue.shift(); at; at = queue.shift()) {
    if (at.n >= move) continue;
    for (let d = 0; d < 6; d++) {
      const [c, r] = next(at.c, at.r, d);
      const key = `${c},${r}`;
      const to = tile(s, c, r);
      if (out.has(key) || solid(to) || to === 'O' || (wary && (to === '~' || to === 'X'))) continue;
      if (unitAt(s, c, r)) continue;
      out.set(key, { c, r, n: at.n + 1, from: `${at.c},${at.r}` });
      queue.push({ c, r, n: at.n + 1 });
    }
  }
  return out;
}

export function sees(s: State, a: { c: number; r: number }, b: { c: number; r: number }): boolean {
  const n = dist(a, b);
  const A = toHex(a.c, a.r);
  const B = toHex(b.c, b.r);
  for (const nudge of [1e-4, -1e-4]) {
    let clear = true;
    for (let i = 1; i < n && clear; i++) {
      const [c, r] = fromHex(hexRound(A.q + ((B.q - A.q) * i) / n + nudge, A.r + ((B.r - A.r) * i) / n + nudge));
      if (tile(s, c, r) === '#') clear = false;
    }
    if (clear) return true;
  }
  return false;
}

/** What a hero can hit from where it stands: creatures, stones, nerves and reins. */
export function targets(s: State, u: Unit): { c: number; r: number; what: Kind | 'nerve' | 'rein' | 'cocoon' }[] {
  if (u.acted || u.out || u.health <= 0) return [];
  const out: { c: number; r: number; what: Kind | 'nerve' | 'rein' | 'cocoon' }[] = [];
  const range = rangeOf(s, u);
  const can = (c: number, r: number) => dist(u, { c, r }) <= range && sees(s, u, { c, r });
  for (const o of s.units)
    if (!o.hero && o.health > 0 && can(o.c, o.r) && !(o.kind === 'stone' && u.kind === 'hunter') && !strapped(s, o)) out.push({ c: o.c, r: o.r, what: o.kind });
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const t = tile(s, c, r);
      if ((t === 'N' || t === 'R' || t === 'C') && can(c, r)) out.push({ c, r, what: t === 'N' ? 'nerve' : t === 'R' ? 'rein' : 'cocoon' });
    }
  return out;
}

function dirTo(a: { c: number; r: number }, b: { c: number; r: number }): number {
  let best = 0;
  let score = Infinity;
  const p = (x: { c: number; r: number }) => [x.c * 1.5, (x.r + (x.c & 1) / 2) * Math.sqrt(3)] as const;
  const [ax, ay] = p(a);
  const [bx, by] = p(b);
  const want = Math.atan2(by - ay, bx - ax);
  for (let d = 0; d < 6; d++) {
    const off = Math.abs(Math.atan2(Math.sin(Math.PI / 6 + (d * Math.PI) / 3 - want), Math.cos(Math.PI / 6 + (d * Math.PI) / 3 - want)));
    if (off < score) [score, best] = [off, d];
  }
  return best;
}

export type Order =
  | { do: 'move'; id: number; c: number; r: number }
  | { do: 'hit'; id: number; c: number; r: number }
  | { do: 'brace'; id: number }
  | { do: 'take'; way: number }
  | { do: 'end' };

/** Plays one order on a copy, and returns what happened piece by piece. An order that is not allowed returns nothing. */
export function play(from: State, order: Order): Shown[] {
  if (from.phase !== 'play') return [];
  const s = clone(from);
  const t = new Tape(s);
  if (order.do === 'take') {
    const way = s.offer[order.way];
    if (!way) return [];
    s.finds.push(way.find);
    s.offer = [];
    if (way.find === 'heart') for (const h of heroes(s)) [h.max, h.health] = [h.max + 2, h.health + 2];
    enter(s, s.room + 1, way.plan);
    t.add({ type: 'room', ms: 500 });
  } else if (s.offer.length) return [];
  else if (order.do === 'end') endTurn(t);
  else {
    const u = s.units.find((x) => x.id === order.id);
    if (!u || !u.hero || u.out || u.health <= 0) return [];
    if (order.do === 'move') {
      const spots = reach(s, u);
      const spot = spots.get(`${order.c},${order.r}`);
      if (u.moved || !spot || spot.n === 0) return [];
      const path = [spot];
      while (path[0]!.from) path.unshift(spots.get(path[0]!.from!)!);
      u.moved = true;
      u.braced = false;
      for (const at of path.slice(1)) {
        u.c = at.c;
        u.r = at.r;
        t.add({ type: 'move', ms: 95 });
        if (tile(s, u.c, u.r) === '~') hurt(t, u, 1);
        if (u.health <= 0 || tile(s, u.c, u.r) === 'X') break;
      }
      arrive(t, u);
    } else if (order.do === 'brace') {
      if (u.acted) return [];
      u.acted = true;
      u.braced = true;
      t.add({ type: 'say', ms: 60, text: `${STATS[u.kind].name} braces, and holds anyone next to them.` });
    } else {
      const goal = targets(s, u).find((x) => x.c === order.c && x.r === order.r);
      if (!goal) return [];
      u.acted = true;
      hit(t, u, goal.c, goal.r);
    }
    settle(t);
  }
  t.add({ type: 'move', ms: 0 });
  return t.shown;
}

function hit(t: Tape, u: Unit, c: number, r: number) {
  const s = t.s;
  t.add({ type: 'shot', ms: 190, from: [u.c, u.r], to: [c, r], kind: u.kind });
  const at = tile(s, c, r);
  if (at === 'N') {
    setTile(s, c, r, '.');
    s.toStep += TUNE.stumble;
    t.add({ type: 'say', ms: 700, text: `The leg goes numb. The next step comes ${TUNE.stumble} turns later.` });
    return;
  }
  if (at === 'C') {
    setTile(s, c, r, '.');
    s.freed++;
    t.add({ type: 'say', ms: 700, text: `A Spindling is free. It chews at the driver's silk, so the driver has ${STATS.driver.health - s.freed} health.` });
    return;
  }
  if (at === 'R') {
    setTile(s, c, r, '.');
    const left = reins(s);
    // A lean it can no longer be pulled into is changed at once.
    const lost = pulls(c);
    s.leans = s.leans.map((d) => (left && lost.includes(d) ? drive(s) : d));
    const way = c < 4 ? 'left' : c > 4 ? 'right' : 'straight up or down';
    if (left === 0) s.toStep = Math.min(s.toStep, TUNE.turnsPerStepLoose);
    t.add({ type: 'say', ms: 900, text: left ? `A rein snaps. The driver can no longer lean the giant ${way}.` : 'The last rein snaps. The driver is loose, and the giant bolts: a step every turn.' });
    return;
  }
  const o = unitAt(s, c, r);
  if (!o) return;
  hurt(t, o, STATS[u.kind].damage);
  if (o.health <= 0) return;
  if (u.kind === 'warden' && o.kind !== 'clinger') slide(t, o, dirTo(u, o), TUNE.shove);
  if (u.kind === 'roper') {
    const d = dist(u, o) - 1;
    if (d > 0) slide2(t, o, u, Math.min(3, d));
  }
}

/** Drags a unit toward another, step by step around nothing: it stops at walls. */
function slide2(t: Tape, o: Unit, to: Unit, far: number) {
  for (let i = 0; i < far && o.health > 0; i++) {
    const before = [o.c, o.r];
    const [c, r] = next(o.c, o.r, dirTo(o, to));
    if (solid(tile(t.s, c, r)) || unitAt(t.s, c, r)) return;
    o.c = c;
    o.r = r;
    t.add({ type: 'slide', ms: 70 });
    if (tile(t.s, c, r) === 'O') return drop(t, o);
    if (tile(t.s, c, r) === '~') hurt(t, o, TUNE.bile, 120);
    if (before[0] === o.c && before[1] === o.r) return;
  }
}

function settle(t: Tape) {
  const s = t.s;
  if (s.phase !== 'play') return;
  const crew = heroes(s);
  if (crew.every((h) => h.health <= 0)) {
    s.phase = 'over';
    s.why = 'Both of your people are down, and the giant walks on.';
    return;
  }
  // Everyone still standing is through: a fallen partner is carried along.
  if (crew.every((h) => h.out || h.health <= 0)) {
    const pickSome = <T,>(from: T[]) => {
      while (from.length > 2) from.splice(Math.floor(rand(s) * from.length), 1);
      return from;
    };
    const finds = pickSome((Object.keys(FINDS) as Find[]).filter((f) => !s.finds.includes(f)));
    const plans = pickSome(ROOMS.map((_, i) => i).filter((i) => ROOMS[i]!.depth === s.room + 1));
    s.offer = finds.map((find, i) => ({ find, plan: plans[i % plans.length]! }));
  }
}

function endTurn(t: Tape) {
  const s = t.s;
  s.toStep--;
  if (s.toStep <= 0) giantStep(t);
  settle(t);
  if (s.phase !== 'play' || s.offer.length) return;
  foes(t);
  settle(t);
  if (s.phase !== 'play' || s.offer.length) return;
  s.turn++;
  for (const h of heroes(s)) h.moved = h.acted = h.braced = false;
}

function foes(t: Tape) {
  const s = t.s;
  for (const u of [...s.units]) {
    if (u.hero || u.kind === 'stone' || u.health <= 0) continue;
    const st = STATS[u.kind];
    const prey = () => heroes(s).filter((h) => !h.out && h.health > 0).sort((a, b) => dist(u, a) - dist(u, b))[0];
    let p = prey();
    if (!p) return;
    const range = strapped(s, u) ? 4 : st.range;
    const can = (at: { c: number; r: number }) => dist(at, p!) <= range && sees(s, at, p!);
    if (!can(u) && !strapped(s, u) && dist(u, p) <= 7) {
      // Walk to the reachable hex from which the way to the hero is shortest.
      const all = reach(s, { ...u }, 30, true);
      let goal: { c: number; r: number; n: number; from: string | null } | null = null;
      for (const at of all.values()) if (can(at) && (!goal || at.n < goal.n)) goal = at;
      if (!goal) for (const at of all.values()) if (!goal || dist(at, p) < dist(goal, p)) goal = at;
      const path: { c: number; r: number }[] = [];
      for (let at = goal; at && at.n > 0; at = at.from ? all.get(at.from)! : null) path.unshift(at);
      for (const at of path.slice(0, st.move)) {
        u.c = at.c;
        u.r = at.r;
        t.add({ type: 'move', ms: 100 });
      }
    }
    p = prey();
    if (p && can(u)) {
      t.add({ type: 'shot', ms: 230, from: [u.c, u.r], to: [p.c, p.r], kind: u.kind });
      hurt(t, p, strapped(s, u) ? 1 : st.damage);
    }
  }
}

/** Where the next step would throw everyone if it came now. The step runs before the creatures act, so on its turn this is exact. */
export function foresee(s: State): { state: State; hurt: Map<number, number>; fell: Set<number> } {
  const t = new Tape(clone(s));
  giantStep(t);
  const harm = new Map<number, number>();
  const fell = new Set<number>();
  for (const { ev } of t.shown) {
    if (ev.type === 'hurt') harm.set(ev.id, (harm.get(ev.id) ?? 0) + ev.amount);
    if (ev.type === 'fall') fell.add(ev.id);
  }
  return { state: t.s, hurt: harm, fell };
}
