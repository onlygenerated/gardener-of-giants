import { Fragment, useContext, useLayoutEffect, type ReactNode } from 'react';
import { useKept } from '../notes/scene';
import { changeOf, changeText, leavesIn, whereOf, type Change } from '../econ/advisor';
import { ARTIFACTS, ECON, RES, resName, type ResId } from '../econ/data';
import {
  atCamp, beds, buyArtifact, canBuyArtifact, canDeal, sellsOf, canTrade, clearedPlaces, dayOf, emptyPlaces, fillPlaces, inBag, isHungry, keepersOf, nameOf, offerBed, offerOf, packGood, personOn, rankedPlaces,
  sharpest, attributeFor, squadOf, trade, tradesLeft, yieldOf, type Econ, type YieldRow,
} from '../econ/economy';
import { CAMP_JOB_USES, GOODS, ATTRIBUTES, visitorDef, type Job, type Person, type Attribute } from '../econ/people';
import { worldOf, type Place } from '../econ/world';
import { Sheet, type CampView } from './EconCamp';
import { useDragPeople } from './EconDrag';
import { depthOf, hasFocus, isOverrun } from '../econ/depths';
import { CAMP_JOBS, JobWork, SharedJobs, blockFor, moveFor, sharedJob, unlocks, type Shared } from './EconJobs';
import { DailyLines } from './EconPlaces';
import { DepthBars, KeeperFocus } from './EconDepth';
import { CostRows, Lines, Tag } from './Stats';
import { GOOD_GLYPH, Glyph, type GlyphId } from './EconIcons';

// The economy sandbox's screens about people: who goes out, who keeps what and who works at camp (People), the last
// look before leaving (Set out), and the visitor who came to trade. People is the only place where jobs are given.

/** A person as a round mask in their own color. No person: a dashed place for one. */
export const Face = ({ who, size = 32, ring }: { who?: { color: string }; size?: number; ring?: boolean }) => (
  <span className={`cs-face${who ? '' : ' is-empty'}${ring ? ' is-lead' : ''}`} style={{ width: size, height: size, background: who?.color }}>
    <Glyph id={who ? 'mask' : 'person'} size={Math.round(size * 0.6)} dashed={!who} />
  </span>
);

/** A count as dots, such as an attribute or the trades left. */
export const StatDots = ({ n, of = 3, label }: { n: number; of?: number; label: string }) => (
  <span className={`cs-dots${of > 5 ? ' is-many' : ''}`} role="img" aria-label={`${label}: ${n} of ${of}`}>
    {Array.from({ length: of }, (_, i) => (
      <i key={i} className={i < n ? 'is-on' : ''} />
    ))}
  </span>
);

export const PeopleSub = ({ s }: { s: Econ }) => (
  <>
    <Glyph id="person" size={14} label="People" /> {s.people.length} <Glyph id="bed" size={14} label="Beds" /> {beds(s)}
  </>
);

const the = (s: Econ, p: Place) => (p.spot === 'garden' ? 'the garden' : `the ${nameOf(s, p).toLowerCase()}`);

/** What the things a place gives ask of its Keeper. */
const attributesAt = (s: Econ, p: Place): Attribute[] => [...new Set([...yieldOf(s, p, undefined).map((x) => attributeFor(x.id)), ...(hasFocus(s, p) ? (['agility'] as const) : [])])];
const adds = (rows: YieldRow[]) => rows.reduce((n, x) => n + x.bonus, 0);
const placeOf = (s: Econ, job: number) => worldOf(s.seed).places[job];
export function jobName(s: Econ, who: Person, shared?: Shared): string {
  if (who.job === 'trip') return 'Goes out';
  if (who.job === 'free') return 'Free';
  const extra = shared && sharedJob(shared, who.job);
  if (extra) return extra.name;
  return typeof who.job !== 'number' ? CAMP_JOBS.find((j) => j.id === who.job)!.name : `Keeper of ${the(s, placeOf(s, who.job))}`;
}


// ---- 5. People ----

interface Props {
  s: Econ;
  onChange(next: Econ): void;
}

/** Places without a Keeper shown before the rest are folded away. */
const EMPTY_SHOWN = 5;
const RANKS = [
  { name: 'Leads', ask: 'Who leads?' },
  { name: 'Second', ask: 'Who goes second?' },
  { name: 'Third', ask: 'Who goes third?' },
];

/** A spot to fill: a job, and in the squad which place in the line. */
type Spot = { job: Job; rank?: number };

/** How far down People was scrolled, to come back to the same place from someone's page. */
let scrolled = 0;

export function PeopleScreen({ s, onChange, onHero, onPlace }: Props & { onHero(id: string): void; /** Opens a place's card, where the squad can be sent there. */ onPlace?(p: Place): void }) {
  const [spot, setSpot] = useKept<Spot | null>('people.spot', null);
  const [all, setAll] = useKept('people.all', false);
  const shared = useContext(SharedJobs);
  const { drag, handlers } = useDragPeople((id, to) => onChange(moveFor(shared, s, id, to.job, to.onto)));
  useLayoutEffect(() => {
    const body = handlers.ref.current!.closest('.cs-body')!;
    body.scrollTop = scrolled;
    const note = () => (scrolled = body.scrollTop);
    body.addEventListener('scroll', note);
    return () => body.removeEventListener('scroll', note);
  }, [handlers.ref]);
  const squad = squadOf(s);
  const free = s.people.filter((x) => x.job === 'free');
  const empty = emptyPlaces(s);
  const keepers = keepersOf(s);
  const manned = new Set(s.people.flatMap((x) => (typeof x.job === 'number' ? [x.job] : [])));
  const crewed = clearedPlaces(s).filter((p) => keepers.get(p.id) === 'crew');
  const open = [...empty, ...crewed];
  const unfolded = new Set((all ? open : open.slice(0, EMPTY_SHOWN)).map((p) => p.id));
  // In an order of their own, so that a card stays where it is when someone is dropped on it.
  // Infested places come first, where they are seen, and are never folded away.
  const infested = (p: Place) => isOverrun(s, p) || depthOf(s, p).infested >= ECON.depth.warnAt;
  const shown = rankedPlaces(s)
    .filter((p) => manned.has(p.id) || unfolded.has(p.id) || (infested(p) && open.includes(p)))
    .sort((a, b) => Number(infested(b)) - Number(infested(a)));
  const twice = (p: Place) => shown.some((x) => x !== p && nameOf(s, x) === nameOf(s, p));
  const dragged = drag && s.people.find((x) => x.id === drag.id);
  const blocked = drag?.over ? blockFor(shared, s, drag.id, drag.over.job, drag.over.onto) : null;

  /** How a spot looks while someone is dragged: dimmed when they cannot take it, marked when they are over it. */
  const look = (job: Job, onto?: string) => {
    if (!drag) return '';
    if (blockFor(shared, s, drag.id, job, onto)) return ' is-no';
    return drag.over?.job === job && drag.over.onto === onto ? ' is-over' : '';
  };
  /** A person's face and name: a tap opens their page, and they can be dragged from here. */
  const person = (x: Person, size = 32, cls = 'cs-person') => (
    <button type="button" className={`${cls}${drag?.id === x.id ? ' is-lifted' : ''}`} data-person={x.id} onClick={() => onHero(x.id)}>
      <Face who={x} size={size} ring={x.id === s.lead && x.job === 'trip'} />
      <span className="cs-who">{x.name}</span>
    </button>
  );
  const nobody = (job: Job, what: string, size = 32, cls = 'cs-person') => (
    <button type="button" className={cls} onClick={() => setSpot({ job })}>
      <Face size={size} />
      <span className="cs-who is-none">{what}</span>
    </button>
  );

  const holding = (p: Place) => {
    const on = personOn(s, p.id);
    const gain = dragged && dragged.job !== p.id && !blockFor(shared, s, dragged.id, p.id) ? changeOf(s, p, dragged) : null;
    return (
      <div key={p.id} className={`cs-card cs-slot cs-holding${look(p.id)}`} data-drop={p.id}>
        <button type="button" className="cs-spot" onClick={() => setSpot({ job: p.id })}>
          <Glyph id={p.spot ?? 'giant'} size={20} />
          <span className="cs-slot-text">
            <strong>{nameOf(s, p)}</strong>
            {twice(p) && <small>{whereOf(s, p, -1)}</small>}
          </span>
        </button>
        <span className={`cs-holder${gain ? ' is-gain' : ''}`}>
          {on ? person(on) : nobody(p.id, keepers.has(p.id) ? 'Outpost crew' : 'No Keeper')}
          {gain && <span className="cs-gain-over">{isHungry(s) ? <small>Adds nothing while hungry</small> : <Changes rows={gain} />}</span>}
        </span>
        <DailyLines rows={yieldOf(s, p, keepers.get(p.id))} />
        <DepthBars s={s} p={p} keepers={keepers} onSend={onPlace && (() => onPlace(p))} />
        <KeeperFocus s={s} p={p} keepers={keepers} onChange={onChange} />
      </div>
    );
  };

  return (
    <div className={`cs-people${drag ? ' is-dragging' : ''}`} {...handlers}>
      <p className="cs-soft">Hold a face to drag it, or tap a spot's name to choose.</p>
      <h3>Squad</h3>
      <div className={`cs-card cs-squad${look('trip')}`} data-drop="trip">
        {RANKS.slice(0, ECON.squadMost).map((rank, i) => {
          const x: Person | undefined = squad[i];
          return (
            <div key={rank.name} className={`cs-rank${look('trip', x?.id ?? '')}`} data-drop="trip" data-onto={x?.id ?? ''}>
              {x ? person(x, 44) : nobody('trip', 'Nobody', 44)}
              <button type="button" className="cs-rank-name" onClick={() => setSpot({ job: 'trip', rank: i })}>
                {rank.name}
              </button>
            </div>
          );
        })}
      </div>
      {!atCamp(s) && <p className="cs-soft">Out on a trip. Who goes can be changed at camp.</p>}
      <h3>Free</h3>
      <div className={`cs-card cs-free${look('free')}`} data-drop="free">
        {free.map((x) => (
          <Fragment key={x.id}>{person(x)}</Fragment>
        ))}
        {!free.length && <span className="cs-soft">Nobody is free.</span>}
        {free.length > 0 && empty.length > 0 && (
          <button type="button" className="cs-go" onClick={() => onChange(fillPlaces(s))}>
            Send to the best places
          </button>
        )}
      </div>
      <div className="st-head cs-keepers">
        <h3>Holdings, by the day</h3>
        {isHungry(s) && manned.size > 0 && <Tag tone="bad">Hungry: your Keepers add nothing</Tag>}
      </div>
      {shown.map(holding)}
      {!shown.length && <p className="cs-soft">Clear a place, then choose its Keeper here.</p>}
      {open.length > EMPTY_SHOWN && (
        <button type="button" className="cs-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `${open.length - EMPTY_SHOWN} more places`}
        </button>
      )}
      <h3>Camp jobs</h3>
      {CAMP_JOBS.map((j) => {
        const on = personOn(s, j.id);
        return (
          <div key={j.id} className={`cs-card cs-slot cs-holding${on ? '' : ' is-locked'}${look(j.id)}`} data-drop={j.id}>
            <button type="button" className="cs-spot" onClick={() => setSpot({ job: j.id })}>
              <Glyph id={j.glyph} size={20} />
              <span className="cs-slot-text">
                <strong>{j.name}</strong>
                <small>{j.does}. Uses {ATTRIBUTES[CAMP_JOB_USES[j.id]]}</small>
                {shared.about?.(j.id) && <small>{shared.about(j.id)}</small>}
              </span>
            </button>
            {on ? person(on) : nobody(j.id, 'Empty')}
            {on && <JobWork s={s} job={j.id} who={on} onChange={onChange} />}
          </div>
        );
      })}
      {shared.jobs.map((j) => {
        const on = s.people.filter((x) => x.job === j.id);
        return (
          <div key={String(j.id)} className={`cs-card cs-slot cs-holding${on.length ? '' : ' is-locked'}${look(j.id)}`} data-drop={String(j.id)}>
            <button type="button" className="cs-spot" onClick={() => setSpot({ job: j.id })}>
              <Glyph id={j.glyph} size={20} />
              <span className="cs-slot-text">
                <strong>{j.name}</strong>
                <small>{j.does}. Uses {ATTRIBUTES[j.uses]}</small>
              </span>
            </button>
            <span className="cs-shared">
              {on.map((x) => (
                <Fragment key={x.id}>{person(x)}</Fragment>
              ))}
              {nobody(j.id, 'Add')}
            </span>
            {j.work()}
          </div>
        );
      })}
      {dragged && (
        <span className="cs-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          <Face who={dragged} size={48} />
          <b>{blocked ?? dragged.name}</b>
        </span>
      )}
      {spot && <PickSheet s={s} spot={spot} onChange={onChange} onClose={() => setSpot(null)} />}
    </div>
  );
}

/** What a place would give a day with someone as its Keeper, one line for each thing. */
const Changes = ({ rows }: { rows: Change[] }) => (
  <span className="cs-adds">
    {rows.map((x) => (
      <span key={x.id}>
        <Glyph id={x.id} size={14} /> {RES.find((r) => r.id === x.id)!.name} <b>{changeText(x)}</b>
      </span>
    ))}
  </span>
);

/** Fills one spot: everyone who could take it, whoever is free first, then the best at it. For a place, each with what they would add. */
function PickSheet({ s, spot, onChange, onClose }: Props & { spot: Spot; onClose(): void }) {
  const { job, rank } = spot;
  const shared = useContext(SharedJobs);
  const extra = sharedJob(shared, job);
  const squad = squadOf(s);
  const on = job === 'trip' ? (rank === undefined ? undefined : squad[rank]) : extra ? undefined : personOn(s, job);
  const title =
    extra ? extra.ask : job === 'trip' ? (rank === undefined ? 'Who goes out?' : RANKS[rank].ask) : typeof job === 'number' ? `Who keeps ${the(s, placeOf(s, job))}?` : (CAMP_JOBS.find((j) => j.id === job)?.ask ?? '');
  const place = typeof job === 'number' ? placeOf(s, job) : null;
  const used: Attribute[] = place ? attributesAt(s, place) : extra ? [extra.uses] : [typeof job === 'number' || job === 'trip' || job === 'free' ? 'wits' : CAMP_JOB_USES[job]];
  // Someone already in the line has nowhere to move to on an empty spot, short of the back.
  const rows = s.people
    .filter((x) => (job === 'trip' ? x.id !== on?.id && (!!on || x.job !== 'trip') : x.job !== job))
    .sort((a, b) => Number(b.job === 'free') - Number(a.job === 'free') || (place ? adds(yieldOf(s, place, b)) - adds(yieldOf(s, place, a)) : b.attributes[used[0]] - a.attributes[used[0]]));
  const pick = (id: string, to: Job, onto?: string) => (onChange(moveFor(shared, s, id, to, onto)), onClose());
  return (
    <Sheet title={title} onClose={onClose}>
      {place && (
        <>
          <DailyLines rows={yieldOf(s, place, keepersOf(s).get(place.id))} />
          <div className="st-head">
            <h3>With each, by the day</h3>
            {isHungry(s) && <Tag tone="bad">Nothing while camp is hungry</Tag>}
          </div>
        </>
      )}
      {on && <p className="cs-soft">Whoever you pick swaps with {on.name}.</p>}
      <div className="cs-pick">
        {rows.map((x) => {
          const block = blockFor(shared, s, x.id, job, on?.id);
          return (
            <button key={x.id} type="button" className="cs-card cs-slot" disabled={!!block} onClick={() => pick(x.id, job, on?.id)}>
              <Face who={x} />
              <span className="cs-slot-text">
                <strong>{x.name}</strong>
                <small>{block ?? jobName(s, x, shared)}</small>
                {typeof job !== 'number' && job !== 'trip' && job !== 'free' && <small>{extra ? extra.brings(x) : unlocks(s, job, x)}</small>}
              </span>
              <span className="cs-stat">
                {used.map((a) => (
                  <Fragment key={a}>
                    <small>
                      {ATTRIBUTES[a]} {x.attributes[a]}
                    </small>
                    <StatDots n={x.attributes[a]} of={ECON.attributeTop} label={ATTRIBUTES[a]} />
                  </Fragment>
                ))}
              </span>
              {place && <Changes rows={changeOf(s, place, x)} />}
            </button>
          );
        })}
      </div>
      <div className="cs-buttons">
        {on && (
          <button type="button" disabled={!!blockFor(shared, s, on.id, 'free')} onClick={() => pick(on.id, 'free')}>
            Nobody
          </button>
        )}
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      {on && blockFor(shared, s, on.id, 'free') && <p className="cs-soft">{blockFor(shared, s, on.id, 'free')}</p>}
    </Sheet>
  );
}

/** Everywhere someone could go, from their own page. Holdings with a Keeper are chosen on People. */
export function MoveSheet({ s, who, onChange, onClose }: Props & { who: Person; onClose(): void }) {
  const shared = useContext(SharedJobs);
  const jobs: { job: Job; name: string; glyph: GlyphId; at?: string; gain?: Change[] }[] = [
    { job: 'trip', name: 'Goes out', glyph: 'pack' },
    ...CAMP_JOBS.map((j) => ({ job: j.id as Job, name: j.name, glyph: j.glyph })),
    ...shared.jobs.map((j) => ({ job: j.id, name: j.name, glyph: j.glyph })),
    ...emptyPlaces(s)
      .map((p) => ({ p, gain: changeOf(s, p, who), worth: adds(yieldOf(s, p, who)) }))
      .sort((a, b) => b.worth - a.worth)
      .slice(0, 3)
      .map(({ p, gain }) => ({ job: p.id, name: `Keeper of ${the(s, p)}`, glyph: (p.spot ?? 'giant') as GlyphId, at: whereOf(s, p, -1), gain })),
    { job: 'free', name: 'Free', glyph: 'bed' },
  ];
  return (
    <Sheet title={`Move ${who.name}`} face={<Face who={who} size={44} />} onClose={onClose}>
      <div className="cs-moves">
        {jobs
          .filter((j) => j.job !== who.job)
          .map((j) => {
            const on = j.job === 'trip' || j.job === 'free' || sharedJob(shared, j.job) ? undefined : personOn(s, j.job);
            const block = blockFor(shared, s, who.id, j.job);
            const note = block ?? (on ? `Swaps with ${on.name}` : j.at);
            return (
              <button key={j.job} type="button" disabled={!!block} onClick={() => (onChange(moveFor(shared, s, who.id, j.job)), onClose())}>
                <Glyph id={j.glyph} size={18} />
                <span>
                  {j.name}
                  {note && <small>{note}</small>}
                  {j.gain && <Changes rows={j.gain} />}
                </span>
              </button>
            );
          })}
      </div>
      <div className="cs-buttons">
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </Sheet>
  );
}

// ---- 8. Set out ----

/** What the squad takes along. */
export function Bag({ s, onChange, fixed = false }: Props & { /** It cannot be repacked from here. */ fixed?: boolean }) {
  const made = GOODS.some((g) => s.goods[g.id] > 0);
  const listed = GOODS.filter((g) => !g.knack || s.goods[g.id] > 0);
  const bag = inBag(s);
  const packed = GOODS.reduce((n, g) => n + bag[g.id], 0);
  return (
    <>
      <h3>
        Bag <small>{packed} of {ECON.bag}</small>
      </h3>
      {!made && <p className="cs-soft">Nothing to pack yet. A Crafter makes salves, bombs and torches, and so can you under Build.</p>}
      {made &&
        listed.map((g) => {
          const n = bag[g.id];
          return (
            <div key={g.id} className="cs-line cs-bag">
              <Glyph id={GOOD_GLYPH[g.id]} size={18} />
              <span className="cs-name">{g.name}</span>
              <small>{s.goods[g.id]} at camp</small>
              <span className="cs-gap" />
              <button type="button" className="cs-round" aria-label={`One ${g.name.toLowerCase()} fewer`} disabled={fixed || !n} onClick={() => onChange(packGood(s, g.id, n - 1))}>
                −
              </button>
              <b>{n}</b>
              <button type="button" className="cs-round" aria-label={`One ${g.name.toLowerCase()} more`} disabled={fixed || n >= s.goods[g.id] || packed >= ECON.bag} onClick={() => onChange(packGood(s, g.id, n + 1))}>
                +
              </button>
            </div>
          );
        })}
    </>
  );
}

export function SetOutScreen({ s, onChange, onView, onHero }: Props & { onView(v: CampView): void; onHero(id: string): void }) {
  const squad = squadOf(s);
  return (
    <>
      <div className="cs-card cs-slot cs-going">
        {squad.map((x) => (
          <button key={x.id} type="button" className="cs-rank" onClick={() => onHero(x.id)}>
            <Face who={x} size={42} ring={x.id === s.lead} />
            <span>{x.name}</span>
            {x.id === s.lead && <small className="is-warn">Leads</small>}
          </button>
        ))}
        <span className="cs-gap" />
        <button type="button" className="cs-plain" onClick={() => onView('people')}>
          Change
        </button>
      </div>
      <p className="cs-line cs-eye">
        <Glyph id="eye" size={18} />
        {sharpest(s).name} sizes up what you find
        <span className="cs-gap" />
        <StatDots n={sharpest(s).attributes.wits} of={ECON.attributeTop} label="Wits" />
      </p>
      <Bag s={s} onChange={onChange} />
    </>
  );
}

// ---- 10. Visitor ----

export function VisitorSheet({ s, onChange, onClose }: Props & { onClose(): void }) {
  /** What they last said, in place of their greeting. */
  const [said, setSaid] = useKept<string | null>('visitor.said', null);
  const v = s.visitor;
  if (!v) return null;
  const def = visitorDef(v.id);
  const odd = RES.find((r) => r.kind === 'unknown' && s.stores[r.id] > 0);
  const trader = personOn(s, 'trader');
  const price = Object.entries(ECON.artifactPrice) as [ResId, number][];
  const artifact = ARTIFACTS.find((a) => a.id === v.artifact);
  const bed = s.people.length < beds(s);
  const row = (key: string, body: ReactNode, button: ReactNode) => (
    <div key={key} className="cs-card cs-slot">
      {body}
      {button}
    </div>
  );
  return (
    <Sheet title={def.title} face={<Face who={def} size={52} />} sub={leavesIn(v.leaves - dayOf(s))} onClose={onClose}>
      <p className="cs-quote">"{said ?? def.says}"</p>
      <Lines lines={[{ glyph: 'swap', name: 'Trades left', value: <StatDots n={tradesLeft(s)} of={Math.max(ECON.visitTrades, tradesLeft(s))} label="Trades left" /> }]} />
      {sellsOf(s, v).map((give) => {
        const { take, get } = offerOf(s, v, give);
        return row(
        give,
        <span className="cs-slot-text">
          <span className="st-rows">
            <span>You give</span>
            <b>
              <Glyph id={v.want} /> {take} {resName(v.want)} <small className={s.stores[v.want] < take ? 'is-bad' : ''}>have {s.stores[v.want]}</small>
            </b>
            <span>You get</span>
            <b>
              <Glyph id={give} /> {get} {resName(give)}
            </b>
          </span>
        </span>,
        <button type="button" className="cs-go" disabled={!canTrade(s, give)} aria-label={`Trade for ${resName(give)}`} onClick={() => onChange(trade(s, give))}>
          Trade
        </button>,
        );
      })}
      {artifact && (
        <div className="cs-card cs-build">
          <div className="cs-line">
            <Glyph id="star" size={18} />
            <span className="cs-slot-text">
              <strong>{artifact.name}</strong>
              <small>{artifact.does}</small>
            </span>
            <button type="button" className="cs-go" disabled={!canBuyArtifact(s)} aria-label={`Buy the ${artifact.name}`} onClick={() => onChange(buyArtifact(s))}>
              Buy
            </button>
          </div>
          <CostRows rows={price.map(([r, need]) => ({ glyph: r, name: RES.find((x) => x.id === r)!.name, have: s.stores[r], need }))} />
        </div>
      )}
      {odd &&
        row(
          'ask',
          <>
            <Glyph id={odd.id} size={18} />
            <span className="cs-slot-text">Ask about the {odd.name.toLowerCase()}</span>
          </>,
          <button type="button" className="cs-plain" disabled={!canDeal(s)} onClick={() => setSaid(def.odd)}>
            Ask
          </button>,
        )}
      {bed &&
        row(
          'bed',
          <>
            <Glyph id="bed" size={18} />
            <span className="cs-slot-text">Offer them the spare bed</span>
          </>,
          <button
            type="button"
            className="cs-plain"
            disabled={!canDeal(s)}
            onClick={() => {
              const next = offerBed(s);
              if (next === s) return setSaid(def.leaves);
              onChange(next);
              onClose();
            }}
          >
            Offer
          </button>,
        )}
      <p className="cs-soft">
        {!canDeal(s) ? 'Go to camp to trade, or make someone the Trader.' : trader ? `${trader.name} does the bartering.` : 'Someone with more Wits as the Trader would get a better deal.'}
      </p>
      <div className="cs-buttons">
        <button type="button" onClick={onClose}>
          Goodbye
        </button>
      </div>
    </Sheet>
  );
}
