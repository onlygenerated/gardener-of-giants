import { useEffect, useRef } from 'react';
import { clamp } from './lib';

export interface View {
  /** Screen px for one world unit. */
  scale: number;
  w: number;
  h: number;
  x: number;
  y: number;
}
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The picture everything is played on: a canvas that draws every frame, drags, pinches, wheels and taps. */
export function Stage({
  draw,
  box,
  minScale = 0,
  focus,
  onTap,
  label,
}: {
  draw(ctx: CanvasRenderingContext2D, t: number, view: View): void;
  box: Box;
  /** Never open smaller than this. The view then follows `focus`. */
  minScale?: number;
  focus?: { x: number; y: number } | null;
  onTap?(x: number, y: number): void;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ draw, box, minScale, focus, onTap });
  live.current = { draw, box, minScale, focus, onTap };
  const cam = useRef({ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2, zoom: 1, held: 0 });
  const focusKey = focus ? `${focus.x},${focus.y}` : '';
  useEffect(() => {
    // A new thing to look at takes the camera back from a drag.
    cam.current.held = 0;
  }, [focusKey]);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let view: View = { scale: 1, w: 1, h: 1, x: 0, y: 0 };
    const measure = () => {
      const { box: b, minScale: m } = live.current;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const fit = Math.min(w / (b.x1 - b.x0), h / (b.y1 - b.y0));
      const scale = Math.max(fit, m) * cam.current.zoom;
      const c = cam.current;
      const hx = w / scale / 2;
      const hy = h / scale / 2;
      c.x = b.x1 - b.x0 <= hx * 2 ? (b.x0 + b.x1) / 2 : clamp(c.x, b.x0 + hx, b.x1 - hx);
      c.y = b.y1 - b.y0 <= hy * 2 ? (b.y0 + b.y1) / 2 : clamp(c.y, b.y0 + hy, b.y1 - hy);
      view = { scale, w, h, x: c.x, y: c.y };
    };
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const f = live.current.focus;
      if (f && !cam.current.held) {
        cam.current.x += (f.x - cam.current.x) * 0.12;
        cam.current.y += (f.y - cam.current.y) * 0.12;
      }
      measure();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(w / 2, h / 2);
      ctx.scale(view.scale, view.scale);
      ctx.translate(-view.x, -view.y);
      live.current.draw(ctx, t / 1000, view);
    };
    raf = requestAnimationFrame(frame);

    const fingers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let many = false;
    const at = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const world = (p: { x: number; y: number }) => ({
      x: view.x + (p.x - view.w / 2) / view.scale,
      y: view.y + (p.y - view.h / 2) / view.scale,
    });
    const zoomBy = (k: number, p: { x: number; y: number }) => {
      const before = world(p);
      cam.current.zoom = clamp(cam.current.zoom * k, 0.7, 3);
      cam.current.held = 1;
      measure();
      const after = world(p);
      cam.current.x += before.x - after.x;
      cam.current.y += before.y - after.y;
      measure();
    };
    const down = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      if (!fingers.size) {
        moved = 0;
        many = false;
      }
      fingers.set(e.pointerId, at(e));
      if (fingers.size > 1) many = true;
    };
    const move = (e: PointerEvent) => {
      const was = fingers.get(e.pointerId);
      if (!was) return;
      const now = at(e);
      if (fingers.size === 1) {
        moved += Math.hypot(now.x - was.x, now.y - was.y);
        if (moved > 8) {
          cam.current.x -= (now.x - was.x) / view.scale;
          cam.current.y -= (now.y - was.y) / view.scale;
          cam.current.held = 1;
        }
      } else {
        const other = [...fingers].find(([id]) => id !== e.pointerId)![1];
        const k = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y));
        zoomBy(k, { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 });
      }
      fingers.set(e.pointerId, now);
    };
    const up = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && !fingers.size && !many && moved <= 8) {
        const p = world(at(e));
        live.current.onTap?.(p.x, p.y);
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * 0.0015), at(e));
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    // For checking the page by script: where a world point is on the screen.
    (window as unknown as { corpsesAt?: unknown }).corpsesAt = (x: number, y: number) => {
      const r = canvas.getBoundingClientRect();
      return { x: r.left + view.w / 2 + (x - view.x) * view.scale, y: r.top + view.h / 2 + (y - view.y) * view.scale };
    };
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
    };
  }, []);

  return <canvas ref={ref} className="corpses-canvas" role="img" aria-label={label} />;
}
