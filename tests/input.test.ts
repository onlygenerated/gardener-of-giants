import { describe, expect, it } from 'vitest';
import { PressTracker } from '../src/input/press';
import { clampPan, overviewZoom, panToCenter, screenToBoard } from '../src/input/view';

const opts = { dragThreshold: 8, longPressMs: 450 };

describe('press tracker', () => {
  it('reads a short still press as a tap where it started', () => {
    const t = new PressTracker(opts);
    t.down({ x: 10, y: 20 }, 0);
    expect(t.move({ x: 13, y: 22 })).toBeNull();
    expect(t.up(120)).toEqual({ kind: 'tap', at: { x: 10, y: 20 } });
  });

  it('turns a press into a drag past the threshold and never taps', () => {
    const t = new PressTracker(opts);
    t.down({ x: 0, y: 0 }, 0);
    expect(t.move({ x: 20, y: 0 })).toEqual({ x: 20, y: 0 });
    // Coming back near the start is still a drag.
    expect(t.move({ x: 1, y: 0 })).toEqual({ x: 1, y: 0 });
    expect(t.up(100)).toEqual({ kind: 'drag' });
  });

  it('fires a long press once from the timer, then the release does nothing', () => {
    const t = new PressTracker(opts);
    t.down({ x: 5, y: 5 }, 0);
    expect(t.hold(200)).toEqual({ kind: 'none' });
    expect(t.hold(460)).toEqual({ kind: 'longPress', at: { x: 5, y: 5 } });
    expect(t.hold(600)).toEqual({ kind: 'none' });
    expect(t.up(700)).toEqual({ kind: 'none' });
  });

  it('reads a long hold as a long press on release if the timer missed it', () => {
    const t = new PressTracker(opts);
    t.down({ x: 5, y: 5 }, 0);
    expect(t.up(500)).toEqual({ kind: 'longPress', at: { x: 5, y: 5 } });
  });

  it('does not long press once dragging', () => {
    const t = new PressTracker(opts);
    t.down({ x: 0, y: 0 }, 0);
    t.move({ x: 0, y: 30 });
    expect(t.hold(1000)).toEqual({ kind: 'none' });
  });

  it('forgets a cancelled press', () => {
    const t = new PressTracker(opts);
    t.down({ x: 0, y: 0 }, 0);
    t.cancel();
    expect(t.active).toBe(false);
    expect(t.up(50)).toEqual({ kind: 'none' });
  });
});

describe('board view', () => {
  const bounds = { minX: -200, minY: -150, maxX: 200, maxY: 150 };
  const view = { width: 400, height: 300 };

  it('centers a point', () => {
    expect(panToCenter({ x: 0, y: 0 }, view)).toEqual({ x: 200, y: 150 });
  });

  it('lets every edge of the board reach the middle of the screen, no farther', () => {
    expect(clampPan({ x: 9999, y: 9999 }, view, bounds)).toEqual({ x: 400, y: 300 });
    expect(clampPan({ x: -9999, y: -9999 }, view, bounds)).toEqual({ x: 0, y: 0 });
    expect(clampPan({ x: 120, y: 80 }, view, bounds)).toEqual({ x: 120, y: 80 });
  });

  it('maps a screen point back through the pan', () => {
    expect(screenToBoard({ x: 210, y: 160 }, { x: 200, y: 150 })).toEqual({ x: 10, y: 10 });
  });
});

describe('whole-map overview', () => {
  for (const tilt of [1, 0.68]) {
    for (const view of [{ width: 390, height: 790 }, { width: 790, height: 390 }]) {
      it(`fits and centers a tall map at tilt ${tilt} and width ${view.width}`, () => {
        const bounds = { minX: -800, maxX: 1000, minY: -2000 * tilt, maxY: 1600 * tilt };
        const z = overviewZoom(view, bounds, 0.6);
        expect(z).toBeLessThan(0.6);
        const scaled = { minX: bounds.minX * z, maxX: bounds.maxX * z, minY: bounds.minY * z, maxY: bounds.maxY * z };
        const pan = clampPan({ x: 900, y: -1200 }, view, scaled, 0);
        expect(pan.x + scaled.minX).toBeCloseTo(view.width - pan.x - scaled.maxX);
        expect(pan.y + scaled.minY).toBeCloseTo(view.height - pan.y - scaled.maxY);
        expect(pan.x + scaled.minX).toBeGreaterThan(0);
        expect(pan.y + scaled.minY).toBeGreaterThanOrEqual(83.99);
      });
    }
  }
});
