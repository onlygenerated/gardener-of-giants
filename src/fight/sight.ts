import type { Board, Layout } from '../board/board';
import { hexDistance, hexEquals, hexKey, hexToPixel, hexesInRange, pixelToHex, type Hex, type Point } from '../hex/hex';
import { FIGHT, TRAITS, UNIT_KINDS, type Trait } from './rules';
import { terrainAt, type FightState, type Unit } from './state';

// Sight lines on the hex grid. Geometry works in hex sizes: center to corner is 1, so neighbors sit
// about 1.73 apart. A line is walked in small steps and stops at the first hex whose terrain blocks sight.

const STEP = 0.05;
const NUDGE = 1e-3;

export function center(h: Hex): Point {
  return hexToPixel(h, 1);
}

export function angleBetween(a: Hex, b: Hex): number {
  const pa = center(a);
  const pb = center(b);
  return Math.atan2(pb.y - pa.y, pb.x - pa.x);
}

function blocksSightAt(board: Board, p: Point, from: Hex, ignore?: Hex): boolean {
  const h = pixelToHex(p, 1);
  if (hexEquals(h, from) || (ignore && hexEquals(h, ignore))) return false;
  const t = terrainAt(board, h);
  return !t || t.blocksSight;
}

/** How far a line from the center of `from` along `angle` runs before terrain blocks it (Infinity if never within `maxT`). */
export function blockDistance(board: Board, from: Hex, angle: number, maxT: number, offset: Point = { x: 0, y: 0 }, ignore?: Hex): number {
  const o = center(from);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  for (let t = STEP; t <= maxT; t += STEP) {
    if (blocksSightAt(board, { x: o.x + offset.x + dx * t, y: o.y + offset.y + dy * t }, from, ignore)) return t;
  }
  return Infinity;
}

/**
 * Can a unit at `a` see hex `b`? The line between the two centers must not cross a sight-blocking hex
 * (the end hex itself may be one: you can see a boulder). A line that grazes a corner counts as clear if
 * either side of the corner is clear, so sight is the same in both directions.
 */
export function lineOfSight(board: Board, a: Hex, b: Hex): boolean {
  if (hexEquals(a, b)) return true;
  // A line depends only on which hexes block sight, so boards of one map that agree on that share their lines (engine
  // step 1): drifting pollen or a new board object for the same ground keeps every line worked out so far.
  const layout = board.layout;
  const ia = layout.index(a.q, a.r);
  const ib = layout.index(b.q, b.r);
  if (ia < 0 || ib < 0) return traceSight(board, a, b);
  let bySight = losCache.get(layout);
  if (!bySight) losCache.set(layout, (bySight = new Map()));
  const sightKey = board.sightKey;
  let cache = bySight.get(sightKey);
  if (!cache) {
    // A few ways of seeing per map are kept (vines cut one by one), the oldest dropped first.
    if (bySight.size >= SIGHT_CACHE_KEEP) bySight.delete(bySight.keys().next().value!);
    bySight.set(sightKey, (cache = new Map()));
  }
  const key = ia * layout.size + ib;
  let seen = cache.get(key);
  if (seen === undefined) cache.set(key, (seen = traceSight(board, a, b)));
  return seen;
}

const SIGHT_CACHE_KEEP = 16;
const losCache = new WeakMap<Layout, Map<string, Map<number, boolean>>>();

/** The two sides of a line along `angle`, a hair apart. Sight and shots both count a corner as open if either side is. */
function sides(angle: number): [Point, Point] {
  const x = -Math.sin(angle) * NUDGE;
  const y = Math.cos(angle) * NUDGE;
  return [{ x, y }, { x: -x, y: -y }];
}

function traceSight(board: Board, a: Hex, b: Hex): boolean {
  const pa = center(a);
  const pb = center(b);
  const len = Math.hypot(pb.x - pa.x, pb.y - pa.y);
  const ang = Math.atan2(pb.y - pa.y, pb.x - pa.x);
  const clear = (off: Point) => {
    const o = { x: pa.x + off.x, y: pa.y + off.y };
    for (let t = STEP; t < len; t += STEP) {
      const p = { x: o.x + Math.cos(ang) * t, y: o.y + Math.sin(ang) * t };
      const h = pixelToHex(p, 1);
      // The end hex never hides itself: you can see a boulder.
      if (hexEquals(h, a) || hexEquals(h, b)) continue;
      const tr = terrainAt(board, h);
      if (!tr || tr.blocksSight) return false;
    }
    return true;
  };
  return sides(ang).some(clear);
}

export const DUNGEON_SIGHT = 8;
const lighting = new WeakMap<Board, Map<number, readonly string[]>>();

// Explore outward through lit neighbors. Include the first wall, but never expand from it.
// Reuse the same center-to-center sight test as combat, including its corner rule.
export function lightFrom(board: Board, from: Hex): readonly string[] {
  const { layout } = board;
  const start = layout.index(from.q, from.r);
  if (start < 0) return [];
  let byOrigin = lighting.get(board);
  if (!byOrigin) lighting.set(board, (byOrigin = new Map()));
  const cached = byOrigin.get(start);
  if (cached) return cached;
  const visited = new Uint8Array(layout.size);
  const queue = [start];
  visited[start] = 1;
  const lit: string[] = [];
  for (let i = 0; i < queue.length; i++) {
    const index = queue[i];
    const hex = layout.hexes[index];
    if (hexDistance(from, hex) > DUNGEON_SIGHT) continue;
    if (!lineOfSight(board, from, hex)) continue;
    lit.push(hexKey(hex));
    if (index !== start && terrainAt(board, hex)?.blocksSight) continue;
    for (let d = 0; d < 6; d++) {
      const n = layout.neighbors[index * 6 + d];
      if (n < 0 || visited[n]) continue;
      visited[n] = 1;
      queue.push(n);
    }
  }
  byOrigin.set(start, lit);
  return lit;
}

/** Hexes a unit sees: within its sight range and with a clear sight line. */
export function visibleFrom(board: Board, from: Hex, range: number): Hex[] {
  return hexesInRange(from, range).filter((h) => terrainAt(board, h) && lineOfSight(board, from, h));
}

/** Keys of every hex the living heroes see right now. This is the player's view; the rest is fog. */
export function squadVision(s: FightState): Set<string> {
  if (s.fog === false) return allHexes(s.board);
  return visionOf(s.board, s.units.filter((u) => u.alive && u.side === 'hero'));
}

/** Every hex of the board, for a fight with no fog. */
export function allHexes(board: Board): Set<string> {
  return new Set(board.cells.map((c) => hexKey(c.hex)));
}

/** Keys of every hex these units see. The replay uses it with positions mid-round. `cap` limits everyone's sight range (a foggy battle room). */
export function visionOf(board: Board, viewers: { hex: Hex; kind: Unit['kind']; traits?: Trait[] }[]): Set<string> {
  const out = new Set<string>();
  for (const u of viewers) for (const h of visibleFrom(board, u.hex, sightOf(u))) out.add(hexKey(h));
  return out;
}

/** How far a unit sees: its kind's sight, and farther with Keen Eye (the traits hook). */
export function sightOf(u: { kind: Unit['kind']; traits?: Trait[] }): number {
  return UNIT_KINDS[u.kind].sight + (u.traits?.includes('keenEye') ? TRAITS.keenEyeSight : 0);
}

/**
 * True when a creature that hides stands where only a hero next to it can see it: on terrain that hides, with
 * no hero on a neighboring hex, and not yet given away by striking this round. Creatures that do not hide are never concealed.
 */
export function isConcealed(board: Board, kind: Unit['kind'], at: Hex, exposed: boolean, heroHexes: Hex[]): boolean {
  if (!UNIT_KINDS[kind].hides || exposed) return false;
  if (!terrainAt(board, at)?.hides) return false;
  return !heroHexes.some((h) => hexDistance(h, at) <= 1);
}

/** The squad can see this foe now: its hex is in sight and it is not hiding. Heroes are always seen. */
export function unitSpotted(s: FightState, u: Unit, vision: Set<string> = squadVision(s)): boolean {
  if (u.side === 'hero') return true;
  if (!vision.has(hexKey(u.hex))) return false;
  const heroes = s.units.filter((v) => v.alive && v.side === 'hero').map((v) => v.hex);
  return !isConcealed(s.board, u.kind, u.hex, !!u.exposed, heroes);
}

/** Adds what the heroes see now to what they have seen before. */
export function updateExplored(s: FightState): void {
  const seen = new Set(s.explored);
  for (const k of squadVision(s)) seen.add(k);
  s.explored = [...seen];
}

export interface ShotHit {
  unit: Unit;
  /** Distance along the line, in hex sizes. */
  t: number;
}

/**
 * The first foe of `shooter` that a shot along `angle` passes through, or null. Allies are passed through
 * (no friendly fire), terrain that blocks sight stops the shot, and nothing beyond `range` hexes is hit.
 * A corner is grazed the same way as for sight, so a shot aimed at a hex in `lineOfSight` is never stopped by terrain.
 * Also returns how far the line runs, for drawing it.
 */
export function castShot(s: FightState, shooter: Unit, angle: number, range: number): { hit: ShotHit | null; length: number } {
  const o = center(shooter.hex);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const maxT = range * Math.sqrt(3) + 1;
  // The shot runs as far as the clearer of its two sides.
  const reach = (ignore?: Hex) => Math.max(...sides(angle).map((off) => blockDistance(s.board, shooter.hex, angle, maxT, off, ignore)));
  const wall = reach();
  let hit: ShotHit | null = null;
  for (const u of s.units) {
    if (!u.alive || u.side === shooter.side) continue;
    const c = center(u.hex);
    const vx = c.x - o.x;
    const vy = c.y - o.y;
    const t = vx * dx + vy * dy;
    if (t <= 0) continue;
    if (Math.abs(vx * dy - vy * dx) > FIGHT.unitRadius) continue;
    if (hexDistance(shooter.hex, u.hex) > range) continue;
    // A unit standing in vines is not hidden from a shot by its own hex, the same way a boulder can be seen.
    if (t >= wall && t >= reach(u.hex)) continue;
    if (!hit || t < hit.t) hit = { unit: u, t };
  }
  return { hit, length: hit ? hit.t : Math.min(wall, maxT) };
}
