import type { GlyphId } from './EconIcons';
import { Glyph } from './EconIcons';

// The shared pieces that show a number to the player. The rules they follow are in docs/showing-stats.md.

export interface CostRow {
  glyph: GlyphId;
  name: string;
  have: number;
  need: number;
}

/** What something costs: one bar for each material, stacked, all with the same left edge and length, and a check when there is enough. */
export const CostRows = ({ rows }: { rows: CostRow[] }) => (
  <div className="st-costs" role="list">
    {rows.map(({ glyph, name, have, need }) => (
      <div key={name} role="listitem" aria-label={`${name}: ${have} of ${need}`}>
        <Glyph id={glyph} />
        <span className="st-name">{name}</span>
        <span className="st-bar">
          <i style={{ width: `${Math.min(100, (have / need) * 100)}%` }} />
        </span>
        <b className={have < need ? 'is-bad' : ''}>
          {have}/{need}
        </b>
        {have >= need ? <Glyph id="check" className="is-good" /> : <span />}
      </div>
    ))}
  </div>
);
