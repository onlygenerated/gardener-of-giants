import { createRng, type Rng } from '../../rng';
import { alpha, mix, shade } from './color';
import { TAU, dot, eye, face, fret, groundShadow, leaf, leafPath, line, lit, mark, poly, ringPoints, rings, soft, span, steps, type Ctx, type P2 } from './kit';
import type { Pal, PlaceId } from './places';

// Style A, the field guide: the ground tilts away, things stand up on it, light comes from the top left.
// Every drawing has its foot at 0, 0 and grows toward negative y.

export const TILT = 0.76;

function tuft(g: Ctx, p: Pal, rng: Rng, x: number, y: number, s: number, color = p.leaf): void {
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.33 + span(rng, -0.1, 0.1);
    leaf(g, x + (i - 2) * 0.03 * s, y, a, s * span(rng, 0.7, 1), s * 0.075, shade(color, i % 2 ? 0.07 : -0.03), (i - 2) * 0.05 * s);
  }
}

function clump(g: Ctx, p: Pal, rng: Rng, x: number, y: number, r: number, color: string): void {
  const pts = ringPoints(11, (i) => r * (i % 2 ? 1.1 : 0.88) * span(rng, 0.92, 1.08), x, y, 0.84);
  soft(g, pts);
  g.fillStyle = lit(g, x - r * 0.6, y - r, x + r * 0.5, y + r, color, 0.08, 0.13);
  g.fill();
  // Leaves over the top, brightest where the light lands.
  const n = Math.round(8 + r * 16);
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU;
    const d = Math.sqrt(rng()) * r * 0.86;
    const lx = x + Math.cos(a) * d;
    const ly = y + Math.sin(a) * d * 0.82;
    const up = ((x - lx) * 0.6 + (y - ly)) / r;
    const c = p.w > 0.6 && i % 4 === 0 ? p.accent2 : color;
    leaf(g, lx, ly, a * 0.5 + span(rng, -0.4, 1.2), r * 0.34, r * 0.1, alpha(shade(c, 0.02 + up * 0.12), 0.9));
  }
}

/** A feathery frond. When wild it carries an eye near the tip. */
function frond(g: Ctx, p: Pal, x: number, y: number, a: number, len: number, color: string, eyed = false): void {
  const n = 8;
  const curl = Math.cos(a) * 0.55;
  let px = x;
  let py = y;
  let dir = a;
  const spine: P2[] = [[x, y]];
  for (let i = 0; i < n; i++) {
    px += (Math.cos(dir) * len) / n;
    py += (Math.sin(dir) * len) / n;
    dir += curl / n + 0.02 * Math.sign(curl) * i * 0.6;
    spine.push([px, py]);
    const s = len * 0.3 * Math.sin(((i + 1.6) / (n + 1.6)) * Math.PI) + 0.03;
    const c = p.w > 0.55 ? mix(color, i % 3 === 0 ? p.accent2 : p.accent, i / n * 0.7) : shade(color, i * 0.012);
    leaf(g, px, py, dir - 0.95, s, s * 0.17, shade(c, 0.04));
    leaf(g, px, py, dir + 0.95, s, s * 0.17, shade(c, -0.05));
  }
  line(g, spine, shade(color, -0.12), 0.022);
  if (eyed) {
    leaf(g, px - Math.cos(dir) * 0.1, py - Math.sin(dir) * 0.1, dir, 0.24, 0.1, p.accent);
    eye(g, px + Math.cos(dir) * 0.02, py + Math.sin(dir) * 0.02, 0.06, p.line, p.ink);
  }
}

function fern(g: Ctx, p: Pal, rng: Rng, x: number, y: number, s: number): void {
  for (let i = 0; i < 7; i++) {
    const t = [0, 6, 1, 5, 2, 4, 3][i]!;
    const a = -Math.PI / 2 + (t - 3) * 0.42;
    frond(g, p, x, y, a, s * span(rng, 0.8, 1), shade(p.leaf, i * 0.012 - 0.02), p.w > 0.6 && t % 2 === 1);
  }
}

function rock(g: Ctx, p: Pal, rng: Rng, x: number, y: number, s: number, color = p.face, mossy = true): void {
  groundShadow(g, x + 0.1 * s, y, 0.95 * s, 0.34 * s, p.shadow, 0.45);
  const top: P2[] = [[-0.62, -0.42], [-0.28, -0.86], [0.24, -0.92], [0.66, -0.52], [0.18, -0.34], [-0.2, -0.28]].map(([a, b]) => [x + (a! + span(rng, -0.05, 0.05)) * s, y + (b! + span(rng, -0.05, 0.05)) * s] as const);
  const foot: P2[] = [[-0.74, 0.02], [-0.18, 0.16], [0.34, 0.14], [0.78, -0.04]].map(([a, b]) => [x + a! * s, y + b! * s] as const);
  poly(g, [top[0]!, top[5]!, foot[1]!, foot[0]!]);
  g.fillStyle = shade(color, 0.06);
  g.fill();
  poly(g, [top[5]!, top[4]!, foot[2]!, foot[1]!]);
  g.fillStyle = lit(g, x, y - 0.4 * s, x, y + 0.2 * s, color, 0, 0.07);
  g.fill();
  poly(g, [top[4]!, top[3]!, foot[3]!, foot[2]!]);
  g.fillStyle = shade(color, -0.12);
  g.fill();
  poly(g, top);
  g.fillStyle = shade(color, 0.14);
  g.fill();
  if (mossy) {
    soft(g, [top[0]!, top[1]!, top[2]!, top[3]!, [x + 0.5 * s, y - 0.34 * s], [x + 0.2 * s, y - 0.42 * s], [x - 0.02 * s, y - 0.18 * s], [x - 0.3 * s, y - 0.36 * s], [x - 0.5 * s, y - 0.22 * s]]);
    g.fillStyle = lit(g, x - 0.4 * s, y - s, x + 0.4 * s, y, mix(p.leaf, p.mottle, 0.45), 0.1, 0.06);
    g.fill();
  }
  mark(g, x + 0.06 * s, y - 0.1 * s, 0.4 * s, p.w, p.glyph, p.ink);
  tuft(g, p, rng, x - 0.58 * s, y + 0.08 * s, 0.26 * s);
  tuft(g, p, rng, x + 0.62 * s, y + 0.06 * s, 0.22 * s);
}

interface Prism {
  h: number;
  r?: number;
  top: string;
  side: string;
  y?: number;
}

/** A six-sided block. Returns the box of its front face, for carving. */
function prism(g: Ctx, { h, r = 0.985, top, side, y = 0 }: Prism): { x: number; y: number; w: number; h: number } {
  const c = Array.from({ length: 6 }, (_, i) => [Math.cos((i * TAU) / 6) * r, y + Math.sin((i * TAU) / 6) * r * TILT] as const);
  const wall = (a: P2, b: P2, fill: string | CanvasGradient) => {
    poly(g, [a, b, [b[0], b[1] - h], [a[0], a[1] - h]]);
    g.fillStyle = fill;
    g.fill();
  };
  const down = (color: string) => {
    const f = g.createLinearGradient(0, y - h, 0, y + r * TILT);
    f.addColorStop(0, shade(color, 0.05));
    f.addColorStop(1, shade(color, -0.12));
    return f;
  };
  wall(c[3]!, c[2]!, down(shade(side, 0.07)));
  wall(c[2]!, c[1]!, down(side));
  wall(c[1]!, c[0]!, down(shade(side, -0.12)));
  const lid = c.map(([a, b]) => [a, b - h] as const);
  poly(g, lid);
  g.fillStyle = lit(g, -r, y - h - r, r, y - h + r, top, 0.07, 0.06);
  g.fill();
  line(g, [lid[3]!, lid[2]!, lid[1]!, lid[0]!], shade(top, 0.12), 0.035);
  const base = y + r * TILT * 0.866;
  return { x: -r / 2, y: base - h, w: r, h };
}

function fruitTree(g: Ctx, p: Pal, rng: Rng, s = 1): void {
  groundShadow(g, 0.12, 0.02, 0.95 * s, 0.42 * s, p.shadow, 0.5);
  const lean = span(rng, -0.12, 0.12);
  const trunk: P2[] = [[-0.2, 0.06], [-0.1, -0.12], [-0.1 + lean, -0.75], [0.1 + lean, -0.75], [0.11, -0.12], [0.22, 0.06], [0.02, 0.1]].map(([a, b]) => [a! * s, b! * s] as const);
  poly(g, trunk);
  g.fillStyle = lit(g, -0.15 * s, 0, 0.18 * s, 0, p.face, 0.06, 0.14);
  g.fill();
  line(g, [[lean * 0.5 * s, -0.45 * s], [(0.38 + lean) * s, -0.82 * s]], shade(p.face, -0.07), 0.075 * s);
  line(g, [[lean * 0.5 * s, -0.5 * s], [(-0.36 + lean) * s, -0.86 * s]], p.face, 0.075 * s);
  if (p.w > 0.3) {
    g.fillStyle = p.glyph;
    for (const y of [-0.2, -0.34]) g.fillRect(-0.1 * s, y * s, 0.2 * s, 0.045 * s);
  }
  clump(g, p, rng, (0.36 + lean) * s, -0.92 * s, 0.4 * s, shade(p.leaf, -0.06));
  clump(g, p, rng, (-0.38 + lean) * s, -0.94 * s, 0.42 * s, shade(p.leaf, -0.03));
  clump(g, p, rng, lean * s, -1.24 * s, 0.5 * s, shade(p.leaf, 0.02));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rng();
    const x = (lean + Math.cos(a) * span(rng, 0.25, 0.62)) * s;
    const y = (-1.03 + Math.sin(a) * span(rng, 0.15, 0.4)) * s;
    const r = (0.07 + p.w * 0.035) * s;
    dot(g, x + 0.01, y + 0.02 * s, r * 1.1, alpha(p.shadow, 0.35));
    dot(g, x, y, r, i % 3 === 0 && p.w > 0.4 ? p.accent2 : p.accent);
    if (p.w > 0.7) dot(g, x, y, r * 0.45, p.ink);
    dot(g, x - r * 0.3, y - r * 0.35, r * 0.3, alpha(p.line, 0.75));
  }
}

function hedge(g: Ctx, p: Pal, rng: Rng): void {
  groundShadow(g, 0.05, 0.1, 1.05, 0.6, p.shadow, 0.4);
  clump(g, p, rng, 0.42, -0.2, 0.5, shade(p.wall, -0.04));
  clump(g, p, rng, -0.45, -0.22, 0.52, p.wall);
  clump(g, p, rng, 0, -0.44, 0.56, shade(p.wall, 0.04));
  clump(g, p, rng, 0.05, 0.02, 0.44, shade(p.wall, 0.02));
  for (let i = 0; i < 5; i++) flower(g, p, span(rng, -0.6, 0.6), span(rng, -0.7, 0), 0.075 + p.w * 0.03, i % 2 ? p.accent2 : p.bone);
}

function flower(g: Ctx, p: Pal, x: number, y: number, r: number, color: string): void {
  for (let i = 0; i < 5; i++) leaf(g, x, y, (i / 5) * TAU, r * 1.2, r * 0.42, color);
  dot(g, x, y, r * 0.35, p.accent);
}

function trunks(g: Ctx, p: Pal, rng: Rng): void {
  groundShadow(g, 0.05, 0.08, 1.05, 0.6, p.shadow, 0.6);
  const n = 5;
  const spots = Array.from({ length: n }, (_, i) => [-0.68 + (i * 1.36) / (n - 1) + span(rng, -0.07, 0.07), [-0.22, 0.16, -0.05, 0.24, -0.14][i]! + span(rng, -0.05, 0.05)] as const).sort((a, b) => a[1] - b[1]);
  for (const [x, y] of spots) {
    const h = span(rng, 1.25, 1.65);
    const t = span(rng, 0.075, 0.12);
    const bend = span(rng, -0.08, 0.08);
    const c = mix(p.face, p.shadow, 0.28 - (y + 0.22) * 0.55);
    poly(g, [[x - t * 1.5, y], [x - t + bend, y - h], [x + t * 0.8 + bend, y - h], [x + t * 1.6, y]]);
    g.fillStyle = lit(g, x - t, 0, x + t * 1.4, 0, c, 0.07, 0.13);
    g.fill();
    for (let i = 0; i < 4; i++) {
      const yy = y - h * (0.12 + i * 0.2) - rng() * 0.06;
      if (p.w > 0.35 && i % 2 === 0) {
        g.fillStyle = i ? p.accent : p.glyph;
        g.fillRect(x - t * 1.02, yy, t * 2.1, 0.06 + p.w * 0.03);
      } else line(g, [[x - t * 0.7, yy], [x + t * 0.4, yy + 0.03]], alpha(p.shadow, 0.4), 0.02);
    }
    clump(g, p, rng, x + bend, y - h - 0.02, span(rng, 0.27, 0.36), shade(p.wall, (y + 0.1) * 0.12 + 0.03));
  }
  // Brambles at the foot.
  for (let i = 0; i < 3; i++) tuft(g, p, rng, -0.55 + i * 0.5 + rng() * 0.1, 0.36, 0.38, p.leaf);
}

function reedWall(g: Ctx, p: Pal, rng: Rng): void {
  groundShadow(g, 0, 0.12, 1.05, 0.58, p.shadow, 0.42);
  for (let row = 0; row < 3; row++) {
    const y0 = -0.32 + row * 0.32;
    const c = shade(row === 2 ? p.leaf : p.wall, -0.06 + row * 0.055);
    for (let i = 0; i < 9; i++) {
      const x = -0.78 + i * 0.195 + span(rng, -0.05, 0.05);
      const h = span(rng, 0.75, 1.25);
      const lean = span(rng, -0.16, 0.16);
      leaf(g, x, y0, -Math.PI / 2 + lean, h, 0.05, shade(c, span(rng, -0.05, 0.08)), lean * 0.7);
      if ((i + row) % 3 === 0) {
        const tx = x + lean * h * 0.95;
        const ty = y0 - h - 0.02;
        line(g, [[x, y0], [tx, ty + 0.1]], shade(c, 0.05), 0.025);
        g.lineCap = 'round';
        line(g, [[tx, ty + 0.08], [tx + lean * 0.12, ty - 0.14]], shade(p.accent, -0.03), 0.105);
        line(g, [[tx - 0.022, ty + 0.05], [tx + lean * 0.12 - 0.022, ty - 0.13]], shade(p.accent, 0.12), 0.025);
        if (p.w > 0.4) line(g, [[tx - 0.05, ty - 0.02], [tx + 0.05, ty - 0.02]], p.accent2, 0.03);
      }
    }
  }
}

function stoneSteps(g: Ctx, p: Pal, rng: Rng, tall: number): void {
  const f = prism(g, { h: tall, top: p.wall, side: p.face });
  // Striped beds of rock, wrapped round the three faces.
  const beds = [0.24, 0.46, 0.72];
  const r = 0.985;
  beds.forEach((t, i) => {
    const y = -tall * t;
    const pts: P2[] = [[-r, y], [-r / 2, y + r * TILT * 0.866], [r / 2, y + r * TILT * 0.866], [r, y]];
    line(g, pts, alpha(p.w > 0.3 ? [p.accent, p.glyph, p.accent2][i]! : shade(p.face, i % 2 ? 0.12 : -0.1), p.w > 0.3 ? 0.9 : 0.6), 0.05 + p.w * 0.04);
  });
  for (let i = 0; i < 3; i++) {
    const x = span(rng, -0.35, 0.35);
    line(g, [[x, f.y + rng() * f.h * 0.4], [x + 0.03, f.y + f.h * span(rng, 0.55, 0.95)]], alpha(p.shadow, 0.35), 0.025);
  }
  if (p.w > 0.6 && rng() < 0.7) face(g, 0, f.y + f.h * 0.5, Math.min(0.36, f.h * 0.42), p.glyph, p.ink);
  const ty = -tall;
  line(g, [[-0.4, ty - 0.2], [-0.05, ty - 0.08], [0.1, ty + 0.2]], alpha(shade(p.wall, -0.16), 0.7), 0.025);
  line(g, [[-0.05, ty - 0.08], [0.45, ty - 0.22]], alpha(shade(p.wall, -0.16), 0.7), 0.02);
  if (rng() < 0.4) tuft(g, p, rng, 0.38, ty + 0.12, 0.3);
}

/** A square-cut block of wall: the only straight right angles in the game, so a ruin reads as built. */
function masonry(g: Ctx, p: Pal, rng: Rng, tall: number, tiers = 1, bush = true): void {
  groundShadow(g, 0.08, 0.12, 1.2, 0.72, p.shadow, 0.4);
  const tier = (hw: number, front: number, back: number, y0: number, h: number, painted: boolean) => {
    g.fillStyle = lit(g, 0, y0 + front - h, 0, y0 + front, p.face, 0.03, 0.1);
    g.fillRect(-hw, y0 + front - h, hw * 2, h);
    const rows = Math.max(1, Math.round(h / 0.2));
    for (let i = 0; i < rows; i++) {
      const y = y0 + front - (h * i) / rows;
      line(g, [[-hw, y], [hw, y]], alpha(p.shadow, 0.3), 0.022);
      for (let k = 0; k < 5; k++) {
        const x = -hw + ((k + (i % 2 ? 0.55 : 0.1)) * hw * 2) / 5;
        line(g, [[x, y], [x, y - h / rows]], alpha(p.shadow, 0.26), 0.02);
      }
    }
    g.fillStyle = lit(g, -hw, y0 + back - h, hw, y0 + front - h, p.wall, 0.07, 0.05);
    g.fillRect(-hw, y0 + back - h, hw * 2, front - back);
    line(g, [[-hw, y0 + back - h], [-hw, y0 + front - h], [hw, y0 + front - h]], shade(p.wall, 0.13), 0.035);
    if (painted && p.w > 0.12) {
      g.fillStyle = p.w > 0.4 ? p.accent : p.bone;
      g.fillRect(-hw, y0 + front - h + 0.03, hw * 2, 0.2);
      const n = Math.round(hw * 5);
      for (let i = 0; i < n; i++) fret(g, -hw + ((i + 0.5) * hw * 2) / n, y0 + front - h + 0.13, 0.15, p.w > 0.4 ? p.face : p.accent, i % 2 === 1);
    }
  };
  tier(0.95, 0.56, -0.6, 0, tall, true);
  for (let i = 1; i < tiers; i++) tier(0.95 - i * 0.26, 0.42 - i * 0.12, -0.5 + i * 0.14, -tall - (i - 1) * 0.26, 0.26, false);
  if (tiers > 1 && p.w > 0.55) face(g, 0, 0.5 - tall * 0.42, Math.min(0.26, tall * 0.4), p.accent, p.ink);
  if (tiers === 1) {
    // Worn top: a missing corner and old paving.
    for (const [x, y] of [[-0.5, -0.3], [0.1, -0.12], [0.55, 0.2], [-0.35, 0.22]] as const) {
      g.fillStyle = shade(p.wall, x > 0.3 ? -0.13 : 0.035);
      g.fillRect(x - 0.18, y - tall - 0.09, 0.36, 0.18);
    }
  }
  for (let i = 0; i < 4; i++) {
    const x = span(rng, -0.88, 0.88);
    for (let j = 0; j < 3; j++) leaf(g, x + span(rng, -0.05, 0.05), 0.54 - tall + j * 0.1, Math.PI / 2 + span(rng, -0.8, 0.8), 0.18, 0.055, shade(p.leaf, span(rng, -0.04, 0.09)));
  }
  if (bush) clump(g, p, rng, 0.62, -tall - 0.18, 0.24, p.leaf);
}

function terrace(g: Ctx, p: Pal, rng: Rng, tall: number): void {
  groundShadow(g, 0.05, 0.1, 1.15, 0.8, p.shadow, 0.35);
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    const r = 1.02 - i * 0.26;
    const y = -(tall * i) / tiers;
    const h = tall / tiers;
    const wob = ringPoints(14, (k) => r * (k % 2 ? 1.03 : 0.96) * span(rng, 0.96, 1.03), (i % 2 ? 0.09 : -0.05) * i, y, TILT);
    soft(g, wob.map(([a, b]) => [a, b + 0.02] as const));
    g.fillStyle = shade(p.face, -0.05);
    g.fill();
    // Drips run down the outside of each basin.
    for (let k = 0; k < 13; k++) {
      const a = 0.12 + (k / 12) * (Math.PI - 0.24);
      const x = Math.cos(a) * r * 0.97 + (i % 2 ? 0.09 : -0.05) * i;
      const yy = y + Math.sin(a) * r * TILT * 0.97;
      line(g, [[x, yy - h], [x + span(rng, -0.02, 0.02), yy + 0.02]], mix(p.face, k % 3 === 0 ? p.accent : p.wall, k % 2 ? 0.35 : 0.62), 0.12);
    }
    const lid = wob.map(([a, b]) => [a, b - h] as const);
    soft(g, lid);
    g.fillStyle = shade(p.wall, 0.04);
    g.fill();
    soft(g, wob.map(([a, b]) => [a * 0.84, (b - y) * 0.82 + y - h + 0.015] as const));
    g.fillStyle = lit(g, 0, y - h - r * 0.7, 0, y - h + r * 0.7, i === tiers - 1 ? mix(p.water, p.accent, p.w * 0.35) : p.water, -0.08, -0.09);
    g.fill();
    line(g, [[-0.3 * r, y - h - 0.05], [0.1 * r, y - h - 0.08]], alpha('#ffffff', 0.6), 0.03);
  }
}

/** An orb web: threads from the middle, then rings that sag between them. */
function orb(g: Ctx, p: Pal, rng: Rng, x: number, y: number, rx: number, ry: number): void {
  const n = 10;
  const t = rng();
  const tip = (i: number, k: number): P2 => {
    const a = (i / n) * TAU + t;
    return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k];
  };
  g.beginPath();
  for (let i = 0; i <= n; i++) g.lineTo(...tip(i, 1));
  g.fillStyle = alpha(p.w > 0.4 ? mix(p.wall, p.accent2, p.w * 0.5) : p.wall, 0.34);
  g.fill();
  for (let i = 0; i < n; i++) line(g, [[x, y], tip(i, 1.12)], alpha(p.line, 0.95), 0.02);
  for (let r = 1; r <= 5; r++) {
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const to = tip(i, r / 5);
      const mid = tip(i - 0.5, (r / 5) * 0.8);
      if (i) g.quadraticCurveTo(mid[0], mid[1], to[0], to[1]);
      else g.moveTo(to[0], to[1]);
    }
    g.strokeStyle = r === 3 && p.w > 0.3 ? p.accent : alpha(p.line, 0.9);
    g.lineWidth = r === 3 && p.w > 0.3 ? 0.035 : 0.02;
    g.stroke();
  }
  if (p.w > 0.6) eye(g, x, y, 0.13, p.accent, p.ink);
}

function silkTree(g: Ctx, p: Pal, rng: Rng, tall = 1.5): void {
  groundShadow(g, 0.05, 0.08, 1, 0.5, p.shadow, 0.55);
  // Two bare trunks lean together, with a web strung in the gap.
  const limb = (pts: readonly P2[], wide: number) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const w = wide * (1 - (i / pts.length) * 0.65);
      line(g, [pts[i]!, pts[i + 1]!], shade(p.face, -0.06), w);
      line(g, [[pts[i]![0] - w * 0.22, pts[i]![1]], [pts[i + 1]![0] - w * 0.2, pts[i + 1]![1]]], alpha(shade(p.face, 0.14), 0.8), w * 0.28);
    }
  };
  const bend = span(rng, -0.08, 0.08);
  const L: P2[] = [[-0.6, 0.12], [-0.7, -tall * 0.35], [-0.6 + bend, -tall * 0.68], [-0.28, -tall * 0.92], [0.12, -tall * 1.02]];
  const R: P2[] = [[0.62, 0.06], [0.72, -tall * 0.3], [0.62 + bend, -tall * 0.6], [0.36, -tall * 0.8], [0.05, -tall * 0.9]];
  orb(g, p, rng, 0.02, -tall * 0.5, 0.56, tall * 0.4);
  limb(L, 0.17);
  limb(R, 0.15);
  const twigs: [P2, number, number][] = [[L[2]!, -2.3, 0.4], [L[3]!, -1.9, 0.42], [L[1]!, -2.7, 0.26], [R[2]!, -0.8, 0.4], [R[3]!, -1.1, 0.46], [R[1]!, -0.4, 0.24]];
  for (const [at, a, len] of twigs) {
    const e: P2 = [at[0] + Math.cos(a) * len, at[1] + Math.sin(a) * len];
    line(g, [at, e], shade(p.face, -0.03), 0.055);
    line(g, [[(at[0] + e[0]) / 2, (at[1] + e[1]) / 2], [e[0] + 0.12 * Math.sign(Math.cos(a)), e[1] + 0.12]], shade(p.face, 0), 0.035);
    // Rags of silk hang from the twigs.
    leaf(g, e[0], e[1], Math.PI / 2 + span(rng, -0.15, 0.15), span(rng, 0.25, 0.5), 0.05, alpha(p.wall, 0.85));
  }
  const c = twigs[Math.floor(rng() * 6)]![0];
  cocoon(g, p, c[0] + (c[0] > 0 ? 0.16 : -0.16), c[1] + 0.12, 0.3);
}

/** Trunks bound from root to tip, standing like bobbins. */
function wrapped(g: Ctx, p: Pal, rng: Rng): void {
  groundShadow(g, 0.05, 0.05, 1, 0.5, p.shadow, 0.5);
  const spots: [number, number, number][] = [[-0.5, -0.18, 1.15], [0.45, -0.26, 1.35], [-0.08, 0.14, 1.5], [0.62, 0.22, 0.85], [-0.66, 0.26, 0.7]];
  spots.sort((a, b) => a[1] - b[1]);
  for (const [x, y, tall] of spots) {
    const h = tall * span(rng, 0.85, 1.1);
    const r = 0.19 + h * 0.05;
    line(g, [[x, y - h * 0.8], [x + span(rng, -0.1, 0.1), y - h - 0.28]], shade(p.face, -0.04), 0.06);
    soft(g, [[x - r * 0.7, y + 0.06], [x - r * 1.25, y - h * 0.3], [x - r * 0.9, y - h * 0.75], [x, y - h * 1.08], [x + r * 0.9, y - h * 0.75], [x + r * 1.25, y - h * 0.3], [x + r * 0.7, y + 0.06], [x, y + 0.12]]);
    g.fillStyle = lit(g, x - r, 0, x + r, 0, mix(p.wall, p.ground, 0.12 - y * 0.2), 0.04, 0.17);
    g.fill();
    for (let i = 1; i < 8; i++) {
      const yy = y - (h * i) / 8.4;
      const w = r * (1.08 - Math.abs(i / 8 - 0.35) * 0.9);
      const band = p.w > 0.25 && i % 3 === 1;
      line(g, [[x - w * 0.9, yy + 0.05], [x, yy + 0.08], [x + w * 0.9, yy]], band ? (i % 2 ? p.accent : p.accent2) : alpha(p.face, 0.4), band ? 0.075 : 0.022);
    }
  }
  for (let i = 0; i < 3; i++) line(g, [[-0.5 + i * 0.1, -0.9 - i * 0.12], [0, -0.7 - i * 0.1], [0.45, -1.1 + i * 0.1]], alpha(p.line, 0.8), 0.018);
}

function cocoon(g: Ctx, p: Pal, x: number, y: number, s: number): void {
  line(g, [[x, y - s * 0.4], [x, y]], alpha(p.line, 0.9), 0.02);
  leafPath(g, x, y - s * 0.1, Math.PI / 2, s * 1.35, s * 0.55);
  g.fillStyle = lit(g, x - s * 0.4, y, x + s * 0.4, y + s, p.wall, 0.06, 0.16);
  g.fill();
  for (let i = 1; i < 5; i++) line(g, [[x - s * 0.3, y + s * (0.12 + i * 0.18)], [x + s * 0.3, y + s * (0.02 + i * 0.18)]], alpha(i % 2 ? p.accent : p.face, 0.35 + p.w * 0.5), 0.025 + p.w * 0.015);
}

function waxWall(g: Ctx, p: Pal, rng: Rng, tall: number): void {
  const f = prism(g, { h: tall, top: p.wall, side: p.face });
  const cell = (x: number, y: number, r: number, squeeze: number, fill: string) => {
    poly(g, ringPoints(6, () => r, 0, 0).map(([a, b]) => [x + a * squeeze, y + b] as const));
    g.fillStyle = shade(p.wall, 0.02);
    g.fill();
    poly(g, ringPoints(6, () => r * 0.72, 0, 0).map(([a, b]) => [x + a * squeeze, y + b] as const));
    g.fillStyle = fill;
    g.fill();
  };
  // Comb on the front and both sides.
  const r = 0.155;
  g.save();
  poly(g, [[-0.985, -tall], [-0.49, f.y], [0.49, f.y], [0.985, -tall], [0.985, 0], [0.49, f.y + f.h], [-0.49, f.y + f.h], [-0.985, 0]]);
  g.clip();
  for (let i = -5; i <= 5; i++) {
    for (let j = -1; j < 6; j++) {
      const x = i * r * 1.55;
      const side = Math.abs(x) > 0.5;
      const y = f.y + 0.1 + j * r * 1.8 + (i % 2 ? r * 0.9 : 0) - (side ? (Math.abs(x) - 0.5) * 1.28 : 0);
      const full = rng();
      const fill = full < 0.4 ? p.water : full < 0.55 ? p.accent2 : shade(p.face, -0.12);
      cell(x, y, r * 0.98, side ? 0.75 : 1, fill);
      if (full < 0.4) dot(g, x - r * 0.2, y - r * 0.25, r * 0.16, alpha('#ffffff', 0.75));
    }
  }
  g.restore();
  // Honey runs over the lip.
  for (let i = 0; i < 4; i++) {
    const x = -0.42 + i * 0.27 + span(rng, -0.05, 0.05);
    const len = span(rng, 0.12, Math.max(0.2, tall * 0.7));
    line(g, [[x, f.y - 0.02], [x, f.y + len]], p.water, 0.09);
    dot(g, x, f.y + len, 0.065, p.water);
    dot(g, x - 0.02, f.y + len - 0.02, 0.018, '#ffffffcc');
  }
  for (const [a, b] of ringPoints(6, () => 0.52, 0, -tall, TILT)) {
    poly(g, ringPoints(6, () => 0.2, a, b, TILT));
    g.fillStyle = alpha(shade(p.wall, -0.12), 0.55);
    g.fill();
  }
  if (p.w > 0.6) eye(g, 0, -tall, 0.2, p.accent2, p.ink);
}

export function wall(g: Ctx, id: PlaceId, p: Pal, v: number, outer: boolean): void {
  const rng = createRng(v * 977 + 11);
  const tall = 0.42 + (v % 3) * 0.17;
  switch (id) {
    case 'orchard':
      return outer ? hedge(g, p, rng) : fruitTree(g, p, rng, 1.22);
    case 'stream':
      if (outer && v % 3 === 1) return willow(g, p, rng);
      return rock(g, p, rng, 0, 0.18, outer ? 1.2 : 1.05, p.wall);
    case 'thicket':
      return trunks(g, p, rng);
    case 'reeds':
      return reedWall(g, p, rng);
    case 'quarry':
      return stoneSteps(g, p, rng, tall + 0.1);
    case 'ruins':
      masonry(g, p, rng, v % 3 === 0 ? 0.34 : tall + 0.05, v % 3 === 2 ? 3 : 1, v % 2 === 0);
      if (v % 3 === 0) {
        g.save();
        g.translate(v > 2 ? 0.35 : -0.35, -0.36);
        pillar(g, p, rng, v > 2 ? 0.95 : 0.6, 1.15);
        g.restore();
      }
      return;
    case 'springs':
      return terrace(g, p, rng, tall + 0.15);
    case 'silk':
      if (outer || v % 3 === 2) return wrapped(g, p, rng);
      return silkTree(g, p, rng, 1.35 + (v % 2) * 0.35);
    case 'hive':
      return waxWall(g, p, rng, tall + 0.18);
  }
}

function willow(g: Ctx, p: Pal, rng: Rng): void {
  groundShadow(g, 0.1, 0.05, 1, 0.45, p.shadow, 0.45);
  poly(g, [[-0.16, 0.1], [-0.08, -0.9], [0.12, -0.9], [0.2, 0.1]]);
  g.fillStyle = lit(g, -0.1, 0, 0.18, 0, mix(p.face, '#6a5038', 0.3), 0.06, 0.12);
  g.fill();
  clump(g, p, rng, 0, -1.05, 0.5, p.leaf);
  for (let i = 0; i < 17; i++) {
    const x = -0.68 + i * 0.085;
    const y0 = -1.12 + Math.abs(x) * 0.45;
    const len = span(rng, 0.5, 0.95);
    leaf(g, x, y0, Math.PI / 2 + x * 0.12, len, 0.05, shade(i % 5 === 0 && p.w > 0.5 ? p.accent2 : p.leaf, span(rng, -0.08, 0.1)), 0);
  }
}

function mushrooms(g: Ctx, p: Pal, rng: Rng, s: number): void {
  for (const [x, y, k] of [[-0.3, 0.02, 0.65], [0.32, 0.05, 0.6], [0, 0.1, 1]] as const) {
    const h = 0.5 * k * s;
    line(g, [[x * s, y * s], [x * s, y * s - h]], p.bone, 0.13 * k * s);
    g.beginPath();
    g.ellipse(x * s, y * s - h, 0.33 * k * s, 0.24 * k * s, 0, Math.PI, TAU);
    g.ellipse(x * s, y * s - h, 0.33 * k * s, 0.08 * k * s, 0, 0, Math.PI);
    g.fillStyle = lit(g, x * s - 0.2, y * s - h - 0.2, x * s + 0.2, y * s - h, p.accent, 0.08, 0.1);
    g.fill();
    for (let i = 0; i < 3; i++) dot(g, x * s + (i - 1) * 0.15 * k * s, y * s - h - (i === 1 ? 0.13 : 0.06) * k * s, 0.035 * k * s, p.line);
  }
  tuft(g, p, rng, 0.05 * s, 0.14 * s, 0.2 * s);
}

function logOnGround(g: Ctx, p: Pal, rng: Rng): void {
  groundShadow(g, 0.05, 0.05, 0.75, 0.25, p.shadow, 0.4);
  const c = p.face;
  poly(g, [[-0.45, -0.28], [0.5, -0.46], [0.6, -0.2], [0.5, -0.08], [-0.4, 0.12]]);
  g.fillStyle = lit(g, 0, -0.45, 0, 0.1, c, 0.09, 0.12);
  g.fill();
  if (p.w > 0.3) for (let i = 0; i < 2; i++) fret(g, -0.1 + i * 0.32, -0.16 - i * 0.05, 0.2, p.glyph);
  dot(g, -0.43, -0.08, 0.2, shade(p.bone, -0.06));
  rings(g, -0.43, -0.08, 0.16, shade(c, 0.05), 3);
  tuft(g, p, rng, 0.1, -0.36, 0.28);
}

/** Small things you can walk past. */
export function decor(g: Ctx, id: PlaceId, p: Pal, v: number): void {
  const rng = createRng(v * 613 + 7);
  const k = v % 4;
  switch (id) {
    case 'orchard':
      if (k === 0) return logOnGround(g, p, rng);
      for (let i = 0; i < 4; i++) {
        const x = span(rng, -0.45, 0.45);
        const y = span(rng, -0.2, 0.25);
        groundShadow(g, x + 0.03, y + 0.05, 0.12, 0.05, p.shadow, 0.5);
        dot(g, x, y, 0.085, i % 2 ? p.accent : p.accent2);
        dot(g, x - 0.03, y - 0.03, 0.022, '#ffffffbb');
        leaf(g, x, y - 0.07, -0.8, 0.1, 0.03, p.leaf);
      }
      return tuft(g, p, rng, 0.2, 0.05, 0.34);
    case 'stream':
      if (k < 2) return fern(g, p, rng, 0, 0.12, 0.62);
      for (let i = 0; i < 4; i++) dot(g, span(rng, -0.45, 0.45), span(rng, -0.2, 0.25), span(rng, 0.07, 0.14), shade(p.wall, span(rng, -0.08, 0.1)), 0.65);
      return;
    case 'thicket':
      return k < 2 ? mushrooms(g, p, rng, 0.8) : k === 2 ? fern(g, p, rng, 0, 0.12, 0.6) : logOnGround(g, p, rng);
    case 'reeds':
      for (let i = 0; i < 3; i++) tuft(g, p, rng, -0.35 + i * 0.33, 0.1 + (i % 2) * 0.12, 0.6, i === 1 ? p.leaf : p.wall);
      return flower(g, p, 0.1, -0.35, 0.12, p.accent2);
    case 'quarry':
      if (k === 0) {
        g.save();
        g.scale(0.45, 0.45);
        stoneSteps(g, p, rng, 0.45);
        g.restore();
        return;
      }
      for (let i = 0; i < 4; i++) {
        const x = span(rng, -0.4, 0.4);
        const y = span(rng, -0.15, 0.25);
        const s = span(rng, 0.09, 0.17);
        poly(g, [[x - s, y], [x - s * 0.5, y - s], [x + s * 0.6, y - s * 0.9], [x + s, y]]);
        g.fillStyle = lit(g, x, y - s, x, y, p.wall, 0.04, 0.14);
        g.fill();
      }
      return;
    case 'ruins':
      if (k === 0) return pillar(g, p, rng, 0.5);
      if (k === 1) return fern(g, p, rng, 0, 0.14, 0.62);
      poly(g, ringPoints(4, () => 0.42, 0, 0, TILT * 0.8, 0.3));
      g.fillStyle = shade(p.wall, -0.05);
      g.fill();
      return p.w > 0.3 ? fret(g, 0, 0, 0.32, p.accent) : tuft(g, p, rng, 0.2, 0.1, 0.3);
    case 'springs':
      for (let i = 0; i < 3; i++) {
        const x = -0.28 + i * 0.28;
        const y = i % 2 ? 0.12 : -0.08;
        dot(g, x, y, 0.2, p.wall, 0.6);
        dot(g, x, y, 0.14, p.water, 0.55);
      }
      return tuft(g, p, rng, 0.4, 0.15, 0.3);
    case 'silk':
      if (k < 2) {
        groundShadow(g, 0, 0.08, 0.35, 0.14, p.shadow, 0.45);
        for (const [x, s] of [[-0.18, 0.3], [0.16, 0.4]] as const) cocoon(g, p, x, -s * 0.95, s);
        return;
      }
      for (let i = 0; i < 6; i++) line(g, [[Math.cos(i) * 0.5, Math.sin(i) * 0.3], [Math.cos(i * 2.4) * 0.45, Math.sin(i * 2.4) * 0.28]], alpha(p.line, 0.7), 0.018);
      return tuft(g, p, rng, 0, 0.08, 0.36);
    case 'hive':
      if (k < 2) {
        for (let i = 0; i < 3; i++) {
          const [x, y] = [[-0.2, 0], [0.12, -0.16], [0.14, 0.16]][i]!;
          poly(g, ringPoints(6, () => 0.2, x, y, TILT));
          g.fillStyle = p.wall;
          g.fill();
          poly(g, ringPoints(6, () => 0.13, x, y! + 0.01, TILT));
          g.fillStyle = i === 1 ? shade(p.face, -0.1) : p.water;
          g.fill();
        }
        return;
      }
      tuft(g, p, rng, 0, 0.12, 0.5);
      flower(g, p, -0.12, -0.3, 0.13, p.accent2);
      return flower(g, p, 0.2, -0.18, 0.1, p.accent);
  }
}

function pillar(g: Ctx, p: Pal, rng: Rng, h: number, s = 1): void {
  groundShadow(g, 0.08, 0.06, 0.45 * s, 0.2 * s, p.shadow, 0.5);
  const t = 0.2 * s;
  g.fillStyle = lit(g, -t, 0, t, 0, p.wall, 0.05, 0.2);
  poly(g, [[-t, 0.06], [-t, -h], [t * 0.2, -h - 0.1 * s], [t, -h + 0.03], [t, 0.06]]);
  g.fill();
  g.fillStyle = shade(p.wall, -0.06);
  g.fillRect(-t * 1.35, -0.02, t * 2.7, 0.13 * s);
  if (p.w > 0.25) for (let i = 0; i * 0.3 * s < h - 0.25 * s; i++) fret(g, 0, -(0.24 + i * 0.3) * s, 0.23 * s, i % 2 ? p.accent2 : p.accent);
  tuft(g, p, rng, t * 1.4, 0.12, 0.24 * s);
}

/** Lily pads and the like, floating. */
export function float(g: Ctx, id: PlaceId, p: Pal, v: number): void {
  const rng = createRng(v * 401 + 3);
  if (id === 'springs') {
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = alpha('#ffffff', 0.55);
      g.lineWidth = 0.03;
      g.beginPath();
      g.ellipse(span(rng, -0.4, 0.4), span(rng, -0.2, 0.2), 0.12, 0.08, 0, 0, TAU);
      g.stroke();
    }
    return;
  }
  if (id === 'hive' || id === 'quarry' || id === 'silk') {
    line(g, [[-0.35, -0.12], [0.05, -0.18]], alpha('#ffffff', 0.55), 0.05);
    line(g, [[0.12, 0.12], [0.35, 0.09]], alpha('#ffffff', 0.35), 0.035);
    return;
  }
  const x = span(rng, -0.15, 0.15);
  const y = span(rng, -0.1, 0.1);
  dot(g, x + 0.03, y + 0.06, 0.38, alpha(p.shadow, 0.35), 0.62);
  g.fillStyle = lit(g, -0.3, -0.2, 0.3, 0.2, p.w > 0.8 ? p.bone : p.leaf, 0.1, 0.05);
  g.beginPath();
  g.moveTo(x, y);
  g.ellipse(x, y, 0.37, 0.24, 0, 0.35, TAU - 0.05);
  g.closePath();
  g.fill();
  if (p.w > 0.3) {
    g.save();
    g.translate(x, y);
    g.scale(1, 0.64);
    rings(g, 0, 0, 0.3, p.w > 0.8 ? p.ink : p.line, p.w > 0.8 ? 3 : 2);
    g.restore();
  } else for (let i = 0; i < 6; i++) line(g, [[x, y], [x + Math.cos(i + 0.6) * 0.3, y + Math.sin(i + 0.6) * 0.18]], alpha(p.line, 0.35), 0.014);
  if (v % 3 === 0) flower(g, p, x + 0.12, y - 0.08, 0.13, p.accent2);
}

export function stones(g: Ctx, p: Pal, v: number): void {
  const rng = createRng(v * 31 + 5);
  for (const [x, y, s] of [[-0.36, -0.12, 0.27], [0.24, -0.2, 0.25], [0.04, 0.2, 0.32], [0.56, 0.12, 0.17]] as const) {
    dot(g, x, y + 0.09, s, alpha(p.shadow, 0.45), 0.62);
    dot(g, x, y + 0.05, s, shade(p.face, -0.06), 0.62);
    dot(g, x, y, s, shade(mix(p.wall, p.face, 0.3), span(rng, -0.02, 0.07)), 0.6);
    if (p.w > 0.3) {
      g.save();
      g.translate(x, y);
      g.scale(1, 0.6);
      rings(g, 0, 0, s * 0.6, p.w > 0.7 ? p.accent : alpha(p.glyph, 0.8), 2);
      g.restore();
    }
  }
}

export function find(g: Ctx, id: PlaceId, p: Pal): void {
  groundShadow(g, 0, 0.1, 0.42, 0.18, p.shadow, 0.5);
  const rng = createRng(9);
  switch (id) {
    case 'orchard':
      for (const [x, y] of [[-0.16, 0], [0.17, 0.02], [0, -0.2]] as const) {
        dot(g, x, y, 0.17, p.accent);
        dot(g, x - 0.05, y - 0.06, 0.045, '#ffffffcc');
        leaf(g, x, y - 0.14, -0.7, 0.18, 0.05, p.leaf);
      }
      return;
    case 'stream':
      g.save();
      g.rotate(-0.3);
      leaf(g, -0.36, 0, 0, 0.62, 0.2, p.wall);
      leaf(g, -0.3, 0.02, 0, 0.5, 0.1, p.accent2);
      poly(g, [[0.2, 0], [0.42, -0.17], [0.38, 0.16]]);
      g.fillStyle = p.accent;
      g.fill();
      dot(g, -0.22, -0.04, 0.035, p.ink);
      g.restore();
      return;
    case 'thicket':
      for (let i = 0; i < 4; i++) {
        const y = 0.1 - i * 0.1;
        line(g, [[-0.42 + i * 0.04, y + 0.06], [0.4 + i * 0.04, y - 0.16]], shade(mix(p.face, p.bone, 0.25), i * 0.03 - 0.06), 0.1);
        dot(g, -0.42 + i * 0.04, y + 0.06, 0.05, p.bone);
      }
      return line(g, [[-0.05, 0.1], [0.03, -0.36]], p.accent2, 0.075);
    case 'reeds':
      for (let i = 0; i < 6; i++) leaf(g, -0.02 + (i - 2.5) * 0.03, 0.12, -Math.PI / 2 + (i - 2.5) * 0.13, 0.62, 0.05, shade(p.leaf, i * 0.02));
      return line(g, [[-0.13, -0.1], [0.12, -0.12]], p.accent, 0.08);
    case 'quarry':
      g.save();
      g.scale(0.36, 0.36);
      prism(g, { h: 0.6, top: shade(p.wall, 0.05), side: p.face });
      g.translate(0.3, -0.72);
      prism(g, { h: 0.5, r: 0.7, top: shade(p.accent, 0.08), side: p.accent });
      g.restore();
      return;
    case 'ruins':
    case 'silk':
      dot(g, 0, -0.02, 0.24, shade(p.face, -0.05), 0.5);
      g.fillStyle = lit(g, -0.2, 0, 0.2, 0, id === 'silk' ? p.wall : p.bone, 0.05, 0.12);
      g.fillRect(-0.19, -0.36, 0.38, 0.33);
      for (let i = 0; i < 5; i++) line(g, [[-0.19, -0.32 + i * 0.065], [0.19, -0.3 + i * 0.065]], alpha(p.accent2, 0.9), 0.022);
      return dot(g, 0, -0.38, 0.24, p.face, 0.4);
    case 'springs':
      for (let i = 0; i < 5; i++) {
        const x = -0.24 + i * 0.12;
        const h = span(rng, 0.25, 0.52);
        poly(g, [[x - 0.07, 0.1], [x - 0.06, -h + 0.08], [x, -h], [x + 0.07, -h + 0.1], [x + 0.07, 0.1]]);
        g.fillStyle = lit(g, x - 0.07, 0, x + 0.07, 0, i % 2 ? p.water : p.line, 0.08, 0.12);
        g.fill();
      }
      return;
    case 'hive':
      for (const [x, y] of [[-0.17, -0.02], [0.13, 0], [-0.02, -0.26]] as const) {
        poly(g, ringPoints(6, () => 0.19, x, y));
        g.fillStyle = p.wall;
        g.fill();
        poly(g, ringPoints(6, () => 0.13, x, y));
        g.fillStyle = p.water;
        g.fill();
        dot(g, x - 0.04, y - 0.04, 0.03, '#ffffffcc');
      }
      return;
  }
}

/** The way down: steps into the dark, with a carved rim. */
export function wayDown(g: Ctx, p: Pal): void {
  const rim = (r: number, c: string) => {
    poly(g, ringPoints(6, () => r, 0, 0, TILT));
    g.fillStyle = c;
    g.fill();
  };
  rim(0.9, shade(p.wall, -0.1));
  rim(0.84, shade(p.wall, 0.05));
  rim(0.68, shade(p.face, -0.16));
  g.save();
  poly(g, ringPoints(6, () => 0.66, 0, 0.02, TILT));
  g.clip();
  for (let i = 0; i < 5; i++) {
    g.fillStyle = mix(p.face, p.ink, 0.25 + i * 0.18);
    g.fillRect(-0.7 + i * 0.05, -0.44 + i * 0.17, 1.4 - i * 0.1, 0.4);
    g.fillStyle = alpha(p.line, 0.22);
    g.fillRect(-0.7 + i * 0.05, -0.44 + i * 0.17, 1.4 - i * 0.1, 0.02);
  }
  g.restore();
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU;
    const x = Math.cos(a) * 0.67;
    const y = Math.sin(a) * 0.67 * TILT;
    if (p.w > 0.45) fret(g, x, y, 0.13, p.accent);
    else dot(g, x, y, 0.04, p.accent, TILT);
  }
}

export function wayUp(g: Ctx, p: Pal): void {
  poly(g, ringPoints(6, () => 0.62, 0, 0, TILT));
  g.fillStyle = alpha(p.line, 0.35);
  g.fill();
  for (let i = 0; i < 3; i++) {
    poly(g, [[-0.3 + i * 0.06, 0.24 - i * 0.2], [0, 0.06 - i * 0.2], [0.3 - i * 0.06, 0.24 - i * 0.2]], false);
    g.strokeStyle = alpha(p.ink, 0.75);
    g.lineWidth = 0.07;
    g.stroke();
  }
}

/** What waits at the bottom of each place, and what marks it on the map. Drawn about three hexes wide. */
export function heart(g: Ctx, id: PlaceId, p: Pal): void {
  const rng = createRng(77);
  const again = (x: number, y: number, s: number, draw: () => void) => {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    draw();
    g.restore();
  };
  groundShadow(g, 0.1, 0.05, 1.7, 0.9, p.shadow, 0.5);
  switch (id) {
    case 'orchard': {
      const roots = 7;
      for (let i = 0; i < roots; i++) {
        const a = 0.1 + (i / (roots - 1)) * (Math.PI - 0.2);
        leaf(g, 0, -0.12, a, 0.95, 0.12, shade(p.face, -0.05 + (i % 2) * 0.05), 0.08);
      }
      poly(g, [[-0.42, 0.1], [-0.27, -0.35], [-0.32, -1.25], [0.32, -1.25], [0.25, -0.35], [0.44, 0.1]]);
      g.fillStyle = lit(g, -0.35, 0, 0.4, 0, p.face, 0.08, 0.15);
      g.fill();
      if (p.w > 0.2) face(g, 0.02, -0.62, 0.32, p.glyph, p.ink);
      else for (let i = 0; i < 4; i++) line(g, [[-0.2 + i * 0.12, -0.1], [-0.16 + i * 0.11, -1.1]], alpha(p.shadow, 0.3), 0.03);
      for (const [x, y, r] of [[0.85, -1.35, 0.55], [-0.88, -1.38, 0.56], [0.45, -1.8, 0.6], [-0.42, -1.85, 0.62], [0, -1.4, 0.62], [0, -2.15, 0.5]] as const) clump(g, p, rng, x, y, r, shade(p.leaf, (y + 1.6) * -0.09));
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU;
        const x = Math.cos(a) * span(rng, 0.4, 1.15);
        const y = -1.62 + Math.sin(a) * span(rng, 0.2, 0.55);
        dot(g, x, y, 0.11, i % 3 ? p.accent : p.accent2);
        if (p.w > 0.5) dot(g, x, y, 0.05, p.ink);
        dot(g, x - 0.03, y - 0.04, 0.03, '#ffffffbb');
      }
      return;
    }
    case 'stream':
      again(-0.75, -0.1, 0.95, () => rock(g, p, rng, 0, 0, 1.15, p.wall));
      again(0.75, -0.12, 0.95, () => rock(g, p, rng, 0, 0, 1.1, p.wall));
      again(0, -0.55, 1.25, () => rock(g, p, rng, 0, 0, 1.1, p.wall));
      g.fillStyle = lit(g, 0, -1.3, 0, 0.3, p.water, 0.16, 0.02);
      soft(g, [[-0.2, -1.35], [0.2, -1.35], [0.26, -0.5], [0.5, 0.15], [0, 0.45], [-0.5, 0.15], [-0.26, -0.5]]);
      g.fill();
      for (let i = 0; i < 5; i++) line(g, [[-0.14 + i * 0.07, -1.2 + (i % 2) * 0.2], [-0.2 + i * 0.1, 0]], alpha('#ffffff', 0.55), 0.035);
      dot(g, 0, 0.2, 0.62, alpha('#ffffff', 0.28), 0.4);
      return again(-0.85, 0.35, 0.8, () => fern(g, p, rng, 0, 0, 0.7));
    case 'thicket': {
      again(-1, -0.25, 0.8, () => trunks(g, p, rng));
      again(1, -0.25, 0.8, () => trunks(g, p, rng));
      poly(g, [[-0.75, 0.25], [-0.5, -0.3], [-0.46, -1.9], [0.46, -1.9], [0.52, -0.3], [0.8, 0.25], [0.2, 0.32], [-0.2, 0.32]]);
      g.fillStyle = lit(g, -0.5, 0, 0.6, 0, p.face, 0.08, 0.17);
      g.fill();
      for (let i = 0; i < 7; i++) line(g, [[-0.42 + i * 0.14, 0.1], [-0.38 + i * 0.13, -1.75]], alpha(p.shadow, 0.28), 0.03);
      g.beginPath();
      g.ellipse(0, -0.12, 0.24, 0.42, 0, Math.PI, 0);
      g.lineTo(0.28, 0.3);
      g.lineTo(-0.28, 0.3);
      g.fillStyle = p.ink;
      g.fill();
      if (p.w > 0.2) for (let i = 0; i < 3; i++) fret(g, -0.28 + i * 0.28, -0.95, 0.24, i === 1 ? p.accent : p.glyph);
      if (p.w > 0.6) for (const x of [-0.22, 0.24]) eye(g, x, -1.32, 0.17, p.line, p.ink);
      for (const [x, y, r] of [[0.7, -1.95, 0.5], [-0.7, -1.95, 0.5], [0, -2.1, 0.66]] as const) clump(g, p, rng, x, y, r, p.wall);
      return;
    }
    case 'reeds':
      again(-0.7, -0.4, 1, () => reedWall(g, p, rng));
      again(0.7, -0.4, 1, () => reedWall(g, p, rng));
      for (let i = 0; i < 5; i++) {
        g.strokeStyle = shade(i % 2 ? p.accent : p.wall, 0.05 - i * 0.015);
        g.lineWidth = 0.17;
        g.beginPath();
        g.ellipse(0, 0.14 - i * 0.1, 1.05 - i * 0.05, 0.5 - i * 0.03, 0, 0, TAU);
        g.stroke();
      }
      dot(g, 0, -0.28, 0.8, shade(p.face, -0.12), 0.45);
      for (const [x, y] of [[-0.28, -0.32], [0.26, -0.3], [0, -0.2]] as const) {
        g.fillStyle = lit(g, x - 0.2, y - 0.3, x + 0.2, y + 0.2, p.bone, 0.03, 0.12);
        g.beginPath();
        g.ellipse(x, y - 0.12, 0.21, 0.29, 0, 0, TAU);
        g.fill();
        if (p.w > 0.3) steps(g, x, y - 0.1, 0.3, p.accent2);
        else dot(g, x + 0.05, y - 0.1, 0.03, p.accent);
      }
      return;
    case 'quarry':
      again(-0.95, -0.2, 0.95, () => stoneSteps(g, p, rng, 0.6));
      again(0.95, -0.2, 0.95, () => stoneSteps(g, p, rng, 0.75));
      again(0, -0.05, 1.12, () => {
        const f = prism(g, { h: 1.6, top: p.wall, side: p.face });
        g.fillStyle = shade(p.wall, -0.04);
        g.fillRect(f.x + 0.04, f.y + 0.12, f.w - 0.08, f.h - 0.2);
        const m = p.w > 0.2 ? p.accent : p.face;
        for (const x of [-0.22, 0.22]) p.w > 0.4 ? eye(g, x, f.y + 0.55, 0.17, p.line, p.ink) : line(g, [[x - 0.12, f.y + 0.55], [x + 0.12, f.y + 0.57]], p.ink, 0.06);
        poly(g, [[-0.09, f.y + 0.6], [0.09, f.y + 0.6], [0.14, f.y + 0.95], [-0.14, f.y + 0.95]]);
        g.fillStyle = m;
        g.fill();
        g.fillStyle = p.ink;
        g.fillRect(-0.24, f.y + 1.1, 0.48, 0.13);
        if (p.w > 0.3) for (let i = 0; i < 3; i++) fret(g, -0.28 + i * 0.28, f.y + 0.26, 0.2, i === 1 ? p.accent2 : p.accent);
      });
      return;
    case 'ruins': {
      again(-0.85, 0, 1.3, () => pillar(g, p, rng, 1.2));
      again(0.85, 0, 1.3, () => pillar(g, p, rng, 1.2));
      g.fillStyle = lit(g, 0, -2.1, 0, -1.5, p.wall, 0.06, 0.1);
      g.fillRect(-1.35, -1.88, 2.7, 0.36);
      poly(g, [[-1.0, -1.88], [-1.0, -2.08], [-0.62, -2.08], [-0.62, -2.26], [0.62, -2.26], [0.62, -2.08], [1.0, -2.08], [1.0, -1.88]]);
      g.fill();
      g.fillStyle = alpha(p.shadow, 0.35);
      g.fillRect(-1.35, -1.54, 2.7, 0.05);
      for (let i = 0; i < 7; i++) fret(g, -1.12 + i * 0.373, -1.7, 0.24, i % 2 ? p.accent2 : p.accent);
      const f = g.createLinearGradient(0, -1.5, 0, 0);
      f.addColorStop(0, alpha(p.accent2, 0.5));
      f.addColorStop(1, alpha(p.accent2, 0));
      g.fillStyle = f;
      g.fillRect(-0.6, -1.5, 1.2, 1.55);
      for (let i = 0; i < 9; i++) leaf(g, -1.2 + i * 0.3, -1.52, Math.PI / 2 + span(rng, -0.3, 0.3), span(rng, 0.2, 0.5), 0.07, shade(p.leaf, span(rng, -0.05, 0.08)));
      if (p.w > 0.4) eye(g, 0, -2.06, 0.18, p.line, p.ink);
      return;
    }
    case 'springs':
      again(-0.7, 0.12, 0.8, () => terrace(g, p, rng, 0.4));
      again(0.72, 0.15, 0.78, () => terrace(g, p, rng, 0.36));
      again(0, -0.15, 1.35, () => terrace(g, p, rng, 1.05));
      return;
    case 'silk':
      again(-1.05, -0.2, 1.1, () => silkTree(g, p, rng, 1.7));
      again(1.05, -0.2, 1.1, () => silkTree(g, p, createRng(5), 1.7));
      orb(g, p, rng, 0, -1.6, 0.8, 0.72);
      for (let i = 0; i < 8; i++) {
        g.strokeStyle = i % 3 === 1 ? mix(p.wall, p.accent2, 0.6) : shade(p.wall, -i * 0.012);
        g.lineWidth = 0.12;
        g.beginPath();
        g.moveTo(-0.95 + i * 0.03, -0.95 + i * 0.04);
        g.quadraticCurveTo(0, -0.42 + i * 0.12, 0.95 - i * 0.03, -0.95 + i * 0.04);
        g.stroke();
      }
      return;
    case 'hive':
      again(-0.92, -0.05, 0.9, () => waxWall(g, p, rng, 0.75));
      again(0.92, -0.05, 0.9, () => waxWall(g, p, rng, 0.6));
      again(0, 0.05, 1.05, () => waxWall(g, p, rng, 1.0));
      for (let i = 0; i < 6; i++) {
        const y = -1.02 - i * 0.2;
        const r = [0.62, 0.68, 0.64, 0.54, 0.4, 0.22][i]!;
        g.fillStyle = lit(g, -r, y, r, y, i % 2 ? p.wall : mix(p.wall, p.accent, 0.35), 0.06, 0.16);
        g.beginPath();
        g.ellipse(0, y, r, 0.2, 0, 0, TAU);
        g.fill();
      }
      dot(g, 0, -1.3, 0.24, p.ink);
      if (p.w > 0.4) eye(g, 0, -1.3, 0.2, p.water, p.ink);
      return;
  }
}

export function camp(g: Ctx, p: Pal): void {
  groundShadow(g, 0.05, 0.05, 1.4, 0.65, p.shadow, 0.45);
  const tent = (x: number, y: number, s: number, c: string) => {
    poly(g, [[x - 0.62 * s, y], [x - 0.08 * s, y - 0.95 * s], [x + 0.18 * s, y + 0.12 * s]]);
    g.fillStyle = lit(g, x - 0.5 * s, y - s, x, y, c, 0.08, 0.03);
    g.fill();
    poly(g, [[x - 0.08 * s, y - 0.95 * s], [x + 0.18 * s, y + 0.12 * s], [x + 0.68 * s, y - 0.12 * s]]);
    g.fillStyle = shade(c, -0.13);
    g.fill();
    poly(g, [[x - 0.32 * s, y + 0.05 * s], [x - 0.12 * s, y - 0.5 * s], [x + 0.02 * s, y + 0.09 * s]]);
    g.fillStyle = p.ink;
    g.fill();
    steps(g, x - 0.42 * s, y - 0.12 * s, 0.2 * s, p.bone);
  };
  tent(-0.55, -0.15, 0.95, '#c9a266');
  tent(0.62, -0.2, 0.8, '#a5573a');
  for (const a of [0.3, 1.4, 2.5]) line(g, [[Math.cos(a) * 0.2, 0.3 + Math.sin(a) * 0.08], [-Math.cos(a) * 0.2, 0.3 - Math.sin(a) * 0.08]], '#5a3a26', 0.07);
  leaf(g, 0, 0.3, -Math.PI / 2, 0.42, 0.13, '#f08a30');
  leaf(g, 0.02, 0.3, -Math.PI / 2 + 0.1, 0.27, 0.08, '#ffe08a');
}
