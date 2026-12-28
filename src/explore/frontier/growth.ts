import type { Point } from '../../hex/hex';
import { BONE, GOLD, INK, JADE, RED, blob, fillPath, hexPath } from './art';
import { SIZE } from './MapView';

type Ctx = CanvasRenderingContext2D;
const COLORS = [
  { floor: '#6d3f7d', leaf: '#8e3b7f', tip: '#e7576a' },
  { floor: '#7a2c5e', leaf: '#a82a5c', tip: '#ffbf46' },
  { floor: '#5e123b', leaf: '#c2313c', tip: '#ffbf46' },
];

/** The land's growth on one hex: 1 sprouts, 2 fronds, 3 a thicket with eyes in it. `size` runs from 0 to 1 as it comes up. */
export function growth(c: Ctx, at: Point, level: number, now: number, size: number, salt: number) {
  const look = COLORS[Math.min(3, level) - 1]!;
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
