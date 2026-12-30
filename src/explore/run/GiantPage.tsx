import { useMemo } from 'react';
import { RES, type Cost, type ResId } from '../../econ/data';
import { Face } from '../../ui/EconPeople';
import { Glyph, type GlyphId } from '../../ui/EconIcons';
import { CostRows, Lines, Tag, type Line } from '../../ui/Stats';
import { hexOf, worldOf } from '../../econ/world';
import { ATTRIBUTES, type CampJob } from '../../econ/people';
import { GiantBars, PartRow, days, natureText } from './Bits';
import { Defenses } from './Defenses';
import { Figure } from './Figure';
import { FIGHT } from './fight';
import {
  RUN, WAY_WORDS, buildMachine, buildRate, canBuildMachine, canStart, carriedKinds, daysToCamp, foeOf, giantHex, hasCounter, hintOf, isAwake, isHushed, knowsWeak, natureOf, nearsIn, nextStudy, outpostsNear, partsOwned, plans, readyAt, roomAt, seesAhead, startPart, strikeNow, teamMost, tryBlock, wakesIn, weakOf, weakTimes, type RunEcon,
} from './giant';
import { hexDistance } from '../../hex/hex';
import { atBase, atCamp, canPay, nameOf, personOn, squadOf } from './rules';
import { Mark } from './Mark';
import { RoleWork } from './Roles';
import { ROLES, onRole, roleFor } from './roles';
import { partDef, type PartId } from './parts';
import { strongest, suggest } from './plan';

// The Giant page at camp: how it stands, when it comes, what a team could do to it now, what four jobs are learning, and
// the parts and machines set against it.

const costRows = (s: RunEcon, cost: Cost) => (Object.entries(cost) as [ResId, number][]).map(([r, need]) => ({ glyph: r as GlyphId, name: RES.find((x) => x.id === r)!.name, have: s.stores[r], need }));

/** What one strike would do with today's parts, by the best row a quick look finds. */
function useForecast(s: RunEcon) {
  return useMemo(() => {
    const of = (camp: boolean) => {
      const base = camp ? worldOf(s.seed).camp : s.at;
      const pool = camp ? s.people : squadOf(s);
      const team = strongest(s, pool, teamMost(s, camp));
      const plan = suggest(s, team, readyAt(s, base).map((m) => `m${m.i}`), undefined, 250);
      const hit = strikeNow({ ...s, run: { ...s.run, fight: null, hold: plan.hold } }, plan.row, 0);
      return { harm: hit.harm, calm: hit.calm };
    };
    return { outpost: of(false), camp: of(true) };
  }, [s]);
}

const placeName = (s: RunEcon, at: number) => {
  const { camp, places, placeAt } = worldOf(s.seed);
  return at === camp ? 'Camp' : nameOf(s, places[placeAt[at]]);
};

function Forecast({ s }: { s: RunEcon }) {
  const f = useForecast(s);
  const line = (glyph: GlyphId, name: string, x: { harm: number; calm: number }): Line => ({ glyph, name, value: `${x.harm} harm, ${x.calm} calm` });
  return (
    <div className="cs-card run-wide">
      <Lines
        title="One strike with today's parts"
        lines={[
          line('tabCamp', `Outpost: your squad, ${RUN.strikes.outpost} strikes a try`, f.outpost),
          line('tabPeople', `Camp: ${teamMost(s, true)} people, ${RUN.strikes.camp} strikes`, f.camp),
        ]}
      />
      <p className="cs-soft">Harm and calm stay between tries. An outpost can try again every day it is near.</p>
    </div>
  );
}

function Job({ s, job, title, glyph, text, share, done, onPeople }: { s: RunEcon; job: CampJob; title: string; glyph: GlyphId; text: string; share?: number; done?: boolean; onPeople(): void }) {
  const who = personOn(s, job);
  return (
    <div className={`cs-card cs-slot${who || done ? '' : ' is-locked'}`}>
      {who ? <Face who={who} size={30} /> : <Glyph id={glyph} size={22} />}
      <span className="cs-slot-text">
        <span className="cs-line">
          <strong>{title}</strong>
          {done && <Glyph id="check" className="is-good" />}
        </span>
        <small>{text}</small>
        {share !== undefined && !done && (
          <span className="st-bar run-share">
            <i style={{ width: `${Math.min(100, share * 100)}%` }} />
          </span>
        )}
      </span>
      {!who && !done && (
        <button type="button" className="cs-plain" onClick={onPeople}>
          Choose who
        </button>
      )}
    </div>
  );
}

function Status({ s, onTry, onMap }: { s: RunEcon; onTry(): void; onMap(): void }) {
  const { name, does } = natureOf(s);
  const foe = foeOf(s);
  const near = outpostsNear(s);
  const block = tryBlock(s);
  const coming = s.outposts.filter((o) => !near.includes(o)).map((o) => ({ o, n: nearsIn(s, o) })).filter((x) => x.n !== null).sort((a, b) => a.n! - b.n!);
  const lines: Line[] = [
    { glyph: 'sun', name: 'Reaches camp in', value: days(daysToCamp(s)) },
    { glyph: 'eye', name: natureText(s, does) },
    { glyph: 'target', name: 'Weak to', value: knowsWeak(s) ? `${WAY_WORDS[weakOf(s.seed)]}, ${weakTimes(s)}x` : `${hintOf(s.seed).map((w) => WAY_WORDS[w].toLowerCase()).join(' or ')}?` },
    ...near.map((o): Line => ({ glyph: 'tabCamp', name: `In reach of the outpost at ${placeName(s, o)}` })),
    ...coming.map(({ o, n }): Line => ({ glyph: 'tabCamp', name: `Comes near ${placeName(s, o)} in`, value: days(n!) })),
  ];
  return (
    <div className="cs-card run-status">
      <div className="run-stage">
        <Figure kind={s.run.kind} unit={52} pose={{ walking: true }} />
      </div>
      <h2>{name}</h2>
      <GiantBars foe={foe} />
      <Lines lines={lines} />
      {s.run.tries.map((t, i) => (
        <p key={i} className="cs-soft">
          Day {t.day}: {t.harm} harm and {t.calm} calm from {placeName(s, t.at)}.
        </p>
      ))}
      <div className="cs-buttons">
        <button type="button" onClick={onMap}>
          See the map
        </button>
        <button type="button" className="cs-amber" disabled={!!block} onClick={onTry}>
          Face it now
        </button>
      </div>
      {block && <p className="cs-soft">{near.length || !s.outposts.length ? (s.outposts.length ? block : 'Build an outpost near its way to face it before it reaches camp.') : `It is ${hexDistance(hexOf(giantHex(s)), hexOf(worldOf(s.seed).camp))} hexes from camp. A team can face it within ${RUN.reach} hexes of an outpost.`}</p>}
    </div>
  );
}

export function GiantPage({ s, onChange, onPeople, onTry, onMap, outpost = null }: { s: RunEcon; onChange(next: RunEcon): void; onPeople(): void; onTry(): void; onMap(): void; /** The outpost it was opened for, to build there. */ outpost?: number | null }) {
  const mine = carriedKinds(s);
  if (isHushed(s)) {
    return (
      <>
        <p className="cs-soft">{mine.length || plans(s).length ? 'Nobody can say what these are, or what grew them. Best keep them.' : 'Nothing yet. The squad brings back whatever nobody can name, from giants and other dangerous places.'}</p>
        <div className="run-finds">
          {[...mine, ...plans(s)].map((id) => (
            <div key={id} className="cs-card cs-slot">
              <PartName id={id} n={partsOwned(s, id)} />
            </div>
          ))}
        </div>
      </>
    );
  }
  const awake = isAwake(s);
  const wakes = wakesIn(s);
  const sees = seesAhead(s);
  const base = atBase(s) ? s.at : null;
  const next = nextStudy(s);
  const { studied, heard, studying, work, worked } = s.run;
  return (
    <>
      {awake ? (
        <Status s={s} onTry={onTry} onMap={onMap} />
      ) : (
        <div className="cs-card run-wide">
          <strong>One of them is still alive</strong>
          <Lines lines={[{ glyph: 'sun', name: 'Wakes in about', value: days(wakes ?? 0) }, { glyph: 'tabCamp', name: 'Then walks to camp in about', value: days(RUN.walkDays) }]} />
          <p className="cs-soft">Gather parts, build outposts far from camp, and put people to work on it.</p>
        </div>
      )}
      <Forecast s={s} />
      <Defenses s={s} first={outpost} onChange={onChange} />
      <h3>Learning about it</h3>
      <Job s={s} job="ranger" title="Ranger: its way" glyph="eye" onPeople={onPeople} text={!sees ? 'Uses Agility. Says where it goes, from 2 days ahead up to the whole way' : !awake ? `Will see ${Number.isFinite(sees) ? `${days(sees)} ahead` : 'its whole way'} once it walks` : Number.isFinite(sees) ? `Sees ${days(sees)} ahead, and more every day` : 'Knows its whole way'} />
      <Job s={s} job="trader" title="Trader: its weakness" glyph="swap" onPeople={onPeople} share={heard} done={knowsWeak(s)} text={knowsWeak(s) ? `${WAY_WORDS[weakOf(s.seed)]} do ${weakTimes(s)}x` : `Uses Wits. Asks around until one kind of part does ${FIGHT.weak}x`} />
      <Job
        s={s}
        job="crafter"
        title="Crafter: a counter"
        glyph="anvil"
        onPeople={onPeople}
        share={(studied.length + studying) / RUN.studies}
        done={hasCounter(s)}
        text={hasCounter(s) ? `Its gift is gone, and its blows do ${RUN.counterBlow}x` : `Uses Knack. Studied ${studied.length} of ${RUN.studies} kinds of part. ${work ? 'Busy making a part' : next ? `Next: ${partDef(next).name.toLowerCase()}` : 'Needs a kind camp has not found yet'}`}
      />
      <h3>Making parts</h3>
      <p className="cs-soft">
        {knowsWeak(s)
          ? `${roleFor(weakOf(s.seed)).name}s suit this giant: ${WAY_WORDS[weakOf(s.seed)].toLowerCase()} do ${weakTimes(s)}x to it, and ${FIGHT.helper}x more for each ${roleFor(weakOf(s.seed)).name} you add.`
          : `Talk on the road: ${hintOf(s.seed).map((w) => `${roleFor(w).name}s`).join(' or ')} would suit this giant. The Trader can find out which.`}
      </p>
      {ROLES.map((r) => (
        <div key={r.id} className={`cs-card cs-slot cs-holding${onRole(s, r.way).length ? '' : ' is-locked'}`}>
          <span className="cs-slot-text">
            <strong>
              {r.name}: {WAY_WORDS[r.way].toLowerCase()}
            </strong>
            <small>Uses {ATTRIBUTES[r.uses]}</small>
            {knowsWeak(s) ? weakOf(s.seed) === r.way && <Tag tone="good">Suits this giant</Tag> : hintOf(s.seed).includes(r.way) && <Tag tone="">May suit</Tag>}
            <small>{onRole(s, r.way).map((x) => x.name).join(', ') || 'Nobody'}</small>
          </span>
          <button type="button" className="cs-plain" onClick={onPeople}>
            Choose who
          </button>
          <RoleWork s={s} role={r} onChange={onChange} />
        </div>
      ))}
      <h3>Machines</h3>
      <p className="cs-soft">Camp can think up a ram, a spore pot, a gong and a loom for itself, from iron and heartwood. They only work with a team there. Plans for other machines turn up where it is dangerous.</p>
      {s.run.machines.map((m, i) => (
        <PartRow key={i} id={m.id}>
          <span className="run-side">
            {placeName(s, m.at)}
            <Tag tone={m.left ? '' : 'good'}>{m.left ? days(m.left / buildRate(s)) : 'Ready'}</Tag>
          </span>
        </PartRow>
      ))}
      {plans(s).map((id) => (
        <div key={id} className="cs-card cs-build">
          <div className="cs-line">
            <strong>
              {partDef(id).name}: {days(RUN.machine[id].days / buildRate(s))}
            </strong>
            <button type="button" className="cs-go" disabled={!canBuildMachine(s, id)} aria-label={`Build a ${partDef(id).name.toLowerCase()} here`} onClick={() => onChange(buildMachine(s, id))}>
              Build
            </button>
          </div>
          <small>{partDef(id).does}. It only works from where it is built.</small>
          <CostRows rows={costRows(s, RUN.machine[id].cost)} />
        </div>
      ))}
      {plans(s).length > 0 && <p className="cs-soft">{base === null ? 'Go to camp or an outpost to build.' : `At ${atCamp(s) ? 'camp' : 'this outpost'} there is room for ${roomAt(s, base)} more.`}</p>}
      <h3>Parts to carry</h3>
      {!mine.length && <p className="cs-soft">None yet. They lie in giants and dangerous places, and visitors sell them.</p>}
      {mine.map((id) => (
        <PartRow key={id} s={s} id={id}>
          <button type="button" className="cs-plain" disabled={!canStart(s, id)} onClick={() => onChange(startPart(s, id))}>
            {s.run.lines[partDef(id).way]?.part === id ? 'Making' : 'Make'}
          </button>
        </PartRow>
      ))}
      {work ? (
        <div className="cs-card">
          <span>
            The Crafter is making a {partDef(work).name.toLowerCase()}
          </span>
          <span className="st-bar run-share">
            <i style={{ width: `${worked * 100}%` }} />
          </span>
        </div>
      ) : (
        mine.length > 0 && (
          <div className="cs-card">
            {!personOn(s, 'crafter') && <p className="cs-soft">A role makes its own kind of part. A Crafter can make any part alone, but slowly.</p>}
            {[...new Set(mine.map((id) => partDef(id).way))].map((way) => (
              <div key={way}>
                <small>What a {way} part is made of{canPay(s, RUN.make[way]) ? '' : ', not in the stores yet'}</small>
                <CostRows rows={costRows(s, RUN.make[way])} />
              </div>
            ))}
          </div>
        )
      )}
    </>
  );
}

const PartName = ({ id, n }: { id: PartId; n: number }) => (
  <>
    <Mark id={id} size={32} />
    <span className="cs-slot-text">
      <strong>{partDef(id).name}</strong>
    </span>
    <b>{n}</b>
  </>
);
