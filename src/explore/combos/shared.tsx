import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Later } from './camp';
import { chord, pluck } from './sound';

export function big(n: number): string {
  if (n < 1e6) return Math.round(n).toLocaleString('en-US');
  const units: [number, string][] = [[1e24, 'septillion'], [1e21, 'sextillion'], [1e18, 'quintillion'], [1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
  const [size, word] = units.find(([u]) => n >= u)!;
  return `${n / size >= 1e4 ? (n / size).toExponential(1) : (n / size).toFixed(1)} ${word}`;
}
/** Short, for a hex or a tick mark. */
export function brief(n: number): string {
  if (n < 1e4) return Math.round(n).toLocaleString('en-US');
  const units: [number, string][] = [[1e15, 'Q'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'k']];
  const [size, letter] = units.find(([u]) => n >= u)!;
  const x = n / size;
  return x >= 1e4 ? x.toExponential(0) : `${x >= 100 ? Math.round(x) : x.toFixed(1).replace('.0', '')}${letter}`;
}

/** The board glows once the total is past what was needed, and shakes at 10 times that. */
export const heat = (total: number, goal: number) => (goal <= 0 || total < goal ? '' : total < goal * 10 ? ' is-hot' : ' is-wild');

/** Flat-top hex, centered on 0,0. */
export const hexPoints = (s: number) => [0, 1, 2, 3, 4, 5].map((i) => `${(s * Math.cos((i * Math.PI) / 3)).toFixed(2)},${(s * Math.sin((i * Math.PI) / 3)).toFixed(2)}`).join(' ');
export const spot = (cell: string, s: number) => {
  const [q, r] = cell.split(',').map(Number) as [number, number];
  return { x: 1.5 * s * q, y: Math.sqrt(3) * s * (r + q / 2) };
};

/** Brings the board and the total back into view on a phone. */
export const toBoard = () => document.querySelector('.combos-way:not([hidden]) .combos-game')?.scrollTo({ top: 0, behavior: 'smooth' });

/** Steps through a list of beats. Slow at first, then faster, so a long chain still ends in a few seconds. */
export function usePlay<T extends { total: number }>() {
  const [state, set] = useState<{ beats: T[]; at: number; need: number } | null>(null);
  const done = useRef<() => void>(() => {});
  const start = useCallback((beats: T[], need: number, then: () => void) => {
    done.current = then;
    toBoard();
    set({ beats, at: 0, need });
  }, []);
  const finish = useCallback(() => {
    set(null);
    done.current();
  }, []);
  useEffect(() => {
    if (!state) return;
    const { beats, at } = state;
    if (at >= beats.length) {
      const times = (beats.at(-1)?.total ?? 0) / Math.max(1, state.need);
      if (beats.length) chord(times);
      // A long finish for a big one, so the last number can land.
      const t = setTimeout(finish, beats.length ? (times >= 10 ? 2000 : times >= 1 ? 1300 : 650) : 0);
      return () => clearTimeout(t);
    }
    pluck(beats[at]!.total);
    const wait = Math.max(16, (at < 6 ? 260 : 170) * Math.min(1, 24 / beats.length));
    const step = Math.max(1, Math.round(beats.length / 240));
    const t = setTimeout(() => set({ ...state, at: Math.min(beats.length, at + step) }), wait);
    return () => clearTimeout(t);
  }, [state, finish]);
  return { beat: state ? state.beats[Math.min(state.at, state.beats.length - 1)] ?? null : null, trail: state ? state.beats.slice(Math.max(0, Math.min(state.at, state.beats.length - 1) - 5), Math.min(state.at, state.beats.length - 1)) : [], ended: state !== null && state.at >= state.beats.length && state.beats.length > 0, playing: state !== null, start, finish };
}

/** Words over the board: each time the total grows 10 times, and how far past the goal it ended. */
export function Shout({ total, goal, ended }: { total: number; goal: number; ended: boolean }) {
  const rung = Math.floor(Math.log10(Math.max(1, total)));
  const times = total / Math.max(1, goal);
  if (ended && times >= 1)
    return (
      <div className="combos-shout is-end">
        <b>{big(total)}</b>
        <span>{times >= 1.5 ? `${big(times)}x what you needed` : 'Just enough'}</span>
      </div>
    );
  if (ended || rung < 3) return null;
  return (
    <div key={rung} className="combos-shout">
      <b>{big(10 ** rung).replace('.0', '')}</b>
    </div>
  );
}

/** The total, climbing a ladder where each rung is 10 times the last. A flag marks what is needed. */
export function Ladder({ label, value, goal, goalLabel, best, bestLabel }: { label: string; value: number; goal: number; goalLabel: string; best?: number; bestLabel?: string }) {
  const top = Math.max(Math.ceil(Math.log10(Math.max(goal, 10))) + 1, Math.ceil(Math.log10(Math.max(value, best ?? 1, 1)) + 0.3), 4);
  const at = (n: number) => `${Math.min(100, (Math.log10(Math.max(1, n)) / top) * 100)}%`;
  const over = goal > 1 && value >= goal;
  return (
    <div className={`combos-ladder${over ? ' is-over' : ''}`}>
      <div className="combos-ladder-head">
        <span>{label}</span>
        <strong key={Math.floor(Math.log10(Math.max(1, value)))}>{big(value)}</strong>
        {goal > 1 && (
          <span className="combos-goal">
            {goalLabel} <b>{big(goal)}</b>
          </span>
        )}
      </div>
      <div className="combos-track" aria-hidden="true">
        <i style={{ width: at(value) }} />
        {Array.from({ length: top - 1 }, (_, i) => (
          <u key={i} style={{ left: `${((i + 1) / top) * 100}%` }}>
            {top <= 9 || i % 2 ? brief(10 ** (i + 1)) : ''}
          </u>
        ))}
        {goal > 1 && <em style={{ left: at(goal) }} />}
      </div>
      {best !== undefined && (
        <div className="combos-best">
          {best > 0 && (
            <>
              {bestLabel} <b>{big(best)}</b>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const TAG: Record<Later, string> = { fades: 'Fades later', costs: 'Costs you later', helps: 'Helps later' };
export const LaterTag = ({ later }: { later: Later }) => <span className={`combos-tag is-${later}`}>{TAG[later]}</span>;

export interface CardProps {
  icon: ReactNode;
  name: string;
  text: string;
  later?: Later;
  laterText?: string;
  note?: string;
  picked?: boolean;
  disabled?: boolean;
  onPick?(): void;
}
export function Card({ icon, name, text, later, laterText, note, picked, disabled, onPick }: CardProps) {
  const inside = (
    <>
      <span className="combos-card-icon">{icon}</span>
      <span className="combos-card-words">
        <b>
          {name} {note && <small>{note}</small>}
        </b>
        <span>{text}</span>
        {later && (
          <span className="combos-later">
            <LaterTag later={later} /> {laterText}
          </span>
        )}
      </span>
    </>
  );
  return onPick ? (
    <button type="button" className={`combos-card${picked ? ' is-picked' : ''}`} disabled={disabled} onClick={onPick}>
      {inside}
    </button>
  ) : (
    <div className="combos-card is-flat">{inside}</div>
  );
}

/** Between the chapters: what your build turns into. */
export function Crossing({ title, lead, rows, action, onGo }: { title: string; lead: string; rows: Omit<CardProps, 'onPick'>[]; action: string; onGo(): void }) {
  const order: Later[] = ['costs', 'fades', 'helps'];
  return (
    <div className="combos-crossing">
      <h2>{title}</h2>
      <p>{lead}</p>
      {order.map((l) => {
        const some = rows.filter((r) => r.later === l);
        if (!some.length) return null;
        return (
          <section key={l}>
            <h3 className={`combos-tag is-${l}`}>{{ costs: 'Now costs you', fades: 'Fades', helps: 'Helps' }[l]}</h3>
            {some.map((r) => (
              <Card key={r.name} {...r} text={r.laterText ?? r.text} later={undefined} />
            ))}
          </section>
        );
      })}
      <button type="button" className="combos-go" onClick={onGo}>
        {action}
      </button>
    </div>
  );
}

/** The first turn, one step at a time. */
export function Steps({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="combos-steps">
      {steps.map((s, i) => (
        <li key={s} className={i === at ? 'is-now' : i < at ? 'is-done' : ''}>
          {s}
        </li>
      ))}
    </ol>
  );
}

export function Ending({ won, title, text, toll, children }: { won: boolean; title: string; text: string; toll?: Record<string, number>; children: ReactNode }) {
  return (
    <div className={`combos-ending${won ? ' is-won' : ''}`}>
      <h2>{title}</h2>
      <p>{text}</p>
      {toll && (
        <>
          <h3>What your choices cost you</h3>
          <ul className="combos-rules">
            {Object.entries(toll).map(([why, n]) => (
              <li key={why}>
                <b>{why}</b>
                <span>{big(n)}</span>
              </li>
            ))}
            {!Object.keys(toll).length && <li>Nothing</li>}
          </ul>
        </>
      )}
      <div className="combos-row">{children}</div>
    </div>
  );
}

export interface Jump {
  /** Bumped by the menu: start over, or jump ahead with a ready-made build. */
  seed: number;
  ready: 'late' | 'wild' | 'careful' | null;
}
