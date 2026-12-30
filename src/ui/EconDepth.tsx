import { perDay } from '../econ/advisor';
import { ECON } from '../econ/data';
import { exploreIn, overrunIn, searchRate, setFocus, shareOf, yieldOf, type Econ, type Keeper } from '../econ/economy';
import { FOCUSES, guardShare, hasFocus, depthDef, goesDeeper, isSettled, layerWaits, depthOf, type Focus } from '../econ/depths';
import type { Place } from '../econ/world';
import { Glyph, type GlyphId } from './EconIcons';
import { Tag } from './Stats';

// What a quarry or a thicket shows on top of its yield (economy sandbox): how far it has been explored, how bad an infestation is, and
// what its Keeper does. It looks the same whether or not it hides more, until the creatures come.

interface Props {
  s: Econ;
  p: Place;
  keepers: Map<number, Keeper>;
}

export const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export const Bar = ({ glyph, name, share, tone = '', children }: { glyph: GlyphId; name: string; share: number; tone?: string; children: string }) => (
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
export function DepthBars({ s, p, keepers, onSend }: Props & { /** Offers to send the squad to a new level that waits. */ onSend?(): void }) {
  if (!goesDeeper(p)) return null;
  if (!hasFocus(s, p)) return isSettled(s, p) ? <div className="cs-mine"><Tag>Nothing more {depthDef(p)!.from}</Tag></div> : null;
  const { explored, infested, focus, found } = depthOf(s, p);
  const waits = layerWaits(s, p);
  const k = keepers.get(p.id);
  const search = exploreIn(s, p, k);
  const left = overrunIn(s, p, k);
  const warn = infested >= ECON.depth.warnAt;
  return (
    <div className="cs-mine">
      {waits && <Tag tone="warn">{`${depthDef(p)!.ways[found - 2]}: not cleared yet`}</Tag>}
      {waits && onSend && (
        <button type="button" className="st-fix" onClick={onSend}>
          Send the squad
        </button>
      )}
      {warn && left !== null && <Tag tone="warn">Overrun in {days(left)}</Tag>}
      {(!waits || infested > 0) && <div className="st-costs st-yield" role="list">
        {!waits && (
          <Bar glyph="eye" name="Explored" share={explored}>
            {search === null ? 'No Keeper' : `${days(search)} left`}
          </Bar>
        )}
        {infested > 0 && (
          <Bar glyph="claws" name="Infestation" share={infested} tone="is-loss">
            {k && focus === 'guard' ? 'Falling' : 'Growing'}
          </Bar>
        )}
      </div>}
    </div>
  );
}

/** Yield has the picture of its place. */
const NAMES: Record<Focus, { name: string; glyph?: GlyphId }> = {
  yield: { name: 'Yield' },
  explore: { name: 'Explore', glyph: 'eye' },
  guard: { name: 'Guard', glyph: 'shield' },
};

/** What the Keeper brings to each of the three jobs now. A tap makes one of them their focus. */
export function KeeperFocus({ s, p, keepers, onChange }: Props & { onChange(next: Econ): void }) {
  const k = keepers.get(p.id);
  if (!k || !hasFocus(s, p)) return null;
  const { focus } = depthOf(s, p);
  const does: Record<Focus, string> = {
    yield: `${perDay(yieldOf(s, p, k).reduce((n, x) => n + x.bonus, 0))} a day`,
    explore: layerWaits(s, p) ? 'Waits' : `${Math.max(1, Math.round(searchRate(s, p, k) * 100))}% a day`,
    guard: `Stops ${Math.round(guardShare(s, p, shareOf(k, 'strength')) * 100)}%`,
  };
  return (
    <div className="cs-mine">
      <h4>Keeper's focus</h4>
      <div className="cs-seg">
        {FOCUSES.map((f) => (
          <button key={f} type="button" aria-pressed={focus === f} onClick={() => onChange(setFocus(s, p, f))}>
            <span>
              <Glyph id={NAMES[f].glyph ?? p.spot!} size={14} /> {NAMES[f].name}
            </span>
            <small>{does[f]}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
