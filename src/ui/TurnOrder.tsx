// The turn order (the turn-order battle system): who acts next, at which tick. The first is exact; the rest are a guess
// from what each unit has spent so far. A creature the squad cannot see shows as unseen.

export interface TurnChip {
  key: string;
  name: string;
  side: 'hero' | 'foe';
  at: number;
  /** Health as shown, such as 9/12, or empty for a creature the squad cannot see. */
  status: string;
  /** Its wind-up lands on this turn. */
  strike: boolean;
}

export function TurnOrder({ chips, now }: { chips: TurnChip[]; now: number }) {
  return (
    <div className="turn-order" aria-label="Turn order">
      <span className="turn-now">Tick {now}</span>
      <ol>
        {chips.map((c, i) => (
          <li key={c.key} className={`turn-chip turn-${c.side}${i === 0 ? ' is-now' : ''}${c.strike ? ' is-strike' : ''}`}>
            <span className="turn-name">{c.name}</span>
            <span className="turn-sub">
              {c.strike ? 'strikes' : `t${c.at}`}
              {c.status && ` · ${c.status}`}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
