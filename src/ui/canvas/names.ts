import { hexToPixel, type Point } from '../../hex/hex';
import type { PlaceView } from './views';

// Where a place's name is written under its hex, and which name a tap is on. In board pixels, with no canvas, so it can
// be tested.

export function nameSpot(p: PlaceView, size: number, tilted: boolean): { x: number; y: number; px: number } {
  const c = hexToPixel(p.hex, size);
  return { x: c.x, y: c.y + size * ((tilted ? 1.4 : 0.98) + ((p.scale ?? 1) - 1) * 0.8), px: tilted ? 12 : 10 };
}

/** A letter's width as a share of its size, a little generous. */
const LETTER = 0.6;
const PAD = 4;

/** The place whose name is under a tapped point. Names stand upright on a tilted board, so they are taller in board pixels. */
export function namedAt(places: PlaceView[], at: Point, size: number, tilt: number): PlaceView | undefined {
  // The last drawn lies on top.
  return [...places].reverse().find((p) => {
    if (!p.label) return false;
    const { x, y, px } = nameSpot(p, size, tilt !== 1);
    return Math.abs(at.x - x) <= (p.label.length * px * LETTER) / 2 + PAD && at.y >= y - px / tilt - PAD && at.y <= y + (px * 0.35) / tilt + PAD;
  });
}
