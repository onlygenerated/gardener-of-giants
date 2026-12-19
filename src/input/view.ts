import type { Point } from '../hex/hex';

// Scrolling the board. The board is drawn shifted by `pan`, so a board point p shows at p + pan
// on screen. Pure functions, so the limits can be tested without a browser.

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Keeps the board in view: any hex can be scrolled to the middle of the screen, no farther. */
export function clampPan(pan: Point, view: Size, bounds: Bounds): Point {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    x: clamp(pan.x, view.width / 2 - bounds.maxX, view.width / 2 - bounds.minX),
    y: clamp(pan.y, view.height / 2 - bounds.maxY, view.height / 2 - bounds.minY),
  };
}

/** The pan that puts a board point in the middle of the screen. */
export function panToCenter(point: Point, view: Size): Point {
  return { x: view.width / 2 - point.x, y: view.height / 2 - point.y };
}

/** Converts a point on screen (relative to the board's box) to board coordinates. */
export function screenToBoard(screen: Point, pan: Point): Point {
  return { x: screen.x - pan.x, y: screen.y - pan.y };
}

// At the standard phone size the projected hex stays just over 44 px tall.
// Pan and pinch use screen pixels. Only the board plane is foreshortened.
export const TILT = 0.68;
export const TILTED_SCALE = 1.4;

export function project(p: Point, tilt: number): Point {
  return { x: p.x, y: p.y * tilt };
}

export function unproject(p: Point, tilt: number, zoom: number): Point {
  return { x: p.x / zoom, y: p.y / (zoom * tilt) };
}
