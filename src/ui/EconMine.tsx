import { perDay } from '../econ/advisor';
import { ECON } from '../econ/data';
import { exploreIn, overrunIn, setFocus, shareOf, yieldOf, type Econ, type Keeper } from '../econ/economy';
import { FOCUSES, exploreRate, guardShare, hasSpecialty, isQuarry, isSettled, mineOf, type Focus } from '../econ/mines';
import type { Place } from '../econ/world';
import { Glyph, type GlyphId } from './EconIcons';
import { Tag } from './Stats';

// What a quarry shows on top of its yield (economy sandbox): how far it has been explored, how bad an infestation is, and
// what its Keeper does. It looks the same whether or not a mine lies below, until the creatures come up.

interface Props {
  s: Econ;
  p: Place;
  keepers: Map<number, Keeper>;
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

const Bar = ({ glyph, name, share, tone = '', children }: { glyph: GlyphId; name: string; share: number; tone?: string; children: string }) => (
  <div role="listitem" aria-label={`${name}: ${Math.floor(share * 100)}%, ${children}`}>
    <Glyph id={glyph} />
    <span className="st-name">{name}</span>
    <span className="st-bar">
      <i className={tone} style={{ width: `${share * 100}%` }} />
    </span>
    <span>{children}</span>
  </div>
);

/** How far it has been explored, and the infestation if there is one. */
export function MineBars({ s, p, keepers }: Props) {
  if (!isQuarry(p)) return null;
  if (!hasSpecialty(s, p)) return isSettled(s, p) ? <div className="cs-mine"><Tag>Nothing more below</Tag></div> : null;
  const { explored, infested, focus } = mineOf(s, p);
  const k = keepers.get(p.id);
  const search = exploreIn(s, p, k);
  const left = overrunIn(s, p, k);
  const warn = infested >= ECON.mine.warnAt;
  return (
    <div className="cs-mine">
      {warn && left !== null && <Tag tone="warn">Overrun in {days(left)}</Tag>}
      <div className="st-costs st-yield" role="list">
        <Bar glyph="eye" name="Explored" share={explored}>
          {search === null ? 'No Keeper' : `${days(search)} left`}
        </Bar>
        {infested > 0 && (
          <Bar glyph="claws" name="Infestation" share={infested} tone="is-loss">
            {k && focus === 'guard' ? 'Falling' : 'Growing'}
          </Bar>
        )}
      </div>
    </div>
  );
}

const NAMES: Record<Focus, { name: string; glyph: GlyphId }> = {
  yield: { name: 'Yield', glyph: 'quarry' },
  explore: { name: 'Explore', glyph: 'eye' },
  guard: { name: 'Guard', glyph: 'shield' },
};

/** What the Keeper brings to each of the three jobs now. A tap makes one of them their specialty. */
export function Specialty({ s, p, keepers, onChange }: Props & { onChange(next: Econ): void }) {
  const k = keepers.get(p.id);
  if (!k || !hasSpecialty(s, p)) return null;
  const { focus } = mineOf(s, p);
  const does: Record<Focus, string> = {
    yield: `${perDay(yieldOf(s, p, k).reduce((n, x) => n + x.bonus, 0))} a day`,
    explore: `${Math.max(1, Math.round(exploreRate(s, p, shareOf(k, 'agility')) * 100))}% a day`,
    guard: `Stops ${Math.round(guardShare(s, p, shareOf(k, 'strength')) * 100)}%`,
  };
  return (
    <div className="cs-mine">
      <h4>Keeper's specialty</h4>
      <div className="cs-seg">
        {FOCUSES.map((f) => (
          <button key={f} type="button" aria-pressed={focus === f} onClick={() => onChange(setFocus(s, p, f))}>
            <span>
              <Glyph id={NAMES[f].glyph} size={14} /> {NAMES[f].name}
            </span>
            <small>{does[f]}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
