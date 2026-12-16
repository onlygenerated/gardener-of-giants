import { useEffect, useRef } from 'react';
import type { KindId } from '../fight/rules';
import { HeroIcon } from './HeroIcon';

// The turn strip: who acts next, at which tick. The first is exact; the rest are a guess from what each unit has spent so
// far. A creature the squad cannot see shows as unseen. Inside the Mossback (milestone 16) each entry carries a portrait,
// and while the player has an action picked the strip shows where the leader lands once it is done.

export interface TurnChip {
  key: string;
  name: string;
  side: 'hero' | 'foe';
  at: number;
  /** Health as shown, such as 9/12, or empty for a creature the squad cannot see. */
  status: string;
  /** Its wind-up lands on this turn. */
  strike: boolean;
  /** A portrait, when the strip shows them. */
  kind?: KindId;
  /** The leader's next turn as the preview has it: where it lands after the picked action. */
  landing?: boolean;
  /** The leader's own turn. */
  leader?: boolean;
}

export function TurnOrder({ chips, now, preview }: { chips: TurnChip[]; now: number; preview?: boolean }) {
  // Where the leader lands is scrolled into view, so a phone shows it however long the strip is.
  const list = useRef<HTMLOListElement>(null);
  const landingAt = chips.findIndex((c) => c.landing);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const chip = landingAt >= 0 ? (el.children[landingAt] as HTMLElement | undefined) : undefined;
    if (chip) el.scrollLeft = Math.max(0, chip.offsetLeft - el.offsetLeft - el.clientWidth / 2 + chip.clientWidth / 2);
    else el.scrollLeft = 0;
  }, [landingAt, chips.length]);
  return (
    <div className={`turn-order${preview ? ' is-preview' : ''}`} aria-label={preview ? 'Turn order after the picked action' : 'Turn order'}>
      <span className="turn-now">{preview ? 'After' : `Tick ${now}`}</span>
      <ol ref={list}>
        {chips.map((c, i) => (
          <li
            key={c.key}
            className={`turn-chip turn-${c.side}${i === 0 && !preview ? ' is-now' : ''}${c.strike ? ' is-strike' : ''}${c.landing ? ' is-landing' : ''}${c.leader ? ' is-leader' : ''}`}
          >
            <span className="turn-name">
              {c.kind && <HeroIcon kind={c.kind} />}
              {c.name}
            </span>
            <span className="turn-sub">
              {c.landing ? 'you land here' : c.strike ? 'strikes' : `t${c.at}`}
              {c.status && ` · ${c.status}`}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
