import { createRng, type Rng } from '../../rng';
import { alpha, mix, shade } from './color';
import { TAU, dot, eye, face, fret, leafPath, line, poly, ringPoints, soft, span, steps, type Ctx, type P2 } from './kit';
import type { Pal, PlaceId } from './places';

// Style B, paper cut: straight down, everything is stacked sheets of colored paper with a shadow under each sheet.
// Every drawing is centered on 0, 0.

/** Fills the current path as one sheet: shadow below, thin lit edge on top. */
export function sheet(g: Ctx, p: Pal, fill: string, lift = 0.06, edge = 0.3): void {
  const k = g.getTransform().a;
  g.save();
  g.shadowColor = alpha(p.shadow, p.w > 0.6 ? 0.9 : 0.5);
  g.shadowBlur = lift * k * 1.4;
  g.shadowOffsetX = lift * k * 0.5;
  g.shadowOffsetY = lift * k;
  g.fillStyle = fill;
  g.fill();
  g.restore();
  if (edge > 0) {
    g.strokeStyle = alpha(shade(fill, 0.16), edge + p.w * 0.35);
    g.lineWidth = 0.02;
    g.stroke();
  }
}

/** A round sheet with a cut edge: n petals, pointed or scalloped. */
export function rosette(g: Ctx, p: Pal, x: number, y: number, r: number, n: number, fill: string, cut = 0.25, turn = 0, pointed = false, lift = 0.06): void {
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU + turn;
    const a1 = ((i + 1) / n) * TAU + turn;
    const am = (a0 + a1) / 2;
    const inner = r * (1 - cut);
    if (i === 0) g.moveTo(x + Math.cos(a0) * inner, y + Math.sin(a0) * inner);
    const tip: P2 = [x + Math.cos(am) * r, y + Math.sin(am) * r];
    const end: P2 = [x + Math.cos(a1) * inner, y + Math.sin(a1) * inner];
    if (pointed) {
      g.lineTo(tip[0], tip[1]);
      g.lineTo(end[0], end[1]);
    } else {
      const b = r * 1.12;
      g.bezierCurveTo(x + Math.cos(a0 + 0.08) * b, y + Math.sin(a0 + 0.08) * b, x + Math.cos(a1 - 0.08) * b, y + Math.sin(a1 - 0.08) * b, end[0], end[1]);
    }
  }
  g.closePath();
  sheet(g, p, fill, lift);
}

/** Slits cut out from the middle, showing the sheet below. */
export function slits(g: Ctx, x: number, y: number, r0: number, r1: number, n: number, color: string, turn = 0, wide = 0.028): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + turn;
    leafPath(g, x + Math.cos(a) * r0, y + Math.sin(a) * r0, a, r1 - r0, wide);
    g.fillStyle = color;
    g.fill();
  }
}

export function disc(g: Ctx, p: Pal, x: number, y: number, r: number, fill: string, lift = 0.035): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  sheet(g, p, fill, lift);
}

export function plate(g: Ctx, p: Pal, pts: readonly P2[], fill: string, lift = 0.06, round = false): void {
  if (round) soft(g, pts);
  else poly(g, pts);
  sheet(g, p, fill, lift);
}

export const hexPts = (r: number, x = 0, y = 0, turn = 0) => ringPoints(6, () => r, x, y, 1, turn);

/** A square with stepped corners, like the plan of a small pyramid. */
function stepped(r: number, n = 2): P2[] {
  const s = r * 0.24;
  const quarter: P2[] = [];
  for (let i = 0; i <= n; i++) {
    quarter.push([r - i * s, -r + (n - i) * s - 0]);
    if (i < n) quarter.push([r - (i + 1) * s, -r + (n - i) * s]);
  }
  const out: P2[] = [];
  let pts = quarter.reverse();
  for (let k = 0; k < 4; k++) {
    out.push(...pts);
    pts = pts.map(([x, y]) => [-y, x] as const);
  }
  return out;
}

export function leafPair(g: Ctx, p: Pal, x: number, y: number, a: number, len: number, wide: number, fill: string, vein: string): void {
  leafPath(g, x, y, a, len, wide);
  sheet(g, p, fill, 0.04);
  line(g, [[x + Math.cos(a) * len * 0.15, y + Math.sin(a) * len * 0.15], [x + Math.cos(a) * len * 0.82, y + Math.sin(a) * len * 0.82]], vein, 0.018);
  for (let i = 0; i < 4; i++) {
    const t = 0.28 + i * 0.15;
    const bx = x + Math.cos(a) * len * t;
    const by = y + Math.sin(a) * len * t;
    const s = wide * 0.55 * (1 - Math.abs(t - 0.5));
    for (const side of [-0.8, 0.8]) line(g, [[bx, by], [bx + Math.cos(a + side) * s, by + Math.sin(a + side) * s]], vein, 0.014);
  }
}

export function tree(g: Ctx, p: Pal, rng: Rng): void {
  const t = rng();
  rosette(g, p, 0, 0, 0.98, 11, shade(p.leaf, -0.1), 0.2, t, false, 0.1);
  slits(g, 0, 0, 0.62, 0.9, 11, alpha(p.line, 0.35), t + TAU / 22);
  rosette(g, p, 0, 0, 0.74, 9, p.leaf, 0.24, t + 0.4, false, 0.07);
  slits(g, 0, 0, 0.42, 0.66, 9, alpha(p.ink, 0.35), t + 0.4 + TAU / 18);
  rosette(g, p, 0, 0, 0.47, 7, shade(p.leaf, 0.09), 0.28, t + 0.2, false, 0.06);
  if (p.w > 0.45) {
    rosette(g, p, 0, 0, 0.27, 6, p.accent2, 0.3, t);
    p.w > 0.7 ? eye(g, 0, 0, 0.15, p.line, p.ink) : disc(g, p, 0, 0, 0.09, p.accent);
  } else slits(g, 0, 0, 0.08, 0.3, 7, alpha(p.line, 0.5), t);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + t + 0.3;
    const r = i % 2 ? 0.76 : 0.56;
    disc(g, p, Math.cos(a) * r, Math.sin(a) * r, 0.115, p.accent, 0.045);
    dot(g, Math.cos(a) * r - 0.02, Math.sin(a) * r - 0.03, 0.045, p.w > 0.6 ? p.ink : alpha(p.line, 0.7));
  }
}

function hedge(g: Ctx, p: Pal, rng: Rng): void {
  const c = p.wall;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + rng() * 0.2;
    leafPair(g, p, Math.cos(a) * 0.35, Math.sin(a) * 0.35, a, 0.66, 0.16, shade(c, i % 2 ? 0.03 : -0.05), alpha(p.line, 0.4));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.3;
    leafPair(g, p, 0, 0, a, 0.55, 0.15, shade(c, 0.08), alpha(p.ink, 0.35));
  }
  bloom(g, p, 0, 0, 0.17, p.accent2);
}

export function bloom(g: Ctx, p: Pal, x: number, y: number, r: number, color: string, n = 6): void {
  rosette(g, p, x, y, r, n, color, 0.4, 0.3, false, 0.035);
  dot(g, x, y, r * 0.32, p.accent);
}

function boulder(g: Ctx, p: Pal, rng: Rng, s = 1): void {
  const seed = Array.from({ length: 9 }, () => span(rng, 0.84, 1.04));
  const shape = (r: number, dx = 0, dy = 0) => ringPoints(9, (i) => r * seed[i]!, dx, dy);
  plate(g, p, shape(0.92 * s), shade(p.face, -0.02), 0.1);
  plate(g, p, shape(0.72 * s, -0.03, -0.04), mix(p.face, p.wall, 0.5), 0.05);
  plate(g, p, shape(0.5 * s, -0.06, -0.08), p.wall, 0.05);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    line(g, [[Math.cos(a) * 0.76 * s, Math.sin(a) * 0.76 * s], [Math.cos(a) * 0.84 * s, Math.sin(a) * 0.84 * s]], alpha(p.line, 0.6), 0.025);
  }
  if (p.w > 0.6) face(g, -0.05 * s, -0.08 * s, 0.34 * s, p.accent, p.ink);
  else spiral(g, -0.06 * s, -0.08 * s, 0.3 * s, p.w > 0.2 ? p.accent : alpha(p.ink, 0.45));
}

export function spiral(g: Ctx, x: number, y: number, r: number, color: string, turns = 2.2): void {
  const pts: P2[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    pts.push([x + Math.cos(t * turns * TAU) * r * t, y + Math.sin(t * turns * TAU) * r * t]);
  }
  line(g, pts, color, r * 0.16);
}

function spikes(g: Ctx, p: Pal, rng: Rng): void {
  const spots: readonly (readonly [number, number, number])[] = [[-0.46, -0.52, 0.56], [0.48, -0.48, 0.54], [-0.84, 0.04, 0.5], [0.84, 0.02, 0.5], [-0.42, 0.54, 0.56], [0.46, 0.52, 0.55], [0.02, 0, 0.66]];
  for (const [x, y, r] of spots) {
    const t = rng();
    const c = shade(p.wall, span(rng, -0.05, 0.05));
    rosette(g, p, x, y, r, 9, c, 0.5, t, true, 0.09);
    rosette(g, p, x, y, r * 0.66, 8, shade(p.leaf, 0.02), 0.5, t + 0.3, true, 0.05);
    disc(g, p, x, y, r * 0.26, p.face, 0.05);
    g.strokeStyle = alpha(p.w > 0.4 ? p.accent : p.line, 0.8);
    g.lineWidth = 0.022;
    for (const k of [0.09, 0.17]) {
      g.beginPath();
      g.arc(x, y, r * k, 0, TAU);
      g.stroke();
    }
  }
}

function reeds(g: Ctx, p: Pal, rng: Rng): void {
  for (let ring = 0; ring < 3; ring++) {
    const n = 13 - ring * 2;
    const t = rng();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + t;
      const len = (1.02 - ring * 0.25) * span(rng, 0.84, 1.04);
      leafPath(g, 0, 0, a, len, 0.07, span(rng, -0.12, 0.12));
      sheet(g, p, shade(ring === 1 ? p.wall : p.leaf, ring * 0.05 - 0.05), 0.045);
      if (ring < 2 && i % 3 === 0) {
        const x = Math.cos(a + 0.12);
        const y = Math.sin(a + 0.12);
        line(g, [[x * len * 0.62, y * len * 0.62], [x * len * 0.92, y * len * 0.92]], p.accent, 0.12);
        line(g, [[x * len * 0.66, y * len * 0.66], [x * len * 0.88, y * len * 0.88]], alpha(p.accent2, p.w > 0.3 ? 0.9 : 0.45), 0.025);
      }
    }
  }
  disc(g, p, 0, 0, 0.1, p.accent2);
}

function cutStone(g: Ctx, p: Pal, rng: Rng): void {
  const bands = [shade(p.face, -0.04), mix(p.face, p.wall, 0.4), mix(p.accent, p.wall, Math.max(0, 0.35 - p.w)), mix(p.wall, p.face, 0.12), shade(p.wall, 0.04)];
  const lean = span(rng, -0.05, 0.05);
  bands.forEach((c, i) => plate(g, p, hexPts(1.0 - i * 0.17, lean * i, -0.025 * i), c, 0.07));
  // Tool marks: short cuts along each side.
  for (let s = 0; s < 6; s++) {
    const a = ((s + 0.5) / 6) * TAU;
    for (let i = -2; i <= 2; i++) {
      const x = Math.cos(a) * 0.8 - Math.sin(a) * i * 0.13;
      const y = Math.sin(a) * 0.8 + Math.cos(a) * i * 0.13;
      line(g, [[x, y], [x + Math.cos(a + 0.7) * 0.06, y + Math.sin(a + 0.7) * 0.06]], alpha(p.line, 0.55), 0.022);
    }
  }
  if (p.w > 0.6) face(g, lean * 4, -0.1, 0.24, p.accent2, p.ink);
  else if (p.w > 0.2) fret(g, lean * 4, -0.1, 0.32, p.face);
}

function pyramid(g: Ctx, p: Pal, rng: Rng): void {
  const t = rng();
  plate(g, p, stepped(0.84), shade(p.face, -0.03), 0.1);
  if (p.w > 0.15) for (let i = 0; i < 4; i++) {
    g.save();
    g.rotate((i * TAU) / 4);
    for (let k = -1; k <= 1; k++) fret(g, k * 0.22, -0.72, 0.15, i % 2 ? p.accent2 : p.glyph);
    g.restore();
  }
  plate(g, p, stepped(0.6), p.wall, 0.08);
  plate(g, p, stepped(0.4), t < 0.5 ? p.accent : p.accent2, 0.06);
  plate(g, p, stepped(0.24, 1), shade(p.wall, 0.06), 0.05);
  if (p.w > 0.6) eye(g, 0, 0, 0.15, p.line, p.ink);
  else steps(g, 0, 0, 0.2, alpha(p.ink, 0.5));
  for (let i = 0; i < 4; i++) {
    const a = t * 6 + i * 0.5;
    leafPair(g, p, Math.cos(a) * 0.62, Math.sin(a) * 0.62, a + span(rng, -0.6, 0.6), 0.42, 0.11, shade(p.leaf, i * 0.03), alpha(p.line, 0.4));
  }
}

function basin(g: Ctx, p: Pal, rng: Rng): void {
  const seeds = Array.from({ length: 12 }, () => span(rng, 0.93, 1.07));
  const cols = [shade(p.face, 0), mix(p.face, p.wall, 0.45), p.wall, shade(p.wall, 0.06), shade(p.water, -0.06), p.water, shade(p.water, 0.1)];
  cols.forEach((c, i) => plate(g, p, ringPoints(12, (k) => (1.04 - i * 0.135) * (k % 2 ? 1.05 : 0.93) * seeds[(k + i) % 12]!, 0.02 * i, 0.015 * i), c, i < 4 ? 0.06 : 0.035, true));
  slits(g, 0.03, 0.02, 0.78, 0.96, 16, alpha(p.line, 0.55), rng(), 0.02);
  if (p.w > 0.5) spiral(g, 0.12, 0.09, 0.16, p.accent);
}

export function webTree(g: Ctx, p: Pal, rng: Rng): void {
  const t = rng();
  const n = 8;
  rosette(g, p, 0, 0, 0.98, n, shade(p.face, -0.04), 0.62, t, true, 0.08);
  const spokes = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * TAU + t);
  rosette(g, p, 0, 0, 0.42, n, p.leaf, 0.45, t, true, 0.05);
  // The web, spun over the bare branches.
  for (const [k, r] of [0.36, 0.54, 0.72, 0.9].entries()) {
    g.beginPath();
    spokes.forEach((a, i) => {
      const b = spokes[(i + 1) % n]! + (i === n - 1 ? TAU : 0);
      const m = (a + b) / 2;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      g.quadraticCurveTo(Math.cos(m) * r * 0.76, Math.sin(m) * r * 0.76, Math.cos(b) * r, Math.sin(b) * r);
    });
    g.closePath();
    if (k === 1 || k === 3) {
      g.fillStyle = alpha(k === 1 ? p.accent2 : p.wall, 0.16 + p.w * 0.12);
      g.fill();
    }
    g.strokeStyle = k % 2 && p.w > 0.4 ? p.accent2 : p.wall;
    g.lineWidth = 0.034;
    g.stroke();
  }
  for (const a of spokes) line(g, [[0, 0], [Math.cos(a) * 0.98, Math.sin(a) * 0.98]], p.wall, 0.026);
  const c = spokes[Math.floor(rng() * n)]!;
  leafPath(g, Math.cos(c) * 0.36, Math.sin(c) * 0.36, c + 0.5, 0.5, 0.14);
  sheet(g, p, p.wall, 0.05);
  for (let i = 1; i < 5; i++) dot(g, Math.cos(c) * 0.36 + Math.cos(c + 0.5) * i * 0.095, Math.sin(c) * 0.36 + Math.sin(c + 0.5) * i * 0.095, 0.026, p.accent);
  disc(g, p, 0, 0, 0.09, p.accent);
}

export function comb(g: Ctx, p: Pal, rng: Rng): void {
  plate(g, p, hexPts(1.0), shade(p.face, -0.02), 0.09);
  plate(g, p, hexPts(0.93), p.wall, 0.04);
  const spots: P2[] = [[0, 0], ...ringPoints(6, () => 0.555, 0, 0, 1, TAU / 12)];
  for (const [x, y] of spots) {
    const v = rng();
    poly(g, hexPts(0.285, x, y));
    g.fillStyle = shade(p.face, -0.14);
    g.fill();
    if (v < 0.55) {
      plate(g, p, hexPts(0.24, x, y), v < 0.4 ? p.water : p.accent2, 0.02);
      dot(g, x - 0.07, y - 0.08, 0.04, alpha('#ffffff', 0.7));
      if (p.w > 0.5 && v < 0.2) eye(g, x, y, 0.17, p.line, p.ink);
    } else if (v < 0.75) spiral(g, x, y, 0.17, p.accent);
  }
}

export function wall(g: Ctx, id: PlaceId, p: Pal, v: number, outer: boolean): void {
  const rng = createRng(v * 733 + 29);
  switch (id) {
    case 'orchard':
      return outer ? hedge(g, p, rng) : tree(g, p, rng);
    case 'stream':
      return boulder(g, p, rng, outer ? 1.08 : 1);
    case 'thicket':
      return spikes(g, p, rng);
    case 'reeds':
      return reeds(g, p, rng);
    case 'quarry':
      return cutStone(g, p, rng);
    case 'ruins':
      return pyramid(g, p, rng);
    case 'springs':
      return basin(g, p, rng);
    case 'silk':
      return webTree(g, p, rng);
    case 'hive':
      return comb(g, p, rng);
  }
}

export function decor(g: Ctx, id: PlaceId, p: Pal, v: number): void {
  const rng = createRng(v * 419 + 17);
  const k = v % 3;
  const sprig = (x: number, y: number, a: number, s: number, c = p.leaf) => {
    for (const d of [-0.75, 0.75, 0]) leafPair(g, p, x, y, a + d, s * (d ? 0.75 : 1), s * 0.2, d ? shade(c, -0.04) : shade(c, 0.05), alpha(p.line, 0.45));
  };
  switch (id) {
    case 'orchard':
      for (let i = 0; i < 3; i++) disc(g, p, span(rng, -0.4, 0.4), span(rng, -0.4, 0.4), 0.11, i ? p.accent : p.accent2);
      return sprig(0, 0.1, rng() * TAU, 0.4);
    case 'stream':
      if (k === 0) return sprig(0, 0.2, -1.4, 0.55);
      for (let i = 0; i < 4; i++) disc(g, p, span(rng, -0.45, 0.45), span(rng, -0.4, 0.4), span(rng, 0.07, 0.16), mix(p.wall, p.face, rng() * 0.6));
      return;
    case 'thicket':
      if (k === 0) return sprig(0, 0.2, -1.8, 0.55);
      for (const [x, y, r] of [[-0.2, 0.1, 0.22], [0.2, -0.05, 0.28], [0.02, 0.32, 0.15]] as const) {
        disc(g, p, x, y, r, p.accent);
        for (let i = 0; i < 5; i++) dot(g, x + Math.cos(i * 1.26) * r * 0.58, y + Math.sin(i * 1.26) * r * 0.58, r * 0.14, p.line);
        dot(g, x, y, r * 0.2, p.line);
      }
      return;
    case 'reeds':
      sprig(-0.15, 0.2, -1.2, 0.5, p.wall);
      return bloom(g, p, 0.2, -0.1, 0.2, p.accent2, 7);
    case 'quarry':
      for (let i = 0; i < 4; i++) plate(g, p, ringPoints(5, () => span(rng, 0.08, 0.2), span(rng, -0.4, 0.4), span(rng, -0.4, 0.4)), i % 2 ? p.wall : p.face, 0.04);
      return;
    case 'ruins':
      if (k === 0) return sprig(0, 0.2, -1.2, 0.55);
      plate(g, p, stepped(0.36, 1), mix(p.ground, p.wall, 0.55), 0.03);
      return fret(g, 0, 0, 0.34, p.accent);
    case 'springs':
      for (const [x, y, r] of [[-0.18, -0.1, 0.26], [0.22, 0.14, 0.2]] as const) {
        disc(g, p, x, y, r, p.wall);
        disc(g, p, x, y, r * 0.68, p.water, 0.02);
      }
      return;
    case 'silk':
      if (k === 0) {
        g.save();
        g.scale(0.42, 0.42);
        webTree(g, p, rng);
        g.restore();
        return;
      }
      for (const [x, y, a] of [[-0.25, 0.1, -0.6], [0.05, 0.25, -1.2]] as const) {
        leafPath(g, x, y, a, 0.46, 0.13);
        sheet(g, p, p.wall, 0.04);
        for (let i = 1; i < 4; i++) dot(g, x + Math.cos(a) * i * 0.11, y + Math.sin(a) * i * 0.11, 0.025, p.accent);
      }
      return;
    case 'hive':
      if (k === 0) return bloom(g, p, 0, 0, 0.3, p.accent2, 8);
      for (const [x, y] of [[-0.18, 0], [0.12, -0.17], [0.12, 0.18]] as const) {
        plate(g, p, hexPts(0.18, x, y), p.wall, 0.04);
        poly(g, hexPts(0.11, x, y));
        g.fillStyle = x < 0 ? p.water : shade(p.face, -0.1);
        g.fill();
      }
      return;
  }
}

export function float(g: Ctx, id: PlaceId, p: Pal, v: number): void {
  const rng = createRng(v * 271 + 3);
  const c = p.w > 0.6 ? p.accent2 : alpha(p.line, 0.8);
  if (id === 'springs' || id === 'hive' || id === 'quarry' || v % 2 === 1) {
    for (const [x, y, s] of [[-0.25, -0.1, 0.3], [0.2, 0.2, 0.22]] as const) {
      g.strokeStyle = c;
      g.lineWidth = 0.035;
      g.beginPath();
      g.arc(x, y, s, 3.5, 5.9);
      g.stroke();
      g.beginPath();
      g.arc(x, y, s * 0.6, 3.5, 5.9);
      g.stroke();
    }
    return;
  }
  const a = rng() * TAU;
  g.beginPath();
  g.moveTo(0, 0);
  g.arc(0, 0, 0.42, a + 0.25, a + TAU - 0.25);
  g.closePath();
  sheet(g, p, p.leaf, 0.05);
  slits(g, 0, 0, 0.1, 0.36, 9, alpha(p.line, 0.5), a + 0.5, 0.018);
  if (v % 3 === 0) bloom(g, p, 0.06, 0.04, 0.2, p.accent2, 8);
}

export function stones(g: Ctx, p: Pal, v: number): void {
  const rng = createRng(v * 13 + 5);
  for (const [x, y, s] of [[-0.36, -0.26, 0.29], [0.32, -0.28, 0.27], [0.02, 0.24, 0.35], [0.58, 0.24, 0.17], [-0.56, 0.3, 0.17]] as const) {
    plate(g, p, ringPoints(8, () => s * span(rng, 0.92, 1.08), x, y), mix(p.wall, p.face, 0.35), 0.07, true);
    if (p.w > 0.2 && s > 0.2) spiral(g, x, y, s * 0.55, p.w > 0.6 ? p.accent : p.face, 1.6);
  }
}

export function find(g: Ctx, id: PlaceId, p: Pal): void {
  // A bright medallion behind each find keeps it easy to spot on any sheet.
  rosette(g, p, 0, 0, 0.52, 12, p.line, 0.16, 0, true, 0.07);
  disc(g, p, 0, 0, 0.38, p.w > 0.5 ? p.ink : shade(p.face, -0.06), 0.02);
  switch (id) {
    case 'orchard':
      disc(g, p, -0.1, 0.05, 0.16, p.accent);
      disc(g, p, 0.12, 0.08, 0.14, p.accent2);
      return leafPair(g, p, 0, -0.04, -0.9, 0.3, 0.09, p.leaf, alpha(p.line, 0.5));
    case 'stream':
      leafPath(g, -0.3, 0, 0, 0.52, 0.17);
      sheet(g, p, p.water, 0.03);
      plate(g, p, [[0.14, 0], [0.31, -0.14], [0.27, 0.13]], p.accent, 0.02);
      return dot(g, -0.18, -0.03, 0.035, p.ink);
    case 'thicket':
      for (let i = 0; i < 3; i++) line(g, [[-0.24, 0.14 - i * 0.14], [0.24, 0.05 - i * 0.14]], shade(p.w > 0.5 ? p.face : p.accent, i * 0.05), 0.09);
      return;
    case 'reeds':
      for (let i = -2; i <= 2; i++) {
        leafPath(g, i * 0.02, 0.24, -Math.PI / 2 + i * 0.22, 0.5, 0.05);
        sheet(g, p, shade(p.leaf, 0.08), 0.02);
      }
      return line(g, [[-0.11, 0.06], [0.11, 0.06]], p.accent, 0.08);
    case 'quarry':
      plate(g, p, hexPts(0.25), p.wall, 0.03);
      return plate(g, p, hexPts(0.13), p.accent, 0.03);
    case 'ruins':
    case 'silk':
      disc(g, p, 0, 0, 0.26, id === 'silk' ? p.wall : p.accent2);
      return spiral(g, 0, 0, 0.2, p.accent, 3);
    case 'springs':
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU - 0.3;
        plate(g, p, [[0, 0], [Math.cos(a - 0.25) * 0.2, Math.sin(a - 0.25) * 0.2], [Math.cos(a) * 0.32, Math.sin(a) * 0.32], [Math.cos(a + 0.25) * 0.2, Math.sin(a + 0.25) * 0.2]], i % 2 ? p.water : p.wall, 0.02);
      }
      return;
    case 'hive':
      plate(g, p, hexPts(0.28), p.wall, 0.03);
      return plate(g, p, hexPts(0.19), p.water, 0.02);
  }
}

export function wayDown(g: Ctx, p: Pal): void {
  const cols = [p.line, mix(p.line, p.accent, 0.6), p.accent, mix(p.accent, p.ink, 0.45), mix(p.accent, p.ink, 0.75), p.ink];
  cols.forEach((c, i) => {
    poly(g, hexPts(0.92 - i * 0.135, 0, i * 0.02));
    g.fillStyle = c;
    g.fill();
    // Shadow falls inward: each sheet sits below the last.
    g.strokeStyle = alpha(p.shadow, 0.35);
    g.lineWidth = 0.035;
    g.stroke();
  });
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU;
    dot(g, Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.045, p.ink);
  }
  plate(g, p, [[-0.17, -0.06], [0.17, -0.06], [0, 0.2]], p.line, 0.02);
}

export function wayUp(g: Ctx, p: Pal): void {
  plate(g, p, hexPts(0.62), mix(p.ground, p.line, 0.5), 0.05);
  plate(g, p, [[-0.28, 0.16], [0, -0.28], [0.28, 0.16], [0.1, 0.16], [0.1, 0.32], [-0.1, 0.32], [-0.1, 0.16]], p.w > 0.5 ? p.ink : p.face, 0.03);
}

export function heart(g: Ctx, id: PlaceId, p: Pal): void {
  const rng = createRng(41);
  // A sunburst of cut paper under every heart, then its own great version.
  rosette(g, p, 0, 0, 1.75, 24, mix(p.accent, p.ground, p.w > 0.5 ? 0 : 0.3), 0.16, 0, true, 0.12);
  rosette(g, p, 0, 0, 1.45, 24, p.w > 0.5 ? p.ink : p.line, 0.1, 0.13, false, 0.05);
  const big = (s: number, x = 0, y = 0, draw: () => void) => {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    draw();
    g.restore();
  };
  switch (id) {
    case 'orchard':
      for (let i = 0; i < 12; i++) leafPair(g, p, 0, 0, (i / 12) * TAU, 1.35, 0.26, shade(p.leaf, i % 2 ? -0.08 : -0.02), alpha(p.line, 0.5));
      return big(1.12, 0, 0, () => tree(g, p, rng));
    case 'stream':
      [1.2, 1, 0.8, 0.6, 0.4].forEach((r, i) => rosette(g, p, 0, 0, r, 12, [p.face, shade(p.water, -0.14), p.water, shade(p.water, 0.08), p.line][i]!, 0.12, i * 0.2, false, 0.06));
      for (let i = 0; i < 6; i++) spiral(g, Math.cos((i / 6) * TAU) * 0.9, Math.sin((i / 6) * TAU) * 0.9, 0.17, p.accent2, 1.7);
      return p.w > 0.4 ? eye(g, 0, 0, 0.28, p.accent, p.ink) : spiral(g, 0, 0, 0.26, p.face);
    case 'thicket':
      rosette(g, p, 0, 0, 1.3, 13, p.wall, 0.4, 0.1, true, 0.1);
      rosette(g, p, 0, 0, 1, 13, p.leaf, 0.35, 0.3, true, 0.08);
      disc(g, p, 0, 0, 0.62, p.face, 0.08);
      for (const r of [0.52, 0.42, 0.32, 0.22]) {
        g.strokeStyle = r === 0.32 ? p.accent : alpha(p.line, 0.75);
        g.lineWidth = 0.045;
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.stroke();
      }
      return p.w > 0.4 ? eye(g, 0, 0, 0.17, p.line, p.ink) : disc(g, p, 0, 0, 0.1, p.accent);
    case 'reeds':
      big(1.3, 0, 0, () => reeds(g, p, rng));
      disc(g, p, 0, 0, 0.62, p.face, 0.08);
      disc(g, p, 0, 0, 0.5, shade(p.face, -0.14), 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU - 0.5;
        g.beginPath();
        g.ellipse(Math.cos(a) * 0.23, Math.sin(a) * 0.23, 0.17, 0.22, a, 0, TAU);
        sheet(g, p, p.bone, 0.05);
        steps(g, Math.cos(a) * 0.23, Math.sin(a) * 0.23, 0.2, p.accent);
      }
      return;
    case 'quarry':
      big(1.25, 0, 0, () => cutStone(g, p, rng));
      plate(g, p, hexPts(0.62), p.wall, 0.06);
      return face(g, 0.06, 0, 0.46, p.w > 0.4 ? p.accent2 : p.accent, p.ink);
    case 'ruins':
      big(1.45, 0, 0, () => pyramid(g, p, createRng(3)));
      return;
    case 'springs':
      for (let i = 0; i < 5; i++) big(0.42, Math.cos((i / 5) * TAU + 0.3) * 1.05, Math.sin((i / 5) * TAU + 0.3) * 1.05, () => basin(g, p, rng));
      big(0.95, 0, 0, () => basin(g, p, rng));
      return p.w > 0.4 ? eye(g, 0.1, 0.08, 0.2, p.accent, p.ink) : undefined;
    case 'silk':
      big(1.4, 0, 0, () => webTree(g, p, rng));
      rosette(g, p, 0, 0, 0.42, 14, p.wall, 0.12, 0, false, 0.08);
      return disc(g, p, 0, 0, 0.26, shade(p.face, -0.12), 0);
    case 'hive':
      for (const [x, y] of ringPoints(6, () => 0.95, 0, 0, 1, TAU / 12)) big(0.52, x, y, () => comb(g, p, rng));
      plate(g, p, hexPts(0.62), p.wall, 0.09);
      plate(g, p, hexPts(0.48), p.water, 0.03);
      return p.w > 0.3 ? eye(g, 0, 0, 0.3, p.line, p.ink) : spiral(g, 0, 0, 0.28, p.face);
  }
}

export function camp(g: Ctx, p: Pal): void {
  rosette(g, p, 0, 0, 1.35, 16, p.line, 0.12, 0, true, 0.1);
  disc(g, p, 0, 0, 1.05, '#8a6a48', 0.05);
  for (const [x, y, c] of [[-0.5, -0.25, '#d9ac68'], [0.5, -0.3, '#b05a3a'], [0.05, 0.55, '#7f9a5a']] as const) {
    plate(g, p, hexPts(0.4, x, y), c, 0.08);
    for (let i = 0; i < 6; i++) line(g, [[x, y], [x + Math.cos((i / 6) * TAU) * 0.38, y + Math.sin((i / 6) * TAU) * 0.38]], shade(c, i % 2 ? 0.12 : -0.12), 0.03);
  }
  rosette(g, p, 0, -0.02, 0.2, 8, '#f08a30', 0.45, 0, true, 0.04);
  rosette(g, p, 0, -0.02, 0.11, 7, '#ffe08a', 0.45, 0.3, true, 0);
}
