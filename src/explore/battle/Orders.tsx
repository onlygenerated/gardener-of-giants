// Approach B on screen: muster three wings, then send signals while the battle plays out.
import { useEffect, useMemo, useRef, useState } from 'react';
import { GIANTS, type Kind } from './art';
import { Fx, Portrait, Stage, type Actor, type Scene, type Tint, type Trail } from './stage';
import { hexKey, type Hex } from './kit';
import {
  ARMY, BREAK, FIRST_ARMY, FOES, HORN, ORDER, PLANS, SIGNAL_EVERY, YOURS, begin, blowHorn, foeArmy, markFoe, signal, sortOf, strength, tick,
  type Order, type SortId, type Veteran, type War,
} from './orders';

const WING = ['Left', 'Middle', 'Right'];
const KEYS: Order[] = ['charge', 'flank', 'hold', 'back'];
const cost = (s: SortId) => sortOf(s).cost;
type Army = [Veteran[], Veteran[], Veteran[]];
const fresh = (s: SortId): Veteran => ({ sort: s, hp: sortOf(s).hp });
const total = (a: Army) => a.flat().reduce((n, v) => n + (v.freed ? 0 : cost(v.sort)), 0);

export function Orders({ seed, onRestart }: { seed: number; onRestart(): void }) {
  const [round, setRound] = useState(0);
  const [army, setArmy] = useState<Army>(() => FIRST_ARMY.map((w) => w.map(fresh)) as Army);
  const [limit, setLimit] = useState(ARMY);
  const [signals, setSignals] = useState(3);
  const [orders, setOrders] = useState<[Order, Order, Order]>(['flank', 'hold', 'hold']);
  const [stage, setStage] = useState<'muster' | 'fight' | 'prize'>('muster');
  const foes = useMemo(() => foeArmy(seed + round * 31, FOES[round]), [seed, round]);
  const plan = PLANS[(seed + round * 3) % PLANS.length];

  if (stage === 'fight')
    return (
      <Fight
        key={round}
        make={() => begin(seed + round * 31, army, foes, plan, orders, signals, (['marsh', 'dusk', 'ember'] as const)[round])}
        round={round}
        onRestart={onRestart}
        onWon={(men) => {
          setArmy(men);
          setStage('prize');
        }}
      />
    );
  if (stage === 'prize')
    return (
      <section className="battle-pick">
        <h1>Battle {round + 1} won</h1>
        <p>Survivors get back a third of their health. Choose one more thing before battle {round + 2}.</p>
        {[
          { name: 'Reinforce', note: `Army size ${limit} to ${limit + 6}`, go: () => setLimit(limit + 6) },
          { name: 'Rest and mend', note: `Everyone back to full health, army size ${limit} to ${limit + 3}`, go: () => (setLimit(limit + 3), setArmy(army.map((w) => w.map((v) => ({ ...fresh(v.sort), freed: v.freed }))) as Army)) },
          { name: 'Signal birds', note: `Signals ${signals} to ${signals + 2}, army size ${limit} to ${limit + 3}`, go: () => (setSignals(signals + 2), setLimit(limit + 3)) },
        ].map((p) => (
          <button key={p.name} type="button" className="battle-card is-plain" onClick={() => { p.go(); setRound(round + 1); setStage('muster'); }}>
            <b>{p.name}</b>
            <small>{p.note}</small>
          </button>
        ))}
      </section>
    );
  return <Muster {...{ round, army, setArmy, limit, orders, setOrders, foes, plan }} onGo={() => setStage('fight')} />;
}

function Muster({ round, army, setArmy, limit, orders, setOrders, foes, plan, onGo }: {
  round: number; army: Army; setArmy(a: Army): void; limit: number; orders: [Order, Order, Order]; setOrders(o: [Order, Order, Order]): void; foes: ReturnType<typeof foeArmy>; plan: (typeof PLANS)[number]; onGo(): void;
}) {
  const [wing, setWing] = useState(1);
  const used = total(army);
  const change = (w: number, list: Veteran[]) => setArmy(army.map((x, i) => (i === w ? list : x)) as Army);
  return (
    <section className="battle-muster">
      <div className="battle-scout">
        <h2>Battle {round + 1} of {FOES.length} <small>Scouts say: {plan.name}</small></h2>
        <div className="battle-wings">
          {foes.map((w, i) => (
            <div key={i} className="battle-foewing">
              <span>{WING[i]}</span>
              <div>{w.map((s, j) => <Portrait key={j} kind={sortOf(s).kind} side="foe" size={GIANTS.has(sortOf(s).kind) ? 52 : 34} steered />)}</div>
            </div>
          ))}
        </div>
        <p>{plan.note}</p>
      </div>
      <h2>Your three wings <small>Army {used} of {limit}</small></h2>
      <div className="battle-wings">
        {army.map((w, i) => (
          <div key={i} className={`battle-wing ${wing === i ? 'is-on' : ''}`} onClick={() => setWing(i)}>
            <button type="button" className="battle-wing-name" onClick={() => setWing(i)}>{WING[i]}</button>
            <div className="battle-wing-men">
              {w.map((v, j) => (
                <button key={j} type="button" className="battle-man" aria-label={`Send ${sortOf(v.sort).name} home`} onClick={(e) => { e.stopPropagation(); setWing(i); change(i, w.filter((_, k) => k !== j)); }}>
                  <Portrait kind={sortOf(v.sort).kind} side="us" size={GIANTS.has(sortOf(v.sort).kind) ? 50 : 38} />
                  {v.hp < sortOf(v.sort).hp && <i style={{ width: `${(v.hp / sortOf(v.sort).hp) * 34}px` }} />}
                </button>
              ))}
            </div>
            <button type="button" className="battle-first" onClick={(e) => { e.stopPropagation(); setWing(i); setOrders(orders.map((o, k) => (k === i ? KEYS[(KEYS.indexOf(o) + 1) % 3] : o)) as [Order, Order, Order]); }}>
              <small>First order</small>{ORDER[orders[i]].name}
            </button>
          </div>
        ))}
      </div>
      <p className="battle-hint is-light">Tap below to add to the {WING[wing].toLowerCase()} wing. Tap someone in a wing to send them home.</p>
      <div className="battle-roster">
        {YOURS.map((s) => {
          const ok = used + cost(s) <= limit && army[wing].length < 6;
          return (
            <button key={s} type="button" className={`battle-recruit ${ok ? '' : 'is-off'}`} disabled={!ok} onClick={() => change(wing, [...army[wing], fresh(s)])}>
              <Portrait kind={sortOf(s).kind} side="us" size={50} />
              <span><b>{sortOf(s).name}</b><small>{sortOf(s).note}</small></span>
              <em>{cost(s)}</em>
            </button>
          );
        })}
      </div>
      <div className="battle-foot">
        <button type="button" className="battle-go" disabled={!used} onClick={onGo}>Start the battle</button>
      </div>
    </section>
  );
}

function Fight({ make, round, onWon, onRestart }: { make(): War; round: number; onWon(a: Army): void; onRestart(): void }) {
  const war = useRef<War>(null as unknown as War);
  war.current ??= make();
  const fx = useRef(new Fx()).current;
  const [, draw] = useState(0);
  const [speed, setSpeed] = useState(round ? 1 : 0);
  const [begun, setBegun] = useState(round > 0);
  const [wing, setWing] = useState(0);
  const [news, setNews] = useState('Give an order to a wing, or tap an enemy to mark it.');
  const pace = useRef(speed);
  pace.current = speed;
  const w = war.current;

  useEffect(() => {
    let last = performance.now();
    let owed = 0;
    let raf = requestAnimationFrame(function loop(ms) {
      raf = requestAnimationFrame(loop);
      owed += fx.holding ? 0 : Math.min(100, ms - last) * pace.current;
      last = ms;
      let any = false;
      while (owed >= 100 && !war.current.over) {
        owed -= 100;
        any = true;
        for (const e of tick(war.current, 0.1)) {
          if (e.t === 'hit') {
            fx.strike(e.id);
            const ms2 = e.fx === 'none' ? 90 : e.fx === 'silk' ? 60 : fx.shoot(e.from, e.to, e.fx, 380);
            fx.burst(e.to, e.fx === 'fire' ? '#ff8a3c' : '#ffb35c', e.big ? 1.3 : 0.6, ms2);
            if (e.big) fx.text(e.to, `-${Math.round(e.n)}`, '#ffd9c0', ms2, 1.2);
            if (e.giant) fx.ring(e.from, 1.2, 'rgba(255,224,138,.8)'), fx.quake(0.22);
          } else if (e.t === 'dead') {
            fx.dust(e.at, e.giant ? 2 : 1);
            if (e.giant) {
              fx.quake(1.4);
              if (e.side === 'foe') fx.silk(e.at);
              fx.moment(e.at, `${e.side === 'foe' ? 'Their' : 'Your'} ${e.name} falls`, '', true);
              setNews(`${e.side === 'foe' ? 'Their' : 'Your'} ${e.name} is down.`);
            }
          } else if (e.t === 'free') {
            fx.silk(e.at);
            fx.ring(e.at, 2.6, '#fff3d6');
            fx.moment(e.at, 'Set free', `The ${e.name} fights for you now`, true);
            fx.quake(0.6);
            setNews(`The silk is cut. The ${e.name} fights for you now.`);
          } else if (e.t === 'order') setNews(`Their ${WING[e.wing].toLowerCase()} wing: ${ORDER[e.order].name.toLowerCase()}`);
          else if (e.t === 'step') fx.dust(e.at, 0.5);
        }
      }
      if (any) draw((n) => n + 1);
    });
    return () => cancelAnimationFrame(raf);
  }, [fx]);

  const mine = w.men.filter((m) => m.side === 'us');
  // A wing that is gone hands over to one that still stands.
  useEffect(() => {
    if (mine.length && !mine.some((m) => m.wing === wing)) setWing(mine[0].wing);
  });
  const inWing = mine.filter((m) => m.wing === wing);
  const scene: Scene = {
    land: w.land,
    actors: w.men.map((m): Actor => ({
      id: m.id, kind: sortOf(m.sort).kind as Kind, side: m.side, at: m.at, face: m.face, hp: m.hp / m.max, steered: m.side === 'foe' && GIANTS.has(sortOf(m.sort).kind),
      picked: m.side === 'us' && m.wing === wing, pace: sortOf(m.sort).step * 0.9, tag: w.mark?.id === m.id ? 'Marked' : undefined,
    })),
    tints: [
      ...w.men.filter((m) => w.mark?.id === m.id).map((m): Tint => ({ at: m.at, line: '#ffe08a', fill: 'rgba(255,224,138,.25)' })),
      ...mine.filter((m) => w.orders.us[m.wing] === 'hold').map((m): Tint => ({ at: m.at, line: 'rgba(56,182,165,.7)' })),
      ...w.men.filter((m) => m.side === 'foe' && w.orders.foe[m.wing] === 'hold').map((m): Tint => ({ at: m.at, line: 'rgba(214,67,47,.6)' })),
    ],
    trails: [] as Trail[],
  };
  const share = (side: 'us' | 'foe') => Math.min(1,  strength(w.men, side) / w.start[side]);
  const give = (o: Order) => {
    if (!signal(w, wing, o)) return;
    const c = inWing[0];
    if (c) fx.ring(c.at, 2, '#8bffe0'), fx.text(c.at, ORDER[o].name, '#b8f0d8', 0, 1.8);
    draw((n) => n + 1);
  };
  const tap = (h: Hex) => {
    const m = w.men.find((x) => hexKey(x.at) === hexKey(h));
    if (!m) return;
    if (m.side === 'us') return setWing(m.wing);
    if (markFoe(w, m.id)) fx.ring(m.at, 1.6, '#ffe08a'), setNews(`Marked: the ${sortOf(m.sort).name}. Everyone goes for it, at 1.3x.`);
    draw((n) => n + 1);
  };
  const won = w.over === 'won';
  return (
    <div className="battle-field">
      <div className="battle-stage">
        <Stage scene={scene} fx={fx} onTap={tap} speed={Math.max(0.5, speed)} />
        <div className="battle-tug" aria-label="Strength left">
          <span>You</span>
          <i><em style={{ width: `${share('us') * 100}%` }} /><u style={{ left: `${BREAK * 100}%` }} /></i>
          <i className="is-foe"><em style={{ width: `${share('foe') * 100}%` }} /><u style={{ right: `${BREAK * 100}%` }} /></i>
          <span>Them</span>
        </div>
        {begun ? (
          <div className="battle-news" key={news}>{news}</div>
        ) : (
          <div className="battle-brief is-tap">
            <h1>They fight by themselves</h1>
            <p>You give the orders: tap a wing, then an order. Each one uses a signal, and signals come back. Tap an enemy to make everyone go for it.</p>
            <p>A side runs when its bar drops to the white line.</p>
            <button type="button" className="battle-go" onClick={() => { setBegun(true); setSpeed(1); }}>Begin</button>
          </div>
        )}
      </div>
      <div className="battle-panel">
        <div className="battle-signals">
          <span>Signals</span>
          {Array.from({ length: w.maxSignals }, (_, i) => (
            <i key={i} className={i < w.signals ? 'is-full' : ''}>{i === w.signals && <em style={{ height: `${(1 - w.signalIn / SIGNAL_EVERY) * 100}%` }} />}</i>
          ))}
          <button
            type="button"
            className={`battle-horn ${w.horn ? 'is-on' : ''}`}
            disabled={w.horn !== null}
            onClick={() => {
              if (!blowHorn(w)) return;
              for (const m of mine) fx.ring(m.at, 1.3, '#ffe08a');
              fx.quake(0.6);
              setNews('The horn! Your side moves and strikes at 2x.');
            }}
          >
            {w.horn === null ? 'Horn 2x' : w.horn > 0 ? `${Math.ceil(w.horn)} of ${HORN} s` : 'Horn used'}
          </button>
          <div className="battle-speeds">
            {([[0, '❚❚'], [1, '1x'], [2, '2x']] as const).map(([v, name]) => (
              <button key={v} type="button" className={speed === v ? 'is-on' : ''} aria-label={v ? `Speed ${name}` : 'Pause'} onClick={() => { setSpeed(v); setBegun(true); }}>{name}</button>
            ))}
          </div>
        </div>
        <div className="battle-wings">
          {WING.map((name, i) => {
            const men = mine.filter((m) => m.wing === i);
            const hp = men.reduce((s, m) => s + m.hp, 0);
            const max = men.reduce((s, m) => s + m.max, 0);
            return (
              <button key={name} type="button" className={`battle-wingcard ${wing === i ? 'is-on' : ''} ${men.length ? '' : 'is-off'}`} onClick={() => setWing(i)}>
                <b>{name}</b>
                <span>{men.length ? ORDER[w.orders.us[i]].name : 'Gone'}</span>
                <i><em style={{ width: `${max ? (hp / max) * 100 : 0}%` }} /></i>
                <span className="battle-tiny">{men.slice(0, 5).map((m) => <Portrait key={m.id} kind={sortOf(m.sort).kind} side="us" size={22} />)}</span>
              </button>
            );
          })}
        </div>
        <div className="battle-orders">
          {KEYS.map((o) => {
            const off = w.signals < 1 || !inWing.length || w.orders.us[wing] === o;
            return (
              <button key={o} type="button" className={w.orders.us[wing] === o ? 'is-now' : off ? 'is-off' : ''} disabled={off} onClick={() => give(o)}>
                <b>{ORDER[o].name}</b>
                <small>{ORDER[o].note}</small>
              </button>
            );
          })}
        </div>
      </div>
      {w.over && (
        <div className="battle-end">
          <div>
            <h1>{won ? 'They run for it' : 'Your line breaks'}</h1>
            <ul>
              <li><span>Battle</span><b>{round + 1} of {FOES.length}</b></li>
              <li><span>Seconds</span><b>{Math.round(w.time)}</b></li>
              <li><span>Your strength left</span><b>{Math.round(share('us') * 100)}%</b></li>
              <li><span>Their strength left</span><b>{Math.round(share('foe') * 100)}%</b></li>
            </ul>
            {won && round < FOES.length - 1 ? (
              <button type="button" className="battle-go" onClick={() => onWon([0, 1, 2].map((i) => mine.filter((m) => m.wing === i).map((m) => ({ sort: m.sort, freed: m.freed, hp: Math.min(m.max, m.hp + m.max / 3) }))) as Army)}>
                On to battle {round + 2}
              </button>
            ) : (
              <>
                <p>{won ? 'All three battles won. The land is yours.' : 'Everyone falls back to camp, which holds.'}</p>
                <button type="button" className="battle-go" onClick={onRestart}>New campaign</button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
