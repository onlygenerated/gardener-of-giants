import { FIGHT, type ActionDef } from '../fight/rules';

// The 60-tick lanes, one row per unit. A hero's row is tappable to make it the one being planned, and a
// block in the active hero's lane can be tapped to drop it (later actions stay if they still fit). Foe rows show only what the
// squad can read before the replay: the attacks that start right away, and with a living Hunter every later attack too.

export interface LaneBlock {
  i: number;
  start: number;
  cost: number;
  label: string;
  effect: ActionDef['effect'];
}

export interface LaneRow {
  id: string;
  name: string;
  side: 'hero' | 'foe';
  /** Health as shown: such as 9/12, down, or a question mark for a foe in the fog. */
  status: string;
  alive: boolean;
  blocks: LaneBlock[];
  /** Text over the empty part of the lane, such as how much time is left or where a foe is going. */
  note: string;
}

interface Props {
  rows: LaneRow[];
  activeId: string | null;
  playhead: number | null;
  onSelect(id: string): void;
  onRemove(i: number): void;
}

const pct = (t: number) => `${(t / FIGHT.roundTicks) * 100}%`;

export function Lanes({ rows, activeId, playhead, onSelect, onRemove }: Props) {
  return (
    <div className="lanes" role="list">
      {rows.map((row) => {
        const active = row.id === activeId;
        const used = row.blocks.reduce((n, b) => Math.max(n, b.start + b.cost), 0);
        return (
          <div
            key={row.id}
            role="listitem"
            className={`lane lane-${row.side}${active ? ' is-active' : ''}${row.alive ? '' : ' is-down'}`}
            onClick={() => row.side === 'hero' && row.alive && onSelect(row.id)}
          >
            <div className="lane-who">
              <span className="lane-name">{row.name}</span>
              <span className="lane-hp">{row.status}</span>
            </div>
            <div className="lane-bar">
              {row.blocks.map((b) => (
                <button
                  key={b.i}
                  type="button"
                  className={`lane-block fx-${b.effect}`}
                  style={{ left: pct(b.start), width: pct(b.cost) }}
                  tabIndex={active ? 0 : -1}
                  aria-label={active ? `${b.label}, tap to drop it` : b.label}
                  onClick={(e) => {
                    if (!active || row.side !== 'hero') return;
                    e.stopPropagation();
                    onRemove(b.i);
                  }}
                >
                  {b.label}
                </button>
              ))}
              {row.note && (
                <span className="lane-note" style={{ left: pct(used) }}>
                  {row.note}
                </span>
              )}
              {playhead !== null && <span className="lane-playhead" style={{ left: pct(playhead) }} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
