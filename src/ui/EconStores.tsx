import type { ReactNode } from 'react';
import { isNearlyFull, perDay, shelvesOf, type Shelf } from '../econ/advisor';
import { ECON, RES, type Amounts, type GiantDef, type ItemId } from '../econ/data';
import { attacksOf, weaponDef } from '../econ/gear';
import { dayOf, inBag, isHungry, isWorn, strengthOf, wearOf, type Econ } from '../econ/economy';
import { hone } from '../econ/inside';
import { GOODS } from '../econ/people';
import { GOOD_GLYPH, Glyph, WEAPON_GLYPH } from './EconIcons';
import { AttackTable, Lines, Tag, type Line } from './Stats';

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

/** The tools, with the red mark under which places give less. `next` stripes what a day wears off. */
export const ToolBar = ({ s, next }: { s: Econ; next?: boolean }) => (
  <span className="cs-bar-box" role="img" aria-label={`Tools at ${Math.round(s.tools)} percent. Places give ${ECON.wornPay}x below ${ECON.wornAt}`}>
    <span className="cs-bar">
      <i style={{ width: `${Math.max(0, s.tools - (next ? wearOf(s) : 0))}%` }} />
      {next && <i className="is-loss" style={{ left: `${Math.max(0, s.tools - wearOf(s))}%`, width: `${Math.min(s.tools, wearOf(s))}%` }} />}
      <b className="cs-mark" style={{ left: `${ECON.wornAt}%` }} />
    </span>
  </span>
);

/** Inside a place: whether it is won, the day, the food in camp's store, and what the squad carries (`got`). */
export function InsideStrip({ s, got, test, note, done }: { s: Econ; got: Amounts; test: boolean; note: string; done: string }) {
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
        <span className="econ-chip" title="Food">
          <Glyph id="food" label="Food" />
          {s.stores.food}
          {isHungry(s) && <small className="is-bad">Hungry: hits weaker</small>}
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

/** The map's strip: the four everyday stores with tomorrow's change. A tap opens the stores. */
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
            {x.id === 'food' && isHungry(s) && <small className="is-bad">Hungry</small>}
          </span>
        ))}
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
          eats {s.people.length * ECON.eats} a day · people {s.people.length} · weapon power {strengthOf(s)} · tools {s.tools.toFixed(0)} · turn {s.turn} · seed {s.seed}
        </TestBox>
      )}
    </div>
  );
}

/** What is left in the squad's bag, and what each thing does. */
export const Supplies = ({ s, onChange }: { s: Econ; onChange(next: Econ): void }) => (
  <>
    <h3 className="bag-head">Brought along</h3>
    {GOODS.filter((g) => !g.knack || inBag(s)[g.id] > 0 || (g.id === 'whetstone' && s.inside?.honed)).map((g) => (
      <p key={g.id} className="cs-line">
        <Glyph id={GOOD_GLYPH[g.id]} size={18} />
        <strong>{inBag(s)[g.id]}</strong> {g.name}
        <small>{g.does}</small>
        {g.id === 'whetstone' &&
          (s.inside?.honed ? (
            <Tag tone="good">In use</Tag>
          ) : (
            <button type="button" className="cs-go" onClick={() => onChange(hone(s))}>
              Use
            </button>
          ))}
      </p>
    ))}
  </>
);

/** What a unique find does, as a stat. */
const FIND_STATS: Record<ItemId, Line> = {
  lamp: { glyph: 'eye', name: 'Sight', value: '+1' },
  charm: { glyph: 'heart', name: 'Squad health', value: `+${ECON.charmHealth}` },
  claw: { glyph: 'sun', name: 'Days a visit takes', value: `${ECON.clawShare}x` },
  bladder: { glyph: 'food', name: 'Food from places', value: `+${Math.round((ECON.bladderFood - 1) * 100)}%` },
  lantern: { glyph: 'lantern', name: 'Search for new levels', value: `+${Math.round((ECON.depth.lantern - 1) * 100)}%` },
  bell: { glyph: 'bell', name: 'Infestations grow', value: `−${Math.round((1 - ECON.depth.bell) * 100)}%` },
  oilskin: { glyph: 'tabCamp', name: 'Walking time', value: `−${Math.round((1 - ECON.oilskinHexTurns / ECON.hexTurns) * 100)}%` },
};
/** More words for a find whose line of numbers does not say enough. */
const FIND_WORDS: Partial<Record<ItemId, string>> = {
  claw: `The squad digs its way through: each turn inside a place or a giant counts as ${ECON.clawShare}x of a turn on the day clock, so less food is eaten and less time passes while they are in there. It works by itself, and does nothing in a fight.`,
};
/** Something found in a giant or on the boss of a mine or a great tree: its name, then what it does. A weapon has its attacks. */
export function Find({ item }: { item: GiantDef['item'] }) {
  const weapon = 'weapon' in item ? weaponDef(item.weapon) : null;
  return (
    <div className="st-find">
      <strong>
        <Glyph id={weapon ? WEAPON_GLYPH[weapon.id] : 'star'} size={18} /> {weapon ? weapon.name : (item as { name: string }).name}
      </strong>
      {weapon ? <AttackTable actions={attacksOf(weapon)} /> : <Lines lines={[FIND_STATS[(item as { id: ItemId }).id]]} />}
      {!weapon && FIND_WORDS[(item as { id: ItemId }).id] && <p className="cs-soft">{FIND_WORDS[(item as { id: ItemId }).id]}</p>}
    </div>
  );
}
