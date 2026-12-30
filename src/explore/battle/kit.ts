// What all three battles share: the land they are fought on, giants' body parts, and small helpers. No drawing here.
import { DIRECTIONS, hexAdd, hexDistance, hexKey, neighbors, type Hex } from '../../hex/hex';
import { createRng, type Rng } from '../../rng';

export type Ground = 'plain' | 'wood' | 'hill' | 'peak' | 'water' | 'bog';
export type Side = 'us' | 'foe' | 'free';

/** What the land looks like. It changes colors only, not the rules. */
export type Mood = 'meadow' | 'dusk' | 'ember' | 'marsh';
export interface Land {
  mood: Mood;
  cols: number;
  rows: number;
  seed: number;
  cells: Map<string, Ground>;
  list: Hex[];
}

/** Column and row to axial, for a flat-top board that stays a rectangle. */
export const cell = (col: number, row: number): Hex => ({ q: col, r: row - Math.floor(col / 2) });
export const colOf = (h: Hex) => h.q;
export const rowOf = (h: Hex) => h.r + Math.floor(h.q / 2);
export const inLand = (l: Land, h: Hex) => l.cells.has(hexKey(h));
export const groundAt = (l: Land, h: Hex): Ground => l.cells.get(hexKey(h)) ?? 'peak';
/** Nobody but fliers crosses peaks; only giants wade. */
export const open = (l: Land, h: Hex, giant: boolean, flies = false) => {
  const g = l.cells.get(hexKey(h));
  if (!g) return false;
  if (flies) return true;
  return g !== 'peak' && (giant || g !== 'water');
};

export const pick = <T,>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)];

export interface LandPlan {
  cols: number;
  rows: number;
  woods: number;
  hills: number;
  peaks: number;
  water: number;
  bogs: number;
  mood?: Mood;
}

/** A random land. `clear` hexes and everything next to them stay plain, and the land always stays in one piece. */
export function makeLand(seed: number, plan: LandPlan, clear: Hex[]): Land {
  const rng = createRng(seed);
  for (let tries = 0; ; tries++) {
    const cells = new Map<string, Ground>();
    const list: Hex[] = [];
    for (let c = 0; c < plan.cols; c++)
      for (let r = 0; r < plan.rows; r++) {
        const h = cell(c, r);
        list.push(h);
        cells.set(hexKey(h), 'plain');
      }
    const keep = new Set(clear.flatMap((h) => [h, ...neighbors(h)]).map(hexKey));
    const patch = (g: Ground, count: number, size: number) => {
      for (let i = 0; i < count; i++) {
        let h = pick(rng, list);
        for (let j = 0; j < size; j++) {
          if (cells.get(hexKey(h)) === 'plain' && !keep.has(hexKey(h))) cells.set(hexKey(h), g);
          const next = hexAdd(h, pick(rng, DIRECTIONS));
          if (cells.has(hexKey(next))) h = next;
        }
      }
    };
    patch('water', plan.water, 5);
    patch('peak', plan.peaks, 3);
    patch('hill', plan.hills, 3);
    patch('bog', plan.bogs, 3);
    patch('wood', plan.woods, 5);
    const land: Land = { mood: plan.mood ?? 'meadow', cols: plan.cols, rows: plan.rows, seed, cells, list };
    const dry = list.filter((h) => open(land, h, false));
    const seen = flood(dry[0], (h) => open(land, h, false));
    if (seen.size > dry.length * 0.97 && clear.every((h) => seen.has(hexKey(h)))) return land;
    if (tries > 60) {
      for (const [k, g] of cells) if (g === 'peak' || g === 'water') cells.set(k, 'hill');
      return land;
    }
  }
}

function flood(from: Hex, ok: (h: Hex) => boolean): Set<string> {
  const seen = new Set([hexKey(from)]);
  const line = [from];
  while (line.length) for (const n of neighbors(line.pop()!)) if (!seen.has(hexKey(n)) && ok(n)) seen.add(hexKey(n)), line.push(n);
  return seen;
}

/** Cheapest way from one hex to every other, with the step that led there. `cost` returns Infinity where nothing passes. */
export function reach(from: Hex, limit: number, cost: (to: Hex, from: Hex) => number): Map<string, { at: Hex; cost: number; prev: Hex | null }> {
  const out = new Map<string, { at: Hex; cost: number; prev: Hex | null }>([[hexKey(from), { at: from, cost: 0, prev: null }]]);
  const queue: Hex[] = [from];
  while (queue.length) {
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (out.get(hexKey(queue[i]))!.cost < out.get(hexKey(queue[best]))!.cost) best = i;
    const h = queue.splice(best, 1)[0];
    const c = out.get(hexKey(h))!.cost;
    for (const n of neighbors(h)) {
      const next = c + cost(n, h);
      if (next > limit || !Number.isFinite(next)) continue;
      const old = out.get(hexKey(n));
      if (old && old.cost <= next) continue;
      out.set(hexKey(n), { at: n, cost: next, prev: h });
      queue.push(n);
    }
  }
  return out;
}

export function pathTo(map: ReturnType<typeof reach>, to: Hex): Hex[] {
  const out: Hex[] = [];
  for (let h: Hex | null = to; h; ) {
    out.unshift(h);
    h = map.get(hexKey(h))?.prev ?? null;
  }
  return out;
}

/** The direction from one hex toward another, 0 to 5. */
export function facing(from: Hex, to: Hex): number {
  let best = 0;
  let far = Infinity;
  DIRECTIONS.forEach((d, i) => {
    const n = hexAdd(from, d);
    // A small nudge by straight-line distance settles ties between two equal directions.
    const dx = 1.5 * (to.q - n.q);
    const dy = Math.sqrt(3) * (to.r - n.r + (to.q - n.q) / 2);
    const s = hexDistance(n, to) + Math.hypot(dx, dy) * 0.1;
    if (s < far) (far = s), (best = i);
  });
  return best;
}

export type PartId = 'head' | 'arms' | 'legs' | 'back' | 'harness';
export interface Part {
  hp: number;
  max: number;
}
export type Parts = Record<PartId, Part>;
export const PART_NAME: Record<PartId, string> = { head: 'Head', arms: 'Arms', legs: 'Legs', back: 'Back', harness: 'Silk harness' };
export const makeParts = (head: number, arms: number, legs: number, back: number, harness: number): Parts => ({
  head: { hp: head, max: head },
  arms: { hp: arms, max: arms },
  legs: { hp: legs, max: legs },
  back: { hp: back, max: back },
  harness: { hp: harness, max: harness },
});
export const brokenParts = (p: Parts): PartId[] => (Object.keys(p) as PartId[]).filter((k) => p[k].max > 0 && p[k].hp <= 0);
/** A giant falls once three of its head, arms, legs and back are broken. */
export const fallen = (p: Parts) => brokenParts(p).filter((k) => k !== 'harness').length >= 3;

export const clone = <T,>(v: T): T => structuredClone(v);
export { DIRECTIONS, hexAdd, hexDistance, hexKey, neighbors, createRng };
export type { Hex, Rng };
