import type { FoeKind, HeroKind } from './data';

// Every figure is drawn from paths in a box about 100 wide and 110 tall, feet at (0, 0), facing left. Carved masks,
// dark ink and bright glyph marks, after the creature sheet in docs/proposals/visual-style.

export interface Pose {
  /** Seconds, for idle movement. */
  t: number;
  /** 0 to 1 while a step or a flight is under way. */
  go: number;
  /** 0 to 1 at the height of a strike. */
  hit: number;
  /** Bogdrum: 0 to 3. Latchhorn: 1 when holding. */
  extra: number;
  glyph: string;
}

const INK = '#2a231c';
const MASK = '#e2b364';
const MASK_LIGHT = '#f6d996';
const MASK_DARK = '#a9763a';

const cache = new Map<string, Path2D>();
function path(d: string): Path2D {
  let p = cache.get(d);
  if (!p) cache.set(d, (p = new Path2D(d)));
  return p;
}

type C = CanvasRenderingContext2D;

function shape(c: C, d: string, fill: string | null, line = 3, ink = INK) {
  const p = path(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(p);
  }
  if (line) {
    c.strokeStyle = ink;
    c.lineWidth = line;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.stroke(p);
  }
}

function part(c: C, x: number, y: number, turn: number, draw: () => void, sx = 1, sy = 1) {
  c.save();
  c.translate(x, y);
  if (turn) c.rotate(turn);
  if (sx !== 1 || sy !== 1) c.scale(sx, sy);
  draw();
  c.restore();
}

/** Glyph marks glow a little, slowly. */
function glyph(c: C, d: string, color: string, t: number, width = 4) {
  c.save();
  c.globalAlpha *= 0.82 + 0.18 * Math.sin(t * 2.2);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineJoin = 'miter';
  c.lineCap = 'butt';
  c.stroke(path(d));
  c.restore();
}

function eye(c: C, x: number, y: number, color: string, r = 2.2, t = 0) {
  const shut = t % 4.3 > 4.18 ? 0.15 : 1;
  if (color[0] === '#' && r < 2.7 && color !== INK) {
    c.fillStyle = `${color}44`;
    c.beginPath();
    c.arc(x, y, r * 2.3, 0, 7);
    c.fill();
  }
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, r, r * shut, 0, 0, 7);
  c.fill();
}

function beetle(c: C, p: Pose) {
  const bob = Math.sin(p.t * 2.4) * 0.8;
  const legs = (side: number) => {
    for (let i = 0; i < 3; i++) {
      const w = Math.sin(p.go * Math.PI * 4 + i * 2 + side * 3) * (p.go ? 6 : 0);
      const x = -14 + i * 16 + side * 5;
      shape(c, `M${x} -26 L${x - 10 + i * 9} -20 L${(x - 14 + i * 13 + w).toFixed(0)} ${side ? -5 : 0}`, null, 5, side ? '#15181f' : '#262c39');
    }
  };
  legs(1);
  c.translate(0, bob);
  shape(c, 'M-20 -22 C-22 -54 4 -64 24 -58 C44 -52 50 -30 44 -18 C30 -8 -8 -8 -20 -22 Z', '#33425a');
  shape(c, 'M-14 -30 C-8 -52 10 -58 24 -54 C38 -50 44 -38 43 -30 C30 -40 0 -42 -14 -30 Z', '#4a5f7e', 0);
  shape(c, 'M4 -60 C0 -44 2 -24 8 -12', null, 2.5);
  glyph(c, 'M14 -48 H32 V-34 H20 V-41 H26 M14 -26 H20 M25 -26 H31 M36 -26 H40', p.glyph, p.t, 3.6);
  glyph(c, 'M-10 -40 H-2 V-26 H-9 V-33', p.glyph, p.t + 1, 3.2);
  legs(0);
  const jaw = p.extra ? 0.22 : p.hit * 0.45 - 0.05 + Math.sin(p.t * 1.7) * 0.03;
  part(c, -24, -36, -p.hit * 0.15, () => {
    part(c, -4, -14, -jaw, () => shape(c, 'M0 4 C-22 -2 -30 -24 -14 -46 C-16 -30 -12 -24 -7 -22 L-10 -14 C-4 -12 2 -8 6 0 Z', '#222a38'));
    part(c, 8, -14, jaw, () => shape(c, 'M-2 4 C18 -2 28 -22 14 -46 C15 -30 10 -24 5 -22 L9 -14 C3 -12 0 -8 -4 0 Z', '#2d374a'));
    shape(c, 'M-16 -16 L2 -22 L18 -15 L13 4 L1 20 L-10 5 Z', MASK);
    shape(c, 'M2 -22 L18 -15 L13 4 L1 20 Z', MASK_DARK, 0);
    shape(c, 'M-12 -14 L1 -18 L0 -8 L-10 -6 Z', MASK_LIGHT, 0);
    shape(c, 'M-11 -4 L-2 0 L-5 4 L-10 2 Z M4 0 L13 -4 L11 2 L6 4 Z', INK, 0);
    eye(c, -6, 0.5, p.glyph, 1.7, p.t);
    eye(c, 8, 0.5, p.glyph, 1.7, p.t);
    shape(c, 'M1 6 V14', null, 2);
  });
}

function moth(c: C, p: Pose) {
  const flap = Math.sin(p.t * (p.go ? 22 : 5));
  c.translate(0, -34 + Math.sin(p.t * 2.5) * 4 - p.go * 14);
  for (const s of [1, -1]) {
    c.save();
    c.scale(s * (0.78 + 0.22 * flap), 1);
    part(c, 4, 4, 0.1 * flap, () => {
      shape(c, 'M0 0 C14 0 34 8 34 22 C30 24 28 28 30 36 C20 34 12 26 4 12 Z', '#8d4d68');
      shape(c, 'M22 14 C28 18 30 22 28 28 C22 26 18 22 16 16 Z', '#c98399', 0);
    });
    shape(c, 'M2 -2 C14 -22 38 -34 60 -26 C62 -14 54 -4 50 4 C44 2 40 6 38 10 C24 12 10 10 2 4 Z', '#6d3651');
    shape(c, 'M54 -24 C58 -16 52 -6 48 0 C44 -2 42 0 39 4 C42 -8 46 -18 54 -24 Z', '#b46d86', 0);
    glyph(c, 'M14 -6 V-16 H32 V-4 H22 V-10 H27 M37 -20 H44 M37 -14 H42', p.glyph, p.t + s, 3.4);
    c.restore();
  }
  shape(c, 'M-6 -4 C-8 14 -4 30 0 38 C4 30 8 14 6 -4 Z', '#55304a');
  shape(c, 'M-6 12 H6 M-5 20 H5', null, 2);
  shape(c, 'M-11 -8 L-13 4 L-7 2 L-6 12 L0 6 L6 12 L7 2 L13 4 L11 -8 Z', '#ead7b3', 2.4);
  for (const s of [1, -1]) part(c, s * 4, -24, s * (0.1 + Math.sin(p.t * 3) * 0.06), () => shape(c, s > 0 ? 'M0 0 C4 -10 12 -16 22 -18 M7 -9 L6 -16 M12 -13 L12 -20 M17 -16 L19 -22' : 'M0 0 C-4 -10 -12 -16 -22 -18 M-7 -9 L-6 -16 M-12 -13 L-12 -20 M-17 -16 L-19 -22', null, 2.6, '#8a6236'));
  shape(c, 'M0 -28 L11 -21 L8 -8 L0 6 L-8 -8 L-11 -21 Z', MASK);
  shape(c, 'M0 -28 L11 -21 L8 -8 L0 6 Z', MASK_DARK, 0);
  shape(c, 'M-1 -24 L-8 -19 L-6 -14 L-1 -14 Z', MASK_LIGHT, 0);
  shape(c, 'M-9 -14 L-2 -9 L-6 -5 Z M9 -14 L2 -9 L6 -5 Z', INK, 0);
  eye(c, -5.4, -9.4, p.glyph, 1.7, p.t);
  eye(c, 5.4, -9.4, p.glyph, 1.7, p.t);
}

function heron(c: C, p: Pose) {
  const w = p.go ? Math.sin(p.go * Math.PI * 4) * 9 : 0;
  shape(c, `M4 -50 L${(8 + w).toFixed(0)} -26 L${(4 + w).toFixed(0)} 0 M${(4 + w).toFixed(0)} 0 h-9 M12 -50 L${(18 - w).toFixed(0)} -26 L${(14 - w).toFixed(0)} -2 M${(14 - w).toFixed(0)} -2 h-9`, null, 4, '#6b4a2b');
  c.translate(0, Math.sin(p.t * 1.6) * 1.2);
  shape(c, 'M34 -58 L56 -44 L40 -46 L50 -36 L30 -42 Z', '#173f4b');
  shape(c, 'M-8 -56 C-4 -74 22 -76 40 -56 C36 -42 12 -38 0 -44 Z', '#2b6d78');
  shape(c, 'M4 -58 C14 -70 32 -66 42 -52 C32 -46 14 -46 4 -58 Z', '#1d4e5b', 2.5);
  glyph(c, 'M12 -58 H26 V-51 H18 M30 -57 H34', p.glyph, p.t, 3.2);
  part(c, -2, -58, -p.hit * 0.7, () => {
    shape(c, 'M4 8 C-16 0 -8 -14 -14 -26 C-16 -34 -12 -38 -6 -36 C0 -28 0 -12 12 -4 Z', '#e9e2cf');
    shape(c, 'M-4 -2 l5 -3 M-7 -10 l5 -2 M-9 -18 l5 -1', null, 2, '#2b6d78');
    part(c, -10, -34, p.hit * 0.75, () => {
      shape(c, 'M6 -8 C16 -16 22 -14 30 -20 C24 -8 16 -4 6 -2 Z', '#d0523c', 2.4);
      shape(c, 'M8 -10 L-4 -13 L-12 -6 L-44 4 L-12 5 L2 6 L10 0 Z', MASK);
      shape(c, 'M-12 -1 L-44 4 L-12 5 L2 6 L10 0 Z', MASK_DARK, 0);
      shape(c, 'M-4 -10 L5 -8 L4 -4 L-7 -5 Z', MASK_LIGHT, 0);
      shape(c, 'M-9 -4 L1 -4 L-3 1 Z', INK, 0);
      eye(c, -3.6, -2.4, p.glyph, 1.7, p.t);
    });
  });
}

function mole(c: C, p: Pose) {
  c.translate(0, Math.sin(p.t * 2) * 0.8);
  shape(c, 'M-32 0 C-44 -34 -20 -66 8 -62 C38 -58 48 -26 42 0 Z', '#4d3a38');
  shape(c, 'M20 -58 L24 -66 L28 -54 L36 -58 L36 -46 L45 -46 L41 -34 L49 -30 L42 -20 Z', '#33252a', 2.4);
  shape(c, 'M-20 0 C-26 -16 -12 -24 4 -22 C18 -20 22 -8 20 0 Z', '#7a5d4f', 0);
  glyph(c, 'M12 -48 H30 V-34 H20 V-41 M12 -30 H18 M24 -26 H32', p.glyph, p.t, 3.8);
  for (const s of [0, 1]) {
    part(c, s ? 18 : -28, -8, (s ? 0.25 : -0.2) + p.hit * (s ? 0.9 : -1), () => {
      shape(c, 'M-9 -8 C-4 -16 8 -16 11 -6 L10 4 L-10 4 Z', '#5d4643');
      shape(c, 'M-10 2 L-13 15 L-5 6 L-3 18 L2 6 L6 17 L9 3 Z', '#f1e3c4', 2.4);
    });
  }
  part(c, -12, -38, Math.sin(p.t * 1.4) * 0.05, () => {
    shape(c, 'M-18 -12 L0 -20 L18 -13 L16 4 L6 16 L-6 16 L-16 5 Z', MASK);
    shape(c, 'M0 -20 L18 -13 L16 4 L6 16 L0 16 Z', MASK_DARK, 0);
    shape(c, 'M-14 -11 L-2 -16 L-2 -8 L-12 -5 Z', MASK_LIGHT, 0);
    shape(c, 'M-12 -3 H-4 M4 -3 H12', null, 3.4);
    shape(c, 'M0 2 L2 -6 L9 -9 L6 -2 L13 1 L6 4 L9 11 L2 7 L0 14 L-2 7 L-9 11 L-6 4 L-13 1 L-6 -2 L-9 -9 L-2 -6 Z', '#ff8f7a', 2.2);
  });
}

function hare(c: C, p: Pose) {
  const hop = p.go ? Math.sin(p.go * Math.PI) * 16 : 0;
  c.translate(0, -hop + Math.sin(p.t * 3) * 0.7);
  shape(c, 'M30 -20 C40 -28 44 -20 38 -12 Z', '#efe8ff', 2.4);
  shape(c, 'M-10 -8 C-14 -34 4 -46 20 -40 C38 -34 40 -10 32 0 H14 C18 -10 10 -14 4 -4 L2 0 H-12 Z', '#59467c');
  shape(c, 'M8 0 C6 -20 28 -26 34 -8 L36 0 Z', '#6d589a', 2.6);
  glyph(c, 'M8 -34 H24 V-24 H16 M16 -10 H28', p.glyph, p.t, 3.4);
  part(c, -10, -40, -p.hit * 0.3, () => {
    const ear = Math.sin(p.t * 1.9) * 0.08;
    part(c, 6, -14, 0.35 + ear, () => shape(c, 'M-5 2 C-10 -18 -6 -36 3 -44 C10 -30 9 -12 6 2 Z', '#6d589a'));
    part(c, -2, -15, -0.12 - ear, () => {
      shape(c, 'M-6 2 C-12 -18 -8 -38 1 -46 C9 -32 8 -12 6 2 Z', '#59467c');
      shape(c, 'M-2 -4 C-6 -18 -4 -30 1 -36 C5 -26 4 -14 3 -4 Z', '#cdb8f3', 0);
    });
    shape(c, 'M-14 -12 L0 -18 L15 -11 L12 6 L0 17 L-12 6 Z', '#dfe6ea');
    shape(c, 'M0 -18 L15 -11 L12 6 L0 17 Z', '#a9b4c4', 0);
    shape(c, 'M-11 -11 L-1 -15 L-1 -7 L-10 -4 Z', '#ffffff', 0);
    shape(c, 'M-10 -3 L-2 1 L-8 4 Z M10 -3 L2 1 L8 4 Z', INK, 0);
    eye(c, -6.6, 0.8, p.glyph, 1.7, p.t);
    eye(c, 6.6, 0.8, p.glyph, 1.7, p.t);
    shape(c, 'M0 4 V11 M-3 11 H3', null, 2);
  });
}

function toad(c: C, p: Pose) {
  const big = 1 + p.extra * 0.11 + Math.sin(p.t * (2 + p.extra * 3)) * (0.015 + p.extra * 0.01);
  shape(c, 'M22 0 C48 2 48 -22 30 -24 L18 -10 Z M-26 0 C-46 0 -46 -16 -30 -20 L-18 -8 Z', '#46582c');
  part(c, 0, -4, 0, () => {
    shape(c, 'M-34 2 C-46 -26 -26 -54 4 -54 C34 -54 48 -26 36 2 Z', '#6d8a37');
    shape(c, 'M-24 2 C-30 -14 -14 -26 0 -26 C16 -26 28 -14 24 2 Z', p.extra ? '#d9e47c' : '#c9c98a', 2.4);
    if (p.extra) shape(c, 'M-16 -8 H18 M-13 -15 H15', null, 1.6, '#7c8a2e');
    for (const [x, y, r] of [[28, -30, 5], [18, -44, 4], [34, -16, 3.4], [6, -48, 3]]) {
      c.fillStyle = p.extra ? p.glyph : '#94ae4d';
      c.beginPath();
      c.arc(x, y, r + p.extra * 0.6, 0, 7);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 1.8;
      c.stroke();
    }
    glyph(c, 'M14 -34 H26 M10 -40 V-30', p.glyph, p.t, 3);
  }, big, big);
  part(c, -10, -38 - p.extra * 4, -p.hit * 0.2, () => {
    shape(c, 'M-22 -8 C-24 -20 -12 -24 -8 -14 L8 -14 C12 -24 24 -20 22 -8 L18 6 L0 13 L-18 6 Z', MASK);
    shape(c, 'M0 -14 L8 -14 C12 -24 24 -20 22 -8 L18 6 L0 13 Z', MASK_DARK, 0);
    shape(c, 'M-8 -10 L-1 -10 L-2 -4 L-12 -3 Z', MASK_LIGHT, 0);
    shape(c, 'M-20 -10 A5 5 0 1 0 -10 -10 A5 5 0 1 0 -20 -10 Z M10 -10 A5 5 0 1 0 20 -10 A5 5 0 1 0 10 -10 Z', INK, 0);
    eye(c, -15, -10, p.glyph, 2.6, p.t);
    eye(c, 15, -10, p.glyph, 2.6, p.t);
    shape(c, p.hit > 0.2 ? 'M-13 3 L0 12 L13 3 Z' : 'M-13 3 L0 7 L13 3', p.hit > 0.2 ? '#8a2f3c' : null, 2.4);
  });
}

function person(c: C, kind: HeroKind, coat: string, mark: string, p: Pose) {
  const w = p.go ? Math.sin(p.go * Math.PI * 4) : 0;
  shape(c, `M-4 -30 L${(-6 - w * 9).toFixed(0)} -2 h-5 M6 -30 L${(8 + w * 9).toFixed(0)} -2 h-5`, null, 6, '#3c3126');
  c.translate(0, Math.sin(p.t * 2.1) * 0.8 - Math.abs(w) * 2);
  const wide = kind === 'bramble' ? 1.18 : 1;
  c.save();
  c.scale(wide, 1);
  shape(c, 'M-13 -58 C-6 -64 8 -64 14 -58 L19 -20 C8 -14 -8 -14 -17 -20 Z', coat);
  shape(c, 'M2 -62 C10 -62 14 -58 14 -58 L19 -20 C14 -17 8 -16 4 -16 Z', 'rgba(20,14,8,.22)', 0);
  shape(c, 'M-15 -36 C-4 -31 8 -31 17 -36', null, 4, '#4a3826');
  glyph(c, kind === 'finch' ? 'M-9 -24 V-29 H-3 M1 -24 V-29 H7' : kind === 'sage' ? 'M-9 -26 H-4 M-1 -26 H4 M7 -26 H12' : 'M-11 -24 L-6 -29 L-1 -24 L4 -29 L9 -24', mark, p.t, 2.8);
  c.restore();
  // The arm and what it holds.
  part(c, -10, -52, kind === 'bramble' ? -p.hit * 1.9 + 0.5 : -p.hit * 0.25, () => {
    if (kind === 'finch') {
      shape(c, 'M-20 -20 C-32 -8 -32 14 -20 26', null, 4, '#6b4526');
      const pull = p.hit * 9;
      shape(c, `M-20 -20 L${(-19 + pull).toFixed(0)} 3 L-20 26`, null, 1.4, '#efe6d2');
      shape(c, 'M2 0 L-20 3', null, 6, coat);
      eye(c, -21, 3, '#d9a77c', 3.6);
    } else if (kind === 'sage') {
      shape(c, 'M-34 -14 L-2 -8', null, 4.6, '#8a6a3a');
      shape(c, 'M-34 -14 l-4 -1', null, 5.4, '#e8d48a');
      shape(c, 'M2 2 L-14 -6', null, 6, coat);
      eye(c, -15, -8, '#8a5a3c', 3.6);
    } else {
      shape(c, 'M-16 6 L-34 -26', null, 5, '#5c4128');
      shape(c, 'M-28 -18 L-44 -34 C-46 -44 -34 -48 -28 -40 L-22 -24 Z', '#e9dcc0', 2.6);
      shape(c, 'M4 2 L-17 8', null, 7, coat);
      eye(c, -18, 8, '#6b432c', 4);
    }
  });
  part(c, 0, -68, 0, () => {
    shape(c, 'M-12 -8 C-12 -24 14 -26 15 -8 C16 2 8 10 1 10 C-8 10 -12 2 -12 -8 Z', kind === 'finch' ? '#d9a77c' : kind === 'sage' ? '#8a5a3c' : '#6b432c');
    if (kind === 'finch') shape(c, 'M-17 -10 C-8 -14 10 -14 21 -9 C16 -14 14 -26 2 -28 C-9 -27 -11 -16 -17 -10 Z M10 -20 C18 -30 24 -30 28 -38 C28 -26 20 -18 12 -15 Z', '#7a4a2c', 2.6);
    if (kind === 'sage') shape(c, 'M-13 -6 C-18 -28 16 -34 17 -8 C24 0 20 10 15 14 C13 2 10 -10 2 -14 C-4 -10 -10 -8 -13 -6 Z', '#3b4a34', 2.6);
    if (kind === 'bramble') shape(c, 'M-13 -8 L-16 -20 L-8 -17 L-4 -28 L3 -19 L12 -28 L13 -17 L21 -16 L16 -6 C8 -14 -4 -14 -13 -8 Z', '#2c2522', 2.6);
    eye(c, -6, -3, INK, 1.8, p.t + 1);
    eye(c, 2, -3, INK, 1.8, p.t + 1);
    shape(c, 'M-5 4 H0', null, 1.6);
  });
}

export function drawFigure(c: C, kind: FoeKind | HeroKind, pose: Pose, coat = '', mark = '') {
  c.save();
  switch (kind) {
    case 'beetle': beetle(c, pose); break;
    case 'moth': moth(c, pose); break;
    case 'heron': heron(c, pose); break;
    case 'mole': mole(c, pose); break;
    case 'hare': hare(c, pose); break;
    case 'toad': toad(c, pose); break;
    default: person(c, kind, coat, mark, pose);
  }
  c.restore();
}

/** What shows of an Underfang while it digs. */
export function drawMound(c: C, t: number, side: string) {
  const w = Math.sin(t * 9) * 1.5;
  shape(c, `M-26 0 C-20 -14 -8 ${(-20 + w).toFixed(1)} 2 -16 C14 ${(-20 - w).toFixed(1)} 22 -10 28 0 Z`, side);
  shape(c, 'M-10 -8 l5 -3 M4 -9 l6 2 M-2 -4 l4 0', null, 2.4);
}

/** A fallen creature's mask, cracked, with its marks gone dim. */
export function drawMask(c: C, mark: string) {
  shape(c, 'M-18 -14 L0 -22 L18 -14 L14 6 L0 22 L-14 6 Z', MASK);
  shape(c, 'M0 -22 L18 -14 L14 6 L0 22 Z', MASK_DARK, 0);
  shape(c, 'M-14 -12 L-2 -17 L-2 -8 L-12 -5 Z', MASK_LIGHT, 0);
  shape(c, 'M-12 -3 L-3 1 L-9 5 Z M12 -3 L3 1 L9 5 Z', INK, 0);
  shape(c, 'M6 -18 L2 -8 L7 -2 L3 8 L6 13', null, 1.8);
  shape(c, 'M-6 10 H6', null, 2.4, mark);
}
