import { Fragment, type ReactNode } from 'react';
import { ECON, RES, amountsText, spotDef, SIZES, type Amounts, type ResId } from '../econ/data';
import { EYES, estimateOf, halves, headsUpOf, knownOf, matchOf, payStateOf, perDay, rationsOf, titleOf, whereOf, type Estimate, type HeadsUp, type Rations } from '../econ/advisor';
import {
  OUTPOST_SHORT, dailyOf, findName, findOf, giantAt, guessTurns, hasLeft, isCleared, keepersOf, leftIn, mostOf, nameOf, outpostBlock, outpostCost, packNow, personOn, rationsFor, sharpest, spareRations, strengthOf, walkHomeRations, yieldOf, type Econ, type Keeper, type YieldRow,
} from '../econ/economy';
import { foeHarder, foeHealth, foesLeft } from '../econ/inside';
import type { Place } from '../econ/world';
import { CostBars, type CampView } from './EconCamp';
import { JournalTabs } from './EconHeroes';
import { Glyph } from './EconIcons';
import { Face } from './EconPeople';
import { TestBox, ToolBar } from './EconStores';
import { HealthBar, Lines, Tag, YieldBars, type Line } from './Stats';

// The economy sandbox's place cards: what is known from afar, the entrance, and a cleared place with its outpost. The
// player's part speaks in the advisor's words. Exact numbers and hidden names are only in the playtest view's boxes.

const Row = ({ name, tone = '', children }: { name: string; tone?: string; children: ReactNode }) => (
  <div className="econ-sec">
    <span>{name}</span>
    <div className={tone}>{children}</div>
  </div>
);

const Pips = ({ name, n, of, tone }: { name: string; n: number; of: number; tone: string }) => (
  <span className="econ-pips">
    <span>{name}</span>
    {Array.from({ length: of }, (_, i) => (
      <i key={i} className={i < n ? tone : ''} />
    ))}
  </span>
);

const round = (n: number, places = 2) => String(Math.round(n * 10 ** places) / 10 ** places);

const NAME = (r: ResId) => RES.find((x) => x.id === r)!.name;

/** What is taken once, one line for each material in the stores' order. */
export const harvestLines = (a: Amounts): Line[] => RES.filter((r) => a[r.id]).map((r) => ({ glyph: r.id, name: r.name, value: Math.round(a[r.id]!) }));

export const Harvest = ({ title = 'Harvestable Resources', a, none = 'Nothing left' }: { title?: string; a: Amounts; /** Says that there is nothing to list. */ none?: string }) => (
  <Lines title={title} tags={harvestLines(a).length ? null : <Tag>{none}</Tag>} lines={harvestLines(a)} />
);
/** What the squad left behind. Nobody can say how much that is in a giant that is not cleared. */
export const Leftovers = ({ s, p }: { s: Econ; p: Place }) =>
  estimateOf(s, p) || isCleared(s, p) ? <Harvest title="Still inside" a={leftIn(s, p)} /> : <Lines title="Still inside" lines={[{ glyph: 'giant', name: 'Giant parts', value: 'Unknown' }]} />;
/** An amount for a day, without its sign. */
const aDay = (n: number) => perDay(n).slice(1);
/** What a place gives a day, one bar for each thing. */
export const DailyBars = ({ rows }: { rows: YieldRow[] }) => <YieldBars text={aDay} rows={rows.map((x) => ({ glyph: x.id, name: NAME(x.id), base: x.base, bonus: x.bonus, most: x.most }))} />;

/** What a cleared place gives a day as things are, who its Keeper is, and what cuts it. */
export function Yield({ s, p, keepers, title = 'Daily Yield', children }: { s: Econ; p: Place; keepers: Map<number, Keeper>; title?: string; children?: ReactNode }) {
  const { keeper, hungry, worn, thinning } = payStateOf(s, p, keepers);
  return (
    <div className="st-block is-wide">
      <div className="st-head">
        <h3>{title}</h3>
        {keeper && <Tag tone={hungry ? '' : 'keeper'}>Keeper: {keeper === 'crew' ? 'outpost crew' : keeper.name}</Tag>}
        {hungry && <Tag tone="bad">Hungry: adds nothing</Tag>}
        {worn && <Tag tone="bad">Halved: worn tools</Tag>}
        {thinning && <Tag tone="warn">Thinning</Tag>}
        {children}
      </div>
      <DailyBars rows={yieldOf(s, p, keepers.get(p.id))} />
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
          <DailyBars rows={guess.daily} />
        </div>
      ) : (
        <Lines title="Expected Daily Yield" lines={unknown(guess.gives)} />
      )}
    </>
  );
}

const RationLines = ({ x }: { x: Rations }) => (
  <Lines
    title="Rations"
    lines={[
      { glyph: 'pack', name: 'In the pack', value: halves(x.pack) },
      { glyph: 'food', name: 'Inside', value: x.inside === null ? 'Unknown' : `about ${halves(x.inside)}` },
      { glyph: 'tabCamp', name: 'Walk home', value: halves(x.home) },
      { glyph: 'check', name: x.inside === null ? 'Left for inside' : 'Left over', value: halves(x.left), tone: x.short ? 'bad' : '', note: x.short || x.inside === null ? `food for ${x.turns} turns inside` : undefined },
    ]}
  />
);

const outpostLines = (scouts: boolean): Line[] => [
  { glyph: 'pack', name: 'Refills the pack' },
  ...(scouts ? [{ glyph: 'eye', name: 'Finds places within a day' } as const] : []),
  { glyph: 'person', name: `An average Keeper for the ${ECON.outpostCrew} nearest places` },
];

/** The playtest view's numbers for a place, in one line for the map or the list. */
export function exactLine(s: Econ, p: Place): string {
  return p.spot ? `${nameOf(s, p)} · ${SIZES[p.size].name.toLowerCase()} · d${p.danger} · ${round(guessTurns(s, p) / ECON.turnsPerDay)}d` : `${nameOf(s, p)} · d${p.danger}`;
}

function ExactBox({ s, p, here }: { s: Econ; p: Place; here: boolean }) {
  const giant = giantAt(s, p);
  const turns = giant ? 0 : guessTurns(s, p);
  return (
    <TestBox className="econ-mono">
      <b>{nameOf(s, p)}</b> · place {p.id} · {p.far} steps from the first camp
      <br />
      danger {p.danger} · strength {strengthOf(s)} · creatures: health x{round(foeHealth(p.danger))}, blows +{foeHarder(p.danger)}
      <br />
      {!giant && `guess ${turns} turns = ${round(turns / ECON.turnsPerDay)} d · ${round(rationsFor(s, turns) * ECON.insideEats, 1)} rations · size x${SIZES[p.size].pays}`}
      {here && (
        <>
          <br />
          walk back {round(walkHomeRations(s), 1)} · spare {round(spareRations(s), 1)} · pack {round(packNow(s), 1)}
        </>
      )}
      <br />
      inside {amountsText(leftIn(s, p)) || 'nothing'}
      {findOf(s, p) && ` + ${findName(findOf(s, p)!).name}`} · daily {amountsText(dailyOf(s, p))}, most {amountsText(mostOf(s, p))}
      {giant && ` · halves every ${ECON.halfLife} d, floor ${ECON.floor * 100}%`}
    </TestBox>
  );
}

/** Danger against the squad's strength, with one word for the match. */
function Ready({ s, p }: { s: Econ; p: Place }) {
  const strength = strengthOf(s);
  const match = matchOf(s, p);
  return (
    <>
      <div className="st-block">
        <div className="st-head">
          <h3>Ready?</h3>
          <Tag tone={match.tone}>{match.word}</Tag>
        </div>
        {(p.corpse !== undefined || p.danger > 0) && (
          <>
            <Pips name="Danger" n={p.danger} of={Math.max(p.danger, strength)} tone="is-danger" />
            <Pips name="You" n={strength} of={Math.max(p.danger, strength)} tone="is-you" />
          </>
        )}
      </div>
      <p className="setup-lead st-warning">Whoever falls is gone for good.</p>
    </>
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

interface Props {
  s: Econ;
  p: Place;
  test: boolean;
  /** Steps to it from the first camp over known ground, and whether the pack gets the squad there and back. */
  fromCamp: number;
  walk: { steps: number; far: boolean } | null;
  onClose(): void;
  onGo(): void;
  onClear(sure: boolean): void;
  onOutpost(): void;
  onRest(): void;
  onPeople(): void;
}

export function PlaceCard({ s, p, test, fromCamp, walk, onClose, onGo, onClear, onOutpost, onRest, onPeople }: Props) {
  const known = knownOf(s, p);
  const title = titleOf(s, p);
  const here = s.at === p.at;
  const where = `${whereOf(s, p, fromCamp)}.`;
  const giant = p.corpse !== undefined;
  const exact = test && <ExactBox s={s} p={p} here={here} />;
  const goRow = walk && (
    <Row name="Steps">
      <span className="st-line">
        <b>{walk.steps}</b> <Tag tone={walk.far ? 'bad' : 'good'}>{walk.far ? 'Too far' : 'Pack is enough'}</Tag>
      </span>
      {walk.far && <small>Build an outpost or a better drying rack.</small>}
    </Row>
  );
  const buttons = (go: ReactNode) => (
    <div className="setup-go">
      <button type="button" onClick={onClose}>
        {here && known !== 'cleared' ? 'Not yet' : 'Close'}
      </button>
      {here
        ? go
        : (
            <button type="button" className="act-go" disabled={!walk || walk.far} onClick={onGo}>
              {walk ? 'Go there' : 'No way yet'}
            </button>
          )}
    </div>
  );

  if (isCleared(s, p)) {
    const outpost = s.outposts.includes(p.at);
    const block = outpostBlock(s);
    const back = here && hasLeft(s, p);
    const alive = foesLeft(s, p);
    const { hurt } = headsUpOf(s);
    return (
      <div className="fight-end econ-card" role="dialog" aria-label={title}>
        <h2>{outpost ? 'Outpost' : title}</h2>
        <p className="setup-lead">
          {outpost && `At the ${title.toLowerCase()}. `}
          {where}
        </p>
        <Yield s={s} p={p} keepers={keepersOf(s)}>
          {!personOn(s, p.id) && (
            <button type="button" className="st-fix" onClick={onPeople}>
              People
            </button>
          )}
        </Yield>
        <Leftovers s={s} p={p} />
        {back && alive && (
          <>
            <RationLines x={rationsOf(s, p)} />
            <Ready s={s} p={p} />
            {hurt.length > 0 && (
              <div className="st-block">
                <div className="st-head">
                  <h3>Heads up</h3>
                </div>
                <Hurt hurt={hurt} />
              </div>
            )}
          </>
        )}
        {outpost && <Lines title="Outpost" lines={outpostLines(false)} />}
        {!here && goRow}
        {here && !outpost && (
          <>
            <Lines title="Build an outpost" lines={outpostLines(true)} />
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
        {buttons(
          <>
            {outpost && (
              <button type="button" onClick={onRest}>
                Rest a day
              </button>
            )}
            {back && (
              <button type="button" className="act-go" onClick={() => onClear(false)}>
                Go back in
              </button>
            )}
          </>,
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
        {known === 'unseen' && <p>The player cannot see this place yet.</p>}
        {known === 'unknown' && <p>Seen from afar. Nobody can say what it is until the squad gets closer.</p>}
        {giant && (known === 'scouted' || known === 'visited') && (
          <>
            <p>A dead giant.</p>
            <Row name="Size">Huge?</Row>
            <Row name="Time">Unknown</Row>
            <Row name="Danger">Dangerous?</Row>
          </>
        )}
        {guess && (
          <>
            <Gives guess={guess} />
            <Row name="Size">{guess.size ?? 'Unknown'}</Row>
            <Row name="Time">{guess.time ? `${guess.time} (guess)` : 'Unknown'}</Row>
            <Row name="Danger">{guess.danger ?? 'Unknown'}</Row>
            <p className="setup-lead">
              {s.finder[p.id] ? `The ${s.finder[p.id]}'s guess, from afar.` : "The camp advisor's guess."} {guess.level < 3 && 'Someone sharper could tell more.'}
            </p>
          </>
        )}
        {goRow}
        {exact}
        {buttons(null)}
      </div>
    );
  }

  const weak = strengthOf(s) < p.danger;
  const rations = rationsOf(s, p);
  const { hurt, worn } = headsUpOf(s);
  const warned = rations.short || worn || hurt.length > 0;
  return (
    <div className="fight-end econ-card" role="dialog" aria-label={title}>
      <h2>{title}</h2>
      <p className="setup-lead">
        {where} {!giant && spotDef(p.spot!).note} {s.sites[p.id] ? 'You have been inside. What you cleared is still clear.' : giant && 'Nobody has been inside.'}
      </p>
      <Gives guess={guess} />
      {p.beyond !== undefined && <Lines lines={[{ glyph: 'next', name: 'Opens a way across the ridge' }]} />}
      <Row name="Time inside">{guess?.time ? `${guess.time} (guess)` : 'Unknown'}</Row>
      <RationLines x={rations} />
      <Ready s={s} p={p} />
      {(hurt.length > 0 || worn) && (
        <div className="st-block">
          <div className="st-head">
            <h3>Heads up</h3>
          </div>
          <Hurt hurt={hurt} />
          {worn && (
            <div className="st-person">
              <Glyph id="tools" size={20} />
              <span>Tools</span>
              <ToolBar s={s} />
              <Tag tone="bad">Halves daily yields</Tag>
            </div>
          )}
        </div>
      )}
      {test && (
        <>
          {exact}
          <TestBox className="econ-test-buttons">
            <button type="button" onClick={() => onClear(true)}>
              Clear now: no fight, time, food or risk
            </button>
          </TestBox>
        </>
      )}
      {buttons(
        <button type="button" className="act-go" onClick={() => onClear(false)}>
          {weak || warned ? 'Go in anyway' : 'Go in'}
        </button>,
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
    const by = cleared ? undefined : s.finder[p.id];
    const level = cleared || (!guess && !giant) ? 0 : giant ? 1 : guess!.level;
    return (
      <button key={p.id} type="button" className={`cs-card cs-known${giant ? ' is-giant' : ''}`} onClick={() => onOpen(p)}>
        <span className="cs-line">
          <Glyph id={giant || (cleared && !p.spot) ? 'giant' : guess || cleared ? p.spot! : 'eye'} size={20} />
          <strong>{p.spot === 'garden' && (guess || cleared) ? 'Garden' : titleOf(s, p)}</strong>
          <span className="cs-gap" />
          {by && (
            <span className="cs-by">
              <Face who={{ name: by, color: s.people.find((x) => x.name === by)?.color ?? '#ddd1b6' }} size={24} /> {by}
            </span>
          )}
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
        </span>
        <small>
          {s.outposts.includes(p.at) && 'Outpost. '}
          {away(p)}
        </small>
        {test && <small className="econ-exact">{exactLine(s, p)}</small>}
      </button>
    );
  };
  const eye = sharpest(s);
  const sharper = s.people.filter((x) => x.wits > eye.wits).sort((a, b) => b.wits - a.wits)[0];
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
          {sharper ? `Bring a sharper eye, like the ${sharper.name}, for a clearer guess.` : eye.wits > 2 ? `Go closer with the ${eye.name} for a clearer guess.` : 'Someone with more Wits could tell more from afar.'}
        </p>
      )}
    </>
  );
}
