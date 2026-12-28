import { useEffect, useRef, useState } from 'react';
import { drawFigure } from './art';
import { FOES, HEROES, type Act, type FoeKind, type HeroKind } from './data';

/** A figure or a head and shoulders, drawn once. */
export function Face({ kind, size = 44, whole = false }: { kind: FoeKind | HeroKind; size?: number; whole?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const d = Math.min(3, window.devicePixelRatio || 1);
    el.width = el.height = size * d;
    const c = el.getContext('2d')!;
    const foe = kind in FOES;
    const hero = foe ? null : HEROES[kind as HeroKind];
    const s = (size * d) / (whole || foe ? (kind === 'heron' ? 118 : 106) : 52);
    c.translate((size * d) / 2 + (kind === 'heron' ? 6 * s : kind === 'beetle' ? -6 * s : 0), whole || foe ? size * d * 0.93 : size * d * 1.86);
    c.scale(s, s);
    drawFigure(c, kind, { t: 1, go: 0, hit: 0, extra: 0, glyph: foe ? FOES[kind as FoeKind].glyph : '' }, hero?.coat, hero?.mark);
  }, [kind, size, whole]);
  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden="true" />;
}

const ICONS: Record<string, string> = {
  bow: 'M7 4c9 3 9 13 0 16M7 4v16M3 12h16M16 9l3 3-3 3',
  flame: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-6 1 1 1 2 1 3 2-2 3-5 2-8z',
  dart: 'M4 20L15 9M13 6l5 5 2-7zM4 20l1-5M4 20l5-1',
  pot: 'M9 7h6M10 7v3a5.5 5.5 0 1 0 4 0V7M15 5c0-2 2-1 3-3',
  club: 'M4 20l7-7M10 9c-1-5 5-7 8-5 3 3 1 9-4 9-2 0-4-2-4-4z',
  sweep: 'M4 13a8 8 0 1 1 4 6M8 19l-1-4M8 19l4-1M12 9v6M9 12h6',
  food: 'M12 8c-5-3-8 1-7 6 1 4 4 7 7 5 3 2 6-1 7-5 1-5-2-9-7-6zM12 8c0-3 1-4 3-5',
  wood: 'M4 9h13a3 3 0 0 1 0 6H4zM17 9a3 3 0 0 0 0 6M7 12h5',
  stone: 'M4 17l2-8 6-4 6 3 2 9zM6 9l6 2 6-3M12 11v6',
  fiber: 'M7 20c8-3 1-8 6-11 3-2 4-3 4-6M12 20c4-3 2-5 5-8',
  amber: 'M12 3l6 6-3 11H9L6 9zM6 9h12M12 3v17',
  camp: 'M3 20L12 5l9 15zM12 5l-2-2M12 5l2-2M9 20l3-6 3 6',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-9 12-9 12 0M16 11a2.5 2.5 0 1 0 0-5M17 14c3 0 4 2 4 5',
  build: 'M4 20l9-9M12 4l8 8-3 3-8-8zM8 7l3-3',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  today: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1',
  rest: 'M18 15A8 8 0 1 1 10 4a6 6 0 0 0 8 11z',
  go: 'M4 12h15M13 6l6 6-6 6',
  sword: 'M5 19l4-4M7 13l4 4M10 15L20 4l-1 6-7 7',
  heart: 'M12 20C2 13 4 5 9 5c2 0 3 2 3 2s1-2 3-2c5 0 7 8-3 15z',
};

export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <svg className="feel-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name] ?? ''} />
    </svg>
  );
}

/** A number that counts to its new value and says how much it changed. */
export function Roll({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [gain, setGain] = useState<{ n: number; id: number } | null>(null);
  const was = useRef(value);
  const now = useRef(value);
  useEffect(() => {
    const change = value - was.current;
    if (Math.abs(change) < 0.01) return;
    was.current = value;
    const from = now.current;
    const start = performance.now();
    setGain({ n: change, id: start });
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - start) / 550));
      now.current = from + (value - from) * (1 - (1 - k) ** 3);
      setShown(now.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span className="feel-roll">
      {Math.round(shown)}
      {gain && Math.abs(gain.n) >= 0.5 && (
        <i key={gain.id} className={gain.n > 0 ? 'is-up' : 'is-down'}>
          {gain.n > 0 ? '+' : '−'}
          {Math.abs(Math.round(gain.n))}
        </i>
      )}
    </span>
  );
}

export function actText(act: Act, bonus: number): string {
  const parts = [`${act.damage + (act.id === 'pot' ? 0 : bonus)} damage`, `reach ${act.range}`];
  return parts.join(', ');
}
