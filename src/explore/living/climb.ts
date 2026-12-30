// Approach B: climbing the outside of the giant in real time. All the rules, no drawing, so a test can play it.
// The giant's own frame: x runs toward its head, y is up as a negative number, and the ground is y 0.

export type HoldKind = 'hold' | 'ledge' | 'bark' | 'gill';
export type Part = 'shin' | 'thigh' | 'body' | 'chest' | 'heart';
export type Scene = 'leg' | 'back' | 'chest' | 'heart';

export interface Hold {
  id: number;
  part: Part;
  scene: Scene;
  x: number;
  y: number;
  kind: HoldKind;
  /** Bark: seconds until it breaks under you, then seconds until it grows back. */
  crack: number;
  gone: number;
  phase: number;
}
export interface Foe {
  id: number;
  kind: 'mite' | 'guard' | 'knot' | 'nerve' | 'driver' | 'cocoon';
  /** What a cocoon or nerve sits on. The rest sit on holds. */
  part?: Part;
  scene: Scene;
  hold: number;
  /** Mites crawl from one hold to the next. */
  to: number;
  f: number;
  x: number;
  y: number;
  health: number;
  max: number;
  wind: number;
  flash: number;
}

export const CLIMB = {
  cycle: 4.6,
  reach: 104,
  legReach: 98,
  heartReach: 150,
  jump: 0.3,
  grip: 100,
  health: 5,
  jumpCost: 7,
  hang: 5,
  swing: 6,
  braced: 1.5,
  rest: 45,
  legJolt: 34,
  bodyJolt: 18,
  bracedJolt: 4,
  shake: 48,
  beat: 2.7,
  beatJolt: 26,
  /** The chest: one breath in and out, and the bile that runs down it. */
  breath: 5,
  bile: 4.2,
  bileCost: 34,
  bileWide: 62,
  spear: 250,
  spearWait: 0.75,
  wind: 1.35,
  numb: 9,
  places: [
    { name: 'Orchard', at: 75 },
    { name: 'Quarry', at: 130 },
    { name: 'Outpost', at: 185 },
  ],
};

export type Gear = 'claws' | 'rope' | 'wrap' | 'barbs' | 'feet';
export const GEAR: Record<Gear, { name: string; about: string }> = {
  claws: { name: 'Bark claws', about: 'Bark never breaks under you.' },
  rope: { name: 'Swing rope', about: 'You jump 1.4x as far.' },
  wrap: { name: 'Moss wraps', about: 'Grip comes back while you brace.' },
  barbs: { name: 'Barbed spear', about: 'Every hit counts twice.' },
  feet: { name: 'Light feet', about: 'Jumping costs no grip.' },
};

export interface Fx {
  type: 'stomp' | 'hit' | 'miss' | 'hurt' | 'fall' | 'spear' | 'lash' | 'break' | 'place' | 'scene' | 'say' | 'beat' | 'shake' | 'cut';
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  text?: string;
}

export interface Climb {
  time: number;
  /** Seconds the giant has walked: numbing the knee stops this clock. */
  walked: number;
  numb: number;
  scene: Scene;
  holds: Hold[];
  foes: Foe[];
  at: number;
  jump: { from: number; to: number; f: number } | null;
  fall: { x: number; y: number; to: number; f: number } | null;
  rest: number;
  grip: number;
  health: number;
  brace: boolean;
  spear: number;
  shake: number;
  beat: number;
  falls: number;
  lost: string[];
  phase: 'play' | 'won' | 'over';
  why: string;
  /** The enemy throw on its way: which hold, and how long until it lands. */
  aims: { foe: number; hold: number; left: number }[];
  fx: Fx[];
  gear: Gear[];
  /** Gear to pick one of. The giant waits for the choice. */
  offer: Gear[];
  /** Spindlings cut free. Each one leaves the knots at the heart weaker. */
  freed: number;
  seed: number;
}

const HIP = { x: 210, y: -640 };
const UPPER = 350;
const LOWER = 350;

export function rand(s: { seed: number }): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const bob = (walked: number) => -Math.abs(Math.sin((walked / CLIMB.cycle) * Math.PI * 2)) * 12;

/** Where one foot is, in the giant's frame. It stands for 0.6 of a cycle and swings for the rest. */
export function foot(walked: number, phase: number): { x: number; y: number; swing: boolean } {
  const p = (((walked / CLIMB.cycle + phase) % 1) + 1) % 1;
  if (p < 0.6) return { x: 95 - (p / 0.6) * 190, y: 0, swing: false };
  const f = (p - 0.6) / 0.4;
  const e = f * f * (3 - 2 * f);
  return { x: -95 + e * 190, y: -Math.sin(f * Math.PI) * 85, swing: true };
}

/** Hip, knee and foot of a leg whose hip sits at (hx, hy). */
export function legAt(walked: number, phase: number, hx: number, hy: number) {
  const f = foot(walked, phase);
  const hip = { x: hx, y: hy + bob(walked) };
  const ft = { x: hx + f.x, y: f.y - 24 };
  const dx = ft.x - hip.x;
  const dy = ft.y - hip.y;
  const d = Math.min(Math.hypot(dx, dy), UPPER + LOWER - 1);
  const a = Math.atan2(dy, dx);
  const bend = Math.acos((UPPER * UPPER + d * d - LOWER * LOWER) / (2 * UPPER * d));
  const knee = { x: hip.x + Math.cos(a - bend) * UPPER, y: hip.y + Math.sin(a - bend) * UPPER };
  return { hip, knee, foot: ft, swing: f.swing };
}

/** The top line of the back. */
export const backLine = (x: number) => -985 - 95 * Math.exp(-(((x + 60) / 260) ** 2)) + (x > 240 ? (x - 240) * 0.5 : 0) + (x < -380 ? (-380 - x) * 0.7 : 0);

/** How far apart the walls of the chest stand, from 0.48 (breathed out) to 1. */
export const chestWide = (s: { time: number }) => 0.74 + 0.26 * Math.sin((s.time / CLIMB.breath) * Math.PI * 2);

/** The three runs of bile down the chest, one after another. `left` counts down to the next one, and it runs for the first part of its turn. */
export function bileAt(s: { time: number }): { lane: number; left: number; running: boolean } {
  const turn = Math.floor(s.time / CLIMB.bile);
  const left = CLIMB.bile - (s.time % CLIMB.bile);
  return { lane: [-1, 1, 0, 1, -1, 0][turn % 6]!, left, running: left < 0.5 };
}

export function holdPos(s: Climb, h: Hold): { x: number; y: number } {
  if (h.part === 'chest') return { x: h.x * chestWide(s), y: h.y };
  if (h.part === 'heart') {
    const k = 1 + 0.03 * Math.max(0, 1 - s.beat * 3);
    return { x: h.x * k, y: h.y * k };
  }
  if (h.part === 'body') return { x: h.x, y: h.y + bob(s.walked) };
  const L = legAt(s.walked, 0, HIP.x, HIP.y);
  const [a, b] = h.part === 'shin' ? [L.foot, L.knee] : [L.knee, L.hip];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  return { x: a.x + ux * h.y - uy * h.x, y: a.y + uy * h.y + ux * h.x };
}

export const usable = (s: Climb, h: Hold) => h.gone <= 0 && h.scene === s.scene && !(h.kind === 'gill' && !gillOpen(s, h)) && !s.foes.some((f) => f.health > 0 && f.hold === h.id && (f.kind === 'guard' || f.kind === 'driver'));
export const gillOpen = (s: Climb, h: Hold) => (s.time / 3.4 + h.phase) % 1 < 0.66;
const reachOf = (s: Climb) => (s.gear.includes('rope') ? 1.4 : 1) * (s.scene === 'heart' ? CLIMB.heartReach : s.scene === 'leg' ? CLIMB.legReach : CLIMB.reach);

export function me(s: Climb): { x: number; y: number } {
  if (s.fall) {
    const to = holdPos(s, s.holds[s.fall.to]!);
    const f = s.fall.f;
    return { x: s.fall.x + (to.x - s.fall.x) * f + Math.sin(f * Math.PI) * 60, y: s.fall.y + (to.y - s.fall.y) * f + Math.sin(f * Math.PI) * 110 };
  }
  if (s.jump) {
    const a = holdPos(s, s.holds[s.jump.from]!);
    const b = holdPos(s, s.holds[s.jump.to]!);
    const f = s.jump.f;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f - Math.sin(f * Math.PI) * 16 };
  }
  return holdPos(s, s.holds[s.at]!);
}

/** Holds you could jump to right now. */
export function options(s: Climb): Hold[] {
  if (s.jump || s.fall || s.phase !== 'play') return [];
  const p = me(s);
  return s.holds.filter((h) => h.id !== s.at && usable(s, h) && Math.hypot(holdPos(s, h).x - p.x, holdPos(s, h).y - p.y) <= reachOf(s));
}

/** Seconds until the next shock that brace helps against, and how hard it is. */
export function nextJolt(s: Climb): { left: number; size: number } {
  if (s.scene === 'heart') return { left: CLIMB.beat - s.beat, size: CLIMB.beatJolt };
  if (s.scene === 'chest') {
    const b = bileAt(s);
    const mine = Math.abs(me(s).x - b.lane * 170 * chestWide(s)) < CLIMB.bileWide;
    return { left: mine && b.left > 0.5 ? b.left - 0.5 : 99, size: CLIMB.bileCost };
  }
  if (s.shake > 0 && s.shake <= 1.6) return { left: s.shake, size: CLIMB.shake };
  if (s.numb > 0) return { left: 99, size: 0 };
  const p = (s.walked / CLIMB.cycle) % 1;
  const part = s.holds[s.at]!.part;
  if (part !== 'body') return { left: (1 - p) * CLIMB.cycle, size: CLIMB.legJolt };
  return { left: (p < 0.5 ? 0.5 - p : 1 - p) * CLIMB.cycle, size: CLIMB.bodyJolt };
}

export function startClimb(seed: number): Climb {
  const s: Climb = {
    time: 0, walked: CLIMB.cycle * 0.05, numb: 0, scene: 'leg', holds: [], foes: [], at: 0, jump: null, fall: null, rest: 0, grip: 100, health: CLIMB.health,
    brace: false, spear: 0, shake: 0, beat: 0, falls: 0, lost: [], phase: 'play', why: '', aims: [], fx: [], gear: [], offer: [], freed: 0, seed,
  };
  const add = (part: Part, scene: Scene, x: number, y: number, kind: HoldKind = 'hold') => {
    s.holds.push({ id: s.holds.length, part, scene, x, y, kind, crack: 0, gone: 0, phase: rand(s) });
    return s.holds.length - 1;
  };
  const foe = (kind: Foe['kind'], scene: Scene, hold: number, health: number, x = 0, y = 0) =>
    s.foes.push({ id: s.foes.length, kind, scene, hold, to: hold, f: 0, x, y, health, max: health, wind: 1 + rand(s) * 1.5, flash: 0 });
  const j = (n: number) => (rand(s) - 0.5) * n;

  // The leg: a safe side with ledges and a quick side with bark that breaks. Which side is which changes at the knee.
  add('shin', 'leg', 0, 22, 'ledge');
  const side = rand(s) < 0.5 ? 1 : -1;
  for (const part of ['shin', 'thigh'] as const) {
    const safe = part === 'shin' ? side : -side;
    for (let i = 0; i < 5; i++) {
      const y = 82 + i * 61;
      const ledge = (part === 'shin' && i === 2) || (part === 'thigh' && (i === 0 || i === 3));
      add(part, 'leg', safe * (40 + j(12)), y + j(14), ledge ? 'ledge' : 'hold');
      if (i !== 1) add(part, 'leg', -safe * (38 + j(12)), y + 24 + j(14), 'bark');
      if (i === 1 || i === 3) add(part, 'leg', j(24), y + 34, 'hold');
    }
  }
  const legHolds = s.holds.length;
  foe('mite', 'leg', 4, 1);
  foe('mite', 'leg', legHolds - 5, 1);
  // The nerve behind the knee: off the way, and worth it.
  foe('nerve', 'leg', -1, 2, -60, 262);
  s.foes.at(-1)!.part = 'shin';
  const cocoon = (scene: Scene, part: Part, x: number, y: number) => {
    foe('cocoon', scene, -1, 2, x, y);
    s.foes.at(-1)!.part = part;
  };
  // The flank: gills that open and close.
  const rows = 6;
  for (let i = 0; i < rows; i++) {
    const y = -690 - i * 56;
    for (const [k, x] of [150, 225, 300].entries()) {
      const kind: HoldKind = i === 1 && k === 2 ? 'ledge' : i === 3 && k === 0 ? 'ledge' : (i + k) % 2 ? 'gill' : i === 4 && k === 2 ? 'bark' : 'hold';
      add('body', 'leg', x + j(22) + (i % 2 ? 18 : -18), y + j(12), kind);
    }
  }
  // Off to the side of the flank: a captive.
  add('body', 'leg', 82, -812, 'hold');
  add('body', 'leg', 30, -868, 'bark');
  cocoon('leg', 'body', -18, -800);
  const top = add('body', 'leg', 235, backLine(235) + 6, 'ledge');
  foe('mite', 'leg', top - 6, 1);
  // The back.
  s.holds[top]!.phase = -1;
  let last = top;
  for (let i = 1; i <= 9; i++) {
    const x = 235 - i * 74;
    const kind: HoldKind = i % 3 === 0 ? 'ledge' : 'hold';
    last = add('body', 'back', x + j(16), backLine(x) + 10, kind);
    if (i % 3 !== 0) add('body', 'back', x + 30 + j(16), backLine(x) - 72 + j(10), i % 3 === 1 ? 'bark' : 'hold');
    else add('body', 'back', x + j(16), backLine(x) + 88, 'gill');
    if (i === 4 || i === 7) foe('guard', 'back', last, 2);
    if (i === 9) foe('guard', 'back', last + 1, 2);
    if (i === 5) foe('mite', 'back', last, 1);
  }
  s.holds[last]!.phase = -2; // the wound
  add('body', 'back', -150, backLine(-150) + 112, 'hold');
  cocoon('back', 'body', -205, backLine(-209) + 178);
  // The chest: down between walls that breathe. Neither wall goes all the way, so you cross when it breathes out.
  add('chest', 'chest', -170, 0, 'ledge');
  for (let i = 1; i <= 13; i++) {
    const y = i * 72;
    if (i <= 6 || i >= 10) add('chest', 'chest', -170 + j(14), y + j(12), i === 11 ? 'ledge' : i % 3 === 2 ? 'bark' : 'hold');
    if (i >= 3 && i <= 11) add('chest', 'chest', 170 + j(14), y + j(12), i === 6 ? 'ledge' : i % 4 === 0 ? 'bark' : 'hold');
    if (i === 4 || i === 5 || i === 9 || i === 10) add('chest', 'chest', j(16), y + 20 + j(12), 'hold');
  }
  cocoon('chest', 'chest', -160, 6 * 72 + 92);
  foe('mite', 'chest', s.holds.length - 8, 1);
  s.holds[add('chest', 'chest', 0, 14 * 72 + 8, 'ledge')]!.phase = -3;
  for (const x of [-95, 95]) add('chest', 'chest', x, 13 * 72 + 44, 'hold');
  // The heart: two rings of holds around it.
  const ring = (n: number, r: number, turn: number, ledges: number[]) => {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + turn;
      add('heart', 'heart', Math.cos(a) * r * 0.94, Math.sin(a) * r, ledges.includes(i) ? 'ledge' : i % 4 === 1 ? 'bark' : 'hold');
    }
  };
  ring(14, 300, 0, [0, 4, 7, 10]);
  ring(10, 195, 0.3, []);
  for (const a of [0.5, 2.6, 4.7]) foe('knot', 'heart', -1, 3, Math.cos(a + 1.2) * 108, Math.sin(a + 1.2) * 108);
  foe('driver', 'heart', -1, 6, 0, -410);
  return s;
}

/** Where a creature is right now. */
export function foePos(s: Climb, f: Foe): { x: number; y: number } {
  if (f.part) return holdPos(s, { part: f.part, x: f.x, y: f.y } as Hold);
  if (f.hold < 0) return { x: f.x, y: f.y };
  const a = holdPos(s, s.holds[f.hold]!);
  if (f.to === f.hold) return a;
  const b = holdPos(s, s.holds[f.to]!);
  return { x: a.x + (b.x - a.x) * f.f, y: a.y + (b.y - a.y) * f.f };
}

/** Everything you can hit from here. */
export function inRange(s: Climb): Foe[] {
  if (s.jump || s.fall || s.phase !== 'play') return [];
  const p = me(s);
  const knots = s.foes.some((f) => f.kind === 'knot' && f.health > 0);
  return s.foes.filter((f) => {
    if (f.scene !== s.scene || f.health <= 0 || (f.kind === 'driver' && knots)) return false;
    const q = foePos(s, f);
    return Math.hypot(q.x - p.x, q.y - p.y) <= (f.kind === 'cocoon' ? 115 : f.kind === 'knot' || f.kind === 'nerve' ? 145 : CLIMB.spear);
  });
}

export function jumpTo(s: Climb, id: number): boolean {
  if (s.brace || !options(s).some((h) => h.id === id)) return false;
  s.jump = { from: s.at, to: id, f: 0 };
  s.grip -= s.holds[s.at]!.kind === 'ledge' || s.gear.includes('feet') ? 0 : CLIMB.jumpCost;
  return true;
}

export function strike(s: Climb, id: number): boolean {
  const f = inRange(s).find((x) => x.id === id);
  if (!f || s.spear > 0 || s.brace) return false;
  s.spear = CLIMB.spearWait;
  const a = me(s);
  const b = foePos(s, f);
  s.fx.push({ type: 'spear', x: a.x, y: a.y, x2: b.x, y2: b.y });
  f.health = Math.max(0, f.health - (s.gear.includes('barbs') ? 2 : 1));
  f.flash = 1;
  s.fx.push({ type: 'hit', x: b.x, y: b.y });
  if (f.health > 0) return true;
  s.aims = s.aims.filter((x) => x.foe !== f.id);
  if (f.kind === 'nerve') {
    s.numb = CLIMB.numb;
    s.fx.push({ type: 'say', x: b.x, y: b.y, text: `The knee goes numb. The giant stands still for ${CLIMB.numb} seconds.` });
  }
  if (f.kind === 'cocoon') {
    s.freed++;
    s.fx.push({ type: 'cut', x: b.x, y: b.y });
    s.fx.push({ type: 'say', x: b.x, y: b.y, text: `A Spindling is free. Each knot at the heart now takes ${4 - s.freed} hits.` });
  }
  if (f.kind === 'knot') {
    const left = s.foes.filter((x) => x.kind === 'knot' && x.health > 0).length;
    s.fx.push({ type: 'cut', x: b.x, y: b.y });
    s.fx.push({ type: 'say', x: b.x, y: b.y, text: left ? `A knot comes loose. ${left} left.` : 'The loom falls apart. The driver is hanging on like you now.' });
    if (!left) {
      const d = s.foes.find((x) => x.kind === 'driver')!;
      d.hold = d.to = farHold(s);
      d.wind = 1.6;
    }
  }
  if (f.kind === 'driver') s.phase = 'won';
  return true;
}

function farHold(s: Climb): number {
  const p = me(s);
  const outer = s.holds.filter((h) => h.scene === 'heart' && h.id !== s.at && h.gone <= 0 && Math.hypot(h.x, h.y) > 240);
  outer.sort((a, b) => Math.abs(Math.hypot(a.x - p.x, a.y - p.y) - 330) - Math.abs(Math.hypot(b.x - p.x, b.y - p.y) - 330));
  return outer[Math.floor(rand(s) * 3)]!.id;
}

function harm(s: Climb, why: string) {
  const p = me(s);
  s.health--;
  s.fx.push({ type: 'hurt', x: p.x, y: p.y, text: '-1' });
  if (s.health <= 0) {
    s.phase = 'over';
    s.why = why;
  }
}

function slip(s: Climb) {
  if (s.fall || s.phase !== 'play') return;
  const p = me(s);
  s.falls++;
  harm(s, 'The last fall was one too many.');
  s.fx.push({ type: 'fall', x: p.x, y: p.y });
  s.jump = null;
  s.fall = { x: p.x, y: p.y, to: s.rest, f: 0 };
}

function jolt(s: Climb, size: number, ledgeToo = false) {
  if (s.fall || size <= 0) return;
  const onLedge = !s.jump && s.holds[s.at]!.kind === 'ledge';
  if (onLedge && !ledgeToo) return;
  const cost = s.brace && !s.jump ? CLIMB.bracedJolt : onLedge ? size * 0.6 : size;
  s.grip -= cost;
  const p = me(s);
  if (cost > CLIMB.bracedJolt) s.fx.push({ type: 'miss', x: p.x, y: p.y, text: `-${Math.round(cost)} grip` });
}

/** Skips ahead, for testing one part. */
export function skipTo(s: Climb, scene: 'back' | 'chest' | 'heart') {
  goTo(s, scene, s.holds.find((h) => (scene === 'back' ? h.phase === -1 : h.scene === scene))!.id);
}

function goTo(s: Climb, scene: Scene, hold: number) {
  s.scene = scene;
  s.at = s.rest = hold;
  s.jump = null;
  s.aims = [];
  s.grip = CLIMB.grip;
  s.shake = scene === 'back' ? 9 : 0;
  s.beat = 0;
  for (const f of s.foes) if (f.scene === scene) f.wind = Math.max(f.wind, 2) + (f.id % 3) * 0.5;
  const left = (Object.keys(GEAR) as Gear[]).filter((x) => !s.gear.includes(x));
  while (left.length > 3) left.splice(Math.floor(rand(s) * left.length), 1);
  s.offer = left;
  s.fx.push({ type: 'scene', x: 0, y: 0, text: { leg: 'The leg', back: 'The back', chest: 'The chest', heart: 'The heart' }[scene] });
  if (scene === 'heart') for (const f of s.foes) if (f.kind === 'knot') f.health = f.max = 4 - s.freed;
}

export function takeGear(s: Climb, g: Gear) {
  if (!s.offer.includes(g)) return;
  s.gear.push(g);
  s.offer = [];
}

export function tick(s: Climb, dt: number) {
  if (s.phase !== 'play' || s.offer.length) return;
  s.time += dt;
  s.spear = Math.max(0, s.spear - dt);
  const before = s.walked;
  if (s.numb > 0) s.numb -= dt;
  else s.walked += dt;

  // The steps.
  const half = CLIMB.cycle / 2;
  if (Math.floor(before / half) !== Math.floor(s.walked / half)) {
    const ours = Math.floor(s.walked / half) % 2 === 0;
    if (s.scene === 'leg' || s.scene === 'back') {
      const f = legAt(s.walked, 0, HIP.x, HIP.y).foot;
      s.fx.push({ type: 'stomp', x: ours ? f.x : -260, y: 0 });
      jolt(s, s.holds[s.at]!.part === 'body' ? CLIMB.bodyJolt : ours ? CLIMB.legJolt : 0);
    }
  }
  for (const place of CLIMB.places)
    if (s.walked >= place.at && !s.lost.includes(place.name)) {
      s.lost.push(place.name);
      s.fx.push({ type: 'place', x: 0, y: 0, text: place.name });
    }
  if (s.lost.length === CLIMB.places.length) {
    s.phase = 'over';
    s.why = 'The giant has walked over all three places.';
    return;
  }

  if (s.scene === 'back') {
    s.shake -= dt;
    if (s.shake <= 0) {
      s.shake = 10 + rand(s) * 3;
      s.fx.push({ type: 'shake', x: 0, y: 0 });
      jolt(s, CLIMB.shake, true);
    }
  }
  if (s.scene === 'chest') {
    const was = bileAt({ time: s.time - dt });
    const b = bileAt(s);
    if (!was.running && b.running) {
      s.fx.push({ type: 'shake', x: b.lane * 170 * chestWide(s), y: 0, text: 'bile' });
      if (Math.abs(me(s).x - b.lane * 170 * chestWide(s)) < CLIMB.bileWide) jolt(s, CLIMB.bileCost, true);
    }
  }
  if (s.scene === 'heart') {
    s.beat += dt;
    if (s.beat >= CLIMB.beat) {
      s.beat = 0;
      s.fx.push({ type: 'beat', x: 0, y: 0 });
      const p = me(s);
      jolt(s, Math.hypot(p.x, p.y) < 245 ? CLIMB.beatJolt : CLIMB.beatJolt / 2);
    }
  }

  for (const h of s.holds) {
    if (h.gone > 0) h.gone -= dt;
    if (h.crack > 0) {
      h.crack -= dt;
      if (h.crack <= 0) {
        h.gone = 6;
        const p = holdPos(s, h);
        s.fx.push({ type: 'break', x: p.x, y: p.y });
        if (s.at === h.id && !s.jump && !s.fall) slip(s);
      }
    }
  }

  // The climber.
  if (s.fall) {
    s.fall.f += dt / 0.8;
    if (s.fall.f >= 1) {
      s.at = s.fall.to;
      s.fall = null;
      s.grip = CLIMB.grip;
    }
  } else if (s.jump) {
    s.jump.f += dt / CLIMB.jump;
    if (s.jump.f >= 1) {
      const to = s.holds[s.jump.to]!;
      s.jump = null;
      s.at = to.id;
      if (!usable(s, to)) slip(s);
      else {
        if (to.kind === 'bark' && to.crack <= 0 && !s.gear.includes('claws')) to.crack = 1.5;
        if (to.kind === 'ledge') s.rest = to.id;
        if (to.phase === -1 && s.scene === 'leg') goTo(s, 'back', to.id);
        if (to.phase === -2) goTo(s, 'chest', s.holds.find((h) => h.scene === 'chest')!.id);
        if (to.phase === -3) goTo(s, 'heart', s.holds.find((h) => h.scene === 'heart')!.id);
      }
    }
  } else {
    const h = s.holds[s.at]!;
    if (h.kind === 'ledge') s.grip = Math.min(CLIMB.grip, s.grip + CLIMB.rest * dt);
    else {
      const swinging = (h.part === 'shin' || h.part === 'thigh') && s.numb <= 0 && foot(s.walked, 0).swing;
      s.grip -= (s.brace ? (s.gear.includes('wrap') ? -14 : CLIMB.braced) : CLIMB.hang + (swinging ? CLIMB.swing : 0)) * dt;
    }
    if (h.kind === 'gill' && !gillOpen(s, h)) {
      s.fx.push({ type: 'miss', x: me(s).x, y: me(s).y, text: 'The gill shuts' });
      slip(s);
    }
  }
  if (s.grip <= 0 && !s.fall) slip(s);
  s.grip = Math.min(CLIMB.grip, Math.max(0, s.grip));

  creatures(s, dt);
}

function creatures(s: Climb, dt: number) {
  const p = me(s);
  const knots = s.foes.filter((f) => f.kind === 'knot' && f.health > 0).length;
  for (const f of s.foes) {
    f.flash = Math.max(0, f.flash - dt * 4);
    if (f.scene !== s.scene || f.health <= 0 || s.phase !== 'play') continue;
    const q = foePos(s, f);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (f.kind === 'mite') {
      if (f.to !== f.hold) {
        f.f += dt / 1.1;
        if (f.f >= 1) [f.hold, f.f] = [f.to, 0];
      } else {
        f.wind -= dt;
        if (f.wind <= 0) {
          f.wind = 0.5 + rand(s) * 0.7;
          const near = s.holds.filter((h) => h.id !== f.hold && h.scene === f.scene && h.gone <= 0 && h.kind !== 'ledge' && Math.hypot(holdPos(s, h).x - q.x, holdPos(s, h).y - q.y) < 125);
          near.sort((a, b) => Math.hypot(holdPos(s, a).x - p.x, holdPos(s, a).y - p.y) - Math.hypot(holdPos(s, b).x - p.x, holdPos(s, b).y - p.y));
          const to = near[d < 320 && rand(s) < 0.7 ? 0 : Math.floor(rand(s) * near.length)];
          if (to) f.to = to.id;
        }
      }
      if (d < 26 && !s.fall && s.holds[s.at]!.kind !== 'ledge') {
        s.grip -= 28;
        f.health = 0;
        s.fx.push({ type: 'miss', x: p.x, y: p.y, text: '-28 grip' });
      }
      continue;
    }
    if (f.kind !== 'guard' && f.kind !== 'driver') continue;
    if (f.kind === 'driver' && knots) {
      // The loom swings around the heart after you.
      const a = Math.atan2(f.y, f.x);
      const want = Math.atan2(p.y, p.x);
      const turn = Math.atan2(Math.sin(want - a), Math.cos(want - a));
      const to = a + Math.max(-0.55 * dt, Math.min(0.55 * dt, turn));
      f.x = Math.cos(to) * 395;
      f.y = Math.sin(to) * 415;
    }
    if (s.aims.some((x) => x.foe === f.id)) continue;
    f.wind -= dt;
    const range = f.kind === 'guard' ? 380 : 900;
    if (f.wind > 0 || d > range || s.fall) continue;
    if (f.kind === 'driver' && !knots && rand(s) < 0.45) {
      f.hold = f.to = farHold(s);
      f.wind = 1.1;
      continue;
    }
    const target = s.jump ? s.jump.to : s.at;
    s.aims.push({ foe: f.id, hold: target, left: CLIMB.wind });
    f.wind = f.kind === 'guard' ? 2.6 : knots === 3 ? 2.2 : knots ? 1.6 : 1.5;
  }
  for (const a of s.aims) {
    a.left -= dt;
    if (a.left > 0) continue;
    const f = s.foes[a.foe]!;
    const from = foePos(s, f);
    const to = holdPos(s, s.holds[a.hold]!);
    s.fx.push({ type: f.kind === 'guard' ? 'spear' : 'lash', x: from.x, y: from.y, x2: to.x, y2: to.y });
    if (s.at === a.hold && !s.jump && !s.fall) harm(s, f.kind === 'guard' ? 'A colonizer spear found you.' : 'The driver caught you with the silk.');
  }
  s.aims = s.aims.filter((a) => a.left > 0);
}
