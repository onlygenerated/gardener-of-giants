import { describe, expect, it } from 'vitest';
import { Layout } from '../src/board/board';
import { hexFootprint, hexToPixel, pixelToHex } from '../src/hex/hex';
import { panToCenter, project, screenToBoard, TILT, TILTED_SCALE, unproject } from '../src/input/view';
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
