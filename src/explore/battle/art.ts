// Every figure on the big map, drawn with canvas paths. One unit is one hex size; the ground under a figure is y = 0 and up is negative.
// The look follows the visual style sheet: bone masks, glyph marks, a soft shadow, ink outlines.
import type { PartId, Side } from './kit';

export type Kind =
  | 'mossback' | 'titan' | 'rootstag' | 'burrowback' | 'puffwarden'
  | 'boar' | 'moth' | 'beetle' | 'lynx'
  | 'crawler' | 'wagon' | 'ballista' | 'mortar' | 'winch'
  | 'orchard' | 'quarry' | 'outpost' | 'camp' | 'village' | 'ruin'
  | 'crew' | 'pit' | 'lure' | 'wall' | 'site' | 'rider';

export const GIANTS: ReadonlySet<Kind> = new Set(['mossback', 'titan', 'rootstag', 'burrowback', 'puffwarden']);

export interface Pose {
  /** Seconds, for idle motion. */
  t: number;
  walking: boolean;
  /** 0 at rest, up to 1 in the middle of a blow. */
  strike: number;
  broken: readonly PartId[];
  side: Side | 'none';
  /** Silk reins and a rider: someone is steering this giant. */
  steered: boolean;
  /** 0 to 1 for things being built. */
  built?: number;
}

type C = CanvasRenderingContext2D;
const INK = '#221c18';
const BONE = '#ecdcb4';
const BONE_DARK = '#b99d6c';
const TEAM = { us: '#38b6a5', foe: '#d6432f', free: '#e6b84a', none: '#8b8268' } as const;
export const teamColor = (s: Side | 'none') => TEAM[s];

function shape(c: C, fill: string, draw: () => void, line = 0.045, ink = INK) {
  c.beginPath();
  draw();
  c.fillStyle = fill;
  c.fill();
  if (line) {
    c.lineWidth = line;
    c.strokeStyle = ink;
    c.lineJoin = 'round';
    c.stroke();
  }
}
const oval = (c: C, fill: string, x: number, y: number, rx: number, ry: number, rot = 0, line = 0.045) =>
  shape(c, fill, () => c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2), line);
const poly = (c: C, fill: string, pts: number[], line = 0.045) =>
  shape(c, fill, () => {
    c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath();
  }, line);
/** A thick bent limb with an ink edge. */
function limb(c: C, color: string, w: number, pts: number[]) {
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const [width, col] of [[w + 0.09, INK], [w, color]] as const) {
    c.beginPath();
    c.moveTo(pts[0], pts[1]);
    if (pts.length === 6) c.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
    else c.lineTo(pts[2], pts[3]);
    c.lineWidth = width;
    c.strokeStyle = col;
    c.stroke();
  }
}
const line = (c: C, color: string, w: number, pts: number[]) => {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.lineWidth = w;
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
};
/** The square spiral that marks living things. */
function glyph(c: C, x: number, y: number, s: number, color: string, w = 0.05) {
  line(c, color, w, [x + s, y + s, x - s, y + s, x - s, y - s, x + s, y - s, x + s, y + s * 0.35, x - s * 0.3, y + s * 0.35, x - s * 0.3, y - s * 0.3, x + s * 0.3, y - s * 0.3]);
}
function mask(c: C, x: number, y: number, s: number, dead: boolean, glow: string) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  poly(c, dead ? '#8d8371' : BONE, [-0.2, -0.24, 0.12, -0.3, 0.3, -0.12, 0.26, 0.12, 0.42, 0.3, 0.2, 0.36, -0.02, 0.24, -0.2, 0.06], 0.05);
  line(c, BONE_DARK, 0.035, [-0.02, -0.24, 0.12, -0.02, 0.28, 0.26]);
  poly(c, INK, [0.06, -0.06, 0.24, -0.04, 0.18, 0.05], 0);
  if (!dead) {
    c.shadowColor = glow;
    c.shadowBlur = 8;
    oval(c, glow, 0.16, -0.02, 0.045, 0.035, 0, 0);
    c.shadowBlur = 0;
  } else line(c, '#5a1d14', 0.05, [-0.12, -0.2, 0.04, 0.02, -0.06, 0.12, 0.12, 0.3]);
  c.restore();
}
function tree(c: C, x: number, y: number, s: number, a = '#4f8a4a', b = '#7bb35d') {
  line(c, '#4a3524', 0.06 * s, [x, y, x, y - 0.2 * s]);
  oval(c, a, x, y - 0.3 * s, 0.17 * s, 0.16 * s, 0, 0.03);
  oval(c, b, x - 0.04 * s, y - 0.35 * s, 0.09 * s, 0.07 * s, 0, 0);
}
function wound(c: C, x: number, y: number, s: number) {
  line(c, '#7d1f16', 0.07 * s, [x - 0.18 * s, y - 0.12 * s, x, y + 0.03 * s, x - 0.06 * s, y + 0.1 * s, x + 0.18 * s, y + 0.2 * s]);
  line(c, '#ef7a4a', 0.025 * s, [x - 0.18 * s, y - 0.12 * s, x, y + 0.03 * s, x - 0.06 * s, y + 0.1 * s, x + 0.18 * s, y + 0.2 * s]);
}
/** The rider's seat, its banner and the silk that runs to the head. */
function harness(c: C, x: number, y: number, hx: number, hy: number, p: Pose) {
  if (!p.steered) return;
  if (p.broken.includes('harness')) return;
  const col = TEAM[p.side === 'none' ? 'foe' : p.side];
  c.save();
  c.shadowColor = '#fff3d6';
  c.shadowBlur = 5;
  line(c, '#fbeecb', 0.035, [x, y - 0.1, (x + hx) / 2, Math.min(y, hy) - 0.06 + Math.sin(p.t * 3) * 0.02, hx, hy]);
  line(c, '#fbeecb', 0.03, [x, y, (x + hx) / 2 + 0.05, (y + hy) / 2 + 0.05, hx, hy + 0.1]);
  c.restore();
  poly(c, '#6d4326', [x - 0.17, y - 0.12, x + 0.17, y - 0.12, x + 0.12, y + 0.06, x - 0.12, y + 0.06], 0.035);
  oval(c, '#e2b58c', x, y - 0.25, 0.055, 0.06, 0, 0.025);
  poly(c, col, [x - 0.07, y - 0.19, x + 0.07, y - 0.19, x + 0.09, y - 0.1, x - 0.09, y - 0.1], 0.025);
  const w = Math.sin(p.t * 4) * 0.03;
  line(c, INK, 0.03, [x - 0.14, y - 0.08, x - 0.14, y - 0.62]);
  poly(c, col, [x - 0.14, y - 0.62, x - 0.42, y - 0.56 + w, x - 0.32, y - 0.49 + w, x - 0.42, y - 0.4 + w, x - 0.14, y - 0.38], 0.025);
}

const legSwing = (p: Pose, phase: number, amt = 0.12) => (p.walking ? Math.sin(p.t * 7 + phase) * amt : 0);
const lift = (p: Pose, phase: number) => (p.walking ? Math.max(0, Math.cos(p.t * 7 + phase)) * 0.09 : 0);

const giants: Partial<Record<Kind, (c: C, p: Pose) => void>> = {
  mossback(c, p) {
    const b = Math.sin(p.t * 1.6) * 0.015;
    const legsDown = p.broken.includes('legs');
    const drop = legsDown ? 0.18 : 0;
    const leg = (x: number, ph: number, col: string) => {
      const s = legSwing(p, ph);
      limb(c, legsDown ? '#4c4640' : col, 0.23, [x, -0.55 + drop, x + s, -0.06 - lift(p, ph)]);
    };
    leg(-0.45, 0, '#3f4a2f');
    leg(0.35, 2.2, '#3f4a2f');
    c.translate(0, drop + b);
    shape(c, '#59683c', () => {
      c.moveTo(-0.85, -0.5);
      c.bezierCurveTo(-0.95, -1.15, -0.4, -1.45, 0.05, -1.35);
      c.bezierCurveTo(0.45, -1.28, 0.7, -0.95, 0.68, -0.6);
      c.bezierCurveTo(0.5, -0.25, -0.6, -0.2, -0.85, -0.5);
    });
    shape(c, '#7f9a4c', () => {
      c.moveTo(-0.84, -0.72);
      c.bezierCurveTo(-0.85, -1.2, -0.35, -1.47, 0.05, -1.36);
      c.bezierCurveTo(0.4, -1.3, 0.62, -1.05, 0.66, -0.8);
      c.bezierCurveTo(0.45, -0.95, 0.3, -0.78, 0.1, -0.92);
      c.bezierCurveTo(-0.15, -0.75, -0.35, -0.98, -0.5, -0.8);
      c.bezierCurveTo(-0.65, -0.9, -0.75, -0.7, -0.84, -0.72);
    }, 0.03);
    if (p.broken.includes('back')) wound(c, -0.25, -1.1, 1.4);
    else {
      tree(c, -0.55, -1.12, 1);
      tree(c, 0.25, -1.24, 0.9, '#3f7a56', '#63a86c');
      if (!p.steered) tree(c, -0.18, -1.36, 1.25, '#5b8f3e', '#a4c65a');
    }
    glyph(c, -0.3, -0.56, 0.13, '#d9c65b');
    glyph(c, 0.1, -0.6, 0.1, '#d9c65b');
    c.translate(0, -b - drop);
    leg(-0.22, 3.1, '#59683c');
    leg(0.55, 5.2, '#59683c');
    const hx = 0.82 + p.strike * 0.22;
    const hy = -0.66 + drop + b * 2 + p.strike * 0.12;
    limb(c, '#59683c', 0.34, [0.5, -0.72 + drop, hx, hy]);
    mask(c, hx + 0.02, hy, 1, p.broken.includes('head'), '#ffd34d');
    if (!p.broken.includes('arms')) {
      limb(c, BONE, 0.07, [hx + 0.12, hy + 0.2, hx + 0.42, hy + 0.34, hx + 0.46, hy - 0.06]);
      limb(c, BONE, 0.09, [hx - 0.08, hy - 0.22, hx + 0.02, hy - 0.62, hx + 0.38, hy - 0.62]);
    } else limb(c, BONE_DARK, 0.09, [hx - 0.08, hy - 0.22, hx, hy - 0.36]);
    harness(c, -0.18, -1.38 + drop, hx, hy - 0.15, p);
  },
  titan(c, p) {
    const b = Math.sin(p.t * 1.4) * 0.02;
    const kneel = p.broken.includes('legs');
    const drop = kneel ? 0.32 : 0;
    const hide = '#6b4a55';
    const pale = '#93636a';
    const s = legSwing(p, 0, 0.16);
    limb(c, kneel ? '#48404a' : '#52383f', 0.27, [-0.2, -0.75 + drop, -0.24 - s, -0.08 - lift(p, 3)]);
    limb(c, kneel ? '#48404a' : hide, 0.29, [0.18, -0.75 + drop, 0.24 + s, -0.08 - lift(p, 0)]);
    c.translate(0, drop + b);
    const raise = p.strike;
    const arm = (x: number, back: boolean) => {
      const off = p.broken.includes('arms');
      const col = back ? '#52383f' : pale;
      if (off) return limb(c, '#48404a', 0.24, [x, -1.42, x + (back ? -0.2 : 0.12), -1.1]);
      const hx = x + (back ? 0.02 : 0.28) + raise * 0.45 + (p.walking ? Math.sin(p.t * 7 + (back ? 0 : 3)) * 0.12 : 0);
      const hy = -0.38 - Math.sin(raise * Math.PI) * 0.9;
      limb(c, col, 0.24, [x, -1.42, x + (back ? -0.25 : 0.42), -0.95, hx, hy]);
      oval(c, col, hx, hy + 0.06, 0.2, 0.17);
      if (!back) glyph(c, hx, hy + 0.06, 0.07, '#ffb35c', 0.035);
    };
    arm(-0.42, true);
    shape(c, hide, () => {
      c.moveTo(-0.3, -0.62);
      c.bezierCurveTo(-0.62, -1.05, -0.78, -1.55, -0.4, -1.68);
      c.bezierCurveTo(-0.1, -1.8, 0.4, -1.75, 0.55, -1.5);
      c.bezierCurveTo(0.62, -1.15, 0.45, -0.75, 0.3, -0.6);
      c.closePath();
    });
    shape(c, '#4d7a55', () => {
      c.moveTo(-0.6, -1.3);
      c.bezierCurveTo(-0.72, -1.75, -0.1, -1.92, 0.3, -1.72);
      c.bezierCurveTo(0.0, -1.62, -0.2, -1.6, -0.3, -1.4);
      c.bezierCurveTo(-0.42, -1.5, -0.5, -1.3, -0.6, -1.3);
    }, 0.03);
    if (p.broken.includes('back')) wound(c, -0.42, -1.45, 1.2);
    else tree(c, -0.38, -1.66, 0.8);
    glyph(c, 0.1, -1.15, 0.17, '#ff9d52', 0.06);
    mask(c, 0.36 + raise * 0.08, -1.78, 0.92, p.broken.includes('head'), '#ff6a3c');
    if (!p.broken.includes('head')) {
      limb(c, BONE, 0.06, [0.24, -2.0, 0.1, -2.2, 0.2, -2.38]);
      limb(c, BONE, 0.06, [0.42, -2.04, 0.44, -2.22, 0.62, -2.32]);
    }
    arm(0.4, false);
    harness(c, -0.12, -1.82, 0.3, -1.9, p);
  },
  rootstag(c, p) {
    const b = Math.sin(p.t * 1.8) * 0.02;
    const kneel = p.broken.includes('legs');
    const drop = kneel ? 0.3 : 0;
    const hide = '#2f7f78';
    const leg = (x: number, ph: number, col: string) => limb(c, kneel ? '#47504f' : col, 0.11, [x, -0.8 + drop, x + legSwing(p, ph, 0.2) - 0.06, -0.45, x + legSwing(p, ph, 0.24), -0.03 - lift(p, ph)]);
    leg(-0.42, 0, '#235d59');
    leg(0.3, 2.6, '#235d59');
    c.translate(0, drop + b);
    oval(c, hide, -0.08, -0.95, 0.56, 0.29, -0.08);
    line(c, '#bfe0a0', 0.05, [-0.6, -1.0, -0.78, -0.82, -0.72, -0.7]);
    if (p.broken.includes('back')) wound(c, -0.2, -1.05, 1.2);
    glyph(c, -0.2, -0.94, 0.12, '#9ff0d0');
    const hx = 0.62 + p.strike * 0.2;
    const hy = -1.55 + p.strike * 0.35;
    limb(c, hide, 0.22, [0.32, -1.0, hx - 0.06, hy + 0.1]);
    if (!p.broken.includes('arms')) {
      for (const [x, y] of [[-0.35, -0.5], [0.2, -0.62], [-0.05, -0.75], [0.42, -0.4]]) limb(c, '#8a6a43', 0.06, [hx - 0.04, hy - 0.2, hx + x * 0.5, hy - 0.42, hx + x, hy + y]);
      for (const [x, y] of [[-0.35, -0.45], [0.2, -0.57], [-0.05, -0.72], [0.42, -0.36]]) tree(c, hx + x, hy + y, 0.62, '#58a05a', '#b9dc6d');
    }
    mask(c, hx, hy, 0.82, p.broken.includes('head'), '#8bffe0');
    c.translate(0, -drop - b);
    leg(-0.28, 3.4, hide);
    leg(0.42, 5.4, hide);
    harness(c, -0.12, -1.24 + drop, hx, hy - 0.1 + drop, p);
  },
  burrowback(c, p) {
    const kneel = p.broken.includes('legs');
    const drop = kneel ? 0.1 : 0;
    const leg = (x: number, ph: number) => limb(c, kneel ? '#4a4540' : '#7a5230', 0.2, [x, -0.35, x + legSwing(p, ph), -0.05 - lift(p, ph)]);
    leg(-0.5, 0);
    leg(0.05, 2);
    leg(0.5, 4);
    c.translate(0, drop + Math.sin(p.t * 1.7) * 0.012);
    const sx = p.strike * 0.25;
    limb(c, '#8a5f39', 0.36, [0.45, -0.55, 0.85 + sx, -0.42]);
    shape(c, '#a86f2e', () => {
      c.moveTo(-0.88, -0.3);
      c.bezierCurveTo(-0.95, -1.15, -0.3, -1.3, 0, -1.28);
      c.bezierCurveTo(0.45, -1.25, 0.8, -0.85, 0.74, -0.32);
      c.closePath();
    });
    for (let i = 0; i < 4; i++) line(c, INK, 0.035, [-0.58 + i * 0.36, -0.32, -0.42 + i * 0.27, -0.85, -0.18 + i * 0.13, -1.24]);
    glyph(c, -0.38, -0.68, 0.11, '#ffe08a');
    glyph(c, 0.3, -0.68, 0.11, '#ffe08a');
    for (const [x, y] of [[-0.6, -0.98], [0.0, -1.28], [0.45, -1.06]]) poly(c, BONE, [x - 0.08, y + 0.04, x - 0.02, y - 0.24, x + 0.1, y + 0.04], 0.03);
    if (p.broken.includes('back')) wound(c, -0.05, -0.95, 1.6);
    mask(c, 0.88 + sx, -0.48, 0.95, p.broken.includes('head'), '#ffd34d');
    if (!p.broken.includes('arms')) {
      limb(c, BONE, 0.12, [0.95 + sx, -0.3, 1.3 + sx, -0.22, 1.34 + sx, -0.56]);
    }
    harness(c, -0.25, -1.26, 0.8 + sx, -0.7, p);
  },
  puffwarden(c, p) {
    const f = Math.sin(p.t * 1.5) * 0.06 - (p.broken.includes('legs') ? 0 : 0.35);
    c.translate(0, f);
    for (let i = 0; i < 5; i++) {
      const x = -0.36 + i * 0.18;
      limb(c, p.broken.includes('legs') ? '#514a55' : '#8a4a86', 0.06, [x, -0.5, x + Math.sin(p.t * 2 + i) * 0.1, -0.25, x + Math.sin(p.t * 2 + i + 0.6) * 0.14, -0.02]);
    }
    oval(c, '#b05c9d', 0, -1.0, 0.66 + p.strike * 0.08, 0.6 + p.strike * 0.08);
    oval(c, '#cf86b5', -0.14, -1.2, 0.36, 0.26, -0.3, 0);
    for (const [x, y, r] of [[-0.4, -0.85, 0.08], [0.1, -0.72, 0.1], [-0.15, -1.38, 0.07], [0.3, -1.3, 0.09], [-0.48, -1.15, 0.06]]) oval(c, '#f6d98a', x, y, r, r, 0, 0.025);
    glyph(c, -0.1, -1.02, 0.13, '#ffe9b0');
    if (p.broken.includes('back')) wound(c, -0.2, -1.2, 1.4);
    if (!p.broken.includes('arms')) for (const s of [-1, 1]) limb(c, '#8a4a86', 0.1, [s * 0.55, -0.9, s * 0.85, -0.85 - p.strike * 0.4, s * 0.8, -0.55 - p.strike * 0.7]);
    mask(c, 0.42, -0.98, 0.95, p.broken.includes('head'), '#b9ff7a');
    harness(c, -0.06, -1.58, 0.42, -1.2, p);
  },
};

const wheel = (c: C, x: number, y: number, r: number, p: Pose, rim = '#7a5a34') => {
  oval(c, rim, x, y, r, r);
  oval(c, '#c9a56a', x, y, r * 0.62, r * 0.62, 0, 0.03);
  const a = p.walking ? p.t * 6 : 0;
  for (let i = 0; i < 3; i++) {
    const k = a + (i * Math.PI) / 3;
    line(c, INK, 0.03, [x - Math.cos(k) * r * 0.6, y - Math.sin(k) * r * 0.6, x + Math.cos(k) * r * 0.6, y + Math.sin(k) * r * 0.6]);
  }
};
const flag = (c: C, x: number, y: number, h: number, p: Pose) => {
  const w = Math.sin(p.t * 4 + x) * 0.03;
  line(c, INK, 0.035, [x, y, x, y - h]);
  poly(c, TEAM[p.side], [x, y - h, x - 0.3, y - h + 0.08 + w, x, y - h + 0.2], 0.025);
};
const hut = (c: C, x: number, y: number, s: number, roof: string) => {
  poly(c, '#d8c193', [x - 0.2 * s, y, x - 0.2 * s, y - 0.22 * s, x + 0.2 * s, y - 0.22 * s, x + 0.2 * s, y], 0.03);
  poly(c, roof, [x - 0.28 * s, y - 0.2 * s, x, y - 0.5 * s, x + 0.28 * s, y - 0.2 * s], 0.03);
  poly(c, INK, [x - 0.05 * s, y, x - 0.05 * s, y - 0.13 * s, x + 0.05 * s, y - 0.13 * s, x + 0.05 * s, y], 0);
};

const others: Partial<Record<Kind, (c: C, p: Pose) => void>> = {
  boar(c, p) {
    for (const [x, ph] of [[-0.3, 0], [-0.12, 3], [0.2, 2], [0.34, 5]]) limb(c, '#46301f', 0.09, [x, -0.3, x + legSwing(p, ph), -0.03 - lift(p, ph)]);
    shape(c, '#5f4029', () => {
      c.moveTo(-0.52, -0.4);
      c.bezierCurveTo(-0.5, -0.85, 0.1, -0.95, 0.35, -0.68);
      c.bezierCurveTo(0.5, -0.45, 0.35, -0.2, 0.1, -0.22);
      c.bezierCurveTo(-0.2, -0.2, -0.5, -0.2, -0.52, -0.4);
    });
    for (let i = 0; i < 6; i++) poly(c, '#32231a', [-0.44 + i * 0.13, -0.64 - Math.sin(i * 0.6) * 0.14, -0.42 + i * 0.13, -0.88 - Math.sin(i * 0.6) * 0.14, -0.32 + i * 0.13, -0.66 - Math.sin(i * 0.6) * 0.14], 0.02);
    glyph(c, -0.12, -0.5, 0.1, '#ff7a4d', 0.04);
    mask(c, 0.45 + p.strike * 0.12, -0.42, 0.7, false, '#ffcf5a');
    limb(c, BONE, 0.05, [0.52, -0.24, 0.78, -0.18, 0.76, -0.46]);
    flag(c, -0.25, -0.75, 0.45, p);
  },
  lynx(c, p) {
    for (const [x, ph] of [[-0.3, 0], [-0.18, 3], [0.2, 2], [0.3, 5]]) limb(c, '#17554f', 0.07, [x, -0.45, x + legSwing(p, ph, 0.2), -0.02 - lift(p, ph)]);
    oval(c, '#217066', 0, -0.52, 0.42, 0.17, -0.1);
    limb(c, '#217066', 0.06, [-0.38, -0.55, -0.65, -0.6, -0.6, -0.9 + Math.sin(p.t * 3) * 0.05]);
    limb(c, '#217066', 0.13, [0.3, -0.58, 0.42, -0.78]);
    glyph(c, 0, -0.52, 0.08, '#8bffe0', 0.035);
    mask(c, 0.46 + p.strike * 0.1, -0.84, 0.55, false, '#8bffe0');
    limb(c, '#26332f', 0.05, [0.38, -0.96, 0.3, -1.2, 0.42, -1.36]);
    limb(c, '#26332f', 0.05, [0.5, -0.98, 0.52, -1.2, 0.66, -1.3]);
    flag(c, -0.1, -0.65, 0.4, p);
  },
  moth(c, p) {
    c.translate(0, -0.75 + Math.sin(p.t * 3) * 0.06);
    const flap = 0.75 + Math.sin(p.t * (p.walking ? 18 : 9)) * 0.25;
    for (const s of [-1, 1]) {
      c.save();
      c.scale(s * flap, 1);
      shape(c, '#8e3a5b', () => {
        c.moveTo(0.05, -0.1);
        c.bezierCurveTo(0.3, -0.62, 0.8, -0.6, 0.86, -0.32);
        c.bezierCurveTo(0.8, -0.05, 0.5, 0.05, 0.05, 0.05);
      });
      shape(c, '#b45d72', () => {
        c.moveTo(0.05, 0.02);
        c.bezierCurveTo(0.4, 0.05, 0.62, 0.15, 0.5, 0.42);
        c.bezierCurveTo(0.3, 0.45, 0.15, 0.3, 0.05, 0.2);
      });
      glyph(c, 0.5, -0.28, 0.1, '#ffd0c0', 0.04);
      c.restore();
    }
    oval(c, '#4c2a35', 0, 0.02, 0.09, 0.27);
    mask(c, 0.02, -0.26, 0.5, false, '#ffcf5a');
    line(c, TEAM[p.side], 0.05, [-0.09, 0.05, 0.09, 0.05]);
    line(c, TEAM[p.side], 0.05, [-0.08, 0.14, 0.08, 0.14]);
  },
  beetle(c, p) {
    for (let i = 0; i < 3; i++) for (const s of [0, 0.12]) limb(c, '#23262c', 0.05, [-0.28 + i * 0.25 + s, -0.3, -0.38 + i * 0.3 + s, -0.32, -0.42 + i * 0.32 + s + legSwing(p, i * 2 + s * 9), -0.02]);
    shape(c, '#2c3a4c', () => c.ellipse(-0.1, -0.42, 0.42, 0.3, 0, Math.PI, Math.PI * 2.02));
    line(c, INK, 0.035, [-0.1, -0.72, -0.1, -0.42]);
    glyph(c, -0.28, -0.53, 0.07, '#f2b43c', 0.035);
    glyph(c, 0.1, -0.53, 0.07, '#f2b43c', 0.035);
    mask(c, 0.4 + p.strike * 0.12, -0.42, 0.52, false, '#ffcf5a');
    limb(c, '#23262c', 0.07, [0.4, -0.58, 0.42, -0.98, 0.74, -0.86]);
    flag(c, -0.3, -0.65, 0.36, p);
  },
  crawler(c, p) {
    poly(c, '#6b4a2b', [-0.62, -0.22, -0.56, -0.5, 0.52, -0.5, 0.66, -0.22]);
    oval(c, '#b9763a', -0.18, -0.6, 0.34, 0.24);
    for (const x of [-0.34, -0.18, -0.02]) line(c, '#7a4a20', 0.035, [x, -0.82, x, -0.4]);
    poly(c, '#4a4d52', [-0.42, -0.78, -0.4, -1.12, -0.26, -1.12, -0.24, -0.8]);
    for (let i = 0; i < 3; i++) {
      const k = (p.t * 0.7 + i / 3) % 1;
      c.globalAlpha = 0.55 * (1 - k);
      oval(c, '#efe6d2', -0.33 - k * 0.3, -1.16 - k * 0.45, 0.07 + k * 0.12, 0.07 + k * 0.1, 0, 0);
      c.globalAlpha = 1;
    }
    poly(c, '#89613a', [0.2, -0.5, 0.2, -0.86, 0.5, -0.86, 0.55, -0.5]);
    poly(c, INK, [0.3, -0.76, 0.45, -0.76, 0.47, -0.64, 0.3, -0.64], 0);
    limb(c, '#8d949b', 0.05, [0.4, -0.58, 0.9 + p.strike * 0.2, -0.64]);
    poly(c, '#cfd6da', [0.86, -0.72, 1.06, -0.65, 0.86, -0.56], 0.025);
    for (const x of [-0.45, 0, 0.45]) wheel(c, x, -0.17, 0.18, p);
    flag(c, 0.02, -0.78, 0.5, p);
  },
  wagon(c, p) {
    poly(c, '#7b3b2c', [-0.52, -0.25, -0.55, -0.6, 0.45, -0.6, 0.5, -0.25]);
    line(c, '#e0b26a', 0.04, [-0.5, -0.44, 0.45, -0.44]);
    limb(c, '#5a3a20', 0.07, [-0.05, -0.62, 0.05, -0.82]);
    limb(c, '#c08a4d', 0.06, [-0.32, -0.8, 0.52, -0.9]);
    limb(c, '#5a3a20', 0.05, [0.3, -1.12, 0.52, -0.88, 0.36, -0.66]);
    oval(c, '#e2b58c', -0.34, -0.86, 0.08, 0.08, 0, 0.03);
    wheel(c, -0.34, -0.2, 0.2, p, '#5a3a20');
    wheel(c, 0.32, -0.2, 0.2, p, '#5a3a20');
    flag(c, -0.5, -0.6, 0.55, p);
  },
  ballista(c, p) {
    poly(c, '#7a5a34', [-0.42, -0.02, -0.12, -0.5, 0.12, -0.5, 0.36, -0.02, 0.22, -0.02, 0.02, -0.34, -0.26, -0.02]);
    c.save();
    c.translate(0, -0.56);
    c.rotate(-0.28);
    limb(c, '#a87c46', 0.11, [-0.55, 0, 0.62, 0]);
    limb(c, '#5a3a20', 0.08, [0.28, -0.52, 0.62, -0.1, 0.4, 0]);
    limb(c, '#5a3a20', 0.08, [0.4, 0, 0.62, 0.1, 0.28, 0.46]);
    line(c, '#f3ead2', 0.025, [0.28, -0.52, -0.3 + p.strike * 0.6, 0, 0.28, 0.46]);
    if (p.strike < 0.2) line(c, '#dfe5e8', 0.05, [-0.25, -0.02, 0.78, -0.02]);
    c.restore();
    flag(c, -0.38, -0.05, 0.75, p);
  },
  mortar(c, p) {
    poly(c, '#6b4a2b', [-0.55, -0.12, -0.5, -0.32, 0.5, -0.32, 0.55, -0.12]);
    limb(c, '#5a3a20', 0.09, [-0.3, -0.3, 0, -0.72]);
    limb(c, '#5a3a20', 0.09, [0.3, -0.3, 0, -0.72]);
    c.save();
    c.translate(0, -0.7);
    c.rotate(-0.9 + p.strike * 1.6);
    limb(c, '#a87c46', 0.1, [0.3, 0, -0.75, 0]);
    oval(c, '#837b70', -0.76, -0.1, 0.14, 0.13);
    poly(c, '#4a4d52', [0.18, -0.02, 0.44, -0.02, 0.44, 0.24, 0.18, 0.24]);
    c.restore();
    wheel(c, -0.36, -0.13, 0.14, p);
    wheel(c, 0.36, -0.13, 0.14, p);
    flag(c, 0.48, -0.25, 0.6, p);
  },
  winch(c, p) {
    poly(c, '#6f6a60', [-0.45, 0, -0.38, -0.28, 0.38, -0.28, 0.45, 0]);
    oval(c, '#8a5f39', 0, -0.46, 0.28, 0.24);
    for (let i = -2; i < 3; i++) line(c, '#efe1b8', 0.045, [i * 0.09, -0.66, i * 0.09 + 0.04, -0.27]);
    limb(c, '#4a4d52', 0.06, [0.1, -0.55, 0.62 + p.strike * 0.2, -0.8]);
    poly(c, '#dfe5e8', [0.55, -0.88, 0.84, -0.9, 0.66, -0.68], 0.025);
    flag(c, -0.4, -0.2, 0.6, p);
  },
  crew(c, p) {
    for (const [x, ph] of [[-0.2, 0], [0.06, 2], [0.28, 4]]) {
      const y = p.walking ? -Math.abs(Math.sin(p.t * 9 + ph)) * 0.05 : 0;
      poly(c, TEAM[p.side], [x - 0.09, y, x - 0.06, y - 0.27, x + 0.06, y - 0.27, x + 0.09, y], 0.03);
      oval(c, '#c98f62', x, y - 0.35, 0.075, 0.08, 0, 0.03);
      poly(c, '#d8b45e', [x - 0.14, y - 0.38, x, y - 0.5, x + 0.14, y - 0.38], 0.025);
    }
    line(c, INK, 0.035, [0.36, -0.05, 0.44, -0.45]);
    poly(c, '#b9c0c4', [0.36, -0.42, 0.54, -0.38, 0.52, -0.5, 0.4, -0.52], 0.025);
  },
  rider(c, p) {
    others.boar!(c, p);
  },
  pit(c) {
    oval(c, '#3a2a1c', 0, -0.05, 0.62, 0.34);
    oval(c, '#1c1410', 0, 0, 0.5, 0.24, 0, 0);
    for (const x of [-0.3, -0.1, 0.1, 0.3]) poly(c, '#c9a56a', [x - 0.05, 0.12, x, -0.16, x + 0.05, 0.12], 0.02);
  },
  lure(c, p) {
    oval(c, '#6d9a45', 0, -0.05, 0.55, 0.28, 0, 0.03);
    for (const [x, y, col] of [[-0.3, -0.05, '#ff7a59'], [0.0, -0.2, '#ffd34d'], [0.28, -0.02, '#e86fb0'], [-0.08, 0.08, '#ffffff'], [0.14, 0.02, '#ff7a59']] as const) {
      line(c, '#3c6a33', 0.04, [x, y + 0.06, x + Math.sin(p.t * 2 + x * 8) * 0.03, y - 0.18]);
      oval(c, col, x + Math.sin(p.t * 2 + x * 8) * 0.03, y - 0.22, 0.09, 0.08, 0, 0.025);
    }
  },
  wall(c) {
    for (const [x, y] of [[-0.55, 0], [-0.18, 0.06], [0.2, 0.06], [0.55, 0], [-0.36, -0.22], [0.02, -0.18], [0.38, -0.22]]) poly(c, y < -0.1 ? '#a59b87' : '#8d8371', [x - 0.19, y, x - 0.16, y - 0.24, x + 0.16, y - 0.26, x + 0.19, y], 0.035);
  },
  site(c, p) {
    line(c, '#8a6a43', 0.07, [-0.4, 0, -0.4, -0.5, 0.4, -0.5, 0.4, 0]);
    line(c, '#8a6a43', 0.05, [-0.4, -0.05, 0.4, -0.45]);
    const n = Math.floor((p.built ?? 0) * 4);
    for (let i = 0; i < n; i++) poly(c, '#c9a56a', [-0.35, -0.02 - i * 0.11, 0.35, -0.02 - i * 0.11, 0.35, -0.11 - i * 0.11, -0.35, -0.11 - i * 0.11], 0.02);
  },
  orchard(c) {
    for (const [x, y] of [[-0.45, -0.18], [0.4, -0.22], [0.02, -0.34]]) {
      tree(c, x, y, 1.5, '#4f8a4a', '#8fbf55');
      oval(c, '#e8562e', x - 0.08, y - 0.42, 0.045, 0.045, 0, 0);
      oval(c, '#e8562e', x + 0.1, y - 0.5, 0.045, 0.045, 0, 0);
    }
    hut(c, 0.05, 0.22, 0.95, '#b0563a');
  },
  quarry(c) {
    poly(c, '#8d8371', [-0.65, 0.1, -0.5, -0.45, -0.1, -0.6, 0.15, -0.3, 0.3, 0.1]);
    poly(c, '#aaa08b', [-0.5, -0.45, -0.1, -0.6, -0.05, -0.38, -0.4, -0.25], 0.03);
    poly(c, '#6d6557', [-0.4, 0.1, -0.35, -0.15, -0.1, -0.15, -0.05, 0.1], 0.03);
    hut(c, 0.42, 0.18, 0.95, '#6f7f86');
  },
  village(c) {
    hut(c, -0.38, -0.08, 1, '#a8733a');
    hut(c, 0.36, -0.14, 0.95, '#8a5a7a');
    hut(c, 0, 0.24, 1.1, '#b0563a');
  },
  outpost(c, p) {
    poly(c, '#7a5a34', [-0.6, 0.2, -0.6, -0.12, 0.6, -0.12, 0.6, 0.2]);
    for (let i = 0; i < 7; i++) poly(c, '#a07a48', [-0.6 + i * 0.18, -0.08, -0.52 + i * 0.18, -0.26, -0.44 + i * 0.18, -0.08], 0.025);
    poly(c, '#89613a', [-0.18, -0.12, -0.14, -0.75, 0.14, -0.75, 0.18, -0.12]);
    poly(c, '#5f7f86', [-0.28, -0.74, 0, -1.05, 0.28, -0.74]);
    flag(c, 0, -1.0, 0.4, p);
  },
  camp(c, p) {
    poly(c, '#c9b183', [-0.78, 0.12, -0.42, -0.62, -0.08, 0.12]);
    poly(c, INK, [-0.5, 0.12, -0.42, -0.2, -0.34, 0.12], 0);
    poly(c, '#dcc593', [0.02, 0.16, 0.4, -0.7, 0.8, 0.16]);
    poly(c, INK, [0.32, 0.16, 0.4, -0.2, 0.5, 0.16], 0);
    const f = Math.sin(p.t * 9) * 0.04;
    poly(c, '#ff9d3c', [-0.1, 0.34, 0, 0.02 + f, 0.1, 0.34], 0);
    poly(c, '#ffe07a', [-0.05, 0.34, 0, 0.16 + f, 0.05, 0.34], 0);
    flag(c, 0.4, -0.66, 0.5, p);
  },
  ruin(c) {
    for (const [x, h] of [[-0.4, 0.3], [-0.1, 0.18], [0.3, 0.36]]) poly(c, '#5d5247', [x - 0.12, 0.12, x - 0.1, -h, x, -h + 0.08, x + 0.1, -h - 0.05, x + 0.12, 0.12], 0.03);
    poly(c, '#352c26', [-0.55, 0.2, -0.2, 0.02, 0.2, 0.1, 0.5, 0.2], 0);
  },
};

export function drawFigure(c: C, kind: Kind, p: Pose) {
  c.save();
  (giants[kind] ?? others[kind])?.(c, p);
  c.restore();
}
/** How tall a figure stands, for bars, words and taps. */
export function heightOf(kind: Kind): number {
  switch (kind) {
    case 'titan': return 2.3;
    case 'rootstag': return 2.2;
    case 'puffwarden': return 2;
    case 'mossback': return 1.75;
    case 'burrowback': return 1.6;
    case 'moth': return 1.35;
    case 'lynx': return 1.3;
    case 'crawler': case 'wagon': case 'boar': return 1.15;
    case 'pit': case 'lure': return 0.45;
    case 'wall': case 'crew': return 0.55;
    default: return 1;
  }
}
/** Where each body part sits on the figure, for aiming marks. */
export const partSpot: Record<string, Record<PartId, [number, number]>> = {
  mossback: { head: [0.85, -0.7], arms: [1.05, -0.35], legs: [0.05, -0.18], back: [-0.45, -1.1], harness: [-0.1, -1.55] },
  titan: { head: [0.4, -1.85], arms: [0.72, -0.7], legs: [0.05, -0.3], back: [-0.45, -1.35], harness: [-0.15, -2.0] },
  rootstag: { head: [0.65, -1.5], arms: [0.65, -2.1], legs: [0.1, -0.3], back: [-0.4, -0.95], harness: [-0.1, -1.4] },
  burrowback: { head: [0.9, -0.5], arms: [1.25, -0.25], legs: [0.0, -0.12], back: [0.1, -0.85], harness: [-0.25, -1.45] },
  puffwarden: { head: [0.45, -1.3], arms: [0.8, -1.0], legs: [0.0, -0.55], back: [-0.35, -1.3], harness: [-0.05, -1.95] },
};
