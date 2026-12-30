// The game's place cards (src/ui/EconPlaces.tsx), which also say when parts for the row lie in a place.
import { Fragment,useState,type ReactNode } from 'react';
import { ECON,RES,amountsText,spotDef,SIZES,type Amounts,type ResId } from '../../econ/data';
import { EYES,aDay,crewTimes,estimateOf,headsUpOf,knownOf,payStateOf,saidAt,titleOf,whereOf,type Estimate,type HeadsUp } from '../../econ/advisor';
import {
OUTPOST_SHORT,atBase,atCamp,squadOf,crewPlaces,dailyOf,findName,findOf,giantAt,guessTurns,hasLeft,isCleared,keepersOf,leftIn,nameOf,outpostBlock,outpostCost,personOn,eyeOf,sharpest,strengthOf,yieldOf,type Econ,type Keeper,type YieldRow,
} from '../../econ/economy';
import { findLayer,overrun } from '../../econ/economy';
import { foeHarder,foeHealth,foesLeft,siteHealth,siteHarder } from '../../econ/inside';
import { dangerOf,depthDef,goesDeeper,hidesMore,isOverrun,isSettled,startsOpen,depthOf,layerWaits,DEEPEST } from '../../econ/depths';
import type { Place } from '../../econ/world';
import { CostBars,type CampView } from '../../ui/EconCamp';
import { JournalTabs,OUTPOST_BOOST } from '../../ui/EconHeroes';
import { Glyph } from '../../ui/EconIcons';
import { DepthBars,KeeperFocus } from '../../ui/EconDepth';
import { Bag,Face } from '../../ui/EconPeople';
import { OrderPicks } from '../../ui/EconSquad';
import type { Orders } from '../../econ/squad';
import { warningsOf } from './send';
import { TestBox,ToolBar } from '../../ui/EconStores';
import { HealthBar,Lines,Tag,type Line } from '../../ui/Stats';
import { OutpostDefenses } from './Defenses';
import { findsIn, isHushed, type RunEcon } from './giant';

// The economy sandbox's place cards: what is known from afar, the entrance, and a cleared place with its outpost. The
// player's part speaks in the advisor's words. Exact numbers and hidden names are only in the playtest view's boxes.

const Row = ({ name, tone = '', children }: { name: string; tone?: string; children: ReactNode }) => (
  <div className="econ-sec">
    <span>{name}</span>
    <div className={tone}>{children}</div>
  </div>
);

const round = (n: number, places = 2) => String(Math.round(n * 10 ** places) / 10 ** places);

const NAME = (r: ResId) => RES.find((x) => x.id === r)!.name;

/** What is taken once, one line for each material in the stores' order. */
export const harvestLines = (a: Amounts): Line[] => RES.filter((r) => a[r.id]).map((r) => ({ glyph: r.id, name: r.name, value: Math.round(a[r.id]!) }));

export const Harvest = ({ title = 'Harvestable Resources', a, none = 'Nothing left', foods = [] }: { title?: string; a: Amounts; /** Says that there is nothing to list. */ none?: string; /** What the food was, in small type under its line. */ foods?: string[] }) => {
  const lines = harvestLines(a).map((x) => (x.glyph === 'food' && foods.length ? { ...x, note: foods.join(', ') } : x));
  return <Lines title={title} tags={lines.length ? null : <Tag>{none}</Tag>} lines={lines} />;
};
/** What the squad left behind. Nobody can say how much that is in a giant that is not cleared. */
export const Leftovers = ({ s, p }: { s: Econ; p: Place }) =>
  estimateOf(s, p) || isCleared(s, p) ? <Harvest title="Still inside" a={leftIn(s, p)} /> : <Lines title="Still inside" lines={[{ glyph: 'giant', name: 'Giant parts', value: 'Unknown' }]} />;
const overrunLine = (s: Econ, p: Place) => `Creatures from ${depthDef(p)!.from} have overrun it. ${depthDef(p)!.idle} until the squad clears ${depthOf(s, p).found > 1 ? 'its deepest level' : 'it'} again.`;
/** What a place gives a day, one line for each thing. */
export const DailyLines = ({ rows }: { rows: YieldRow[] }) => <Lines lines={rows.map((x) => ({ glyph: x.id, name: NAME(x.id), value: aDay(x.base + x.bonus) }))} />;

/** What a cleared place gives a day as things are, who its Keeper is, and what cuts it. */
export function Yield({ s, p, keepers, title = 'Daily Yield', children }: { s: Econ; p: Place; keepers: Map<number, Keeper>; title?: string; children?: ReactNode }) {
  const { keeper, hungry, worn, thinning } = payStateOf(s, p, keepers);
  return (
    <div className="st-block is-wide">
      <div className="st-head">
        <h3>{title}</h3>
        {keeper && <Tag>Keeper: {keeper === 'crew' ? 'outpost crew' : keeper.name}</Tag>}
        {hungry && <Tag tone="bad">Hungry: adds nothing</Tag>}
        {worn && <Tag tone="bad">{ECON.wornPay}x: worn tools</Tag>}
        {thinning && <Tag tone="warn">Thinning</Tag>}
        {children}
      </div>
      <DailyLines rows={yieldOf(s, p, keepers.get(p.id))} />
    </div>
  );
}

/** What a place not cleared yet would give: both lists, with "Unknown" where the numbers will be. */
function Gives({ guess }: { guess: Estimate | null }) {
  if (!guess) {
    const giant: Line = { glyph: 'giant', name: 'Giant parts', value: 'Unknown' };
    return (
      <>
        <Lines title="Harvestable Resources" lines={[giant, { glyph: 'star', name: 'A find', value: 'First of its kind' }]} />
        <Lines title="Expected Daily Yield" tags={<Tag tone="warn">Thins over time</Tag>} lines={[giant]} />
      </>
    );
  }
  const unknown = (all: ResId[]) => all.map((r): Line => ({ glyph: r, name: NAME(r), value: 'Unknown' }));
  return (
    <>
      {guess.harvest ? <Harvest a={guess.harvest} /> : <Lines title="Harvestable Resources" lines={unknown(guess.holds)} />}
      {guess.daily ? (
        <div className="st-block is-wide">
          <div className="st-head">
            <h3>Expected Daily Yield</h3>
          </div>
          <DailyLines rows={guess.daily} />
        </div>
      ) : (
        <Lines title="Expected Daily Yield" lines={unknown(guess.gives)} />
      )}
    </>
  );
}

/** What its crew adds: one figure while every place it keeps gets the usual one, and otherwise the real figure for each. */
function crewLines(s: Econ, at: number): Line[] {
  const kept = crewPlaces(s, at).map((p) => ({ p, gets: crewTimes(s, p) }));
  const where = `the ${ECON.outpostCrew} nearest places without a Keeper`;
  if (kept.every((x) => x.gets.every((g) => g.times === OUTPOST_BOOST))) return [{ glyph: 'person', name: `${OUTPOST_BOOST}x yield at ${where}` }];
  return [
    { glyph: 'person', name: `More yield at ${where}` },
    ...kept.map(({ p, gets }): Line => ({
      glyph: p.spot ?? 'giant',
      name: `${nameOf(s, p)}: ${gets.every((g) => g.times === gets[0].times) ? `${gets[0].times}x` : gets.map((g) => `${g.times}x ${NAME(g.id).toLowerCase()}`).join(', ')}`,
    })),
  ];
}

const outpostLines = (s: Econ, at: number, scouts: boolean): Line[] => [
  { glyph: 'heart', name: 'Heals the squad fully on arrival' },
  ...(scouts ? [{ glyph: 'eye', name: 'Finds places within a day' } as const] : []),
  ...crewLines(s, at),
];

/** The playtest view's numbers for a place, in one line for the map or the list. */
export function exactLine(s: Econ, p: Place): string {
  return p.spot ? `${nameOf(s, p)} · ${SIZES[p.size].name.toLowerCase()} · d${dangerOf(s, p)} · ${round(guessTurns(s, p) / ECON.turnsPerDay)}d` : `${nameOf(s, p)} · d${p.danger}`;
}

function ExactBox({ s, p }: { s: Econ; p: Place }) {
  const giant = giantAt(s, p);
  const turns = giant ? 0 : guessTurns(s, p);
  const danger = dangerOf(s, p);
  const depth = depthOf(s, p);
  return (
    <TestBox className="econ-mono">
      <b>{nameOf(s, p)}</b> · place {p.id} · {p.far} steps from the first camp
      <br />
      danger {danger} · weapon power {strengthOf(s)} · creatures: health x{round((p.spot ? siteHealth : foeHealth)(danger))}, blows +{(p.spot ? siteHarder : foeHarder)(danger)}
      <br />
      {!giant && `guess ${turns} turns = ${round(turns / ECON.turnsPerDay)} d · size x${SIZES[p.size].pays}`}
      <br />
      inside {amountsText(leftIn(s, p)) || 'nothing'}
      {findOf(s, p) && ` + ${findName(findOf(s, p)!).name}`} · daily {amountsText(dailyOf(s, p))}
      {giant && ` · halves every ${ECON.halfLife} d, floor ${ECON.floor * 100}%`}
      {goesDeeper(p) && (
        <>
          <br />
          {hidesMore(s, p) ? `hides a ${depthDef(p)!.name.toLowerCase()}${startsOpen(s, p) ? ', open from the start' : ''}` : 'hides nothing'} · layer {depth.found} of {DEEPEST} · explored {round(depth.explored)} · infested {round(depth.infested)}
        </>
      )}
    </TestBox>
  );
}

/** What someone in the squad makes of it, in place of any score. */
function Said({ s, p }: { s: Econ; p: Place }) {
  const { who, line } = saidAt(s, p);
  return (
    <div className="econ-said">
      <Face who={who} size={36} />
      <p>
        <strong>{who.name}</strong>
        <q>{line}</q>
      </p>
    </div>
  );
}

/** Wounds, worn tools and hunger, when there are any. */
function HeadsUpBlock({ s }: { s: Econ }) {
  const { hurt, worn, hungry } = headsUpOf(s);
  if (!hurt.length && !worn && !hungry) return null;
  return (
    <div className="st-block">
      <div className="st-head">
        <h3>Heads up</h3>
        {hungry && <Tag tone="bad">Hungry: hits weaker</Tag>}
      </div>
      <Hurt hurt={hurt} />
      {worn && (
        <div className="st-person">
          <Glyph id="tools" size={20} />
          <span>Tools</span>
          <ToolBar s={s} />
          <Tag tone="bad">Yields {ECON.wornPay}x</Tag>
        </div>
      )}
    </div>
  );
}

const Hurt = ({ hurt }: Pick<HeadsUp, 'hurt'>) =>
  hurt.map((x) => (
    <div key={x.who.id} className="st-person">
      <Face who={x.who} size={24} />
      <span>{x.who.name}</span>
      <HealthBar now={x.now} of={x.of} />
    </div>
  ));

/** The playtest shortcut past a fight. */
const ClearNow = ({ onClear }: { onClear(sure: boolean): void }) => (
  <TestBox className="econ-test-buttons">
    <button type="button" onClick={() => onClear(true)}>
      Clear now: no fight, time, food or risk
    </button>
  </TestBox>
);

interface Props {
  s: Econ;
  p: Place;
  test: boolean;
  /** Steps to it from the first camp over known ground, and whether there is a way from where the squad stands. */
  fromCamp: number;
  way: boolean;
  onClose(): void;
  onGo(): void;
  onClear(sure: boolean): void;
  onChange(next: Econ): void;
  /** The orders the squad takes in with it. */
  orders: Orders;
  onOrders(o: Orders): void;
  /** Walks the squad there, where it is not there already, and sends it in by itself. */
  onSend(): void;
  /** The squad was sent here before anyone could tell what it is, and waits to be told again. */
  waiting?: boolean;
  onOutpost(): void;
  onRest(): void;
  onPeople(): void;
  /** Opens what the outpost here can build against the giant. */
  onDefend(): void;
}

/** Parts for the row that lie in it. */
const Finds = ({ s, p }: { s: Econ; p: Place }) => {
  const n = findsIn(s as RunEcon, p);
  if ((s as RunEcon).run.split === p.id && !isCleared(s, p)) return <Lines lines={[{ glyph: 'iron', name: 'Iron in the open tunnel under it' }]} />;
  return n && knownOf(s, p) !== 'unknown' && knownOf(s, p) !== 'unseen' ? <Lines lines={[{ glyph: 'star', name: isHushed(s) ? 'Giant parts' : 'Giant parts for your row', value: n }]} /> : null;
};

export function PlaceCard({ s, p, test, fromCamp, way, onClose, onGo, onClear, onChange, orders, onOrders, onSend, waiting, onOutpost, onRest, onPeople, onDefend }: Props) {
  /** Send was tapped once and there was something to say first. */
  const [warned, setWarned] = useState(false);
  const known = knownOf(s, p);
  const title = titleOf(s, p);
  const here = s.at === p.at;
  const where = `${whereOf(s, p, fromCamp)}.`;
  const giant = p.corpse !== undefined;
  const exact = test && <ExactBox s={s} p={p} />;
  const squad = squadOf(s);
  const warnings = warningsOf(s);
  /** Who goes, what they take and how, with the way to change each. */
  const setup = (fetching: boolean) => (
    <>
      <div className="run-send">
        <div className="st-head">
          <h3>Squad</h3>
          {atCamp(s) && (
            <button type="button" className="st-fix" onClick={onPeople}>
              Change
            </button>
          )}
        </div>
        <div className="run-squad">
          {squad.map((who) => (
            <span key={who.id}>
              <Face who={who} size={32} />
              {who.name}
            </span>
          ))}
          {!squad.length && <Tag tone="warn">Nobody goes out yet</Tag>}
        </div>
      </div>
      <div className="run-send">
        <Bag s={s} onChange={onChange} fixed={!atBase(s)} />
      </div>
      <div className="squad-orders run-orders">
        <OrderPicks orders={orders} fetching={fetching} onChange={onOrders} />
      </div>
    </>
  );
  const send = (
    <button type="button" className="act-go is-wide" disabled={!squad.length || (!here && !way)} onClick={() => (warnings.length && !warned ? setWarned(true) : onSend())}>
      {!here && !way ? 'No way yet' : warned && warnings.length ? 'Send anyway' : 'Send'}
    </button>
  );
  const buttons = (go: ReactNode, sends?: boolean) => (
    <div className="setup-go run-go">
      {sends && warned && warnings.map((w) => <p key={w} className="run-warn">{w}</p>)}
      <button type="button" onClick={onClose}>
        {here && known !== 'cleared' ? 'Not yet' : 'Close'}
      </button>
      {here
        ? go
        : (
            <button type="button" className="act-go" disabled={!way} onClick={onGo}>
              {way ? 'Go there' : 'No way yet'}
            </button>
          )}
      {sends && send}
    </div>
  );

  if (isCleared(s, p)) {
    const outpost = s.outposts.includes(p.at);
    const block = outpostBlock(s);
    const waits = layerWaits(s, p);
    const back = here && (waits || hasLeft(s, p));
    const deeper = waits ? estimateOf(s, p) : null;
    const keepers = keepersOf(s);
    const alive = foesLeft(s, p);
    const more = waits || hasLeft(s, p);
    return (
      <div className="fight-end econ-card" role="dialog" aria-label={title}>
        <h2>
          {title} {outpost && <Tag>Outpost</Tag>}
        </h2>
        <p className="setup-lead">{where}</p>
        <Yield s={s} p={p} keepers={keepers}>
          {!personOn(s, p.id) && (
            <button type="button" className="st-fix" onClick={onPeople}>
              People
            </button>
          )}
        </Yield>
        <DepthBars s={s} p={p} keepers={keepers} />
        <KeeperFocus s={s} p={p} keepers={keepers} onChange={onChange} />
        {deeper ? (
          <>
            <Lines title={depthDef(p)!.ways[depthOf(s, p).found - 2]} lines={deeper.holds.map((r): Line => ({ glyph: r, name: NAME(r), value: 'Unknown' }))} />
            <Row name="Time to clear">{deeper.time}</Row>
          </>
        ) : null}
        {(!deeper || hasLeft(s, p)) && <Leftovers s={s} p={p} />}
        {back && alive && (
          <>
            <Said s={s} p={p} />
            <HeadsUpBlock s={s} />
          </>
        )}
        {more && setup(!waits)}
        {outpost && <Lines title="Outpost" lines={outpostLines(s, p.at, false)} />}
        {outpost && !isHushed(s) && <OutpostDefenses s={s as RunEcon} at={p.at} onOpen={onDefend} />}
        {here && !outpost && (
          <>
            <Lines title="Build an outpost" lines={outpostLines(s, p.at, true)} />
            <CostBars s={s} cost={outpostCost(s)} />
            <div className="st-build">
              {block && block !== OUTPOST_SHORT && <Tag tone="bad">{block.replace(/\.$/, '')}</Tag>}
              <button type="button" className="cs-go" disabled={!!block} onClick={onOutpost}>
                Build
              </button>
            </div>
          </>
        )}
        {exact}
        {test && hidesMore(s, p) && !isSettled(s, p) && (
          <TestBox className="econ-test-buttons">
            {!waits && (
              <button type="button" onClick={() => onChange(findLayer(s, p))}>
                Find the next level now
              </button>
            )}
            <button type="button" onClick={() => onChange(overrun(s, p))}>
              Overrun it now
            </button>
          </TestBox>
        )}
        {test && here && waits && <ClearNow onClear={onClear} />}
        {buttons(
          <>
            {outpost && (
              <button type="button" onClick={onRest}>
                Wait a day
              </button>
            )}
            {back && (
              <button type="button" className="act-go" onClick={() => onClear(false)}>
                {waits ? 'Go in' : 'Go back in'}
              </button>
            )}
          </>,
          more,
        )}
      </div>
    );
  }

  const guess = estimateOf(s, p);
  if (!here) {
    return (
      <div className="fight-end econ-card" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <p className="setup-lead">{where}</p>
        {isOverrun(s, p) && <p>{overrunLine(s, p)}</p>}
        {known === 'unseen' && <p>The player cannot see this place yet.</p>}
        {known === 'unknown' && <p>Seen from afar. Nobody can say what it is until the squad gets closer.</p>}
        {giant && (known === 'scouted' || known === 'visited') && (
          <>
            <p>A dead giant.</p>
            <Finds s={s} p={p} />
            <Row name="Size">Huge?</Row>
            <Row name="Time to clear">Unknown</Row>
            <Row name="Danger">Dangerous?</Row>
          </>
        )}
        {guess && (
          <>
            <Gives guess={guess} />
            <Finds s={s} p={p} />
            <Row name="Size">{guess.size ?? 'Unknown'}</Row>
            <Row name="Time to clear">{guess.time ?? 'Unknown'}</Row>
            <Row name="Danger">{guess.danger ?? 'Unknown'}</Row>
          </>
        )}
        {setup(false)}
        {exact}
        {buttons(null, true)}
      </div>
    );
  }

  const weak = strengthOf(s) < dangerOf(s, p);
  const lost = isOverrun(s, p);
  const { hurt, worn, hungry } = headsUpOf(s);
  const hurtSome = hungry || worn || hurt.length > 0;
  return (
    <div className="fight-end econ-card" role="dialog" aria-label={title}>
      <h2>{title}</h2>
      <p className="setup-lead">
        {where} {!giant && !lost && spotDef(p.spot!).note} {lost ? overrunLine(s, p) : s.sites[p.id] ? 'You have been inside. What you cleared is still clear.' : giant && 'Nobody has been inside.'}
      </p>
      {waiting && <p className="run-waits">The squad waits at the entrance. Nobody could tell what this place was, so it asks before going in.</p>}
      <Gives guess={guess} />
      <Finds s={s} p={p} />
      {p.beyond !== undefined && <Lines lines={[{ glyph: 'next', name: 'Opens a way across the ridge' }]} />}
      <Row name="Time to clear">{guess?.time ?? 'Unknown'}</Row>
      <Said s={s} p={p} />
      <HeadsUpBlock s={s} />
      {setup(false)}
      {test && (
        <>
          {exact}
          <ClearNow onClear={onClear} />
        </>
      )}
      {buttons(
        <>
          {s.outposts.includes(p.at) && (
            <button type="button" onClick={onRest}>
              Wait a day
            </button>
          )}
          <button type="button" disabled={!squad.length} onClick={() => onClear(false)}>
            {weak || hurtSome ? 'Lead in anyway' : 'Lead them in'}
          </button>
        </>,
        true,
      )}
    </div>
  );
}

// ---- 11. Known places ----

const EyeTag = ({ level }: { level: number }) => (
  <span className={`cs-eye-tag is-${EYES[level].toLowerCase()}`}>
    <Glyph id="eye" size={14} /> {EYES[level]}
  </span>
);

interface KnownProps {
  s: Econ;
  places: Place[];
  test: boolean;
  /** How far each place is from the squad, in words. */
  away(p: Place): string;
  onOpen(p: Place): void;
  onView(v: CampView): void;
}

/** Every place found, by who found it, and how well each one was sized up. */
export function KnownPlaces({ s, places, test, away, onOpen, onView }: KnownProps) {
  const keepers = keepersOf(s);
  const open = places.filter((p) => !isCleared(s, p));
  const groups: [string, Place[]][] = [
    ['From camp', open.filter((p) => s.read[p.id] && !s.finder[p.id])],
    ['Found on trips', open.filter((p) => !s.read[p.id] || s.finder[p.id])],
    ['Cleared', places.filter((p) => isCleared(s, p))],
  ];
  const card = (p: Place) => {
    const cleared = isCleared(s, p);
    const guess = cleared ? null : estimateOf(s, p);
    const giant = p.corpse !== undefined && !cleared && s.read[p.id] > 0;
    const level = cleared || (!guess && !giant) ? 0 : giant ? 1 : guess!.level;
    return (
      <button key={p.id} type="button" className={`cs-card cs-known${giant ? ' is-giant' : ''}`} onClick={() => onOpen(p)}>
        <span className="cs-line">
          <Glyph id={giant || (cleared && !p.spot) ? 'giant' : guess || cleared ? p.spot! : 'eye'} size={20} />
          <strong>{p.spot === 'garden' && (guess || cleared) ? 'Garden' : titleOf(s, p)}</strong>
          <span className="cs-gap" />
          {s.outposts.includes(p.at) && <Tag>Outpost</Tag>}
          {isOverrun(s, p) && <Tag tone="bad">Overrun</Tag>}
          {level > 0 && <EyeTag level={level} />}
        </span>
        <span className="cs-facts">
          {giant && (
            <>
              <span className="is-bad">
                <i className="cs-size is-guess" /> Huge?
              </span>
              <span className="is-bad">
                <Glyph id="claws" /> Dangerous?
              </span>
              <span>
                <Glyph id="sun" className="is-soft" /> Time unknown
              </span>
            </>
          )}
          {guess && (
            <>
              <span>
                <i className={guess.size ? 'cs-size' : 'cs-size is-unsure'} style={guess.size ? { width: 6 + p.size * 3, height: 6 + p.size * 3 } : undefined} /> {guess.size ?? 'Size unknown'}
              </span>
              <span>
                <Glyph id="sun" className="is-soft" /> {guess.time ?? 'Time unknown'}
              </span>
              <span className={guess.danger ? (guess.safe ? 'is-good' : 'is-bad') : ''}>
                <Glyph id="claws" /> {guess.danger ?? 'Danger unknown'}
              </span>
            </>
          )}
        </span>
        <span className="st-pair">
          {guess && <Gives guess={guess} />}
          {cleared && hasLeft(s, p) && <Leftovers s={s} p={p} />}
          {cleared && <Yield s={s} p={p} keepers={keepers} />}
          {cleared && <DepthBars s={s} p={p} keepers={keepers} />}
        </span>
        <small>
          {away(p)}
        </small>
        {test && <small className="econ-exact">{exactLine(s, p)}</small>}
      </button>
    );
  };
  const eye = sharpest(s);
  const sharper = s.people.filter((x) => eyeOf(x) > eyeOf(eye)).sort((a, b) => b.attributes.wits - a.attributes.wits)[0];
  const unsure = open.some((p) => (estimateOf(s, p)?.level ?? 3) < 3);
  return (
    <>
      <JournalTabs on="places" onView={onView} />
      {groups.map(
        ([name, all]) =>
          all.length > 0 && (
            <Fragment key={name}>
              <h3>{name}</h3>
              {all.map(card)}
            </Fragment>
          ),
      )}
      {unsure && (
        <p className="cs-soft">
          {sharper ? `Bring a sharper eye, like ${sharper.name}, to learn more.` : eyeOf(eye) > 2 ? `Go closer with ${eye.name} to learn more.` : 'Someone with more Wits could tell more from afar.'}
        </p>
      )}
    </>
  );
}
