import type { Point } from '../../hex/hex';
import { BONE, GOLD, INK, blob, fillPath } from './art';

type Ctx = CanvasRenderingContext2D;

/** Pieces flying out of a hex and falling. `age` runs from 0 to 1. */
export function shards(c: Ctx, at: Point, age: number, colors: string[], n = 14, far = 74) {
  if (age <= 0 || age >= 1) return;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + at.x;
    const d = far * (0.45 + ((i * 29) % 11) / 18) * (1 - (1 - age) ** 2);
    const lift = Math.sin(age * Math.PI) * (26 + ((i * 13) % 20));
    c.save();
    c.translate(at.x + Math.cos(a) * d, at.y + Math.sin(a) * d * 0.7 - lift);
    c.rotate(a + age * 9);
    c.globalAlpha = Math.min(1, (1 - age) * 2.2);
    fillPath(c, 'M-4 6L0 -9L5 5Z', colors[i % colors.length]!, INK, 1.3);
    c.restore();
  }
  c.globalAlpha = 1;
}
/** How far the whole picture jumps, dying down over half a second. */
export function shake(c: Ctx, ms: number, strength: number) {
  if (ms < 0 || ms > 520) return;
  const s = strength * (1 - ms / 520) ** 2;
  c.translate(Math.sin(ms / 17) * s, Math.cos(ms / 13) * s * 0.7);
}
/** Dust kicked up behind something that walks. */
export function dust(c: Ctx, at: Point, now: number, salt: number) {
  for (let i = 0; i < 4; i++) {
    const t = (now / 900 + i / 4 + salt * 0.3) % 1;
    c.globalAlpha = 0.5 * (1 - t);
    blob(c, at.x + Math.sin(i * 5 + salt) * 24, at.y + 22 - t * 13, 5 + t * 9, 3 + t * 6, BONE);
  }
  c.globalAlpha = 1;
}
/** A raid striking a place: claws rake across it, or they break on it. */
export function clash(c: Ctx, at: Point, ms: number, taken: boolean) {
  const age = ms / 900;
  if (age < 0 || age > 1) return;
  c.save();
  c.translate(at.x, at.y);
  c.globalAlpha = 1 - age ** 3;
  if (taken) {
    for (const [i, x] of [-17, 0, 17].entries()) {
      const t = Math.max(0, Math.min(1, (age - i * 0.09) * 4));
      if (!t) continue;
      const [x0, y0, x1, y1] = [x + 17, -40, x + 17 - 34 * t, -40 + 78 * t];
      for (const [col, w] of [[INK, 13], ['#e0323c', 8], [BONE, 3]] as const) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
    }
  } else {
    const r = 20 + 32 * Math.min(1, age * 3);
    for (const [col, w] of [[INK, 11], [GOLD, 6]] as const) { c.strokeStyle = col; c.lineWidth = w * (1 - age * 0.7); c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
  }
  c.restore();
  shards(c, at, Math.min(1, age * 1.15), taken ? ['#c89a5b', '#e0323c', '#8a6440'] : [GOLD, BONE], 16, 84);
}
