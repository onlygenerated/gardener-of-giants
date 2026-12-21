import { describe, expect, it } from 'vitest';
import { Layout } from '../src/board/board';
import { hexFootprint, hexToPixel, pixelToHex } from '../src/hex/hex';
import { walkFocus, walkGlide, panToCenter, project, screenToBoard, TILT, TILTED_SCALE, unproject } from '../src/input/view';
import { board } from '../src/theme';
import { backToFront } from '../src/ui/canvas/relief';

describe('board projection', () => {
  it('keeps a 44px vertical target at phone size before zoom', () => {
    expect(hexFootprint(board.hexSizePhone * TILTED_SCALE).height * TILT).toBeGreaterThanOrEqual(44);
  });

  for (const tilt of [1, TILT]) {
    it(`picks the same hex after following the leader, dragging and zooming at tilt ${tilt}`, () => {
      const view = { width: 390, height: 844 };
      const size = board.hexSizePhone * (tilt === 1 ? 1 : TILTED_SCALE);
      for (const zoom of [board.zoomMin, 1, board.zoomMax]) {
        const leader = { q: 17, r: -4 };
        const pan = panToCenter(project(hexToPixel(leader, size * zoom), tilt), view);
        pan.x += 39;
        pan.y -= 61;
        for (const dq of [-1, 0, 1]) {
          for (const dr of [-1, 0, 1]) {
            const hex = { q: leader.q + dq, r: leader.r + dr };
            const tap = {
              x: 195 + 39 + 1.5 * dq * size * zoom,
              y: 422 - 61 + Math.sqrt(3) * (dr + dq / 2 + 0.4) * size * zoom * tilt,
            };
            expect(pixelToHex(unproject(screenToBoard(tap, pan), tilt, zoom), size)).toEqual(hex);
          }
        }
      }
    });
  }

  it('paints far props first on a shuffled board and reuses the order', () => {
    const layout = new Layout([{ q: 0, r: 1 }, { q: 1, r: 0 }, { q: -1, r: 0 }]);
    const order = backToFront(layout);
    expect(order).toEqual([2, 1, 0]);
    expect(backToFront(layout)).toBe(order);
  });
});

describe('walking camera', () => {
  it('removes alternating sideways steps and settles exactly on interruption', () => {
    const path = Array.from({ length: 7 }, (_, i) => hexToPixel({ q: i, r: -Math.floor(i / 2) }, 32));
    const focus = path.slice(1, -1).map((p, i) => walkFocus(path[i], p, path[i+2]));
    for (const p of focus) expect(p.y).toBeCloseTo(focus[0].y);
    expect(walkFocus(path[1], path[2])).toEqual(path[2]);
  });

  it('carries velocity into a bend and brakes to a stop', () => {
    const zero = { x: 0, y: 0 };
    const end = { x: 42, y: 12 };
    const halfway = walkGlide(zero, end, zero, { x: .2, y: .1 }, 190, .7);
    const turn = (t: number) => walkGlide(halfway.pan, end, halfway.speed, zero, 190, t);
    expect(turn(0)).toEqual(halfway);
    expect(turn(1)).toEqual({ pan: end, speed: zero });
  });
});
