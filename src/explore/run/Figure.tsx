import { useEffect, useRef } from 'react';
import { drawFigure, heightOf, type Kind, type Pose } from './figures';

/** One drawn figure, such as the giant or a machine, that breathes or walks on its own canvas. `unit` is its hex size in pixels. */
export function Figure({ kind, unit, pose, still, className = '' }: { kind: Kind; unit: number; pose?: Partial<Pose>; still?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef(pose);
  now.current = pose;
  const w = Math.ceil(unit * 3.6);
  const up = Math.ceil(unit * (heightOf(kind) + 0.5));
  const h = up + Math.ceil(unit * 0.6);
  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    const px = Math.min(3, window.devicePixelRatio || 1);
    ref.current!.width = w * px;
    ref.current!.height = h * px;
    let id = 0;
    let last = -100;
    const draw = (ms: number) => {
      if (!still) id = requestAnimationFrame(draw);
      // Slow idle motion needs no more than this, and phones stay cool.
      if (ms - last < 45) return;
      last = ms;
      c.setTransform(px, 0, 0, px, 0, 0);
      c.clearRect(0, 0, w, h);
      c.translate(w / 2, up);
      c.scale(unit, unit);
      drawFigure(c, kind, { t: ms / 1000, walking: false, strike: 0, broken: [], side: 'none', steered: false, ...now.current });
    };
    draw(performance.now());
    return () => cancelAnimationFrame(id);
  }, [kind, unit, w, h, up, still]);
  return <canvas ref={ref} className={`run-figure ${className}`} style={{ width: w, height: h, marginTop: -up, marginLeft: -w / 2 }} aria-hidden="true" />;
}
