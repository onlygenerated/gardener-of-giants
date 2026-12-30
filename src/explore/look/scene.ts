import { hexDistance, hexKey, neighbors, pixelToHex, type Hex } from '../../hex/hex';
import { createRng } from '../../rng';
import { alpha, mix, shade } from './color';
import { LEVELS, findPath, makeInside, makeMap, passable, type Board, type Cell } from './gen';
import { cx, cy, paintGround, tiltOf, type GroundArt } from './ground';
import * as guide from './guide';
import { TAU, leaf, type Ctx } from './kit';
import * as paper from './paper';
import * as stage from './stage';
import { BEAST_NAMES, beast, flies, hero, heroBase } from './people';
import { PLACES, palette, placeById, type Pal, type PlaceId, type Style } from './places';

// The running picture: camera, walking, sprites, particles. React only draws the buttons round it.

export interface View {
  kind: 'map' | 'inside';
  place: PlaceId | null;
  level: number;
  found: number;
  total: number;
  text: string;
}

const HEX = 36;
const STEP_MS = 165;
const KITS = { guide, paper, stage };
type Kind = 'wall' | 'decor' | 'float' | 'stones' | 'find' | 'down' | 'up' | 'heart' | 'camp' | 'hero' | 'base' | 'beast';
interface Sprite {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Item {
  y: number;
  draw(): void;
}

export class Scene {
  style: Style = 'guide';
  seed = 1;
  board: Board;
  onView: (v: View) => void = () => {};
  /** Screen space covered by the bars, so the walker is centered in what is left. */
  inset = { top: 60, bottom: 160, left: 0, right: 0 };

  private g: Ctx;
  private dpr = 1;
  private w = 1;
  private h = 1;
  private zoom = 1;
  private cam = { x: 0, y: 0 };
  private free = false;
  private at: Hex;
  private path: Hex[] = [];
  private stepped = 0;
  private facing = 1;
  private found = new Map<string, Set<string>>();
  private mapAt: Hex | null = null;
  private text = '';
  private art = new Map<string, GroundArt>();
  private sprites = new Map<string, Sprite>();
  private frame: { key: string; canvas: HTMLCanvasElement } | null = null;
  private grain: CanvasPattern | null = null;
  private raf = 0;
  private last = 0;
  private wipe = { t: 1, run: null as null | (() => void) };
  private beastAt: Hex | null = null;
  private beastFrom: Hex | null = null;
  private beastT = 1;
  private pops: { x: number; y: number; t: number; text: string }[] = [];
  private bursts: { x: number; y: number; t: number; big: boolean }[] = [];
  private pointers = new Map<number, { x: number; y: number }>();
  private drag = { moved: 0, pinch: 0 };
  private off: () => void;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d')!;
    this.board = makeMap(this.seed);
    this.at = this.board.start;
    this.off = this.listen();
    this.raf = requestAnimationFrame(this.tick);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.off();
  }

  resize(w: number, h: number): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.zoom = Math.max(1, Math.min(1.45, w / 620));
    this.snap();
  }

  // ---- moving between boards ----

  restart(seed: number): void {
    this.seed = seed;
    this.found.clear();
    this.mapAt = null;
    this.art.clear();
    this.show(makeMap(seed), null, 'Nine places lie round your camp. The farther from camp, the wilder the ground.');
  }

  setStyle(style: Style): void {
    if (style === this.style) return;
    this.style = style;
    this.sprites.clear();
    this.free = false;
    this.snap();
  }

  toMap(): void {
    if (this.board.kind === 'map') return;
    this.change(() => this.show(makeMap(this.seed), this.mapAt, 'Back on the map.'));
  }

  enter(place: PlaceId, level: number): void {
    const p = placeById(place);
    if (this.board.kind === 'map') this.mapAt = this.at;
    const site = this.board.sites.find((s) => s.place === place);
    if (site) this.mapAt = site.hex;
    this.change(() => {
      const text = level === 1 ? p.arrive : p.deeper[level - 2]!;
      this.show(makeInside(this.seed, place, level), null, text);
    });
  }

  private change(run: () => void): void {
    this.path = [];
    this.wipe = { t: 0, run };
  }

  private show(board: Board, at: Hex | null, text: string): void {
    this.board = board;
    this.at = at ?? board.start;
    this.path = [];
    this.pops = [];
    this.bursts = [];
    this.stepped = 0;
    this.text = text;
    this.beastAt = this.beastFrom = board.walker[0] ?? null;
    this.beastT = 1;
    this.free = false;
    // Keep a few painted grounds, so going back is instant, without filling a phone's memory.
    while (this.art.size > 3) this.art.delete(this.art.keys().next().value!);
    if (this.sprites.size > 220) this.sprites.clear();
    this.snap();
    this.tell();
  }

  private tell(): void {
    const b = this.board;
    const found = this.found.get(b.id)?.size ?? 0;
    this.onView({ kind: b.kind, place: b.place, level: b.level, found, total: b.finds.size, text: this.text });
  }

  private say(text: string): void {
    this.text = text;
    this.tell();
  }

  // ---- camera ----

  private get tilt(): number {
    return tiltOf(this.style);
  }

  private scale(): number {
    return HEX * this.zoom;
  }

  private center(): { x: number; y: number } {
    const i = this.inset;
    return { x: (i.left + this.w - i.right) / 2, y: (i.top + this.h - i.bottom) / 2 };
  }

  private walkerPos(): { x: number; y: number } {
    const t = this.path.length ? this.stepped : 0;
    const to = this.path[0] ?? this.at;
    return { x: cx(this.at) + (cx(to) - cx(this.at)) * t, y: cy(this.at) + (cy(to) - cy(this.at)) * t };
  }

  private snap(): void {
    this.cam = this.clamp(this.walkerPos());
  }

  private clamp(c: { x: number; y: number }): { x: number; y: number } {
    const map = this.board.kind === 'map';
    const cols = map ? 17 : 13;
    const rows = map ? 24 : 14;
    const s = this.scale();
    const i = this.inset;
    const halfW = (this.w - i.left - i.right) / 2 / s;
    const halfH = (this.h - i.top - i.bottom) / 2 / s / this.tilt;
    const lim = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
    return { x: lim(c.x, -1.2 + halfW, (cols - 1) * 1.5 + 1.2 - halfW), y: lim(c.y, -1.4 + halfH, (rows - 0.5) * Math.sqrt(3) + 0.6 - halfH) };
  }

  private toScreen(x: number, y: number): { x: number; y: number } {
    const c = this.center();
    const s = this.scale();
    return { x: c.x + (x - this.cam.x) * s, y: c.y + (y - this.cam.y) * s * this.tilt };
  }

  private toHex(px: number, py: number): Hex {
    const c = this.center();
    const s = this.scale();
    return pixelToHex({ x: (px - c.x) / s + this.cam.x, y: (py - c.y) / (s * this.tilt) + this.cam.y }, 1);
  }

  private zoomAt(px: number, py: number, factor: number): void {
    const c = this.center();
    const s = this.scale();
    const x = (px - c.x) / s + this.cam.x;
    const y = (py - c.y) / (s * this.tilt) + this.cam.y;
    this.zoom = Math.min(2.6, Math.max(0.42, this.zoom * factor));
    const n = this.scale();
    this.cam = this.clamp({ x: x - (px - c.x) / n, y: y - (py - c.y) / (n * this.tilt) });
    this.free = true;
  }

  // ---- input ----

  private listen(): () => void {
    const el = this.canvas;
    const spot = (e: PointerEvent | WheelEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const spread = () => {
      const [a, b] = [...this.pointers.values()];
      return a && b ? { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
    };
    const down = (e: PointerEvent) => {
      this.pointers.set(e.pointerId, spot(e));
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // The pointer has already gone, which is fine.
      }
      if (this.pointers.size === 1) this.drag.moved = 0;
      else this.drag = { moved: 99, pinch: spread()!.d };
    };
    const move = (e: PointerEvent) => {
      const was = this.pointers.get(e.pointerId);
      if (!was) return;
      const now = spot(e);
      this.pointers.set(e.pointerId, now);
      if (this.pointers.size === 1) {
        this.drag.moved += Math.hypot(now.x - was.x, now.y - was.y);
        if (this.drag.moved > 8) {
          this.free = true;
          const s = this.scale();
          this.cam = this.clamp({ x: this.cam.x - (now.x - was.x) / s, y: this.cam.y - (now.y - was.y) / (s * this.tilt) });
        }
      } else {
        const p = spread()!;
        if (this.drag.pinch > 0) this.zoomAt(p.x, p.y, p.d / this.drag.pinch);
        this.drag.pinch = p.d;
      }
    };
    const up = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId);
      const tap = p && this.pointers.size === 1 && this.drag.moved <= 8 && e.type === 'pointerup';
      this.pointers.delete(e.pointerId);
      if (tap) this.tap(this.landmark(p.x, p.y) ?? this.toHex(p.x, p.y));
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = spot(e);
      this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0014));
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }

  /** Landmarks are bigger than their hex, so a tap anywhere on the picture counts. */
  private landmark(px: number, py: number): Hex | null {
    const b = this.board;
    const deep = b.level === LEVELS && b.exit ? [b.exit] : [];
    const flat = this.style === 'paper';
    const k = this.scale() * (b.kind === 'map' ? 0.8 : 1);
    for (const h of [...b.sites.map((s) => s.hex), ...deep]) {
      const at = this.toScreen(cx(h), cy(h));
      const x = (px - at.x) / k;
      const y = (py - at.y) / k;
      if (flat ? Math.hypot(x, y) < 1.4 : Math.abs(x) < 0.85 && y > -2.1 && y < 0.7) return h;
      if (b.kind === 'map' && Math.abs(px - at.x) < 50 && Math.abs(py - at.y - this.scale() * (flat ? 1.28 : 0.72)) < 15) return h;
    }
    if (this.style === 'stage') {
      // A standing medallion counts too, not only the ground under it.
      for (const key of b.finds) {
        const h = b.cells.get(key)!.hex;
        if (this.found.get(b.id)?.has(key)) continue;
        const at = this.toScreen(cx(h), cy(h));
        if (Math.abs(px - at.x) < 0.55 * k && py - at.y > -1.1 * k && py - at.y < 0.3 * k) return h;
      }
    }
    return null;
  }

  private tap(h: Hex): void {
    if (this.wipe.run) return;
    const c = this.board.cells.get(hexKey(h));
    if (!c || c.rim) return;
    if (this.beastAt && hexKey(this.beastAt) === c.key) return this.say(`${BEAST_NAMES[this.board.place!]}.`);
    if (hexKey(this.at) === c.key) {
      this.path = [];
      return this.arrive(true);
    }
    if (!passable(c)) return this.say(c.ground === 'water' && c.place !== 'stream' && c.place !== 'springs' ? 'Too deep to wade.' : placeById(c.place).blocked);
    // Mid step, plan from the hex being stepped into.
    const next = this.path[0];
    const path = findPath(this.board.cells, next ?? this.at, h);
    if (!path) return this.say('No way through to there.');
    this.path = next ? [next, ...path] : path;
    this.free = false;
  }

  private arrive(tapped = false): void {
    const b = this.board;
    const k = hexKey(this.at);
    if (b.finds.has(k)) {
      const got = this.found.get(b.id) ?? new Set<string>();
      if (!got.has(k)) {
        got.add(k);
        this.found.set(b.id, got);
        const p = placeById(b.place!);
        this.pops.push({ x: cx(this.at), y: cy(this.at), t: 0, text: `+1 ${p.find}` });
        this.bursts.push({ x: cx(this.at), y: cy(this.at), t: 0, big: false });
        this.say(got.size === b.finds.size ? `${p.find}. That was the last of it here.` : `${p.find}.`);
      }
    }
    if (this.path.length) return;
    if (b.kind === 'map') {
      const site = b.sites.find((s) => hexKey(s.hex) === k);
      if (site) this.enter(site.place, 1);
      else if (tapped && b.camp && hexKey(b.camp) === k) this.say('Camp.');
      return;
    }
    if (b.exit && hexKey(b.exit) === k) {
      if (b.level < LEVELS) this.enter(b.place!, b.level + 1);
      else {
        this.bursts.push({ x: cx(this.at), y: cy(this.at), t: 0, big: true });
        this.say(placeById(b.place!).heart);
      }
    } else if (hexKey(b.start) === k) {
      if (b.level > 1) this.enter(b.place!, b.level - 1);
      else this.toMap();
    }
  }

  // ---- time ----

  private tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(50, now - this.last);
    this.last = now;
    if (this.w < 10) return;
    if (this.path.length && !this.wipe.run) {
      this.stepped += dt / STEP_MS;
      const dx = cx(this.path[0]!) - cx(this.at);
      if (dx) this.facing = Math.sign(dx);
      while (this.stepped >= 1 && this.path.length) {
        this.stepped -= 1;
        this.at = this.path.shift()!;
        this.arrive();
      }
      if (!this.path.length) this.stepped = 0;
    }
    if (!this.free) {
      const aim = this.clamp(this.walkerPos());
      const k = 1 - Math.exp(-dt / 160);
      this.cam = { x: this.cam.x + (aim.x - this.cam.x) * k, y: this.cam.y + (aim.y - this.cam.y) * k };
    }
    if (this.wipe.t < 1 || this.wipe.run) {
      this.wipe.t += dt / 300;
      if (this.wipe.t >= 1 && this.wipe.run) {
        const run = this.wipe.run;
        this.wipe = { t: 0, run: null };
        run();
      }
    }
    this.moveBeast(dt, now);
    for (const p of this.pops) p.t += dt / 1300;
    this.pops = this.pops.filter((p) => p.t < 1);
    for (const p of this.bursts) p.t += dt / (p.big ? 1700 : 700);
    this.bursts = this.bursts.filter((p) => p.t < 1);
    this.draw(now / 1000);
  };

  private moveBeast(dt: number, now: number): void {
    if (!this.beastAt) return;
    if (this.beastT < 1) {
      this.beastT = Math.min(1, this.beastT + dt / 520);
      return;
    }
    // Wanders now and then, and keeps out of the way.
    const close = hexDistance(this.beastAt, this.at) <= 2;
    if (Math.floor(now / 1000) % (close ? 1 : 5) !== 0 || Math.random() > (close ? 0.12 : 0.02)) return;
    const taken = new Set([hexKey(this.at), hexKey(this.board.start), this.board.exit ? hexKey(this.board.exit) : '', ...this.board.finds]);
    const free = neighbors(this.beastAt).filter((n) => passable(this.board.cells.get(hexKey(n))) && !taken.has(hexKey(n)));
    if (!free.length) return;
    free.sort((a, b) => hexDistance(b, this.at) - hexDistance(a, this.at));
    this.beastFrom = this.beastAt;
    this.beastAt = close ? free[0]! : free[Math.floor(Math.random() * free.length)]!;
    this.beastT = 0;
  }

  // ---- drawing ----

  private sprite(kind: Kind, place: PlaceId, w: number, v = 0, outer = false): Sprite {
    const step = Math.round(w * 8) / 8;
    const key = `${kind}|${place}|${step}|${v}|${outer}`;
    const known = this.sprites.get(key);
    if (known) return known;
    const p = palette(place, step, this.style);
    const flat = this.style === 'paper';
    const big = kind === 'heart' || kind === 'camp';
    const figure = kind === 'hero' || kind === 'beast' || kind === 'base';
    const box = big ? { l: 2.15, u: flat ? 2.1 : 3, d: flat ? 2.1 : 1.1 } : figure ? { l: 1.25, u: 1.85, d: 0.6 } : { l: 1.3, u: flat ? 1.3 : 2.1, d: flat ? 1.3 : 0.95 };
    const res = HEX * this.dpr * 1.35;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(box.l * 2 * res);
    canvas.height = Math.ceil((box.u + box.d) * res);
    const g = canvas.getContext('2d')!;
    g.setTransform(res, 0, 0, res, box.l * res, box.u * res);
    const kit = KITS[this.style];
    if (kind === 'wall') kit.wall(g, place, p, v, outer);
    else if (kind === 'decor') kit.decor(g, place, p, v);
    else if (kind === 'float') kit.float(g, place, p, v);
    else if (kind === 'stones') kit.stones(g, p, v);
    else if (kind === 'find') kit.find(g, place, p);
    else if (kind === 'down') kit.wayDown(g, p);
    else if (kind === 'up') kit.wayUp(g, p);
    else if (kind === 'heart') kit.heart(g, place, p);
    else if (kind === 'camp') kit.camp(g, p);
    else if (kind === 'hero') hero(g, this.style, p, v);
    else if (kind === 'base') heroBase(g, this.style, p);
    else beast(g, place, this.style, p, v);
    const out = { canvas, x: -box.l, y: -box.u, w: box.l * 2, h: box.u + box.d };
    this.sprites.set(key, out);
    return out;
  }

  private put(s: Sprite, x: number, y: number, size = 1, o: { sway?: number; turn?: number; flip?: boolean; alpha?: number; lift?: number } = {}): void {
    const g = this.g;
    const at = this.toScreen(x, y);
    const k = this.scale() * size * this.dpr;
    const f = o.flip ? -1 : 1;
    const c = Math.cos(o.turn ?? 0);
    const n = Math.sin(o.turn ?? 0);
    g.setTransform(k * c * f, k * n, -(o.sway ?? 0) * k - k * n, k * c, at.x * this.dpr, (at.y - (o.lift ?? 0) * this.scale()) * this.dpr);
    g.globalAlpha = o.alpha ?? 1;
    g.drawImage(s.canvas, s.x, s.y, s.w, s.h);
    g.globalAlpha = 1;
  }

  private ground(): GroundArt {
    const key = `${this.board.id}|${this.seed}|${this.style}`;
    let art = this.art.get(key);
    if (!art) {
      art = paintGround(this.board, this.style, HEX * Math.min(this.dpr, this.board.kind === 'map' ? 1.6 : 2));
      this.art.set(key, art);
    }
    return art;
  }

  private draw(t: number): void {
    const g = this.g;
    const b = this.board;
    const flat = this.style === 'paper';
    const here = b.cells.get(hexKey(this.at))!;
    const mood = palette(here.place, here.w, this.style);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = shade(mood.ground, -0.12);
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const art = this.ground();
    const o = this.toScreen(art.x, art.y);
    const s = this.scale();
    g.imageSmoothingQuality = 'high';
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.drawImage(art.canvas, o.x, o.y, art.w * s, art.h * s * this.tilt);

    const got = this.found.get(b.id);
    const walker = this.walkerPos();
    const items: Item[] = [];
    const keep = this.style === 'stage' ? [...[...b.finds].filter((k) => !got?.has(k)).map((k) => b.cells.get(k)!.hex), ...(b.exit ? [b.exit] : [])].map((h) => ({ x: cx(h), y: cy(h) })) : [];
    const small = b.kind === 'map' ? 0.82 : flat ? 0.97 : 0.9;
    const sites = new Map(b.sites.map((x) => [hexKey(x.hex), x.place]));
    const margin = 3 * s;
    for (const c of b.cells.values()) {
      const x = cx(c.hex);
      const y = cy(c.hex);
      const p = this.toScreen(x, y);
      if (p.x < -margin || p.x > this.w + margin || p.y < -margin || p.y > this.h + margin * 1.2) continue;
      const v = Math.floor(c.roll * 997) % 6;
      const breeze = (0.8 + c.w * 0.9) * (Math.sin(t * 1.3 + x * 0.7 + y * 0.4) * 0.5 + Math.sin(t * 0.6 + x) * 0.5);
      const site = sites.get(c.key);
      if (site) {
        items.push({ y: y - 0.02, draw: () => this.put(this.sprite('heart', site, c.w), x, y, flat ? 0.72 : 0.8, flat ? { turn: breeze * 0.012 } : {}) });
        continue;
      }
      if (b.camp && hexKey(b.camp) === c.key) {
        items.push({ y: y - 0.3, draw: () => this.put(this.sprite('camp', 'orchard', 0), x, y - 0.35, 0.85) });
        continue;
      }
      if (b.exit && hexKey(b.exit) === c.key) {
        if (b.level === LEVELS) items.push({ y: y - 0.02, draw: () => this.put(this.sprite('heart', c.place, c.w), x, y - (flat ? 0 : 0.35), flat ? 0.95 : 1, flat ? { turn: breeze * 0.012 } : { alpha: Math.abs(x - walker.x) < 2.2 && walker.y < y - 0.3 && y - walker.y < 3.6 ? 0.55 : 1 }) });
        else items.push({ y: -99, draw: () => this.exitGlow(x, y, t, mood, () => this.put(this.sprite('down', c.place, c.w), x, y)) });
        continue;
      }
      if (b.kind === 'inside' && hexKey(b.start) === c.key) {
        items.push({ y: -99, draw: () => this.put(this.sprite('up', c.place, c.w), x, y) });
        continue;
      }
      if (c.rim && b.kind === 'map' && c.roll < 0.35) continue;
      if (c.ground === 'wall') {
        const outer = c.rim || c.hex.q === 0 || c.hex.q === 12 || b.kind === 'map' ? c.roll < 0.62 || b.kind === 'inside' : this.isEdge(c);
        // In the field guide a tall thing in front of the walker goes see-through.
        // On the paper stage the same goes for whatever hides a find or the way on.
        const hides = !flat && ((Math.abs(x - walker.x) < 1.6 && y > walker.y + 0.2 && y - walker.y < 2.4) || keep.some((k) => Math.abs(x - k.x) < 1 && y > k.y + 0.2 && y - k.y < 2));
        const stiff = c.place === 'quarry' || c.place === 'ruins' || c.place === 'springs' || c.place === 'hive' || c.place === 'stream';
        items.push({
          y,
          draw: () => this.put(this.sprite('wall', c.place, c.w, v, outer), x, y, small, { sway: flat || stiff ? 0 : breeze * 0.028, turn: flat && !stiff ? breeze * 0.03 : 0, flip: !flat && !stiff && c.roll > 0.5, alpha: hides ? 0.5 : 1 }),
        });
      } else if (c.ground === 'water') {
        items.push({ y: -98.5, draw: () => this.glint(p.x, p.y, t, c, mood) });
        if (v < 2 || (v < 4 && c.place === 'springs')) items.push({ y: -98, draw: () => this.put(this.sprite('float', c.place, c.w, v), x, y + (this.style === 'guide' ? 0.18 : 0) + breeze * 0.025, 0.9, { turn: flat ? breeze * 0.06 : 0 }) });
      } else if (c.ground === 'stones') {
        items.push({ y: -97, draw: () => this.put(this.sprite('stones', c.place, c.w, v % 3), x, y) });
      } else if (b.finds.has(c.key)) {
        if (!got?.has(c.key)) items.push({ y: y + 0.01, draw: () => this.findGlow(x, y, t, mood, () => this.put(this.sprite('find', c.place, c.w), x, y, 1.12, { lift: 0.07 + Math.sin(t * 2.4 + x) * 0.05 })) });
      } else if (c.decor && !c.road) {
        items.push({ y: flat ? -96 : y - 0.05, draw: () => this.put(this.sprite('decor', c.place, c.w, v), x, y, b.kind === 'map' ? 0.8 : 0.92, { sway: flat ? 0 : breeze * 0.03, turn: flat ? c.roll * 6 : 0 }) });
      }
    }

    if (this.beastAt && this.beastFrom && b.place) {
      const e = this.beastT;
      const x = cx(this.beastFrom) + (cx(this.beastAt) - cx(this.beastFrom)) * e;
      const y = cy(this.beastFrom) + (cy(this.beastAt) - cy(this.beastFrom)) * e;
      const fly = flies(b.place);
      const beat = fly ? Math.round(Math.abs(Math.sin(t * 5)) * 4) / 4 : 0;
      const place = b.place;
      items.push({ y: y + 0.02, draw: () => this.put(this.sprite('beast', place, here.w, beat), x, y + (flat ? 0 : 0.2), 1 + Math.sin(t * 2) * 0.012, { flip: cx(this.beastAt!) > cx(this.beastFrom!), lift: flat ? 0 : fly ? 0.3 + Math.sin(t * 2) * 0.1 : Math.sin(e * Math.PI) * 0.12 }) });
    }
    {
      const step = this.path.length ? Math.round(this.stepped * 4) / 4 : 0;
      const bob = this.path.length ? Math.abs(Math.sin(this.stepped * Math.PI)) * 0.09 : 0;
      const breathe = 1 + (this.path.length ? 0 : Math.sin(t * 1.9) * 0.01);
      items.push({
        y: walker.y + 0.05,
        draw: () => {
          this.put(this.sprite('base', here.place, here.w), walker.x, walker.y);
          this.put(this.sprite('hero', here.place, here.w, step), walker.x, walker.y + (flat ? 0.5 : 0), (flat ? 0.74 : 1) * breathe, { flip: this.facing < 0, lift: bob });
        },
      });
    }
    items.sort((a, c) => a.y - c.y);
    let pulsed = false;
    for (const i of items) {
      if (!pulsed && i.y > -90) {
        pulsed = true;
        this.pulse(t, mood);
      }
      i.draw();
    }

    if (b.kind === 'inside' && here.w > 0.6) this.eyes(t, mood);
    if (this.path.length) this.trail(mood);
    this.air(t, here, mood);
    this.burst(mood);
    this.popups();
    this.light(mood);
    if (this.style === 'guide' && b.kind === 'inside' && here.w > 0.3) this.lamps(t, mood);
    if (b.kind === 'map') this.labels();
    this.corners(here.place, here.w);
    this.curtain(mood);
  }

  private isEdge(c: Cell): boolean {
    const row = c.hex.r + Math.floor(c.hex.q / 2);
    return row <= 0 || row >= 13;
  }

  private exitGlow(x: number, y: number, t: number, p: Pal, body: () => void): void {
    this.halo(x, y, 1.5 + Math.sin(t * 2) * 0.12, p.accent2, 0.55);
    body();
  }

  private findGlow(x: number, y: number, t: number, p: Pal, body: () => void): void {
    this.halo(x, y, 0.95 + Math.sin(t * 2.4 + x) * 0.1, p.line, 0.75);
    body();
  }

  private halo(x: number, y: number, r: number, color: string, a: number): void {
    const g = this.g;
    const at = this.toScreen(x, y);
    const s = this.scale() * this.dpr;
    g.setTransform(s, 0, 0, s * this.tilt, at.x * this.dpr, at.y * this.dpr);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
    f.addColorStop(0, alpha(color, a));
    f.addColorStop(1, alpha(color, 0));
    g.fillStyle = f;
    g.fillRect(-r, -r, r * 2, r * 2);
  }

  /** Light sliding over the water. A stream runs, a pool only stirs. */
  private glint(x: number, y: number, t: number, c: Cell, p: Pal): void {
    const g = this.g;
    const s = this.scale();
    const run = c.place === 'stream' ? 0.35 : 0.12;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.lineCap = 'round';
    g.lineWidth = Math.max(1, s * (this.style === 'guide' ? 0.04 : 0.05));
    for (let i = 0; i < 2; i++) {
      const k = (t * run + c.roll * 5 + i * 0.5) % 1;
      const gx = x + (k - 0.5) * s * 0.9;
      const gy = y + ((i ? 0.32 : -0.22) + Math.sin(k * 6 + c.roll * 9) * 0.05) * s;
      g.strokeStyle = alpha(this.style === 'guide' ? '#ffffff' : p.line, Math.sin(k * Math.PI) * 0.5);
      g.beginPath();
      g.moveTo(gx - s * 0.18, gy);
      g.quadraticCurveTo(gx, gy - s * 0.06, gx + s * 0.18, gy);
      g.stroke();
    }
  }

  /** On the last levels something watches from the walls, and blinks. */
  private eyes(t: number, p: Pal): void {
    const g = this.g;
    const s = this.scale();
    const w = this.walkerPos();
    for (const c of this.board.cells.values()) {
      if (c.ground !== 'wall' || c.roll > (p.w > 0.9 ? 0.2 : 0.08)) continue;
      const x = cx(c.hex);
      const y = cy(c.hex);
      const at = this.toScreen(x, y);
      if (at.x < -30 || at.x > this.w + 30 || at.y < -30 || at.y > this.h + 30) continue;
      const k = Math.sin(t * 0.7 + c.roll * 400);
      const open = Math.min(1, Math.max(0, (k + 0.35) * 5)) * (Math.sin(t * 2.3 + c.roll * 900) > 0.985 ? 0.1 : 1);
      if (open < 0.05) continue;
      const a = Math.atan2(w.y - y, w.x - x);
      const top = this.style === 'paper' ? 0 : 0.62;
      const look = Math.cos(a) * 0.07;
      for (const d of [-1, 1]) {
        // Narrow and slanted, with a slit that follows the walker.
        g.setTransform(s * this.dpr, 0, 0, s * this.dpr, (at.x + d * s * 0.21) * this.dpr, (at.y - top * s) * this.dpr);
        g.rotate(d * -0.32);
        const almond = (r: number, h: number, fill: string) => {
          g.fillStyle = fill;
          g.beginPath();
          g.moveTo(-r, 0);
          g.quadraticCurveTo(0, -h * open, r, 0);
          g.quadraticCurveTo(0, h * open, -r, 0);
          g.fill();
        };
        almond(0.27, 0.36, p.ink);
        almond(0.2, 0.23, p.w > 0.9 ? p.accent : p.line);
        g.fillStyle = p.ink;
        g.beginPath();
        g.ellipse(look, 0, 0.032, 0.1 * open, 0, 0, TAU);
        g.fill();
      }
    }
  }

  /** The heart of a place beats: rings run out over the ground from it. */
  private pulse(t: number, p: Pal): void {
    const b = this.board;
    if (b.kind !== 'inside' || b.level < LEVELS || !b.exit) return;
    const g = this.g;
    const at = this.toScreen(cx(b.exit), cy(b.exit));
    const s = this.scale() * this.dpr;
    for (let i = 0; i < 4; i++) {
      const k = (t * 0.11 + i / 4) % 1;
      const r = 1.5 + k * 13;
      const a = Math.sin(k * Math.PI) * 0.6;
      const color = i % 2 ? p.accent : p.accent2;
      g.setTransform(s, 0, 0, s * this.tilt, at.x * this.dpr, at.y * this.dpr);
      if (this.style === 'guide') {
        g.strokeStyle = alpha(color, a * 0.3);
        g.lineWidth = 0.7;
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.stroke();
        g.strokeStyle = alpha(p.line, a * 0.7);
        g.lineWidth = 0.05;
        g.stroke();
      } else {
        const n = Math.round(r * 5);
        g.fillStyle = alpha(color, a * 1.4);
        for (let j = 0; j < n; j++) {
          const u = (j / n) * TAU + (i % 2 ? t : -t) * 0.06;
          const c = Math.cos(u);
          const d = Math.sin(u);
          const h = j % 2 ? 0.34 : 0.2;
          g.beginPath();
          g.moveTo(c * r - d * 0.14, d * r + c * 0.14);
          g.lineTo(c * (r + h), d * (r + h));
          g.lineTo(c * r + d * 0.14, d * r - c * 0.14);
          g.fill();
        }
      }
    }
  }

  /** In the dark, the finds, the way on and the heart give off their own light. */
  private lamps(t: number, p: Pal): void {
    const b = this.board;
    const got = this.found.get(b.id);
    this.g.globalCompositeOperation = 'screen';
    for (const k of b.finds) {
      const c = b.cells.get(k)!;
      if (!got?.has(k)) this.halo(cx(c.hex), cy(c.hex) - 0.2, 1.7 + Math.sin(t * 2 + c.roll * 9) * 0.15, p.accent, 0.4 * p.w);
    }
    if (b.exit) this.halo(cx(b.exit), cy(b.exit) - (b.level === LEVELS ? 1 : 0), (b.level === LEVELS ? 4.6 : 2.4) + Math.sin(t * 1.4) * 0.3, p.accent2, 0.42 * p.w);
    this.g.globalCompositeOperation = 'source-over';
  }

  private trail(p: Pal): void {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const [i, h] of this.path.entries()) {
      const at = this.toScreen(cx(h), cy(h));
      const last = i === this.path.length - 1;
      g.fillStyle = p.line;
      g.strokeStyle = alpha(p.ink, 0.7);
      g.lineWidth = 1.5;
      g.beginPath();
      g.ellipse(at.x, at.y, last ? 7 : 3.5, (last ? 7 : 3.5) * this.tilt, 0, 0, TAU);
      g.fill();
      g.stroke();
    }
  }

  /** What drifts in the air tells the places apart even before you look at the ground. */
  private air(t: number, here: Cell, p: Pal): void {
    const g = this.g;
    const flat = this.style !== 'guide';
    const rng = createRng(PLACES.findIndex((x) => x.id === here.place) + 5);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (here.place === 'springs' || (this.board.kind === 'map' && here.place === 'stream')) {
      for (const c of this.board.cells.values()) {
        if (c.ground !== 'water' || c.place !== 'springs') continue;
        for (let i = 0; i < 2; i++) {
          const k = (t * 0.22 + c.roll * 7 + i * 0.5) % 1;
          const at = this.toScreen(cx(c.hex) + Math.sin(t * 0.7 + c.roll * 20 + i) * 0.25, cy(c.hex));
          if (at.x < -60 || at.x > this.w + 60 || at.y < -20 || at.y > this.h + 90) continue;
          const r = (10 + k * 26) * this.zoom;
          const y = at.y - k * 70 * this.zoom;
          const a = Math.sin(k * Math.PI) * 0.4;
          if (flat) {
            g.fillStyle = alpha(p.line, a * 0.75);
            g.beginPath();
            for (let j = 0; j < 3; j++) g.arc(at.x + (j - 1) * r * 0.6, y - (j === 1 ? r * 0.3 : 0), r * 0.5, 0, TAU);
            g.fill();
          } else {
            const f = g.createRadialGradient(at.x, y, 0, at.x, y, r);
            f.addColorStop(0, alpha('#fffaf0', a));
            f.addColorStop(1, '#fffaf000');
            g.fillStyle = f;
            g.fillRect(at.x - r, y - r, r * 2, r * 2);
          }
        }
      }
    }
    if (!flat) this.mist(t, p);
    const n = Math.round(Math.min(46, (this.w * this.h) / 11000) * (0.7 + here.w * 0.6));
    const wrap = (v: number, m: number) => ((v % m) + m) % m;
    const px = this.cam.x * this.scale() * 1.08;
    const py = this.cam.y * this.scale() * this.tilt * 1.08;
    for (let i = 0; i < n; i++) {
      const a = rng();
      const c = rng();
      const speed = 0.5 + rng();
      const W = this.w + 80;
      const H = this.h + 80;
      let x = a * W;
      let y = c * H;
      const col = i % 3 === 0 ? p.accent2 : i % 3 === 1 ? p.accent : p.line;
      switch (here.place) {
        case 'orchard':
        case 'thicket': {
          x += t * 14 * speed + Math.sin(t + i) * 18;
          y += t * 20 * speed;
          x = wrap(x - px, W) - 40;
          y = wrap(y - py, H) - 40;
          leaf(g, x, y, t * speed + i, here.place === 'orchard' ? 7 : 10, 2.6, alpha(here.place === 'orchard' ? p.accent2 : i % 2 ? p.leaf : p.accent, 0.85));
          break;
        }
        case 'reeds':
        case 'quarry':
          x = wrap(x + t * 24 * speed - px, W) - 40;
          y = wrap(y + Math.sin(t * 0.6 + i) * 14 - py, H) - 40;
          if (here.place === 'reeds') for (let k = 0; k < 5; k++) leaf(g, x, y, -Math.PI / 2 + (k - 2) * 0.5, 6, 0.8, alpha(p.line, 0.75));
          else {
            g.fillStyle = alpha(p.accent2, 0.4);
            g.fillRect(x, y, 2 + speed * 1.4, 2 + speed * 1.4);
          }
          break;
        case 'silk': {
          x = wrap(x + t * 7 * speed - px, W) - 40;
          y = wrap(y + t * 5 * speed - py, H) - 40;
          g.strokeStyle = alpha(p.line, 0.6);
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(x, y);
          g.bezierCurveTo(x + 8, y + Math.sin(t + i) * 8, x + 16, y - Math.sin(t * 0.8 + i) * 8, x + 26, y + 3);
          g.stroke();
          break;
        }
        case 'hive': {
          x = wrap(x + Math.sin(t * 1.4 * speed + i) * 40 + t * 16 - px, W) - 40;
          y = wrap(y + Math.cos(t * 1.9 * speed + i * 2) * 26 - py, H) - 40;
          const f = 0.6 + Math.abs(Math.sin(t * 22 + i)) * 0.5;
          g.fillStyle = alpha('#ffffff', 0.6);
          g.beginPath();
          g.ellipse(x - 1.5, y - 3, 2.2, 3.4 * f, -0.5, 0, TAU);
          g.ellipse(x + 2.5, y - 3, 2.2, 3.4 * f, 0.5, 0, TAU);
          g.fill();
          g.fillStyle = p.wall;
          g.beginPath();
          g.ellipse(x, y, 4, 2.6, 0, 0, TAU);
          g.fill();
          g.fillStyle = p.ink;
          g.fillRect(x - 1.6, y - 2.4, 1.2, 4.8);
          g.fillRect(x + 1, y - 2.2, 1.1, 4.4);
          break;
        }
        default: {
          x = wrap(x + Math.sin(t * 0.5 + i) * 16 - px, W) - 40;
          y = wrap(y - t * 8 * speed - py, H) - 40;
          const pulse = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.1 * speed + i));
          if (flat) leaf(g, x, y, i, 6, 1.6, alpha(col, pulse));
          else {
            g.fillStyle = alpha(col, pulse * 0.28);
            g.beginPath();
            g.arc(x, y, 5.5, 0, TAU);
            g.fill();
            g.fillStyle = alpha(p.line, pulse);
            g.beginPath();
            g.arc(x, y, 1.5, 0, TAU);
            g.fill();
          }
        }
      }
    }
  }

  /** Pale mist near the surface, colored smoke at the bottom, and clear air between. */
  private mist(t: number, p: Pal): void {
    const thick = Math.abs(p.w - 0.5) * 2;
    if (thick < 0.1) return;
    const g = this.g;
    const span = Math.max(this.w, this.h) * 0.5;
    const W = this.w + span * 2;
    const H = this.h + span;
    for (let i = 0; i < 6; i++) {
      const x = ((((i * 0.37 + t * 0.006 * (1 + (i % 3))) * W - this.cam.x * this.scale()) % W) + W) % W - span;
      const y = ((((i * 0.61) * H - this.cam.y * this.scale() * this.tilt) % H) + H) % H - span / 2;
      const r = span * (0.35 + (i % 3) * 0.1);
      const color = p.w < 0.5 ? '#fff6e0' : i % 2 ? p.accent2 : p.water;
      g.save();
      g.translate(x, y);
      g.scale(1.7, 0.5);
      const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
      f.addColorStop(0, alpha(color, thick * (p.w < 0.5 ? 0.3 : 0.17)));
      f.addColorStop(1, alpha(color, 0));
      g.fillStyle = f;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.restore();
    }
  }

  private labels(): void {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const size = this.zoom < 0.7 ? 11 : 13;
    g.font = `600 ${size}px system-ui, sans-serif`;
    for (const site of this.board.sites) {
      const at = this.toScreen(cx(site.hex), cy(site.hex));
      if (at.x < -80 || at.x > this.w + 80 || at.y < -80 || at.y > this.h + 40) continue;
      const name = placeById(site.place).name;
      const w = g.measureText(name).width + 18;
      const y = at.y + this.scale() * (this.style === 'paper' ? 1.28 : 0.72);
      plaque(g, at.x - w / 2, y - 11, w, 22);
      g.fillStyle = '#2b2620';
      g.fillText(name, at.x, y + 0.5);
    }
  }

  /** Leaves thrown up by a find, and many more on reaching the bottom of a place. */
  private burst(p: Pal): void {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const b of this.bursts) {
      const at = this.toScreen(b.x, b.y);
      const s = this.scale();
      const n = b.big ? 48 : 12;
      const out = 1 - (1 - b.t) ** 3;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4;
        const d = s * (b.big ? 1 + (i % 7) * 0.6 : 0.7 + (i % 3) * 0.3) * out;
        const fall = b.t * b.t * s * (b.big ? 1.6 : 0.6);
        const c = [p.accent, p.accent2, p.leaf, p.line][i % 4]!;
        leaf(g, at.x + Math.cos(a) * d, at.y - s * 0.6 + Math.sin(a) * d * this.tilt + fall, a + b.t * 4, s * (b.big ? 0.34 : 0.24), s * 0.08, alpha(c, Math.min(1, (1 - b.t) * 2)));
      }
    }
  }

  private popups(): void {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.textAlign = 'center';
    g.font = '700 16px system-ui, sans-serif';
    for (const p of this.pops) {
      const at = this.toScreen(p.x, p.y);
      g.globalAlpha = Math.min(1, (1 - p.t) * 2.5);
      g.lineWidth = 4;
      g.lineJoin = 'round';
      g.strokeStyle = '#2b2620';
      g.fillStyle = '#fff6dc';
      const y = at.y - this.scale() * (1.5 + p.t * 0.9);
      g.strokeText(p.text, at.x, y);
      g.fillText(p.text, at.x, y);
    }
    g.globalAlpha = 1;
  }

  private light(p: Pal): void {
    const g = this.g;
    const W = this.w;
    const H = this.h;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.style === 'guide') {
      const sun = g.createLinearGradient(0, 0, W * 0.8, H * 0.7);
      sun.addColorStop(0, alpha(mix('#fff2c8', p.accent2, p.w * 0.5), 0.26));
      sun.addColorStop(0.55, alpha('#fff2c8', 0));
      g.fillStyle = sun;
      g.fillRect(0, 0, W, H);
      const r = Math.hypot(W, H) / 2;
      // Deeper is darker: a warm lamp round the walker, and the dark closing in past it.
      const w = this.walkerPos();
      const at = this.toScreen(w.x, w.y);
      const dark = 0.34 + p.w * 0.24;
      const reach = this.board.kind === 'map' ? r : this.scale() * (10 - p.w * 1.6);
      const v = g.createRadialGradient(at.x, at.y - this.scale() * 0.5, reach * 0.25, at.x, at.y, Math.min(r * 1.4, reach * 1.35));
      v.addColorStop(0, alpha(mix('#ffe2a0', p.accent2, p.w * 0.4), 0.05 + p.w * 0.14));
      v.addColorStop(0.35, alpha(p.shadow, 0));
      v.addColorStop(1, alpha(p.shadow, dark));
      g.fillStyle = v;
      g.fillRect(0, 0, W, H);
      return;
    }
    if (!this.grain) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const k = c.getContext('2d')!;
      const rng = createRng(8);
      for (let i = 0; i < 900; i++) {
        k.fillStyle = rng() < 0.5 ? 'rgba(255,250,235,0.10)' : 'rgba(60,40,20,0.09)';
        k.fillRect(rng() * 128, rng() * 128, 1 + rng() * 5, 1);
      }
      this.grain = g.createPattern(c, 'repeat');
    }
    if (this.grain) {
      g.fillStyle = this.grain;
      g.fillRect(0, 0, W, H);
    }
  }

  /** Leaves in the corners frame the picture, like looking through a gap. */
  private corners(place: PlaceId, w: number): void {
    const step = Math.round(w * 4) / 4;
    const key = `${this.style}|${place}|${step}|${this.w}|${this.h}|${this.inset.bottom}`;
    if (this.frame?.key !== key) {
      const canvas = document.createElement('canvas');
      canvas.width = this.canvas.width;
      canvas.height = this.canvas.height;
      const g = canvas.getContext('2d')!;
      const p = palette(place, step, this.style);
      const size = Math.min(150, Math.max(84, Math.min(this.w, this.h) * 0.22));
      if (this.style === 'paper') this.border(g, p);
      const low = this.h - this.inset.bottom;
      if (this.style !== 'paper') for (const [x, y, a] of [[-6, this.inset.top - 6, 0.35], [this.w + 6, this.inset.top - 6, Math.PI - 0.35], [-6, low + 6, -0.5], [this.w + 6, low + 6, Math.PI + 0.5]] as const) {
        for (let i = 0; i < 5; i++) {
          const turn = a + (i - 2) * 0.33;
          const len = size * (1 - Math.abs(i - 2) * 0.13);
          const color = step > 0.55 ? [p.accent2, p.leaf, p.accent, p.leaf, p.accent2][i]! : shade(p.leaf, (i % 2 ? -0.06 : 0) - 0.02);
          g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
          if (this.style === 'stage') {
            g.shadowColor = alpha(p.shadow, 0.6);
            g.shadowBlur = 7 * this.dpr;
            g.shadowOffsetY = 4 * this.dpr;
          }
          leaf(g, x, y, turn, len, len * 0.13, this.style === 'stage' ? color : alpha(shade(color, -0.05), 0.92));
          g.shadowColor = 'transparent';
          for (let k = 1; k < 8; k++) {
            const d = (len * k) / 8.5;
            const wide = len * 0.1 * Math.sin((k / 8.5) * Math.PI);
            for (const side of [-1, 1]) leaf(g, x + Math.cos(turn) * d, y + Math.sin(turn) * d, turn + side * 0.8, wide * 1.15, 1.3, alpha(p.line, step > 0.55 ? 0.7 : 0.32));
          }
        }
      }
      this.frame = { key, canvas };
    }
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.drawImage(this.frame.canvas, 0, 0);
  }

  /** A cut-paper frame: stepped teeth down both sides, with a band of frets behind them. */
  private border(g: Ctx, p: Pal): void {
    const u = Math.max(9, Math.min(15, this.w / 42));
    const side = (flip: boolean, depth: number, fill: string, shift: number) => {
      g.setTransform(flip ? -this.dpr : this.dpr, 0, 0, this.dpr, flip ? this.w * this.dpr : 0, 0);
      g.beginPath();
      g.moveTo(-20, -20);
      for (let y = -u * 6 + shift; y < this.h + u * 6; y += u * 6) {
        for (const [a, b] of [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2], [2, 4], [1, 4], [1, 5], [0, 5], [0, 6]] as const) g.lineTo((depth + a * 0.6) * u, y + b * u);
      }
      g.lineTo(-20, this.h + 20);
      g.closePath();
      g.shadowColor = alpha(p.shadow, 0.65);
      g.shadowBlur = 6 * this.dpr;
      g.shadowOffsetX = (flip ? -2 : 2) * this.dpr;
      g.shadowOffsetY = 2 * this.dpr;
      g.fillStyle = fill;
      g.fill();
      g.shadowColor = 'transparent';
    };
    for (const flip of [false, true]) {
      side(flip, 0.55, p.w > 0.4 ? p.accent2 : p.face, u * 3);
      side(flip, 0.2, p.w > 0.4 ? p.accent : p.leaf, 0);
      side(flip, -0.5, p.w > 0.4 ? p.ink : p.line, 0);
    }
  }

  private curtain(p: Pal): void {
    if (this.wipe.t >= 1 && !this.wipe.run) return;
    const g = this.g;
    const t = Math.min(1, this.wipe.t);
    const shut = this.wipe.run ? t : 1 - t;
    const e = shut * shut * (3 - 2 * shut);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = p.ink;
    if (this.style === 'guide') {
      // A hexagon closes on the walker.
      const at = this.toScreen(this.walkerPos().x, this.walkerPos().y);
      const r = Math.hypot(this.w, this.h) * (1 - e);
      g.beginPath();
      g.rect(0, 0, this.w, this.h);
      for (let i = 0; i <= 6; i++) {
        const a = (-i * TAU) / 6;
        if (i) g.lineTo(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r);
        else g.moveTo(at.x + r, at.y);
      }
      g.fill('evenodd');
      return;
    }
    // Two stepped sheets of paper close from the sides.
    const n = 12;
    const h = this.h / n;
    for (let i = 0; i < n; i++) {
      const lag = (i % 2) * 26 * (1 - e);
      const w = Math.max(0, (this.w / 2 + 2) * e * 1.02 - lag * (e < 1 ? 1 : 0));
      g.fillStyle = i % 2 ? p.ink : shade(p.ink, 0.05);
      g.fillRect(0, i * h, w, h + 1);
      g.fillRect(this.w - w, i * h, w, h + 1);
    }
  }
}

/** A small name plate with stepped corners. */
function plaque(g: Ctx, x: number, y: number, w: number, h: number): void {
  const c = 4;
  g.beginPath();
  g.moveTo(x + c, y);
  g.lineTo(x + w - c, y);
  g.lineTo(x + w - c, y + c);
  g.lineTo(x + w, y + c);
  g.lineTo(x + w, y + h - c);
  g.lineTo(x + w - c, y + h - c);
  g.lineTo(x + w - c, y + h);
  g.lineTo(x + c, y + h);
  g.lineTo(x + c, y + h - c);
  g.lineTo(x, y + h - c);
  g.lineTo(x, y + c);
  g.lineTo(x + c, y + c);
  g.closePath();
  g.fillStyle = '#f6ecd2f2';
  g.fill();
  g.strokeStyle = '#2b2620';
  g.lineWidth = 1.2;
  g.stroke();
}

/** One picture of a place for the list: its heart with a wall on each side. */
export function thumbnail(canvas: HTMLCanvasElement, place: PlaceId, style: Style, w: number): void {
  const g = canvas.getContext('2d')!;
  const p = palette(place, w, style);
  const kit = KITS[style];
  const s = canvas.height / (style === 'paper' ? 3.9 : 3.7);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = p.ground;
  g.fillRect(0, 0, canvas.width, canvas.height);
  const at = (x: number, y: number, k: number, body: () => void) => {
    g.setTransform(s * k, 0, 0, s * k, canvas.width / 2 + x * s, canvas.height * (style === 'paper' ? 0.5 : 0.8) + y * s);
    body();
  };
  const wide = canvas.width / canvas.height;
  if (wide > 1.2) for (const d of [-1, 1]) at(d * 1.95 * (wide / 1.6), style === 'paper' ? d * 0.7 : -0.1, 0.9, () => kit.wall(g, place, p, d + 2, false));
  at(0, 0, 1, () => kit.heart(g, place, p));
}
