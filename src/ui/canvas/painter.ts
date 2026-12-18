import { sprites, type SpriteId } from '../../art/sprites';
import { TERRAIN_IDS, type Board, type Layout } from '../../board/board';
import { TERRAIN, type TerrainId } from '../../board/terrain';
import { hexCorners, hexKey, hexToPixel, type Point } from '../../hex/hex';
import { board as boardTheme, colors, fight as fightTheme } from '../../theme';
import type { UnitView } from '../FightOverlay';

// The canvas board (engine step 2): terrain, fog and tokens drawn on two canvases instead of thousands of SVG shapes.
// Plain TypeScript, no React: HexBoard owns the camera and the input and hands this the scene and the camera.
// - Terrain: each terrain's hex (fill, ink outline, glyph) is drawn once per zoom level into a small image, and each
//   frame copies only the hexes on screen. While a pinch is under way the images stretch; they are made again when it settles.
// - Fog: one small mask a few pixels per hex, made again only when sight changes, scaled up soft over the board.
// - Tokens: on a second canvas above the SVG overlays, sliding from hex to hex on the same timing the camera glides.
// - The heart floor's beat: its fill is on a third canvas under the terrain, whose opacity a CSS animation moves, so the
//   beat costs no drawing at all.
// - Nothing is drawn unless something changed or a token slides.

export interface CanvasScene {
  board: Board;
  /** Hex size at zoom 1, as the SVG board uses it. */
  hexSize: number;
  explored: Set<string>;
  vision: Set<string>;
  /** How thick the fog is over hexes never seen. */
  deepFog: number;
  units: UnitView[];
  leaderId?: string | null;
  activeId?: string | null;
  targetId?: string | null;
  orderingId?: string | null;
  slide: { ms: number; ease: 'linear' | 'ease-out' };
}

export interface Camera {
  pan: Point;
  zoom: number;
}

/** How many pixels of fog mask per board pixel at zoom 1. */
const FOG_SCALE = 0.25;
/** The zoom has to rest this long before the terrain images are made again at the new size. */
const SETTLE_MS = 160;

const spritePaths = new Map<string, Path2D>();
function spritePath(id: SpriteId): Path2D {
  let p = spritePaths.get(id);
  if (!p) spritePaths.set(id, (p = new Path2D(sprites[id].d)));
  return p;
}

const centersCache = new WeakMap<Layout, Map<number, Float64Array>>();
/** Hex centers at zoom 1, x and y by hex number, worked out once per map and hex size. */
function centers(layout: Layout, size: number): Float64Array {
  let bySize = centersCache.get(layout);
  if (!bySize) centersCache.set(layout, (bySize = new Map()));
  let out = bySize.get(size);
  if (!out) {
    out = new Float64Array(layout.size * 2);
    layout.hexes.forEach((h, i) => {
      const p = hexToPixel(h, size);
      out![i * 2] = p.x;
      out![i * 2 + 1] = p.y;
    });
    bySize.set(size, out);
  }
  return out;
}

function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const pts = hexCorners({ x, y }, size);
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

interface Slide {
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  t0: number;
  ms: number;
  ease: 'linear' | 'ease-out';
}

/** Start of this frame, as CSS transitions and the camera's glide time it. */
function frameNow(): number {
  const t = typeof document !== 'undefined' ? document.timeline?.currentTime : null;
  return typeof t === 'number' ? t : performance.now();
}

export class BoardPainter {
  private readonly ground: HTMLCanvasElement;
  private readonly top: HTMLCanvasElement;
  private readonly heart: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly t: CanvasRenderingContext2D;
  private readonly h: CanvasRenderingContext2D;
  private dpr = 1;
  private width = 0;
  private height = 0;
  private scene: CanvasScene | null = null;
  private cam: Camera = { pan: { x: 0, y: 0 }, zoom: 1 };

  // Terrain images at `atlasSize` (the on-screen hex size they were made for).
  private atlas = new Map<TerrainId, HTMLCanvasElement>();
  /** The heart floor's fill alone, so it can beat while its outline and glyph stay. */
  private heartFill: HTMLCanvasElement | null = null;
  private heartLines: HTMLCanvasElement | null = null;
  private atlasSize = 0;
  private settleTimer = 0;

  private fog: HTMLCanvasElement | null = null;
  private fogFor: { board: Board; explored: Set<string>; vision: Set<string>; deepFog: number; size: number } | null = null;
  private fogOrigin: Point = { x: 0, y: 0 };

  private slides = new Map<string, Slide>();
  private unitsKey = '';

  private groundDirty = true;
  private topDirty = true;
  private raf = 0;
  private readonly still: boolean;
  /** Frames drawn, for tools/perf. */
  frames = 0;

  constructor(heart: HTMLCanvasElement, ground: HTMLCanvasElement, top: HTMLCanvasElement) {
    this.heart = heart;
    this.ground = ground;
    this.top = top;
    this.h = heart.getContext('2d')!;
    this.g = ground.getContext('2d')!;
    this.t = top.getContext('2d')!;
    this.still = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.settleTimer);
  }

  resize(width: number, height: number) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    for (const c of [this.heart, this.ground, this.top]) {
      c.width = Math.max(1, Math.round(width * dpr));
      c.height = Math.max(1, Math.round(height * dpr));
      c.style.width = `${width}px`;
      c.style.height = `${height}px`;
    }
    this.atlasSize = 0;
    this.invalidate();
  }

  setCamera(cam: Camera) {
    const zoomed = cam.zoom !== this.cam.zoom;
    this.cam = { pan: { ...cam.pan }, zoom: cam.zoom };
    if (zoomed) {
      // Stretch the images while the zoom moves; make them again once it rests.
      window.clearTimeout(this.settleTimer);
      this.settleTimer = window.setTimeout(() => {
        this.atlasSize = 0;
        this.invalidate();
      }, SETTLE_MS);
    }
    this.invalidate();
  }

  setScene(scene: CanvasScene) {
    const old = this.scene;
    this.scene = scene;
    if (!old || old.board !== scene.board || old.hexSize !== scene.hexSize) {
      this.groundDirty = true;
      if (!old || old.hexSize !== scene.hexSize) this.atlasSize = 0;
    }
    if (!old || old.explored !== scene.explored || old.vision !== scene.vision || old.deepFog !== scene.deepFog || old.board !== scene.board) this.groundDirty = true;
    const key = [scene.leaderId, scene.activeId, scene.targetId, scene.orderingId, scene.hexSize, ...scene.units.map((u) => `${u.id}@${hexKey(u.hex)}:${u.hp}/${u.maxHp}${u.alive ? '' : 'x'}${u.hidden ? 'h' : ''}${u.marked ? 'm' : ''}${u.burning ? 'b' : ''}${u.fast ? 'f' : ''}${u.side === 'foe' && scene.vision.has(hexKey(u.hex)) ? 'v' : ''}`)].join(' ');
    if (key !== this.unitsKey) {
      this.unitsKey = key;
      this.retarget(scene);
      this.topDirty = true;
    }
    this.kick();
  }

  /** Something changed: draw on the next frame. */
  invalidate() {
    this.groundDirty = true;
    this.topDirty = true;
    this.kick();
  }

  private kick() {
    if (!this.raf && typeof requestAnimationFrame === 'function') this.raf = requestAnimationFrame(this.frame);
  }

  private retarget(scene: CanvasScene) {
    const now = frameNow();
    const seen = new Set<string>();
    for (const u of scene.units) {
      seen.add(u.id);
      const p = hexToPixel(u.hex, 1);
      const s = this.slides.get(u.id);
      if (!s) {
        this.slides.set(u.id, { fx: p.x, fy: p.y, tx: p.x, ty: p.y, t0: now, ms: 0, ease: 'linear' });
        continue;
      }
      if (s.tx === p.x && s.ty === p.y) continue;
      const cur = this.at(s, now);
      Object.assign(s, { fx: cur.x, fy: cur.y, tx: p.x, ty: p.y, t0: now, ms: this.still ? 0 : scene.slide.ms, ease: scene.slide.ease });
    }
    for (const id of [...this.slides.keys()]) if (!seen.has(id)) this.slides.delete(id);
  }

  /** Where a token is drawn at `now`, in hex sizes (multiply by the hex size). */
  private at(s: Slide, now: number): Point {
    if (s.ms <= 0) return { x: s.tx, y: s.ty };
    const t = Math.max(0, Math.min(1, (now - s.t0) / s.ms));
    const k = s.ease === 'ease-out' ? 1 - (1 - t) * (1 - t) : t;
    return { x: s.fx + (s.tx - s.fx) * k, y: s.fy + (s.ty - s.fy) * k };
  }

  private sliding(now: number): boolean {
    for (const s of this.slides.values()) if (s.ms > 0 && now - s.t0 < s.ms) return true;
    return false;
  }

  private frame = (now: number) => {
    this.raf = 0;
    const scene = this.scene;
    if (!scene || !this.width) return;
    const slidingNow = this.sliding(now);
    if (slidingNow) this.topDirty = true;
    if (this.groundDirty) {
      this.groundDirty = false;
      this.drawGround(scene);
      this.frames++;
    }
    if (this.topDirty) {
      this.topDirty = false;
      this.drawTop(scene, now);
    }
    if (slidingNow) this.kick();
  };

  // ---- terrain ----

  private buildAtlas(size: number) {
    this.atlasSize = size;
    const dpr = this.dpr;
    const w = Math.ceil((2 * size + 4) * dpr);
    const h = Math.ceil((Math.sqrt(3) * size + 4) * dpr);
    const make = (draw: (c: CanvasRenderingContext2D, cx: number, cy: number) => void) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const x = c.getContext('2d')!;
      x.scale(dpr, dpr);
      draw(x, w / dpr / 2, h / dpr / 2);
      return c;
    };
    const fill = (x: CanvasRenderingContext2D, cx: number, cy: number, id: TerrainId) => {
      hexPath(x, cx, cy, size);
      x.fillStyle = colors[TERRAIN[id].wash];
      x.fill();
    };
    const lines = (x: CanvasRenderingContext2D, cx: number, cy: number, id: TerrainId) => {
      hexPath(x, cx, cy, size);
      x.strokeStyle = colors.ink;
      x.lineWidth = boardTheme.lineWidth;
      x.lineJoin = 'round';
      x.stroke();
      const sp = sprites[TERRAIN[id].sprite] as { d: string; fill?: boolean };
      const s = size * 0.55;
      x.save();
      x.translate(cx, cy);
      x.scale(s, s);
      x.lineWidth = 1.4 / s;
      x.lineCap = 'round';
      x.lineJoin = 'round';
      x.strokeStyle = colors.inkSoft;
      const path = spritePath(TERRAIN[id].sprite);
      if (sp.fill) {
        x.fillStyle = colors.inkSoft;
        x.fill(path);
      }
      x.stroke(path);
      x.restore();
    };
    for (const id of TERRAIN_IDS) this.atlas.set(id, make((x, cx, cy) => (fill(x, cx, cy, id), lines(x, cx, cy, id))));
    this.heartFill = make((x, cx, cy) => fill(x, cx, cy, 'heartFloor'));
    this.heartLines = make((x, cx, cy) => lines(x, cx, cy, 'heartFloor'));
  }

  private drawGround(scene: CanvasScene) {
    const { g, h, dpr } = this;
    const { pan, zoom } = this.cam;
    const size = scene.hexSize * zoom;
    if (!this.atlasSize) this.buildAtlas(size);
    const stretch = size / this.atlasSize;
    for (const [x, c] of [[g, this.ground], [h, this.heart]] as const) {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, c.width, c.height);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const sample = this.atlas.get(TERRAIN_IDS[0])!;
    const iw = (sample.width / dpr) * stretch;
    const ih = (sample.height / dpr) * stretch;
    const { board } = scene;
    const layout = board.layout;
    const c = centers(layout, scene.hexSize);
    const heart = TERRAIN_IDS.indexOf('heartFloor');
    let beatOnScreen = false;
    const mx = size * 1.2;
    for (let i = 0; i < layout.size; i++) {
      const x = pan.x + c[i * 2] * zoom;
      const y = pan.y + c[i * 2 + 1] * zoom;
      if (x < -mx || y < -mx || x > this.width + mx || y > this.height + mx) continue;
      const code = board.terrain[i];
      if (code === heart && !this.still && scene.explored.has(hexKey(layout.hexes[i]))) {
        beatOnScreen = true;
        h.drawImage(this.heartFill!, x - iw / 2, y - ih / 2, iw, ih);
        g.drawImage(this.heartLines!, x - iw / 2, y - ih / 2, iw, ih);
        continue;
      }
      g.drawImage(this.atlas.get(TERRAIN_IDS[code])!, x - iw / 2, y - ih / 2, iw, ih);
    }
    this.heart.classList.toggle('is-beating', beatOnScreen);
    this.drawFog(scene);
  }

  // ---- fog ----

  private buildFog(scene: CanvasScene) {
    const { board, hexSize: size, explored, vision, deepFog } = scene;
    const layout = board.layout;
    const c = centers(layout, size);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < layout.size; i++) {
      minX = Math.min(minX, c[i * 2] - size);
      maxX = Math.max(maxX, c[i * 2] + size);
      minY = Math.min(minY, c[i * 2 + 1] - size);
      maxY = Math.max(maxY, c[i * 2 + 1] + size);
    }
    const pad = size;
    this.fogOrigin = { x: minX - pad, y: minY - pad };
    const fog = this.fog ?? document.createElement('canvas');
    fog.width = Math.max(1, Math.ceil((maxX - minX + pad * 2) * FOG_SCALE));
    fog.height = Math.max(1, Math.ceil((maxY - minY + pad * 2) * FOG_SCALE));
    const x = fog.getContext('2d')!;
    x.clearRect(0, 0, fog.width, fog.height);
    x.setTransform(FOG_SCALE, 0, 0, FOG_SCALE, -this.fogOrigin.x * FOG_SCALE, -this.fogOrigin.y * FOG_SCALE);
    // Each kind of fog is one path, filled once, so neighbouring hexes do not darken where they overlap.
    const deep = new Path2D();
    const light = new Path2D();
    for (let i = 0; i < layout.size; i++) {
      const k = hexKey(layout.hexes[i]);
      if (vision.has(k)) continue;
      const path = explored.has(k) ? light : deep;
      const pts = hexCorners({ x: c[i * 2], y: c[i * 2 + 1] }, size * 1.04);
      path.moveTo(pts[0].x, pts[0].y);
      for (let j = 1; j < 6; j++) path.lineTo(pts[j].x, pts[j].y);
      path.closePath();
    }
    x.globalAlpha = deepFog;
    x.fillStyle = colors.fogDeep;
    x.fill(deep, 'nonzero');
    x.globalAlpha = fightTheme.fogOpacity;
    x.fillStyle = colors.fog;
    x.fill(light, 'nonzero');
    x.globalAlpha = 1;
    this.fog = fog;
    this.fogFor = { board, explored, vision, deepFog, size };
  }

  private drawFog(scene: CanvasScene) {
    const f = this.fogFor;
    if (!f || f.board.layout !== scene.board.layout || f.explored !== scene.explored || f.vision !== scene.vision || f.deepFog !== scene.deepFog || f.size !== scene.hexSize) this.buildFog(scene);
    const fog = this.fog!;
    const { pan, zoom } = this.cam;
    const g = this.g;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(fog, pan.x + this.fogOrigin.x * zoom, pan.y + this.fogOrigin.y * zoom, (fog.width / FOG_SCALE) * zoom, (fog.height / FOG_SCALE) * zoom);
  }

  // ---- tokens ----

  private drawTop(scene: CanvasScene, now: number) {
    const { t, dpr } = this;
    const { pan, zoom } = this.cam;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.clearRect(0, 0, this.top.width, this.top.height);
    const size = scene.hexSize;
    const r = size * fightTheme.tokenScale;
    for (const u of scene.units) {
      if (!u.alive || u.hidden) continue;
      if (u.side === 'foe' && !scene.vision.has(hexKey(u.hex))) continue;
      const s = this.slides.get(u.id);
      const p = s ? this.at(s, now) : hexToPixel(u.hex, 1);
      const x = pan.x + p.x * size * zoom;
      const y = pan.y + p.y * size * zoom;
      if (x < -size * 3 || y < -size * 3 || x > this.width + size * 3 || y > this.height + size * 3) continue;
      t.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * x, dpr * y);
      this.drawToken(t, u, r, scene);
    }
  }

  private drawToken(t: CanvasRenderingContext2D, u: UnitView, r: number, scene: CanvasScene) {
    const ring = (radius: number, color: string, width: number, dash: number[] = []) => {
      t.beginPath();
      t.arc(0, 0, radius, 0, Math.PI * 2);
      t.setLineDash(dash);
      t.strokeStyle = color;
      t.lineWidth = width;
      t.stroke();
      t.setLineDash([]);
    };
    const line = (x1: number, y1: number, x2: number, y2: number) => {
      t.beginPath();
      t.moveTo(x1, y1);
      t.lineTo(x2, y2);
      t.stroke();
    };
    const leader = u.id === scene.leaderId;
    if (leader) ring(r + 4, colors.amber, 3.5);
    if (u.id === scene.activeId && !leader) ring(r + 5, colors.focus, 3);
    if (u.id === scene.orderingId) ring(r + 8, colors.aim, 3, [5, 4]);
    t.lineCap = 'round';
    if (u.id === scene.targetId) {
      ring(r + 6, colors.danger, 2.5, [6, 4]);
      t.strokeStyle = colors.danger;
      line(-(r + 10), 0, -(r + 2), 0);
      line(r + 2, 0, r + 10, 0);
    }
    if (u.marked) {
      ring(r + 5, colors.focus, 2.5);
      t.strokeStyle = colors.focus;
      line(0, -(r + 10), 0, -(r + 1));
      line(0, r + 1, 0, r + 10);
      line(-(r + 10), 0, -(r + 1), 0);
      line(r + 1, 0, r + 10, 0);
    }
    if (u.burning) {
      const f = new Path2D(`M ${r * 0.2} ${-r - 14} C ${r * 0.9} ${-r - 6} ${r * 0.8} ${-r + 2} ${r * 0.2} ${-r + 3} C ${-r * 0.4} ${-r + 2} ${-r * 0.3} ${-r - 6} ${r * 0.2} ${-r - 14} Z`);
      t.fillStyle = colors.amber;
      t.strokeStyle = colors.ink;
      t.lineWidth = 1.2;
      t.lineJoin = 'round';
      t.fill(f);
      t.stroke(f);
    }
    // The token: a circle for a hero, a rounded diamond for a foe, so sides read without colour.
    const body = u.side === 'hero'
      ? (() => {
          const p = new Path2D();
          p.arc(0, 0, r, 0, Math.PI * 2);
          return p;
        })()
      : new Path2D(`M0 ${-r * 1.1} Q${r * 0.25} ${-r * 0.25} ${r * 1.1} 0 Q${r * 0.25} ${r * 0.25} 0 ${r * 1.1} Q${-r * 0.25} ${r * 0.25} ${-r * 1.1} 0 Q${-r * 0.25} ${-r * 0.25} 0 ${-r * 1.1} Z`);
    t.fillStyle = u.side === 'hero' ? colors.heroToken : colors.foeToken;
    t.strokeStyle = colors.ink;
    t.lineWidth = 1.8;
    t.fill(body);
    t.stroke(body);
    // The creature's glyph.
    const s = r * 0.72;
    const sp = sprites[u.kind] as { d: string; fill?: boolean };
    t.save();
    t.translate(0, -1);
    t.scale(s, s);
    t.lineWidth = 1.6 / s;
    t.lineCap = 'round';
    t.lineJoin = 'round';
    t.strokeStyle = colors.ink;
    const glyph = spritePath(u.kind);
    if (sp.fill) {
      t.fillStyle = colors.ink;
      t.fill(glyph);
    }
    t.stroke(glyph);
    t.restore();
    if (u.fast) {
      t.save();
      t.translate(r * 0.62, -r * 0.95);
      t.beginPath();
      t.roundRect(-7, -6, 16, 12, 4);
      t.fillStyle = colors.paper;
      t.fill();
      t.strokeStyle = colors.ink;
      t.lineWidth = 1.2;
      t.stroke();
      t.beginPath();
      t.moveTo(-3, -3);
      t.lineTo(0, 0);
      t.lineTo(-3, 3);
      t.moveTo(2, -3);
      t.lineTo(5, 0);
      t.lineTo(2, 3);
      t.strokeStyle = colors.danger;
      t.lineWidth = 1.8;
      t.lineJoin = 'round';
      t.stroke();
      t.restore();
    }
    // Health.
    const hpw = r * 1.6;
    t.save();
    t.translate(-hpw / 2, r + 6);
    t.beginPath();
    t.roundRect(0, 0, hpw, 4, 2);
    t.fillStyle = colors.paper;
    t.fill();
    t.strokeStyle = colors.ink;
    t.lineWidth = 0.8;
    t.stroke();
    const w = (hpw * Math.max(0, u.hp)) / u.maxHp;
    if (w > 0) {
      t.beginPath();
      t.roundRect(0, 0, w, 4, 2);
      t.fillStyle = u.side === 'hero' ? colors.mossDeep : colors.danger;
      t.fill();
    }
    t.restore();
  }
}
