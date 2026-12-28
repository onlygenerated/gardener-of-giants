// Approach A on screen: the board, the two people, and what the giant's next step will do.
import { useEffect, useMemo, useRef, useState } from 'react';
import { hexToPixel } from '../../hex/hex';
import { PALETTES, blob, figure, fret, hexPath, line, poly, strider } from './art';
import {
  FINDS, PLACES, STATS, TUNE, foresee, heroes, held, play, reach, start, strapped, targets, tile, toHex, unitAt,
  type HeroKind, type Order, type Shown, type State, type Unit,
} from './inside';
import { sounds } from './sound';
import { COLS, ROOMS, ROWS } from './rooms';
import { CALM, Card, March, Pick, Pips, useCanvas } from './shared';

const LEANS = ['down and right', 'straight down', 'down and left', 'up and left', 'straight up', 'up and right'];
const angleOf = (dir: number) => 30 + dir * 60;

/** ?room=2, 3 or 4 starts further in, for testing one room. */
const FROM = Math.max(0, Math.min(3, Number(new URLSearchParams(window.location.search).get('room') ?? 1) - 1 || 0));

interface Look {
  pos: Map<number, { x: number; y: number; face: number; flash: number }>;
  pops: { x: number; y: number; text: string; age: number; bad: boolean }[];
  shots: { from: [number, number]; to: [number, number]; age: number; kind: string }[];
  dust: { x: number; y: number; vx: number; vy: number; age: number; color: string }[];
  tilt: number;
  tiltTo: number;
  shake: number;
  off: number;
  /** The view from outside while the giant takes a step. `age` in seconds; the foot lands at 0.56. */
  cut: { age: number; steps: number } | null;
}

export function Inside() {
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const [crew, setCrew] = useState<HeroKind[] | null>(null);
  const [picked, setPicked] = useState<HeroKind[]>(['warden', 'hunter']);
  if (crew) return <Board seed={seed} crew={crew} />;
  const toggle = (k: HeroKind) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k].slice(-2)));
  return (
    <div className="living-stage living-intro">
      <Card
        title="The giant is walking"
        actions={
          <button type="button" className="living-go" disabled={picked.length !== 2} onClick={() => setCrew(picked)}>
            Climb in
          </button>
        }
      >
        <p>A colonizer steers it with stolen Spindling silk, straight at your places. Go in at the shin, get to the reins, and beat the driver.</p>
        <ul className="living-rules">
          <li>Every {TUNE.turnsPerStep} turns it takes a step, and everything loose slides up to {TUNE.slide} hexes.</li>
          <li>Being thrown into something hurts. Standing against it already does not.</li>
          <li>You see where everyone will land before it happens. Use it on them.</li>
        </ul>
        <h3>Pick two people</h3>
        <div className="living-crew">
          {(['warden', 'hunter', 'roper'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={picked.includes(k)} onClick={() => toggle(k)}>
              <Portrait kind={k} />
              <b>{STATS[k].name}</b>
              <small>{STATS[k].about}</small>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Portrait({ kind }: { kind: HeroKind }) {
  const ref = useCanvas((g, w, h, _dt, time) => {
    g.clearRect(0, 0, w, h);
    g.translate(w / 2, h - 3);
    g.scale(h / 2.15, h / 2.15);
    figure(g, kind, time);
  });
  return (
    <span className="living-portrait">
      <canvas ref={ref} />
    </span>
  );
}

function Board({ seed, crew }: { seed: number; crew: HeroKind[] }) {
  const [state, setState] = useState<State>(() => start(seed, crew, FROM));
  const [picked, setPicked] = useState(() => state.units.find((u) => u.hero)!.id);
  const [past, setPast] = useState<State[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(ROOMS[state.plan]!.line);
  /** The turn whose note is news, so the first room's guide does not talk over it. */
  const [coached, setCoached] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(ROOMS[state.plan]!.name);
  const [end, setEnd] = useState<'free' | 'ride' | null>(null);
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).livingInside = { state, busy, at: (c: number, r: number) => xy(c, r) };
  const queue = useRef<Shown[]>([]);
  const wait = useRef(0);
  const shown = useRef(state);
  const goal = useRef(state);
  const look = useRef<Look>({ pos: new Map(), pops: [], shots: [], dust: [], tilt: 0, tiltTo: 0, shake: 0, off: 0, cut: null });
  const view = useRef({ size: 0, x: 0, y: 0 });
  /** Close up: the board is taller than the screen, follows the picked person, and can be dragged. */
  const [close, setClose] = useState<boolean | null>(null);
  const [tight, setTight] = useState(false);
  const pan = useRef({ y: 0, held: null as null | { x: number; y: number; from: number; moved: boolean } });

  useEffect(() => {
    const timer = setTimeout(() => setTitle(null), 1700);
    return () => clearTimeout(timer);
  }, [title]);

  const hero = state.units.find((u) => u.id === picked && u.hero && !u.out && u.health > 0) ?? heroes(state).find((h) => !h.out && h.health > 0);
  const live = state.phase === 'play' && !busy && !state.offer.length;
  const spots = useMemo(() => (live && hero && !hero.moved ? reach(state, hero) : null), [state, hero, live]);
  const marks = useMemo(() => (live && hero ? targets(state, hero) : []), [state, hero, live]);
  // Nothing in a turn is rolled, so the price of ending it now can be told in advance.
  const price = useMemo(() => {
    if (!live) return null;
    const ends = play(state, { do: 'end' }).at(-1)!.state;
    return new Map(heroes(state).map((h) => [h.id, !ends.offer.length ? h.health - (heroes(ends).find((x) => x.id === h.id)?.health ?? 0) : 0]));
  }, [state, live]);
  const omen = useMemo(() => (live && state.toStep === 1 ? foresee(state) : null), [state, live]);

  const order = (o: Order) => {
    if (busy) return;
    const tape = play(state, o);
    if (!tape.length) return;
    setInfo(null);
    const to = tape[tape.length - 1]!.state;
    setPast(o.do === 'end' || o.do === 'take' || to.room !== state.room || to.phase !== 'play' ? [] : [...past, state]);
    goal.current = to;
    queue.current = tape;
    wait.current = 0;
    setBusy(true);
  };

  const finish = () => {
    const to = goal.current;
    setBusy(false);
    setState(to);
    const now = heroes(to).find((h) => h.id === picked);
    if (!now || now.out || now.health <= 0 || (now.moved && now.acted)) {
      const other = heroes(to).find((h) => h.id !== picked && !h.out && h.health > 0 && !(h.moved && h.acted));
      if (other) setPicked(other.id);
    }
  };

  const xy = (c: number, r: number) => {
    const p = hexToPixel(toHex(c, r), view.current.size);
    return { x: view.current.x + p.x, y: view.current.y + p.y };
  };

  const playEvent = ({ ev, state: at }: Shown) => {
    const L = look.current;
    const before = shown.current;
    shown.current = at;
    wait.current = ev.ms / 1000;
    if (ev.type === 'lift') {
      L.cut = { age: 0, steps: at.steps };
      sounds.lift();
    } else if (ev.type === 'step') {
      sounds.stomp();
      const side = Math.cos((angleOf(ev.lean) * Math.PI) / 180);
      L.tilt = side * 0.13;
      L.shake = 1.35;
      for (let i = 0; i < 46; i++) L.dust.push({ x: Math.random() * 9 * 1.5, y: Math.random() * 17, vx: side * 5 + Math.random() - 0.5, vy: 1 + Math.random() * 5, age: Math.random() * 0.3, color: i % 3 ? '' : '#5b432b' });
      setState((s) => ({ ...s, steps: at.steps, toStep: at.toStep, leans: at.leans, lost: at.lost }));
    } else if (ev.type === 'hurt') {
      sounds.hit();
      const p = hexToPixel(toHex(ev.c, ev.r), 1);
      L.pops.push({ x: p.x, y: p.y, text: `-${ev.amount}`, age: 0, bad: !!at.units.find((u) => u.id === ev.id)?.hero });
      const pos = L.pos.get(ev.id);
      if (pos) pos.flash = 1;
      L.shake = Math.max(L.shake, 0.25);
      for (let i = 0; i < 7; i++) L.dust.push({ x: p.x, y: p.y - 0.5, vx: (Math.random() - 0.5) * 6, vy: -Math.random() * 4, age: 0.3, color: '#fff0b8' });
    } else if (ev.type === 'fall') {
      sounds.fall();
      const p = hexToPixel(toHex(ev.c, ev.r), 1);
      L.pops.push({ x: p.x, y: p.y, text: 'Falls', age: 0, bad: false });
    } else if (ev.type === 'shot') L.shots.push({ from: ev.from, to: ev.to, age: 0, kind: ev.kind });
    else if (ev.type === 'say') {
      setNote(ev.text);
      setCoached(state.turn);
      if (ev.ms > 600) sounds.good();
    }
    else if (ev.type === 'place') {
      setNote(`${ev.name} is trampled.`);
      setTitle(`${ev.name} is trampled`);
      L.shake = 1.4;
      sounds.stomp(1.2);
      setState((s) => ({ ...s, lost: at.lost }));
    } else if (ev.type === 'room') {
      setTitle(ROOMS[at.plan]!.name);
      setNote(ROOMS[at.plan]!.line);
      L.pos.clear();
      L.off = at.off;
    }
    if (ev.type === 'slide' && before === at) wait.current = 0;
  };

  const canvas = useCanvas((g, w, h, dt, time) => {
    // Events play one at a time.
    if (busy) {
      wait.current -= dt;
      let guard = 0;
      while (wait.current <= 0 && guard++ < 50) {
        const nextUp = queue.current.shift();
        if (!nextUp) {
          finish();
          break;
        }
        playEvent(nextUp);
      }
    }
    const s = busy ? shown.current : state;
    const L = look.current;
    const fit = Math.min(w / 14.1, h / 19.1, 58);
    const big = Math.min(w / 14.1, 26);
    const small = fit < 21 && big > fit * 1.12;
    if (tight !== small) setTight(small);
    // Zoomed in while choosing, zoomed out while the giant steps, so nobody is thrown out of sight.
    const near = small && close !== false;
    const want = near && !(busy && queue.current.some((x) => x.ev.type === 'slide' || x.ev.type === 'step' || x.ev.type === 'lift')) ? big : fit;
    const V = view.current;
    const k = V.size === 0 ? 1 : 1 - Math.exp(-dt * 9);
    const size = V.size + (want - V.size) * k;
    const lead = s.units.find((u) => u.id === picked && !u.out && u.health > 0) ?? heroes(s).find((u) => !u.out && u.health > 0);
    const over = Math.max(0, 19.1 * size - h);
    let y = (h - 19.1 * size) / 2;
    if (over > 0) {
      const base = Math.max(-over, Math.min(0, h * 0.5 - (lead ? Math.sqrt(3) * (lead.r + (lead.c & 1) / 2) + 1.75 : 9) * size));
      pan.current.y = Math.max(-over - base, Math.min(-base, pan.current.y));
      y = base + pan.current.y;
    }
    const top = y + size * 1.75;
    view.current = { size, x: (w - 14 * size) / 2 + size, y: V.size === 0 || pan.current.held ? top : V.y + (top - V.y) * k };
    drawBoard(g, w, h, dt, time, s, L, view.current, {
      spots: busy ? null : spots,
      marks: busy ? [] : marks,
      omen: busy ? null : omen,
      picked: busy ? -1 : (hero?.id ?? -1),
      live,
    });
  });

  const drag = (e: React.PointerEvent) => {
    const from = pan.current.held;
    if (!from) return;
    if (Math.abs(e.clientY - from.y) > 9) from.moved = true;
    if (from.moved && tight) pan.current.y = from.from + e.clientY - from.y;
  };
  const tap = (e: React.PointerEvent) => {
    const from = pan.current.held;
    pan.current.held = null;
    if (!live || !from || from.moved) return;
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    let best: [number, number] | null = null;
    let near = view.current.size;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const p = xy(c, r);
        const d = Math.hypot(p.x - px, p.y - py);
        if (d < near) [near, best] = [d, [c, r]];
      }
    if (!best) return setInfo(null);
    const [c, r] = best;
    const u = unitAt(state, c, r);
    if (u?.hero) {
      setPicked(u.id);
      setInfo(`${STATS[u.kind].name}. ${STATS[u.kind].about}`);
      return;
    }
    if (hero && marks.some((m) => m.c === c && m.r === r)) return order({ do: 'hit', id: hero.id, c, r });
    if (hero && spots?.get(`${c},${r}`)?.n) return order({ do: 'move', id: hero.id, c, r });
    if (u) return setInfo(`${STATS[u.kind].name}${u.kind === 'stone' ? '' : `, health ${u.health} of ${u.max}`}. ${strapped(state, u) ? 'Shielded until all three reins are cut.' : STATS[u.kind].about}`);
    const about: Record<string, string> = {
      '#': 'Solid flesh. Stand against it and a step cannot throw you that way.',
      o: 'A rib to hold. Whoever stands here stays put.',
      '~': `Bile. ${TUNE.bile} damage when thrown through it, 1 when you wade in.`,
      O: `A drop. Creatures are gone for good. Your people climb out with ${TUNE.fall} damage.`,
      N: `A nerve. Hit it and the next step comes ${TUNE.stumble} turns later.`,
      R: `A silk rein. Cut it and the driver can no longer lean the giant ${c < 4 ? 'left' : c > 4 ? 'right' : 'straight up or down'}.`,
      '+': `Moss. Gives ${TUNE.moss} health back.`,
      C: 'A Spindling in a cocoon. Cut it free and the driver has 1 less health.',
      X: 'The way on. Both of your people have to get here.',
    };
    setInfo(about[tile(state, c, r)] ?? null);
  };

  useEffect(() => {
    pan.current.y = 0;
  }, [picked, state.turn, state.room]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!live || (e.target as HTMLElement).tagName === 'BUTTON' && e.key === ' ') return;
      if (e.key === 'e' || e.key === ' ') order({ do: 'end' });
      if (e.key === 'b' && hero) order({ do: 'brace', id: hero.id });
      if (e.key === 'u' && past.length) undo();
      if (e.key === 'Tab') {
        const other = heroes(state).find((x) => x.id !== hero?.id && !x.out && x.health > 0);
        if (other) {
          e.preventDefault();
          setPicked(other.id);
        }
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const undo = () => {
    setState(past[past.length - 1]!);
    setPast(past.slice(0, -1));
    setNote('Taken back.');
  };

  const saved = PLACES.length - state.lost.length;
  const done = live && heroes(state).every((x) => x.out || x.health <= 0 || (x.moved && x.acted));

  return (
    <div className="living-play">
      <March at={state.steps} end={PLACES[PLACES.length - 1]!.step} wild={state.room / 3} places={PLACES.map((p) => ({ name: p.name, at: p.step, lost: state.lost.includes(p.name) }))}>
        <div className={state.toStep === 1 ? 'living-next is-now' : 'living-next'}>
          <svg viewBox="-12 -12 24 24" width="34" height="34" aria-hidden="true" style={{ transform: `rotate(${angleOf(state.leans[0]!)}deg)` }}>
            <path d="M-9 0H7M1 -7L8 0L1 7" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>
            <b>{state.toStep === 1 ? 'Steps after this turn' : `Steps in ${state.toStep} turns`}</b>
            <small>Throws {LEANS[state.leans[0]!]}</small>
          </span>
        </div>
      </March>
      <div className="living-stage">
        <canvas
          ref={canvas}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pan.current.held = { x: e.clientX, y: e.clientY, from: pan.current.y, moved: false };
          }}
          onPointerMove={drag}
          onPointerUp={tap}
          onPointerCancel={() => (pan.current.held = null)}
        />
        {title && <div className="living-title" key={title}>{title}</div>}
      </div>
      <div className="living-dock">
        <p className="living-note">{info ?? (coached === state.turn ? note : (coach(state, hero, marks.length > 0, omen) ?? note))}</p>
        {state.finds.length > 0 && <p className="living-owned">Carrying: {state.finds.map((f) => FINDS[f].name.toLowerCase()).join(', ')}</p>}
        <div className="living-heroes">
          {heroes(state).map((u) => (
            <button key={u.id} type="button" className="living-hero" aria-pressed={hero?.id === u.id} disabled={u.out || u.health <= 0} onClick={() => setPicked(u.id)}>
              <Portrait kind={u.kind as HeroKind} />
              <span>
                <b>{STATS[u.kind].name}</b>
                <Pips now={u.health} max={u.max} name="Health" />
                <small>{(price?.get(u.id) ?? 0) > 0 ? `Will take ${price!.get(u.id)} damage` : status(u, state)}</small>
              </span>
            </button>
          ))}
        </div>
        <div className="living-acts">
          {tight && <button type="button" onClick={() => setClose(close === false)}>{close === false ? 'Closer' : 'Wider'}</button>}
          <button type="button" disabled={!live || !past.length} onClick={undo}>Undo</button>
          <button type="button" disabled={!live || !hero || hero.acted} onClick={() => hero && order({ do: 'brace', id: hero.id })}>Brace</button>
          <button type="button" className={done ? 'living-go' : ''} disabled={!live} onClick={() => order({ do: 'end' })}>End turn</button>
        </div>
      </div>
      {state.offer.length > 0 && !busy && (
        <Pick
          title={state.room === 2 ? 'The last door' : 'Two ways on'}
          lead={state.room === 2 ? 'The driver is behind it. Take one find with you.' : 'Each has something worth taking.'}
          options={state.offer.map((o, id) => ({ id, ...FINDS[o.find], ...(state.room === 2 ? {} : { way: ROOMS[o.plan]!.name, line: ROOMS[o.plan]!.line }) }))}
          take={(way) => order({ do: 'take', way })}
        />
      )}
      {state.phase === 'over' && !busy && (
        <Card title="The giant walks on" actions={<p className="living-hint">Restart is at the top.</p>}>
          <p>{state.why}</p>
          <p>You got as far as {ROOMS[state.plan]!.name.toLowerCase()}.</p>
        </Card>
      )}
      {state.phase === 'won' && !busy && (
        <Ending saved={saved} total={PLACES.length} lost={state.lost} facts={[['Turns', state.turn], ['Steps it took', state.steps], ['Spindlings freed', state.freed]]} end={end} setEnd={setEnd} />
      )}
    </div>
  );
}

/** What to do next, for the first few turns of the first room. */
function coach(s: State, hero: Unit | undefined, canHit: boolean, omen: ReturnType<typeof foresee> | null): string | null {
  if (s.room !== 0 || s.turn > 5 || s.phase !== 'play' || !hero) return null;
  const name = STATS[hero.kind].name;
  const now = s.toStep === 1;
  if (heroes(s).every((h) => h.out || h.health <= 0 || (h.moved && h.acted))) return now ? 'End the turn, and the giant steps.' : 'Both are done. End the turn.';
  const after = omen?.state.units.find((u) => u.id === hero.id);
  if (now && after && after.c === hero.c && after.r === hero.r && !hero.acted) return `The step comes after this turn. ${name} is safe here. Dashed arrows show who gets thrown.`;
  if (!hero.moved && now) return `After this turn it steps: see the dashed arrows. Get ${name} to a rib or a wall, or press Brace.`;
  if (!hero.moved) return `Get both people to the two arrows marked Way on. Tap a pale hex to move ${name}.`;
  if (!hero.acted && canHit) return `${name} can still act. Tap anything ringed in red to hit it.`;
  if (!hero.acted && now) return `${name} can still brace, and hold on through the step.`;
  return s.toStep === 1 ? 'Ready? End the turn, and the giant steps.' : 'Nothing more to do here? End the turn.';
}

const status = (u: Unit, s: State) => (u.out ? 'Through' : u.health <= 0 ? 'Down' : u.braced ? 'Braced' : held(s, u) ? 'Held' : u.moved && u.acted ? 'Done' : u.moved ? 'Can act' : u.acted ? 'Can move' : 'Ready');

export function Ending({ saved, total, lost, facts, end, setEnd }: { saved: number; total: number; lost: string[]; facts: [string, number | string][]; end: 'free' | 'ride' | null; setEnd(e: 'free' | 'ride'): void }) {
  return (
    <Card
      title={end === 'free' ? 'It turns for the wilds' : end === 'ride' ? 'It turns where you look' : 'The giant stops'}
      actions={
        end ? <p className="living-hint">Chapter one ends here. Restart is at the top.</p> : (
          <>
            <button type="button" onClick={() => setEnd('free')}>Free the Spindlings</button>
            <button type="button" onClick={() => setEnd('ride')}>Take the reins</button>
          </>
        )
      }
    >
      {!end && <p>The driver is beaten. A dozen Spindlings are still tied into the silk, and the giant waits, shaking.</p>}
      {end === 'free' && <p>They go straight to work on the web inside it. By morning it is grazing at the edge of the valley, and nothing hunts near it. It will not fight for you.</p>}
      {end === 'ride' && <p>You have a giant. You also have their silk, the captives in it, and every colonizer in the country knowing where it is.</p>}
      <dl className="living-facts">
        <div><dt>Places saved</dt><dd>{saved} of {total}</dd></div>
        {lost.length > 0 && <div><dt>Trampled</dt><dd>{lost.join(', ')}</dd></div>}
        {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
    </Card>
  );
}

interface Marks {
  spots: ReturnType<typeof reach> | null;
  marks: ReturnType<typeof targets>;
  omen: ReturnType<typeof foresee> | null;
  picked: number;
  live: boolean;
}

function drawBoard(g: CanvasRenderingContext2D, w: number, h: number, dt: number, time: number, s: State, L: Look, v: { size: number; x: number; y: number }, m: Marks) {
  const pal = PALETTES[s.room]!;
  const ease = 1 - Math.exp(-dt * 14);
  L.tilt *= Math.exp(-dt * 2.2);
  L.shake = Math.max(0, L.shake - dt * 2.4);
  L.off += (s.off - L.off) * (1 - Math.exp(-dt * 9));
  g.fillStyle = pal.back;
  g.fillRect(0, 0, w, h);
  g.save();
  const jolt = CALM ? 0 : L.shake * L.shake * 8;
  g.translate(w / 2 + Math.sin(time * 71) * jolt + L.tilt * 90, h / 2 + Math.cos(time * 57) * jolt);
  g.rotate(L.tilt + Math.sin(time * 0.8) * 0.004);
  g.translate(-w / 2, -h / 2);
  g.translate(v.x, v.y);
  g.scale(v.size, v.size);

  const at = (c: number, r: number) => ({ x: 1.5 * c, y: Math.sqrt(3) * (r + (c & 1) / 2) });
  // Soft veins behind the room.
  for (let i = 0; i < 7; i++) curveVein(g, i, time, pal.wall);
  const strip = (c: number) => s.strips.some((x) => x.c === c);
  const cells: { c: number; r: number; x: number; y: number; t: string; edge: boolean }[] = [];
  for (let c = -1; c <= COLS; c++)
    for (let r = -1; r <= ROWS; r++) {
      if (strip(c)) continue;
      cells.push({ c, r, ...at(c, r), t: tile(s, c, r), edge: c < 0 || r < 0 || c >= COLS || r >= ROWS });
    }
  for (const st of s.strips)
    st.tiles.forEach((t, i) => {
      const r = i - 2 + L.off;
      if (r > -1.6 && r < ROWS + 0.6) cells.push({ c: st.c, r, ...at(st.c, r), t, edge: false });
    });
  cells.sort((a, b) => a.y - b.y || a.x - b.x);

  for (const k of cells) {
    if (k.t === '#') continue;
    const slidey = strip(k.c);
    hexPath(g, k.x, k.y, 1);
    g.fillStyle = k.t === 'O' ? pal.pit : (k.c * 7 + Math.round(k.r) * 5) % 3 ? pal.floor : pal.floorAlt;
    g.fill();
    if (slidey) {
      g.fillStyle = 'rgba(0,0,0,.14)';
      g.fill();
    }
    g.strokeStyle = pal.line;
    g.lineWidth = 0.035;
    g.stroke();
    if (k.t === 'O') {
      hexPath(g, k.x, k.y + 0.14, 0.78);
      g.fillStyle = 'rgba(0,0,0,.45)';
      g.fill();
      for (let i = 0; i < 5; i++) poly(g, [k.x - 0.55 + i * 0.24, k.y - 0.7, k.x - 0.4 + i * 0.24, k.y - 0.7, k.x - 0.48 + i * 0.24, k.y - 0.38], '#f3e2b8');
    }
    if (k.t === '~') {
      const wob = Math.sin(time * 2 + k.c * 2 + k.r) * 0.04;
      hexPath(g, k.x, k.y, 0.95);
      g.fillStyle = pal.bile;
      g.fill();
      blob(g, k.x - 0.2 + wob, k.y - 0.2, 0.42, 0.2, pal.bileLight);
      for (let i = 0; i < 2; i++) {
        const f = (time * 0.6 + i * 0.5 + k.c * 0.37 + k.r * 0.21) % 1;
        blob(g, k.x + 0.4 * (i ? 1 : -0.6), k.y + 0.3 - f * 0.25, 0.09 * (1 - f), 0.07 * (1 - f), '#fffbd0');
      }
    }
    if (k.t === 'X') {
      const p = 0.5 + 0.5 * Math.sin(time * 3);
      hexPath(g, k.x, k.y, 0.88);
      g.fillStyle = `rgba(255,246,190,${0.35 + p * 0.3})`;
      g.fill();
      line(g, [k.x - 0.3, k.y + 0.12, k.x, k.y - 0.2, k.x + 0.3, k.y + 0.12], '#4a3a12', 0.1);
      line(g, [k.x - 0.3, k.y + 0.4, k.x, k.y + 0.08, k.x + 0.3, k.y + 0.4], '#4a3a12', 0.1);
    }
    if (k.t === '+') for (let i = 0; i < 6; i++) blob(g, k.x + Math.cos(i) * 0.36, k.y + Math.sin(i * 1.9) * 0.24, 0.2, 0.15, i % 2 ? '#8fd06a' : '#4f9a4a');
    if (k.t === 'o') {
      for (const x of [-0.32, 0.32]) curveRib(g, k.x + x, k.y);
      line(g, [k.x - 0.36, k.y - 0.44, k.x + 0.36, k.y - 0.44], '#c9ad72', 0.1);
    }
  }

  // Where the picked person can go.
  if (m.spots) for (const p of m.spots.values()) if (p.n) {
    const k = at(p.c, p.r);
    hexPath(g, k.x, k.y, 0.84);
    g.fillStyle = 'rgba(255,250,220,.38)';
    g.fill();
    g.strokeStyle = 'rgba(255,252,235,.95)';
    g.lineWidth = 0.06;
    g.stroke();
  }
  // Which way the muscle slides next.
  for (const st of s.strips) {
    const down = s.off === 0;
    st.tiles.forEach((t, i) => {
      const r = i - 2 + s.off;
      if (r < 0 || r >= ROWS || Math.abs(L.off - s.off) > 0.05) return;
      const k = at(st.c, r);
      const f = ((time * 0.7) % 1) * 0.3 * (down ? 1 : -1);
      if (t !== '#') {
        const y = k.y + f;
        const d = down ? 0.2 : -0.2;
        line(g, [k.x - 0.26, y - d / 2, k.x, y + d / 2, k.x + 0.26, y - d / 2], 'rgba(40,25,10,.6)', 0.09);
      }
    });
  }

  // Walls, props and units stand up, so they are drawn from the back to the front.
  const stand: { y: number; draw(): void }[] = [];
  for (const k of cells) {
    if (k.t === '#') stand.push({ y: k.y, draw: () => wallHex(g, k.x, k.y, k.edge ? 0.14 : 0.42, pal, (k.c * 31 + Math.round(k.r - (strip(k.c) ? L.off : 0)) * 17 + 99) % 5 === 0, strip(k.c)) });
    if (k.t === 'N') stand.push({ y: k.y + 0.1, draw: () => nerve(g, k.x, k.y, time) });
    if (k.t === 'C') stand.push({ y: k.y + 0.1, draw: () => cocoon(g, k.x, k.y, time) });
    if (k.t === 'R') stand.push({ y: k.y + 0.1, draw: () => rein(g, k.x, k.y, time, s) });
  }
  for (const u of s.units) {
    const k = at(u.c, u.r);
    let p = L.pos.get(u.id);
    if (!p) L.pos.set(u.id, (p = { x: k.x, y: k.y, face: k.x > 6 ? -1 : 1, flash: 0 }));
    if (Math.abs(k.x - p.x) > 0.2) p.face = k.x > p.x ? 1 : -1;
    p.x += (k.x - p.x) * ease;
    p.y += (k.y - p.y) * ease;
    p.flash = Math.max(0, p.flash - dt * 3);
    if (u.out || (u.health <= 0 && p.flash <= 0)) continue;
    const pos = p;
    stand.push({
      y: pos.y + 0.12,
      draw: () => {
        g.save();
        g.translate(pos.x, pos.y + 0.32);
        const spent = u.hero && u.moved && u.acted;
        if (u.kind !== 'stone') {
          blob(g, 0, 0, 0.62, 0.3, 'rgba(0,0,0,.35)');
          g.beginPath();
          g.ellipse(0, -0.02, 0.56, 0.26, 0, 0, Math.PI * 2);
          g.fillStyle = u.hero ? '#4a3726' : '#3a1f1f';
          g.fill();
          g.strokeStyle = u.id === m.picked ? '#fff7c9' : u.hero ? '#f0b83a' : '#e2543a';
          g.lineWidth = u.id === m.picked ? 0.11 : 0.07;
          g.stroke();
        } else blob(g, 0, 0, 0.5, 0.2, 'rgba(0,0,0,.35)');
        if (pos.flash > 0.4) g.translate(Math.sin(time * 80) * 0.08, 0);
        if (spent) g.globalAlpha = 0.72;
        if (u.health <= 0) g.globalAlpha = pos.flash;
        figure(g, u.kind, time + u.id, pos.face, strapped(s, u));
        g.globalAlpha = 1;
        if (u.braced) {
          line(g, [-0.55, 0.16, -0.3, -0.06], '#fff7c9', 0.09);
          line(g, [0.55, 0.16, 0.3, -0.06], '#fff7c9', 0.09);
        }
        if (u.kind !== 'stone') {
          const wide = Math.min(1.1, u.max * 0.18);
          for (let i = 0; i < u.max; i++) {
            g.fillStyle = i < u.health ? (u.hero ? '#ffe08a' : '#ff7657') : 'rgba(0,0,0,.55)';
            g.fillRect(-wide / 2 + (i * wide) / u.max, 0.2, wide / u.max - 0.04, 0.12);
          }
        }
        g.restore();
      },
    });
  }
  stand.sort((a, b) => a.y - b.y);
  for (const x of stand) x.draw();

  for (const k of m.marks) {
    const p = at(k.c, k.r);
    const r = 0.8 + Math.sin(time * 5) * 0.04;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i + 0.35;
      g.moveTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.9);
      g.ellipse(p.x, p.y, r, r * 0.9, 0, a, a + 0.87);
    }
    g.strokeStyle = '#fff';
    g.lineWidth = 0.17;
    g.stroke();
    g.strokeStyle = '#c62f1d';
    g.lineWidth = 0.1;
    g.stroke();
  }

  // The omen: where the step throws everyone.
  if (m.omen) {
    for (const u of s.units) {
      if (u.out || u.health <= 0) continue;
      const after = m.omen.state.units.find((x) => x.id === u.id);
      const harm = m.omen.hurt.get(u.id) ?? 0;
      const fell = m.omen.fell.has(u.id);
      if (!after) continue;
      const a = at(u.c, u.r);
      const b = at(after.c, after.r);
      const moved = u.c !== after.c || u.r !== after.r;
      if (moved && !(fell && u.hero)) {
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const nx = (b.x - a.x) / len;
        const ny = (b.y - a.y) / len;
        const color = u.hero ? '#fff7c9' : '#ffb39c';
        g.setLineDash([0.18, 0.2]);
        g.lineDashOffset = -time * 0.8;
        line(g, [a.x + nx * 0.4, a.y + ny * 0.4, b.x - nx * 0.25, b.y - ny * 0.25], 'rgba(20,8,8,.75)', 0.2);
        line(g, [a.x + nx * 0.4, a.y + ny * 0.4, b.x - nx * 0.25, b.y - ny * 0.25], color, 0.1);
        g.setLineDash([]);
        poly(g, [b.x, b.y, b.x - nx * 0.42 - ny * 0.26, b.y - ny * 0.42 + nx * 0.26, b.x - nx * 0.42 + ny * 0.26, b.y - ny * 0.42 - nx * 0.26], color, 'rgba(20,8,8,.75)', 0.05);
      }
      if ((harm || fell) && u.kind !== 'stone') tag(g, a.x, a.y - 1.5, fell && !u.hero ? 'Falls' : `-${harm}`, u.hero ? '#b3261a' : '#3d2a14');
    }
  }

  if (s.room === 0 && s.turn <= 5) {
    const exits = cells.filter((k) => k.t === 'X');
    const x = exits.reduce((n, k) => n + k.x, 0) / exits.length;
    const y = Math.max(...exits.map((k) => k.y));
    tag(g, Math.max(1.1, Math.min(10.9, x)), y + 1.25 + Math.sin(time * 4) * 0.1, 'Way on', '#4a3a12');
  }

  for (const shot of L.shots) {
    shot.age += dt * 5;
    const a = at(...shot.from);
    const b = at(...shot.to);
    const f = Math.min(1, shot.age);
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f - 0.6;
    if (shot.kind === 'warden' || shot.kind === 'mite' || shot.kind === 'hog') {
      g.beginPath();
      g.arc(b.x, b.y - 0.5, 0.75, -2.4 + f * 2, -1.2 + f * 2.6);
      g.strokeStyle = '#fff6cf';
      g.lineWidth = 0.18 * (1.2 - f);
      g.stroke();
    } else if (shot.kind === 'clinger') blob(g, x, y - Math.sin(f * Math.PI) * 0.5, 0.18, 0.18, pal.bileLight);
    else {
      const back = Math.max(0, f - 0.35);
      line(g, [a.x + (b.x - a.x) * (shot.kind === 'roper' ? 0 : back), a.y + (b.y - a.y) * (shot.kind === 'roper' ? 0 : back) - 0.6, x, y], shot.kind === 'driver' ? '#f4ecff' : '#fff0c0', shot.kind === 'driver' ? 0.12 : 0.08);
    }
  }
  L.shots = L.shots.filter((x) => x.age < 1.2);
  for (const d of L.dust) {
    d.age += dt * 1.2;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    g.globalAlpha = Math.max(0, 1 - d.age);
    blob(g, d.x, d.y, 0.08, 0.08, d.color || pal.glyph);
  }
  g.globalAlpha = 1;
  L.dust = L.dust.filter((d) => d.age < 1);
  for (const p of L.pops) {
    p.age += dt;
    tag(g, p.x, p.y - 1.1 - p.age * 1.1, p.text, p.bad ? '#b3261a' : '#3d2a14', Math.min(1, 2.4 - p.age * 2.4));
  }
  L.pops = L.pops.filter((p) => p.age < 1);
  // Spores in the air.
  for (let i = 0; i < 16; i++) {
    const x = (i * 3.7 + time * (0.12 + (i % 3) * 0.06)) % 15 - 1;
    const y = 17 - ((i * 5.3 + time * (0.25 + (i % 4) * 0.08)) % 18);
    g.globalAlpha = 0.5 + 0.4 * Math.sin(time + i);
    blob(g, x, y, 0.05, 0.05, pal.glyph);
  }
  g.globalAlpha = 1;
  g.restore();
  if (L.cut) {
    L.cut.age += dt;
    outside(g, w, h, L.cut.age, L.cut.steps, s.room);
    if (L.cut.age > 1.45) L.cut = null;
  }
}

/** A strip across the top: the giant from outside, taking this step, with the next place ahead of it. */
function outside(g: CanvasRenderingContext2D, w: number, h: number, age: number, steps: number, room: number) {
  const tall = Math.min(150, h * 0.36);
  const open = Math.min(1, age / 0.14) * Math.min(1, Math.max(0, (1.45 - age) / 0.2));
  const f = Math.min(1, age / 0.56);
  const at = steps + f * f * (3 - 2 * f);
  const place = PLACES.find((p) => p.step > steps) ?? PLACES[PLACES.length - 1]!;
  const landed = age > 0.56;
  const hit = landed ? Math.max(0, 1 - (age - 0.56) * 3) : 0;
  g.save();
  g.globalAlpha = open;
  g.beginPath();
  g.rect(0, 0, w, tall);
  g.clip();
  const sky = g.createLinearGradient(0, 0, 0, tall);
  sky.addColorStop(0, room > 1 ? '#1d8f96' : '#b9cfc2');
  sky.addColorStop(1, room > 1 ? '#ff9a56' : '#f3e3b8');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, tall);
  const jolt = CALM ? 0 : hit * 7;
  g.translate(Math.sin(age * 90) * jolt * 0.5, Math.cos(age * 77) * jolt);
  const ground = tall - 16;
  const stride = Math.min(64, w / 8);
  for (let i = -1; i < 9; i++) blob(g, i * 120 - ((at * stride * 0.35) % 120), ground, 90, 34, '#86a783');
  g.fillStyle = '#8f7d52';
  g.fillRect(-20, ground, w + 40, 40);
  const x = w * 0.26;
  for (let i = 0; i < 14; i++) {
    const tx = i * 57 - ((at * stride) % 57);
    line(g, [tx, ground + 2, tx, ground - 11], '#5b432b', 3);
    blob(g, tx, ground - 16, 9, 8, i % 2 ? '#617a52' : '#7f9c63');
  }
  const px = x + 34 + (place.step - at) * stride;
  const flat = landed && steps + 1 >= place.step;
  for (const d of [-22, 2, 26]) {
    if (flat) poly(g, [px + d - 11, ground, px + d - 4, ground - 7, px + d + 3, ground - 2, px + d + 11, ground - 8, px + d + 13, ground], '#6b3a2a');
    else {
      poly(g, [px + d - 9, ground, px + d - 9, ground - 13, px + d + 9, ground - 13, px + d + 9, ground], '#e7d3a3');
      poly(g, [px + d - 13, ground - 12, px + d, ground - 25, px + d + 13, ground - 12], '#b3422e');
    }
  }
  g.save();
  g.translate(x, ground + 3);
  const k = tall * 0.56;
  g.scale(k, k);
  strider(g, at * Math.PI, room / 3);
  g.restore();
  if (landed) for (let i = 0; i < 18; i++) {
    const a = age - 0.56;
    const way = i % 2 ? 1 : -1;
    g.globalAlpha = open * Math.max(0, 0.8 - a);
    blob(g, x + 24 + way * (10 + i * 4 + a * (60 + i * 11)), ground - a * (12 + ((i * 7) % 40)), 9 + a * 18, 7 + a * 12, '#d8c79a');
  }
  g.globalAlpha = open;
  const left = place.step - steps - (landed ? 1 : 0);
  const text = left > 0 ? `${place.name}: ${left} ${left === 1 ? 'step' : 'steps'} away` : `${place.name}: trampled`;
  g.font = '700 14px system-ui, sans-serif';
  g.textAlign = 'right';
  g.textBaseline = 'top';
  const wide = g.measureText(text).width;
  g.beginPath();
  g.roundRect(w - wide - 26, 8, wide + 18, 25, 6);
  g.fillStyle = left > 0 ? 'rgba(43,38,32,.88)' : '#a8432a';
  g.fill();
  g.fillStyle = '#fff';
  g.fillText(text, w - 17, 14);
  g.restore();
}

function tag(g: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, alpha = 1) {
  g.save();
  g.globalAlpha = Math.max(0, alpha);
  g.translate(x, y);
  g.font = '700 0.52px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const wide = g.measureText(text).width / 2 + 0.2;
  g.beginPath();
  g.roundRect(-wide, -0.34, wide * 2, 0.68, 0.16);
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = '#fff3cf';
  g.lineWidth = 0.05;
  g.stroke();
  g.fillStyle = '#fff';
  g.fillText(text, 0, 0.03);
  g.restore();
}

function curveVein(g: CanvasRenderingContext2D, i: number, time: number, color: string) {
  g.beginPath();
  const y = -2 + i * 3.4;
  g.moveTo(-6, y);
  g.bezierCurveTo(2, y + 3 + Math.sin(time * 0.6 + i), 9, y - 3, 22, y + 1.5);
  g.strokeStyle = color;
  g.globalAlpha = 0.35;
  g.lineWidth = 0.5 + 0.08 * Math.sin(time * 2.2 + i);
  g.stroke();
  g.globalAlpha = 1;
}

function curveRib(g: CanvasRenderingContext2D, x: number, y: number) {
  g.beginPath();
  g.moveTo(x, y + 0.4);
  g.quadraticCurveTo(x * 1.0 + 0.1, y - 0.1, x, y - 0.5);
  g.strokeStyle = '#8a6a38';
  g.lineWidth = 0.24;
  g.lineCap = 'round';
  g.stroke();
  g.strokeStyle = '#f6e6bd';
  g.lineWidth = 0.16;
  g.stroke();
}

function wallHex(g: CanvasRenderingContext2D, x: number, y: number, up: number, pal: (typeof PALETTES)[number], marked: boolean, muscle: boolean) {
  const H = Math.sqrt(3) / 2;
  poly(g, [x - 1.01, y - up, x - 0.5, y + H - up, x + 0.5, y + H - up, x + 1.01, y - up, x + 1.01, y, x + 0.5, y + H, x - 0.5, y + H, x - 1.01, y], pal.front);
  hexPath(g, x, y - up, 1.01);
  g.fillStyle = pal.wall;
  g.fill();
  if (muscle) {
    for (const d of [-0.5, 0, 0.5]) line(g, [x + d, y - up - 0.55, x + d * 1.1, y - up + 0.55], pal.front, 0.08);
  } else {
    blob(g, x - 0.2, y - up - 0.2, 0.5, 0.3, 'rgba(255,255,255,.09)');
    if (marked && up > 0.2) fret(g, x, y - up, 0.4, pal.glyph);
    else {
      blob(g, x + 0.35, y - up + 0.25, 0.16, 0.1, pal.leaf);
      blob(g, x + 0.15, y - up + 0.38, 0.12, 0.08, pal.leaf);
    }
  }
}

function nerve(g: CanvasRenderingContext2D, x: number, y: number, time: number) {
  const p = 0.5 + 0.5 * Math.sin(time * 4);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.5;
    g.beginPath();
    g.moveTo(x, y + 0.45);
    g.quadraticCurveTo(x + Math.cos(a) * 0.2, y - 0.2, x + Math.cos(a) * 0.75, y + Math.sin(a) * 0.95);
    g.strokeStyle = '#4fc3f7';
    g.lineWidth = 0.1;
    g.stroke();
    blob(g, x + Math.cos(a) * 0.75, y + Math.sin(a) * 0.95, 0.1 + p * 0.04, 0.1 + p * 0.04, '#e3fbff');
  }
  blob(g, x, y + 0.1, 0.36, 0.42, '#1b7fb0');
  blob(g, x, y + 0.05, 0.2 + p * 0.07, 0.24 + p * 0.07, '#c7f4ff');
}

function cocoon(g: CanvasRenderingContext2D, x: number, y: number, time: number) {
  const w = Math.sin(time * 6) * Math.max(0, Math.sin(time * 1.3)) * 0.05;
  blob(g, x, y + 0.45, 0.5, 0.2, 'rgba(0,0,0,.3)');
  for (const [dx, dy] of [[-0.8, -0.5], [0.8, -0.4], [-0.7, 0.4], [0.75, 0.45]] as const) line(g, [x, y - 0.1, x + dx, y + dy], 'rgba(246,240,255,.7)', 0.05);
  blob(g, x + w, y - 0.12, 0.4, 0.56, '#f3edff');
  for (let i = 0; i < 4; i++) line(g, [x - 0.33 + w, y - 0.42 + i * 0.2, x + 0.33 + w, y - 0.5 + i * 0.2], '#b9a4e0', 0.05);
  blob(g, x - 0.1 + w, y - 0.16, 0.07, 0.09, '#3b2352');
  blob(g, x + 0.14 + w, y - 0.18, 0.07, 0.09, '#3b2352');
  blob(g, x + 0.02 + w, y + 0.06, 0.12, 0.05, '#ff9fd0');
}

function rein(g: CanvasRenderingContext2D, x: number, y: number, time: number, s: State) {
  const d = s.units.find((u) => u.kind === 'driver');
  if (d) {
    const tx = 1.5 * d.c;
    const ty = Math.sqrt(3) * (d.r + (d.c & 1) / 2) - 1.2;
    for (const k of [-0.1, 0.1]) curveSilk(g, x + k, y - 0.6, tx, ty, Math.sin(time * 3 + k * 9) * 0.2);
  }
  blob(g, x, y + 0.42, 0.45, 0.2, 'rgba(0,0,0,.3)');
  line(g, [x, y + 0.4, x, y - 0.75], '#6f4a2c', 0.2);
  blob(g, x, y - 0.2, 0.42, 0.5, '#e9e2f8');
  for (let i = 0; i < 4; i++) line(g, [x - 0.36, y - 0.45 + i * 0.2, x + 0.36, y - 0.55 + i * 0.2], '#b9a4e0', 0.05);
  blob(g, x + 0.1, y - 0.2, 0.12, 0.09, '#ff9fd0');
}

function curveSilk(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, sway: number) {
  g.beginPath();
  g.moveTo(x1, y1);
  g.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + 1 + sway, x2, y2);
  g.strokeStyle = 'rgba(246,240,255,.85)';
  g.lineWidth = 0.06;
  g.stroke();
}
