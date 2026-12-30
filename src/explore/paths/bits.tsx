import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from './art';

export type IconName = Parameters<typeof Icon>[0]['of'];

export const num = (n: number) => String(Math.round(n * 10) / 10);

/** One fact on one line: picture, name, number. */
export function Line({ icon, name, value, tone }: { icon?: IconName; name: string; value: ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <div className={`paths-line${tone ? ` is-${tone}` : ''}`}>
      <span className="paths-line-icon">{icon && <Icon of={icon} />}</span>
      <span className="paths-line-name">{name}</span>
      <b>{value}</b>
    </div>
  );
}

/** A bar toward a goal, with the numbers at the end. */
export function Meter({ icon, name, have, need, tone, text }: { icon?: IconName; name: string; have: number; need: number; tone?: 'good' | 'bad' | 'warm'; text?: string }) {
  const full = have >= need;
  return (
    <div className="paths-meter">
      <span className="paths-line-icon">{icon && <Icon of={icon} />}</span>
      <span className="paths-meter-name">{name}</span>
      <span className="paths-meter-track"><i className={tone ? `is-${tone}` : full ? 'is-good' : 'is-warm'} style={{ width: `${Math.max(0, Math.min(100, (have / need) * 100))}%` }} /></span>
      <b>{text ?? (need === 1 ? (full ? 'Yes' : 'No') : `${num(have)}/${num(need)}`)}</b>
    </div>
  );
}

export function Hearts({ n, max }: { n: number; max: number }) {
  return (
    <span className="paths-hearts" aria-label={`${n} of ${max}`}>
      {Array.from({ length: max }, (_, i) => <svg key={i} viewBox="0 0 20 18" className={i < n ? 'is-full' : ''}><path d="M10 16 Q1 10 2 5 Q4 0 10 5 Q16 0 18 5 Q19 10 10 16Z" /></svg>)}
    </span>
  );
}

/** Counts up to its number, so a big total is seen climbing. */
export function Climbing({ to, ms = 500 }: { to: number; ms?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const from = performance.now();
    let id = 0;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - from) / ms));
      setShown(to * (1 - (1 - k) ** 3));
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [to, ms]);
  return <>{Math.round(shown).toLocaleString('en-US')}</>;
}
export const big = (n: number) => Math.round(n).toLocaleString('en-US');

export function Card({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className="paths-veil">
      <section className={`paths-card${wide ? ' is-wide' : ''}`} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </section>
    </div>
  );
}
