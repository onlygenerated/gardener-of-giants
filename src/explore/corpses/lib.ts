// Small shared pieces: a seeded random, flat-top hexes, and color mixing. Nothing here knows about any one approach.

export interface Rng {
  (): number;
  int(lo: number, hi: number): number;
  pick<T>(list: readonly T[]): T;
  shuffle<T>(list: readonly T[]): T[];
}

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng = next as Rng;
  rng.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  rng.pick = (list) => list[Math.floor(next() * list.length)]!;
  rng.shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  };
  return rng;
}

export const newSeed = () => Math.floor(Math.random() * 1e9);

// Hexes are axial (q, r), flat-top.
export interface Hex {
  q: number;
  r: number;
}
export const key = (h: Hex) => `${h.q},${h.r}`;
export const same = (a: Hex, b: Hex) => a.q === b.q && a.r === b.r;
/** The six ways out of a hex, clockwise from straight up. */
export const DIRS: readonly Hex[] = [
  { q: 0, r: -1 },
  { q: 1, r: -1 },
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
];
export const add = (a: Hex, b: Hex): Hex => ({ q: a.q + b.q, r: a.r + b.r });
export const around = (h: Hex) => DIRS.map((d) => add(h, d));
export const dist = (a: Hex, b: Hex) =>
  (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;

export const HEX = 28;
export const toXY = (h: Hex, size = HEX) => ({ x: size * 1.5 * h.q, y: size * Math.sqrt(3) * (h.r + h.q / 2) });
export function toHex(x: number, y: number, size = HEX): Hex {
  const q = x / (size * 1.5);
  const r = y / (size * Math.sqrt(3)) - q / 2;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(-q - r);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs + q + r);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq + 0, r: rr + 0 };
}
export function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    ctx.lineTo(x + size * Math.cos(a), y + size * Math.sin(a));
  }
  ctx.closePath();
}

/** Every hex reachable in at most `max` steps, with how far it is and the way back. */
export function flood(from: Hex, max: number, open: (h: Hex) => boolean) {
  const seen = new Map<string, { h: Hex; d: number; from: string | null }>();
  seen.set(key(from), { h: from, d: 0, from: null });
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const h = queue[i]!;
    const d = seen.get(key(h))!.d;
    if (d >= max) continue;
    for (const n of around(h)) {
      if (seen.has(key(n)) || !open(n)) continue;
      seen.set(key(n), { h: n, d: d + 1, from: key(h) });
      queue.push(n);
    }
  }
  return seen;
}
export function wayTo(seen: ReturnType<typeof flood>, to: Hex): Hex[] {
  const out: Hex[] = [];
  let k: string | null = key(to);
  while (k) {
    const at: { h: Hex; from: string | null } | undefined = seen.get(k);
    if (!at) return [];
    out.unshift(at.h);
    k = at.from;
  }
  return out;
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const parse = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export function mix(a: string, b: string, t: number): string {
  const x = parse(a);
  const y = parse(b);
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * clamp(t, 0, 1)).toString(16).padStart(2, '0')).join('')}`;
}
