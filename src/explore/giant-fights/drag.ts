import { useCallback, useEffect, useRef, useState, type PointerEvent as Grab } from 'react';
import type { Piece, Target } from './fight';

// Dragging a piece with a finger, a pen or a mouse. A press that does not move stays a tap, which the buttons handle.

/** How far a press moves before it is a drag, and how far above a finger the piece floats, so it can be seen. */
const STARTS = 6;
const LIFT = 34;
/** How near the edge of the board's page a drag scrolls it. */
const EDGE = 40;
/** How long it stays there first, in steps of 16 ms, so that passing over an edge scrolls nothing. */
const WAITS = 24;

export interface Held {
  piece: Piece;
  x: number;
  y: number;
  over: Target | null;
}

export function useDrag(find: (x: number, y: number) => Target | null, scroller: () => HTMLElement | null, onDrop: (piece: Piece, to: Target | null) => void) {
  const [held, setHeld] = useState<Held | null>(null);
  const live = useRef({ find, scroller, onDrop });
  live.current = { find, scroller, onDrop };
  /** A drag ends with a click on some browsers. It is not a tap. */
  const justDragged = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const grab = useCallback((piece: Piece) => (e: Grab) => {
    if (e.button || !e.isPrimary) return;
    e.stopPropagation();
    stop.current?.();
    const id = e.pointerId;
    const from = { x: e.clientX, y: e.clientY };
    const lift = e.pointerType === 'mouse' ? 0 : LIFT;
    let at: { x: number; y: number } | null = null;
    let timer = 0;
    let waited = 0;
    justDragged.current = false;
    const show = () => at && setHeld({ piece, ...at, over: live.current.find(at.x, at.y) });
    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== id) return;
      if (!at && Math.hypot(m.clientX - from.x, m.clientY - from.y) < STARTS) return;
      if (!at) {
        timer = window.setInterval(() => {
          const el = live.current.scroller();
          if (!el || !at) return;
          const r = el.getBoundingClientRect();
          const before = el.scrollTop;
          const way = at.y > r.top - EDGE && at.y < r.top + EDGE ? -1 : at.y < r.bottom && at.y > r.bottom - EDGE ? 1 : 0;
          waited = way ? waited + 1 : 0;
          if (waited > WAITS) el.scrollTop += way * 5;
          if (el.scrollTop !== before) show();
        }, 16);
      }
      at = { x: m.clientX, y: m.clientY - lift };
      show();
    };
    const end = (drop: boolean) => {
      stop.current?.();
      if (!at) return;
      justDragged.current = true;
      window.setTimeout(() => (justDragged.current = false), 60);
      setHeld(null);
      if (drop) live.current.onDrop(piece, live.current.find(at.x, at.y));
    };
    const onUp = (m: PointerEvent) => m.pointerId === id && end(true);
    const onCancel = (m: PointerEvent) => m.pointerId === id && end(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    stop.current = () => {
      window.clearInterval(timer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      stop.current = null;
    };
  }, []);
  return { held, grab, justDragged };
}
