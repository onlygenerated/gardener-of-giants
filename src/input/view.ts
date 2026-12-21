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

// Bounds already include the hex corners and the camera's vertical projection.
// Leave space for the top bar and bottom controls, even in landscape.
export function overviewZoom(view: Size, bounds: Bounds, normalMin: number): number {
  if (!view.width || !view.height) return normalMin;
  const inset = Math.min(84, view.height / 4);
  return Math.min(normalMin, view.width * 0.92 / (bounds.maxX - bounds.minX),
    (view.height - 2 * inset) / (bounds.maxY - bounds.minY));
}

/** Normally any hex can reach screen center. Narrow the pan limits near overview. */
export function clampPan(pan: Point, view: Size, bounds: Bounds, freedom = 1): Point {
  const axis = (value: number, size: number, lo: number, hi: number) => {
    const center = (size - lo - hi) / 2;
    const limit = (hi - lo) * freedom / 2;
    return Math.min(center + limit, Math.max(center - limit, value));
  };
  return {
    x: axis(pan.x, view.width, bounds.minX, bounds.maxX),
    y: axis(pan.y, view.height, bounds.minY, bounds.maxY),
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

// Average out alternating diagonal steps. The final point stays exact so a stop
// or encounter always brings the camera back to the leader.
export function walkFocus(previous: Point, here: Point, next?: Point): Point {
  if (!next) return here;
  return { x: (previous.x + 2 * here.x + next.x) / 4, y: (previous.y + 2 * here.y + next.y) / 4 };
}

// Cubic Hermite interpolation carries velocity across hex boundaries. Tangents
// are in pixels per millisecond. A zero end velocity brakes at the destination.
export function walkGlide(from: Point, to: Point, start: Point, end: Point, ms: number, t: number) {
  const position = (a: number, b: number, u: number, v: number) =>
    a + (b-a)*t*t*(3-2*t) + ms*t*(1-t)*((1-t)*u-t*v);
  const velocity = (a: number, b: number, u: number, v: number) =>
    (b-a)*6*t*(1-t)/ms + (1-t)*(1-3*t)*u + t*(3*t-2)*v;
  return {
    pan: { x: position(from.x,to.x,start.x,end.x), y: position(from.y,to.y,start.y,end.y) },
    speed: { x: velocity(from.x,to.x,start.x,end.x), y: velocity(from.y,to.y,start.y,end.y) },
  };
}
