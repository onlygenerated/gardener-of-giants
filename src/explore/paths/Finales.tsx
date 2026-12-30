import { useState, type ReactNode } from 'react';
import { EngineArt, Face, Giant } from './art';
import { Hearts, Meter } from './bits';
import {
  LIMIT, MOVES, RIDER, STAGES, blow, climbStep, climbTo, danger, reinStep, reinSwap, siegeStep, startClimb, startRein, startSiege, volley, type Aim, type Climb,
} from './finals';
import { useValley } from './valleys';
import type { Game } from './roads';

type Done = (won: boolean) => void;

export function Scene({ children, dusk }: { children: ReactNode; dusk?: boolean }) {
  const v = useValley();
  const id = `paths-sky-${v.air}${dusk ? '-dusk' : ''}`;
  return (
    <svg className="paths-scene" viewBox="22 0 356 230" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={v.sky[0]} /><stop offset=".65" stopColor={dusk ? '#e9b98a' : v.sky[1]} /><stop offset="1" stopColor={v.sky[1]} />
        </linearGradient>
      </defs>
      <rect x="-900" y="-900" width="2200" height="1130" fill={`url(#${id})`} />
      <circle cx="352" cy="28" r="20" fill="#fff3cd" opacity=".9" />
      <g className="paths-clouds" fill="#fffaf0" opacity=".55"><path d="M40 -30 q8 -16 26 -10 q14 -14 28 2 q16 -2 16 8Z" /><path d="M230 -95 q10 -18 30 -10 q16 -14 32 4 q18 -2 16 6Z" /><path d="M120 -175 q8 -14 24 -8 q12 -12 24 2 q14 0 12 6Z" /></g>
      <path d="M-900 150 L-400 150 Q-200 100 -60 132 T160 122 T330 128 T560 118 T800 140 H1300 V230 H-900Z" fill={v.hills[0]} />
      <path d="M-900 172 L-400 172 Q-150 140 40 164 T300 154 T800 166 H1300 V230 H-900Z" fill={v.hills[1]} />
      <path d="M-900 196 L-400 196 Q-100 184 200 194 T800 190 H1300 V232 H-900Z" fill={v.hills[2]} stroke="#2b2620" strokeWidth="1.2" />
      <path d="M20 214 q5 -8 2 -13 M26 214 q0 -7 5 -10 M352 220 q4 -9 1 -14 M358 220 q1 -7 6 -9 M196 224 q4 -7 1 -11" stroke="#6b7a43" strokeWidth="2" fill="none" strokeLinecap="round" />
      {children}
    </svg>
  );
}

function Hit({ n, x, y, id }: { n: number; x: number; y: number; id: number }) {
  if (!n) return null;
  return (
    <g key={id} className="paths-hit" style={{ transformOrigin: `${x}px ${y}px` }}>
      <path d={`M${x} ${y - 26} l6 14 l15 -8 l-6 15 l15 6 l-16 5 l4 15 l-14 -8 l-9 13 l-3 -15 l-16 2 l10 -12 l-12 -10 l16 -1Z`} fill="#f2c14e" stroke="#a8432a" strokeWidth="2" />
      <text x={x} y={y + 7} className="paths-hit-n">{n}</text>
    </g>
  );
}

const PERCH = [[92, 196], [218, 128], [212, 60], [116, 62]];

export function ClimbFinale({ game, done }: { game: Game; done: Done }) {
  const [c, set] = useState<Climb>(() => startClimb(game));
  const act = (a: 'climb' | 'strike' | 'hold') => set(climbStep(c, a));
  const [x, y] = PERCH[c.stage];
  const to = climbTo(c);
  const risk = (a: 'climb' | 'strike' | 'hold') => danger(c, a);
  const button = (a: 'climb' | 'strike' | 'hold', name: string, gives: string, off?: boolean) => (
    <button type="button" className="paths-act" disabled={off} onClick={() => act(a)}>
      <span>{name}</span><small>{gives}</small>{risk(a) && !off && <small className="is-bad">{risk(a)}</small>}
    </button>
  );
  return (
    <div className="paths-final">
      <div className={`paths-stage${c.hurt ? ' is-shaken' : ''}`} key={c.round % 2}>
        <Scene dusk>
          <g transform="translate(66 22)"><Giant glow={c.now === 'stomp' ? 'legs' : undefined} /></g>
          <g className="paths-climber" style={{ transform: `translate(${x}px, ${y}px)` }}>
            {game.people.slice(0, 3).map((p, i) => <g key={p} transform={`translate(${(i - 1) * 21} ${i % 2 ? -3 : 2})`}><rect x="-11" y="-11" width="22" height="22" rx="6" fill="#fff8ea" stroke="#2b2620" strokeWidth="1.6" /><Face who={p} in={{ x: -10, y: -10, size: 20 }} /></g>)}
          </g>
          <Hit n={c.hit} x={150} y={84} id={c.round} />
        </Scene>
        <div className="paths-telegraph"><div><small>It is about to</small><b>{MOVES[c.now].name}</b><small>{MOVES[c.now].line}</small></div><div><small>Then</small><b>{MOVES[c.next].name}</b></div></div>
      </div>
      <div className="paths-desk">
        <p className="paths-said">{c.last}</p>
        <Meter icon="silk" name="Harness" have={c.harness} need={c.maxHarness} tone="bad" />
        <div className="paths-line"><span className="paths-line-icon" /><span className="paths-line-name">Hearts</span><Hearts n={Math.max(0, c.hearts)} max={c.maxHearts} /></div>
        <Meter icon="day" name="Turns left" have={c.rounds - c.round + 1} need={c.rounds} tone="warm" />
        <div className="paths-steps">{STAGES.map((s, i) => <span key={s.name} className={i === c.stage ? 'is-here' : ''}>{s.name}<b>{s.mult}x</b></span>)}</div>
        {c.over ? <Over won={c.over === 'won'} text={c.over === 'won' ? 'The last strand parts. It stops, sways, and comes down like a hill.' : 'You are thrown clear. It walks on.'} done={done} />
          : <div className="paths-acts">{button('strike', 'Strike', `${blow(c)} damage`)}{button('climb', 'Climb', c.stage === 3 ? 'At the top' : to > c.stage ? `To its ${STAGES[to].name.toLowerCase()}` : 'Halfway', c.stage === 3)}{button('hold', 'Hold on', 'Safe. Next strike 2x')}</div>}
      </div>
    </div>
  );
}

const arrow = (n: number) => (n === 0 ? '0' : n < 0 ? `\u2190 ${-n}` : `${n} \u2192`);

export function ReinFinale({ game, done }: { game: Game; done: Done }) {
  const [c, set] = useState(() => startRein(game));
  const pct = (n: number) => `${((Math.max(-LIMIT, Math.min(LIMIT, n)) + LIMIT) / (LIMIT * 2)) * 100}%`;
  return (
    <div className="paths-final">
      <div className={`paths-stage${c.mood === 'snap' ? ' is-shaken' : ''}`} key={c.step % 2}>
        <Scene>
          <g style={{ transform: `rotate(${c.tension * 0.8}deg)`, transformOrigin: '220px 200px', transition: 'transform .5s' }}>
            <g transform="translate(110 26)"><Giant rider={false} silk={false} calm={c.mood === 'calm'} /></g>
            <path d={`M152 72 Q${100 + c.tension * 5} ${150 - Math.abs(c.tension) * 9} 72 176`} stroke="#fffdf0" strokeWidth={1.5 + c.strands * 0.7} fill="none" />
          </g>
          <g transform="translate(38 160)">{game.people.slice(0, 2).map((p, i) => <Face key={p} who={p} in={{ x: i * 30 - 12, y: i * 4, size: 34 }} />)}</g>
          {c.mood === 'calm' && <g className="paths-hearting" key={c.step}><path d="M140 60 q-9 -7 -8 -12 q4 -7 8 0 q5 -7 9 0 q1 6 -9 12Z" fill="#d2653a" stroke="#2b2620" strokeWidth="1.4" /></g>}
        </Scene>
        <div className="paths-telegraph"><div><small>It leans</small><b>{arrow(c.leans[0])}</b></div><div><small>Then</small><b>{arrow(c.leans[1])}</b></div><div><small>Then</small><b>{arrow(c.leans[2])}</b></div></div>
      </div>
      <div className="paths-desk">
        <p className="paths-said">{c.last}</p>
        <div className="paths-tension" aria-label={`Tension ${c.tension}`}>
          <i className="is-calm" /><span className="paths-ghost" style={{ left: pct(c.tension + c.leans[0]) }} /><span className="paths-needle" style={{ left: pct(c.tension) }} />
          <small>Snaps</small><small>Calm</small><small>Snaps</small>
        </div>
        <Meter icon="trust" name="Calm" have={Math.min(c.need, c.calm)} need={c.need} />
        <Meter icon="silk" name="Strands" have={c.strands} need={c.maxStrands} tone="warm" />
        <Meter icon="day" name="Turns left" have={c.steps - c.step + 1} need={c.steps} tone="warm" />
        {c.over ? <Over won={c.over === 'won'} text={c.over === 'won' ? 'It lowers its head to the ground beside you, and waits.' : 'The rein hangs loose. It walks on.'} done={done} />
          : <>
            <div className="paths-hand">
              {c.hand.map((n, i) => {
                const t = c.tension + c.leans[0] + n;
                return <button key={i} type="button" onClick={() => set(reinStep(c, i))}><b>{arrow(n)}</b><small className={Math.abs(t) > LIMIT ? 'is-bad' : Math.abs(t) <= 1 ? 'is-good' : ''}>{Math.abs(t) > LIMIT ? 'Snaps' : Math.abs(t) <= 1 ? 'Calm' : `At ${arrow(t)}`}</small></button>;
              })}
            </div>
            <div className="paths-acts is-two">
              <button type="button" onClick={() => set(reinStep(c, null))}>Give slack</button>
              <button type="button" disabled={!c.swaps} onClick={() => set(reinSwap(c))}>New pulls, {c.swaps} left</button>
            </div>
            <p className="paths-hint">Its lean and your pull add up. Three calm in a row count double.</p>
          </>}
      </div>
    </div>
  );
}

export function SiegeFinale({ game, done }: { game: Game; done: Done }) {
  const [s, set] = useState(() => startSiege(game));
  const ready = s.guns.filter((g) => !g.wait).length;
  const near = (10 - s.far) / 10;
  const scale = 0.5 + near * 0.55;
  const aim = (a: Aim, name: string, note: string) => (
    <button type="button" className="paths-act" disabled={!ready} onClick={() => set(siegeStep(s, a))}><span>{name}</span><small>{volley(s, a)} damage</small><small>{note}</small></button>
  );
  return (
    <div className="paths-final">
      <div className="paths-stage">
        <Scene dusk>
          <g style={{ transform: `translate(${205 - near * 95}px, ${100 - near * 74}px) scale(${scale})`, transition: 'transform .7s' }}>
            <Giant crack={s.shell <= 0} kneel={s.kneel > 0} walking={!s.stuck && !s.kneel} />
            {s.stuck > 0 && <path d="M54 172 Q135 192 236 170 M54 164 Q135 184 236 162" stroke="#fffdf0" strokeWidth="3.5" fill="none" />}
          </g>
          {s.hit > 0 && <g key={s.turn}><path className="paths-shot" d="M46 196 Q130 40 236 110" /><Hit n={s.hit} x={236 - near * 30} y={110} id={s.turn} /></g>}
        </Scene>
        <div className="paths-telegraph"><div><small>Its rider</small><b>{RIDER[s.now].name}</b><small>{RIDER[s.now].line}</small></div><div><small>Then</small><b>{RIDER[s.next].name}</b></div></div>
        <div className="paths-engines">{s.guns.map((g, i) => <div key={i}><EngineArt kind={g.kind} loaded={!g.wait} /><small>{g.wait ? `Ready in ${g.wait}` : 'Loaded'}</small></div>)}</div>
      </div>
      <div className="paths-desk">
        <p className="paths-said">{s.last}</p>
        <Meter icon="silk" name="Harness" have={s.harness} need={s.maxHarness} tone="bad" />
        <Meter icon="giant" name="Shell" have={s.shell} need={s.maxShell} tone="bad" text={s.shell ? undefined : 'Open'} />
        <Meter icon="strength" name="Legs" have={s.legs} need={s.maxLegs} tone="bad" text={s.kneel ? 'Kneeling' : undefined} />
        <Meter icon="day" name="Steps to camp" have={s.far} need={10} tone="warm" />
        {s.over ? <Over won={s.over === 'won'} text={s.over === 'won' ? 'The harness bursts. It folds its legs, one at a time, and does not get up.' : 'It steps over the engines as if they were twigs.'} done={done} />
          : <>
            <div className="paths-acts">{aim('legs', 'Legs', 'Breaks: it kneels, 1.5x')}{aim('shell', 'Shell', 'Opens: harness 1.5x')}{aim('harness', 'Harness', s.shell ? 'Shell in the way, 0.3x' : RIDER[s.now].mult === 1 ? 'Wide open' : `Wide open, ${RIDER[s.now].mult}x`)}</div>
            <div className="paths-acts is-two">
              <button type="button" onClick={() => set(siegeStep(s, 'wait'))}>Hold fire</button>
              <button type="button" disabled={!s.snares || s.stuck > 0} onClick={() => set(siegeStep(s, 'snare'))}>Spring a snare, {s.snares} left</button>
            </div>
            <p className="paths-hint">The closer it is, the harder every shot hits.</p>
          </>}
      </div>
    </div>
  );
}

function Over({ won, text, done }: { won: boolean; text: string; done: Done }) {
  return <div className="paths-over"><p>{text}</p><button type="button" onClick={() => done(won)}>{won ? 'What comes next' : 'Go on'}</button></div>;
}
