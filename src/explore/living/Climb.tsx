// Approach B on screen: the giant from the side, walking, and one climber on it.
import { useEffect, useRef, useState } from 'react';
import { PALETTES, blob, curve, figure, fret, line, mask, poly } from './art';
import { CLIMB, GEAR, backLine, bileAt, bob, chestWide, foePos, gillOpen, holdPos, inRange, jumpTo, legAt, me, nextJolt, options, skipTo, startClimb, strike, takeGear, tick, type Climb as Sim, type Fx, type Hold } from './climb';
import { Ending } from './Inside';
import { sounds } from './sound';
import { CALM, Card, March, Pick, Pips, useCanvas } from './shared';

type G = CanvasRenderingContext2D;
const SPEED = 190 / (0.6 * CLIMB.cycle);

interface Spark { fx: Fx; age: number }
interface View { x: number; y: number; zoom: number; w: number; h: number; shake: number; sparks: Spark[]; bits: { x: number; y: number; vx: number; vy: number; age: number; color: string }[] }

const NOTES: Record<Sim['scene'], string> = {
  leg: 'Tap a ringed hold to jump to it. Hold Brace when the foot comes down. Ledges give your grip back.',
  back: 'Tap a colonizer to throw your spear. A red ring means a spear is coming to that hold, so leave it.',
  chest: 'Climb down. Cross to the other wall when the chest breathes out, and brace when bile runs down on you.',
  heart: 'Get next to the three silk knots and tap them. Brace for each heartbeat.',
};

export function Climb() {
  const sim = useRef<Sim | null>(null);
  if (!sim.current) {
    sim.current = startClimb(Math.floor(Math.random() * 1e9));
    // ?from=back or ?from=heart starts further on, for testing one part.
    const from = new URLSearchParams(window.location.search).get('from');
    if (from === 'back' || from === 'chest' || from === 'heart') skipTo(sim.current, from);
  }
  const [on, setOn] = useState(false);
  const [, redraw] = useState(0);
  const [note, setNote] = useState(NOTES.leg);
  const [title, setTitle] = useState<string | null>(null);
  const [end, setEnd] = useState<'free' | 'ride' | null>(null);
  const holding = useRef(false);
  const view = useRef<View>({ x: 210, y: -120, zoom: 0.7, w: 1, h: 1, shake: 0, sparks: [], bits: [] });
  const since = useRef(0);
  const s = sim.current;

  useEffect(() => {
    if (!title) return;
    const timer = setTimeout(() => setTitle(null), 1700);
    return () => clearTimeout(timer);
  }, [title]);

  const canvas = useCanvas((g, w, h, dt, time) => {
    const V = view.current;
    if (on) {
      s.brace = holding.current && !s.jump && !s.fall;
      tick(s, dt);
    }
    for (const fx of s.fx) {
      V.sparks.push({ fx, age: 0 });
      if (fx.type === 'stomp') sounds.stomp(s.scene === 'leg' ? 0.9 : 0.6);
      if (fx.type === 'beat') sounds.beat();
      if (fx.type === 'hit' || fx.type === 'hurt') sounds.hit();
      if (fx.type === 'fall') sounds.fall();
      if (fx.type === 'cut') sounds.good();
      if (fx.type === 'shake' || fx.type === 'place') sounds.stomp(0.8);
      if (fx.type === 'stomp') V.shake = Math.max(V.shake, 0.7);
      if ((fx.type === 'shake' && !fx.text) || fx.type === 'place') V.shake = 1.3;
      if (fx.type === 'hurt' || fx.type === 'beat') V.shake = Math.max(V.shake, 0.5);
      if (fx.type === 'say') setNote(fx.text!);
      if (fx.type === 'place') {
        setNote(`${fx.text} is trampled.`);
        setTitle(`${fx.text} is trampled`);
      }
      if (fx.type === 'scene') {
        setTitle(fx.text!);
        setNote(NOTES[s.scene]);
        const p = me(s);
        if (s.scene === 'heart' || s.scene === 'chest') [V.x, V.y] = [p.x, p.y];
      }
      const burst = { stomp: 16, hit: 9, break: 9, cut: 24, beat: 0, hurt: 10 }[fx.type as 'hit'] ?? 0;
      for (let i = 0; i < burst; i++) V.bits.push({ x: fx.x + (Math.random() - 0.5) * 60, y: fx.y, vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 220, age: 0, color: fx.type === 'cut' ? '#f4ecff' : fx.type === 'stomp' ? '#c9b98e' : fx.type === 'break' ? '#8a5a34' : '#ffe9a8' });
    }
    s.fx = [];
    draw(g, w, h, dt, time, s, V, on);
    since.current += dt;
    if (since.current > 0.08) {
      since.current = 0;
      redraw((n) => (n + 1) % 1e6);
    }
  });

  const toWorld = (px: number, py: number) => {
    const V = view.current;
    return { x: V.x + (px - V.w / 2) / V.zoom, y: V.y + (py - V.h / 2) / V.zoom };
  };

  const act = (x: number, y: number) => {
    if (!on || s.phase !== 'play' || s.offer.length || holding.current) return;
    const z = view.current.zoom;
    // A creature under the finger comes first, then the hold nearest to the tap.
    const foe = inRange(s)
      .map((f) => ({ f, d: Math.hypot(foePos(s, f).x - x, foePos(s, f).y - (f.kind === 'guard' ? 26 : 0) - y) }))
      .sort((a, b) => a.d - b.d)[0];
    const hold = options(s)
      .map((k) => ({ k, d: Math.hypot(holdPos(s, k).x - x, holdPos(s, k).y - y) }))
      .sort((a, b) => a.d - b.d)[0];
    if (foe && foe.d < 34 / z + 8 && (!hold || foe.d < hold.d + 12)) return void strike(s, foe.f.id);
    const p = me(s);
    if (hold && hold.d < 130 && hold.d < Math.hypot(p.x - x, p.y - y)) jumpTo(s, hold.k.id);
  };

  useEffect(() => {
    const dirs: Record<string, [number, number]> = { ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0] };
    const keys = new Set<string>();
    const down = (e: KeyboardEvent) => {
      if (!on) return;
      if (e.key === ' ') {
        holding.current = true;
        e.preventDefault();
      } else if (e.key === 'f') {
        const p = me(s);
        const f = inRange(s).sort((a, b) => Math.hypot(foePos(s, a).x - p.x, foePos(s, a).y - p.y) - Math.hypot(foePos(s, b).x - p.x, foePos(s, b).y - p.y))[0];
        if (f) strike(s, f.id);
      } else if (dirs[e.key]) {
        e.preventDefault();
        keys.add(e.key);
        let x = 0;
        let y = 0;
        for (const k of keys) [x, y] = [x + dirs[k]![0], y + dirs[k]![1]];
        const p = me(s);
        const len = Math.hypot(x, y) || 1;
        const best = options(s)
          .map((k) => {
            const q = holdPos(s, k);
            const d = Math.hypot(q.x - p.x, q.y - p.y);
            return { k, v: ((q.x - p.x) * x + (q.y - p.y) * y) / len / d + d / 900 };
          })
          .sort((a, b) => b.v - a.v)[0];
        if (best && best.v > 0.5 && !e.repeat) jumpTo(s, best.k.id);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') holding.current = false;
      keys.delete(e.key);
    };
    const off = () => {
      holding.current = false;
      keys.clear();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', off);
    };
  }, [on, s]);

  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).livingClimb = { s, view: view.current };
  const j = nextJolt(s);
  const now = on && s.phase === 'play' && j.left < 0.7 && (s.holds[s.at]!.kind !== 'ledge' || (s.scene === 'back' && s.shake < 1.6));
  const grip = s.grip / CLIMB.grip;
  const left = CLIMB.places.length - s.lost.length;
  const enemy = s.scene === 'heart' ? s.foes.filter((f) => f.kind === 'knot' && f.health > 0).length : 0;
  const driver = s.foes.find((f) => f.kind === 'driver')!;

  return (
    <div className="living-play">
      <March at={s.walked} end={CLIMB.places[2]!.at} wild={s.scene === 'leg' ? 0 : 1} places={CLIMB.places.map((p) => ({ ...p, lost: s.lost.includes(p.name) }))}>
        <div className="living-next">
          <span>
            <b>{left ? `${CLIMB.places.find((p) => !s.lost.includes(p.name))!.name} in ${Math.max(0, Math.ceil(CLIMB.places.find((p) => !s.lost.includes(p.name))!.at - s.walked))} seconds` : 'Too late'}</b>
            <small>{s.numb > 0 ? 'Standing still' : s.scene === 'leg' ? 'You are on the leg' : s.scene === 'back' ? 'You are on the back' : s.scene === 'chest' ? 'You are in the chest' : 'You are at the heart'}</small>
          </span>
        </div>
      </March>
      <div className="living-stage">
        <canvas
          ref={canvas}
          onPointerDown={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const p = toWorld(e.clientX - box.left, e.clientY - box.top);
            act(p.x, p.y);
          }}
        />
        {title && <div className="living-title" key={title}>{title}</div>}
      </div>
      <div className="living-dock">
        <p className="living-note">{note}</p>
        {s.gear.length > 0 && <p className="living-owned">Carrying: {s.gear.map((x) => GEAR[x].name.toLowerCase()).join(', ')}</p>}
        <div className="living-climb-dock">
          <div className="living-meters">
            <span>Health</span>
            <Pips now={s.health} max={CLIMB.health} name="Health" />
            <span>Freed</span>
            <Pips now={s.freed} max={3} name="Spindlings freed" />
            <span>Grip</span>
            <span className="living-bar"><i className={grip < 0.35 ? 'is-low' : ''} style={{ transform: `scaleX(${grip})` }} /></span>
            {s.scene === 'heart' && (enemy ? <><span>Knots</span><Pips now={enemy} max={3} name="Knots" /></> : <><span>Driver</span><Pips now={driver.health} max={driver.max} name="Driver" /></>)}
          </div>
          <button
            type="button"
            className={`living-brace${s.brace ? ' is-held' : now ? ' is-now' : ''}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              holding.current = true;
            }}
            onPointerUp={() => (holding.current = false)}
            onPointerCancel={() => (holding.current = false)}
            onLostPointerCapture={() => (holding.current = false)}
            onContextMenu={(e) => e.preventDefault()}
          >
            {s.brace ? 'Braced' : now ? 'Brace now' : 'Hold to brace'}
          </button>
        </div>
      </div>
      {!on && (
        <Card
          title="Climb it while it walks"
          actions={<button type="button" className="living-go" onClick={() => setOn(true)}>Jump on</button>}
        >
          <p>The colonizers steer this giant with stolen Spindling silk. Climb the leg, cross the back, and cut them loose at the heart before it reaches your places.</p>
          <ul className="living-rules">
            <li>Tap a ringed hold to jump to it. Hanging uses up grip, and ledges give it back.</li>
            <li>Hold Brace when the foot lands. The ring closing on you shows when.</li>
            <li>Bark breaks under you. Gills open and shut.</li>
            <li>Three captive Spindlings hang off the way. Each one you free makes the end easier.</li>
            <li>Tap creatures to throw your spear. The nerve behind the knee stops the giant for a while.</li>
          </ul>
          <p className="living-hint">On a keyboard: arrows to jump, space to brace, F to throw.</p>
        </Card>
      )}
      {on && s.offer.length > 0 && (
        <Pick title={s.scene === 'back' ? 'Up on the back' : s.scene === 'chest' ? 'Into the chest' : 'Down to the heart'} lead="Take one with you." options={s.offer.map((id) => ({ id, ...GEAR[id] }))} take={(g) => takeGear(s, g)} />
      )}
      {s.phase === 'over' && (
        <Card title={s.health <= 0 ? 'You fall' : 'The giant walks on'} actions={<p className="living-hint">Restart is at the top.</p>}>
          <p>{s.why}</p>
          <p>You got as far as the {s.scene}.</p>
        </Card>
      )}
      {s.phase === 'won' && <Ending saved={left} total={CLIMB.places.length} lost={s.lost} facts={[['Seconds', Math.round(s.time)], ['Falls', s.falls], ['Spindlings freed', `${s.freed} of 3`]]} end={end} setEnd={setEnd} />}
    </div>
  );
}

function draw(g: G, w: number, h: number, dt: number, time: number, s: Sim, V: View, on: boolean) {
  const p = me(s);
  const heart = s.scene === 'heart';
  const chest = s.scene === 'chest';
  const want = heart ? Math.min(h / 640, w / 560) : chest ? Math.min(h / 560, w / 470) : Math.min(h / 600, w / 420) * (s.scene === 'back' ? 0.95 : 1);
  const k = 1 - Math.exp(-dt * 5);
  V.zoom += (Math.min(1.35, want) - V.zoom) * (V.w === 1 ? 1 : k);
  V.w = w;
  V.h = h;
  const tx = chest ? p.x * 0.15 : heart ? p.x * 0.45 : s.scene === 'back' ? p.x - 50 : 215 + (p.x - 215) * 0.6;
  const ty = chest ? p.y + 90 : heart ? p.y * 0.45 : p.y - (s.scene === 'back' ? 20 : 95);
  V.x += (tx - V.x) * k;
  V.y += (Math.min(ty, heart || chest ? 9999 : 70 - h / 2 / V.zoom) - V.y) * k;
  V.shake = Math.max(0, V.shake - dt * 2.2);
  const jolt = CALM ? 0 : V.shake * V.shake * 9;

  g.save();
  if (heart || chest) {
    const grad = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.75);
    grad.addColorStop(0, '#a8174a');
    grad.addColorStop(1, '#2a0634');
    g.fillStyle = grad;
  } else {
    const up = Math.min(1, -V.y / 1000);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, mix('#b9cfc2', '#1d8f96', up));
    grad.addColorStop(1, mix('#efe0b6', '#ff9a56', up));
    g.fillStyle = grad;
  }
  g.fillRect(0, 0, w, h);
  g.translate(w / 2 + Math.sin(time * 73) * jolt, h / 2 + Math.cos(time * 59) * jolt);
  g.scale(V.zoom, V.zoom);
  if (heart) g.rotate(Math.sin(time * 1.3) * 0.015);
  g.save();
  if (!heart && !chest) land(g, s, V);
  g.translate(-V.x, -V.y);
  if (heart) chamber(g, s, time);
  else if (chest) shaft(g, s, time);
  else giant(g, s, time);

  const opts = new Set(on ? options(s).map((o) => o.id) : []);
  for (const hold of s.holds) if (hold.scene === s.scene || (s.scene === 'back' && hold.part === 'body')) drawHold(g, s, hold, time, opts.has(hold.id));

  // Knots, nerve and creatures.
  const near = new Set(on ? inRange(s).map((f) => f.id) : []);
  for (const f of s.foes) {
    if (f.scene !== s.scene || f.health <= 0) continue;
    const q = foePos(s, f);
    g.save();
    g.translate(q.x + (f.flash > 0.3 ? Math.sin(time * 90) * 4 : 0), q.y);
    if (f.kind === 'mite') {
      g.scale(34, 34);
      g.translate(0, 0.35);
      figure(g, 'mite', time + f.id, p.x > q.x ? 1 : -1);
    } else if (f.kind === 'guard') {
      g.scale(38, 38);
      figure(g, 'guard', time + f.id, p.x > q.x ? 1 : -1);
    } else if (f.kind === 'nerve') {
      const b = 0.5 + 0.5 * Math.sin(time * 5);
      for (let i = 0; i < 5; i++) curve(g, [0, 0, Math.cos(i * 1.3) * 16, Math.sin(i * 1.3) * 16, Math.cos(i * 1.3 + 0.3) * 34, Math.sin(i * 1.3 + 0.3) * 34], '#4fc3f7', 5);
      blob(g, 0, 0, 17, 17, '#1b7fb0');
      blob(g, 0, 0, 9 + b * 4, 9 + b * 4, '#d5f7ff');
    } else if (f.kind === 'knot') {
      blob(g, 0, 0, 31, 27, '#efe8fb');
      for (let i = 0; i < 5; i++) curve(g, [-28, -14 + i * 7, 0, -20 + i * 9, 28, -12 + i * 6], '#b9a4e0', 3);
      blob(g, 7, 0, 7, 5, '#ff9fd0');
      blob(g, -8, 6, 6, 4, '#ff9fd0');
    } else if (f.kind === 'cocoon') {
      const wig = Math.sin(time * 6) * Math.max(0, Math.sin(time * 1.3 + f.id)) * 3;
      for (const [dx, dy] of [[-40, -30], [36, -34], [-32, 32], [38, 26]] as const) line(g, [0, 0, dx, dy], 'rgba(246,240,255,.8)', 3);
      blob(g, wig, 0, 20, 27, '#f3edff');
      for (let i = 0; i < 5; i++) line(g, [wig - 16, -17 + i * 9, wig + 16, -21 + i * 9], '#b9a4e0', 2.5);
      blob(g, wig - 5, -3, 3.5, 4.5, '#3b2352');
      blob(g, wig + 7, -4, 3.5, 4.5, '#3b2352');
      blob(g, wig + 1, 7, 6, 2.5, '#ff9fd0');
    } else if (f.kind === 'driver') {
      const loom = f.hold < 0;
      g.translate(0, 26);
      g.scale(44, 44);
      figure(g, 'driver', time, 1, loom);
    }
    g.restore();
    if (near.has(f.id)) {
      const y = q.y - (f.kind === 'guard' ? 34 : f.kind === 'driver' ? 16 : 0);
      ringMark(g, q.x, y, f.kind === 'mite' ? 24 : 40, time);
    }
    if (f.max > 1) for (let i = 0; i < f.max; i++) {
      g.fillStyle = i < f.health ? '#ff7657' : 'rgba(0,0,0,.5)';
      g.fillRect(q.x - f.max * 5 + i * 10, q.y + (f.kind === 'driver' ? 32 : f.kind === 'guard' ? 7 : 34), 8, 5);
    }
  }

  // Where a throw is about to land.
  for (const a of s.aims) {
    const q = holdPos(s, s.holds[a.hold]!);
    const from = foePos(s, s.foes[a.foe]!);
    const f = 1 - a.left / CLIMB.wind;
    g.setLineDash([9, 9]);
    line(g, [from.x, from.y - 34, q.x, q.y], `rgba(255,70,40,${0.25 + f * 0.5})`, 3);
    g.setLineDash([]);
    blob(g, q.x, q.y, 34 * f, 34 * f, 'rgba(226,40,20,.45)');
    g.beginPath();
    g.arc(q.x, q.y, 34, 0, Math.PI * 2);
    g.strokeStyle = '#e02814';
    g.lineWidth = 5;
    g.stroke();
  }

  climber(g, s, p, time);

  // The ring closing in: brace when it touches.
  const j = nextJolt(s);
  const safe = s.holds[s.at]!.kind === 'ledge' && !(s.scene === 'back' && s.shake < 1.6);
  if (on && s.phase === 'play' && j.left < 1.1 && !safe && !s.fall) {
    g.beginPath();
    g.arc(p.x, p.y, 26 + j.left * 80, 0, Math.PI * 2);
    g.strokeStyle = j.left < 0.4 ? '#ff4a2e' : 'rgba(255,250,220,.95)';
    g.lineWidth = j.left < 0.4 ? 7 : 4;
    g.stroke();
  }

  for (const x of V.sparks) {
    x.age += dt;
    const f = x.fx;
    if ((f.type === 'spear' || f.type === 'lash') && x.age < 0.28) {
      const e = x.age / 0.28;
      const b = Math.max(0, e - 0.4);
      const [ax, ay] = f.type === 'lash' ? [f.x, f.y] : [f.x + (f.x2! - f.x) * b, f.y + (f.y2! - f.y) * b];
      line(g, [ax, ay, f.x + (f.x2! - f.x) * e, f.y + (f.y2! - f.y) * e], f.type === 'lash' ? '#f4ecff' : '#fff1c4', f.type === 'lash' ? 7 : 5);
    }
    if (f.type === 'stomp' && x.age < 0.7) {
      g.beginPath();
      g.ellipse(f.x, 0, 60 + x.age * 420, 10 + x.age * 40, 0, 0, Math.PI * 2);
      g.strokeStyle = `rgba(120,95,55,${0.7 - x.age})`;
      g.lineWidth = 9;
      g.stroke();
    }
    if (f.type === 'beat' && x.age < 0.8) {
      g.beginPath();
      g.arc(0, 0, 130 + x.age * 420, 0, Math.PI * 2);
      g.strokeStyle = `rgba(255,214,120,${0.9 - x.age * 1.1})`;
      g.lineWidth = 12;
      g.stroke();
    }
    if (f.text && (f.type === 'hurt' || f.type === 'miss') && x.age < 1) label(g, f.x, f.y - 44 - x.age * 40, f.text, f.type === 'hurt' ? '#b3261a' : '#3d2a14', 1.6 - x.age * 1.6);
  }
  V.sparks = V.sparks.filter((x) => x.age < 1);
  for (const b of V.bits) {
    b.age += dt * 1.4;
    b.vy += 420 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    g.globalAlpha = Math.max(0, 1 - b.age);
    blob(g, b.x, b.y, 5, 5, b.color);
  }
  g.globalAlpha = 1;
  V.bits = V.bits.filter((b) => b.age < 1);
  g.restore();
  g.restore();
}

function ringMark(g: G, x: number, y: number, r: number, time: number) {
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i + time * 0.8;
    g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    g.arc(x, y, r, a, a + 0.9);
  }
  g.strokeStyle = '#fff';
  g.lineWidth = 7;
  g.stroke();
  g.strokeStyle = '#c62f1d';
  g.lineWidth = 4;
  g.stroke();
}

function label(g: G, x: number, y: number, text: string, color: string, alpha: number) {
  g.globalAlpha = Math.max(0, Math.min(1, alpha));
  g.font = '700 19px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const wide = g.measureText(text).width / 2 + 8;
  g.beginPath();
  g.roundRect(x - wide, y - 14, wide * 2, 28, 7);
  g.fillStyle = color;
  g.fill();
  g.fillStyle = '#fff';
  g.fillText(text, x, y + 1);
  g.globalAlpha = 1;
}

const noise = (n: number) => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};
function mix(a: string, b: string, f: number) {
  const n = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * f)).join(',')})`;
}

/** Hills, trees, the ground, and your places coming closer. */
function land(g: G, s: Sim, V: View) {
  const half = V.w / 2 / V.zoom + 60;
  const deep = V.h / 2 / V.zoom + 80;
  for (const [n, color, base, tall, slow] of [[0, '#a9c0a4', -30, 190, 0.12], [1, '#86a783', 0, 130, 0.3], [2, '#668b62', 20, 80, 0.55]] as const) {
    const y0 = base - V.y * (0.35 + n * 0.22);
    const off = s.walked * SPEED * slow + V.x * slow;
    g.beginPath();
    g.moveTo(-half, deep);
    for (let x = -half; x <= half + 20; x += 20) {
      const u = (x + off) / 210;
      g.lineTo(x, y0 - tall * (0.5 + 0.3 * Math.sin(u + n * 2) + 0.2 * Math.sin(u * 2.3 + n)));
    }
    g.lineTo(half, deep);
    g.fillStyle = color;
    g.fill();
  }
  g.fillStyle = '#c9b98e';
  g.fillRect(-half, -V.y - 6, half * 2, deep * 4);
  g.fillStyle = '#617a52';
  g.fillRect(-half, -V.y - 6, half * 2, 9);
  const off = s.walked * SPEED;
  const first = Math.floor((V.x - half + off) / 90);
  for (let i = first; i < first + (half * 2) / 90 + 2; i++) {
    const x = i * 90 - off - V.x + noise(i) * 50;
    const y = -V.y - 4;
    const t = 26 + noise(i + 9) * 34;
    line(g, [x, y, x, y - t], '#5b432b', 5);
    blob(g, x, y - t, 20 + noise(i + 3) * 10, 18, i % 2 ? '#7f9c63' : '#5d8258');
    blob(g, x - 6, y - t - 6, 11, 9, '#a9bd8c');
  }
  for (const place of CLIMB.places) {
    const x = (place.at - s.walked) * SPEED + 250 - V.x;
    if (x < -half - 100 || x > half + 100) continue;
    const y = -V.y - 4;
    const lost = s.lost.includes(place.name);
    for (const d of [-55, 0, 50]) {
      if (lost) poly(g, [x + d - 24, y, x + d - 10, y - 14, x + d + 4, y - 5, x + d + 24, y - 16, x + d + 28, y], '#6b3a2a');
      else {
        poly(g, [x + d - 18, y, x + d - 18, y - 24, x + d + 18, y - 24, x + d + 18, y], '#e7d3a3');
        poly(g, [x + d - 25, y - 22, x + d, y - 46, x + d + 25, y - 22], '#b3422e');
      }
    }
  }
}

function limb(g: G, L: ReturnType<typeof legAt>, wide: number, skin: string, dark: string, glyph: string | null) {
  const { hip, knee, foot } = L;
  line(g, [hip.x, hip.y, knee.x, knee.y], dark, wide * 1.32);
  line(g, [knee.x, knee.y, foot.x, foot.y - 10], dark, wide * 1.12);
  line(g, [hip.x, hip.y, knee.x, knee.y], skin, wide * 1.22);
  line(g, [knee.x, knee.y, foot.x, foot.y - 10], skin, wide);
  poly(g, [foot.x - wide * 0.62, foot.y - 30, foot.x + wide * 0.62, foot.y - 30, foot.x + wide * 0.95, foot.y + 24, foot.x - wide * 0.7, foot.y + 24], dark);
  for (let i = 0; i < 3; i++) blob(g, foot.x + wide * (0.05 + i * 0.36), foot.y + 16, 15, 12, '#f0d9a4');
  if (glyph) {
    blob(g, knee.x + 6, knee.y, wide * 0.42, wide * 0.4, dark);
    fret(g, knee.x + 6, knee.y, wide * 0.2, glyph);
    for (const f of [0.3, 0.7]) {
      const x = hip.x + (knee.x - hip.x) * f;
      const y = hip.y + (knee.y - hip.y) * f;
      for (const d of [-1, 1]) line(g, [x + d * 20 - 14, y - 6, x + d * 20 + 14, y + 6], 'rgba(0,0,0,.13)', 5);
    }
  }
}

function giant(g: G, s: Sim, time: number) {
  const wild = Math.max(0, Math.min(1, (-me(s).y - 350) / 650));
  const skin = mix('#7f9163', '#2c9484', wild);
  const dark = mix('#56663f', '#125660', wild);
  const back = mix('#5f7050', '#1b6a70', wild);
  const glyph = mix('#c6d19a', '#f5b52e', wild);
  const y = bob(s.walked);
  limb(g, legAt(s.walked, 0.5, 265, -640), 74, back, dark, null);
  limb(g, legAt(s.walked, 0, -250, -640), 74, back, dark, null);
  g.save();
  g.translate(0, y);
  // Tail, neck and head.
  g.beginPath();
  g.moveTo(-390, -900);
  g.quadraticCurveTo(-640, -840, -720 + Math.sin(time * 1.2) * 30, -420);
  g.quadraticCurveTo(-600, -700, -380, -690);
  g.fillStyle = dark;
  g.fill();
  g.beginPath();
  g.moveTo(260, -970);
  g.bezierCurveTo(420, -930, 500, -1010, 600, -1090);
  g.lineTo(690, -960);
  g.bezierCurveTo(560, -860, 480, -700, 300, -690);
  g.fillStyle = dark;
  g.fill();
  mask(g, 690, -1020 + Math.sin(time * 1.5) * 6, 125, '#ffdf5a');
  for (const d of [-1, 1]) curve(g, [690 + d * 50, -1130, 690 + d * 110, -1210, 690 + d * 80, -1290], '#f0d9a4', 22);
  // The body.
  g.beginPath();
  g.moveTo(-420, -720);
  for (let x = -420; x <= 340; x += 20) g.lineTo(x, backLine(x));
  g.bezierCurveTo(440, -860, 400, -650, 280, -590);
  g.bezierCurveTo(100, -520, -200, -520, -330, -600);
  g.closePath();
  g.fillStyle = skin;
  g.fill();
  g.save();
  g.clip();
  g.beginPath();
  g.ellipse(-40, -520, 420, 130, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(0,0,0,.16)';
  g.fill();
  for (let i = 0; i < 26; i++) blob(g, -400 + noise(i) * 760, -960 + noise(i + 40) * 330, 24 + noise(i + 7) * 34, 9 + noise(i + 5) * 9, 'rgba(255,255,255,.07)');
  for (const [x, yy, k] of [[-300, -800, 34], [-140, -740, 46], [40, -830, 36], [-60, -910, 26], [110, -690, 26]] as const) fret(g, x, yy, k, glyph);
  g.restore();
  // Moss, trees and old stones along the back.
  for (let i = 0; i < 30; i++) {
    const x = -400 + i * 25;
    blob(g, x, backLine(x) + 4, 24, 13, i % 3 ? mix('#8fa77a', '#57c08a', wild) : mix('#a9bd8c', '#b8dd5a', wild));
  }
  for (const [x, t] of [[-345, 60], [-15, 74], [120, 58], [285, 50], [-215, 50]] as const) {
    const yy = backLine(x);
    curve(g, [x, yy, x + 6, yy - t / 2, x + Math.sin(time + x) * 5, yy - t], '#5b432b', 8);
    for (const [dx, dy, r] of [[-18, 0, 24], [16, -4, 26], [0, -20, 24]] as const) blob(g, x + dx + Math.sin(time + x) * 5, yy - t + dy, r, r * 0.8, mix('#617a52', dx ? '#ff7a3c' : '#ffb01f', wild));
  }
  // The wound, with the silk going in.
  const wx = -431;
  const wy = backLine(wx) + 10;
  blob(g, wx, wy + 8, 42, 34, '#3b0a22');
  blob(g, wx, wy + 8, 30 + Math.sin(time * 4) * 3, 24, '#c22350');
  for (let i = 0; i < 5; i++) curve(g, [wx, wy, wx + 40 + i * 20, wy - 80 - i * 8, wx + 110 + i * 60, backLine(wx + 110 + i * 60) - 40], 'rgba(246,240,255,.8)', 3);
  g.restore();
  limb(g, legAt(s.walked, 0.5, -230, -640), 92, skin, dark, glyph);
  limb(g, legAt(s.walked, 0, 210, -640), 106, skin, dark, glyph);
}

/** Down inside: two ribbed walls that breathe, and bile that runs down one lane at a time. */
function shaft(g: G, s: Sim, time: number) {
  const k = chestWide(s);
  const bottom = 1100;
  for (let i = -3; i < 15; i++) curve(g, [-150 * k, i * 80 + 60, 0, i * 80 + 130, 150 * k, i * 80 + 60], 'rgba(255,170,110,.12)', 16);
  for (const side of [-1, 1]) {
    const x = side * 170 * k;
    g.beginPath();
    g.moveTo(side * 900, -700);
    g.lineTo(x + side * 6, -700);
    for (let y = -700; y <= bottom; y += 20) g.lineTo(x + side * (8 + Math.sin(y / 40) * 9), y);
    g.lineTo(side * 900, bottom);
    g.fillStyle = '#7d1747';
    g.fill();
    for (let i = -6; i < 14; i++) {
      curve(g, [x + side * 24, i * 80 + 20, x + side * 130, i * 80 - 40, x + side * 420, i * 80 + 30], '#f0d9a4', 22);
      curve(g, [x + side * 24, i * 80 + 24, x + side * 130, i * 80 - 34, x + side * 420, i * 80 + 38], '#c99d58', 7);
      if (i % 3 === 0) fret(g, x + side * 78, i * 80 + 48, 15, '#1fd6bd');
    }
  }
  // Silk running down to the loom.
  for (const d of [-26, 0, 26]) curve(g, [d, -700, d + Math.sin(time + d) * 14, 300, d * 0.6, bottom], 'rgba(246,240,255,.55)', 3);
  blob(g, 0, bottom + 60, 330, 110, '#ff5a4d');
  blob(g, 0, bottom + 60, 270 + Math.sin(time * 4) * 10, 80, '#ff8a5e');
  const b = bileAt(s);
  const x = b.lane * 170 * k;
  if (b.running) {
    g.fillStyle = '#e2c500';
    g.fillRect(x - 44, -700, 88, bottom + 760);
    g.fillStyle = '#fff06a';
    for (let i = 0; i < 3; i++) g.fillRect(x - 32 + i * 24, -700, 9, bottom + 760);
  } else if (b.left < 1.7) {
    const f = (1.7 - b.left) / 1.2;
    g.fillStyle = `rgba(226,197,0,${0.12 + f * 0.2})`;
    g.fillRect(x - 44, -700, 88, bottom + 760);
    const y = me(s).y - 260;
    for (let i = 0; i < 9; i++) blob(g, x - 36 + ((i * 29) % 74), y + ((i * 67 + time * 420) % 560), 5, 11, '#fff06a');
  }
}

function chamber(g: G, s: Sim, time: number) {
  const pal = PALETTES[3]!;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    curve(g, [Math.cos(a) * 200, Math.sin(a) * 200, Math.cos(a + 0.25) * 420, Math.sin(a + 0.25) * 420, Math.cos(a) * 760, Math.sin(a) * 760], i % 2 ? '#5c1470' : '#7d0d35', 46);
  }
  g.beginPath();
  g.arc(0, 0, 300, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(255,196,120,.14)';
  g.lineWidth = 60;
  g.stroke();
  const d = s.foes.find((f) => f.kind === 'driver')!;
  const thump = 1 + 0.12 * Math.max(0, 1 - s.beat * 3) + 0.02 * Math.sin(time * 3);
  g.save();
  g.scale(thump, thump);
  for (const [x, y, w, a] of [[-34, -120, 30, -0.3], [28, -126, 36, 0.2], [70, -92, 24, 0.7]] as const) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = '#e2543a';
    g.fillRect(-w / 2, -60, w, 90);
    blob(g, 0, -60, w / 2, 8, '#7d0d35');
    g.restore();
  }
  g.beginPath();
  g.moveTo(0, 132);
  g.bezierCurveTo(-150, 50, -140, -130, -20, -96);
  g.bezierCurveTo(60, -150, 160, -40, 0, 132);
  g.fillStyle = '#ff5a4d';
  g.fill();
  blob(g, -44, -34, 30, 42, 'rgba(255,255,255,.18)', 0.5);
  fret(g, 14, 0, 40, pal.glyph);
  g.restore();
  // Silk from the loom, through the knots, around the heart.
  for (const f of s.foes) if (f.kind === 'knot' && f.health > 0) {
    const e = foePos(s, d);
    for (const k of [-10, 10]) curve(g, [f.x + k, f.y, (f.x + e.x) * 0.72 + k * 3, (f.y + e.y) * 0.72 + Math.sin(time * 3 + k) * 14, e.x, e.y - 20], 'rgba(246,240,255,.75)', 4);
  }
}

function drawHold(g: G, s: Sim, h: Hold, time: number, can: boolean) {
  const p = holdPos(s, h);
  const live = h.scene === s.scene;
  if (h.gone > 0) {
    blob(g, p.x, p.y, 10, 7, 'rgba(0,0,0,.25)');
    return;
  }
  g.save();
  g.translate(p.x, p.y);
  if (!live) g.globalAlpha = 0.35;
  if (h.phase === -2) {
    blob(g, 0, 0, 24 + Math.sin(time * 4) * 4, 19, '#ffd76a');
    line(g, [-9, -12 + Math.sin(time * 4) * 3, 0, -2 + Math.sin(time * 4) * 3, 9, -12 + Math.sin(time * 4) * 3], '#3b0a22', 5);
  } else if (h.kind === 'ledge') {
    poly(g, [-34, -3, 34, -3, 24, 14, -20, 16], '#5b432b');
    blob(g, 0, -4, 36, 8, '#8fd06a');
    blob(g, -14, -7, 14, 6, '#b8e27c');
  } else if (h.kind === 'bark') {
    const w = h.crack > 0 ? Math.sin(time * 60) * 2.5 : 0;
    poly(g, [-17 + w, -8, 4 + w, -13, 19 + w, -3, 12 + w, 11, -13 + w, 10], '#a9713f', '#5b3518', 3);
    line(g, [-8 + w, -4, 0 + w, 2, -2 + w, 8], '#5b3518', 3);
    line(g, [0 + w, 2, 9 + w, -2], '#5b3518', 3);
  } else if (h.kind === 'gill') {
    const f = (s.time / 3.4 + h.phase) % 1;
    const open = gillOpen(s, h);
    const warn = open && f > 0.5;
    const o = open ? (warn ? 6 + Math.sin(time * 34) * 3 : 11) : 2;
    blob(g, 0, 0, 25, 6 + o, '#3b0a22');
    blob(g, 0, 0, 20, o, warn ? '#ffb01f' : '#ff6f8b');
  } else {
    curve(g, [-15, 5, 0, -17, 15, 5], '#7d5c30', 13);
    curve(g, [-15, 5, 0, -17, 15, 5], '#f6e6bd', 8);
  }
  if (can && live) {
    g.beginPath();
    g.arc(0, 0, 29 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(35,22,10,.55)';
    g.lineWidth = 6;
    g.stroke();
    g.strokeStyle = '#fffbe2';
    g.lineWidth = 3;
    g.stroke();
  }
  g.restore();
}

function climber(g: G, s: Sim, p: { x: number; y: number }, time: number) {
  // The rope back to the last ledge.
  const rest = holdPos(s, s.holds[s.rest]!);
  if (Math.hypot(rest.x - p.x, rest.y - p.y) > 20) curve(g, [rest.x, rest.y, (rest.x + p.x) / 2, Math.max(rest.y, p.y) + 36, p.x, p.y + 20], 'rgba(242,227,179,.85)', 3);
  g.save();
  g.translate(p.x, p.y);
  if (s.holds[s.at]!.kind === 'ledge' && !s.jump && !s.fall) {
    g.translate(0, -4);
    g.scale(33, 33);
    figure(g, 'warden', time);
  } else {
    // Seen from behind, hanging by both hands.
    const L = legAt(s.walked, 0, 210, -640);
    const lean = s.fall ? s.fall.f * 9 : s.jump ? 0.35 : s.brace ? 0 : Math.sin(time * 3) * 0.07 + (L.swing && s.scene === 'leg' ? 0.25 : 0);
    g.rotate(lean);
    if (s.brace) g.translate(0, -8);
    line(g, [-11, 20, -8, 0], '#a86f48', 6);
    line(g, [11, 20, 8, 0], '#a86f48', 6);
    line(g, [-5, 48, s.brace ? -15 : -8, s.brace ? 58 : 70], '#3b2f25', 7);
    line(g, [5, 48, s.brace ? 15 : 9, s.brace ? 58 : 67], '#3b2f25', 7);
    poly(g, [-12, 17, 12, 17, 18 + Math.sin(time * 4) * 2, 53, -18 + Math.sin(time * 4) * 2, 55], '#d99a2b', '#6b4a16', 1.5);
    line(g, [-12, 47, -6, 47, -6, 41, 0, 41, 0, 47, 7, 47], '#fff3cf', 2.5);
    line(g, [-13, 46, 14, 12], '#6b4a2a', 3);
    poly(g, [14, 12, 22, 0, 12, 6], '#5fae62');
    blob(g, 0, 12, 8, 9, '#2d1f1a');
  }
  g.restore();
}
