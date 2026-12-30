// The game's camp screens (src/ui/EconCamp.tsx), with a tab for the giant and the weapons this map has.
import type { ReactNode } from 'react';
import { useKept } from '../../notes/scene';
import { leavesIn,needsOf,perDay,shelvesOf,type Need,type Shelf } from '../../econ/advisor';
import { ARTIFACTS,BUILDINGS,ECON,GIANTS,RES,type BuildingDef,type BuildingId,type Cost,type ResId } from '../../econ/data';
import {
atBase,atCamp,beds,bedsBy,build,canBuild,canRepair,dayOf,fillStores,guestEvery,isHungry,knowsWeapon,nextLevel,repair,strengthOf,visitEvery,wearOf,type Econ,
} from '../../econ/economy';
import { weaponsHere } from './weapons';
import { visitorDef } from '../../econ/people';
import type { Place } from '../../econ/world';
import { Face } from '../../ui/EconPeople';
import { Glyph,type GlyphId } from '../../ui/EconIcons';
import { Find,StoreBar,TestBox,ToolBar,exact,rateTone } from '../../ui/EconStores';
import { CostRows,Lines,Tag,type Line } from '../../ui/Stats';
import { days } from './Bits';

// The economy sandbox's camp screens (player view): Camp home, Stores, Build and Rest. They fill the screen with a tab
// bar at the bottom. Build and Rest are led by pictures, the others pair a picture with a few words. They can be looked
// at from anywhere, but building, making and fixing only work at camp.

export type CampView = 'home' | 'stores' | /** The game's screen. A run has no way to it. */ 'setout' | 'people' | 'hero' | 'build' | 'craft' | 'days' | 'creatures' | 'places' | 'giant';

const TABS: { id: string; label: string; glyph: GlyphId; view: CampView; views: CampView[] }[] = [
  { id: 'camp', label: 'Camp', glyph: 'tabCamp', view: 'home', views: ['home', 'stores'] },
  { id: 'people', label: 'People', glyph: 'tabPeople', view: 'people', views: ['people', 'hero'] },
  { id: 'build', label: 'Build', glyph: 'tools', view: 'build', views: ['build', 'craft'] },
  { id: 'giant', label: 'Giant', glyph: 'giant', view: 'giant', views: ['giant'] },
  { id: 'journal', label: 'Journal', glyph: 'tabJournal', view: 'days', views: ['days', 'places', 'creatures'] },
];

interface FrameProps {
  /** Nobody knows of any giant yet: the tab goes by another name. */
  view: CampView;
  title: string;
  sub?: ReactNode;
  /** A screen under another one has a way back in place of the menu. */
  onBack?(): void;
  onView(v: CampView): void;
  /** Closes the camp screens, back to the map. Shown in the header while the squad is out. */
  onMap?: () => void;
  /** How many things need the player, on the Camp tab. */
  needs: number;
  menu: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
}

/** The frame every camp screen shares: a header, the screen, and the tabs. */
export function CampFrame({ view, title, sub, onBack, onView, onMap, needs, menu, foot, children }: FrameProps) {
  const [open, setOpen] = useKept('econ.menu', false);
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
              <span className="cs-tab-icon">
                <Glyph id={t.glyph} size={22} />
                {t.id === 'camp' && needs > 0 && <b className="round-badge" aria-label={`${needs} need you`}>{needs}</b>}
              </span>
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
  </button>
);

/** Stores with something coming in or going out are shelves. The rest are only counted. */
const flows = (x: Shelf) => x.sources.length > 0 || RES.find((r) => r.id === x.id)!.kind === 'everyday';

// ---- 1. Camp home ----

export const CampSub = ({ s }: { s: Econ }) => (
  <>
    Day {dayOf(s)} · <Glyph id="person" size={14} label="People" /> {s.people.length} <Glyph id="bed" size={14} label="Beds" /> {beds(s)}
    {isHungry(s) && <Tag tone="bad">Hungry</Tag>}
  </>
);

const NEED_GLYPH = (n: Need): GlyphId => (n.id === 'tools' ? 'tools' : n.id === 'hungry' ? 'food' : 'shelf' in n ? n.shelf.id : n.id === 'goal' ? 'anvil' : n.id === 'depth' ? n.place.spot! : 'person');

/** Empty beds, and when someone may come to fill one. */
function Beds({ s }: { s: Econ }) {
  const empty = Math.max(0, beds(s) - s.people.length);
  const food = s.people.length * ECON.eats;
  const lines: Line[] = [{ glyph: 'bed', name: 'Empty beds', value: `${empty}` }];
  if (empty) {
    const fed = !isHungry(s) && s.stores.food >= food;
    lines.push({ glyph: 'person', name: fed ? 'Next person due in' : `Nobody moves in until camp has ${food} food`, value: fed ? days(Math.max(1, guestEvery(s) - s.waited)) : undefined });
    if (!s.visitor) lines.push({ glyph: 'swap', name: 'Next visitor in', value: days(Math.max(1, visitEvery(s) - s.quiet)) });
  }
  return (
    <div className="cs-card">
      <Lines lines={lines} />
    </div>
  );
}

interface HomeProps {
  s: Econ;
  test: boolean;
  onView(v: CampView): void;
  onFix(): void;
  /** To giving the first people their jobs. */
  onJobs(): void;
  onVisitor(): void;
  onHero(id: string): void;
  onPlace(p: Place): void;
  onWait(days: number): void;
  onChange(next: Econ): void;
}

export function CampHome({ s, test, onView, onFix, onJobs, onVisitor, onHero, onPlace, onWait, onChange }: HomeProps) {
  const needs = needsOf(s);
  const open = (n: Need) => (n.id === 'jobs' ? onJobs() : n.id === 'tools' ? onFix() : n.id === 'visitor' ? onVisitor() : n.id === 'skill' ? onHero(n.who!.id) : n.id === 'depth' ? onPlace(n.place) : onView(n.id === 'free' ? 'people' : n.id === 'goal' ? 'craft' : n.id === 'full' ? 'build' : 'stores'));
  return (
    <>
      <h3>Needs you</h3>
      {needs.map((n, i) => (
        <button key={`${n.title} ${i}`} type="button" className="cs-card cs-need" onClick={() => open(n)}>
          {n.id === 'visitor' ? <Face who={visitorDef(s.visitor!.id)} /> : n.id === 'skill' ? <Face who={n.who} /> : <Glyph id={NEED_GLYPH(n)} size={18} />}
          <span className={'shelf' in n || n.id === 'tools' ? 'cs-need-text' : 'cs-need-text is-wide'}>
            {n.title}
            {n.note && <small>{n.note}</small>}
          </span>
          {n.id === 'tools' && <ToolBar s={s} />}
          {'shelf' in n && <StoreBar x={n.shelf} />}
          {n.id === 'visitor' && <Glyph id="swap" />}
          {n.id === 'skill' && <Glyph id="star" className="is-warn" />}
          <Glyph id="next" className="is-soft" />
        </button>
      ))}
      {!needs.length && <p className="cs-soft">Nothing today.{!isHungry(s) && ' All is well at camp.'}</p>}
      <Beds s={s} />
      <h3>Stores</h3>
      {shelvesOf(s)
        .filter(flows)
        .map((x) => (
          <ShelfRow key={x.id} x={x} name={shortName(x.id)} onTap={() => onView('stores')} />
        ))}
      {test && (
        <TestBox className="econ-test-buttons">
          <button type="button" disabled={!atBase(s)} onClick={() => onWait(5)}>
            Wait 5 days
          </button>
          <button type="button" onClick={() => onChange(fillStores(s))}>
            Fill stores
          </button>
          <p className="econ-mono">
            weapon power {strengthOf(s)} · tools {s.tools.toFixed(0)}, -{wearOf(s)}/day, x{ECON.wornPay} pay under {ECON.wornAt} · hungry {s.hungry} · next guest {s.people.length < beds(s) ? `in ${guestEvery(s) - s.waited} days` : 'needs a bed'} · giants halve every {ECON.halfLife} days, floor {ECON.floor * 100}% · turn {s.turn} · seed {s.seed}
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
    return { name, glyph: same[0].place ? (same[0].place.spot ?? ('giant' as const)) : ('person' as const), n: same.length, amount: same.reduce((n, f) => n + f.amount, 0) };
  });
  return (
    <>
      <div className="st-flow">
        <h4>In</h4>
        {from.map((f) => (
          <span key={f.name}>
            <Glyph id={f.glyph} size={18} />
            <span>
              {f.glyph === 'garden' ? 'Garden' : f.name}
              {f.n > 1 && ` ×${f.n}`}
            </span>
            <b className="is-good">{perDay(f.amount)}</b>
          </span>
        ))}
        {!x.sources.length && <small>Nothing yet</small>}
      </div>
      {x.eaten > 0 && (
        <div className="st-flow">
          <h4>Out</h4>
          <span>
            <Glyph id="person" size={18} />
            <span>
              {x.eaters} {x.eaters === 1 ? 'person eats' : 'people eat'}
            </span>
            <b className="is-bad">{perDay(-x.eaten)}</b>
          </span>
        </div>
      )}
    </>
  );
}

export function StoresScreen({ s, test }: { s: Econ; test: boolean }) {
  const [open, setOpen] = useKept<ResId | null>('econ.shelf', 'food');
  const all = shelvesOf(s);
  const deep = all.filter((x) => !flows(x) && RES.find((r) => r.id === x.id)!.kind === 'deep');
  const still = all.filter((x) => !flows(x) && !deep.includes(x));
  return (
    <>
      {all.filter((x) => flows(x) || deep.includes(x)).map((x) => (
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

/** What something costs against what camp has. */
export const CostBars = ({ s, cost }: { s: Econ; cost: Cost }) => (
  <CostRows rows={(Object.entries(cost) as [ResId, number][]).map(([r, need]) => ({ glyph: r, name: RES.find((x) => x.id === r)!.name, have: s.stores[r], need }))} />
);

/** One icon, what it is, and the number now and after the next level. The forge names what it adds. */
function Gain({ s, id }: { s: Econ; id: BuildingId }) {
  const at = s.built[id];
  const next = nextLevel(s, id) ? at + 1 : at;
  const change = (by: readonly number[]) => (next > at ? `${by[at]} → ${by[next]}` : `${by[at]}`);
  const names = (keep: (forge: number) => boolean) => weaponsHere(s.seed).filter((w) => w.forge && keep(w.forge) && knowsWeapon(s, w)).map((w) => w.name).join(', ');
  const [glyph, label, value]: [GlyphId, string, string] =
    id === 'hut'
      ? ['bed', 'Beds', change(bedsBy(s))]
      : id === 'rack'
        ? ['food', 'Food storage', change(ECON.foodCap)]
        : id === 'workshop'
          ? ['chest', 'Storage per material', change(ECON.materialCap)]
          : next > at
            ? ['anvil', 'New:', names((forge) => forge === next)]
            : ['anvil', 'Makes:', names((forge) => forge <= at)];
  return (
    <span className="cs-gain">
      <Glyph id={glyph} size={18} />
      <span>
        {label} <b>{value}</b>
      </span>
    </span>
  );
}

interface BuildProps {
  s: Econ;
  onView(v: CampView): void;
  onChange(next: Econ): void;
}

export const BuildTabs = ({ on, onView }: { on: 'build' | 'craft'; onView(v: CampView): void }) => (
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
          <small className="cs-level">{now ? `Level ${now} of ${b.levels.length}` : `Not built · ${b.levels.length} levels`}</small>
        </div>
        <div className="cs-line">
          <Gain s={s} id={b.id} />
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
  const finds = [...GIANTS.flatMap((g) => ('id' in g.item ? [g.item] : [])), ...ARTIFACTS].filter((x) => s.items.includes(x.id));
  return (
    <>
      <BuildTabs on="build" onView={onView} />
      <Away s={s} />
      {[...BUILDINGS].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).map(card)}
      {finds.length > 0 && <h3>Unique finds</h3>}
      {finds.length > 0 && (
        <div className="cs-card">
          {finds.map((f) => (
            <Find key={f.id} item={f} />
          ))}
        </div>
      )}
    </>
  );
}
const ORDER: BuildingId[] = ['hut', 'rack', 'workshop', 'forge'];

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
    <Sheet title="Wait a day?" glyph="sun" onClose={onClose}>
      <div className="cs-rest">
        {rows.map((x) => (
          <div key={x.id} className="cs-line">
            <Glyph id={x.id} />
            <span className="cs-name">{shortName(x.id)}</span>
            <StoreBar x={x} />
            <b className={rateTone(x)}>{perDay(x.net)}</b>
          </div>
        ))}
        <div className="cs-line">
          <Glyph id="tools" />
          <span className="cs-name">Tools</span>
          <ToolBar s={s} next />
          <b className="is-bad">{perDay(-Math.min(s.tools, wearOf(s)))}</b>
        </div>
        {s.visitor && (
          <div className="cs-line cs-rest-visitor">
            <Face who={visitorDef(s.visitor.id)} />
            <span className="cs-name">{visitorDef(s.visitor.id).title}</span>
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
        <button type="button" className="cs-amber" aria-label="Wait 1 day" onClick={() => onRest(1)}>
          <Suns n={1} /> Wait
        </button>
        <button type="button" aria-label="Wait 3 days" onClick={() => onRest(3)}>
          <Suns n={3} />
        </button>
      </div>
    </Sheet>
  );
}

export function FixSheet({ s, onChange, onClose }: { s: Econ; onChange(next: Econ): void; onClose(): void }) {
  return (
    <Sheet title="Fix the tools" glyph="tools" onClose={onClose}>
      <div className="cs-line">
        <ToolBar s={s} />
        <b>{Math.round(s.tools)}%</b>
      </div>
      <p className="cs-soft">Below the red mark, cleared places give {ECON.wornPay}x.</p>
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
