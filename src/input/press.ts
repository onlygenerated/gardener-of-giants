import type { Point } from '../hex/hex';

// Tells a tap from a drag from a long press, for touch and mouse alike. The caller feeds it pointer
// positions and times; it says what each press turned out to be. Pure, so it can be tested without a browser.

export type PressResult =
  | { kind: 'tap'; at: Point }
  | { kind: 'longPress'; at: Point }
  | { kind: 'drag' }
  | { kind: 'none' };

export interface PressOptions {
  dragThreshold: number;
  longPressMs: number;
}

export class PressTracker {
  private start: Point | null = null;
  private startTime = 0;
  private dragging = false;
  private longPressed = false;

  private readonly options: PressOptions;

  constructor(options: PressOptions) {
    this.options = options;
  }

  get active(): boolean {
    return this.start !== null;
  }

  get isDragging(): boolean {
    return this.dragging;
  }

  down(at: Point, time: number): void {
    this.start = at;
    this.startTime = time;
    this.dragging = false;
    this.longPressed = false;
  }

  /** Returns the drag offset from the press start once the press has become a drag, else null. */
  move(at: Point): Point | null {
    if (!this.start || this.longPressed) return null;
    const dx = at.x - this.start.x;
    const dy = at.y - this.start.y;
    if (!this.dragging && Math.hypot(dx, dy) > this.options.dragThreshold) this.dragging = true;
    return this.dragging ? { x: dx, y: dy } : null;
  }

  /** Call from a timer. Fires a long press once if the press is still held in place long enough. */
  hold(time: number): PressResult {
    if (!this.start || this.dragging || this.longPressed) return { kind: 'none' };
    if (time - this.startTime < this.options.longPressMs) return { kind: 'none' };
    this.longPressed = true;
    return { kind: 'longPress', at: this.start };
  }

  up(time: number): PressResult {
    if (!this.start) return { kind: 'none' };
    const start = this.start;
    this.start = null;
    if (this.dragging) return { kind: 'drag' };
    if (this.longPressed) return { kind: 'none' };
    if (time - this.startTime >= this.options.longPressMs) return { kind: 'longPress', at: start };
    return { kind: 'tap', at: start };
  }

  cancel(): void {
    this.start = null;
    this.dragging = false;
    this.longPressed = false;
  }
}
