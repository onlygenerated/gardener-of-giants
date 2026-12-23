import type { ReactNode } from 'react';
import { RESOURCES, costText, type Cost, type ResourceId } from '../camp/items';
import { XP } from '../camp/levels';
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

export type Tone = 'good' | 'warn' | 'bad' | 'keeper' | '';

/** A state in a word or two. Red is a loss now, amber a loss soon, green is fine. One for a Keeper has a swatch of their part of the bars. */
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
      {lines.map(({ glyph, name, value, tone, note }, i) => (
        <li key={i} className={value === undefined ? 'is-words' : ''}>
          <Glyph id={glyph} />
          <span>{name}</span>
          {value !== undefined && <b className={value === 'Unknown' ? 'is-unknown' : tone ? `is-${tone}` : ''}>{value}</b>}
          {note && <small className={tone ? `is-${tone}` : ''}>{note}</small>}
        </li>
      ))}
    </ul>
  </div>
);

export interface YieldLine {
  glyph: GlyphId;
  name: string;
  /** What comes in with nobody there, what the Keeper adds, and the most there could be. */
  base: number;
  bonus: number;
  most: number;
}

/** A daily yield: one bar for each resource, all of one length. The place's own part is green and the Keeper's amber. `text` writes an amount. */
export const YieldBars = ({ rows, text }: { rows: YieldLine[]; text(n: number): string }) => (
  <div className="st-costs st-yield" role="list">
    {rows.map(({ glyph, name, base, bonus, most }) => (
      <div key={name} role="listitem" aria-label={`${name}: ${text(base + bonus)} a day${bonus ? `, ${text(bonus)} of it from the Keeper` : ''}, max ${text(most)}`}>
        <Glyph id={glyph} />
        <span className="st-name">{name}</span>
        <span className="st-bar">
          <i style={{ width: `${(base / most) * 100}%` }} />
          <i className="is-bonus" style={{ left: `${(base / most) * 100}%`, width: `${(bonus / most) * 100}%` }} />
        </span>
        <span>
          <b>{text(base + bonus)}</b>, max {text(most)}
        </span>
      </div>
    ))}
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

// ---- the campaign's materials ----

const RESOURCE_GLYPH: Record<ResourceId, GlyphId> = { resin: 'resin', sporeSacs: 'spores', sinew: 'fiber', bone: 'bone', moss: 'moss' };
const resourceName = (id: ResourceId) => RESOURCES.find((r) => r.id === id)!.name;
const amounts = (cost: Cost) => Object.entries(cost) as [ResourceId, number][];

/** A price in the campaign's materials against what the stockpile holds, for CostRows. */
export const pricesOf = (have: Record<ResourceId, number>, cost: Cost): CostRow[] => amounts(cost).map(([id, need]) => ({ glyph: RESOURCE_GLYPH[id], name: resourceName(id), have: have[id], need }));

/** What came in, one line for each material. */
export const gainLines = (cost: Cost): Line[] => amounts(cost).map(([id, n]) => ({ glyph: RESOURCE_GLYPH[id], name: resourceName(id), value: n }));

/** What one of something is made from, beside the button that adds one. */
export const Each = ({ cost }: { cost: Cost }) => (
  <span className="st-each">
    {amounts(cost).map(([id, n]) => (
      <span key={id}>
        <Glyph id={RESOURCE_GLYPH[id]} /> {costText({ [id]: n })}
      </span>
    ))}
  </span>
);

// ---- heroes ----

/** The top of a hero's page: level, health, and the way to the next level. */
export const HeroTop = ({ level, health, of, path, xp }: { level: number; health: number; of: number; path: string; xp: number }) => (
  <span className="cs-slot-text">
    <span className="cs-line">
      <b>Level {level}</b>
      <span className="cs-gives">
        <Glyph id="heart" className="is-bad" /> <b>{health < of ? `${health} of ${of}` : of} health</b>
      </span>
      <small>{path}</small>
    </span>
    {level < XP.maxLevel && (
      <span className="cs-line">
        <span className="cs-xp" role="img" aria-label={`${Math.min(xp, XP.level2)} of ${XP.level2} experience`}>
          <i style={{ width: `${Math.min(100, (xp / XP.level2) * 100)}%` }} />
        </span>
        <small>
          {Math.min(xp, XP.level2)}/{XP.level2} experience
        </small>
      </span>
    )}
  </span>
);

/** What each path adds at level 2, as pictures with a few words. */
const PATH_ADDS: Record<string, { glyph: GlyphId; add: string; what: string }[]> = {
  tracker: [{ glyph: 'heart', add: '+2', what: 'health' }, { glyph: 'target', add: '+1', what: 'on a marked foe' }],
  salvemaker: [{ glyph: 'jar', add: '+2', what: 'healed by a salve' }, { glyph: 'pack', add: '+1', what: 'thing in the bag' }],
  lookout: [{ glyph: 'eye', add: '+2', what: 'sight' }, { glyph: 'bow', add: '+1', what: 'on every shot' }],
};

export const PathAdds = ({ path, flasks }: { path: string; /** The campaign's Brewer carries flasks, and has no bag. */ flasks?: boolean }) => (
  <span className="cs-facts">
    {PATH_ADDS[path].map((x) => (
      <span key={x.what}>
        <Glyph id={x.glyph} size={18} /> <b className="is-good">{x.add}</b> {flasks && x.glyph === 'pack' ? 'flask to carry' : x.what}
      </span>
    ))}
  </span>
);
