// Approach A on screen: pick a unit, walk it, choose a blow, and choose the body part it lands on.
import { useEffect, useMemo, useRef, useState } from 'react';
import { DIRECTIONS, PART_NAME, brokenParts, facing, hexAdd, hexDistance, hexKey, type Hex, type PartId, type Parts } from './kit';
import { Fx, Portrait, Stage, type Actor, type Scene, type Tint, type Trail } from './stage';
import {
  BROKE, SETUPS, area, broken, chargeSpot, damageTo, endTurn, forecast, isGiant, maxHp, openParts, planArea, rangeOf, reachable, speedOf, specOf, start, strike, targets, unitAt, usable, walk,
  isAlly, type Ally, type Battle, type Beat, type Setup, type Unit,
} from './turns';

const same = (a: Hex, b: Hex) => a.q === b.q && a.r === b.r;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ALL: PartId[] = ['head', 'arms', 'legs', 'back', 'harness'];

export function Turns({ seed, onRestart }: { seed: number; onRestart(): void }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [allies, setAllies] = useState<Ally[]>([]);
  if (!setup)
    return (
      <section className="battle-pick">
        <h1>Turn by turn</h1>
        <p>Red stripes show where each blow will land, and red numbers what it will cost you. Walk out of them, shove giants so they hit each other, or break the part that makes the blow.</p>
        <p>Free a giant by cutting its silk harness, from behind or once it is on its knees. Or break three parts, and it falls.</p>
        {SETUPS.map((s) => (
          <button key={s.id} type="button" className="battle-card" onClick={() => setSetup(s)}>
            <span className="battle-card-pics">
              {s.foes.filter((f, i) => s.foes.indexOf(f) === i).map((f) => (
                <Portrait key={f} kind={specOf({ spec: f } as Unit).kind} side="foe" size={54} steered />
              ))}
            </span>
            <b>{s.name}</b>
            <small>{s.note}</small>
          </button>
        ))}
      </section>
    );
  const next = SETUPS[SETUPS.indexOf(setup) + 1];
  return (
    <Fight
      key={setup.id}
      seed={seed + SETUPS.indexOf(setup) * 101}
      setup={setup}
      allies={allies}
      next={next}
      onNext={(freed) => {
        setAllies(freed);
        setSetup(next);
      }}
      onRestart={onRestart}
    />
  );
}

function Fight({ seed, setup, allies, next, onNext, onRestart }: { seed: number; setup: Setup; allies: Ally[]; next?: Setup; onNext(freed: Ally[]): void; onRestart(): void }) {
  const [b, setB] = useState<Battle>(() => start(seed, setup, allies));
  const [shown, setShown] = useState<{ units: Unit[]; places: Battle['places'] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickId, setPick] = useState<string | null>(() => ready(b)?.id ?? null);
  const [moveIdx, setMove] = useState(() => firstMove(b, pickId));
  const [aimId, setAim] = useState<string | null>(null);
  const [part, setPart] = useState<PartId | null>(null);
  const [undo, setUndo] = useState<Battle | null>(null);
  const fx = useRef(new Fx()).current;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  // For checking by script while developing.
  if (import.meta.env.DEV) Object.assign(window, { battleA: b, battleAset: setB });

  const view = shown ?? b;
  const u = b.units.find((x) => x.id === pickId) ?? null;
  const mine = u?.side === 'us' && !u.acted ? u : null;
  const mv = u ? specOf(u).moves[moveIdx] ?? specOf(u).moves[0] : null;
  const aim = b.units.find((x) => x.id === aimId) ?? null;
  const foes = useMemo(() => (mine && mv ? targets(b, mine, mv) : []), [b, mine, mv]);
  const steps = useMemo(() => (mine && !mine.moved && !busy ? reachable(b, mine) : null), [b, mine, busy]);
  const from = mine && mv && aim && mv.charge ? chargeSpot(b, mine, aim.at) : null;
  const parts = mine && mv && aim ? openParts(aim, from?.at ?? mine.at, mv) : [];
  const chosen = part && parts.includes(part) ? part : bestPart(aim, parts);

  const coming = useMemo(() => (busy || b.over ? null : forecast(b)), [b, busy]);

  async function play(next: { b: Battle; beats: Beat[] }) {
    setBusy(true);
    setAim(null);
    let before: { units: Unit[] } = shown ?? b;
    for (const { ev, after } of next.beats) {
      if (!alive.current) return;
      let ms = 0;
      if (ev.t === 'move') {
        // Walk hex by hex, so nobody slides through a peak.
        for (const h of ev.path) {
          const mid = { units: after.units.map((x) => (x.id === ev.id ? { ...x, at: h } : x)), places: after.places };
          setShown(mid);
          await wait(170);
          if (!alive.current) return;
          const who = after.units.find((x) => x.id === ev.id);
          if (who && isGiant(who)) fx.dust(h, 0.7), fx.quake(0.12);
        }
      } else if (ev.t === 'attack') {
        fx.strike(ev.id);
        const who = before.units.find((x) => x.id === ev.id);
        if (who && isGiant(who)) fx.text(who.at, ev.name, '#ffe08a', 0, 2.2);
        await wait(who && isGiant(who) ? 420 : 160);
        if (ev.fx !== 'none' && who) {
          if (ev.fx === 'silk') ms = 160;
          else ms = fx.shoot(who.at, ev.to, ev.fx, 170 + 60 * hexDistance(who.at, ev.to));
        } else if (who && isGiant(who)) fx.ring(ev.to, 1.1, '#ffb35c'), fx.quake(0.5);
      } else if (ev.t === 'hurt') {
        setShown(after);
        fx.burst(ev.at, ev.broke ? '#ff5a3c' : '#ffb35c', ev.broke ? 1.7 : 1);
        fx.text(ev.at, `-${ev.n}`, '#ffd9c0', 0, 1.5);
        fx.quake(ev.broke ? 0.7 : 0.25);
        ms = 260;
        if (ev.broke && ev.part && ev.part !== 'harness') {
          const who = after.units.find((x) => same(x.at, ev.at));
          ms = fx.moment(ev.at, `${PART_NAME[ev.part]} broken`, `${who ? specOf(who).name : ''}: ${GONE[ev.part]}`, false);
        }
      } else if (ev.t === 'free') {
        setShown(after);
        fx.silk(ev.at);
        fx.ring(ev.at, 2.4, '#fff3d6');
        ms = fx.moment(ev.at, 'Set free', 'It turns on whoever steered it', true);
      } else if (ev.t === 'fall') {
        setShown(after);
        if (ev.giant) fx.dust(ev.at, 1.8), fx.quake(1.4);
        fx.burst(ev.at, '#d9c9a0', ev.giant ? 2.2 : 1.2);
        ms = 380;
        if (ev.giant) {
          const who = before.units.find((x) => same(x.at, ev.at) && isGiant(x));
          ms = who ? fx.moment(ev.at, who.side === 'us' ? `${specOf(who).name} falls` : `The ${specOf(who).name} falls`, who.side === 'us' ? '' : 'A new place to explore, some day', true) : 900;
        }
      } else if (ev.t === 'crash') {
        fx.dust(ev.at, 1);
        fx.quake(0.5);
        fx.text(ev.at, 'Crash', '#ffe08a', 0, 1.9);
        ms = 200;
      } else if (ev.t === 'word') {
        setShown(after);
        fx.text(ev.at, ev.words, ev.tone === 'bad' ? '#ff9d6b' : '#b8f0d8', 0, 1.8);
        ms = 380;
      }
      before = after;
      await wait(ms);
    }
    if (!alive.current) return;
    setB(next.b);
    setShown(null);
    setBusy(false);
    return next.b;
  }

  function choose(id: string, now = b) {
    setPick(id);
    setMove(firstMove(now, id));
    setAim(null);
    setPart(null);
  }
  function tap(h: Hex) {
    if (busy || b.over) return;
    const who = unitAt(b, h);
    if (who?.side === 'us') return choose(who.id);
    if (who) {
      if (mine && !targets(b, mine, mv!).includes(who)) {
        // Try its other blow before giving up on the target.
        const other = specOf(mine).moves.findIndex((x) => targets(b, mine, x).includes(who));
        if (other >= 0) setMove(other);
      }
      setPart(null);
      return setAim(aimId === who.id ? null : who.id);
    }
    if (mine && steps?.has(hexKey(h)) && !same(h, mine.at)) {
      setUndo(b);
      setPart(null);
      void play(walk(b, mine.id, h));
      return;
    }
    setAim(null);
  }
  async function hit() {
    if (!mine || !mv || busy) return;
    const to = mv.shape === 'around' ? mine.at : aim!.at;
    const idx = specOf(mine).moves.indexOf(mv);
    setUndo(null);
    const after = await play(strike(b, mine.id, idx, to, chosen));
    const next = after && ready(after);
    if (after && next) choose(next.id, after);
  }
  async function done() {
    setUndo(null);
    setPick(null);
    const after = await play(endTurn(b));
    const next = after && ready(after);
    if (after && next) choose(next.id, after);
  }

  const scene: Scene = useMemo(() => {
    const tints: Tint[] = [];
    const trails: Trail[] = [];
    const now: Battle = { ...b, units: view.units, places: view.places };
    if (steps && mine) for (const s of steps.values()) if (!same(s.at, mine.at)) tints.push({ at: s.at, fill: 'rgba(96,214,190,.26)', sign: 'dot', tap: true });
    const danger = new Map<string, Hex>();
    for (const f of view.units) if (f.side === 'foe') for (const h of planArea(now, f)) danger.set(hexKey(h), h);
    for (const h of danger.values()) tints.push({ at: h, fill: 'rgba(40,8,6,.5)', line: '#ff8a4a', sign: 'danger' });
    if (aim?.side === 'foe' && aim.plan && !busy) {
      for (const h of planArea(now, aim)) tints.push({ at: h, line: '#fff3d6' });
      trails.push({ path: [aim.at, hexAdd(aim.at, specOf(aim).moves[aim.plan.move].shape === 'line' || specOf(aim).moves[aim.plan.move].shape === 'front3' ? DIRECTIONS[aim.plan.dir] : aim.plan.off)], color: '#fff3d6', dash: true });
    }
    if (mine && mv && !busy) {
      if (mv.shape === 'around') for (const h of area(b, mine.at, mv, 0, mine.at, mine)) tints.push({ at: h, line: 'rgba(255,224,138,.7)' });
      for (const t of foes) tints.push({ at: t.at, line: '#ffe08a', fill: 'rgba(255,224,138,.2)', tap: true });
      if (aim && foes.includes(aim)) trails.push({ path: [mine.at, aim.at], color: '#ffe08a', dash: true });
    }
    const threat = (id: string) => {
      const c = coming?.get(id);
      return c ? (c.falls ? 'Falls' : `-${c.n}`) : undefined;
    };
    // A thin line ties each foe to the hexes it is about to strike.
    if (!aim)
      for (const f of view.units) {
        if (f.side !== 'foe' || !f.plan || busy) continue;
        const mv2 = specOf(f).moves[f.plan.move];
        if (!usable(f, mv2) || mv2.shape === 'front3' || mv2.shape === 'line') continue;
        trails.push({ path: [f.at, hexAdd(f.at, f.plan.off)], color: 'rgba(255,150,96,.75)', dash: true });
      }
    const actors: Actor[] = [
      ...view.places.map((p): Actor => ({ id: p.id, kind: p.hp > 0 ? p.kind : 'ruin', side: 'us', at: p.at, flat: true, hp: p.hp > 0 ? p.hp / p.max : undefined, size: 1, threat: threat(p.id) })),
      ...view.units.map((x): Actor => ({
        id: x.id, kind: specOf(x).kind, side: x.side, at: x.at, face: x.face, broken: broken(x), steered: x.side === 'foe' && isGiant(x),
        hp: x.parts ? undefined : x.hp / maxHp(x), done: x.side === 'us' && x.acted && !busy, picked: x.id === pickId || x.id === aimId,
        tag: x.pinned ? 'Pinned' : x.dazed ? 'Dazed' : undefined, threat: threat(x.id), rings: x.id === aimId && x.parts && !busy ? parts : undefined, aim: chosen,
      })),
    ];
    return { land: b.land, actors, tints, trails };
  }, [b, view, steps, mine, mv, foes, aim, busy, pickId, aimId, parts.join(), chosen, coming]);

  const comes = b.units.filter((x) => x.side === 'free' || (x.side === 'us' && isAlly(x.spec))).map((x) => x.spec as Ally);
  const left = b.units.filter((x) => x.side === 'us' && !x.acted).length;
  return (
    <div className="battle-field">
      <div className="battle-stage">
        <Stage scene={scene} fx={fx} onTap={tap} />
        <div className="battle-over-map">
          <span className="battle-chip">Turn {b.round}</span>
          {b.places.map((p) => (
            <span key={p.id} className={`battle-chip ${p.hp <= 0 ? 'is-lost' : ''}`}>
              {p.name} {Math.max(0, view.places.find((x) => x.id === p.id)?.hp ?? 0)}
              {coming?.has(p.id) && <em> -{coming.get(p.id)!.n}</em>}
            </span>
          ))}
        </div>
        {b.round === 1 && !busy && !undo && b.units.every((x) => !x.acted) && setup.id === 'one' && (
          <div className="battle-brief">
            <p><b>1.</b> Tap one of your units below. <b>2.</b> Tap a light hex to walk. <b>3.</b> Tap an enemy to aim.</p>
            <p>The Titan is about to strike the red stripes. The red number is the health lost if you do nothing.</p>
          </div>
        )}
        {busy && !mine && <div className="battle-banner">Their blows land</div>}
      </div>
      <div className={`battle-panel ${aim ? 'is-aiming' : ''}`}>
        <div className="battle-squad">
          {b.units.filter((x) => x.side === 'us').map((x) => (
            <button key={x.id} type="button" className={`battle-unit ${x.id === pickId ? 'is-on' : ''} ${x.acted ? 'is-done' : ''}`} onClick={() => !busy && choose(x.id)}>
              <Portrait kind={specOf(x).kind} side="us" size={42} broken={broken(x)} />
              <span>{x.parts ? `${3 - brokenParts(x.parts).length} left` : `${x.hp}/${maxHp(x)}`}</span>
            </button>
          ))}
        </div>
        {aim ? (
          <Target b={b} aim={aim} by={mine} mv={mine && foes.includes(aim) ? mv : null} parts={mine && foes.includes(aim) ? parts : []} chosen={chosen} ran={from?.ran ?? 0} onClose={() => setAim(null)} onPart={setPart} onHit={hit} busy={busy} />
        ) : u ? (
          <div className="battle-sheet">
            <h2>
              {specOf(u).name}
              <span className="battle-facts">{!u.parts && `Health ${u.hp}/${maxHp(u)} · `}Moves {speedOf(u)}</span>
            </h2>
            {u.parts && <Status parts={u.parts} />}
            {u.acted ? (
              <p className="battle-hint">Done for this turn.</p>
            ) : (
              <div className="battle-moves">
                {specOf(u).moves.map((x, i) => {
                  const ok = usable(u, x) && targets(b, u, x).length > 0;
                  return (
                    <button key={x.id} type="button" className={`battle-move ${mv === x ? 'is-on' : ''} ${ok ? '' : 'is-off'}`} onClick={() => setMove(i)}>
                      <b>{x.name}</b>
                      <span className="battle-num">Damage {x.dmg}{x.charge ? '+' : ''}</span>
                      <span className="battle-num">Range {x.max <= 1 ? 1 : x.min > 1 ? `${x.min} to ${rangeOf(u, x)}` : rangeOf(u, x)}</span>
                      <small>{usable(u, x) ? x.note : `Needs its ${PART_NAME[x.uses!].toLowerCase()}`}</small>
                    </button>
                  );
                })}
              </div>
            )}
            {mine && mv?.shape === 'around' && foes.length > 0 && (
              <button type="button" className="battle-go" onClick={hit} disabled={busy}>
                {mv.name}: hits {foes.length}
              </button>
            )}
            {mine && !busy && <p className="battle-hint">{!mine.moved ? 'Tap a light hex to walk, or a foe to aim.' : foes.length ? 'Tap a foe to aim.' : 'No target from here with this blow.'}</p>}
          </div>
        ) : (
          <div className="battle-sheet"><p className="battle-hint">{b.log[0]}</p></div>
        )}
        <p className="battle-log" aria-live="polite">{b.log[0]}</p>
        <div className="battle-row">
          <button type="button" disabled={!undo || busy} onClick={() => { setB(undo!); setUndo(null); setAim(null); }}>
            Undo walk
          </button>
          <button type="button" className="battle-go" disabled={busy || !!b.over} onClick={done}>
            End turn{left ? ` (${left} still to act)` : ''}
          </button>
        </div>
      </div>
      {b.over && !busy && (
        <div className="battle-end">
          <div>
            <h1>{b.over.won ? 'You hold the land' : 'The line breaks'}</h1>
            <p>{b.over.words}</p>
            <ul>
              <li><span>Turns</span><b>{b.round}</b></li>
              <li><span>Places standing</span><b>{b.places.filter((p) => p.hp > 0).length} of 3</b></li>
              <li><span>Giants set free</span><b>{b.units.filter((x) => x.side === 'free').length}</b></li>
              <li><span>Your units left</span><b>{b.units.filter((x) => x.side === 'us').length} </b></li>
            </ul>
            {b.over.won && next && (
              <button type="button" className="battle-go" onClick={() => onNext(comes)}>Next: {next.name}</button>
            )}
            {b.over.won && next && comes.length > 0 && <p className="battle-hint">{comes.map((s) => specOf({ spec: s } as Unit).name).join(', ')}: on your side there.</p>}
            <button type="button" className={b.over.won && next ? '' : 'battle-go'} onClick={onRestart}>Another battle</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Its first blow that has a target, so the buttons do not open on one that cannot land. */
function firstMove(b: Battle, id: string | null): number {
  const u = b.units.find((x) => x.id === id);
  return u ? Math.max(0, specOf(u).moves.findIndex((mv) => targets(b, u, mv).length)) : 0;
}
/** Who to offer next: someone with a target already, or else whoever has yet to act. */
function ready(b: Battle): Unit | undefined {
  const left = b.units.filter((u) => u.side === 'us' && !u.acted);
  return left.find((u) => specOf(u).moves.some((mv) => targets(b, u, mv).length)) ?? left[0];
}
/** What to aim at unless told otherwise: the harness, then whatever makes its next blow, then what is closest to breaking. */
function bestPart(aim: Unit | null, parts: PartId[]): PartId | null {
  if (!aim?.parts || !parts.length) return null;
  const needs = aim.plan ? specOf(aim).moves[aim.plan.move].uses : undefined;
  const worth = (p: PartId) => (p === 'harness' ? 2 : 0) + (p === needs ? 0.4 : 0) - aim.parts![p].hp / aim.parts![p].max;
  return parts.reduce((a, p) => (worth(p) > worth(a) ? p : a));
}
function Status({ parts }: { parts: Parts }) {
  return (
    <div className="battle-bars is-two">
      {ALL.filter((p) => parts[p].max > 0).map((p) => (
        <Bar key={p} name={PART_NAME[p]} have={parts[p].hp} max={parts[p].max} />
      ))}
    </div>
  );
}
function Bar({ name, have, max, lose = 0 }: { name: string; have: number; max: number; lose?: number }) {
  return (
    <div className={`battle-bar ${have <= 0 ? 'is-broken' : ''}`}>
      <span>{name}</span>
      <i>
        <em style={{ width: `${(have / max) * 100}%` }} />
        {lose > 0 && <s style={{ left: `${(Math.max(0, have - lose) / max) * 100}%`, width: `${(Math.min(lose, have) / max) * 100}%` }} />}
      </i>
      <b>{have <= 0 ? 'Broken' : `${have}/${max}`}</b>
    </div>
  );
}

/** What a broken part means, in a few words for the big moment. */
const GONE: Record<PartId, string> = { head: 'blind, strikes only next to it', arms: 'no more big blows', legs: 'on its knees, harness open', back: 'closer to falling', harness: 'free' };
const DOES: Record<PartId, string> = {
  head: 'Break it: strikes only next to it',
  arms: 'Break them: no more big blows',
  legs: 'Break them: 1 hex a turn, harness open',
  back: 'Break it: closer to falling',
  harness: 'Cut it: the giant is free',
};

function Target({ b, aim, by, mv, parts, chosen, ran, onPart, onHit, onClose, busy }: { b: Battle; aim: Unit; by: Unit | null; mv: ReturnType<typeof specOf>['moves'][number] | null; parts: PartId[]; chosen: PartId | null; ran: number; onPart(p: PartId): void; onHit(): void; onClose(): void; busy: boolean }) {
  const spec = specOf(aim);
  const plan = aim.plan ? spec.moves[aim.plan.move] : null;
  const deal = (p: PartId | null) => (by && mv ? damageTo(b, by, mv, aim, p, ran) : 0);
  const side = by && aim.parts ? (facing(aim.at, by.at) - aim.face + 6) % 6 : -1;
  const place = mv?.high ? 'from above' : side === 0 || side === 1 || side === 5 ? 'from in front' : 'from behind';
  return (
    <div className="battle-sheet">
      <h2>
        {spec.name}
        <small>{aim.side === 'free' ? 'Free' : plan ? (usable(aim, plan) ? `Will: ${plan.name}, ${aim.dazed ? 'half of ' : ''}${plan.dmg}` : `${plan.name}: spoiled`) : 'No blow ready'}</small>
        <button type="button" className="battle-close" aria-label="Back to your units" onClick={onClose}>✕</button>
      </h2>
      {aim.parts ? (
        <div className="battle-body">
          <Portrait kind={spec.kind} side="foe" size={118} broken={broken(aim)} steered={aim.side === 'foe'} ring={parts} aim={chosen} />
          <div className="battle-parts">
            {ALL.map((p) => {
              const can = parts.includes(p);
              return (
                <button key={p} type="button" disabled={!can} className={`battle-part ${can && chosen === p ? 'is-on' : ''}`} onClick={() => onPart(p)} title={DOES[p]}>
                  <Bar name={PART_NAME[p]} have={aim.parts![p].hp} max={aim.parts![p].max} lose={can ? deal(p) : 0} />
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="battle-bars"><Bar name="Health" have={aim.hp} max={maxHp(aim)} lose={mv ? deal(null) : 0} /></div>
      )}
      {mv ? (
        <>
          {chosen && <p className="battle-hint">{mv.name} {place}. {aim.parts![chosen].hp <= deal(chosen) ? `Breaks: ${BROKE[chosen]}` : `${DOES[chosen]}.`}</p>}
          <button type="button" className="battle-go is-hit" onClick={onHit} disabled={busy}>
            {mv.name}{chosen ? `: ${PART_NAME[chosen]}` : ''}, {deal(chosen)} damage
          </button>
        </>
      ) : (
        <p className="battle-hint">{by ? 'Out of reach. Walk closer, or go round it.' : 'Its blow lands on the outlined hexes.'}</p>
      )}
    </div>
  );
}
