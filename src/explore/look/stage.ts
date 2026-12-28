import { createRng, type Rng } from '../../rng';
import { alpha, mix, shade } from './color';
import { TILT } from './guide';
import { TAU, dot, eye, face, fret, groundShadow, leafPath, line, poly, ringPoints, soft, span, steps, type Ctx, type P2 } from './kit';
import * as paper from './paper';
import { bloom, disc, hexPts, leafPair, plate, rosette, sheet, slits, spiral } from './paper';
import type { Pal, PlaceId } from './places';

// Style C, the paper stage: paper cut's colors and sheets, seen in the field guide's view, like an open pop-up book.
// Tall things are sheets standing one behind another. Low things are sheets piled on the ground.
// Every drawing has its foot at 0, 0 and grows toward negative y.

function at(g: Ctx, x: number, y: number, s: number, draw: () => void, squash = 1): void {
  g.save();
  g.translate(x, y);
  g.scale(s, s * squash);
  draw();
  g.restore();
}

/** Lays a straight-down paper drawing on the tilted ground. */
const lay = (g: Ctx, draw: () => void, s = 1, x = 0, y = 0) => at(g, x, y, s, draw, TILT);

/** The shadow a standing sheet throws to its lower right. */
function cast(g: Ctx, p: Pal, wide: number, x = 0, y = 0): void {
  groundShadow(g, x + 0.2 * wide, y + 0.12, wide, wide * 0.36, p.shadow, 0.65);
}

/** A standing strip, wider at the foot, with a thin dark side so it reads as card. */
function post(g: Ctx, p: Pal, x: number, y: number, h: number, w: number, fill: string, lean = 0): void {
  poly(g, [[x - w + 0.05, y + 0.02], [x - w * 0.7 + lean + 0.05, y - h], [x + w * 0.7 + lean + 0.05, y - h], [x + w + 0.05, y + 0.02]]);
  g.fillStyle = shade(fill, -0.16);
  g.fill();
  plate(g, p, [[x - w, y], [x - w * 0.7 + lean, y - h], [x + w * 0.7 + lean, y - h], [x + w, y]], fill, 0.05);
}

/** Thick sheets piled flat, each smaller than the one below. Returns the height of the top. */
function pile(g: Ctx, p: Pal, layers: readonly { pts: readonly P2[]; fill: string }[], step: number, round = false): number {
  let y = 0;
  const path = (pts: readonly P2[], up: number) => {
    const flat = pts.map(([a, b]) => [a, b * TILT - up] as const);
    if (round) soft(g, flat);
    else poly(g, flat);
  };
  for (const { pts, fill } of layers) {
    path(pts, y);
    sheet(g, p, shade(fill, -0.15), 0.08, 0);
    for (let d = 0.02; d < step; d += 0.02) {
      path(pts, y + d);
      g.fillStyle = shade(fill, -0.15);
      g.fill();
    }
    y += step;
    path(pts, y);
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = alpha(shade(fill, 0.16), 0.45 + p.w * 0.35);
    g.lineWidth = 0.022;
    g.stroke();
  }
  return y;
}

/** Leaves fanned upward from one point, back ones first. */
function fan(g: Ctx, p: Pal, x: number, y: number, n: number, len: number, wide: number, fill: string, spread = 2.3): void {
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(b - (n - 1) / 2) - Math.abs(a - (n - 1) / 2));
  for (const i of order) {
    const k = n > 1 ? i / (n - 1) - 0.5 : 0;
    leafPair(g, p, x, y, -Math.PI / 2 + k * spread, len * (1 - Math.abs(k) * 0.35), wide, shade(fill, i % 2 ? 0.04 : -0.03), alpha(p.line, 0.45));
  }
}

function bands(g: Ctx, p: Pal, x: number, y: number, h: number, w: number, lean = 0): void {
  for (let i = 0; i < 4; i++) {
    const t = 0.2 + i * 0.2;
    line(g, [[x - w * 0.75 + lean * t, y - h * t], [x + w * 0.75 + lean * t, y - h * t]], p.w > 0.25 ? (i % 2 ? p.accent : p.accent2) : alpha(p.line, 0.45), 0.05);
  }
}

function fruitTree(g: Ctx, p: Pal, rng: Rng): void {
  cast(g, p, 0.72);
  const lean = span(rng, -0.08, 0.08);
  rosette(g, p, lean * 1.8 + 0.12, -1.12, 0.66, 11, shade(p.leaf, -0.17), 0.2, rng(), false, 0.05);
  post(g, p, 0, 0.04, 0.8, 0.13, p.face, lean);
  bands(g, p, 0, 0.04, 0.66, 0.12, lean);
  at(g, lean, -1.06, 0.72, () => paper.tree(g, p, rng));
  fan(g, p, 0.16, 0.1, 3, 0.26, 0.07, shade(p.leaf, 0.02), 1.8);
}

function hedge(g: Ctx, p: Pal, rng: Rng): void {
  cast(g, p, 1);
  for (const [x, y, len, tone] of [[-0.42, -0.22, 0.86, -0.1], [0.44, -0.2, 0.9, -0.08], [0, -0.02, 0.86, -0.01], [-0.58, 0.26, 0.62, 0.05], [0.56, 0.28, 0.62, 0.06]] as const) fan(g, p, x, y, 7, len * span(rng, 0.92, 1.05), 0.15, shade(p.wall, tone), 2.6);
  bloom(g, p, 0.02, -0.42, 0.16, p.accent2);
  bloom(g, p, -0.52, -0.1, 0.11, p.accent2);
}

/** Rock cut in three standing sheets, tall at the back and low in front. */
function rock(g: Ctx, p: Pal, rng: Rng, s: number): void {
  cast(g, p, 0.85 * s);
  const sheetOf = (w: number, h: number, x: number, y: number, fill: string) => {
    const top = Array.from({ length: 6 }, (_, i) => {
      const a = Math.PI - (i / 5) * Math.PI;
      return [x + Math.cos(a) * w * (i === 0 || i === 5 ? 1 : span(rng, 0.82, 1)), y - 0.12 * h - Math.sin(a) * h * span(rng, 0.88, 1.06)] as const;
    });
    plate(g, p, [[x - w * 1.04, y], ...top, [x + w * 1.04, y]], fill, 0.07);
  };
  sheetOf(0.66 * s, 1.05 * s, 0.08 * s, -0.16, shade(p.face, -0.02));
  sheetOf(0.76 * s, 0.76 * s, -0.08 * s, 0.03, mix(p.face, p.wall, 0.5));
  sheetOf(0.6 * s, 0.46 * s, 0.1 * s, 0.22, p.wall);
  if (p.w > 0.6) face(g, -0.22 * s, -0.46 * s, 0.24 * s, p.accent, p.ink);
  spiral(g, 0.14 * s, 0, 0.17 * s, p.w > 0.2 ? p.accent : alpha(p.ink, 0.45));
  fan(g, p, -0.56 * s, 0.24, 3, 0.34 * s, 0.08, p.leaf, 1.7);
}

function willow(g: Ctx, p: Pal, rng: Rng): void {
  cast(g, p, 0.8);
  post(g, p, 0, 0.05, 1.2, 0.14, p.face, 0.04);
  for (let row = 0; row < 2; row++) {
    rosette(g, p, 0, -1.22 + row * 0.12, 0.6 - row * 0.14, 9, shade(p.leaf, row * 0.07 - 0.08), 0.2, rng());
    for (let i = 0; i < 9; i++) {
      const x = (-0.72 + i * 0.18) * (1 - row * 0.2);
      leafPath(g, x, -1.18 + Math.abs(x) * 0.42 + row * 0.08, Math.PI / 2, span(rng, 0.6, 0.98), 0.075);
      sheet(g, p, shade(i % 4 === 1 && p.w > 0.4 ? p.accent2 : p.leaf, row * 0.08 - 0.05), 0.045);
    }
  }
}

function trunks(g: Ctx, p: Pal, rng: Rng): void {
  cast(g, p, 1);
  for (const [x, y, h] of [[-0.62, -0.24, 1.34], [0.02, -0.28, 1.5], [0.64, -0.2, 1.3], [-0.32, 0.1, 1.24], [0.34, 0.14, 1.16]] as const) {
    const tall = h * span(rng, 0.88, 1.05);
    const lean = span(rng, -0.06, 0.06);
    const tone = (y + 0.1) * 0.2;
    post(g, p, x, y, tall, 0.1, shade(p.face, tone));
    bands(g, p, x, y, tall * 0.85, 0.095);
    const r = span(rng, 0.36, 0.44);
    rosette(g, p, x + lean, y - tall, r, 9, shade(p.wall, tone), 0.45, rng(), true, 0.06);
    rosette(g, p, x + lean, y - tall, r * 0.62, 8, shade(p.leaf, tone + 0.03), 0.45, rng(), true, 0.04);
    disc(g, p, x + lean, y - tall, r * 0.22, p.accent, 0.03);
  }
  fan(g, p, -0.05, 0.36, 5, 0.34, 0.08, p.leaf, 2.4);
}

function reedBed(g: Ctx, p: Pal, rng: Rng): void {
  cast(g, p, 0.95);
  for (let row = 0; row < 3; row++) {
    const y = -0.28 + row * 0.27;
    for (let i = 0; i < 7; i++) {
      const x = -0.74 + i * 0.245 + span(rng, -0.05, 0.05);
      const h = span(rng, 0.8, 1.25) - row * 0.1;
      const a = -Math.PI / 2 + span(rng, -0.17, 0.17);
      leafPath(g, x, y, a, h, 0.075);
      sheet(g, p, shade(row === 1 ? p.wall : p.leaf, row * 0.055 - 0.07), 0.045);
      if ((i + row) % 3 === 0) {
        const tx = x + Math.cos(a) * h;
        const ty = y + Math.sin(a) * h;
        line(g, [[x, y], [tx, ty]], shade(p.wall, 0.05), 0.03);
        plate(g, p, [[tx - 0.07, ty + 0.14], [tx - 0.07, ty - 0.2], [tx, ty - 0.27], [tx + 0.07, ty - 0.2], [tx + 0.07, ty + 0.14]], p.accent, 0.04);
        line(g, [[tx, ty + 0.06], [tx, ty - 0.14]], alpha(p.accent2, p.w > 0.3 ? 0.95 : 0.5), 0.028);
      }
    }
  }
}

function stonePile(g: Ctx, p: Pal, rng: Rng, n: number, s = 1): void {
  groundShadow(g, 0.12, 0.1, 1.12 * s, 0.8 * s, p.shadow, 0.5);
  const tones = [shade(p.face, -0.02), mix(p.accent, p.wall, Math.max(0, 0.35 - p.w)), p.wall, shade(p.face, 0.04), mix(p.accent2, p.wall, 0.25), shade(p.wall, 0.04)];
  const drift = span(rng, -0.03, 0.03);
  const layers = Array.from({ length: n }, (_, i) => ({ pts: hexPts((0.98 - i * 0.1) * s, drift * i, 0), fill: i === n - 1 ? shade(p.wall, 0.03) : tones[i % tones.length]! }));
  const top = pile(g, p, layers, 0.14 * s);
  at(g, drift * n, -top, s, () => {
    if (p.w > 0.6) face(g, 0, 0, 0.24, p.accent, p.ink);
    else if (p.w > 0.2) fret(g, 0, 0, 0.32, p.face);
    else for (let i = 0; i < 3; i++) line(g, [[-0.2 + i * 0.16, 0.08], [-0.14 + i * 0.16, -0.08]], alpha(p.face, 0.7), 0.025);
  }, TILT);
}

/** One stepped front, like the side of a small temple. */
function steppedFront(x: number, y: number, w: number, h: number, n: number): P2[] {
  const left: P2[] = [];
  for (let i = 0; i < n; i++) {
    const hw = w * (1 - (i / n) * 0.62);
    left.push([-hw, (-h * i) / n], [-hw, (-h * (i + 1)) / n]);
  }
  return [...left, ...left.map(([a, b]) => [-a, b] as const).reverse()].map(([a, b]) => [x + a, y + b] as const);
}

function temple(g: Ctx, p: Pal, rng: Rng, v: number): void {
  cast(g, p, 1);
  const h = [1.25, 0.95, 1.45][v % 3]!;
  plate(g, p, steppedFront(0.06, -0.3, 0.9, h, 4), shade(p.face, -0.03), 0.07);
  plate(g, p, steppedFront(-0.02, 0, 0.92, h * 0.76, 3), p.wall, 0.08);
  for (let i = 0; i < 5; i++) fret(g, -0.62 + i * 0.3, -h * 0.13, 0.19, p.w > 0.15 ? (i % 2 ? p.accent2 : p.accent) : p.face, i % 2 === 1);
  if (p.w > 0.6) eye(g, -0.02, -h * 0.48, 0.17, p.line, p.ink);
  else plate(g, p, [[-0.14, -h * 0.3], [-0.14, -h * 0.56], [0.1, -h * 0.56], [0.1, -h * 0.3]], p.ink, 0);
  plate(g, p, steppedFront(v % 2 ? 0.36 : -0.38, 0.3, 0.5, 0.34, 2), mix(p.wall, p.accent2, p.w > 0.3 ? 0.55 : 0.15), 0.06);
  fan(g, p, v % 2 ? -0.6 : 0.62, 0.34, 4, 0.42 * span(rng, 0.9, 1.1), 0.1, p.leaf, 2);
}

function pools(g: Ctx, p: Pal, rng: Rng, n: number, s = 1): void {
  groundShadow(g, 0.12, 0.1, 1.15 * s, 0.82 * s, p.shadow, 0.45);
  const seeds = Array.from({ length: 12 }, () => span(rng, 0.94, 1.06));
  const ring = (r: number, k: number) => ringPoints(12, (i) => r * s * (i % 2 ? 1.05 : 0.93) * seeds[(i + k) % 12]!);
  const layers = Array.from({ length: n }, (_, i) => ({ pts: ring(1.02 - i * (0.5 / n), i), fill: i % 2 ? p.wall : mix(p.face, p.wall, (i / n) * 0.6) }));
  layers.push({ pts: ring(0.5, 1), fill: shade(p.wall, 0.05) });
  const top = pile(g, p, layers, 0.15 * s, true);
  // The pool sits in the top sheet; one spill runs down the front.
  leafPath(g, 0.16 * s, -top + 0.2 * s, Math.PI / 2 - 0.08, top * 0.95 + 0.24 * s, 0.13 * s);
  sheet(g, p, p.water, 0.03);
  at(g, 0, -top, s, () => {
    plate(g, p, ringPoints(12, (i) => (i % 2 ? 0.42 : 0.37)), shade(p.water, -0.08), 0, true);
    plate(g, p, ringPoints(12, (i) => (i % 2 ? 0.32 : 0.28)), p.water, 0.02, true);
    if (p.w > 0.4) spiral(g, 0, 0, 0.18, p.accent);
  }, TILT);
}

function web(g: Ctx, p: Pal, rng: Rng): void {
  cast(g, p, 0.85);
  at(g, 0.1, -0.82, 0.62, () => rosette(g, p, 0, 0, 1, 8, alpha(shade(p.face, -0.12), 0.85), 0.5, rng(), true, 0.04));
  post(g, p, -0.62, 0.06, 1.45, 0.085, p.face, 0.16);
  post(g, p, 0.64, 0.02, 1.32, 0.08, shade(p.face, -0.04), -0.14);
  for (const [x, y, a] of [[-0.48, -1.2, -2.4], [-0.52, -0.85, -2.8], [0.52, -1.1, -0.7], [0.56, -0.75, -0.35]] as const) {
    leafPath(g, x, y, a, 0.36, 0.05);
    sheet(g, p, shade(p.face, 0.03), 0.03);
  }
  at(g, 0.02, -0.78, 0.72, () => paper.webTree(g, p, rng));
}

function bobbins(g: Ctx, p: Pal, rng: Rng): void {
  cast(g, p, 0.95);
  for (const [x, y, h] of [[-0.46, -0.22, 1.2], [0.44, -0.26, 1.4], [-0.06, 0.08, 1.45], [0.62, 0.22, 0.85], [-0.64, 0.26, 0.75]] as const) {
    const tall = h * span(rng, 0.9, 1.08);
    const r = 0.17 + tall * 0.06;
    soft(g, [[x - r * 0.6, y + 0.04], [x - r * 1.3, y - tall * 0.32], [x - r * 0.8, y - tall * 0.8], [x, y - tall * 1.12], [x + r * 0.8, y - tall * 0.8], [x + r * 1.3, y - tall * 0.32], [x + r * 0.6, y + 0.04]]);
    sheet(g, p, shade(mix(p.wall, p.face, 0.08), (y - 0.2) * 0.1), 0.07);
    for (let i = 1; i < 7; i++) {
      const yy = y - (tall * i) / 7.4;
      const w = r * (1 - Math.abs(i / 7 - 0.35) * 0.95);
      line(g, [[x - w, yy + 0.04], [x + w, yy - 0.02]], i % 2 ? alpha(p.accent, 0.35 + p.w * 0.6) : alpha(p.face, 0.55), i % 2 ? 0.035 + p.w * 0.03 : 0.022);
    }
  }
}

/** Two sheets of comb standing on edge, cells facing you. */
function combWall(g: Ctx, p: Pal, rng: Rng, tall: number): void {
  cast(g, p, 1);
  const y = -0.52 - tall * 0.5;
  at(g, 0.2, y - 0.24, 0.84, () => {
    plate(g, p, hexPts(1), shade(p.face, -0.12), 0.06);
    slits(g, 0, 0, 0.62, 0.9, 6, alpha(p.wall, 0.45), TAU / 12, 0.05);
  });
  // The stand it is slotted into.
  plate(g, p, [[-0.62, 0.2], [-0.5, -0.12], [0.54, -0.12], [0.66, 0.2]], shade(p.face, -0.06), 0.05);
  at(g, 0, y, 0.86, () => paper.comb(g, p, rng));
  for (let i = 0; i < 3; i++) {
    const x = -0.3 + i * 0.27 + span(rng, -0.05, 0.05);
    leafPath(g, x, y + 0.66, Math.PI / 2, span(rng, 0.24, 0.42), 0.06);
    sheet(g, p, p.water, 0.03);
  }
}

export function wall(g: Ctx, id: PlaceId, p: Pal, v: number, outer: boolean): void {
  const rng = createRng(v * 911 + 23);
  switch (id) {
    case 'orchard':
      return outer ? hedge(g, p, rng) : fruitTree(g, p, rng);
    case 'stream':
      return outer && v % 3 === 1 ? willow(g, p, rng) : rock(g, p, rng, outer ? 1.12 : 1);
    case 'thicket':
      return trunks(g, p, rng);
    case 'reeds':
      return reedBed(g, p, rng);
    case 'quarry':
      return stonePile(g, p, rng, 4 + (v % 3));
    case 'ruins':
      return temple(g, p, rng, v);
    case 'springs':
      return pools(g, p, rng, 3 + (v % 2));
    case 'silk':
      return outer || v % 3 === 2 ? bobbins(g, p, rng) : web(g, p, rng);
    case 'hive':
      return combWall(g, p, rng, 0.35 + (v % 3) * 0.2);
  }
}

function mushroom(g: Ctx, p: Pal, x: number, y: number, s: number): void {
  post(g, p, x, y, 0.4 * s, 0.07 * s, p.bone);
  g.beginPath();
  g.moveTo(x - 0.32 * s, y - 0.36 * s);
  g.quadraticCurveTo(x, y - 0.92 * s, x + 0.32 * s, y - 0.36 * s);
  g.closePath();
  sheet(g, p, p.accent, 0.04);
  for (const [a, b] of [[-0.13, -0.44], [0.02, -0.56], [0.14, -0.43]] as const) dot(g, x + a * s, y + b * s, 0.04 * s, p.line);
}

function flowerOnStem(g: Ctx, p: Pal, x: number, y: number, h: number, r: number, color: string): void {
  line(g, [[x, y], [x, y - h]], shade(p.leaf, -0.05), 0.035);
  leafPair(g, p, x, y - h * 0.25, -0.6, 0.22, 0.06, p.leaf, alpha(p.line, 0.4));
  bloom(g, p, x, y - h, r, color, 7);
}

/** Small things you can walk past. */
export function decor(g: Ctx, id: PlaceId, p: Pal, v: number): void {
  const k = v % 3;
  const flat = () => lay(g, () => paper.decor(g, id, p, v));
  switch (id) {
    case 'orchard':
      for (const [x, y, c] of [[-0.3, 0.12, p.accent], [0.28, 0.2, p.accent2], [0.34, -0.1, p.accent]] as const) disc(g, p, x, y, 0.1, c);
      return fan(g, p, 0, 0.12, 5, 0.42, 0.1, p.leaf);
    case 'stream':
      return k === 1 ? flat() : fan(g, p, 0, 0.16, 7, 0.58, 0.1, p.leaf, 2.6);
    case 'thicket':
      if (k === 0) return fan(g, p, 0, 0.16, 5, 0.52, 0.11, p.leaf);
      mushroom(g, p, -0.24, 0.04, 0.7);
      mushroom(g, p, 0.26, 0.08, 0.62);
      return mushroom(g, p, 0.02, 0.18, 0.95);
    case 'reeds':
      fan(g, p, -0.12, 0.18, 6, 0.62, 0.06, p.wall, 1.5);
      return flowerOnStem(g, p, 0.24, 0.2, 0.34, 0.15, p.accent2);
    case 'quarry':
      return k ? flat() : stonePile(g, p, createRng(v + 1), 3, 0.42);
    case 'ruins':
      if (k === 0) return fan(g, p, 0, 0.16, 6, 0.54, 0.1, p.leaf, 2.5);
      if (k === 1) return flat();
      cast(g, p, 0.36);
      plate(g, p, [[-0.17, 0.1], [-0.17, -0.55], [0.02, -0.64], [0.17, -0.5], [0.17, 0.1]], p.wall, 0.05);
      fret(g, 0, -0.14, 0.23, p.accent);
      return fret(g, 0, -0.4, 0.2, p.accent2, true);
    case 'springs':
      return flat();
    case 'silk':
      cast(g, p, 0.36);
      for (const [x, h] of [[-0.2, 0.5], [0.18, 0.66]] as const) {
        leafPath(g, x, 0.12, -Math.PI / 2, h, 0.17);
        sheet(g, p, p.wall, 0.05);
        for (let i = 1; i < 4; i++) line(g, [[x - 0.07, 0.12 - (h * i) / 4.4], [x + 0.07, 0.1 - (h * i) / 4.4]], p.accent, 0.03);
      }
      return;
    case 'hive':
      if (k) return flat();
      flowerOnStem(g, p, -0.16, 0.14, 0.42, 0.18, p.accent2);
      return flowerOnStem(g, p, 0.2, 0.2, 0.28, 0.13, p.accent);
  }
}

export const float = (g: Ctx, id: PlaceId, p: Pal, v: number) => lay(g, () => paper.float(g, id, p, v));
export const stones = (g: Ctx, p: Pal, v: number) => lay(g, () => paper.stones(g, p, v));
export const wayDown = (g: Ctx, p: Pal) => lay(g, () => paper.wayDown(g, p));
export const wayUp = (g: Ctx, p: Pal) => lay(g, () => paper.wayUp(g, p));

export function find(g: Ctx, id: PlaceId, p: Pal): void {
  // The medallion stands up, so it shows over whatever is in front of it.
  groundShadow(g, 0.08, 0.1, 0.4, 0.16, p.shadow, 0.6);
  at(g, 0, -0.4, 0.92, () => paper.find(g, id, p));
}

/** What waits at the bottom of each place, and what marks it on the map. Drawn about three hexes wide. */
export function heart(g: Ctx, id: PlaceId, p: Pal): void {
  const rng = createRng(41);
  groundShadow(g, 0.2, 0.15, 1.7, 0.9, p.shadow, 0.5);
  lay(g, () => rosette(g, p, 0, 0, 1.55, 24, mix(p.accent, p.ground, p.w > 0.5 ? 0.15 : 0.4), 0.14, 0, true, 0.08), 1, 0, 0.12);
  // A sun of cut paper stands behind every landmark.
  rosette(g, p, 0, -1.45, 1.34, 24, mix(p.accent, p.ground, p.w > 0.5 ? 0 : 0.3), 0.16, 0, true, 0.1);
  rosette(g, p, 0, -1.45, 1.1, 24, p.w > 0.5 ? p.ink : p.line, 0.1, 0.13, false, 0.05);
  switch (id) {
    case 'orchard':
      plate(g, p, [[-0.62, 0.3], [-0.3, -0.1], [-0.26, -1.2], [0.26, -1.2], [0.3, -0.1], [0.64, 0.3], [0.2, 0.2], [0, 0.36], [-0.2, 0.2]], p.face, 0.09);
      at(g, 0, -1.72, 1.08, () => paper.tree(g, p, rng));
      return p.w > 0.2 ? face(g, 0.02, -0.32, 0.28, p.glyph, p.ink) : spiral(g, 0, -0.3, 0.17, p.line);
    case 'stream':
      at(g, -0.72, -0.15, 0.95, () => rock(g, p, rng, 1.1));
      at(g, 0.74, -0.15, 0.95, () => rock(g, p, rng, 1.1));
      at(g, 0, -0.55, 1.35, () => rock(g, p, rng, 1));
      for (let i = 0; i < 5; i++) {
        const x = -0.26 + i * 0.13;
        plate(g, p, [[x - 0.09, -1.55 + Math.abs(i - 2) * 0.09], [x + 0.09, -1.55 + Math.abs(i - 2) * 0.09], [x * 1.5 + 0.12, 0.2], [x * 1.5 - 0.12, 0.2]], [shade(p.water, -0.1), p.water, shade(p.water, 0.14)][i % 3]!, 0.04);
      }
      lay(g, () => [0.62, 0.44, 0.24].forEach((r, i) => rosette(g, p, 0, 0, r, 12, [shade(p.water, -0.1), p.water, p.line][i]!, 0.14, i * 0.2, false, 0.04)), 1, 0, 0.28);
      return p.w > 0.4 ? eye(g, 0, -1.72, 0.22, p.accent, p.ink) : undefined;
    case 'thicket':
      at(g, -0.98, -0.12, 0.85, () => trunks(g, p, rng));
      at(g, 0.98, -0.12, 0.85, () => trunks(g, p, rng));
      plate(g, p, [[-0.74, 0.34], [-0.44, -0.2], [-0.4, -1.8], [0.4, -1.8], [0.46, -0.2], [0.78, 0.34]], p.face, 0.1);
      g.beginPath();
      g.moveTo(-0.24, 0.34);
      g.lineTo(-0.24, -0.1);
      g.quadraticCurveTo(0, -0.7, 0.24, -0.1);
      g.lineTo(0.24, 0.34);
      g.closePath();
      sheet(g, p, p.ink, 0);
      for (let i = 0; i < 3; i++) fret(g, -0.25 + i * 0.25, -0.86, 0.21, i === 1 ? p.accent2 : p.accent);
      if (p.w > 0.5) for (const x of [-0.2, 0.2]) eye(g, x, -1.22, 0.16, p.line, p.ink);
      for (const [x, y, r] of [[-0.6, -1.85, 0.62], [0.6, -1.85, 0.62], [0, -2.1, 0.78]] as const) {
        rosette(g, p, x, y, r, 13, p.wall, 0.4, rng(), true, 0.08);
        rosette(g, p, x, y, r * 0.62, 11, p.leaf, 0.4, rng(), true, 0.05);
      }
      return;
    case 'reeds':
      at(g, -0.66, -0.35, 1.2, () => reedBed(g, p, rng));
      at(g, 0.66, -0.35, 1.2, () => reedBed(g, p, rng));
      for (const [x, y] of [[-0.36, -0.42], [0.36, -0.42], [0, -0.46]] as const) {
        g.beginPath();
        g.ellipse(x, y, 0.24, 0.34, 0, 0, TAU);
        sheet(g, p, p.bone, 0.05);
        steps(g, x, y - 0.06, 0.24, p.accent);
      }
      for (let i = 0; i < 4; i++) {
        const w = 1.02 - i * 0.09;
        const y = -0.28 + i * 0.15;
        soft(g, [[-w * 1.15, y - 0.12], [-w * 0.5, y + 0.06], [w * 0.5, y + 0.06], [w * 1.15, y - 0.12], [w * 0.85, y + 0.24], [0, y + 0.36], [-w * 0.85, y + 0.24]]);
        sheet(g, p, i % 2 ? p.accent : shade(p.face, 0.02), 0.05);
      }
      return;
    case 'quarry':
      at(g, -0.98, 0, 0.8, () => stonePile(g, p, rng, 4));
      at(g, 0.98, 0, 0.8, () => stonePile(g, p, rng, 5));
      plate(g, p, [[-0.7, 0.26], [-0.7, -1.9], [-0.4, -2.3], [0.4, -2.3], [0.7, -1.9], [0.7, 0.26]], p.face, 0.1);
      plate(g, p, [[-0.56, 0.16], [-0.56, -1.82], [-0.32, -2.14], [0.32, -2.14], [0.56, -1.82], [0.56, 0.16]], p.wall, 0.05);
      for (let i = 0; i < 3; i++) fret(g, -0.3 + i * 0.3, -1.78, 0.23, i === 1 ? p.accent2 : p.accent);
      for (const x of [-0.25, 0.25]) p.w > 0.3 ? eye(g, x, -1.25, 0.19, p.line, p.ink) : line(g, [[x - 0.13, -1.25], [x + 0.13, -1.25]], p.ink, 0.07);
      plate(g, p, [[-0.1, -1.2], [0.1, -1.2], [0.17, -0.72], [-0.17, -0.72]], p.accent, 0.05);
      return plate(g, p, [[-0.3, -0.5], [0.3, -0.5], [0.3, -0.32], [-0.3, -0.32]], p.ink, 0);
    case 'ruins':
      plate(g, p, [[-0.62, 0.05], [-0.62, -1.6], [0.62, -1.6], [0.62, 0.05]], p.accent2, 0.05);
      plate(g, p, [[-0.42, 0.05], [-0.42, -1.3], [0.42, -1.3], [0.42, 0.05]], p.line, 0.03);
      for (const x of [-0.92, 0.92]) {
        plate(g, p, [[x - 0.4, 0.26], [x - 0.4, 0.06], [x - 0.28, 0.06], [x - 0.28, -1.6], [x + 0.28, -1.6], [x + 0.28, 0.06], [x + 0.4, 0.06], [x + 0.4, 0.26]], p.wall, 0.09);
        for (let i = 0; i < 4; i++) fret(g, x, -0.18 - i * 0.37, 0.28, i % 2 ? p.accent2 : p.accent, x > 0);
      }
      plate(g, p, steppedFront(0, -1.55, 1.42, 0.95, 3), p.face, 0.1);
      for (let i = 0; i < 7; i++) fret(g, -1.14 + i * 0.38, -1.7, 0.22, i % 2 ? p.accent2 : p.accent);
      return eye(g, 0, -2.08, 0.24, p.line, p.ink);
    case 'springs':
      at(g, -0.92, 0.08, 0.78, () => pools(g, p, rng, 2));
      at(g, 0.94, 0.08, 0.78, () => pools(g, p, rng, 3));
      return at(g, 0, 0.1, 1.15, () => pools(g, p, rng, 8));
    case 'silk':
      post(g, p, -1.1, 0.14, 2.2, 0.13, p.face, 0.24);
      post(g, p, 1.12, 0.1, 2.1, 0.12, p.face, -0.22);
      at(g, 0, -1.42, 1.16, () => paper.webTree(g, p, rng));
      for (let i = 0; i < 4; i++) {
        const y = -0.72 + i * 0.12;
        soft(g, [[-1.05 + i * 0.06, y - 0.28], [-0.6, y + 0.1], [0.6, y + 0.1], [1.05 - i * 0.06, y - 0.28], [0.7, y + 0.42], [0, y + 0.6], [-0.7, y + 0.42]]);
        sheet(g, p, i % 2 ? mix(p.wall, p.accent2, 0.55) : p.wall, 0.05);
      }
      return;
    case 'hive':
      at(g, -1.0, 0, 0.82, () => combWall(g, p, rng, 0.6));
      at(g, 1.0, 0, 0.82, () => combWall(g, p, rng, 0.45));
      for (let i = 0; i < 7; i++) {
        const r = [0.86, 0.92, 0.88, 0.78, 0.64, 0.46, 0.24][i]!;
        const y = 0.02 - i * 0.33;
        plate(g, p, [[-r * 0.94, y + 0.2], [-r, y], [-r * 0.94, y - 0.2], [r * 0.94, y - 0.2], [r, y], [r * 0.94, y + 0.2]], i % 2 ? p.wall : mix(p.wall, p.accent, 0.4), 0.05, true);
      }
      plate(g, p, hexPts(0.36, 0, -0.72), p.ink, 0);
      return p.w > 0.3 ? eye(g, 0, -0.72, 0.26, p.water, p.ink) : disc(g, p, 0, -0.72, 0.13, p.water, 0);
  }
}

export function camp(g: Ctx, p: Pal): void {
  lay(g, () => {
    rosette(g, p, 0, 0, 1.4, 16, p.line, 0.12, 0, true, 0.08);
    disc(g, p, 0, 0, 1.1, '#8a6a48', 0.04);
  });
  for (const [x, y, s, c] of [[-0.52, -0.2, 1, '#d9ac68'], [0.56, -0.24, 0.88, '#b05a3a']] as const) {
    cast(g, p, 0.5 * s, x, y);
    plate(g, p, [[x - 0.4 * s, y - 0.08], [x + 0.12 * s, y - 1.04 * s], [x + 0.6 * s, y - 0.08]], shade(c, -0.14), 0.06);
    plate(g, p, [[x - 0.56 * s, y + 0.06], [x, y - 0.98 * s], [x + 0.54 * s, y + 0.06]], c, 0.06);
    plate(g, p, [[x - 0.17 * s, y + 0.06], [x, y - 0.5 * s], [x + 0.17 * s, y + 0.06]], p.ink, 0);
    for (const d of [-1, 1]) fret(g, x + d * 0.33 * s, y - 0.09 * s, 0.17 * s, p.bone, d > 0);
  }
  rosette(g, p, 0, 0.26, 0.24, 8, '#f08a30', 0.45, 0, true, 0.05);
  rosette(g, p, 0, 0.26, 0.13, 7, '#ffe08a', 0.45, 0.3, true, 0);
}
