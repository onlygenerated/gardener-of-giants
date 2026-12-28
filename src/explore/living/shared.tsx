import { useEffect, useRef, type ReactNode } from 'react';
import { strider } from './art';

/** No shaking for people who ask their device for less motion. */
export const CALM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The giant's way across the land: how far it is, and what is still ahead of it. */
export function March({ at, end, places, wild = 0, children }: { at: number; end: number; places: { name: string; at: number; lost: boolean }[]; wild?: number; children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef(at);
  const shown = useRef(at);
  target.current = at;
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const el = canvas.current;
      const g = el?.getContext('2d');
      if (!el || !g) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (el.width !== 64 * dpr) el.width = el.height = 64 * dpr;
      const moving = Math.min(0.02, Math.max(0, target.current - shown.current));
      shown.current = target.current < shown.current ? target.current : shown.current + moving;
      const x = Math.min(1, shown.current / end) * 100;
      el.parentElement!.style.setProperty('--living-at', `${x}%`);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, 64, 64);
      g.translate(29, 60);
      g.scale(25, 25);
      strider(g, shown.current * Math.PI, wild);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [end, wild]);
  return (
    <div className="living-march">
      <div className="living-road">
        <canvas ref={canvas} />
        {places.map((p) => (
          <span key={p.name} className={p.lost ? 'living-place is-lost' : 'living-place'} style={{ left: `${(p.at / end) * 100}%` }}>
            <i />
            {p.name}
          </span>
        ))}
      </div>
      {children}
    </div>
  );
}

export function Card({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="living-veil">
      <div className="living-card" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
        <div className="living-card-actions">{actions}</div>
      </div>
    </div>
  );
}

export function Pips({ now, max, name }: { now: number; max: number; name: string }) {
  return (
    <span className="living-pips" aria-label={`${name} ${now} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i < now ? 'is-full' : ''} />
      ))}
    </span>
  );
}

/** Starts a drawing loop on a canvas that fills its parent. The callback gets CSS pixels. */
export function useCanvas(draw: (g: CanvasRenderingContext2D, w: number, h: number, dt: number, time: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(draw);
  latest.current = draw;
  useEffect(() => {
    let raf = 0;
    let before = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const el = ref.current;
      const g = el?.getContext('2d');
      if (!el || !g) return;
      const box = el.parentElement!.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(box.width);
      const h = Math.round(box.height);
      if (el.width !== w * dpr || el.height !== h * dpr) {
        el.width = w * dpr;
        el.height = h * dpr;
      }
      const dt = Math.min(0.05, (now - before) / 1000);
      before = now;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      latest.current(g, w, h, dt, now / 1000);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return ref;
}

/** Pick one of a few finds. A find can lie on a way of its own. */
export function Pick<T extends string | number>({ title, lead, options, take }: { title: string; lead: string; options: { id: T; name: string; about: string; way?: string; line?: string }[]; take(id: T): void }) {
  return (
    <Card title={title} actions={null}>
      <p>{lead}</p>
      <div className="living-finds">
        {options.map((o) => (
          <button key={o.id} type="button" onClick={() => take(o.id)}>
            {o.way && <b className="living-way">{o.way}</b>}
            {o.line && <small>{o.line}</small>}
            <b>{o.way ? `Find: ${o.name.toLowerCase()}` : o.name}</b>
            <small>{o.about}</small>
          </button>
        ))}
      </div>
    </Card>
  );
}
