import { hexKey, hexToPixel, parseHexKey, pixelToHex, type Hex, type Point } from '../../hex/hex';
import { drawFigure, drawMask, drawMound } from './art';
import { AREAS, FOES, HEROES, type FoeKind, type HeroKind } from './data';
import { hear } from './sound';
import { intent, type Ev, type Fight, type Tile, type Unit } from './rules';

// Draws the fight and the overland on one canvas. Positions are in hex sizes: 1 is the distance from a hex's center to
// its corner. The fight can sit on its own or be set down small inside an overland hex, so the camera can fly into it.

type C = CanvasRenderingContext2D;
const S3 = Math.sqrt(3);
const TAU = Math.PI * 2;
const px = (h: Hex) => hexToPixel(h, 1);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function hexPath(c: C, x: number, y: number, s: number) {
  c.beginPath();
  c.moveTo(x + s, y);
  c.lineTo(x + s / 2, y + (s * S3) / 2);
  c.lineTo(x - s / 2, y + (s * S3) / 2);
  c.lineTo(x - s, y);
  c.lineTo(x - s / 2, y - (s * S3) / 2);
  c.lineTo(x + s / 2, y - (s * S3) / 2);
  c.closePath();
}

/** Soft round blobs, painted once for each color. */
const blobs = new Map<string, HTMLCanvasElement>();
function blob(c: C, color: string, x: number, y: number, r: number, alpha: number) {
  let b = blobs.get(color);
  if (!b) {
    b = document.createElement('canvas');
    b.width = b.height = 64;
    const g = b.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, `rgba(${color},1)`);
    grad.addColorStop(0.45, `rgba(${color},.55)`);
    grad.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    blobs.set(color, b);
  }
  if (alpha <= 0 || r <= 0) return;
  c.globalAlpha = Math.min(1, alpha);
  c.drawImage(b, x - r, y - r, r * 2, r * 2);
  c.globalAlpha = 1;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  drag: number;
  age: number;
  life: number;
  size: number;
  grow: number;
  color: string;
  form: 'dot' | 'blob' | 'shard' | 'ring' | 'arc' | 'star';
  spin: number;
}

interface Figure {
  u: Unit;
  x: number;
  y: number;
  hp: number;
  shown: number;
  poison: number;
  burn: number;
  facing: number;
  look: number;
  flash: number;
  squash: number;
  go: number;
  hit: number;
  lean: Point;
  alpha: number;
  under: number;
  dazed: boolean;
  swell: number;
  holds: string | null;
  tell: Hex[];
  /** 0 to 1 while it gathers itself before a move. */
  wind: number;
  dead: boolean;
  seed: number;
}

interface Tween {
  at: number;
  dur: number;
  step(k: number): void;
  end?(): void;
}

interface Shot {
  from: Point;
  to: Point;
  arc: number;
  at: number;
  dur: number;
  how: Extract<Ev, { t: 'shot' }>['how'];
}

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  big: number;
}

const FIRE = '255,122,30';
const EMBER = '255,196,84';
const GAS = '150,190,60';
const GASDEEP = '110,84,150';
const SMOKE = '70,62,58';

export interface Marks {
  selected?: string;
  walk?: Map<string, Hex[]>;
  /** Hexes an armed act can be aimed at. */
  aim?: Set<string>;
  /** Creatures that a tap would hit, with the damage it would do. */
  targets?: Map<string, string>;
  spot?: Hex | null;
}

const body = document.createElement('canvas');
const rim = document.createElement('canvas');

export class FightView {
  figures = new Map<string, Figure>();
  tiles: Map<string, Tile>;
  ground = new Map<string, { fire: number; gas: number; fireK: number; gasK: number }>();
  particles: Particle[] = [];
  floaters: Floater[] = [];
  masks: { x: number; y: number; turn: number; size: number; glyph: string }[] = [];
  /** Red at the edges of the board when one of yours is hurt. */
  alarm = 0;
  shots: Shot[] = [];
  tweens: Tween[] = [];
  marks: Marks = {};
  time = 0;
  shake = 0;
  stop = 0;
  speed = 1;
  tint = 0;
  busy = false;
  hexes: Hex[];
  private queue: Ev[] = [];
  private wait = 0;
  private done: (() => void) | null = null;
  onChange: () => void = () => {};
  onTurn: (who: 'you' | 'them', round: number) => void = () => {};

  fight: Fight;

  constructor(fight: Fight) {
    this.fight = fight;
    this.tiles = new Map(fight.tiles);
    this.hexes = [...this.tiles.keys()].map(parseHexKey).sort((a, b) => px(a).y - px(b).y);
    fight.units.forEach((u, i) => this.enter(u, 200 + i * 70));
  }

  /** Puts someone on the board, rising out of the ground. */
  private enter(u: Unit, delay: number) {
    const p = px(u.at);
    this.figures.set(u.id, {
        u, x: p.x, y: p.y, hp: u.hp, shown: u.hp, poison: u.poison, burn: u.burn, facing: u.facing, look: u.side === 'hero' ? -1 : 1,
        flash: 0, squash: 0, go: 0, hit: 0, lean: { x: 0, y: 0 }, alpha: 0, under: u.under ? 1 : 0, dazed: false, swell: 0, holds: null, tell: u.tell, wind: 0, dead: u.hp <= 0, seed: this.figures.size * 1.37,
    });
    const f = this.figures.get(u.id)!;
    this.tween(420, (k) => {
      f.alpha = k;
      f.squash = Math.sin(k * Math.PI) * 0.18;
    }, undefined, delay);
  }

  tween(ms: number, step: (k: number) => void, end?: () => void, delay = 0) {
    this.tweens.push({ at: this.time + delay / 1000, dur: ms / 1000, step, end });
  }

  play(ev: Ev[], done: () => void) {
    this.queue = ev;
    this.done = done;
    this.busy = true;
    this.wait = 0;
  }

  update(dt: number) {
    if (this.stop > 0) {
      this.stop -= dt;
      dt *= 0.08;
    }
    dt *= this.speed;
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.alarm = Math.max(0, this.alarm - dt * 2.4);
    const now = this.time;
    for (const w of [...this.tweens]) {
      if (now < w.at) continue;
      const k = clamp((now - w.at) / w.dur);
      w.step(k);
      if (k === 1) {
        this.tweens.splice(this.tweens.indexOf(w), 1);
        w.end?.();
      }
    }
    for (const p of this.particles) {
      p.age += dt;
      // An arc keeps its start and its width where the others keep their speed.
      if (p.form === 'arc') continue;
      p.vy += p.g * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
    for (const f of this.floaters) f.age += dt;
    this.floaters = this.floaters.filter((f) => f.age < 1.1);
    for (const f of this.figures.values()) {
      f.shown += (f.hp - f.shown) * Math.min(1, dt * 7);
      f.flash = Math.max(0, f.flash - dt * 6);
      const p = this.head(f);
      if (!f.dead && f.under < 0.5) {
        if (f.burn > 0 && Math.random() < dt * 22) this.spit(p.x + (Math.random() - 0.5) * 0.7, p.y + 0.3 + Math.random() * 0.6, 1, EMBER, { up: 1.6, life: 0.6, size: 0.16, form: 'blob', wide: 0.3 });
        if (f.poison > 0 && Math.random() < dt * (3 + f.poison)) this.spit(p.x + (Math.random() - 0.5) * 0.7, p.y + 0.4 + Math.random() * 0.5, 1, '#a9cf3a', { up: 0.7, life: 0.8, size: 0.06, form: 'dot', wide: 0.1 });
      }
    }
    for (const g of this.ground.values()) {
      g.fireK += ((g.fire > 0 ? 1 : 0) - g.fireK) * Math.min(1, dt * 7);
      g.gasK += ((g.gas > 0 ? 1 : 0) - g.gasK) * Math.min(1, dt * 4);
    }
    let fires = 0;
    for (const g of this.ground.values()) if (g.fire > 0) fires++;
    this.tint += (clamp(fires / 8) - this.tint) * Math.min(1, dt * 3);
    if (fires && Math.random() < dt * fires * 5) {
      const lit = [...this.ground].filter(([, g]) => g.fire > 0);
      const at = px(parseHexKey(lit[Math.floor(Math.random() * lit.length)][0]));
      this.spit(at.x + (Math.random() - 0.5), at.y - 0.3, 1, '#ffd27a', { up: 1.5, life: 1.2, size: 0.045, form: 'dot', wide: 0.6 });
    }
    if (this.busy) {
      this.wait -= dt;
      while (this.wait <= 0 && this.queue.length) this.wait += this.start(this.queue.shift()!) / 1000;
      if (!this.queue.length && this.wait <= 0) {
        this.busy = false;
        const d = this.done;
        this.done = null;
        d?.();
      }
    }
  }

  private head(f: Figure): Point {
    return { x: f.x, y: f.y - 1.1 };
  }

  spit(x: number, y: number, n: number, color: string, o: { up?: number; out?: number; life?: number; size?: number; form?: Particle['form']; wide?: number; g?: number; grow?: number; dir?: number; cone?: number }) {
    const count = calm() ? Math.ceil(n / 3) : n;
    for (let i = 0; i < count; i++) {
      const a = o.dir === undefined ? Math.random() * TAU : o.dir + (Math.random() - 0.5) * (o.cone ?? 1);
      const v = (o.out ?? 0) * (0.35 + Math.random() * 0.75);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * v + (Math.random() - 0.5) * (o.wide ?? 0) * 2,
        vy: Math.sin(a) * v * 0.8 - (o.up ?? 0) * (0.6 + Math.random() * 0.6),
        g: o.g ?? 0, drag: o.out ? 2.6 : 0.6, age: 0, life: (o.life ?? 0.6) * (0.7 + Math.random() * 0.6),
        size: (o.size ?? 0.08) * (0.6 + Math.random() * 0.8), grow: o.grow ?? 0, color, form: o.form ?? 'dot', spin: Math.random() * 9 - 4.5,
      });
    }
  }

  private ring(x: number, y: number, color: string, size: number, life = 0.4) {
    this.particles.push({ x, y, vx: 0, vy: 0, g: 0, drag: 0, age: 0, life, size, grow: 0, color, form: 'ring', spin: 0 });
  }

  private say(x: number, y: number, text: string, color: string, big = 1) {
    // Stack above anything said here a moment ago.
    const near = this.floaters.filter((f) => f.age < 0.5 && Math.abs(f.x - x) < 0.9 && Math.abs(f.y - y) < 1.4).length;
    this.floaters.push({ x, y: y - near * 0.42, text, color, age: 0, big });
  }

  /** Starts one event and answers how long to wait before the next, in ms. */
  private start(e: Ev): number {
    hear(e);
    const f = 'id' in e ? this.figures.get(e.id) : undefined;
    switch (e.t) {
      case 'turn':
        this.onTurn(e.who, e.round);
        return e.who === 'them' ? 260 : 60;
      case 'face':
        f!.facing = e.facing;
        this.turn(f!, e.facing);
        return 0;
      case 'walk': {
        const from = { x: f!.x, y: f!.y };
        const to = px(e.to);
        if (e.how !== 'push' && e.how !== 'pull') this.look(f!, to.x - from.x);
        const far = Math.hypot(to.x - from.x, to.y - from.y);
        const ms = e.how === 'walk' ? 170 : e.how === 'hop' ? 210 : e.how === 'push' ? 190 : e.how === 'pull' ? 260 : 220 + far * 70;
        this.tween(ms, (k) => {
          const s = e.how === 'walk' ? k : e.how === 'push' ? easeOut(k) : easeInOut(k);
          f!.x = lerp(from.x, to.x, s);
          f!.y = lerp(from.y, to.y, s);
          f!.go = e.how === 'push' || e.how === 'pull' || k === 1 ? 0 : e.how === 'fly' ? Math.sin(k * Math.PI) : k;
          f!.lean.x = e.how === 'push' ? Math.sin(k * Math.PI) * Math.sign(to.x - from.x || 1) * 0.3 : 0;
          if (e.how === 'fly' && f!.u.kind === 'moth' && Math.random() < 0.7) this.spit(f!.x, f!.y - 0.8, 1, GASDEEP, { life: 1, size: 0.24, form: 'blob', g: 0.7, wide: 0.2 });
        }, () => {
          if (e.how === 'push') this.spit(to.x, to.y, 7, '#a08c68', { out: 1.6, life: 0.4, size: 0.09 });
          else this.spit(to.x, to.y, 2, '#b9a47c', { out: 0.7, life: 0.3, size: 0.06 });
          if (this.tiles.get(hexKey(e.to)) === 'water') {
            this.spit(to.x, to.y, 8, '#d8eef0', { up: 2, wide: 0.8, g: 7, life: 0.5, size: 0.07 });
            this.ring(to.x, to.y, '#e5f6f6', 0.9, 0.6);
          }
        });
        return ms * (e.how === 'push' ? 0.75 : 0.94);
      }
      case 'strike': {
        const to = px(e.at);
        const a = Math.atan2(to.y - f!.y, to.x - f!.x);
        if (e.how !== 'sweep') this.look(f!, to.x - f!.x);
        const lunge = e.how === 'spear' ? 0.35 : e.how === 'sweep' ? 0 : 0.62;
        const heavy = e.how === 'club' || e.how === 'sweep';
        this.tween(120, (k) => {
          f!.hit = -0.35 * k;
          f!.lean.x = -Math.cos(a) * 0.16 * k;
          f!.lean.y = -Math.sin(a) * 0.12 * k;
        });
        this.tween(75, (k) => {
          f!.hit = lerp(-0.35, 1, k);
          f!.lean.x = lerp(-0.16, lunge, k) * Math.cos(a);
          f!.lean.y = lerp(-0.12, lunge * 0.8, k) * Math.sin(a);
        }, () => {
          if (heavy) this.slash(f!, a, e.how === 'sweep');
          if (e.how === 'spear') this.spear(f!, to);
        }, 120);
        this.tween(260, (k) => {
          f!.hit = 1 - easeOut(k);
          f!.lean.x = (1 - easeOut(k)) * lunge * Math.cos(a);
          f!.lean.y = (1 - easeOut(k)) * lunge * 0.8 * Math.sin(a);
        }, undefined, 230);
        return 195;
      }
      case 'shot': {
        const to = px(e.to);
        const from = { x: f!.x, y: f!.y - 0.9 };
        this.look(f!, to.x - from.x);
        const far = Math.hypot(to.x - from.x, to.y - from.y);
        const draw = e.how === 'tongue' ? 60 : e.how === 'pot' ? 120 : 170;
        const ms = e.how === 'pot' ? 330 + far * 25 : e.how === 'tongue' ? 230 : 70 + far * 28;
        this.tween(draw, (k) => (f!.hit = k));
        this.tween(160, (k) => (f!.hit = 1 - k), undefined, draw);
        const aim = { x: to.x, y: to.y - (e.how === 'pot' || e.how === 'firearrow' ? 0.1 : 0.7) };
        this.shots.push({ from, to: aim, arc: e.how === 'pot' ? 2.2 : e.how === 'tongue' ? 0 : 0.25, at: this.time + draw / 1000, dur: ms / 1000, how: e.how });
        return draw + ms * (e.how === 'tongue' ? 0.45 : 0.97);
      }
      case 'hurt':
        this.pain(f!, e);
        return e.how === 'poison' || e.how === 'fire' ? 170 : 130;
      case 'note': {
        const p = this.head(f!);
        this.say(p.x, p.y - 0.5, e.text, e.tone === 'good' ? '#e9ffb8' : e.tone === 'bad' ? '#ffc2a3' : '#f6ecd2', 0.72);
        if (e.text === 'Shell') {
          this.ring(f!.x, f!.y - 0.6, '#fff3cf', 0.9, 0.25);
          this.spit(f!.x, f!.y - 0.7, 8, '#ffe39a', { out: 4, life: 0.25, size: 0.05, form: 'shard' });
        }
        return 90;
      }
      case 'status':
        f!.poison = e.poison;
        f!.burn = e.burn;
        return 0;
      case 'ground': {
        const old = this.ground.get(e.key);
        this.ground.set(e.key, { fire: e.fire, gas: e.gas, fireK: old?.fireK ?? 0, gasK: old?.gasK ?? 0 });
        this.tiles.set(e.key, e.tile);
        if (e.fire && !old?.fire) {
          const p = px(parseHexKey(e.key));
          this.spit(p.x, p.y, 5, EMBER, { up: 2.2, wide: 0.8, life: 0.45, size: 0.2, form: 'blob' });
          return 35;
        }
        return e.gas && !old?.gas ? 25 : 0;
      }
      case 'burst':
        this.blow(px(e.at), e.radius, e.how);
        return e.how === 'gas' ? 260 : e.how === 'blast' ? 55 : 90;
      case 'tell':
        f!.tell = e.hexes;
        return e.hexes.length ? 160 : 0;
      case 'under': {
        const p = px(e.at);
        if (e.under && f!.under > 0.5) {
          const from = { x: f!.x, y: f!.y };
          this.tween(420, (k) => {
            f!.x = lerp(from.x, p.x, easeInOut(k));
            f!.y = lerp(from.y, p.y, easeInOut(k));
            if (Math.random() < 0.5) this.spit(f!.x, f!.y, 1, '#8a6c4a', { up: 1.2, wide: 0.5, g: 6, life: 0.4, size: 0.09 });
          });
          return 420;
        }
        f!.x = p.x;
        f!.y = p.y;
        f!.dazed = e.dazed;
        this.blow(p, 0, 'dirt');
        const a = f!.under;
        this.tween(240, (k) => {
          f!.under = lerp(a, e.under ? 1 : 0, easeOut(k));
          f!.squash = Math.sin(k * Math.PI) * -0.3;
        });
        return 260;
      }
      case 'swell':
        f!.swell = e.n;
        this.tween(300, (k) => (f!.squash = Math.sin(k * Math.PI * 3) * 0.16 * (1 - k)));
        return 110;
      case 'hold':
        f!.holds = e.target;
        return 60;
      case 'wind': {
        if (f!.under > 0.5) return 60;
        const color = FOES[f!.u.kind as FoeKind].glyph;
        this.ring(f!.x, f!.y + 0.2, color, 1.15, 0.35);
        this.tween(230, (k) => {
          f!.wind = Math.sin(k * Math.PI);
          f!.squash = f!.wind * 0.14;
        });
        return 210;
      }
      case 'arrive': {
        this.enter(e.unit, 0);
        const p = px(e.unit.at);
        const color = FOES[e.unit.kind as FoeKind].glyph;
        this.ring(p.x, p.y, color, 2, 0.6);
        this.spit(p.x, p.y, 18, color, { up: 3, wide: 1, g: 4, life: 0.8, size: 0.1, form: 'shard' });
        this.say(p.x, p.y - 1.6, e.unit.name, '#f6ecd2', 0.8);
        this.shake = Math.max(this.shake, 0.4);
        return 420;
      }
      case 'heal': {
        f!.hp = e.hp;
        this.onChange();
        this.say(f!.x, f!.y - 1.2, `+${e.n}`, '#c8f0a0', 0.85);
        this.spit(f!.x, f!.y, 8, '#c8f0a0', { up: 1.6, wide: 0.6, life: 0.8, size: 0.07 });
        return 70;
      }
      case 'dead': {
        if (f!.u.side === 'foe') this.drop(f!);
        f!.dead = true;
        this.stop = Math.max(this.stop, 0.09);
        this.shake = Math.max(this.shake, 0.6);
        const mark = f!.u.side === 'foe' ? FOES[f!.u.kind as FoeKind].glyph : '#f3ecdc';
        this.ring(f!.x, f!.y - 0.4, mark, 1.6, 0.5);
        this.spit(f!.x, f!.y - 0.8, 22, mark, { out: 3.2, up: 1, g: 3, life: 0.9, size: 0.1, form: 'shard' });
        this.spit(f!.x, f!.y - 0.8, 9, '#e2b364', { out: 2.4, up: 1.8, g: 6, life: 0.9, size: 0.17, form: 'shard' });
        this.tween(430, (k) => {
          f!.alpha = 1 - k;
          f!.squash = k * 0.6;
        });
        return 330;
      }
    }
  }

  /** A beaten creature's mask spins off and stays where it lands. */
  private drop(f: Figure) {
    const m = { x: f.x, y: f.y - 1, turn: 0, size: 1, glyph: FOES[f.u.kind as FoeKind].glyph };
    this.masks.push(m);
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = f.x + side * 0.3;
    const y = f.y + 0.05;
    this.tween(620, (k) => {
      m.x = lerp(f.x, x, k);
      m.y = lerp(f.y - 1, y, k) - Math.sin(Math.min(1, k * 1.25) * Math.PI) * 1.5 * (1 - k * 0.3);
      m.turn = side * (0.45 + (1 - k) * 9);
      m.size = 1.35 - k * 0.45;
    }, () => this.spit(m.x, m.y, 6, '#b9a47c', { out: 1.2, life: 0.35, size: 0.08 }));
  }

  private look(f: Figure, dx: number) {
    if (Math.abs(dx) < 0.1) return;
    const to = dx < 0 ? -1 : 1;
    // Figures are drawn facing left: look 1 is left, -1 is right.
    const from = f.look;
    if (Math.sign(from) === -to) return;
    this.tween(110, (k) => (f.look = lerp(from, -to, k)));
  }

  private turn(f: Figure, facing: number) {
    this.look(f, [1, 0, -1, -1, 0, 1][facing]);
  }

  /** A bright crescent that sweeps along with the club. */
  private slash(f: Figure, a: number, all: boolean) {
    const r = all ? 1.75 : 1.35;
    const wide = all ? TAU : 2.4;
    this.particles.push({ x: f.x, y: f.y - 0.45, vx: a - wide / 2, vy: wide, g: 0, drag: 0, age: 0, life: all ? 0.34 : 0.22, size: r, grow: 0, color: '#fff6dc', form: 'arc', spin: 0 });
    if (all) this.spit(f.x, f.y, 12, '#c9b083', { out: 3.6, life: 0.4, size: 0.1 });
  }

  private spear(f: Figure, to: Point) {
    const from = { x: f.x, y: f.y - 0.6 };
    for (let i = 0; i < 26; i++) {
      const k = i / 25;
      this.particles.push({ x: lerp(from.x, to.x, k), y: lerp(from.y, to.y - 0.3, k), vx: 0, vy: -0.3, g: 0, drag: 2, age: 0, life: 0.2 + k * 0.2, size: 0.2, grow: 0, color: '#e8fffb', form: 'shard', spin: 0 });
    }
    this.shake = Math.max(this.shake, 0.6);
  }

  private pain(f: Figure, e: Extract<Ev, { t: 'hurt' }>) {
    f.hp = e.hp;
    this.onChange();
    const p = this.head(f);
    const hero = f.u.side === 'hero';
    const color = e.how === 'poison' ? '#d8f06a' : e.how === 'fire' ? '#ffc36b' : hero ? '#ff9b7d' : '#fff7e0';
    this.say(p.x, p.y - 0.15, `${e.n}`, color, 1 + Math.min(e.n, 8) * 0.09);
    if (e.n <= 0) return;
    f.flash = 1;
    if (e.how === 'poison') {
      this.spit(f.x, f.y - 0.6, 9, '#a9cf3a', { up: 1.1, wide: 0.5, life: 0.7, size: 0.09 });
      this.tween(260, (k) => (f.lean.x = Math.sin(k * 20) * 0.06 * (1 - k)));
    } else if (e.how === 'fire') {
      this.spit(f.x, f.y - 0.5, 8, FIRE, { up: 2.4, wide: 0.7, life: 0.5, size: 0.3, form: 'blob' });
    } else {
      const big = e.n >= 4;
      this.stop = Math.max(this.stop, big ? 0.07 : 0.035);
      this.shake = Math.max(this.shake, hero ? 0.75 : big ? 0.6 : 0.25);
      this.spit(f.x, f.y - 0.7, big ? 14 : 8, hero ? '#c2452d' : '#ffe9b0', { out: 4, life: 0.3, size: 0.08, form: 'shard' });
      this.ring(f.x, f.y - 0.7, '#fff6dc', big ? 1.1 : 0.7, 0.22);
      this.particles.push({ x: f.x, y: f.y - 0.7, vx: 0, vy: 0, g: 0, drag: 0, age: 0, life: big ? 0.26 : 0.18, size: 0.55 + Math.min(e.n, 8) * 0.1, grow: 0, color: hero ? '#ff5a36' : '#ffd45c', form: 'star', spin: Math.random() * 3 });
      if (hero) this.alarm = Math.min(1, 0.35 + e.n * 0.12);
      this.tween(280, (k) => (f.squash = Math.sin(k * Math.PI * 2) * -0.2 * (1 - k)));
    }
  }

  private blow(p: Point, radius: number, how: 'fire' | 'gas' | 'blast' | 'dirt') {
    const r = 1 + radius * 1.6;
    if (how === 'dirt') {
      this.spit(p.x, p.y, 20, '#7d6040', { up: 4.2, wide: 1.1, g: 11, life: 0.7, size: 0.14, form: 'shard' });
      this.ring(p.x, p.y, '#cbb48a', 1.2, 0.35);
      this.shake = Math.max(this.shake, 0.55);
      return;
    }
    if (how === 'gas') {
      this.ring(p.x, p.y - 0.4, '#e3f07a', r, 0.5);
      this.spit(p.x, p.y - 0.4, 34, GAS, { out: 5, life: 1, size: 0.6, form: 'blob' });
      this.spit(p.x, p.y - 0.4, 14, GASDEEP, { out: 4, life: 1.2, size: 0.6, form: 'blob' });
      this.shake = 0.9;
      return;
    }
    this.ring(p.x, p.y, '#ffe6a3', r * (how === 'blast' ? 1.3 : 1), 0.35);
    this.spit(p.x, p.y - 0.5, 6, SMOKE, { out: 1.2, up: 1.4, life: 1.3, size: 0.45, form: 'blob' });
    this.spit(p.x, p.y - 0.2, how === 'blast' ? 16 : 30, FIRE, { out: 3.6 + radius * 2, up: 1, life: 0.55, size: 0.6, form: 'blob' });
    this.spit(p.x, p.y - 0.2, 8, EMBER, { out: 2.4, up: 1, life: 0.35, size: 0.45, form: 'blob' });
    this.spit(p.x, p.y, 8, '#ffd27a', { out: 5, up: 2, g: 8, life: 0.7, size: 0.05 });
    this.shake = Math.max(this.shake, how === 'blast' ? 0.9 : 0.7);
  }

  // ---------- Drawing ----------

  draw(c: C, t: number) {
    const look = AREAS[this.fight.area];
    c.save();
    if (this.shake > 0 && !calm()) c.translate(Math.sin(t * 71) * this.shake * 0.09, Math.cos(t * 83) * this.shake * 0.09);
    c.lineJoin = 'round';
    // The board as a slab cut out of the ground.
    c.fillStyle = 'rgba(30,24,16,.2)';
    for (const h of this.hexes) {
      const p = px(h);
      hexPath(c, p.x + 0.05, p.y + 0.62, 1.05);
      c.fill();
    }
    c.fillStyle = look.side;
    for (const h of this.hexes) {
      const p = px(h);
      hexPath(c, p.x, p.y + 0.3, 1.02);
      c.fill();
    }
    for (const h of this.hexes) this.ground1(c, h, look, t);
    for (const m of this.masks) {
      c.save();
      c.translate(m.x, m.y);
      c.rotate(m.turn);
      c.scale(m.size * 0.018, m.size * 0.018);
      drawMask(c, m.glyph);
      c.restore();
    }
    this.drawMarks(c, t);
    for (const [k, g] of this.ground) if (g.fireK > 0.02) {
      const p = px(parseHexKey(k));
      blob(c, FIRE, p.x, p.y, 1.5, 0.38 * g.fireK * (0.85 + 0.15 * Math.sin(t * 13 + p.x * 3)));
    }
    // Things that stand up, back to front.
    const things: { y: number; draw(): void }[] = [];
    for (const h of this.hexes) {
      const k = hexKey(h);
      const p = px(h);
      const tile = this.tiles.get(k);
      if (tile === 'rock') things.push({ y: p.y, draw: () => this.rock(c, p, look) });
      if (tile === 'grass') things.push({ y: p.y + 0.1, draw: () => this.grass(c, p, look.blade, t) });
      const g = this.ground.get(k);
      if (g && g.fireK > 0.02) things.push({ y: p.y + 0.35, draw: () => this.flames(c, p, g.fireK, t) });
      if (g && g.gasK > 0.02) things.push({ y: p.y + 0.6, draw: () => this.gas(c, p, g.gasK, t) });
    }
    for (const f of this.figures.values()) if (f.alpha > 0.01) things.push({ y: f.y + 0.2, draw: () => this.figure(c, f, t) });
    things.sort((a, b) => a.y - b.y);
    for (const x of things) x.draw();
    this.drawShots(c);
    this.drawParticles(c);
    for (const f of this.figures.values()) if (!f.dead && f.alpha > 0.5) this.bar(c, f, t);
    this.drawTargets(c, t);
    this.drawFloaters(c);
    if (this.alarm > 0.02) {
      c.lineWidth = 0.32;
      c.strokeStyle = `rgba(200,50,24,${this.alarm * 0.75})`;
      for (const h of this.hexes) {
        const p = px(h);
        if (Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r)) < 4) continue;
        hexPath(c, p.x, p.y, 0.84);
        c.stroke();
      }
    }
    if (this.tint > 0.02) {
      c.globalCompositeOperation = 'soft-light';
      blob(c, FIRE, 0, 0, 10, this.tint * 0.6);
      c.globalCompositeOperation = 'source-over';
    }
    c.restore();
  }

  private ground1(c: C, h: Hex, look: (typeof AREAS)['orchard'], t: number) {
    const p = px(h);
    const tile = this.tiles.get(hexKey(h));
    const odd = (((h.q * 7 + h.r * 13) % 5) + 5) % 5 < 2;
    hexPath(c, p.x, p.y, 0.985);
    c.fillStyle = tile === 'water' ? look.water : tile === 'grass' ? look.grass : tile === 'ash' ? '#8a7f70' : odd ? look.b : look.a;
    c.fill();
    c.strokeStyle = 'rgba(50,38,22,.28)';
    c.lineWidth = 0.035;
    c.stroke();
    if (tile === 'water') {
      c.strokeStyle = 'rgba(255,255,255,.5)';
      c.lineWidth = 0.05;
      for (let i = 0; i < 2; i++) {
        const x = p.x - 0.35 + i * 0.45 + Math.sin(t * 0.9 + i + p.x) * 0.1;
        const y = p.y - 0.2 + i * 0.4;
        c.beginPath();
        c.moveTo(x - 0.22, y);
        c.quadraticCurveTo(x, y - 0.13, x + 0.22, y);
        c.stroke();
      }
    } else if (tile === 'ash') {
      c.fillStyle = 'rgba(40,32,28,.3)';
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.arc(p.x - 0.4 + ((i * 37) % 9) * 0.1, p.y - 0.3 + ((i * 53) % 7) * 0.1, 0.06, 0, TAU);
        c.fill();
      }
    } else if (tile === 'floor' && !odd) {
      c.fillStyle = 'rgba(60,44,20,.14)';
      c.beginPath();
      c.arc(p.x + 0.3, p.y + 0.25, 0.06, 0, TAU);
      c.arc(p.x - 0.25, p.y - 0.1, 0.045, 0, TAU);
      c.fill();
    }
  }

  private grass(c: C, p: Point, color: string, t: number) {
    c.strokeStyle = color;
    c.lineWidth = 0.065;
    c.lineCap = 'round';
    c.beginPath();
    for (let i = 0; i < 7; i++) {
      const x = p.x - 0.62 + i * 0.2;
      const y = p.y + 0.28 + ((i * 5) % 3) * 0.16 - 0.2;
      const s = Math.sin(t * 1.5 + p.x + i * 0.5) * 0.06;
      c.moveTo(x, y);
      c.quadraticCurveTo(x, y - 0.2, x + s + (i % 2 ? 0.09 : -0.07), y - 0.42 - (i % 3) * 0.06);
    }
    c.stroke();
  }

  private rock(c: C, p: Point, look: (typeof AREAS)['orchard']) {
    c.fillStyle = 'rgba(30,22,14,.24)';
    c.beginPath();
    c.ellipse(p.x + 0.1, p.y + 0.3, 0.92, 0.42, 0, 0, TAU);
    c.fill();
    const poly = (pts: number[][], fill: string, line = true) => {
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(p.x + x, p.y + y) : c.moveTo(p.x + x, p.y + y)));
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      if (line) {
        c.strokeStyle = '#2a231c';
        c.lineWidth = 0.055;
        c.stroke();
      }
    };
    poly([[-0.78, 0.32], [-0.72, -0.35], [-0.3, -0.85], [0.35, -0.9], [0.75, -0.42], [0.8, 0.3], [0.2, 0.55], [-0.35, 0.52]], look.rock);
    poly([[-0.72, -0.35], [-0.3, -0.85], [0.35, -0.9], [0.75, -0.42], [0.2, -0.2], [-0.3, -0.16]], look.rockTop);
    poly([[0.2, -0.2], [0.75, -0.42], [0.8, 0.3], [0.2, 0.55]], 'rgba(20,14,10,.2)', false);
  }

  private flames(c: C, p: Point, k: number, t: number) {
    const tongues = [[-0.5, 0.1, 0.75], [0.45, 0.05, 0.8], [-0.15, 0.3, 1.05], [0.2, 0.38, 0.7], [-0.62, 0.32, 0.5]];
    for (const [color, s] of [['#d8432a', 1], ['#ff8a2a', 0.74], ['#ffe08a', 0.42]] as [string, number][]) {
      c.fillStyle = color;
      c.beginPath();
      tongues.forEach(([x, y, size], i) => {
        const h = size * s * k * (0.85 + 0.25 * Math.sin(t * (9 + i) + i * 2 + p.x));
        const w = 0.23 * s * (0.6 + size * 0.5);
        const lean = Math.sin(t * 5 + i + p.y) * 0.13;
        const X = p.x + x;
        const Y = p.y + y;
        c.moveTo(X - w, Y);
        c.bezierCurveTo(X - w * 1.3, Y - h * 0.5, X + lean * 0.5, Y - h * 0.55, X + lean, Y - h);
        c.bezierCurveTo(X + lean + w * 0.4, Y - h * 0.6, X + w * 1.4, Y - h * 0.4, X + w, Y);
        c.quadraticCurveTo(X, Y + w * 0.9, X - w, Y);
      });
      c.fill();
    }
  }

  private gas(c: C, p: Point, k: number, t: number) {
    hexPath(c, p.x, p.y, 0.94);
    c.fillStyle = `rgba(132,170,44,${0.34 * k})`;
    c.fill();
    for (let i = 0; i < 4; i++) {
      const a = t * 0.5 + i * 1.6 + p.x;
      blob(c, i % 2 ? GASDEEP : GAS, p.x + Math.cos(a) * 0.4, p.y - 0.25 + Math.sin(a * 1.3) * 0.25, 1 + Math.sin(a) * 0.14, 0.62 * k);
    }
    // Bubbles rise and pop.
    c.strokeStyle = '#e6f58a';
    c.lineWidth = 0.045;
    for (let i = 0; i < 3; i++) {
      const q = (t * 0.55 + i / 3 + Math.abs(p.x * 0.37 + p.y * 0.21)) % 1;
      c.globalAlpha = k * Math.sin(q * Math.PI);
      c.beginPath();
      c.arc(p.x - 0.4 + i * 0.4 + Math.sin(t * 2 + i) * 0.06, p.y + 0.35 - q * 0.95, 0.06 + q * 0.07, 0, TAU);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  private figure(c: C, f: Figure, t: number) {
    const u = f.u;
    if (f.under > 0.5 && !f.dead) {
      c.save();
      c.translate(f.x, f.y + 0.3);
      c.scale(0.0165, 0.0165);
      drawMound(c, t, '#7d6040');
      c.restore();
      return;
    }
    const flying = u.kind === 'moth' ? 0.3 + f.go * 0.4 : 0;
    c.fillStyle = `rgba(30,22,14,${0.26 * f.alpha})`;
    c.beginPath();
    c.ellipse(f.x, f.y + 0.32, 0.62 - flying * 0.3, 0.24 - flying * 0.1, 0, 0, TAU);
    c.fill();
    if (u.kind === 'beetle' && !f.dead) this.shell(c, f);
    const size = u.side === 'hero' ? 0.0168 : 0.0185;
    // Aiming, swelling and grabbing creatures strain and tremble.
    const tense = f.tell.length && !this.busy ? Math.sin(t * 38 + f.seed) * 0.025 : 0;
    c.save();
    c.translate(f.x + f.lean.x + tense, f.y + 0.34 + f.lean.y);
    if (f.lean.x && !f.hit) c.rotate(f.lean.x * 0.5);
    if (f.under > 0) {
      c.beginPath();
      c.rect(-2, -3, 4, 3.05);
      c.clip();
      c.translate(0, f.under * 1.4);
    }
    const turn = Math.abs(f.look) < 0.15 ? 0.15 * Math.sign(f.look || 1) : f.look;
    c.scale(size * turn * (1 + f.squash), size * (1 - f.squash));
    this.sprite(c, f, t);
    c.restore();
    if (f.dazed) {
      c.fillStyle = '#ffe08a';
      for (let i = 0; i < 3; i++) {
        const a = t * 4 + (i * TAU) / 3;
        c.beginPath();
        c.arc(f.x + Math.cos(a) * 0.5, f.y - 1.35 + Math.sin(a) * 0.14, 0.08, 0, TAU);
        c.fill();
      }
    }
    if (f.holds) {
      const v = this.figures.get(f.holds);
      if (v) {
        c.strokeStyle = '#e2b364';
        c.lineWidth = 0.09;
        c.beginPath();
        c.moveTo(f.x, f.y - 0.5);
        c.quadraticCurveTo((f.x + v.x) / 2, (f.y + v.y) / 2 - 0.9, v.x, v.y - 0.45);
        c.stroke();
        c.beginPath();
        c.ellipse(v.x, v.y - 0.35, 0.55, 0.22, 0, 0, TAU);
        c.stroke();
      }
    }
  }

  /** How a figure holds itself. Left alone, each kind has its own small habit every few seconds. */
  private pose(f: Figure, t: number) {
    const kind = f.u.kind;
    const p = { t: t + f.seed, go: f.go, hit: f.hit - f.wind * 0.35, extra: kind === 'toad' ? f.swell : f.holds ? 1 : 0 };
    if (f.go || f.hit || f.wind || f.dazed || calm()) return p;
    const every = 3.2 + (f.seed % 1) * 2.4;
    const k = ((t + f.seed * 2.3) % every) / 0.9;
    if (k >= 1) return p;
    const swell = Math.sin(k * Math.PI);
    if (kind === 'beetle') p.hit = Math.abs(Math.sin(k * Math.PI * 2)) * 0.55;
    else if (kind === 'heron') p.hit = swell * 0.45;
    else if (kind === 'mole') p.hit = Math.abs(Math.sin(k * Math.PI * 3)) * 0.4;
    else if (kind === 'hare') p.go = k * 0.98 + 0.01;
    else if (kind === 'toad') p.extra += swell * 0.8;
    else if (kind === 'moth') p.go = swell * 0.5;
    else if (kind === 'bramble') p.hit = swell * 0.25;
    else p.hit = swell * 0.3;
    return p;
  }

  /** Paints a figure off to the side first, so it can have a light rim all around and flash white, on any phone. */
  private sprite(c: C, f: Figure, t: number) {
    const u = f.u;
    const hero = u.side === 'hero' ? HEROES[u.kind as HeroKind] : null;
    const glyph = u.side === 'foe' ? FOES[u.kind as FoeKind].glyph : '';
    const pose = this.pose(f, t);
    const m = c.getTransform();
    const s = Math.min(4, Math.max(0.2, Math.hypot(m.c, m.d)));
    const w = Math.ceil(190 * s);
    const h = Math.ceil(170 * s);
    for (const el of [body, rim]) if (el.width < w || el.height < h) {
      el.width = Math.max(el.width, w);
      el.height = Math.max(el.height, h);
    }
    const b = body.getContext('2d')!;
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.clearRect(0, 0, w, h);
    b.setTransform(s, 0, 0, s, 95 * s, 148 * s);
    drawFigure(b, u.kind, { ...pose, glyph }, hero?.coat, hero?.mark);
    const r = rim.getContext('2d')!;
    r.setTransform(1, 0, 0, 1, 0, 0);
    r.globalCompositeOperation = 'source-over';
    r.clearRect(0, 0, w, h);
    r.drawImage(body, 0, 0, w, h, 0, 0, w, h);
    r.globalCompositeOperation = 'source-in';
    r.fillStyle = f.wind > 0.05 ? glyph || '#fff3d2' : f.tell.length ? '#ff8a66' : '#fff3d2';
    r.fillRect(0, 0, w, h);
    c.globalAlpha = f.alpha * 0.9;
    const o = 2.6 + f.wind * 2.4;
    for (const [x, y] of [[o, 0], [-o, 0], [0, o], [0, -o], [o * 0.7, o * 0.7], [-o * 0.7, o * 0.7], [o * 0.7, -o * 0.7], [-o * 0.7, -o * 0.7]]) c.drawImage(rim, 0, 0, w, h, -95 + x, -148 + y, w / s, h / s);
    c.globalAlpha = f.alpha * (f.dazed ? 0.75 : 1);
    c.drawImage(body, 0, 0, w, h, -95, -148, w / s, h / s);
    if (f.flash > 0.02) {
      c.globalAlpha = f.alpha * Math.min(1, f.flash * 1.3);
      c.drawImage(rim, 0, 0, w, h, -95, -148, w / s, h / s);
    }
    c.globalAlpha = 1;
  }

  /** The guarded side of a Latchhorn, as an arc on the ground. */
  private shell(c: C, f: Figure) {
    const a = (Math.PI / 180) * (30 + 60 * f.facing);
    c.strokeStyle = '#f0a52c';
    c.lineWidth = 0.13;
    c.lineCap = 'butt';
    c.beginPath();
    c.arc(f.x, f.y + 0.02, 0.8, a - 1.45, a + 1.45);
    c.stroke();
    c.strokeStyle = 'rgba(42,35,28,.55)';
    c.lineWidth = 0.03;
    c.beginPath();
    c.arc(f.x, f.y + 0.02, 0.88, a - 1.45, a + 1.45);
    c.stroke();
  }

  private bar(c: C, f: Figure, t: number) {
    if (f.u.side === 'foe' && !this.busy && f.u.hp > 0) {
      const pips = f.poison || f.burn || f.swell;
      this.text(c, intent(this.fight, f.u), f.x, f.y + (f.under > 0.5 ? 0.6 : pips ? 1.32 : 0.95), 0.45, f.tell.length ? '#ffd0b8' : '#fff3d2', '#2a231c', 700);
    }
    if (f.under > 0.5) return;
    const w = 1.1;
    const x = f.x - w / 2;
    const y = f.y + 0.52;
    c.fillStyle = '#2a231c';
    c.fillRect(x - 0.045, y - 0.045, w + 0.09, 0.22);
    c.fillStyle = '#e9ddc2';
    c.fillRect(x, y, w, 0.13);
    c.fillStyle = '#fff';
    c.fillRect(x, y, (w * f.shown) / f.u.max, 0.13);
    c.fillStyle = f.u.side === 'hero' ? '#5a8a4a' : '#b8442c';
    c.fillRect(x, y, (w * Math.min(f.hp, f.shown)) / f.u.max, 0.13);
    let i = 0;
    const pip = (color: string, n: number) => {
      const X = x + 0.14 + i++ * 0.42;
      c.fillStyle = '#2a231c';
      c.beginPath();
      c.arc(X, y + 0.37, 0.2, 0, TAU);
      c.fill();
      c.fillStyle = color;
      c.beginPath();
      c.arc(X, y + 0.37, 0.16, 0, TAU);
      c.fill();
      this.text(c, `${n}`, X, y + 0.38, 0.27, '#2a231c');
    };
    if (f.poison) pip('#b7d64a', f.poison);
    if (f.burn) pip('#ff9a3c', f.burn);
    if (f.swell) pip(Math.sin(t * 10) > 0 && f.swell === 3 ? '#fff' : '#e3f07a', f.swell);
  }

  private text(c: C, s: string, x: number, y: number, size: number, color: string, outline = '', weight = 800) {
    c.save();
    c.translate(x, y);
    c.scale(size / 20, size / 20);
    c.font = `${weight} 20px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (outline) {
      c.strokeStyle = outline;
      c.lineWidth = 5;
      c.lineJoin = 'round';
      c.strokeText(s, 0, 0);
    }
    c.fillStyle = color;
    c.fillText(s, 0, 0);
    c.restore();
  }

  private drawMarks(c: C, t: number) {
    const m = this.marks;
    const pulse = 0.5 + 0.5 * Math.sin(t * 5);
    for (const f of this.figures.values()) {
      if (f.dead) continue;
      for (const h of f.tell) {
        const p = px(h);
        hexPath(c, p.x, p.y, 0.93);
        const dust = f.u.kind === 'moth';
        c.fillStyle = dust ? `rgba(120,70,150,${0.22 + pulse * 0.16})` : `rgba(196,50,28,${0.24 + pulse * 0.16})`;
        c.fill();
        c.strokeStyle = dust ? '#6d3f8c' : '#b8321c';
        c.lineWidth = 0.075;
        c.stroke();
        c.beginPath();
        for (const [a, b] of [[-0.22, -0.22], [0.22, -0.22]]) {
          c.moveTo(p.x + a, p.y + b);
          c.lineTo(p.x - a, p.y - b);
        }
        c.stroke();
      }
    }
    if (this.busy) return;
    if (m.walk) for (const k of m.walk.keys()) {
      const p = px(parseHexKey(k));
      hexPath(c, p.x, p.y, 0.9);
      c.fillStyle = 'rgba(255,252,238,.42)';
      c.fill();
      c.strokeStyle = 'rgba(63,107,138,.55)';
      c.lineWidth = 0.05;
      c.stroke();
    }
    if (m.aim) for (const k of m.aim) {
      const p = px(parseHexKey(k));
      hexPath(c, p.x, p.y, 0.9);
      c.fillStyle = `rgba(255,140,50,${0.2 + pulse * 0.1})`;
      c.fill();
      c.strokeStyle = 'rgba(190,80,20,.6)';
      c.lineWidth = 0.05;
      c.stroke();
    }
    const s = m.selected && this.figures.get(m.selected);
    if (s && !s.dead) {
      hexPath(c, s.x, s.y, 0.9 + pulse * 0.04);
      c.strokeStyle = '#2a231c';
      c.lineWidth = 0.17;
      c.stroke();
      c.strokeStyle = '#fff3c8';
      c.lineWidth = 0.09;
      c.stroke();
    }
  }

  private drawTargets(c: C, t: number) {
    if (this.busy || !this.marks.targets) return;
    for (const [id, text] of this.marks.targets) {
      const f = this.figures.get(id);
      if (!f || f.dead) continue;
      const y = f.y - 1.62 + Math.sin(t * 4) * 0.05;
      const w = 0.34 + text.length * 0.09;
      c.fillStyle = '#2a231c';
      c.beginPath();
      c.roundRect(f.x - w, y - 0.24, w * 2, 0.48, 0.2);
      c.moveTo(f.x - 0.12, y + 0.22);
      c.lineTo(f.x + 0.12, y + 0.22);
      c.lineTo(f.x, y + 0.4);
      c.fill();
      // What the blow takes, then in green the poison it leaves.
      const [hit, venom] = text.split(' ');
      this.text(c, `-${hit}`, f.x - (venom ? 0.24 : 0), y + 0.01, 0.38, '#fff3c8');
      if (venom) this.text(c, venom, f.x + 0.26, y + 0.01, 0.38, '#c4e65a');
    }
  }

  private drawShots(c: C) {
    this.shots = this.shots.filter((s) => this.time < s.at + s.dur);
    for (const s of this.shots) {
      const k = clamp((this.time - s.at) / s.dur);
      if (this.time < s.at) continue;
      const at = (q: number): Point => ({ x: lerp(s.from.x, s.to.x, q), y: lerp(s.from.y, s.to.y, q) - Math.sin(q * Math.PI) * s.arc });
      const p = at(k);
      const b = at(Math.max(0, k - 0.05));
      const a = Math.atan2(p.y - b.y, p.x - b.x);
      if (s.how === 'tongue') {
        const q = k < 0.45 ? k / 0.45 : 1 - (k - 0.45) / 0.55;
        const e = at(q);
        c.strokeStyle = '#2a231c';
        c.lineWidth = 0.26;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(s.from.x, s.from.y + 0.2);
        c.lineTo(e.x, e.y);
        c.stroke();
        c.strokeStyle = '#e0567a';
        c.lineWidth = 0.17;
        c.stroke();
        continue;
      }
      if (s.how === 'pot') {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(k * 9);
        c.fillStyle = '#a5532f';
        c.strokeStyle = '#2a231c';
        c.lineWidth = 0.06;
        c.beginPath();
        c.arc(0, 0, 0.24, 0, TAU);
        c.fill();
        c.stroke();
        c.fillStyle = '#e9d6a8';
        c.fillRect(-0.12, -0.36, 0.24, 0.16);
        c.restore();
        this.spit(p.x, p.y, 1, EMBER, { life: 0.35, size: 0.22, form: 'blob', wide: 0.3 });
        continue;
      }
      if (s.how === 'echo') {
        for (let i = 0; i < 4; i++) {
          const q = at(Math.max(0, k - i * 0.07));
          c.strokeStyle = `rgba(180,140,255,${1 - i * 0.24})`;
          c.lineWidth = 0.1;
          c.beginPath();
          c.arc(q.x, q.y, 0.32 - i * 0.03, 0, TAU);
          c.stroke();
        }
        continue;
      }
      const long = s.how === 'dart' ? 0.4 : 0.85;
      const tail = at(Math.max(0, k - 0.35));
      const g = c.createLinearGradient(tail.x, tail.y, p.x, p.y);
      const glow = s.how === 'firearrow' ? '255,150,50' : s.how === 'dart' ? '190,225,80' : '255,250,230';
      g.addColorStop(0, `rgba(${glow},0)`);
      g.addColorStop(1, `rgba(${glow},.85)`);
      c.strokeStyle = g;
      c.lineWidth = s.how === 'firearrow' ? 0.22 : 0.12;
      c.beginPath();
      c.moveTo(tail.x, tail.y);
      c.lineTo(p.x, p.y);
      c.stroke();
      c.save();
      c.translate(p.x, p.y);
      c.rotate(a);
      c.strokeStyle = '#4a3220';
      c.lineWidth = 0.07;
      c.beginPath();
      c.moveTo(-long, 0);
      c.lineTo(0, 0);
      c.stroke();
      c.fillStyle = s.how === 'dart' ? '#a9cf3a' : '#2a231c';
      c.beginPath();
      c.moveTo(0.16, 0);
      c.lineTo(-0.08, -0.1);
      c.lineTo(-0.08, 0.1);
      c.fill();
      if (s.how === 'arrow') {
        c.fillStyle = '#f2c14e';
        c.fillRect(-long - 0.05, -0.09, 0.2, 0.18);
      }
      c.restore();
      if (s.how === 'firearrow') this.spit(p.x, p.y, 2, FIRE, { life: 0.35, size: 0.28, form: 'blob', wide: 0.4 });
    }
  }

  private drawParticles(c: C) {
    for (const p of this.particles) {
      if (p.age < 0) continue;
      const k = p.age / p.life;
      if (p.form === 'blob') {
        blob(c, p.color, p.x, p.y, p.size * (0.7 + k * 0.9), (1 - k) * 0.8);
        continue;
      }
      c.globalAlpha = 1 - k;
      if (p.form === 'ring') {
        c.strokeStyle = p.color;
        c.lineWidth = 0.16 * (1 - k) + 0.02;
        c.beginPath();
        c.ellipse(p.x, p.y, p.size * easeOut(k), p.size * easeOut(k) * 0.8, 0, 0, TAU);
        c.stroke();
      } else if (p.form === 'star') {
        // A jagged burst: ink, color, then a white heart.
        c.globalAlpha = 1 - k ** 3;
        for (const [q, fill] of [[1.18, '#2a231c'], [1, p.color], [0.55, '#fffbe8']] as [number, string][]) {
          c.fillStyle = fill;
          c.beginPath();
          for (let i = 0; i < 18; i++) {
            const a = p.spin + (i / 18) * TAU;
            const r = p.size * q * (0.55 + 0.7 * easeOut(k)) * (i % 2 ? 0.52 : 1 + ((i * 7) % 5) * 0.12);
            c.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.9);
          }
          c.closePath();
          c.fill();
        }
      } else if (p.form === 'arc') {
        // The front runs ahead and the tail catches up, so it reads as a swing.
        const front = p.vx + p.vy * easeOut(clamp(k * 1.7));
        const tail = p.vx + p.vy * easeInOut(k) * 0.98;
        const mid = (front + tail) / 2;
        c.fillStyle = p.color;
        c.beginPath();
        c.ellipse(p.x, p.y, p.size, p.size * 0.85, 0, tail, front);
        c.ellipse(p.x - Math.cos(mid) * 0.12, p.y - Math.sin(mid) * 0.1, p.size * 0.66, p.size * 0.56, 0, front, tail, true);
        c.closePath();
        c.fill();
        c.strokeStyle = 'rgba(42,35,28,.5)';
        c.lineWidth = 0.03;
        c.stroke();
      } else if (p.form === 'shard') {
        const a = p.vx || p.vy ? Math.atan2(p.vy, p.vx) : p.spin;
        const l = p.size * 2.2 * (1 - k * 0.6);
        c.fillStyle = p.color;
        c.beginPath();
        c.moveTo(p.x + Math.cos(a) * l, p.y + Math.sin(a) * l);
        c.lineTo(p.x - Math.sin(a) * p.size * 0.5, p.y + Math.cos(a) * p.size * 0.5);
        c.lineTo(p.x - Math.cos(a) * l, p.y - Math.sin(a) * l);
        c.lineTo(p.x + Math.sin(a) * p.size * 0.5, p.y - Math.cos(a) * p.size * 0.5);
        c.fill();
      } else {
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(p.x, p.y, p.size * (1 - k * 0.5), 0, TAU);
        c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  private drawFloaters(c: C) {
    for (const f of this.floaters) {
      const pop = f.age < 0.12 ? 0.5 + (f.age / 0.12) * 0.75 : 1.25 - Math.min(0.25, (f.age - 0.12) * 2);
      c.globalAlpha = f.age > 0.75 ? 1 - (f.age - 0.75) / 0.35 : 1;
      this.text(c, f.text, f.x, f.y - easeOut(clamp(f.age / 0.9)) * 0.7, 0.62 * f.big * pop, f.color, '#2a231c', 900);
    }
    c.globalAlpha = 1;
  }
}

// ---------- The stage: canvas, camera and fingers ----------

export interface Backdrop {
  /** Draws the overland. `z` is the pixels in one hex size, for what to leave out. */
  draw(c: C, t: number, z: number): void;
  update?(dt: number): void;
}

export interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export class Stage {
  private c: C;
  private dpr = 1;
  private w = 1;
  private h = 1;
  private raf = 0;
  private last = 0;
  private time = 0;
  cam = { x: 0, y: 0, z: 30 };
  goal = { x: 0, y: 0, z: 30 };
  /** How quickly the camera closes on its goal. */
  pace = 7;
  private inset: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
  private insetGoal: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
  world: Backdrop | null = null;
  fight: FightView | null = null;
  fightAt: Point = { x: 0, y: 0 };
  fightSize = 1;
  /** 0 on the overland, 1 in a fight. */
  near = 0;
  nearGoal = 0;
  locked = false;
  onTap: (h: Hex, at: Point) => void = () => {};
  onDragStart: () => void = () => {};
  private fingers = new Map<number, Point>();
  private moved = 0;
  private pinch = 0;
  private watch: ResizeObserver;
  /** Refits the camera when the size of the canvas changes. */
  onSize: () => void = () => {};

  private el: HTMLCanvasElement;

  constructor(el: HTMLCanvasElement) {
    this.el = el;
    this.c = el.getContext('2d')!;
    this.watch = new ResizeObserver(() => this.size());
    this.watch.observe(el);
    this.size();
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
    el.addEventListener('wheel', this.wheel, { passive: false });
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    for (const [n, f] of [['pointerdown', this.down], ['pointermove', this.move], ['pointerup', this.up], ['pointercancel', this.up], ['wheel', this.wheel]] as const) this.el.removeEventListener(n, f as EventListener);
  }

  private size() {
    // Client size, not the bounding box, so a page that is sliding or scaling does not change it.
    this.w = this.el.clientWidth || 1;
    this.h = this.el.clientHeight || 1;
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.el.width = Math.round(this.w * this.dpr);
    this.el.height = Math.round(this.h * this.dpr);
    this.onSize();
  }

  get wide() {
    return this.w;
  }

  setInsets(i: Partial<Insets>, now = false) {
    this.insetGoal = { ...this.insetGoal, ...i };
    if (now) this.inset = { ...this.insetGoal };
  }

  /** The zoom that fits something this many hex sizes wide and tall in the open part of the screen. */
  fit(wide: number, tall: number) {
    const i = this.insetGoal;
    return Math.min((this.w - i.left - i.right) / wide, (this.h - i.top - i.bottom) / tall);
  }

  go(x: number, y: number, z?: number, now = false) {
    this.goal = { x, y, z: z ?? this.goal.z };
    if (now) this.cam = { ...this.goal };
  }

  private center(): Point {
    const i = this.inset;
    return { x: (i.left + this.w - i.right) / 2, y: (i.top + this.h - i.bottom) / 2 };
  }

  toWorld(x: number, y: number): Point {
    const c = this.center();
    return { x: (x - c.x) / this.cam.z + this.cam.x, y: (y - c.y) / this.cam.z + this.cam.y };
  }

  /** Overland hex under a point in the window. */
  hexAt(clientX: number, clientY: number): Hex {
    const r = this.el.getBoundingClientRect();
    return pixelToHex(this.toWorld(clientX - r.left, clientY - r.top), 1);
  }

  /** Where an overland point is in the window. */
  toWindow(p: Point): Point {
    const r = this.el.getBoundingClientRect();
    const c = this.center();
    return { x: (p.x - this.cam.x) * this.cam.z + c.x + r.left, y: (p.y - this.cam.y) * this.cam.z + c.y + r.top };
  }

  private spot(e: PointerEvent | WheelEvent): Point {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down = (e: PointerEvent) => {
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that has already gone cannot be captured.
    }
    this.fingers.set(e.pointerId, this.spot(e));
    if (this.fingers.size === 1) this.moved = 0;
    else this.moved = 99;
    this.pinch = 0;
  };

  private move = (e: PointerEvent) => {
    const was = this.fingers.get(e.pointerId);
    if (!was) return;
    const now = this.spot(e);
    this.fingers.set(e.pointerId, now);
    if (this.fingers.size === 1) {
      const before = this.moved;
      this.moved += Math.hypot(now.x - was.x, now.y - was.y);
      if (this.moved > 8 && !this.locked) {
        if (before <= 8) this.onDragStart();
        this.goal.x -= (now.x - was.x) / this.cam.z;
        this.goal.y -= (now.y - was.y) / this.cam.z;
        this.cam.x = this.goal.x;
        this.cam.y = this.goal.y;
      }
    } else if (!this.locked) {
      const [a, b] = [...this.fingers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch) this.goal.z = this.cam.z = clamp((this.cam.z * d) / this.pinch, 14, 90);
      this.pinch = d;
    }
  };

  private up = (e: PointerEvent) => {
    const p = this.fingers.get(e.pointerId);
    this.fingers.delete(e.pointerId);
    this.pinch = 0;
    if (!p || e.type === 'pointercancel' || this.moved > 8) return;
    const w = this.toWorld(p.x, p.y);
    if (this.fight && this.nearGoal) {
      const l = { x: (w.x - this.fightAt.x) / this.fightSize, y: (w.y - this.fightAt.y) / this.fightSize };
      this.onTap(pixelToHex(l, 1), p);
    } else this.onTap(pixelToHex(w, 1), p);
  };

  private wheel = (e: WheelEvent) => {
    if (this.locked) return;
    e.preventDefault();
    const p = this.spot(e);
    const a = this.toWorld(p.x, p.y);
    this.goal.z = this.cam.z = clamp(this.cam.z * Math.exp(-e.deltaY * 0.0015), 14, 90);
    const b = this.toWorld(p.x, p.y);
    this.goal.x = this.cam.x += a.x - b.x;
    this.goal.y = this.cam.y += a.y - b.y;
  };

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    this.time += dt;
    const k = 1 - Math.exp(-dt * this.pace);
    const cam = this.cam;
    const g = this.goal;
    // Zoom moves by ratio, and the place it closes on stays put on the way in.
    const z0 = cam.z;
    cam.z *= (g.z / cam.z) ** k;
    if (Math.abs(g.z / z0 - 1) > 0.02) {
      const q = Math.abs(1 / z0 - 1 / g.z) < 1e-9 ? k : (1 / z0 - 1 / cam.z) / (1 / z0 - 1 / g.z);
      cam.x += (g.x - cam.x) * Math.max(q, k * 0.5);
      cam.y += (g.y - cam.y) * Math.max(q, k * 0.5);
    } else {
      cam.x += (g.x - cam.x) * k;
      cam.y += (g.y - cam.y) * k;
    }
    for (const s of ['top', 'bottom', 'left', 'right'] as const) this.inset[s] += (this.insetGoal[s] - this.inset[s]) * (1 - Math.exp(-dt * 9));
    this.near += (this.nearGoal - this.near) * (1 - Math.exp(-dt * 6));
    this.world?.update?.(dt);
    this.fight?.update(dt);
    if (this.w < 2 || this.el.offsetParent === null) return;
    const c = this.c;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    const m = this.center();
    c.translate(m.x, m.y);
    c.scale(cam.z, cam.z);
    c.translate(-cam.x, -cam.y);
    if (this.world) this.world.draw(c, this.time, cam.z);
    if (this.fight && (this.near > 0.01 || !this.world)) {
      if (this.world) {
        const a = this.toWorld(0, 0);
        const b = this.toWorld(this.w, this.h);
        c.fillStyle = `rgba(46,40,30,${0.5 * this.near})`;
        c.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      }
      c.save();
      c.globalAlpha = 1;
      c.translate(this.fightAt.x, this.fightAt.y);
      const s = this.fightSize * (this.world ? 0.6 + 0.4 * Math.min(1, this.near * 1.05) : 1);
      c.scale(s, s);
      this.fight.draw(c, this.time);
      c.restore();
    }
  };
}

/** Fight boards are 14 hex sizes wide and about 17 tall, with room for the figures at the top. */
export const BOARD = { wide: 14.4, tall: 17.2, middle: -0.2 };

