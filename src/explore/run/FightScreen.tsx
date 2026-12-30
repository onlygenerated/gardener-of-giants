import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Face } from '../../ui/EconPeople';
import { Glyph } from '../../ui/EconIcons';
import { HealthBar, Tag } from '../../ui/Stats';
import { GiantBars, PartRow, natureText } from './Bits';
import { Figure } from './Figure';
import { MACHINE_KIND } from './Land';
import { Mark } from './Mark';
import { FIGHT, strike, struck, type Beat } from './fight';
import {
  WAY_WORDS, blocksOf, blowOn, carriedKinds, doStrike, endTry, foeOf, give, holdOf, isClose, isFriends, isMachineKey, knowsWeak, natureOf, readyAt, setHold, setRow, spare, startTry, teamMost, teamPool, turnParts, weakOf, weakTimes, type RunEcon,
} from './giant';
import { partDef } from './parts';
import { reorder, strongest, suggest } from './plan';
import { healthNow, healthOf } from './rules';
import { chord, pluck } from './sound';

// Facing the giant. First who goes and which two parts each carries, then strike after strike: the player sets the order,
// watches the row go off from left to right, and the giant answers. The rules are in fight.ts and giant.ts.

const beatMs = (i: number) => Math.max(70, 330 * 0.93 ** i);

export function FightScreen({ s, onChange, onClose }: { s: RunEcon; onChange(next: RunEcon): void; onClose(): void }) {
  const fight = s.run.fight;
  const camp = s.run.arrived;
  const most = teamMost(s, camp);
  const pool = teamPool(s, camp);
  const machines = readyAt(s, s.at).map((m) => `m${m.i}`);
  /** The row while the team gets ready. Once it stands, the row is part of the game. */
  const [ready, setReady] = useState<string[]>(() => [...machines, ...strongest(s, pool, most)]);
  // A machine the giant broke in the try that just ended is still in `ready`.
  const row = fight ? fight.row : ready.filter((x) => !isMachineKey(x) || machines.includes(x));
  const team = row.filter((x) => !isMachineKey(x));
  const [picked, setPicked] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ who: string; slot: number } | null>(null);
  const [play, setPlay] = useState<{ beats: Beat[]; i: number } | null>(null);
  const [blow, setBlow] = useState(false);
  /** How the try went, once the team has stepped back. */
  const [after, setAfter] = useState<{ harm: number; calm: number; said: string; fell: string[] } | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const foe = foeOf(s);
  const plan = useMemo(() => strike(foeOf(s), blocksOf(s, row), fight?.lost ?? 0), [s, row, fight]);
  const { name, does } = natureOf(s);
  const setTheRow = (next: string[]) => (fight ? onChange(setRow(s, next)) : setReady(next));

  const strikeBack = () => {
    const next = doStrike(s);
    const f = s.run.fight!;
    setPlay(null);
    const ended = !next.run.fight && !next.run.over;
    if (next.run.over?.won) chord(12);
    else {
      chord(plan.harm + plan.calm > 200 ? 2 : 0.5);
      setBlow(true);
    }
    if (ended) {
      const t = next.run.tries.at(-1)!;
      const names = s.people.filter((x) => !next.people.some((y) => y.id === x.id)).map((x) => x.name);
      setAfter({ harm: t.harm, calm: t.calm, said: '', fell: [...f.fell.map((id) => s.people.find((x) => x.id === id)?.name ?? '').filter(Boolean), ...names] });
    }
    onChange(next);
    top.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const done = useRef(strikeBack);
  done.current = strikeBack;
  useEffect(() => {
    if (!play) return;
    const last = play.i >= play.beats.length;
    const id = window.setTimeout(() => {
      if (last) return done.current();
      const b = play.beats[play.i];
      pluck(b.harmed + b.calmed);
      setPlay({ ...play, i: play.i + 1 });
    }, last ? 600 : beatMs(play.i));
    return () => window.clearTimeout(id);
  }, [play, done]);
  const lit = play && play.i > 0 ? play.beats[play.i - 1].block : -1;
  useEffect(() => {
    if (lit >= 0) top.current?.querySelectorAll('.run-block')[lit]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [lit]);
  useEffect(() => {
    if (!blow) return;
    const id = window.setTimeout(() => setBlow(false), 700);
    return () => window.clearTimeout(id);
  }, [blow]);

  if (after) {
    return (
      <section className="cs run-fight" role="dialog" aria-label="The team steps back">
        <div className="cs-page">
          <div className="cs-body run-after">
            <div className="run-stage">
              <Figure kind={s.run.kind} unit={56} pose={{ walking: true }} />
            </div>
            <h2>{team.length || pool.length ? 'The team steps back' : 'Nobody came back'}</h2>
            <GiantBars foe={foe} />
            <p>
              This try did {after.harm} harm and {after.calm} calm. {name} walks on.
            </p>
            {after.fell.length > 0 && <p className="is-bad">{after.fell.join(' and ')} fell.</p>}
          </div>
          <div className="cs-foot cs-buttons">
            <button type="button" className="cs-amber" onClick={onClose}>
              Back to the map
            </button>
          </div>
        </div>
      </section>
    );
  }

  const now = play && play.i > 0 ? play.beats[play.i - 1] : null;
  const watched = fight ? fight.watch.map((i) => team[i]) : [];
  const hurts = fight ? blowOn(s, fight, plan.blow) : {};
  const tap = (key: string) => {
    if (play) return;
    if (!picked) return setPicked(key);
    setPicked(null);
    if (picked === key) return;
    const next = row.map((x) => (x === key ? picked : x === picked ? key : x));
    setTheRow(next);
  };
  const help = () => {
    setPicked(null);
    if (fight) return onChange(reorder(s));
    const p = suggest(s, team, row.filter(isMachineKey));
    setReady(p.row);
    onChange(setHold(s, p.hold));
  };
  const go = () => {
    setPicked(null);
    if (!fight) return onChange(setRow(startTry(s, team), row));
    setPlay({ beats: plan.beats, i: 0 });
    top.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const person = (key: string, i: number) => {
    const who = s.people.find((x) => x.id === key);
    if (!who) return null;
    const hold = holdOf(s, key);
    const next = row[i + 1];
    const hurt = hurts[key] ?? 0;
    return (
      <Fragment key={key}>
        <div className={`run-block${picked === key ? ' is-picked' : ''}${watched.includes(key) ? ' is-watched' : ''}${now?.block === i ? ' is-lit' : ''}`}>
          <button type="button" className="run-who" aria-pressed={picked === key} aria-label={`${who.name}, place ${i + 1}`} onClick={() => tap(key)}>
            <Face who={who} size={26} />
            <span>{who.name}</span>
          </button>
          <span className="run-hold">
            {hold.map((id, n) => (
              <button key={n} type="button" className={`run-slot${id ? ` is-${partDef(id).way}` : ''}${plan.set[i]?.[n] ? ' is-set' : ''}${now?.block === i && now.slot === n ? ' is-lit' : ''}`} aria-label={id ? `${partDef(id).name}${plan.set[i]?.[n] ? `, in a matching set: ${FIGHT.setTimes}x` : ''}` : 'Empty hand'} onClick={() => !play && setSlot({ who: key, slot: n })}>
                {id ? <Mark id={id} size={34} /> : <Glyph id="hand" size={20} className="is-soft" />}
                {plan.set[i]?.[n] && <span className="run-set">{FIGHT.setTimes}x</span>}
                {now?.block === i && now.slot === n && <Pop key={play!.i} b={now} />}
              </button>
            ))}
          </span>
          <HealthBar now={healthNow(s, who)} of={healthOf(s, who)} />
          {fight && !play && (
            <small className={hurt >= healthNow(s, who) ? 'is-bad' : ''}>{hurt ? (hurt >= healthNow(s, who) ? `Loses ${hurt}, falls` : `Loses ${hurt} health`) : watched.includes(key) ? 'Too far to hit' : 'Safe'}</small>
          )}
        </div>
        {next && !isMachineKey(next) && isFriends(s, key, next) && <span className="run-friends" aria-label="Friends: 1.25x">1.25x</span>}
      </Fragment>
    );
  };
  const machine = (key: string, i: number) => {
    const m = s.run.machines[Number(key.slice(1))];
    if (!m) return null;
    return (
      <div key={key} className={`run-block is-machine${picked === key ? ' is-picked' : ''}${now?.block === i ? ' is-lit' : ''}`}>
        <button type="button" className="run-who" aria-pressed={picked === key} onClick={() => tap(key)}>
          <span>{partDef(m.id).name}</span>
        </button>
        <span className="run-machine">
          <Figure kind={MACHINE_KIND[m.id]} unit={30} pose={{ side: 'us', strike: now?.block === i ? 0.7 : 0 }} />
          {plan.set[i]?.[0] && <span className="run-set">{FIGHT.setTimes}x</span>}
          {now?.block === i && <Pop key={play!.i} b={now} />}
        </span>
      </div>
    );
  };
  const rest = pool.filter((x) => !team.includes(x.id));
  const shown = now ? struck(foe, { ...plan, harm: Math.min(now.harmed, FIGHT.most * foe.most), calm: Math.min(now.calmed, FIGHT.most * foe.need) }) : foe;
  return (
    <section className="cs run-fight" role="dialog" aria-label={`Facing ${name}`}>
      <div className="cs-page">
        <header className="cs-head">
          <div className="cs-title">
            <h2>{name}</h2>
            <div className="cs-sub">{fight ? `${fight.left} ${fight.left === 1 ? 'strike' : 'strikes'} left${camp ? ' to save the camp' : ''}` : camp ? 'It is at camp. Win here, or lose the camp' : 'Get your team ready'}</div>
          </div>
          {!fight && !camp && (
            <button type="button" className="cs-round" aria-label="Not now" onClick={onClose}>
              <Glyph id="close" size={20} />
            </button>
          )}
        </header>
        <div className="cs-body" ref={top} onClick={() => play && play.i > 1 && setPlay({ ...play, i: play.beats.length })}>
          <div className="run-top">
          <div className={`run-stage${now && now.harm ? ' is-hit' : ''}${blow ? ' is-blow' : ''}`}>
            <Figure kind={s.run.kind} unit={42} pose={{ strike: blow ? 0.9 : 0, steered: shown.calm > shown.need * 0.4 }} />
            {now && (
              <div className="run-total" aria-live="off">
                <span>
                  <b>{now.harmed}</b> harm
                </span>
                <span>
                  <b>{now.calmed}</b> calm
                </span>
                {now.times > 1.01 && <span> {Math.round(now.times * 100) / 100}x</span>}
              </div>
            )}
          </div>
          <GiantBars foe={foe} health={shown.health} calm={shown.calm} />
          </div>
          <p className="run-facts">
            {natureText(s, does)}.{knowsWeak(s) && ` ${WAY_WORDS[weakOf(s.seed)]} do ${weakTimes(s)}x.`}
            {foe.poison > 0 && ` Poison: ${foe.poison}.`}
          </p>
          {fight?.said && !play && <p className="run-said">{fight.said}</p>}
          {fight && !play && (
            <p className="run-next">
              <Glyph id="target" size={18} className="is-bad" /> Its next blow falls on {watched.map((id) => s.people.find((x) => x.id === id)?.name).join(' and ')}. Only those with a fight part stand close enough to be hit.
            </p>
          )}
          <h3>{fight ? 'The row, left to right' : `Your row: ${team.length} of ${most} people`}</h3>
          <p className="cs-soft">{plan.set.some((x) => x.includes(true)) ? `Matching set on: those parts do ${FIGHT.setTimes}x` : `${FIGHT.set} or more parts of one kind side by side do ${FIGHT.setTimes}x`}</p>
          <div className="run-row">{row.map((key, i) => (isMachineKey(key) ? machine(key, i) : person(key, i)))}</div>
          {picked && isMachineKey(picked) && <p className="cs-soft">{partDef(s.run.machines[Number(picked.slice(1))].id).does}.</p>}
          {picked ? (
            <div className="cs-buttons run-tools">
              {!isMachineKey(picked) && (
                <button type="button" onClick={() => onChange(turnParts(s, picked))}>
                  Swap their parts
                </button>
              )}
              {!fight && !isMachineKey(picked) && team.length > 1 && (
                <button type="button" onClick={() => (setReady(row.filter((x) => x !== picked)), setPicked(null))}>
                  Stay out
                </button>
              )}
            </div>
          ) : (
            <p className="cs-soft">Tap two to trade places. {fight ? 'Tap a part to see what it does.' : 'Tap a hand to choose its part.'}</p>
          )}
          {!fight && rest.length > 0 && team.length < most && (
            <>
              <h3>Who else goes</h3>
              <div className="run-more">
                {rest.map((x) => (
                  <button key={x.id} type="button" className="cs-plain" onClick={() => setReady([...row, x.id])}>
                    <Face who={x} size={24} /> {x.name}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="cs-foot">
          <p className="run-plan">
            <span>
              This row: <b>{plan.harm}</b> harm, <b>{plan.calm}</b> calm
            </span>
            {plan.over && <Tag>Its limit a strike</Tag>}
            {plan.blow < 1 && <Tag>Its blow {plan.blow}x</Tag>}
          </p>
          <div className="cs-buttons">
            {fight && !camp && (
              <button type="button" disabled={!!play} onClick={() => (setAfter({ harm: Math.max(0, fight.from.health - s.run.health), calm: Math.max(0, s.run.calm - fight.from.calm), said: '', fell: [] }), onChange(endTry(s)))}>
                Step back
              </button>
            )}
            <button type="button" disabled={!!play} onClick={help}>
              Suggest
            </button>
            <button type="button" className="cs-amber" disabled={!!play || !team.length} onClick={go}>
              {fight ? 'Strike' : 'Stand ready'}
            </button>
          </div>
        </div>
      </div>
      {slot && <Hand s={s} at={slot} locked={!!fight} onChange={onChange} onClose={() => setSlot(null)} />}
    </section>
  );
}

const Pop = ({ b }: { b: Beat }) => (
  <span className="run-pop">
    {b.harm > 0 && <b className="is-harm">{b.harm}</b>}
    {b.calm > 0 && <b className="is-calm">{b.calm}</b>}
    {!b.harm && !b.calm && <b>!</b>}
  </span>
);

/** What someone could carry in one hand. */
function Hand({ s, at, locked, onChange, onClose }: { s: RunEcon; at: { who: string; slot: number }; locked: boolean; onChange(next: RunEcon): void; onClose(): void }) {
  const who = s.people.find((x) => x.id === at.who);
  const has = holdOf(s, at.who)[at.slot];
  const all = carriedKinds(s).filter((id) => id !== has && spare(s, id) > 0);
  const put = (id: typeof has) => {
    onChange(give(s, at.who, at.slot, id));
    onClose();
  };
  return (
    <div className="cs-over">
      <div className="cs-scrim" onClick={onClose} />
      <div className="cs-sheet" role="dialog" aria-label={`${who?.name}'s hand`}>
        <h2>{who?.name} carries</h2>
        {has ? (
          <PartRow id={has}>
            {!locked && (
              <button type="button" className="cs-plain" onClick={() => put(null)}>
                Put down
              </button>
            )}
          </PartRow>
        ) : (
          <p className="cs-soft">Nothing. Their own weapon does 1 harm to a giant.</p>
        )}
        {isClose(s, at.who) && <p className="cs-soft">With a fight part they stand close, where blows can hit them.</p>}
        {locked ? <p className="cs-soft">Hands are full until the team steps back.</p> : all.length ? <h3>Take instead</h3> : <p className="cs-soft">No other part is free.</p>}
        {!locked &&
          all.map((id) => (
            <PartRow key={id} s={s} id={id}>
              <button type="button" className="cs-go" onClick={() => put(id)}>
                Take
              </button>
            </PartRow>
          ))}
        <div className="cs-buttons">
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
