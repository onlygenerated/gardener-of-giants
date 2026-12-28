import type { Point } from '../../hex/hex';
import { BONE, GOLD, INK, JADE, RED, blob, fillPath, hexPath } from './art';
import type { Temper } from './living';
import { SIZE } from './MapView';

type Ctx = CanvasRenderingContext2D;
/** By the heart it answers to, then by how full the hex is. */
const COLORS: Record<Temper | 'plain', { floor: string; leaf: string; tip: string }[]> = {
  thorn: [{ floor: '#8a2f4e', leaf: '#a8324e', tip: '#ffbf46' }, { floor: '#7c1e40', leaf: '#c2313c', tip: '#ffbf46' }, { floor: '#5e0f2c', leaf: '#d63a36', tip: '#ffe08a' }],
  spore: [{ floor: '#a26a2c', leaf: '#c07a2a', tip: '#fff2b0' }, { floor: '#94531f', leaf: '#de8a2c', tip: '#fff2b0' }, { floor: '#6e3512', leaf: '#ef9a34', tip: '#fffbe0' }],
  root: [{ floor: '#5a4596', leaf: '#6d4bab', tip: '#58d6c5' }, { floor: '#46318a', leaf: '#7a4fc4', tip: '#58d6c5' }, { floor: '#2c1c66', leaf: '#8c5ad8', tip: '#9ff5e6' }],
  plain: [{ floor: '#6d5f6d', leaf: '#7f6a7d', tip: '#e5c9b0' }, { floor: '#5f4c5e', leaf: '#8c6a84', tip: '#e5c9b0' }, { floor: '#483447', leaf: '#99708f', tip: '#f3dcc0' }],
};

/** The land's growth on one hex: 1 sprouts, 2 fronds, 3 a thicket with eyes in it. `size` runs from 0 to 1 as it comes up. */
export function growth(c: Ctx, at: Point, level: number, now: number, size: number, salt: number, temper: Temper | null) {
  const look = COLORS[temper ?? 'plain'][Math.min(3, level) - 1]!;
  hexPath(c, at, SIZE * (0.8 + 0.18 * size));
  c.globalAlpha = 0.5 + level * 0.14;
  c.fillStyle = look.floor;
  c.fill();
  c.globalAlpha = 1;
  const n = [4, 7, 11][level - 1]!;
  const tall = [15, 24, 33][level - 1]!;
  const spots = Array.from({ length: n }, (_, i) => {
    const a = i * 2.4 + salt;
    const d = 6 + Math.sqrt(i / n) * 25;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8 + 9, i };
  }).sort((a, b) => a.y - b.y);
  for (const s of spots) {
    c.save();
    c.translate(at.x + s.x, at.y + s.y);
    c.rotate(Math.sin(now / 700 + s.i + salt) * 0.13 + s.x * 0.014);
    const h = tall * size * (0.75 + ((s.i * 37) % 10) / 24);
    const w = h * 0.24;
    fillPath(c, `M0 0Q${-w} ${-h * 0.5} 0 ${-h}Q${w} ${-h * 0.5} 0 0Z`, s.i % 3 ? look.leaf : '#1b7f7b', INK, 1.2);
    blob(c, 0, -h * 0.78, h * 0.07 + 0.6, h * 0.1 + 0.6, look.tip);
    c.restore();
  }
  if (level === 3) {
    const open = (now + salt * 900) % 3600 < 150 ? 0.1 : 1;
    for (const x of [-8, 8]) { blob(c, at.x + x, at.y + 3, 6, 5 * open, INK); blob(c, at.x + x, at.y + 3, 3.4, 3.4 * open, GOLD); }
  }
}

/** Where it grows tonight: a ring of teeth closing in. On a full hex, arrows pointing out. */
export function mark(c: Ctx, at: Point, now: number, bursts: boolean, stopped: boolean) {
  const beat = 0.5 + 0.5 * Math.sin(now / 330);
  c.save();
  c.translate(at.x, at.y);
  if (stopped) {
    c.globalAlpha = 0.9;
    blob(c, 0, -2, 13, 13, JADE, INK, 2);
    fillPath(c, 'M-6 -2L-1 4L7 -7', null, BONE, 3.4);
    c.restore();
    return;
  }
  for (let i = 0; i < 6; i++) {
    c.save();
    c.rotate((i * Math.PI) / 3 + Math.PI / 6);
    c.translate(0, bursts ? -27 - beat * 5 : -31 + beat * 4);
    fillPath(c, bursts ? 'M-8 4L0 -8L8 4Z' : 'M-8 -5L0 6L8 -5Z', bursts ? GOLD : RED, INK, 2);
    c.restore();
  }
  c.restore();
}

export function burstRing(c: Ctx, at: Point, age: number) {
  if (age < 0 || age > 1) return;
  hexPath(c, at, SIZE * (0.5 + age * 2));
  c.globalAlpha = 1 - age;
  c.strokeStyle = GOLD;
  c.lineWidth = 12 * (1 - age) + 1;
  c.stroke();
  c.globalAlpha = 1;
}
