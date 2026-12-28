// Approach B, the rules: three wings fight by themselves, and you only send signals. Runs in small time steps, no drawing here.
import { DIRECTIONS, cell, colOf, createRng, facing, groundAt, hexAdd, hexDistance, hexKey, makeLand, neighbors, open, pathTo, pick, reach, rowOf, type Hex, type Land, type Rng, type Mood } from './kit';
import { GIANTS, type Kind } from './art';

export type Order = 'charge' | 'hold' | 'flank' | 'back';
export const ORDER: Record<Order, { name: string; note: string }> = {
  charge: { name: 'Charge', note: 'Straight at the nearest foe' },
  hold: { name: 'Hold', note: 'Dig in: takes 0.7x damage' },
  flank: { name: 'Go round', note: 'By the edge: 1.5x from behind' },
  back: { name: 'Fall back', note: 'Home to rest, heals slowly' },
};
export interface Sort {
  name: string;
  kind: Kind;
  cost: number;
  hp: number;
  dmg: number;
  range: number;
  /** Shortest range it can use. */
  min?: number;
  /** Seconds between blows, and to cross one hex. */
  every: number;
  step: number;
  /** Damage against giants, beasts, and wheels and siege. */
  vs: [number, number, number];
  sweep?: boolean;
  splash?: boolean;
  flies?: boolean;
  charges?: boolean;
  slows?: boolean;
  fx: 'bolt' | 'rock' | 'harpoon' | 'silk' | 'fire' | 'none';
  note: string;
}
export const SORTS = {
  mossback: { name: 'Mossback', kind: 'mossback', cost: 6, hp: 90, dmg: 7, range: 1, every: 1.5, step: 1.1, vs: [1.25, 1, 1.5], sweep: true, fx: 'none', note: 'Hits everything next to it' },
  rootstag: { name: 'Rootstag', kind: 'rootstag', cost: 5, hp: 60, dmg: 9, range: 1, every: 1.3, step: 0.65, vs: [1.5, 1, 1], fx: 'none', note: 'Fast, 1.5x to giants' },
  titan: { name: 'Titan', kind: 'titan', cost: 7, hp: 100, dmg: 9, range: 1, every: 1.6, step: 1, vs: [1.25, 1, 1.5], sweep: true, fx: 'none', note: 'Hits everything next to it' },
  burrowback: { name: 'Burrowback', kind: 'burrowback', cost: 6, hp: 120, dmg: 6, range: 1, every: 1.5, step: 1.2, vs: [1, 1, 2], sweep: true, fx: 'none', note: 'Hard to bring down' },
  boar: { name: 'Great boar', kind: 'boar', cost: 2, hp: 27, dmg: 4, range: 1, every: 0.9, step: 0.42, vs: [0.75, 1, 2], charges: true, fx: 'none', note: '3x on a running first hit' },
  beetle: { name: 'War beetle', kind: 'beetle', cost: 1, hp: 20, dmg: 2.5, range: 1, every: 1, step: 0.6, vs: [0.75, 1, 1], fx: 'none', note: 'Cheap, and stands in the way' },
  lynx: { name: 'Hollow lynx', kind: 'lynx', cost: 2, hp: 20, dmg: 4, range: 1, every: 0.7, step: 0.34, vs: [0.5, 1, 2.5], fx: 'none', note: '2.5x to wheels and siege' },
  moth: { name: 'Great moth', kind: 'moth', cost: 2, hp: 17, dmg: 3.5, range: 1, every: 0.8, step: 0.45, vs: [2.25, 1, 0.75], flies: true, fx: 'silk', note: '2.25x to giants. Frees one that drops beside it' },
  crawler: { name: 'Steam crawler', kind: 'crawler', cost: 3, hp: 34, dmg: 4, range: 2, every: 1.3, step: 0.6, vs: [1.25, 1, 1], slows: true, fx: 'harpoon', note: 'Harpoons slow giants to half' },
  ballista: { name: 'Ballista', kind: 'ballista', cost: 3, hp: 12, dmg: 8, range: 5, min: 2, every: 2.4, step: 1.1, vs: [1.75, 1, 1], fx: 'bolt', note: '1.75x to giants, long range' },
  mortar: { name: 'Mortar', kind: 'mortar', cost: 3, hp: 12, dmg: 5, range: 6, min: 3, every: 3, step: 1.2, vs: [1, 1.25, 1], splash: true, fx: 'fire', note: 'Splashes a whole crowd' },
} satisfies Record<string, Sort>;
export type SortId = keyof typeof SORTS;
export const YOURS: SortId[] = ['mossback', 'rootstag', 'boar', 'beetle', 'lynx', 'moth', 'crawler', 'ballista', 'mortar'];
export const sortOf = (s: SortId): Sort => SORTS[s];
const group = (k: Kind) => (GIANTS.has(k) ? 0 : ['boar', 'beetle', 'lynx', 'moth'].includes(k) ? 1 : 2);

export type Wings = [SortId[], SortId[], SortId[]];
export interface Man {
  id: string;
  sort: SortId;
  side: 'us' | 'foe';
  wing: number;
  at: Hex;
  home: Hex;
  face: number;
  hp: number;
  max: number;
  stepIn: number;
  hitIn: number;
  ran: number;
  slow: number;
  calm: number;
  /** Going round: still on the way to the edge, or already behind them. */
  round: 'way' | 'behind' | null;
  target: string | null;
  /** Was theirs until a moth cut its silk. */
  freed: boolean;
}
export interface Plan {
  name: string;
  note: string;
  orders: [Order, Order, Order];
}
export const PLANS: Plan[] = [
  { name: 'Hammer', note: 'Their middle charges at once. The sides wait.', orders: ['hold', 'charge', 'hold'] },
  { name: 'Pincers', note: 'Both sides go round. The middle waits.', orders: ['flank', 'hold', 'flank'] },
  { name: 'Stand and shoot', note: 'All hold, and let the siege weapons work.', orders: ['hold', 'hold', 'hold'] },
  { name: 'Flood', note: 'Everything charges.', orders: ['charge', 'charge', 'charge'] },
];
export interface War {
  land: Land;
  men: Man[];
  orders: { us: [Order, Order, Order]; foe: [Order, Order, Order] };
  signals: number;
  maxSignals: number;
  signalIn: number;
  mark: { id: string; left: number } | null;
  /** Seconds of horn left. Null until it is blown. */
  horn: number | null;
  time: number;
  nextFoe: number;
  start: { us: number; foe: number };
  over: null | 'won' | 'lost';
  rng: Rng;
}
export type Tick =
  | { t: 'hit'; from: Hex; to: Hex; id: string; n: number; fx: Sort['fx']; giant: boolean; big: boolean }
  | { t: 'dead'; at: Hex; giant: boolean; side: 'us' | 'foe'; name: string }
  | { t: 'order'; side: 'us' | 'foe'; wing: number; order: Order }
  | { t: 'step'; at: Hex }
  | { t: 'free'; at: Hex; name: string };

export const SIGNAL_EVERY = 8;
/** How hard every blow lands. Lower makes for longer battles and more time to give orders. */
const PACE = 0.42;
/** Seconds the horn lasts, once a battle: your whole side moves and strikes twice as fast. */
export const HORN = 6;
const COLS = 11;
const ROWS = 12;
/** Fielded strength: health left, weighed by what the unit costs. */
export const strength = (men: Man[], side: 'us' | 'foe', wing?: number) =>
  men.filter((m) => m.side === side && (wing === undefined || m.wing === wing)).reduce((s, m) => s + (sortOf(m.sort).cost * m.hp) / m.max, 0);
/** A side runs once this share of its strength is all that is left. */
export const BREAK = 0.3;

export function foeArmy(seed: number, points: number): Wings {
  const rng = createRng(seed * 7 + points);
  const wings: Wings = [[], [], []];
  let left = points;
  const giant = pick(rng, ['titan', 'burrowback'] as const);
  wings[1].push(giant);
  left -= SORTS[giant].cost;
  if (points > 20) wings[pick(rng, [0, 2])].push('titan'), (left -= 7);
  const rest: SortId[] = ['beetle', 'beetle', 'boar', 'lynx', 'crawler', 'ballista', 'mortar'];
  for (let i = 0; left > 0 && i < 60; i++) {
    const s = pick(rng, rest);
    if (SORTS[s].cost > left) continue;
    wings.sort((a, b) => a.length - b.length);
    wings[0].push(s);
    left -= SORTS[s].cost;
  }
  // The giant stays in the middle.
  const g = wings.findIndex((w) => w.includes(giant));
  [wings[1], wings[g]] = [wings[g], wings[1]];
  return wings;
}

export interface Veteran {
  sort: SortId;
  hp: number;
  /** A freed giant follows you for nothing. */
  freed?: boolean;
}
export function begin(seed: number, us: [Veteran[], Veteran[], Veteran[]], foe: Wings, plan: Plan, orders: [Order, Order, Order], maxSignals: number, mood: Mood = 'marsh'): War {
  const rng = createRng(seed);
  const spots = (side: 'us' | 'foe', wing: number) => {
    const cols = [[1, 2, 0, 3], [5, 4, 6, 5], [9, 8, 10, 7]][wing];
    return [0, 1, 2].flatMap((back) => cols.slice(0, 3).map((c) => cell(c, side === 'us' ? ROWS - 3 + back : 2 - back)));
  };
  const land = makeLand(seed, { cols: COLS, rows: ROWS, woods: 5, hills: 4, peaks: 3, water: 2, bogs: 1, mood }, [0, 1, 2].flatMap((w) => [...spots('us', w), ...spots('foe', w)]).filter((h) => rowOf(h) < ROWS));
  const men: Man[] = [];
  const add = (side: 'us' | 'foe', wing: number, list: Veteran[]) => {
    const free = spots(side, wing).filter((h) => land.cells.has(hexKey(h)));
    // Shooters stand behind.
    [...list].sort((a, b) => sortOf(a.sort).range - sortOf(b.sort).range || sortOf(b.sort).cost - sortOf(a.sort).cost).forEach((v, i) => {
      const s = sortOf(v.sort);
      const at = s.range > 2 ? free.pop()! : free.shift()!;
      if (!at) return;
      men.push({ id: `${side}${wing}${i}`, sort: v.sort, side, wing, at, home: at, face: side === 'us' ? 4 : 1, hp: v.hp, max: s.hp, stepIn: rng() * 0.5, hitIn: rng(), ran: 0, slow: 0, calm: 9, round: null, target: null, freed: !!v.freed });
    });
  };
  us.forEach((l, w) => add('us', w, l));
  foe.forEach((l, w) => add('foe', w, l.map((sort) => ({ sort, hp: SORTS[sort].hp }))));
  const war: War = {
    land, men, orders: { us: [...orders], foe: [...plan.orders] }, signals: maxSignals, maxSignals, signalIn: SIGNAL_EVERY, mark: null, horn: null, time: 0, nextFoe: 9, start: { us: 0, foe: 0 }, over: null, rng,
  };
  war.start = { us: strength(men, 'us'), foe: strength(men, 'foe') };
  for (const side of ['us', 'foe'] as const) war.orders[side].forEach((o, w) => setOrder(war, side, w, o));
  return war;
}

function setOrder(war: War, side: 'us' | 'foe', wing: number, order: Order) {
  war.orders[side][wing] = order;
  for (const m of war.men)
    if (m.side === side && m.wing === wing) {
      m.round = order === 'flank' && sortOf(m.sort).range <= 2 ? 'way' : null;
      m.target = null;
      if (order === 'hold') m.home = m.at;
      if (order === 'back') m.home = cell(Math.max(0, Math.min(COLS - 1, colOf(m.at))), side === 'us' ? ROWS - 1 : 0);
    }
}
/** Sends a signal to one wing. False when there is none left, or it changes nothing. */
export function signal(war: War, wing: number, order: Order): boolean {
  if (war.signals < 1 || war.over || war.orders.us[wing] === order) return false;
  war.signals--;
  setOrder(war, 'us', wing, order);
  return true;
}
export function blowHorn(war: War): boolean {
  if (war.horn !== null || war.over) return false;
  war.horn = HORN;
  return true;
}
export function markFoe(war: War, id: string): boolean {
  if (war.signals < 1 || war.over || war.mark?.id === id) return false;
  war.signals--;
  war.mark = { id, left: 10 };
  return true;
}

const same = (a: Hex, b: Hex) => a.q === b.q && a.r === b.r;

export function tick(war: War, dt: number): Tick[] {
  if (war.over) return [];
  const out: Tick[] = [];
  war.time += dt;
  if (war.signals < war.maxSignals && (war.signalIn -= dt) <= 0) war.signals++, (war.signalIn = SIGNAL_EVERY);
  if (war.mark && ((war.mark.left -= dt) <= 0 || !war.men.some((m) => m.id === war.mark!.id))) war.mark = null;
  if (war.horn) war.horn = Math.max(0, war.horn - dt);
  if (war.time > war.nextFoe) {
    war.nextFoe = war.time + 8 + war.rng() * 5;
    foeThinks(war, out);
  }
  const taken = new Map(war.men.map((m) => [hexKey(m.at), m]));
  for (const m of [...war.men]) {
    if (m.hp <= 0) continue;
    const s = sortOf(m.sort);
    const quick = m.side === 'us' && war.horn ? 2 : 1;
    m.stepIn -= dt * quick * (m.slow > 0 ? 0.5 : 1);
    m.hitIn -= dt * quick;
    m.slow = Math.max(0, m.slow - dt);
    m.calm += dt;
    const order = war.orders[m.side][m.wing];
    if (order === 'back' && m.calm > 2.5) m.hp = Math.min(m.max, m.hp + m.max * 0.03 * dt);
    const foes = war.men.filter((x) => x.side !== m.side && x.hp > 0);
    if (!foes.length) break;
    const worth = (x: Man) => {
      let v = hexDistance(x.at, m.at);
      if (m.side === 'us' && war.mark?.id === x.id) v -= 4;
      if (m.round === 'behind' && group(sortOf(x.sort).kind) === 2) v -= 4;
      v -= (s.vs[group(sortOf(x.sort).kind)] - 1) * 1.5;
      if (x.id === m.target) v -= 0.6;
      return v;
    };
    const inRange = foes.filter((x) => hexDistance(x.at, m.at) <= s.range && hexDistance(x.at, m.at) >= (s.min ?? 1));
    const best = (l: Man[]) => l.reduce((a, b) => (worth(b) < worth(a) ? b : a));
    // Strike what is in reach.
    if (inRange.length && !(order === 'back' && s.range <= 2 && m.hitIn > 0) && !(m.round === 'way' && hexDistance(best(inRange).at, m.at) > 1)) {
      const t = best(inRange);
      if (m.hitIn <= 0) {
        m.hitIn = s.every * (0.92 + war.rng() * 0.16);
        m.target = t.id;
        m.face = facing(m.at, t.at);
        const run = s.charges && m.ran >= 3;
        m.ran = 0;
        const hits = s.sweep ? inRange.filter((x) => hexDistance(x.at, m.at) === 1) : s.splash ? foes.filter((x) => hexDistance(x.at, t.at) <= 1) : [t];
        for (const x of hits) {
          const rel = (facing(x.at, m.at) - x.face + 6) % 6;
          let n = PACE * s.dmg * s.vs[group(sortOf(x.sort).kind)] * (run ? 3 : 1);
          if (rel >= 2 && rel <= 4) n *= 1.5;
          if (war.orders[x.side][x.wing] === 'hold') n *= 0.7;
          if (s.range > 2 && groundAt(war.land, x.at) === 'wood') n *= 0.7;
          if (s.range > 2 && groundAt(war.land, m.at) === 'hill') n *= 1.25;
          if (m.side === 'us' && war.mark?.id === x.id) n *= 1.3;
          if (s.sweep && x !== t) n *= 0.6;
          if (s.splash && x !== t) n *= 0.7;
          x.hp -= n;
          x.calm = 0;
          if (s.slows && GIANTS.has(sortOf(x.sort).kind)) x.slow = 2.5;
          out.push({ t: 'hit', from: m.at, to: x.at, id: m.id, n, fx: x === t ? s.fx : 'none', giant: GIANTS.has(s.kind), big: run || n >= 7 });
          if (x.hp <= 0 && x.side === 'foe' && war.men.some((y) => y.side === 'us' && y.sort === 'moth' && hexDistance(y.at, x.at) <= 1) && GIANTS.has(sortOf(x.sort).kind)) {
            Object.assign(x, { side: 'us', wing: m.wing, hp: x.max * 0.5, round: null, target: null, home: x.at, slow: 0, freed: true });
            out.push({ t: 'free', at: x.at, name: sortOf(x.sort).name });
          } else if (x.hp <= 0) {
            taken.delete(hexKey(x.at));
            war.men = war.men.filter((y) => y !== x);
            out.push({ t: 'dead', at: x.at, giant: GIANTS.has(sortOf(x.sort).kind), side: x.side, name: sortOf(x.sort).name });
          }
        }
        // A quick turn to face whoever is hurting you keeps the blow from behind a one-time prize.
        if (hits.includes(t) && t.hp > 0 && t.target !== m.id && war.rng() < 0.35) t.face = facing(t.at, m.at);
      }
      continue;
    }
    if (m.stepIn > 0) continue;
    let goal: Hex | null = null;
    let stop = 0;
    if (order === 'back') goal = m.home;
    else if (order === 'hold') {
      const near = best(foes);
      if (hexDistance(near.at, m.home) <= 2 && s.range <= 2) (goal = near.at), (stop = s.range);
      else goal = m.home;
    } else if (m.round === 'way') {
      const edge = m.wing === 0 ? 0 : m.wing === 2 ? COLS - 1 : colOf(m.at) * 2 < COLS ? 0 : COLS - 1;
      goal = cell(edge, m.side === 'us' ? 2 : ROWS - 3);
      if (hexDistance(goal, m.at) <= 2) (m.round = 'behind'), (goal = null);
    }
    if (!goal && order !== 'back') (goal = best(foes).at), (stop = s.range);
    if (!goal || hexDistance(goal, m.at) <= Math.max(0, stop)) continue;
    const giant = GIANTS.has(s.kind);
    const path = pathTo(
      reach(m.at, 60, (h) => {
        if (same(h, goal!)) return 1;
        if (!open(war.land, h, giant, s.flies)) return Infinity;
        const g = groundAt(war.land, h);
        const lane = m.round === 'way' ? Math.min(colOf(h), COLS - 1 - colOf(h)) * 1.2 : 0;
        return (taken.has(hexKey(h)) ? 4 : 1) + (!s.flies && g !== 'plain' && !giant ? 0.5 : 0) + lane;
      }),
      goal,
    );
    const next = path[1];
    if (!next || taken.has(hexKey(next)) || !open(war.land, next, giant, s.flies)) {
      // Blocked: slide past if there is room.
      const side = next && neighbors(m.at).filter((h) => hexDistance(h, next) === 1 && !taken.has(hexKey(h)) && open(war.land, h, giant, s.flies) && hexDistance(h, goal!) <= hexDistance(m.at, goal!));
      if (!side || !side.length) {
        m.stepIn = 0.25;
        continue;
      }
      go(m, side[0]);
      continue;
    }
    go(m, next);
  }
  function go(m: Man, to: Hex) {
    const s = sortOf(m.sort);
    taken.delete(hexKey(m.at));
    m.face = facing(m.at, to);
    m.at = to;
    taken.set(hexKey(to), m);
    m.ran++;
    m.stepIn = s.step * (!s.flies && groundAt(war.land, to) !== 'plain' ? 1.35 : 1);
    if (GIANTS.has(s.kind)) out.push({ t: 'step', at: to });
  }
  const us = strength(war.men, 'us') / war.start.us;
  const foe = strength(war.men, 'foe') / war.start.foe;
  if (foe <= BREAK) war.over = 'won';
  else if (us <= BREAK) war.over = 'lost';
  else if (war.time > 150) war.over = us >= foe ? 'won' : 'lost';
  return out;
}

/** Their general sends signals too, one at a time, and you see each one. */
function foeThinks(war: War, out: Tick[]) {
  const wing = Math.floor(war.rng() * 3);
  const mine = strength(war.men, 'foe', wing);
  if (!mine) return;
  const now = war.orders.foe[wing];
  let next: Order = now;
  if (now === 'hold') next = war.time > 14 ? pick(war.rng, ['charge', 'charge', 'flank'] as const) : now;
  else if (now === 'flank' && war.men.some((m) => m.side === 'foe' && m.wing === wing && m.round === 'behind')) next = 'charge';
  if (next === now) return;
  setOrder(war, 'foe', wing, next);
  out.push({ t: 'order', side: 'foe', wing, order: next });
}
export { DIRECTIONS, hexAdd };

export const ARMY = 12;
export const FOES = [12, 17, 24];
export const FIRST_ARMY: Wings = [['boar', 'moth'], ['beetle', 'crawler'], ['ballista', 'beetle']];
