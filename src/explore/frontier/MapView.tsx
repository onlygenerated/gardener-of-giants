import { useEffect, useRef } from 'react';
import { pixelToHex, type Hex, type Point } from '../../hex/hex';

/** The size every map in this sandbox is drawn at before the camera: center of a hex to a corner. */
export const SIZE = 40;

export interface Bounds { x: number; y: number; w: number; h: number }

interface Props {
  bounds: Bounds;
  paint(c: CanvasRenderingContext2D, now: number, zoom: number): void;
  onTap(h: Hex, p: Point): void;
  /** Slides here whenever `key` changes. */
  focus?: Point & { key: string };
  label: string;
}

/** A canvas map: drag to pan, pinch or wheel to zoom, tap to pick a hex. It starts as wide as the screen. */
export function MapView(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  live.current = props;
  const cam = useRef({ x: 0, y: 0, k: 0, tx: 0, ty: 0, moving: false });
  const size = useRef({ w: 1, h: 1 });

  const clamp = () => {
    const { bounds: b } = live.current;
    const c = cam.current;
    const { w, h } = size.current;
    const fit = Math.min(w / b.w, h / b.h);
    const wide = w / b.w;
    c.k = Math.max(Math.min(fit, wide), Math.min(2.2, c.k));
    const hold = (v: number, lo: number, len: number, view: number) => (len <= view ? lo + len / 2 : Math.max(lo + view / 2, Math.min(lo + len - view / 2, v)));
    c.x = hold(c.x, b.x, b.w, w / c.k);
    c.y = hold(c.y, b.y, b.h, h / c.k);
  };

  useEffect(() => {
    const el = box.current!;
    const cv = canvas.current!;
    const start = () => {
      const { bounds: b, focus } = live.current;
      const { w, h } = size.current;
      // Fill the screen's width on a phone, and show the whole height where there is room.
      cam.current.k = Math.min(w / b.w, Math.max(h / b.h, 0.95));
      cam.current.x = focus?.x ?? b.x + b.w / 2;
      cam.current.y = focus?.y ?? b.y + b.h / 2;
      clamp();
    };
    const fit = () => {
      const r = el.getBoundingClientRect();
      const first = size.current.w === 1;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      size.current = { w: Math.max(2, r.width), h: Math.max(2, r.height) };
      cv.width = Math.round(size.current.w * dpr);
      cv.height = Math.round(size.current.h * dpr);
      if (first) start();
      else clamp();
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const c = cv.getContext('2d')!;
      const m = cam.current;
      if (m.moving) {
        m.x += (m.tx - m.x) * 0.12;
        m.y += (m.ty - m.y) * 0.12;
        const [px, py] = [m.x, m.y];
        clamp();
        if ((Math.abs(m.tx - m.x) < 0.5 || px !== m.x) && (Math.abs(m.ty - m.y) < 0.5 || py !== m.y)) m.moving = false;
      }
      const dpr = cv.width / size.current.w;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = '#1d2130';
      c.fillRect(0, 0, cv.width, cv.height);
      const k = m.k * dpr;
      c.setTransform(k, 0, 0, k, cv.width / 2 - m.x * k, cv.height / 2 - m.y * k);
      live.current.paint(c, now, m.k);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      seen.disconnect();
    };
  }, []);

  const key = props.focus?.key;
  useEffect(() => {
    const f = live.current.focus;
    if (f) Object.assign(cam.current, { tx: f.x, ty: f.y, moving: true });
  }, [key]);

  // Fingers and the mouse.
  const down = useRef(new Map<number, Point>());
  const drag = useRef({ far: false, pinch: 0 });
  const at = (e: { clientX: number; clientY: number }): Point => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const world = (p: Point): Point => {
    const { w, h } = size.current;
    const m = cam.current;
    return { x: (p.x - w / 2) / m.k + m.x, y: (p.y - h / 2) / m.k + m.y };
  };
  const zoomAt = (p: Point, by: number) => {
    const before = world(p);
    cam.current.k *= by;
    clamp();
    const after = world(p);
    cam.current.x += before.x - after.x;
    cam.current.y += before.y - after.y;
    cam.current.moving = false;
    clamp();
  };
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(at(e), Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  return (
    <div
      ref={box}
      className="frontier-map"
      role="application"
      aria-label={props.label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        if (down.current.size === 0) drag.current = { far: false, pinch: 0 };
        down.current.set(e.pointerId, at(e));
      }}
      onPointerMove={(e) => {
        const old = down.current.get(e.pointerId);
        if (!old) return;
        const p = at(e);
        if (down.current.size === 1) {
          if (!drag.current.far && Math.hypot(p.x - old.x, p.y - old.y) < 8) return;
          drag.current.far = true;
          cam.current.x -= (p.x - old.x) / cam.current.k;
          cam.current.y -= (p.y - old.y) / cam.current.k;
          cam.current.moving = false;
          clamp();
        }
        down.current.set(e.pointerId, p);
        if (down.current.size === 2) {
          const [a, b] = [...down.current.values()] as [Point, Point];
          const gap = Math.hypot(a.x - b.x, a.y - b.y);
          if (drag.current.pinch) zoomAt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, gap / drag.current.pinch);
          drag.current = { far: true, pinch: gap };
        }
      }}
      onPointerUp={(e) => {
        const was = down.current.delete(e.pointerId);
        if (down.current.size) drag.current.pinch = 0;
        else if (was && !drag.current.far) {
          const p = world(at(e));
          props.onTap(pixelToHex(p, SIZE), p);
        }
      }}
      onPointerCancel={(e) => down.current.delete(e.pointerId)}
    >
      <canvas ref={canvas} />
    </div>
  );
}
