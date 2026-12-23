import type { ReactNode } from 'react';
import { isNearlyFull, perDay, shelvesOf, type Shelf } from '../econ/advisor';
import { ECON, RES, type Amounts, type GiantDef, type ItemId } from '../econ/data';
import { attacksOf, weaponDef } from '../econ/gear';
import { atBase, dayOf, inBag, isWorn, packNow, packSize, reachLeft, strengthOf, type Econ } from '../econ/economy';
import { turnsLeft } from '../econ/inside';
import { GOODS } from '../econ/people';
import { GOOD_GLYPH, Glyph, WEAPON_GLYPH } from './EconIcons';
import { AttackTable, Lines, type Line } from './Stats';

// Pieces the economy sandbox's screens share: the store bar, the cost bars, the strip of stores on the map, and the
// playtest view's box. Everything the player is not meant to see goes in a TestBox, dashed blue with a tag, and only
// while the playtest view is on.

/** Playtest-only things: dashed blue, with a tag. */
export const TestBox = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`econ-test ${className}`}>
    <span className="econ-tag">TEST</span>
    {children}
  </div>
);

export const exact = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}`;
export const rateTone = (x: Shelf) => (x.net < -0.05 ? 'is-bad' : isNearlyFull(x) ? 'is-warn' : 'is-good');

/** A store against its cap: solid is what is there, pale is what tomorrow adds, striped is what it uses up, and an amber end is a store about to be full. */
export function StoreBar({ x }: { x: Shelf }) {
  const share = (n: number) => `${Math.min(100, Math.max(0, (n / x.cap) * 100))}%`;
  const next = Math.min(Math.max(x.cap, x.have), Math.max(0, x.have + x.net));
  const kept = Math.min(x.have, next);
  return (
    <span className="cs-bar-box" role="img" aria-label={`${x.name}: ${x.have} of ${x.cap}, about ${Math.round(next)} tomorrow`}>
      <span className="cs-bar">
        <i style={{ width: share(kept) }} />
        <i className={x.net < 0 ? 'is-loss' : 'is-next'} style={{ left: share(kept), width: `calc(${share(Math.max(x.have, next))} - ${share(kept)})` }} />
      </span>
      {isNearlyFull(x) && <b className="cs-cap" />}
    </span>
  );
}

/** The tools, with the red mark under which places pay half. `next` stripes what a day wears off. */
export const ToolBar = ({ s, next }: { s: Econ; next?: boolean }) => (
  <span className="cs-bar-box" role="img" aria-label={`Tools at ${Math.round(s.tools)} percent. Places pay half below ${ECON.wornAt}`}>
    <span className="cs-bar">
      <i style={{ width: `${Math.max(0, s.tools - (next ? ECON.wearPerDay : 0))}%` }} />
      {next && <i className="is-loss" style={{ left: `${Math.max(0, s.tools - ECON.wearPerDay)}%`, width: `${Math.min(s.tools, ECON.wearPerDay)}%` }} />}
      <b className="cs-mark" style={{ left: `${ECON.wornAt}%` }} />
    </span>
  </span>
);

/** The dashed person that marks a place nobody is on. */
export const HalfTag = ({ on }: { on: boolean }) => (
  <span className="cs-half">
    {on && (
      <>
        <Glyph id="person" size={14} dashed label="Nobody is on it" />
        half
      </>
    )}
  </span>
);

/** Fewer turns of food than this is shown in red. */
const LOW_TURNS = 40;

/** Inside a place: whether it is won, the day, the pack, how long the food lasts before only the walk home is left, and what the squad carries (`got`). */
export function InsideStrip({ s, got, test, note, done }: { s: Econ; got: Amounts; test: boolean; note: string; done: string }) {
  const left = turnsLeft(s);
  const hungry = s.pack <= 0;
  return (
    <div className="econ-strip">
      <div className="econ-chips" role="status">
        <span className="econ-chip" title="Day">
          <Glyph id="sun" />
          {dayOf(s)}
          <small>
            {s.turn % ECON.turnsPerDay}/{ECON.turnsPerDay}
          </small>
        </span>
        <span className="econ-chip" title="Pack">
          <Glyph id="pack" />
          {Math.floor(s.pack)}
          <small className={left <= LOW_TURNS ? 'is-bad' : ''}>{hungry ? 'Hungry: everyone weakens' : left > 0 ? `food for ${left} turns` : 'Only enough to get home'}</small>
        </span>
        {done && <span className="econ-chip is-done">{done}</span>}
      </div>
      {Object.keys(got).length > 0 && (
        <div className="econ-chip econ-carrying" role="status">
          <small>Carrying</small>
          {RES.filter((r) => got[r.id]).map((r) => (
            <span key={r.id} title={r.name}>
              <Glyph id={r.id} label={r.name} />
              {got[r.id]}
            </span>
          ))}
        </div>
      )}
      {test && <TestBox className="econ-mono">{note}</TestBox>}
    </div>
  );
}

/** The map's strip: the four everyday stores with tomorrow's change, and the pack. A tap opens the stores. */
export function StoresStrip({ s, test, onOpen }: { s: Econ; test: boolean; onOpen(): void }) {
  const shelves = shelvesOf(s);
  const main = shelves.filter((x) => x.id === 'food' || x.id === 'wood' || x.id === 'stone' || x.id === 'fiber');
  return (
    <div className="econ-strip">
      <button type="button" className="econ-chips" aria-label="Open the camp stores" onClick={onOpen}>
        {main.map((x) => (
          <span key={x.id} className="econ-chip" title={x.name}>
            <Glyph id={x.id} />
            {x.have}
            <small className={rateTone(x)}>{Math.round(x.net * 2) ? perDay(x.net) : ''}</small>
          </span>
        ))}
        <span className="econ-chip" title="Pack">
          <Glyph id="pack" />
          {Math.floor(packNow(s))}
          <small className={!atBase(s) && reachLeft(s) < 2 ? 'is-bad' : ''}>{reachLeft(s)} hex</small>
        </span>
        {isWorn(s) && (
          <span className="econ-chip" title="Tools">
            <Glyph id="tools" />
            <small className="is-bad">worn</small>
          </span>
        )}
      </button>
      {test && (
        <TestBox className="econ-mono">
          {shelves.map((x) => `${x.name.toLowerCase()} ${x.have}/${x.cap} ${exact(x.net)}`).join(' · ')}
          <br />
          pack {packNow(s).toFixed(1)}/{packSize(s)} · people {s.people.length} · strength {strengthOf(s)} · tools {s.tools.toFixed(0)} · turn {s.turn} · seed {s.seed}
        </TestBox>
      )}
    </div>
  );
}

/** What is left in the squad's bag, and what each thing does. */
export const Supplies = ({ s }: { s: Econ }) => (
  <>
    <h3 className="bag-head">Brought along</h3>
    {GOODS.map((g) => (
      <p key={g.id} className="cs-line">
        <Glyph id={GOOD_GLYPH[g.id]} size={18} />
        <strong>{inBag(s)[g.id]}</strong> {g.name}
        <small>{g.does}</small>
      </p>
    ))}
  </>
);

/** What a giant's find does, as a stat. */
const FIND_STATS: Record<ItemId, Line> = {
  lamp: { glyph: 'eye', name: 'Sight', value: '+1' },
  charm: { glyph: 'heart', name: 'Squad health', value: `+${ECON.charmHealth}` },
  claw: { glyph: 'sun', name: 'Time inside', value: `−${Math.round((1 - ECON.clawShare) * 100)}%` },
  bladder: { glyph: 'pack', name: 'Pack', value: `+${ECON.bladderPack} rations` },
  oilskin: { glyph: 'tabCamp', name: 'Walking time', value: `−${Math.round((1 - ECON.oilskinHexTurns / ECON.hexTurns) * 100)}%` },
};
/** Something found in a giant: its name, then what it does. A weapon has its attacks. */
export function Find({ item }: { item: GiantDef['item'] }) {
  const weapon = 'weapon' in item ? weaponDef(item.weapon) : null;
  return (
    <div className="st-find">
      <strong>
        <Glyph id={weapon ? WEAPON_GLYPH[weapon.id] : 'star'} size={18} /> {weapon ? weapon.name : (item as { name: string }).name}
      </strong>
      {weapon ? <AttackTable actions={attacksOf(weapon)} /> : <Lines lines={[FIND_STATS[(item as { id: ItemId }).id]]} />}
    </div>
  );
}
