import { VALLEYS, valleyOf } from './valleys';
import { createRng, type Rng } from '../../rng';

// The small overland both approaches play on: 9 by 10 flat-top hexes, a camp near the bottom, and a living giant that
// sweeps from side to side on its way down to it. Plain data with no drawing.

export const COLS = 9;
export const ROWS = 10;
export const SIZE = 30;

export type Ground = 'meadow' | 'wood' | 'reeds' | 'rock' | 'water' | 'moor';

export interface Land {
  ground: Ground[];
  camp: number;
  /** The hexes the giant walks, one a day. The last one is beside camp. */
  path: number[];
}

export const at = (c: number, r: number) => r * COLS + c;
export const colOf = (h: number) => h % COLS;
export const rowOf = (h: number) => Math.floor(h / COLS);

const cube = (h: number) => {
  const q = colOf(h);
  const r = rowOf(h) - (q - (q & 1)) / 2;
  return { q, r, s: -q - r };
};

export function dist(a: number, b: number): number {
  const x = cube(a);
  const y = cube(b);
  return Math.max(Math.abs(x.q - y.q), Math.abs(x.r - y.r), Math.abs(x.s - y.s));
}

export const ALL = Array.from({ length: COLS * ROWS }, (_, i) => i);
const near = ALL.map((a) => ALL.filter((b) => dist(a, b) === 1));
export const nextTo = (h: number) => near[h];

/** Where a hex's middle is drawn. */
export function spot(h: number): { x: number; y: number } {
  const c = colOf(h);
  return {
    x: SIZE + c * SIZE * 1.5,
    y: (SIZE * Math.sqrt(3)) / 2 + (rowOf(h) + (c & 1 ? 0.5 : 0)) * SIZE * Math.sqrt(3),
  };
}
export const WIDTH = SIZE * (COLS * 1.5 + 0.5);
export const HEIGHT = SIZE * Math.sqrt(3) * (ROWS + 0.5);

/** The hexes walked from a to b, without a. */
export function walk(a: number, b: number): number[] {
  const out: number[] = [];
  let now = a;
  const goal = spot(b);
  while (now !== b) {
    const closer = near[now].filter((n) => dist(n, b) < dist(now, b));
    closer.sort((m, n) => {
      const p = spot(m);
      const q = spot(n);
      return Math.hypot(p.x - goal.x, p.y - goal.y) - Math.hypot(q.x - goal.x, q.y - goal.y);
    });
    now = closer[0];
    out.push(now);
  }
  return out;
}

/** Two hexes a day, unless the land is kinder. Anything next door still takes the day. */
export const daysTo = (a: number, b: number, speed = 2) => Math.max(1, Math.ceil(dist(a, b) / speed));

export const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)];
export function shuffled<T>(rng: Rng, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function makeLand(seed: number): Land {
  const rng = createRng(seed * 7919 + 13);
  const camp = at(3 + Math.floor(rng() * 3), 8);
  // Ground grows in patches from a few seeds of each kind.
  const kinds: Ground[] = VALLEYS[valleyOf(seed)].ground;
  const cores = kinds.map((kind) => ({ kind, h: Math.floor(rng() * ALL.length), pull: 0.7 + rng() * 0.6 }));
  const ground = ALL.map((h) => {
    const best = cores.reduce((a, b) => (dist(h, a.h) * a.pull <= dist(h, b.h) * b.pull ? a : b));
    return rng() < 0.12 ? ('meadow' as Ground) : best.kind;
  });
  ground[camp] = 'meadow';
  const flip = rng() < 0.5;
  const side = (c: number) => (flip ? COLS - 1 - c : c);
  const stops = [
    at(side(0), 0),
    at(side(6 + Math.floor(rng() * 3)), 1 + Math.floor(rng() * 2)),
    at(side(Math.floor(rng() * 2)), 3 + Math.floor(rng() * 2)),
    at(side(6 + Math.floor(rng() * 2)), 5 + Math.floor(rng() * 2)),
  ];
  const last = near[camp].reduce((a, b) => (dist(a, stops[3]) <= dist(b, stops[3]) ? a : b));
  stops.push(last);
  const path = [stops[0]];
  for (const s of stops.slice(1)) path.push(...walk(path[path.length - 1], s));
  return { ground, camp, path: path.filter((h) => h !== camp) };
}

/** Finds a free hex about this far from camp, not crowding the others. */
export function findSpot(rng: Rng, land: Land, taken: number[], from: number, to: number): number {
  for (let gap = 2; gap >= 1; gap--) {
    const free = ALL.filter((h) => {
      const d = dist(h, land.camp);
      return d >= from && d <= to && h !== land.path[0] && taken.every((t) => dist(t, h) >= gap);
    });
    if (free.length) return pick(rng, free);
  }
  return pick(rng, ALL.filter((h) => h !== land.camp && !taken.includes(h)));
}

export function compass(from: number, to: number): string {
  const a = spot(from);
  const b = spot(to);
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'][(Math.round(deg / 45) + 8) % 8];
}
