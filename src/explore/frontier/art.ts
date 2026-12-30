import { figure, loadSheets, type Sheets } from '../../art/standees';
import type { KindId } from '../../fight/rules';
import { hexCorners, hexToPixel, type Hex, type Point } from '../../hex/hex';
import { createRng, type Rng } from '../../rng';
import { SIZE } from './MapView';

// Everything both maps draw with. The ground goes from muted green near camp to loud color far out.

type Ctx = CanvasRenderingContext2D;
export const INK = '#20222e';
export const BONE = '#fbeecb';
export const GOLD = '#ffbf46';
export const RED = '#c2313c';
export const JADE = '#17917f';

/** Ground, its darker shade, leaf, second leaf and bright accent of each stretch of land, from camp outward. */
export const LANDS = [
  { ground: '#a5ba83', deep: '#8ba66f', leaf: '#5d8250', leaf2: '#7b9a58', glow: '#f2d98b' },
  { ground: '#4a8f8c', deep: '#2f7078', leaf: '#174a52', leaf2: '#2b6f5c', glow: '#f3a64c' },
  { ground: '#5b4a93', deep: '#4a3b7e', leaf: '#2e2763', leaf2: '#7b4fa3', glow: '#58d6c5' },
  { ground: '#b32049', deep: '#961a42', leaf: '#5f1242', leaf2: '#1b7f7b', glow: '#ffc04a' },
];

let sheets: Sheets | undefined;
void loadSheets().then((s) => { sheets = s; baked.clear(); }, () => undefined);
const baked = new Map<string, HTMLCanvasElement>();
/** A creature or person standing on `at`, `tall` map px high. */
export function creature(c: Ctx, kind: KindId, at: Point, tall: number, flip = false) {
  const id = `${kind}${sheets ? '' : '!'}`;
  let image = baked.get(id);
  if (!image) baked.set(id, (image = figure(kind, 220, sheets)));
  c.save();
  c.translate(at.x, at.y);
  c.fillStyle = 'rgba(20,16,30,.32)';
  c.beginPath();
  c.ellipse(0, 0, tall * 0.42, tall * 0.14, 0, 0, 7);
  c.fill();
  if (flip) c.scale(-1, 1);
  c.drawImage(image, -tall / 2, -tall, tall, tall);
  c.restore();
}
export function creatureURL(kind: KindId): Promise<string> {
  return loadSheets().then((s) => figure(kind, 260, s), () => figure(kind, 260)).then((x) => x.toDataURL());
}

export function hexPath(c: Ctx, at: Point, radius: number) {
  c.beginPath();
  hexCorners(at, radius).forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.closePath();
}
export function fillPath(c: Ctx, d: string, fill: string | null, stroke?: string, width = 2) {
  const p = new Path2D(d);
  if (fill) { c.fillStyle = fill; c.fill(p); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.lineJoin = c.lineCap = 'round'; c.stroke(p); }
}
export function blob(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string, stroke?: string, width = 1.6) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, 7);
  c.fillStyle = fill;
  c.fill();
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}
export function label(c: Ctx, s: string, x: number, y: number, px: number, color = BONE, halo = INK) {
  c.font = `700 ${px}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  if (halo) { c.strokeStyle = halo; c.lineWidth = px * 0.32; c.strokeText(s, x, y); }
  c.fillStyle = color;
  c.fillText(s, x, y);
}
/** A round badge with a number or mark in it. */
export function badge(c: Ctx, s: string, x: number, y: number, fill: string, color = BONE, r = 11) {
  blob(c, x, y, r, r, fill, INK, 2);
  label(c, s, x, y + 0.5, r * 1.25, color, '');
}

function tree(c: Ctx, x: number, y: number, s: number, land: number, rng: Rng) {
  const p = LANDS[land]!;
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  blob(c, 2, 0, 9, 3, 'rgba(20,16,30,.25)');
  const dark = rng() < 0.5 ? p.leaf : p.leaf2;
  if (land === 0) {
    fillPath(c, 'M-1.5 0L-1 -8H1.5L2 0Z', '#5b4634');
    blob(c, 0, -13, 8, 8, dark, INK, 1.2);
    blob(c, -3, -15, 3, 3, p.ground);
  } else if (land === 1) {
    fillPath(c, 'M-1.5 0L0 -10L1.5 0Z', INK);
    for (const [a, w] of [[-9, 10], [-15, 8], [-21, 5]] as const) fillPath(c, `M${-w} ${a + 3}Q0 ${a - 12} ${w} ${a + 3}Q0 ${a - 1} ${-w} ${a + 3}Z`, dark, INK, 1.1);
  } else if (land === 2) {
    fillPath(c, 'M-2 0Q-1 -9 -2 -16H2Q1 -9 3 0Z', BONE, INK, 1);
    fillPath(c, 'M-11 -13Q-9 -27 0 -27Q9 -27 11 -13Q0 -17 -11 -13Z', dark, INK, 1.3);
    for (const [a, b] of [[-5, -19], [1, -22], [6, -18]] as const) blob(c, a, b, 1.5, 1.2, p.glow);
  } else {
    for (const a of [-1.15, -0.6, 0, 0.6, 1.15]) {
      c.save();
      c.rotate(a);
      fillPath(c, 'M0 0Q-6 -12 0 -25Q6 -12 0 0Z', a === 0 ? p.leaf2 : p.leaf, INK, 1.1);
      blob(c, 0, -18, 1.9, 2.6, p.glow);
      c.restore();
    }
  }
  c.restore();
}

function boulder(c: Ctx, x: number, y: number, land: number, rng: Rng) {
  const p = LANDS[land]!;
  const s = 0.95 + rng() * 0.25;
  c.save();
  c.translate(x, y);
  c.scale(rng() < 0.5 ? -s : s, s);
  blob(c, 2, 13, 27, 8, 'rgba(20,16,30,.3)');
  fillPath(c, 'M-25 13L-21 -9L-7 -21L12 -19L24 -5L25 12L8 18L-14 18Z', '#3c4a55', INK, 2.2);
  fillPath(c, 'M-25 13L-21 -9L-10 0L-14 18Z', '#2c3742');
  fillPath(c, 'M-23 -8L-7 -23L13 -21L25 -5Q16 -9 12 -4Q5 -11 0 -5Q-8 -10 -11 -2Q-17 -8 -23 -8Z', p.leaf2, INK, 1.4);
  // A worn face, as if carved.
  fillPath(c, 'M0 2H9V6H5V10H13 M16 2V11', null, p.glow, 2);
  c.restore();
}
function pool(c: Ctx, at: Point, land: number) {
  hexPath(c, at, SIZE * 0.93);
  c.fillStyle = land > 1 ? '#0f6f78' : '#5b9aa0';
  c.fill();
  c.strokeStyle = LANDS[land]!.leaf;
  c.lineWidth = 4;
  c.stroke();
  for (const r of [8, 15, 22]) {
    c.beginPath();
    c.ellipse(at.x, at.y, r, r * 0.5, 0, 0, 7);
    c.strokeStyle = r === 8 ? LANDS[land]!.glow : 'rgba(255,255,255,.35)';
    c.lineWidth = 1.8;
    c.stroke();
  }
}

/** What lies on the open ground, wilder the farther out: flowers, then ferns and standing water, then roots and lights, then bones and burning cracks. */
function wild(c: Ctx, at: Point, land: number, rng: Rng) {
  const spot = (r: number) => ({ x: at.x + (rng() - 0.5) * r * 2, y: at.y + (rng() - 0.5) * r * 1.6 });
  if (land === 0) {
    for (let i = 0; i < 5; i++) { const p = spot(26); const col = ['#fbeecb', '#e7576a', '#ffbf46'][Math.floor(rng() * 3)]!; blob(c, p.x, p.y, 2.6, 2.2, col); blob(c, p.x, p.y, 1, 0.9, INK); }
  } else if (land === 1) {
    if (rng() < 0.45) { const p = spot(12); blob(c, p.x, p.y, 17, 8, '#7fc4c4'); blob(c, p.x - 3, p.y - 1, 10, 4, '#a9dedb'); }
    for (let i = 0; i < 2; i++) { const p = spot(24); for (const a of [-1, -0.4, 0.3, 0.9]) { c.save(); c.translate(p.x, p.y); c.rotate(a); fillPath(c, 'M0 0Q-4 -8 0 -15Q4 -8 0 0Z', '#2b6f5c', INK, 0.9); c.restore(); } }
  } else if (land === 2) {
    const a = rng() * 6;
    for (const turn of [0, 2.2, 4.1]) { c.save(); c.translate(at.x, at.y); c.rotate(a + turn); fillPath(c, 'M4 0Q14 -9 22 0Q29 8 36 -2', null, '#241d50', 5); fillPath(c, 'M4 0Q14 -9 22 0Q29 8 36 -2', null, '#8a6bc4', 1.4); c.restore(); }
    for (let i = 0; i < 4; i++) { const p = spot(25); blob(c, p.x, p.y, 5, 3.4, 'rgba(88,214,197,.28)'); blob(c, p.x, p.y, 1.8, 1.5, '#9ff5e6'); }
  } else {
    let p = spot(20);
    const crack = `M${p.x - 18} ${p.y - 6}L${p.x - 7} ${p.y + 2}L${p.x + 2} ${p.y - 5}L${p.x + 12} ${p.y + 5}L${p.x + 22} ${p.y}M${p.x + 2} ${p.y - 5}L${p.x + 5} ${p.y - 15}`;
    fillPath(c, crack, null, '#4c0c2c', 6.5);
    fillPath(c, crack, null, '#ff9a3c', 2.4);
    if (rng() < 0.55) {
      p = spot(16);
      for (const [x, h] of [[-15, 24], [-5, 32], [6, 30], [16, 21]] as const) fillPath(c, `M${p.x + x} ${p.y + 9}Q${p.x + x - 10} ${p.y - h * 0.6} ${p.x + x + 7} ${p.y - h}Q${p.x + x - 1} ${p.y - h * 0.5} ${p.x + x + 5} ${p.y + 9}Z`, '#f3dfba', INK, 1.6);
    }
  }
}

/** What moves in the air over a hex: pollen near camp, then mist, then rising lights, then embers. */
export function air(c: Ctx, at: Point, land: number, now: number, salt: number) {
  if (land === 1) {
    if (salt % 3) return;
    c.globalAlpha = 0.13;
    const x = Math.sin(now / 2600 + salt) * 22;
    blob(c, at.x + x, at.y, 42, 11, '#e6fbf6');
    c.globalAlpha = 1;
    return;
  }
  const n = land === 0 ? (salt % 3 ? 0 : 1) : land === 2 ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const t = (now / [5200, 1, 4300, 2300][land]! + ((salt * 37 + i * 41) % 100) / 100) % 1;
    const x = at.x + ((salt * 17 + i * 23) % 54) - 27 + Math.sin(t * 9 + salt) * 6;
    const y = at.y + 24 - t * 62;
    const a = Math.sin(t * Math.PI);
    if (land === 2) { c.globalAlpha = a * 0.3; blob(c, x, y, 7, 7, '#58d6c5'); }
    c.globalAlpha = a * 0.95;
    blob(c, x, y, [1.8, 0, 2.2, 2.3][land]!, [1.6, 0, 2.2, 3.4][land]!, ['#fff4c4', '', '#c8fff5', '#ffb13c'][land]!);
  }
  c.globalAlpha = 1;
}

export interface Tile { hex: Hex; land: number; blocked: boolean; /** Leaves room for a place. */ clear: boolean }

/** The whole ground, drawn once at twice its size. */
export function bakeGround(tiles: Tile[], b: { x: number; y: number; w: number; h: number }, seed: number): HTMLCanvasElement {
  const image = document.createElement('canvas');
  const k = 1.7;
  image.width = Math.ceil(b.w * k);
  image.height = Math.ceil(b.h * k);
  const c = image.getContext('2d')!;
  c.scale(k, k);
  c.translate(-b.x, -b.y);
  const rng = createRng(seed * 77 + 5);
  const sorted = [...tiles].sort((p, q) => hexToPixel(p.hex, SIZE).y - hexToPixel(q.hex, SIZE).y);
  for (const t of sorted) {
    const at = hexToPixel(t.hex, SIZE);
    const p = LANDS[t.land]!;
    hexPath(c, at, SIZE + 0.6);
    c.fillStyle = p.ground;
    c.fill();
    c.globalAlpha = 0.1 + rng() * 0.45;
    c.fillStyle = p.deep;
    c.fill();
    c.globalAlpha = 1;
  }
  for (const t of sorted) {
    const at = hexToPixel(t.hex, SIZE);
    hexPath(c, at, SIZE);
    c.strokeStyle = LANDS[t.land]!.leaf;
    c.globalAlpha = 0.38;
    c.lineWidth = 1.3;
    c.stroke();
    c.globalAlpha = 1;
  }
  for (const t of sorted) {
    const at = hexToPixel(t.hex, SIZE);
    if (t.blocked) {
      const lake = (Math.imul(t.hex.q * 31 + t.hex.r * 17 + 7, seed | 1) >>> 4) % 5 === 0;
      if (lake) pool(c, at, t.land);
      else {
        tree(c, at.x - 17, at.y - 8, 1.1, t.land, rng);
        tree(c, at.x + 18, at.y - 5, 1.2, t.land, rng);
        boulder(c, at.x, at.y + 4, t.land, rng);
      }
      continue;
    }
    if (t.clear) continue;
    wild(c, at, t.land, rng);
    const n = Math.floor(rng() * 3) + (t.land > 0 ? 1 : 0);
    const spots = Array.from({ length: n }, () => ({ a: rng() * 6.3, d: 19 + rng() * 10 })).map(({ a, d }) => ({ x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d * 0.85 + 5 }));
    spots.sort((p, q) => p.y - q.y).forEach((s) => tree(c, s.x, s.y, (0.62 + rng() * 0.4) * [0.95, 1.1, 1.3, 1.15][t.land]!, t.land, rng));
    for (let i = 0; i < 4; i++) {
      const [x, y] = [at.x + (rng() - 0.5) * 50, at.y + (rng() - 0.5) * 50];
      fillPath(c, `M${x - 3} ${y - 4}L${x} ${y}L${x + 1} ${y - 6}M${x} ${y}L${x + 5} ${y - 3}`, null, LANDS[t.land]!.leaf, 1.1);
    }
  }
  return image;
}

export type Site = 'camp' | 'orchard' | 'thicket' | 'resin' | 'den' | 'ruin' | 'giant' | 'heart';

/** A place, standing on the middle of its hex. */
export function site(c: Ctx, kind: Site, at: Point, now: number, land = 0, color = RED) {
  c.save();
  c.translate(at.x, at.y);
  blob(c, 0, 11, 30, 13, 'rgba(20,16,30,.28)');
  const beat = Math.sin(now / 420);
  if (kind === 'camp') {
    for (const [x, y, s, col] of [[-15, 4, 0.8, '#d9b48a'], [15, 5, 0.85, '#9db7b4'], [0, 12, 1.15, BONE]] as const) {
      c.save();
      c.translate(x, y);
      c.scale(s, s);
      fillPath(c, 'M-17 4L0 -26L17 4Z', col, INK, 2);
      fillPath(c, 'M-5 4L0 -12L5 4Z', INK);
      fillPath(c, 'M-12 -4L0 -26L12 -4L6 -7L0 -4L-6 -7Z', RED, INK, 1.4);
      c.restore();
    }
    fillPath(c, `M-4 20Q${beat * 2} ${8 + beat} 4 20Z`, GOLD, RED, 1.5);
  } else if (kind === 'orchard') {
    for (const [x, y] of [[-15, 0], [14, -1], [0, 13]] as const) {
      fillPath(c, `M${x - 2} ${y + 2}L${x - 1} ${y - 8}H${x + 2}L${x + 3} ${y + 2}Z`, '#5b4634', INK, 1);
      blob(c, x, y - 14, 13, 11, '#6fa04f', INK, 1.8);
      for (const [a, b] of [[-5, -13], [3, -18], [5, -10]] as const) blob(c, x + a, y + b, 2.4, 2.4, '#e2553d', INK, 0.8);
    }
  } else if (kind === 'thicket') {
    for (const x of [-18, -6, 7, 18]) fillPath(c, `M${x - 3} 2V-26L${x} -33L${x + 3} -26V2Z`, '#8a6440', INK, 1.5);
    fillPath(c, 'M-24 -14H24M-24 -4H24', null, INK, 1.4);
    for (const [x, y] of [[-9, 12], [5, 12], [-2, 5]] as const) {
      fillPath(c, `M${x} ${y - 5}H${x + 20}V${y + 5}H${x}Z`, '#a5774a', INK, 1.4);
      blob(c, x, y, 5, 5, '#ecd29c', INK, 1.4);
    }
  } else if (kind === 'resin') {
    fillPath(c, 'M-20 14L-12 -22L-2 -30L12 -20L20 14Z', '#5a3d55', INK, 2);
    fillPath(c, 'M-6 -14Q3 -6 -2 6Q-6 14 3 14Q9 8 4 -4Q1 -12 -6 -14Z', GOLD, '#a8642a', 1.6);
    blob(c, 0, 15, 11, 4 + beat * 0.4, GOLD, INK, 1.4);
  } else if (kind === 'den') {
    fillPath(c, 'M-28 14L-24 -8L-10 -25L8 -27L24 -11L28 14Z', LANDS[land]!.leaf, INK, 2.4);
    fillPath(c, 'M-15 14Q-15 -12 0 -13Q15 -12 15 14Z', '#120f1b', INK, 2);
    for (const x of [-11, -5, 1, 7]) fillPath(c, `M${x} ${-9 - (x > -8 && x < 6 ? 3 : 0)}l2 7l2 -7Z`, BONE);
    const blink = now % 3400 < 140 ? 0.15 : 1;
    for (const x of [-5, 5]) blob(c, x, 3, 2.6, 2 * blink, GOLD);
  } else if (kind === 'ruin') {
    fillPath(c, 'M-22 14V-14L-16 -24L-4 -26V-14H-10V14Z', '#c9bd9f', INK, 2);
    fillPath(c, 'M22 14V-6L14 -12L8 -10V14Z', '#b7aa8b', INK, 2);
    fillPath(c, 'M-18 -12H-14V-6H-18V0 M13 -4H18V3', null, INK, 1.4);
    fillPath(c, 'M-4 -26L6 -30L9 -22L-4 -18Z', '#7b9a58', INK, 1.3);
  } else if (kind === 'heart') {
    const s = 1 + Math.max(0, Math.sin(now / 300)) * 0.09;
    for (let i = 0; i < 7; i++) {
      c.save();
      c.rotate((i / 7) * 6.28 + 0.3);
      fillPath(c, 'M4 -8Q16 -16 14 -30Q24 -18 12 -2Z', '#3f1637', INK, 1.4);
      c.restore();
    }
    c.scale(s, s);
    fillPath(c, 'M0 20Q-30 0 -19 -15Q-9 -25 0 -12Q9 -25 19 -15Q30 0 0 20Z', color, INK, 2.6);
    fillPath(c, 'M-9 -9H-3V-2H-9V4H0 M10 -9V-2H4V6', null, GOLD, 2.2);
  }
  c.restore();
}

/** The living giant: a mask in a hill, breathing. It is as wide as three hexes. */
export function giant(c: Ctx, at: Point, now: number) {
  const breath = Math.sin(now / 1100) * 1.6;
  c.save();
  c.translate(at.x, at.y + 8);
  c.scale(1.5, 1.5);
  blob(c, 0, 16, 62, 15, 'rgba(20,16,30,.4)');
  fillPath(c, `M-62 16Q-60 ${-24 - breath} -30 ${-34 - breath}Q0 ${-52 - breath} 30 ${-34 - breath}Q60 ${-24 - breath} 62 16Z`, '#1c5d5c', INK, 3);
  for (const [x, y] of [[-42, -20], [-24, -32], [-6, -38], [14, -36], [32, -28], [46, -14]] as const) fillPath(c, `M${x - 5} ${y}Q${x} ${y - 20 - breath} ${x + 6} ${y - 1}Z`, '#e7576a', INK, 1.4);
  fillPath(c, 'M-24 16V-14L-12 -26H12L24 -14V16Z', BONE, INK, 2.4);
  const open = now % 5200 < 220 ? 0.12 : 1;
  for (const x of [-11, 11]) { blob(c, x, -9, 6, 4.5 * open, INK); blob(c, x, -9, 3.6, 3 * open, GOLD); }
  fillPath(c, 'M0 -8V3H-4 M-12 9H12M-8 9V14M0 9V14M8 9V14 M-18 -2V6H-14 M18 -2V6H14', null, RED, 2);
  for (const s of [-1, 1]) fillPath(c, `M${s * 22} 2Q${s * 46} 8 ${s * 44} -16Q${s * 36} -4 ${s * 23} -8Z`, BONE, INK, 2);
  c.restore();
}

/** What a place paid this morning, floating up. `age` runs from 0 to 1. */
export function paid(c: Ctx, at: Point, text: string, age: number) {
  if (age < 0 || age > 1) return;
  c.globalAlpha = Math.min(1, (1 - age) * 2.5);
  label(c, text, at.x, at.y - 24 - age * 30, 19, '#fff4c4');
  c.globalAlpha = 1;
}

/** A stockade: one stake per wall, along the front of a hex. */
export function stakes(c: Ctx, at: Point, n: number, max: number) {
  for (let i = 0; i < max; i++) {
    const x = at.x + (i - (max - 1) / 2) * 11;
    const y = at.y + 26 - Math.abs(i - (max - 1) / 2) * 1.5;
    if (i < n) fillPath(c, `M${x - 4} ${y + 6}V${y - 8}L${x} ${y - 14}L${x + 4} ${y - 8}V${y + 6}Z`, '#c89a5b', INK, 1.6);
    else { c.globalAlpha = 0.55; fillPath(c, `M${x - 4} ${y + 6}V${y - 8}L${x} ${y - 14}L${x + 4} ${y - 8}V${y + 6}Z`, null, INK, 1.2); c.globalAlpha = 1; }
  }
}
export function flag(c: Ctx, at: Point, now: number, color = JADE) {
  const [x, y] = [at.x + 23, at.y - 30];
  const w = Math.sin(now / 300 + at.x) * 2;
  fillPath(c, `M${x} ${y + 30}V${y - 6}`, null, INK, 2.4);
  fillPath(c, `M${x} ${y - 6}Q${x + 7} ${y - 9 + w} ${x + 15} ${y - 4 + w}L${x + 10} ${y + w}L${x + 15} ${y + 6 + w}Q${x + 7} ${y + 2 + w} ${x} ${y + 6}Z`, color, INK, 1.5);
}

/** Dots along a path, moving the way it goes. */
export function trail(c: Ctx, hexes: Hex[], color: string, now: number) {
  if (hexes.length < 2) return;
  c.beginPath();
  hexes.map((h) => hexToPixel(h, SIZE)).forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.setLineDash([1, 13]);
  c.lineDashOffset = -(now / 45) % 14;
  c.strokeStyle = INK;
  c.lineWidth = 9;
  c.stroke();
  c.strokeStyle = color;
  c.lineWidth = 5.5;
  c.stroke();
  c.setLineDash([]);
}

export function boundsOf(hexes: Hex[], pad = 10) {
  const at = hexes.map((h) => hexToPixel(h, SIZE));
  const x = Math.min(...at.map((p) => p.x)) - SIZE - pad;
  const y = Math.min(...at.map((p) => p.y)) - SIZE - pad;
  return { x, y, w: Math.max(...at.map((p) => p.x)) + SIZE + pad - x, h: Math.max(...at.map((p) => p.y)) + SIZE + pad - y };
}
