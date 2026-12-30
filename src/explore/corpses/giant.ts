// The kill: one giant lying on its back, as body parts made of thick rounded lines. Rot race and Rivals both use it.
import { HEX, key, mix, toHex, toXY, type Hex } from './lib';

export type PartId = 'head' | 'shoulders' | 'chest' | 'belly' | 'hips' | 'armL' | 'armR' | 'legL' | 'legR' | 'tail';
/** One stretch of a part: from a to b with a thickness at each end. */
export type Limb = [ax: number, ay: number, bx: number, by: number, ra: number, rb: number];
export interface Part {
  id: PartId;
  name: string;
  limbs: Limb[];
  /** Where people, tags and numbers go. */
  at: { x: number; y: number };
  near: PartId[];
}

// Drawn in this order, so the chest and head lie on top.
export const PARTS: Part[] = [
  { id: 'tail', name: 'Tail', limbs: [[0, 130, 14, 215, 30, 23], [14, 215, -10, 275, 23, 17], [-10, 275, -52, 318, 17, 9]], at: { x: 8, y: 228 }, near: ['hips'] },
  { id: 'legL', name: 'Left leg', limbs: [[-52, 118, -112, 205, 50, 36], [-112, 205, -98, 285, 36, 25], [-98, 285, -128, 306, 25, 20]], at: { x: -108, y: 212 }, near: ['hips'] },
  { id: 'legR', name: 'Right leg', limbs: [[52, 118, 118, 192, 50, 36], [118, 192, 140, 275, 36, 25], [140, 275, 170, 292, 25, 20]], at: { x: 122, y: 206 }, near: ['hips'] },
  { id: 'armL', name: 'Left arm', limbs: [[-92, -178, -160, -98, 40, 32], [-160, -98, -150, -14, 32, 25], [-150, -14, -164, 16, 25, 22]], at: { x: -160, y: -86 }, near: ['shoulders'] },
  { id: 'armR', name: 'Right arm', limbs: [[95, -180, 166, -222, 40, 32], [166, -222, 158, -298, 32, 25], [158, -298, 172, -324, 25, 22]], at: { x: 164, y: -236 }, near: ['shoulders'] },
  { id: 'hips', name: 'Hips', limbs: [[-38, 98, 38, 98, 60, 60]], at: { x: 0, y: 112 }, near: ['belly', 'legL', 'legR', 'tail'] },
  { id: 'belly', name: 'Belly', limbs: [[0, 0, 0, 34, 88, 84]], at: { x: 0, y: 24 }, near: ['chest', 'hips'] },
  { id: 'shoulders', name: 'Shoulders', limbs: [[-76, -184, 78, -184, 50, 50]], at: { x: 0, y: -192 }, near: ['head', 'chest', 'armL', 'armR'] },
  { id: 'chest', name: 'Chest', limbs: [[0, -122, 0, -86, 94, 92]], at: { x: 0, y: -96 }, near: ['shoulders', 'belly'] },
  { id: 'head', name: 'Head', limbs: [[0, -276, 0, -248, 50, 40]], at: { x: 0, y: -274 }, near: ['shoulders'] },
];
export const PART = Object.fromEntries(PARTS.map((p) => [p.id, p])) as Record<PartId, Part>;
export const BODY_BOX = { x0: -215, y0: -372, x1: 215, y1: 345 };

/** How far a point is outside a stretch: below 0 is inside. */
function gap(l: Limb, x: number, y: number): number {
  const [ax, ay, bx, by, ra, rb] = l;
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t) - (ra + (rb - ra) * t);
}
export function partAt(x: number, y: number, slack = 16): PartId | null {
  let best: PartId | null = null;
  let how = slack;
  for (const p of PARTS) {
    for (const l of p.limbs) {
      const g = gap(l, x, y);
      // Later parts lie on top, so inside a part always beats what is under it.
      if (g <= 0) {
        best = p.id;
        how = 0;
      } else if (g < how) {
        best = p.id;
        how = g;
      }
    }
  }
  return best;
}
/** Which hexes lie on the body, and on which part. */
export function bodyHexes(): Map<string, { h: Hex; part: PartId }> {
  const out = new Map<string, { h: Hex; part: PartId }>();
  for (let q = -6; q <= 6; q++) {
    for (let r = -14; r <= 14; r++) {
      const p = toXY({ q, r });
      const part = partAt(p.x, p.y, 3);
      if (part) out.set(key({ q, r }), { h: { q, r }, part });
    }
  }
  return out;
}
export const hexAt = (x: number, y: number) => toHex(x, y, HEX);

export interface PartLook {
  /** What is on top: skin, meat, or bones in a hollow. */
  skin: 'hide' | 'flesh' | 'bone' | 'bare';
  /** 0 fresh, 1 gone. */
  rot: number;
}

type Ctx = CanvasRenderingContext2D;
/** A stretch as a filled shape, grown by `grow` and moved by dx, dy. */
export function limb(ctx: Ctx, l: Limb, grow: number, k = 1, dx = 0, dy = 0) {
  const [ax0, ay0, bx0, by0, ra, rb] = l;
  const ax = ax0 + dx;
  const ay = ay0 + dy;
  const bx = bx0 + dx;
  const by = by0 + dy;
  const a = Math.max(1, ra * k + grow);
  const b = Math.max(1, rb * k + grow);
  const turn = Math.atan2(by - ay, bx - ax);
  const lean = Math.acos(Math.max(-1, Math.min(1, (a - b) / Math.max(1, Math.hypot(bx - ax, by - ay)))));
  ctx.beginPath();
  ctx.arc(ax, ay, a, turn + lean, turn - lean + Math.PI * 2);
  ctx.arc(bx, by, b, turn - lean, turn + lean);
  ctx.closePath();
  ctx.fill();
}

const HIDE = { deep: '#1f4f4b', base: '#2f7a69', lit: '#58a483' };
const MEAT = { deep: '#7c2f35', base: '#b9534c', lit: '#de8571' };
const HOLLOW = { deep: '#33241f', base: '#5a3a30', lit: '#6e4a3a' };
const ROT = { deep: '#3a3440', base: '#6d6562', lit: '#8f8a6e' };

/** A stepped spiral, the giant's own markings. */
export function glyph(ctx: Ctx, x: number, y: number, s: number, flip = 1) {
  const p = [[0, 4], [0, 0], [4, 0], [4, 3], [1.5, 3], [1.5, 1.6], [2.7, 1.6]] as const;
  ctx.beginPath();
  p.forEach(([a, b], i) => (i ? ctx.lineTo(x + (a - 2) * s * flip, y + (b - 2) * s) : ctx.moveTo(x + (a - 2) * s * flip, y + (b - 2) * s)));
  ctx.stroke();
}

function noise(i: number) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function bones(ctx: Ctx, id: PartId, rot: number) {
  const pale = mix('#f1e6c9', '#cfc79f', rot);
  const edge = '#4a3428';
  const stick = (pts: number[][], w: number) => {
    for (const [color, wide] of [[edge, w + 4], [pale, w]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = wide;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x!, y!) : ctx.moveTo(x!, y!)));
      ctx.stroke();
    }
  };
  if (id === 'chest') {
    for (let i = 0; i < 5; i++) {
      const y = -160 + i * 28;
      const w = 66 - Math.abs(i - 2) * 6;
      for (const s of [-1, 1]) {
        for (const [color, wide] of [[edge, 14], [pale, 10]] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = wide;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(s * 8, y);
          ctx.quadraticCurveTo(s * w, y - 12, s * w, y + 22);
          ctx.stroke();
        }
      }
    }
    stick([[0, -172], [0, -34]], 13);
  } else if (id === 'belly' || id === 'shoulders') {
    if (id === 'shoulders') stick([[-88, -176], [-30, -196], [30, -196], [88, -178]], 13);
    else for (let i = 0; i < 5; i++) stick([[-10, -36 + i * 24], [10, -36 + i * 24]], 13);
  } else if (id === 'hips') {
    stick([[-60, 78], [-24, 112], [0, 96], [24, 112], [60, 78]], 15);
  } else if (id === 'head') {
    ctx.fillStyle = edge;
    ctx.beginPath();
    ctx.ellipse(0, -272, 40, 42, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = pale;
    ctx.beginPath();
    ctx.ellipse(0, -273, 36, 38, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = edge;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * 15, -276, 9, 11, s * 0.3, 0, 7);
      ctx.fill();
    }
    ctx.fillRect(-3, -258, 6, 10);
  } else {
    for (const l of PART[id].limbs) stick([[l[0], l[1]], [l[2], l[3]]], Math.max(7, l[5] * 0.4));
  }
}

function mask(ctx: Ctx, rot: number, eyes: boolean) {
  // The horns, then a carved face.
  for (const s of [-1, 1]) {
    for (const [color, w] of [['#2a1d18', 17], ['#c08a4a', 12], ['#e3b877', 4]] as const) {
      ctx.strokeStyle = mix(color, '#8a806a', rot * 0.5);
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s * 30, -300);
      ctx.bezierCurveTo(s * 62, -350, s * 104, -338, s * 96, -302);
      ctx.bezierCurveTo(s * 90, -280, s * 68, -288, s * 76, -304);
      ctx.stroke();
    }
  }
  const face = mix('#ead6a6', '#a79f84', rot);
  ctx.beginPath();
  ctx.moveTo(-34, -306);
  ctx.lineTo(0, -318);
  ctx.lineTo(34, -306);
  ctx.lineTo(40, -270);
  ctx.lineTo(22, -232);
  ctx.lineTo(0, -218);
  ctx.lineTo(-22, -232);
  ctx.lineTo(-40, -270);
  ctx.closePath();
  ctx.fillStyle = face;
  ctx.strokeStyle = '#3b2a20';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = mix('#cfae6c', '#857e68', rot);
  ctx.beginPath();
  ctx.moveTo(0, -318);
  ctx.lineTo(9, -262);
  ctx.lineTo(0, -218);
  ctx.lineTo(-9, -262);
  ctx.closePath();
  ctx.fill();
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#2b1c18';
    ctx.beginPath();
    ctx.moveTo(s * 11, -272);
    ctx.lineTo(s * 33, -284);
    ctx.lineTo(s * 30, -266);
    ctx.lineTo(s * 14, -260);
    ctx.closePath();
    ctx.fill();
    if (eyes) {
      ctx.fillStyle = mix('#b6a4ea', '#6b6473', rot);
      ctx.beginPath();
      ctx.arc(s * 23, -271, 6, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(s * 21, -273, 2, 0, 7);
      ctx.fill();
    }
    ctx.strokeStyle = mix('#b4412f', '#6c5a4d', rot);
    ctx.lineWidth = 3;
    glyph(ctx, s * 25, -248, 3.2, s);
  }
  ctx.strokeStyle = '#3b2a20';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-12, -238);
  ctx.lineTo(12, -238);
  ctx.stroke();
}

export function paintGiant(ctx: Ctx, look: (id: PartId) => PartLook, opts: { eyes?: boolean; heart?: boolean; wound?: PartId } = {}) {
  ctx.save();
  // Its shadow, and one dark edge around the whole body.
  ctx.fillStyle = 'rgba(20,26,18,0.28)';
  for (const p of PARTS) for (const l of p.limbs) limb(ctx, l, 9, 1, 9, 13);
  ctx.fillStyle = '#1d2b27';
  for (const p of PARTS) for (const l of p.limbs) limb(ctx, l, 4);
  let seed = 1;
  for (const p of PARTS) {
    const { skin, rot } = look(p.id);
    const set = skin === 'hide' ? HIDE : skin === 'flesh' ? MEAT : HOLLOW;
    const r = skin === 'bone' || skin === 'bare' ? rot * 0.3 : rot * 0.85;
    const deep = mix(set.deep, ROT.deep, r);
    const base = mix(set.base, ROT.base, r);
    const lit = mix(set.lit, ROT.lit, r);
    ctx.fillStyle = deep;
    for (const l of p.limbs) limb(ctx, l, 0);
    ctx.fillStyle = base;
    for (const l of p.limbs) limb(ctx, l, -3, 0.94, -2, -3);
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = lit;
    for (const l of p.limbs) limb(ctx, l, 0, 0.6, -l[4] * 0.12, -l[5] * 0.16);
    ctx.restore();
    // Fur tufts on hide, grain in meat.
    for (const l of p.limbs) {
      const n = Math.round((Math.hypot(l[2] - l[0], l[3] - l[1]) + l[4]) / 6);
      for (let i = 0; i < n * 2; i++) {
        seed++;
        const t = noise(seed);
        const rad = (l[4] + (l[5] - l[4]) * t) * Math.sqrt(noise(seed + 500)) * 0.86;
        const a = noise(seed + 900) * Math.PI * 2;
        const x = l[0] + (l[2] - l[0]) * t + Math.cos(a) * rad;
        const y = l[1] + (l[3] - l[1]) * t + Math.sin(a) * rad;
        if (skin === 'hide') {
          ctx.strokeStyle = i % 2 ? deep : lit;
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + 2, y + 4, x + (i % 3) - 1, y + 9);
          ctx.stroke();
        } else if (skin === 'flesh') {
          ctx.strokeStyle = i % 2 ? '#f0b39b' : deep;
          ctx.globalAlpha = 0.45;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x - 8, y);
          ctx.quadraticCurveTo(x, y - 4, x + 8, y + 1);
          ctx.stroke();
        }
        if (rot > 0.3 && noise(seed + 77) < (rot - 0.25) * 0.9) {
          ctx.globalAlpha = 0.75;
          ctx.fillStyle = noise(seed + 5) > 0.5 ? '#4d4254' : '#a3a35a';
          ctx.beginPath();
          ctx.ellipse(x, y, 3 + noise(seed + 3) * 5, 2 + noise(seed + 4) * 3, 0, 0, 7);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
    if (skin === 'hide') {
      ctx.strokeStyle = mix('#ecc462', '#8d8465', rot);
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      ctx.lineWidth = 5;
      if (p.id === 'chest') for (const s of [-1, 1]) glyph(ctx, s * 44, -112, 11, s);
      else if (p.id === 'belly') for (const s of [-1, 1]) glyph(ctx, s * 40, 24, 8, s);
      else if (p.id === 'hips') for (const s of [-1, 1]) glyph(ctx, s * 42, 104, 7, s);
      else if (p.id !== 'head' && p.id !== 'shoulders') {
        ctx.lineWidth = 4;
        const l = p.limbs[0]!;
        const m = p.limbs[1]!;
        glyph(ctx, (l[0] + l[2]) / 2 + (l[2] - l[0]) * 0.1, (l[1] + l[3]) / 2, l[5] * 0.17, l[2] < 0 ? -1 : 1);
        glyph(ctx, (m[0] + m[2]) / 2, (m[1] + m[3]) / 2, m[5] * 0.2, l[2] < 0 ? -1 : 1);
      }
    }
    if (skin === 'bone') bones(ctx, p.id, rot);
    if (p.id === 'head' && skin !== 'bone' && skin !== 'bare') mask(ctx, rot, opts.eyes ?? true);
    if (opts.wound === p.id) {
      ctx.fillStyle = '#4c161a';
      ctx.save();
      ctx.translate(p.at.x + 14, p.at.y + 14);
      ctx.rotate(0.6);
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 8, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#c4423c';
      ctx.beginPath();
      ctx.ellipse(0, 1, 19, 4, 0, 0, 7);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}
