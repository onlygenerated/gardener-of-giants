import type { ReactNode } from 'react';
import { useKept } from '../notes/scene';
import { leavesIn, perDay, whereOf } from '../econ/advisor';
import { ECON, RES, resName, type KeeperSkill } from '../econ/data';
import {
  atCamp, bagRoom, beds, canDeal, canGrow, canTrade, clearedPlaces, dayOf, emptyPlaces, fillPlaces, giveJob, inBag, jobBlock, keepersOf, loadsOf, nameOf, offerBed, offerOf, packGood, packNow, packSize, personOn, setLead,
  sharpest, skillOf, squadOf, trade, yieldOf, type Econ, type YieldRow,
} from '../econ/economy';
import { GOODS, visitorDef, type Job, type Person } from '../econ/people';
import { worldOf, type Place } from '../econ/world';
import { Sheet, type CampView } from './EconCamp';
import { DailyBars } from './EconPlaces';
import { Tag } from './Stats';
import { GOOD_GLYPH, Glyph, WEAPON_GLYPH, type GlyphId } from './EconIcons';

// The economy sandbox's screens about people: who goes out, who keeps what and who works at camp (People), the last
// look before leaving (Set out), and the visitor who came to trade. People is the only place where jobs are given.

/** A person as a round mask in their own color. No person: a dashed place for one. */
export const Face = ({ who, size = 32, ring }: { who?: { name: string; color: string }; size?: number; ring?: boolean }) => (
  <span className={`cs-face${who ? '' : ' is-empty'}${ring ? ' is-lead' : ''}`} style={{ width: size, height: size, background: who?.color }}>
    <Glyph id={who ? 'mask' : 'person'} size={Math.round(size * 0.6)} dashed={!who} />
  </span>
);

/** A stat from 1 to 3 as dots. */
export const StatDots = ({ n, of = 3, label }: { n: number; of?: number; label: string }) => (
  <span className="cs-dots" role="img" aria-label={`${label}: ${n} of ${of}`}>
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

/** Everything a place gives asks for the same skill of its Keeper. */
const skillAt = (s: Econ, p: Place): KeeperSkill => RES.find((r) => r.id === yieldOf(s, p, undefined)[0].id)!.skill;
const SKILL_NAME: Record<KeeperSkill, string> = { strength: 'Strength', agility: 'Agility', knack: 'Knack' };
const adds = (rows: YieldRow[]) => rows.reduce((n, x) => n + x.bonus, 0);
const placeOf = (s: Econ, job: number) => worldOf(s.seed).places[job];
function jobName(s: Econ, who: Person): string {
  if (who.job === 'trip') return 'Goes out';
  if (who.job === 'crafter') return 'Crafter';
  if (who.job === 'trader') return 'Trader';
  return who.job === 'free' ? 'Free' : `Keeper of ${the(s, placeOf(s, who.job))}`;
}

const CAMP_JOBS: { id: 'crafter' | 'trader'; name: string; does: string; glyph: GlyphId }[] = [
  { id: 'crafter', name: 'Crafter', does: 'Makes salves, bombs and torches', glyph: 'jar' },
  { id: 'trader', name: 'Trader', does: 'Gets better trades, and more visitors', glyph: 'swap' },
];

// ---- 5. People ----

interface Props {
  s: Econ;
  onChange(next: Econ): void;
}

/** Places without a Keeper shown before the rest are folded away. */
const EMPTY_SHOWN = 5;

export function PeopleScreen({ s, onChange, onHero }: Props & { onHero(id: string): void }) {
  const [slot, setSlot] = useKept<Job | null>('people.slot', null);
  const [who, setWho] = useKept<string | null>('people.who', null);
  const [all, setAll] = useKept('people.all', false);
  const squad = squadOf(s);
  const free = s.people.filter((x) => x.job === 'free');
  const manned = s.people.flatMap((x) => (typeof x.job === 'number' ? [placeOf(s, x.job)] : []));
  const empty = emptyPlaces(s);
  const keepers = keepersOf(s);
  const crewed = clearedPlaces(s).filter((p) => keepers.get(p.id) === 'crew');
  const open = [...empty, ...crewed];
  const shown = [...manned, ...(all ? open : open.slice(0, EMPTY_SHOWN))];
  const twice = (p: Place) => shown.some((x) => x !== p && nameOf(s, x) === nameOf(s, p));
  const picked = s.people.find((x) => x.id === who);

  const holding = (p: Place) => {
    const on = personOn(s, p.id);
    return (
      <button key={p.id} type="button" className="cs-card cs-slot cs-holding" onClick={() => setSlot(p.id)}>
        <Glyph id={p.spot ?? 'giant'} size={20} />
        <span className="cs-slot-text">
          <strong>{nameOf(s, p)}</strong>
          {twice(p) && <small>{whereOf(s, p, -1)}</small>}
        </span>
        <Face who={on} />
        <span className="cs-who">{on?.name ?? (keepers.has(p.id) ? 'Outpost crew' : 'No Keeper')}</span>
        <DailyBars rows={yieldOf(s, p, keepers.get(p.id))} />
      </button>
    );
  };

  return (
    <>
      <h3>Expedition</h3>
      <div className="cs-card cs-squad">
        {squad.map((x) => (
          <button key={x.id} type="button" onClick={() => setWho(x.id)}>
            <Face who={x} size={44} ring={x.id === s.lead} />
            <span>{x.name}</span>
            {x.id === s.lead && <small className="is-warn">Leads</small>}
          </button>
        ))}
        {squad.length < ECON.squadMost && (
          <button type="button" disabled={!atCamp(s)} onClick={() => setSlot('trip')}>
            <Face size={44} />
            <small>Add</small>
          </button>
        )}
      </div>
      {!atCamp(s) && <p className="cs-soft">Out on a trip. Who goes can be changed at camp.</p>}
      {free.length > 0 && (
        <>
          <h3>Free</h3>
          <div className="cs-card cs-free">
            {free.map((x) => (
              <button key={x.id} type="button" onClick={() => setWho(x.id)}>
                <Face who={x} />
                <span>{x.name}</span>
              </button>
            ))}
            {empty.length > 0 && (
              <button type="button" className="cs-go" onClick={() => onChange(fillPlaces(s))}>
                Send to the best places
              </button>
            )}
          </div>
        </>
      )}
      <div className="st-head cs-keepers">
        <h3>Holdings, by the day</h3>
        {keepers.size > 0 && <Tag tone="keeper">Added by a Keeper</Tag>}
        {s.hungry > 0 && manned.length > 0 && <Tag tone="bad">Hungry: your Keepers add nothing</Tag>}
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
          <button key={j.id} type="button" className={`cs-card cs-slot${on ? '' : ' is-locked'}`} onClick={() => setSlot(j.id)}>
            <Glyph id={j.glyph} size={20} />
            <span className="cs-slot-text">
              <strong>{j.name}</strong>
              <small>{j.does}</small>
            </span>
            <Face who={on} />
            <span className="cs-who">{on?.name ?? 'Empty'}</span>
          </button>
        );
      })}
      {slot !== null && <PickSheet s={s} job={slot} onChange={onChange} onClose={() => setSlot(null)} />}
      {picked && <PersonSheet s={s} who={picked} onChange={onChange} onHero={() => onHero(picked.id)} onClose={() => setWho(null)} />}
    </>
  );
}

/** What someone would add to a place a day, one line for each thing. */
const Adds = ({ rows }: { rows: YieldRow[] }) => (
  <span className="cs-adds">
    {rows.map((x) => (
      <span key={x.id}>
        <b>{perDay(x.bonus)}</b> <Glyph id={x.id} size={14} /> {resName(x.id)}
      </span>
    ))}
  </span>
);

/** Fills one slot: everyone who could take it, whoever is free first, then the best at it. For a place, each with what they would add. */
function PickSheet({ s, job, onChange, onClose }: Props & { job: Job; onClose(): void }) {
  const on = job === 'trip' ? undefined : personOn(s, job);
  const title = job === 'trip' ? 'Who goes out?' : job === 'crafter' ? 'Who crafts?' : job === 'trader' ? 'Who trades?' : typeof job === 'number' ? `Who keeps ${the(s, placeOf(s, job))}?` : '';
  const place = typeof job === 'number' ? placeOf(s, job) : null;
  const skill = place && skillAt(s, place);
  const stat = (x: Person): { name: string; n: number; of: number } => {
    if (skill) return { name: SKILL_NAME[skill], n: skillOf(x, yieldOf(s, place, undefined)[0].id), of: ECON.skillTop[skill] };
    return job === 'crafter' ? { name: 'Knack', n: x.knack, of: 3 } : job === 'trader' ? { name: 'Charm', n: x.charm, of: 3 } : { name: 'Wits', n: x.wits, of: 3 };
  };
  const rows = s.people.filter((x) => x.job !== job).sort((a, b) => Number(b.job === 'free') - Number(a.job === 'free') || stat(b).n - stat(a).n);
  const pick = (id: string, to: Job) => (onChange(giveJob(s, id, to)), onClose());
  return (
    <Sheet title={title} onClose={onClose}>
      {place && (
        <>
          <DailyBars rows={yieldOf(s, place, keepersOf(s).get(place.id))} />
          <div className="st-head">
            <h3>Each would add, by the day</h3>
            {s.hungry > 0 && <Tag tone="bad">Nothing while camp is hungry</Tag>}
          </div>
        </>
      )}
      <div className="cs-pick">
        {rows.map((x) => {
          const block = jobBlock(s, x.id, job);
          return (
            <button key={x.id} type="button" className="cs-card cs-slot" disabled={!!block} onClick={() => pick(x.id, job)}>
              <Face who={x} />
              <span className="cs-slot-text">
                <strong>{x.name}</strong>
                <small>{block ?? jobName(s, x)}</small>
              </span>
              <span className="cs-stat">
                <small>{stat(x).name}</small>
                <StatDots n={stat(x).n} of={stat(x).of} label={stat(x).name} />
              </span>
              {place && <Adds rows={yieldOf(s, place, x)} />}
            </button>
          );
        })}
      </div>
      <div className="cs-buttons">
        {on && (
          <button type="button" onClick={() => pick(on.id, 'free')}>
            Nobody
          </button>
        )}
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </Sheet>
  );
}

export const STATS = [
  ['Knack', 'knack', 'crafting, and keeping giants'],
  ['Wits', 'wits', 'sizing up places'],
  ['Charm', 'charm', 'bartering'],
] as const;

/** The fight stats that also make a good Keeper of ordinary places. */
const KEEPS = [
  ['Strength', 0, 'keeping wood and stone'],
  ['Agility', 1, 'keeping food and fiber'],
] as const;

/** One person: what they are good at, and where they could go instead. */
function PersonSheet({ s, who, onChange, onHero, onClose }: Props & { who: Person; onHero(): void; onClose(): void }) {
  const load = loadsOf(s).find((x) => x.who.id === who.id)?.load;
  const jobs: { job: Job; name: string; glyph: GlyphId; at?: string; gain?: YieldRow[] }[] = [
    { job: 'trip', name: 'Goes out', glyph: 'pack' },
    ...CAMP_JOBS.map((j) => ({ job: j.id, name: j.name, glyph: j.glyph })),
    ...emptyPlaces(s)
      .map((p) => ({ p, gain: yieldOf(s, p, who) }))
      .sort((a, b) => adds(b.gain) - adds(a.gain))
      .slice(0, 3)
      .map(({ p, gain }) => ({ job: p.id, name: `Keeper of ${the(s, p)}`, glyph: (p.spot ?? 'giant') as GlyphId, at: whereOf(s, p, -1), gain })),
    { job: 'free', name: 'Free', glyph: 'bed' },
  ];
  const stuck = jobBlock(s, who.id, 'free');
  return (
    <Sheet title={who.name} face={<Face who={who} size={44} />} onClose={onClose}>
      <div className="st-rows">
        <span>Job</span>
        <b>{who.id === s.lead ? 'Leads the squad' : jobName(s, who)}</b>
        {load && (
          <>
            <span>Carries</span>
            <span className="st-carried">
              {load.map((w) => (
                <b key={w.id}>
                  <Glyph id={WEAPON_GLYPH[w.id]} size={18} /> {w.name}
                </b>
              ))}
              {!load.length && <b>No weapon</b>}
            </span>
          </>
        )}
      </div>
      <div className="cs-stats">
        {STATS.map(([name, key, use]) => (
          <span key={key}>
            {name}
            <StatDots n={who[key]} label={name} />
            <small>{use}</small>
          </span>
        ))}
        {KEEPS.map(([name, i, use]) => (
          <span key={name}>
            {name}
            <StatDots n={who.fight[i]} of={5} label={name} />
            <small>{use}</small>
          </span>
        ))}
      </div>
      <div className="cs-buttons">
        <button type="button" onClick={onHero}>
          Gear and stats
          {canGrow(s, who) && <Glyph id="star" className="is-warn" label="Ready for the next level" />}
        </button>
        {who.job === 'trip' && who.id !== s.lead && (
          <button type="button" onClick={() => (onChange(setLead(s, who.id)), onClose())}>
            Lead the squad
          </button>
        )}
      </div>
      <h3>Move to</h3>
      <div className="cs-moves">
        {jobs.filter((j) => j.job !== who.job).map((j) => {
          const on = j.job === 'trip' || j.job === 'free' ? undefined : personOn(s, j.job);
          return (
            <button key={j.job} type="button" disabled={!!jobBlock(s, who.id, j.job)} onClick={() => (onChange(giveJob(s, who.id, j.job)), onClose())}>
              <Glyph id={j.glyph} size={18} />
              <span>
                {j.name}
                {(on || j.at) && <small>{on ? `${on.name} would be free` : j.at}</small>}
                {j.gain && <Adds rows={j.gain} />}
              </span>
            </button>
          );
        })}
      </div>
      {stuck && <p className="cs-soft">{stuck}</p>}
      <div className="cs-buttons">
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </Sheet>
  );
}

// ---- 8. Set out ----

export function SetOutScreen({ s, onChange, onView }: Props & { onView(v: CampView): void }) {
  const squad = squadOf(s);
  const pack = packNow(s);
  const days = pack / (squad.length * ECON.eats);
  const made = GOODS.some((g) => s.goods[g.id] > 0);
  const bag = inBag(s);
  const packed = GOODS.reduce((n, g) => n + bag[g.id], 0);
  return (
    <>
      <div className="cs-card cs-slot">
        {squad.map((x) => (
          <Face key={x.id} who={x} size={42} ring={x.id === s.lead} />
        ))}
        <span className="cs-gap" />
        <button type="button" className="cs-plain" onClick={() => onView('people')}>
          Change
        </button>
      </div>
      <label className="cs-line cs-leads">
        <span className="cs-name">Leads</span>
        <span className="cs-gap" />
        <select value={s.lead} onChange={(e) => onChange(setLead(s, e.target.value))}>
          {squad.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <p className="cs-line cs-eye">
        <Glyph id="eye" size={18} />
        The {sharpest(s).name} sizes up what you find
        <span className="cs-gap" />
        <StatDots n={sharpest(s).wits} label="Wits" />
      </p>
      <h3>
        Bag <small>{packed} of {bagRoom(s)}</small>
      </h3>
      {!made && <p className="cs-soft">Nothing to pack yet. A Crafter makes salves, bombs and torches, and so can you under Build.</p>}
      {made &&
        GOODS.map((g) => {
          const n = bag[g.id];
          return (
            <div key={g.id} className="cs-line cs-bag">
              <Glyph id={GOOD_GLYPH[g.id]} size={18} />
              <span className="cs-name">{g.name}</span>
              <small>{s.goods[g.id]} at camp</small>
              <span className="cs-gap" />
              <button type="button" className="cs-round" aria-label={`One ${g.name.toLowerCase()} fewer`} disabled={!n} onClick={() => onChange(packGood(s, g.id, n - 1))}>
                −
              </button>
              <b>{n}</b>
              <button type="button" className="cs-round" aria-label={`One ${g.name.toLowerCase()} more`} disabled={n >= s.goods[g.id] || packed >= bagRoom(s)} onClick={() => onChange(packGood(s, g.id, n + 1))}>
                +
              </button>
            </div>
          );
        })}
      <h3>Pack</h3>
      <div className="cs-line">
        <span className="cs-gain" role="img" aria-label={`${pack} of ${packSize(s)} rations`}>
          {Array.from({ length: packSize(s) }, (_, i) => (
            <i key={i} className={i < pack ? 'cs-ration' : 'cs-ration is-dashed'} />
          ))}
        </span>
        <span className="cs-gap" />
        <small>
          {pack} {pack === 1 ? 'ration' : 'rations'} · about {days < 1 ? 'half a day' : `${perDay(days).slice(1)} ${days < 1.25 ? 'day' : 'days'}`}
        </small>
      </div>
      {pack < packSize(s) && <p className="cs-soft">Camp has too little food to fill the pack.</p>}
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
  const { take, get } = offerOf(s, v);
  const odd = RES.find((r) => r.kind === 'unknown' && s.stores[r.id] > 0);
  const trader = personOn(s, 'trader');
  const short = s.stores[v.want] < take;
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
      {row(
        'trade',
        <span className="cs-slot-text">
          <span className="st-rows">
            <span>You give</span>
            <b>
              <Glyph id={v.want} /> {take} {resName(v.want)} <small className={short ? 'is-bad' : ''}>have {s.stores[v.want]}</small>
            </b>
            <span>You get</span>
            <b>
              <Glyph id={v.give} /> {get} {resName(v.give)}
            </b>
            <span>Trades left</span>
            <StatDots n={v.left} of={Math.max(ECON.visitTrades, v.left)} label="Trades left" />
          </span>
        </span>,
        <button type="button" className="cs-go" disabled={!canTrade(s)} onClick={() => onChange(trade(s))}>
          Trade
        </button>,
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
        {!canDeal(s) ? 'Go to camp to trade, or make someone the Trader.' : trader ? `The ${trader.name} does the bartering.` : 'Someone with Charm as the Trader would get a better deal.'}
      </p>
      <div className="cs-buttons">
        <button type="button" onClick={onClose}>
          Goodbye
        </button>
      </div>
    </Sheet>
  );
}
