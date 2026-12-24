import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Job } from '../econ/people';

// Dragging people about. A face that can be dragged carries data-person, and a spot it can be dropped on carries
// data-drop (a job), with data-onto when someone already stands there. A mouse drags at once. A finger holds still for
// a moment first, so that a swipe starting on a face still scrolls the screen.

const HOLD_MS = 250;
/** How far a press may wander and still be a tap or a hold. */
const SLOP = 8;
/** How near the top or bottom of the screen starts it scrolling, and the most it scrolls in one frame. */
const EDGE = 64;
const SCROLL = 14;

export interface Target {
  job: Job;
  onto?: string;
}
export interface Drag {
  id: string;
  x: number;
  y: number;
  over: Target | null;
}

function targetAt(root: HTMLElement, x: number, y: number): Target | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
  if (!el || !root.contains(el)) return null;
  const drop = el.dataset.drop!;
  return { job: /^\d+$/.test(drop) ? Number(drop) : (drop as Job), onto: el.dataset.onto };
}

export function useDragPeople(onDrop: (id: string, to: Target) => void) {
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const lifted = useRef(false);
  const stop = useRef<() => void>(() => {});
  const drop = useRef(onDrop);
  drop.current = onDrop;

  useEffect(() => {
    const el = root.current!;
    // Once someone is picked up the finger moves them, not the screen. It has to be set up before the touch starts.
    const hold = (e: TouchEvent) => lifted.current && e.preventDefault();
    el.addEventListener('touchmove', hold, { passive: false });
    return () => {
      el.removeEventListener('touchmove', hold);
      stop.current();
    };
  }, []);

  const onPointerDown = (e: ReactPointerEvent) => {
    const from = (e.target as Element).closest<HTMLElement>('[data-person]');
    if (!from || e.button !== 0 || !e.isPrimary) return;
    stop.current();
    const id = from.dataset.person!;
    const touch = e.pointerType === 'touch';
    const pointer = e.pointerId;
    const start = { x: e.clientX, y: e.clientY };
    const at = { ...start };
    let moved = false;
    let frame = 0;

    const show = () => setDrag({ id, ...at, over: targetAt(root.current!, at.x, at.y) });
    const scroll = () => {
      const body = root.current!.closest<HTMLElement>('.cs-body');
      if (body && moved) {
        const { top, bottom } = body.getBoundingClientRect();
        const near = at.y < top + EDGE ? at.y - (top + EDGE) : at.y > bottom - EDGE ? at.y - (bottom - EDGE) : 0;
        const before = body.scrollTop;
        body.scrollTop += Math.round(Math.max(-1, Math.min(1, near / EDGE)) * SCROLL);
        if (body.scrollTop !== before) show();
      }
      frame = requestAnimationFrame(scroll);
    };
    const lift = () => {
      lifted.current = true;
      show();
      frame = requestAnimationFrame(scroll);
    };
    const timer = touch ? window.setTimeout(lift, HOLD_MS) : 0;

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      at.x = ev.clientX;
      at.y = ev.clientY;
      if (Math.hypot(at.x - start.x, at.y - start.y) > SLOP) {
        // A finger that moves before the hold is up is scrolling.
        if (!lifted.current && touch) return end();
        moved = true;
        if (!lifted.current) return lift();
      }
      if (lifted.current) show();
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      if (lifted.current && moved) {
        const to = targetAt(root.current!, ev.clientX, ev.clientY);
        // The tap that a browser makes of letting go is not meant for whatever is under it.
        const swallow = (c: Event) => (c.stopPropagation(), c.preventDefault());
        window.addEventListener('click', swallow, { capture: true });
        window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50);
        if (to) drop.current(id, to);
      }
      end();
    };
    const cancel = (ev: PointerEvent) => ev.pointerId === pointer && end();
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && end();
    const end = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      lifted.current = false;
      stop.current = () => {};
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    stop.current = end;
  };

  return {
    drag,
    handlers: {
      ref: root,
      onPointerDown,
      // A long press would open the browser's own menu on a face.
      onContextMenu: (e: { target: EventTarget; preventDefault(): void }) => (e.target as Element).closest('[data-person]') && e.preventDefault(),
      // A mouse would otherwise drag a picture or select text.
      onDragStart: (e: { preventDefault(): void }) => e.preventDefault(),
    },
  };
}
