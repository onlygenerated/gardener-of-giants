import type { Rng } from '../../rng';
import { alpha, shade } from './color';

// Shapes both styles share. Everything is drawn in units of one hex size, so 1 is center to corner.

export type Ctx = CanvasRenderingContext2D;
export type P2 = readonly [number, number];
export const TAU = Math.PI * 2;

export function poly(g: Ctx, pts: readonly P2[], close = true): void {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (close) g.closePath();
}

/** A closed curve through the middle of each side, so the points pull it into a soft shape. */
export function soft(g: Ctx, pts: readonly P2[]): void {
  g.beginPath();
  const n = pts.length;
  const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const first = mid(pts[n - 1]!, pts[0]!);
  g.moveTo(first[0], first[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i]!, pts[(i + 1) % n]!);
    g.quadraticCurveTo(pts[i]![0], pts[i]![1], m[0], m[1]);
  }
  g.closePath();
}

export function ringPoints(n: number, r: (i: number, a: number) => number, cx = 0, cy = 0, squash = 1, turn = 0): P2[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU + turn;
    const d = r(i, a);
    return [cx + Math.cos(a) * d, cy + Math.sin(a) * d * squash] as const;
  });
}

export function dot(g: Ctx, x: number, y: number, r: number, fill: string, squash = 1): void {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, r, r * squash, 0, 0, TAU);
  g.fill();
}

export function line(g: Ctx, pts: readonly P2[], color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  poly(g, pts, false);
  g.stroke();
}

/** A pointed leaf from the origin of the given point, along an angle. */
export function leafPath(g: Ctx, x: number, y: number, a: number, len: number, wide: number, bend = 0): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const px = (u: number, v: number): P2 => [x + c * u - s * v, y + s * u + c * v];
  const tip = px(len, bend);
  const l1 = px(len * 0.25, -wide);
  const l2 = px(len * 0.75, -wide * 0.8 + bend * 0.6);
  const r1 = px(len * 0.25, wide);
  const r2 = px(len * 0.75, wide * 0.8 + bend * 0.6);
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(l1[0], l1[1], l2[0], l2[1], tip[0], tip[1]);
  g.bezierCurveTo(r2[0], r2[1], r1[0], r1[1], x, y);
  g.closePath();
}

export function leaf(g: Ctx, x: number, y: number, a: number, len: number, wide: number, fill: string, bend = 0): void {
  leafPath(g, x, y, a, len, wide, bend);
  g.fillStyle = fill;
  g.fill();
}

/** A square spiral, the stepped fret. Fits a box of side s around the point. */
export function fret(g: Ctx, x: number, y: number, s: number, color: string, flip = false): void {
  const u = s / 5;
  const f = flip ? -1 : 1;
  const p = (a: number, b: number): P2 => [x + f * (a - 2.5) * u, y + (b - 2.5) * u];
  g.strokeStyle = color;
  g.lineWidth = u * 0.95;
  g.lineJoin = 'miter';
  g.lineCap = 'butt';
  poly(g, [p(0, 5), p(0, 0.5), p(4.5, 0.5), p(4.5, 4.5), p(1.9, 4.5), p(1.9, 2.4), p(3.2, 2.4)], false);
  g.stroke();
}

/** Steps up and down, for bands and rims. */
export function steps(g: Ctx, x: number, y: number, s: number, color: string): void {
  const u = s / 6;
  g.fillStyle = color;
  poly(g, [[-3, 1.5], [-3, 0.5], [-2, 0.5], [-2, -0.5], [-1, -0.5], [-1, -1.5], [1, -1.5], [1, -0.5], [2, -0.5], [2, 0.5], [3, 0.5], [3, 1.5]].map(([a, b]) => [x + a! * u, y + b! * u] as const));
  g.fill();
}

export function rings(g: Ctx, x: number, y: number, r: number, color: string, n = 2): void {
  g.strokeStyle = color;
  g.lineWidth = (r / n) * 0.42;
  for (let i = 1; i <= n; i++) {
    g.beginPath();
    g.arc(x, y, (r * i) / n - g.lineWidth / 2, 0, TAU);
    g.stroke();
  }
}

export function eye(g: Ctx, x: number, y: number, s: number, light: string, dark: string): void {
  g.fillStyle = light;
  g.beginPath();
  g.moveTo(x - s, y);
  g.quadraticCurveTo(x, y - s * 0.95, x + s, y);
  g.quadraticCurveTo(x, y + s * 0.75, x - s, y);
  g.fill();
  dot(g, x, y - s * 0.05, s * 0.42, dark);
  dot(g, x - s * 0.12, y - s * 0.18, s * 0.13, light);
}

/** A face in profile, built from blocks, facing left. */
export function face(g: Ctx, x: number, y: number, s: number, light: string, dark: string): void {
  const p = (a: number, b: number): P2 => [x + a * s, y + b * s];
  g.fillStyle = light;
  poly(g, [p(-0.3, -0.9), p(0.7, -0.9), p(0.7, 0.8), p(-0.35, 0.8), p(-0.35, 0.55), p(-0.6, 0.5), p(-0.5, 0.32), p(-0.66, 0.22), p(-0.5, 0.05), p(-0.88, 0), p(-0.5, -0.45), p(-0.5, -0.7)]);
  g.fill();
  eye(g, x - 0.08 * s, y - 0.3 * s, 0.26 * s, '#ffffff', dark);
  g.strokeStyle = dark;
  g.lineWidth = s * 0.09;
  poly(g, [p(-0.5, 0.36), p(-0.12, 0.36)], false);
  g.stroke();
  fret(g, x + 0.4 * s, y + 0.18 * s, s * 0.5, dark);
  g.fillStyle = dark;
  g.fillRect(x + 0.18 * s, y - 0.75 * s, 0.4 * s, 0.13 * s);
}

/** The mark that fits this wildness: none, a ring, a fret, then a face. */
export function mark(g: Ctx, x: number, y: number, s: number, w: number, light: string, dark: string): void {
  if (w < 0.13) return;
  if (w < 0.38) rings(g, x, y, s * 0.55, alpha(light, 0.8), 2);
  else if (w < 0.7) fret(g, x, y, s * 1.15, light);
  else face(g, x, y, s * 0.8, light, dark);
}

export function lit(g: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, up: number, down: number): CanvasGradient {
  const f = g.createLinearGradient(x0, y0, x1, y1);
  f.addColorStop(0, shade(color, up));
  f.addColorStop(0.5, color);
  f.addColorStop(1, shade(color, -down));
  return f;
}

export function groundShadow(g: Ctx, x: number, y: number, rx: number, ry: number, color: string, a: number): void {
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const f = g.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
  f.addColorStop(0, alpha(color, a));
  f.addColorStop(0.65, alpha(color, a * 0.6));
  f.addColorStop(1, alpha(color, 0));
  g.fillStyle = f;
  g.beginPath();
  g.arc(0, 0, rx, 0, TAU);
  g.fill();
  g.restore();
}

export const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
export const span = (rng: Rng, a: number, b: number) => a + rng() * (b - a);
