import { useState, type ReactNode } from 'react';
import { leavesIn, needsOf, perDay, shelvesOf, type Need, type Shelf } from '../econ/advisor';
import { BUILDINGS, ECON, GIANTS, RES, resName, type BuildingDef, type BuildingId, type Cost, type ResId } from '../econ/data';
import {
  atBase, atCamp, beds, build, canBuild, canMake, canRepair, dayOf, fillStores, forgeMakes, loadsOf, makeWeapon, nextLevel, packSize, repair, rest, strengthOf, type Econ,
} from '../econ/economy';
import { WEAPONS, weaponDef, type WeaponDef } from '../econ/gear';
import { visitorDef } from '../econ/people';
import { Face } from './EconPeople';
import { Glyph, WEAPON_GLYPH, type GlyphId } from './EconIcons';
import { HalfTag, StoreBar, TestBox, ToolBar, exact, rateTone } from './EconStores';

// The economy sandbox's camp screens (player view): Camp home, Stores, Build and Rest. They fill the screen with a tab
// bar at the bottom. Build and Rest are led by pictures, the others pair a picture with a few words. They can be looked
// at from anywhere, but building, making and fixing only work at camp.

export type CampView = 'home' | 'stores' | 'setout' | 'people' | 'build' | 'craft' | 'places';

const TABS: { id: string; label: string; glyph: GlyphId; view: CampView; views: CampView[] }[] = [
  { id: 'camp', label: 'Camp', glyph: 'tabCamp', view: 'home', views: ['home', 'stores', 'setout'] },
  { id: 'people', label: 'People', glyph: 'tabPeople', view: 'people', views: ['people'] },
  { id: 'build', label: 'Build', glyph: 'tools', view: 'build', views: ['build', 'craft'] },
  { id: 'journal', label: 'Journal', glyph: 'tabJournal', view: 'places', views: ['places'] },
];

interface FrameProps {
  view: CampView;
  title: string;
  sub?: ReactNode;
  /** A screen under another one has a way back in place of the menu. */
  onBack?(): void;
  onView(v: CampView): void;
  /** Closes the camp screens, back to the map. Shown in the header while the squad is out. */
  onMap?: () => void;
  menu: ReactNode;
  testButton: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
}

/** The frame every camp screen shares: a header, the screen, and the tabs. */
export function CampFrame({ view, title, sub, onBack, onView, onMap, menu, testButton, foot, children }: FrameProps) {
  const [open, setOpen] = useState(false);
  return (
    <section className="cs" role="dialog" aria-label={title}>
      <div className="cs-page">
        <header className={onBack ? 'cs-head is-under' : 'cs-head'}>
          {onBack && (
            <button type="button" className="cs-round" aria-label="Back" onClick={onBack}>
              <Glyph id="back" size={20} />
            </button>
          )}
          <div className="cs-title">
            <h2>{title}</h2>
            {sub && <div className="cs-sub">{sub}</div>}
          </div>
          {testButton}
          {onMap && (
            <button type="button" className="cs-round" aria-label="Back to the map" onClick={onMap}>
              <Glyph id="close" size={20} />
            </button>
          )}
          {!onBack && (
            <button type="button" className="cs-round" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
              <Glyph id="menu" size={20} />
            </button>
          )}
        </header>
        <div className="cs-body" key={view}>
          {children}
        </div>
        {foot && <div className="cs-foot">{foot}</div>}
        <nav className="cs-tabs" aria-label="Camp sections">
          {TABS.map((t) => (
            <button key={t.id} type="button" aria-current={t.views.includes(view) ? 'page' : undefined} onClick={() => onView(t.view)}>
              <Glyph id={t.glyph} size={22} />
              {t.label}
            </button>
          ))}
        </nav>
        {open && (
          <>
            <div className="menu-scrim" onClick={() => setOpen(false)} />
            <div className="menu-sheet" role="dialog" aria-label="Menu" onClick={(e) => (e.target as HTMLElement).closest('button') && setOpen(false)}>
              {menu}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** A sheet that slides over the bottom of a screen. */
export const Sheet = ({ title, glyph, face, sub, onClose, children }: { title: string; glyph?: GlyphId; face?: ReactNode; sub?: string; onClose(): void; children: ReactNode }) => (
  <div className="cs-over">
    <div className="cs-scrim" onClick={onClose} />
    <div className="cs-sheet" role="dialog" aria-label={title}>
      <h2>
        {glyph && <Glyph id={glyph} size={22} />}
        {face}
        <span>
          {title}
          {sub && <small className="is-warn">{sub}</small>}
        </span>
      </h2>
      {children}
    </div>
  </div>
);

const shortName = (id: ResId) => RES.find((r) => r.id === id)!.short ?? RES.find((r) => r.id === id)!.name;

const Rate = ({ x }: { x: Shelf }) => (
  <span className="cs-rate">
    <b className={rateTone(x)}>{perDay(x.net)}</b>
    <small>/day</small>
  </span>
);

const ShelfRow = ({ x, name, onTap, open }: { x: Shelf; name: string; onTap(): void; open?: boolean }) => (
  <button type="button" className="cs-shelf" aria-expanded={open} onClick={onTap}>
    <Glyph id={x.id} />
    <span className="cs-name">{name}</span>
    <b>{x.have}</b>
    <StoreBar x={x} />
    <Rate x={x} />
    <HalfTag on={x.idle} />
  </button>
);

/** Stores with something coming in or going out are shelves. The rest are only counted. */
const flows = (x: Shelf) => x.sources.length > 0 || RES.find((r) => r.id === x.id)!.kind === 'everyday';

// ---- 1. Camp home ----

export const CampSub = ({ s }: { s: Econ }) => (
  <>
    Day {dayOf(s)} · <Glyph id="person" size={14} label="People" /> {s.people.length} <Glyph id="bed" size={14} label="Beds" /> {beds(s)}
  </>
);

const NEED_GLYPH = (n: Need): GlyphId => (n.id === 'tools' ? 'tools' : 'shelf' in n ? n.shelf.id : 'person');

interface HomeProps {
  s: Econ;
  test: boolean;
  /** What happened while the squad rested. */
  news: string[];
  onView(v: CampView): void;
  onFix(): void;
  onVisitor(): void;
  onChange(next: Econ): void;
}

export function CampHome({ s, test, news, onView, onFix, onVisitor, onChange }: HomeProps) {
  const needs = needsOf(s);
  const open = (n: Need) => (n.id === 'tools' ? onFix() : n.id === 'visitor' ? onVisitor() : onView(n.id === 'free' ? 'people' : n.id === 'full' ? 'build' : 'stores'));
  return (
    <>
      {news.map((text, i) => (
        <p key={i} className="cs-news">
          {text}
        </p>
      ))}
      <h3>Needs you</h3>
      {needs.map((n) => (
        <button key={n.id} type="button" className="cs-card cs-need" onClick={() => open(n)}>
          {n.id === 'visitor' ? <Face who={visitorDef(s.visitor!.id)} /> : <Glyph id={NEED_GLYPH(n)} size={18} />}
          <span className={'shelf' in n || n.id === 'tools' ? 'cs-need-text' : 'cs-need-text is-wide'}>
            {n.title}
            <small>{n.note}</small>
          </span>
          {n.id === 'tools' && <ToolBar s={s} />}
          {'shelf' in n && <StoreBar x={n.shelf} />}
          {n.id === 'visitor' && <Glyph id="swap" />}
          <Glyph id="next" className="is-soft" />
        </button>
      ))}
      {!needs.length && <p className="cs-soft">Nothing today. All is well at camp.</p>}
      <h3>Stores</h3>
      {shelvesOf(s)
        .filter(flows)
        .map((x) => (
          <ShelfRow key={x.id} x={x} name={shortName(x.id)} onTap={() => onView('stores')} />
        ))}
      {test && (
        <TestBox className="econ-test-buttons">
          <button type="button" disabled={!atBase(s)} onClick={() => onChange(rest(s, 5))}>
            Rest 5 days
          </button>
          <button type="button" onClick={() => onChange(fillStores(s))}>
            Fill stores
          </button>
          <p className="econ-mono">
            strength {strengthOf(s)} · tools {s.tools.toFixed(0)}, -{ECON.wearPerDay}/day, x{ECON.wornPay} pay under {ECON.wornAt} · hungry {s.hungry} · next guest {s.people.length < beds(s) ? `in ${ECON.guestEvery - s.waited} days` : 'needs a bed'} · giants halve every {ECON.halfLife} days, floor {ECON.floor * 100}% · turn {s.turn} · seed {s.seed}
          </p>
        </TestBox>
      )}
    </>
  );
}

// ---- 2. Stores ----

function InAndOut({ x }: { x: Shelf }) {
  // Places of the same name share one entry.
  const from = [...new Set(x.sources.map((f) => f.name))].map((name) => {
    const same = x.sources.filter((f) => f.name === name);
    return { name, glyph: same[0].place.spot ?? ('giant' as const), n: same.length, amount: same.reduce((n, f) => n + f.amount, 0), idle: same.some((f) => f.idle) };
  });
  return (
    <>
      <div className="cs-flow">
        <span>In</span>
        {from.map((f) => (
          <span key={f.name} className="cs-from">
            <Glyph id={f.glyph} size={18} />
            {f.glyph === 'garden' ? 'Garden' : f.name}
            {f.n > 1 && ` ×${f.n}`}
            <b className={f.idle ? 'is-bad' : 'is-good'}>{perDay(f.amount)}</b>
          </span>
        ))}
        {!x.sources.length && <span className="cs-from">Nothing yet</span>}
      </div>
      {x.eaten > 0 && (
        <div className="cs-flow">
          <span>Out</span>
          <span className="cs-from">
            <Glyph id="person" size={18} />
            {x.eaters} {x.eaters === 1 ? 'person eats' : 'people eat'}
            <b className="is-bad">{perDay(-x.eaten)}</b>
          </span>
        </div>
      )}
    </>
  );
}

export function StoresScreen({ s, test }: { s: Econ; test: boolean }) {
  const [open, setOpen] = useState<ResId | null>('food');
  const all = shelvesOf(s);
  const still = all.filter((x) => !flows(x));
  return (
    <>
      {all.filter(flows).map((x) => (
        <div key={x.id} className={open === x.id ? 'cs-card is-open' : 'cs-closed'}>
          {open === x.id ? (
            <>
              <button type="button" className="cs-shelf-head" aria-expanded onClick={() => setOpen(null)}>
                <Glyph id={x.id} size={18} />
                <strong>{x.name}</strong>
                <b>{x.have}</b>
                <small>/{x.cap}</small>
                <span className="cs-gap" />
                <Rate x={x} />
              </button>
              <StoreBar x={x} />
              <InAndOut x={x} />
            </>
          ) : (
            <ShelfRow x={x} name={x.name} open={false} onTap={() => setOpen(x.id)} />
          )}
          {x.note && <p className={`cs-note is-${x.tone}`}>{x.note}</p>}
          {test && (
            <TestBox className="econ-mono">
              {exact(x.net)}
              {x.sources.map((f) => ` · ${f.name} ${f.sum}`).join('')}
              {x.eaten > 0 && ` · eaten ${x.eaten}`}
            </TestBox>
          )}
        </div>
      ))}
      {still.length > 0 && (
        <>
          <h3>Giant parts</h3>
          <div className="cs-parts">
            {still.map((x) => {
              const unknown = RES.find((r) => r.id === x.id)!.kind === 'unknown';
              return (
                <span key={x.id} className={unknown ? 'is-unknown' : ''}>
                  <Glyph id={x.id} size={18} />
                  {x.name} <b>{x.have}</b>
                  {unknown && <small>use unknown</small>}
                </span>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

// ---- 3. Build ----

/** One bar for each material, filling toward its cost, with a check when there is enough. */
export const CostBars = ({ s, cost }: { s: Econ; cost: Cost }) => (
  <div className="cs-costs">
    {(Object.entries(cost) as [ResId, number][]).map(([r, n]) => {
      const have = s.stores[r];
      return (
        <div key={r} role="img" aria-label={`${resName(r)}: ${have} of ${n}`}>
          <Glyph id={r} />
          <span className="cs-cost">
            <i style={{ width: `${Math.min(100, (have / n) * 100)}%` }} />
          </span>
          <span className={have < n ? 'is-bad' : ''}>
            {have}/{n}
          </span>
          {have >= n ? <Glyph id="check" className="is-good" /> : <span className="cs-check" />}
        </div>
      );
    })}
  </div>
);

const Dots = ({ n, of }: { n: number; of: number }) => (
  <span className="cs-dots" role="img" aria-label={`Level ${n} of ${of}`}>
    {Array.from({ length: of }, (_, i) => (
      <i key={i} className={i < n ? 'is-on' : ''} />
    ))}
  </span>
);

/** What there is now, and dashed after a plus, what the next level adds. */
const Gain = ({ label, now, more, children }: { label: string; now: number; more: number; children(i: number, dashed: boolean): ReactNode }) => (
  <span className="cs-gain" role="img" aria-label={`${label}: ${now}${more ? `, plus ${more}` : ''}`}>
    {Array.from({ length: now }, (_, i) => children(i, false))}
    {more > 0 && <b>+</b>}
    {Array.from({ length: more }, (_, i) => children(now + i, true))}
  </span>
);

function Gains({ s, id }: { s: Econ; id: BuildingId }) {
  const at = s.built[id];
  const next = nextLevel(s, id) ? at + 1 : at;
  const chests = (label: string) => (
    <Gain label={label} now={at + 1} more={next - at}>
      {(i, dashed) => <Glyph key={i} id="chest" size={18} dashed={dashed} />}
    </Gain>
  );
  if (id === 'hut') {
    return (
      <Gain label="Beds" now={ECON.beds[at]} more={ECON.beds[next] - ECON.beds[at]}>
        {(i, dashed) => <Glyph key={i} id="bed" size={18} dashed={dashed} />}
      </Gain>
    );
  }
  if (id === 'rack') {
    return (
      <span className="cs-gains">
        <span>
          <Glyph id="pack" className="is-soft" />
          <Gain label="Rations in the pack" now={packSize(s)} more={ECON.pack[next] - ECON.pack[at]}>
            {(i, dashed) => <i key={i} className={dashed ? 'cs-ration is-dashed' : 'cs-ration'} />}
          </Gain>
        </span>
        <span>
          <Glyph id="food" className="is-soft" />
          {chests('Room for food')}
        </span>
      </span>
    );
  }
  if (id === 'workshop') {
    return (
      <span className="cs-gain">
        <Glyph id="wood" className="is-soft" />
        <Glyph id="stone" className="is-soft" />
        <Glyph id="fiber" className="is-soft" />
        <i className="cs-space" />
        {chests('Room for materials')}
      </span>
    );
  }
  const known = WEAPONS.filter((w) => w.forge && w.forge <= at);
  const coming = WEAPONS.filter((w) => w.forge === next && next > at);
  return (
    <span className="cs-gain" role="img" aria-label={`${known.length ? `Makes: ${known.map((w) => w.name).join(', ')}. ` : ''}${coming.length ? `Next: ${coming.map((w) => w.name).join(', ')}` : ''}`}>
      {known.map((w) => (
        <Glyph key={w.id} id={WEAPON_GLYPH[w.id]} size={20} />
      ))}
      {coming.length > 0 && known.length > 0 && <b>+</b>}
      {coming.map((w) => (
        <Glyph key={w.id} id={WEAPON_GLYPH[w.id]} size={20} dashed className="is-good" />
      ))}
    </span>
  );
}

interface BuildProps {
  s: Econ;
  onView(v: CampView): void;
  onChange(next: Econ): void;
}

const BuildTabs = ({ on, onView }: { on: 'build' | 'craft'; onView(v: CampView): void }) => (
  <div className="cs-seg">
    <button type="button" aria-pressed={on === 'build'} onClick={() => onView('build')}>
      Buildings
    </button>
    <button type="button" aria-pressed={on === 'craft'} onClick={() => onView('craft')}>
      Crafting
    </button>
  </div>
);

const Away = ({ s }: { s: Econ }) => (atCamp(s) ? null : <p className="cs-soft">Go to camp to build or make anything.</p>);

export function BuildScreen({ s, onView, onChange }: BuildProps) {
  const card = (b: BuildingDef) => {
    const next = nextLevel(s, b.id);
    const now = s.built[b.id];
    return (
      <div key={b.id} className="cs-card cs-build">
        <div className="cs-line">
          <strong>{b.name}</strong>
          <Dots n={now} of={b.levels.length} />
        </div>
        <div className="cs-line">
          <Gains s={s} id={b.id} />
          {next && (
            <button type="button" className="cs-go" disabled={!canBuild(s, b.id)} aria-label={`${now ? 'Improve' : 'Build'} the ${b.name.toLowerCase()}. ${next.gives}`} onClick={() => onChange(build(s, b.id))}>
              {now ? 'Improve' : 'Build'}
            </button>
          )}
        </div>
        {next && <CostBars s={s} cost={next.cost} />}
      </div>
    );
  };
  const finds = GIANTS.flatMap((g) => ('id' in g.item && s.items.includes(g.item.id) ? [g.item] : []));
  return (
    <>
      <BuildTabs on="build" onView={onView} />
      <Away s={s} />
      {[...BUILDINGS].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).map(card)}
      {finds.length > 0 && <h3>Found in giants</h3>}
      {finds.map((f) => (
        <p key={f.id} className="cs-find">
          <strong>{f.name}</strong> {f.does}
        </p>
      ))}
    </>
  );
}
const ORDER: BuildingId[] = ['hut', 'rack', 'workshop', 'forge'];

const HERO_NAMES = { hunter: 'Hunter', brewer: 'Brewer', spotter: 'Spotter' };

/** Weapons only, for now. The squad always carries the strongest camp owns. A Crafter makes the rest by themselves. */
export function CraftScreen({ s, onView, onChange }: BuildProps) {
  const carried = loadsOf(s).flatMap(({ who, load }) => load.map((w) => ({ w, who })));
  const card = (w: WeaponDef) => {
    const ready = forgeMakes(s, w);
    return (
      <div key={w.id} className={`cs-card cs-build${ready ? '' : ' is-locked'}`}>
        <div className="cs-line">
          <Glyph id={WEAPON_GLYPH[w.id]} size={20} />
          <strong>{w.name}</strong>
          <span className="cs-tag">{HERO_NAMES[w.hero]}</span>
        </div>
        <div className="cs-line">
          <span className="cs-does">
            {w.does}
            <Power n={w.power} />
          </span>
          <button type="button" className="cs-go" disabled={!canMake(s, w)} aria-label={`Make the ${w.name.toLowerCase()}`} onClick={() => onChange(makeWeapon(s, w.id))}>
            Make
          </button>
        </div>
        {ready ? <CostBars s={s} cost={w.cost!} /> : <p className="cs-soft">Needs forge level {w.forge}</p>}
      </div>
    );
  };
  const open = WEAPONS.filter((w) => w.forge && !s.weapons.includes(w.id) && w.forge <= s.built.forge + 1);
  return (
    <>
      <BuildTabs on="craft" onView={onView} />
      <Away s={s} />
      <h3>The squad carries</h3>
      <div className="cs-card">
        {carried.map(({ w, who }) => (
          <div key={w.id} className="cs-line">
            <Glyph id={WEAPON_GLYPH[w.id]} size={18} />
            <span className="cs-name">{weaponDef(w.id).name}</span>
            <small>{who.name}</small>
            <span className="cs-gap" />
            <Power n={w.power} />
          </div>
        ))}
        <div className="cs-line cs-total">
          <span className="cs-name">Strength</span>
          <span className="cs-gap" />
          <Power n={strengthOf(s)} />
        </div>
      </div>
      {open.length > 0 && <h3>The forge can make</h3>}
      {open.map(card)}
    </>
  );
}

/** Strength as the same diamonds the entrance cards use. */
const Power = ({ n }: { n: number }) => (
  <span className="econ-pips" role="img" aria-label={`Strength ${n}`}>
    {Array.from({ length: n }, (_, i) => (
      <i key={i} className="is-you" />
    ))}
  </span>
);

// ---- 4. Rest, and fixing the tools ----

const Suns = ({ n }: { n: number }) => (
  <>
    {Array.from({ length: n }, (_, i) => (
      <Glyph key={i} id="sun" size={n > 1 ? 16 : 20} />
    ))}
  </>
);

/** Tomorrow on the same shelves: pale comes in, striped is used up. */
export function RestSheet({ s, onRest, onClose }: { s: Econ; onRest(days: number): void; onClose(): void }) {
  const rows = shelvesOf(s).filter((x) => Math.round(x.net * 2));
  return (
    <Sheet title="Rest a day?" glyph="sun" onClose={onClose}>
      <div className="cs-rest">
        {rows.map((x) => (
          <div key={x.id} className="cs-line">
            <Glyph id={x.id} />
            <span className="cs-name">{shortName(x.id)}</span>
            <StoreBar x={x} />
            <b className={rateTone(x)}>{perDay(x.net)}</b>
            <HalfTag on={x.idle} />
          </div>
        ))}
        <div className="cs-line">
          <Glyph id="tools" />
          <span className="cs-name">Tools</span>
          <ToolBar s={s} next />
          <b className="is-bad">{perDay(-Math.min(s.tools, ECON.wearPerDay))}</b>
          <HalfTag on={false} />
        </div>
        {s.visitor && (
          <div className="cs-line cs-rest-visitor">
            <Face who={visitorDef(s.visitor.id)} />
            <span className="cs-name">{visitorDef(s.visitor.id).name}</span>
            <span className="cs-gap" />
            <span className="is-warn" role="img" aria-label={leavesIn(s.visitor.leaves - dayOf(s))}>
              {Array.from({ length: s.visitor.leaves - dayOf(s) }, (_, i) => (
                <Glyph key={i} id="sun" />
              ))}
            </span>
          </div>
        )}
      </div>
      <div className="cs-buttons">
        <button type="button" onClick={onClose}>
          Not now
        </button>
        <button type="button" className="cs-amber" aria-label="Rest 1 day" onClick={() => onRest(1)}>
          <Suns n={1} /> Rest
        </button>
        <button type="button" aria-label="Rest 3 days" onClick={() => onRest(3)}>
          <Suns n={3} />
        </button>
      </div>
    </Sheet>
  );
}

export function FixSheet({ s, onChange, onClose }: { s: Econ; onChange(next: Econ): void; onClose(): void }) {
  return (
    <Sheet title="Fix the tools" glyph="tools" onClose={onClose}>
      <ToolBar s={s} />
      <p className="cs-soft">Below the red mark, cleared places pay half.</p>
      <CostBars s={s} cost={ECON.repairCost} />
      {!atCamp(s) && <p className="cs-soft">Go to camp to fix them.</p>}
      <div className="cs-buttons">
        <button type="button" onClick={onClose}>
          Not now
        </button>
        <button type="button" className="cs-amber" disabled={!canRepair(s)} onClick={() => (onChange(repair(s)), onClose())}>
          Fix
        </button>
      </div>
    </Sheet>
  );
}
