import type { ReactNode } from 'react';
import { ACTIONS, SPEED, type ActionId } from '../fight/rules';
import { Glyph, type GlyphId } from './EconIcons';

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

export type Tone = 'good' | 'warn' | 'bad' | '';

/** A state in a word or two. Red is a loss now, amber a loss soon, green is fine. */
export const Tag = ({ tone = '', children }: { tone?: Tone; children: ReactNode }) => <span className={`st-tag${tone ? ` is-${tone}` : ''}`}>{children}</span>;

export interface Line {
  glyph: GlyphId;
  name: string;
  /** What it comes to. Left out for a line that is only words. */
  value?: ReactNode;
  tone?: Tone;
  /** In smaller type after the value, such as what the number means in turns. */
  note?: string;
}

/** A heading, its tags, and one line for each thing: picture, name, number, with the numbers in a column. */
export const Lines = ({ title, tags, lines }: { title?: string; tags?: ReactNode; lines: Line[] }) => (
  <div className="st-block">
    {title && (
      <div className="st-head">
        <h3>{title}</h3>
        {tags}
      </div>
    )}
    <ul className="st-lines">
      {lines.map(({ glyph, name, value, tone, note }) => (
        <li key={name} className={value === undefined ? 'is-words' : ''}>
          <Glyph id={glyph} />
          <span>{name}</span>
          {value !== undefined && <b className={value === 'Unknown' ? 'is-unknown' : tone ? `is-${tone}` : ''}>{value}</b>}
          {note && <small className={tone ? `is-${tone}` : ''}>{note}</small>}
        </li>
      ))}
    </ul>
  </div>
);

/** Health as a bar with the numbers beside it. */
export const HealthBar = ({ now, of }: { now: number; of: number }) => (
  <span className="st-health" role="img" aria-label={`Health: ${now} of ${of}`}>
    <Glyph id="heart" className="is-bad" />
    <span className="st-bar">
      <i style={{ width: `${Math.min(100, (now / of) * 100)}%` }} />
    </span>
    <b>
      {now}/{of}
    </b>
  </span>
);

/** What a weapon does: one row for each of its blows and shots. */
export const AttackTable = ({ actions }: { actions: readonly ActionId[] }) => (
  <table className="st-attacks">
    <thead>
      <tr>
        <th>Attack</th>
        <th>Damage</th>
        <th>Reach</th>
        <th>Speed</th>
      </tr>
    </thead>
    <tbody>
      {actions.map((id) => (
        <tr key={id}>
          <td>{ACTIONS[id].name}</td>
          <td>{ACTIONS[id].damage}</td>
          <td>{ACTIONS[id].range ?? 1}</td>
          <td>{SPEED[id][0].toUpperCase() + SPEED[id].slice(1)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

/** A change to a stat, with its sign: "+1", "−2", "0". */
export const signed = (n: number) => (n ? `${n > 0 ? '+' : '−'}${Math.abs(n)}` : '0');

/** What armor takes off each hit, and what it does to the wearer's health. */
export const armorLines = (a: { armor: number; hpBonus: number }): Line[] => [
  { glyph: 'shield', name: 'Armor', value: signed(a.armor) },
  { glyph: 'heart', name: 'Health', value: signed(a.hpBonus) },
];
