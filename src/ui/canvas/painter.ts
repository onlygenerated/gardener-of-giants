import { figure, loadSheets, type Sheets } from '../../art/standees';
import { DungeonLight } from './light';
import { backToFront, hasProp, Relief } from './relief';
import { groundColor, paintGrowth, type Palette } from '../../art/mossback';
import { floorVariants, hasFloorArt, paintFloor, type DungeonArt } from '../../art/terrain';
import { drawSurround } from './surround';
import { portrait } from '../../art/portraits';
import { sprites } from '../../art/sprites';
import { TERRAIN_IDS, type Board, type Layout } from '../../board/board';
import { TERRAIN, type TerrainId } from '../../board/terrain';
import { hexCorners, hexKey, hexToPixel, type Hex, type Point } from '../../hex/hex';
import { board as boardTheme, colors, fight as fightTheme } from '../../theme';
import type { KindId } from '../../fight/rules';
import { drawArenaUnder, drawCalls, drawGroundMarks, drawHoverAndSelected, drawOverTokens, drawPlaces, drawRoads, drawSprite, drawUnderTokens, spritePath } from './overlays';
import type { AimView, BlastView, FeatureView, FindView, FloaterView, HazardView, MarkView, MoveView, PickView, PlaceView, PlanView, ShotView, StrikeView, TargetView, TokenView, UnitView } from './views';

// The hex board, on canvas (engine steps 2 to 4): every screen's board, its terrain, fog, tokens and overlays, drawn on
// layered canvases instead of thousands of SVG shapes.
// Plain TypeScript, no React: HexBoard owns the camera and the input and hands this the scene and the camera.
// - Terrain: each terrain's hex (fill, ink outline, glyph) is drawn once per zoom level into a small image, and each
//   frame copies only the hexes on screen. While a pinch is under way the images stretch; they are made again when it settles.
// - Fog: one small mask a few pixels per hex, made again only when sight changes, scaled up soft over the board.
// - Tokens: on the top canvas, sliding from hex to hex on the same timing the camera glides.
// - The heart floor's beat: its fill is on its own canvas under the terrain, whose opacity a CSS animation moves, so the
//   beat costs no drawing at all.
// - Overlays (engine step 3): chamber features, finds and tracks with the terrain under the fog; the walk ahead, marks,
//   targets, aim lines and flashes under the tokens; shot lines and floating numbers over them.
// - A shown turn (engine step 3) plays here: each frame works out the replay's tick from the clock and draws the turn as
//   it stands at that tick. React hears only when the caption changes and when the turn is over.
// - Nothing is drawn unless something changed, a token slides or an effect fades.

/** What a screen asks the board to draw. Everything but the board, the hex size and the tokens can be left out. */
export interface CanvasScene {
  art?: DungeonArt | null;
  board: Board;
  /** Hex size at zoom 1. */
  hexSize: number;
  /** Fog: hexes seen and hexes in sight. Without `vision` there is no fog. */
  explored?: Set<string> | null;
  vision?: Set<string> | null;
  /** How thick the fog is over hexes never seen. */
  deepFog?: number;
  units: TokenView[];
  leaderId?: string | null;
  activeId?: string | null;
  targetId?: string | null;
  orderingId?: string | null;
  slide?: { ms: number; ease: 'linear' | 'ease-out' };
  /** On the ground under the fog: they change rarely. */
  features?: FeatureView[];
  finds?: FindView[];
  tracks?: Hex[];
  places?: PlaceView[];
  roads?: Hex[][];
  /** The walk ahead, and whether its last hex gets an outline (the Mossback) or not (the overland). */
  path?: Hex[];
  pathEnd?: boolean;
  marks?: MarkView[];
  picks?: PickView[];
  targets?: TargetView[];
  aims?: AimView[];
  shots?: ShotView[];
  strikes?: StrikeView[];
  floaters?: FloaterView[];
  /** The test arena's planning marks. */
  rim?: boolean;
  moves?: MoveView[];
  plans?: PlanView[];
  blasts?: BlastView[];
  cutting?: Hex[];
  drift?: Hex[];
  hazards?: HazardView[];
  /** The hex under the mouse, and the picked hex. */
  hover?: Hex | null;
  selected?: Hex | null;
  /** A turn being shown: while it is set, its frames replace the board, the units and the effects above. */
  replay?: Replay | null;
}

const NONE: never[] = [];

/** The scene with everything left out filled in, so drawing never checks. */
type Scene = Required<Omit<CanvasScene, 'explored' | 'vision' | 'hover' | 'selected' | 'replay'>> & Pick<CanvasScene, 'explored' | 'vision' | 'hover' | 'selected' | 'replay'>;

function filled(s: CanvasScene): Scene {
  return {
    ...s,
    art: s.art ?? null,
    deepFog: s.deepFog ?? fightTheme.fogDeepOpacity,
    leaderId: s.leaderId ?? null,
    activeId: s.activeId ?? null,
    targetId: s.targetId ?? null,
    orderingId: s.orderingId ?? null,
    slide: s.slide ?? { ms: fightTheme.slideMs, ease: 'ease-out' },
    features: s.features ?? NONE,
    finds: s.finds ?? NONE,
    tracks: s.tracks ?? NONE,
    places: s.places ?? NONE,
    roads: s.roads ?? NONE,
    path: s.path ?? NONE,
    pathEnd: s.pathEnd ?? true,
    marks: s.marks ?? NONE,
    picks: s.picks ?? NONE,
    targets: s.targets ?? NONE,
    aims: s.aims ?? NONE,
    shots: s.shots ?? NONE,
    strikes: s.strikes ?? NONE,
    floaters: s.floaters ?? NONE,
    rim: s.rim ?? false,
    moves: s.moves ?? NONE,
    plans: s.plans ?? NONE,
    blasts: s.blasts ?? NONE,
    cutting: s.cutting ?? NONE,
    drift: s.drift ?? NONE,
    hazards: s.hazards ?? NONE,
  };
}

/** Whether a hex counts as seen: everything does on a board without fog. */
const seen = (set: Set<string> | null | undefined, k: string) => !set || set.has(k);

/** The turn being shown as it stands at one tick. */
export interface ReplayFrame {
  board: Board;
  units: UnitView[];
  marks: MarkView[];
  aims: AimView[];
  shots: ShotView[];
  strikes: StrikeView[];
  floaters: FloaterView[];
  /** The tick of the caption's lines; a change is passed on to React. */
  captionTick: number | null;
}

export interface Replay {
  /** The same object for the whole of one shown turn. */
  id: object;
  /** The tick it starts on and the tick it ends on. */
  from: number;
  end: number;
  tickMs: number;
  at(tick: number): ReplayFrame;
  /** Told the tick when the caption changes, and once at the end. */
  onTick(tick: number): void;
}

export interface Camera {
  tilt: number;
  pan: Point;
  zoom: number;
}

/** How many pixels of fog mask per board pixel at zoom 1. */
const FOG_SCALE = 0.25;
/** The zoom has to rest this long before the terrain images are made again at the new size. */
const SETTLE_MS = 160;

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

/** The same hexes, whether or not it is the same set: sight is worked out again each turn, mostly to the same hexes. */
function sameSet(a: Set<string> | null | undefined, b: Set<string> | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.size !== b.size) return false;
  for (const k of a) if (!b.has(k)) return false;
  return true;
}

/** Start of this frame, as CSS transitions and the camera's glide time it. */
function frameNow(): number {
  const t = typeof document !== 'undefined' ? document.timeline?.currentTime : null;
  return typeof t === 'number' ? t : performance.now();
}

export class BoardPainter {
  private readonly backdrop: HTMLCanvasElement;
  private readonly b: CanvasRenderingContext2D;
  private readonly ground: HTMLCanvasElement;
  private readonly top: HTMLCanvasElement;
  private readonly heart: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly t: CanvasRenderingContext2D;
  private readonly h: CanvasRenderingContext2D;
  private dpr = 1;
  private light?: DungeonLight;
  private known?: number[];
  private width = 0;
  private height = 0;
  private scene: Scene | null = null;
  private sheets?: Sheets;
  private relief?: Relief;
  private cam: Camera = { tilt: 1, pan: { x: 0, y: 0 }, zoom: 1 };

  // Terrain images at `atlasSize` (the on-screen hex size they were made for).
  private atlas = new Map<TerrainId, HTMLCanvasElement>();
  /** The heart floor's fill alone, so it can beat while its outline and glyph stay. */
  private heartFill: HTMLCanvasElement[] = [];
  private floorAtlas = new Map<TerrainId, HTMLCanvasElement[]>();
  private variants?: Uint8Array;
  private heartLines: HTMLCanvasElement | null = null;
  private atlasSize = 0;
  private portraits = new Map<KindId, HTMLCanvasElement>();
  private settleTimer = 0;

  private fog: HTMLCanvasElement | null = null;
  private fogFor: { board: Board; explored: Set<string> | null | undefined; vision: Set<string>; deepFog: number; size: number } | null = null;
  private fogOrigin: Point = { x: 0, y: 0 };

  private slides = new Map<string, Slide>();
  private unitsKey = '';
  /** When each flash and floating number first showed, by key, so they fade as the SVG's CSS animations did. */
  private fxSeen = new Map<string, number>();
  private fxNow = 0;

  // The turn being shown.
  private replayId: object | null = null;
  private replayT0 = 0;
  private replayTick = NaN;
  private replayCaption: number | null = null;
  private shown: ReplayFrame | null = null;

  // Keep a border of terrain in the existing canvases so short pans only move the layers.
  private readonly pad: number;
  private origin: Point = { x: 0, y: 0 };
  private glide?: (now: number) => boolean;
  private surroundDirty = true;
  private groundDirty = true;
  private topDirty = true;
  private raf = 0;
  private readonly still: boolean;
  /** Frames drawn, for tools/perf. */
  frames = 0;

  constructor(backdrop: HTMLCanvasElement, heart: HTMLCanvasElement, ground: HTMLCanvasElement, top: HTMLCanvasElement, pad = 0) {
    this.pad = pad;
    this.backdrop = backdrop;
    this.b = backdrop.getContext('2d')!;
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
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    for (const c of [this.backdrop, this.heart, this.ground, this.top]) {
      const extra = c === this.top ? 0 : 2 * this.pad;
      c.width = Math.max(1, Math.round((width + extra) * dpr));
      c.height = Math.max(1, Math.round((height + extra) * dpr));
      c.style.width = `${width + extra}px`;
      c.style.height = `${height + extra}px`;
    }
    this.atlasSize = 0;
    this.surroundDirty = true;
    this.invalidate();
  }

  setCamera(cam: Camera) {
    const zoomed = cam.zoom !== this.cam.zoom;
    if (cam.tilt !== this.cam.tilt) {
      this.atlasSize = 0;
      this.fogFor = null;
      if (cam.tilt !== 1 && !this.sheets) {
        loadSheets().then(images => {
          this.sheets = images;
          if (this.cam.tilt !== 1) {
            this.atlasSize = 0;
            this.invalidate();
          }
        }).catch(() => { /* Keep the vector art if the reference sheets are unavailable. */ });
      }
    }
    if (!this.pad || zoomed || cam.tilt !== this.cam.tilt) {
      this.surroundDirty = true;
    }
    this.cam = { ...cam, pan: { ...cam.pan } };
    if (zoomed) {
      // Stretch the images while the zoom moves; make them again once it rests.
      window.clearTimeout(this.settleTimer);
      this.settleTimer = window.setTimeout(() => {
        this.atlasSize = 0;
        this.invalidate();
      }, SETTLE_MS);
    }
    this.topDirty = true;
    this.kick();
  }

  setGlide(step?: (now: number) => boolean) {
    this.glide = step;
    if (step) this.kick();
  }

  private positionLayers() {
    const { pan } = this.cam;
    if (Math.abs(pan.x - this.origin.x) > this.pad || Math.abs(pan.y - this.origin.y) > this.pad) {
      this.surroundDirty = true;
    }
    if (this.surroundDirty) {
      this.origin = pan;
      this.groundDirty = true;
    }
    if (!this.pad) return;
    const offset = `translate3d(${pan.x - this.origin.x - this.pad}px,${pan.y - this.origin.y - this.pad}px,0)`;
    for (const layer of [this.backdrop, this.heart, this.ground]) layer.style.transform = offset;
  }

  setScene(given: CanvasScene) {
    const old = this.scene;
    const scene = filled(given);
    this.scene = scene;
    if (old?.board.layout !== scene.board.layout || old?.explored !== scene.explored || old?.art !== scene.art) {
      const { explored, board } = scene;
      this.known = scene.art && explored
        ? backToFront(board.layout).filter(i => explored.has(hexKey(board.layout.hexes[i])))
        : undefined;
    }
    if (!old || old.board !== scene.board || old.hexSize !== scene.hexSize) {
      this.groundDirty = true;
      if (!old || old.hexSize !== scene.hexSize) this.atlasSize = 0;
    }
    if (!old || !sameSet(old.explored, scene.explored) || !sameSet(old.vision, scene.vision) || old.deepFog !== scene.deepFog || old.board !== scene.board) this.groundDirty = true;
    if (!old || old.features !== scene.features || old.finds !== scene.finds || old.tracks !== scene.tracks || old.places !== scene.places || old.roads !== scene.roads) this.groundDirty = true;
    // The overlays are cheap: any new scene draws the top again.
    this.topDirty = true;
    // While a turn is shown its own frames move the tokens.
    if (!scene.replay) this.useUnits(scene.units, scene);
    if (old?.hexSize !== scene.hexSize || old?.art !== scene.art) this.surroundDirty = true;
    if (old?.art !== scene.art || old?.board.layout !== scene.board.layout) {
      this.fogFor = null;
      this.variants = scene.art ? floorVariants(scene.board, scene.art) : undefined;
      this.atlasSize = 0;
      this.groundDirty = true;
    }
    this.kick();
  }

  /** Slides the tokens toward where `units` puts them, if anything about them changed. */
  private useUnits(units: UnitView[], scene: Scene) {
    const key = [scene.leaderId, scene.activeId, scene.targetId, scene.orderingId, scene.hexSize, ...units.map((u) => `${u.id}@${hexKey(u.hex)}:${u.hp}/${u.maxHp}${u.alive ? '' : 'x'}${u.hidden ? 'h' : ''}${u.marked ? 'm' : ''}${u.burning ? 'b' : ''}${u.slowed ? 's' : ''}${u.fast ? 'f' : ''}${u.side === 'foe' && seen(scene.vision, hexKey(u.hex)) ? 'v' : ''}${(u as TokenView).party?.join('+') ?? ''}${(u as TokenView).bars?.map((b) => b.toFixed(2)).join('/') ?? ''}`)].join(' ');
    if (key === this.unitsKey) return;
    this.unitsKey = key;
    this.retarget(units, scene);
    this.topDirty = true;
  }

  /** Plays the shown turn: the tick comes from the clock, and a new tick draws the turn as it stands then. */
  private playReplay(scene: Scene, now: number): boolean {
    const rp = scene.replay;
    if (!rp) {
      if (this.replayId) {
        this.replayId = null;
        this.shown = null;
        this.groundDirty = true;
        this.useUnits(scene.units, scene);
      }
      return false;
    }
    if (rp.id !== this.replayId) {
      this.replayId = rp.id;
      this.replayT0 = now;
      this.replayTick = NaN;
    }
    const tick = Math.min(rp.end, rp.from + Math.floor((now - this.replayT0) / rp.tickMs));
    if (tick !== this.replayTick) {
      const first = Number.isNaN(this.replayTick);
      this.replayTick = tick;
      const f = rp.at(tick);
      if (!this.shown || this.shown.board !== f.board) this.groundDirty = true;
      this.shown = f;
      this.useUnits(f.units, scene);
      this.topDirty = true;
      if (first) this.replayCaption = f.captionTick;
      else if (f.captionTick !== this.replayCaption || tick >= rp.end) {
        this.replayCaption = f.captionTick;
        rp.onTick(tick);
      }
    }
    return tick < rp.end;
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

  private retarget(units: UnitView[], scene: Scene) {
    const now = frameNow();
    const seen = new Set<string>();
    for (const u of units) {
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
    // Advance the camera before sampling the token slides, with the same frame timestamp.
    if (this.glide && !this.glide(now)) this.glide = undefined;
    this.raf = 0;
    const scene = this.scene;
    if (!scene || !this.width) return;
    const replaying = this.playReplay(scene, now);
    const slidingNow = this.sliding(now);
    this.positionLayers();
    let more = replaying || slidingNow || !!this.glide;
    if (more) this.topDirty = true;
    if (this.groundDirty) {
      this.groundDirty = false;
      this.drawGround(scene);
      this.frames++;
    }
    if (this.topDirty) {
      this.topDirty = false;
      if (this.drawTop(scene, now)) {
        more = true;
        this.topDirty = true;
      }
    }
    if (more) this.kick();
  };

  // ---- terrain ----

  private buildAtlas(size: number, art: DungeonArt | null) {
    this.portraits.clear();
    this.atlasSize = size;
    const tilted = this.cam.tilt !== 1;
    this.relief = tilted ? new Relief() : undefined;
    const paletteFor = (id: TerrainId): Palette | null =>
      art && id === 'heartFloor' ? 'heart' : (art || tilted ? 'belly' : null);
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
    const fill = (x: CanvasRenderingContext2D, cx: number, cy: number, id: TerrainId, variant?: number) => {
      const palette = paletteFor(id);
      hexPath(x, cx, cy, size);
      // Ordinary ground shares one gradient across the entire route, including the heart.
      const band = variant === undefined ? undefined : Math.floor(variant / 4);
      const floor = band === undefined ? undefined : (tilted
        ? ['#a8a851', '#99ad68', '#83b684']
        : ['#ebdfbe', '#dce2c3', '#c0e5cd'])[band];
      const wash = palette ? groundColor(id, palette) : colors[TERRAIN[id].wash];
      if (tilted) {
        const base = floor ?? (palette === 'belly' && id === 'meadow' ? '#a8a851' : wash);
        x.fillStyle = base;
        x.fill();
        const light = x.createLinearGradient(cx - size, cy - size, cx + size, cy + size);
        x.fillStyle = light;
        light.addColorStop(0, '#ffef9538');
        light.addColorStop(1, '#193a2840');
      } else x.fillStyle = floor ?? wash;
      x.fill();
      if (tilted) {
        // Small flecks of light baked once, with no random work while the camera moves.
        x.save();
        x.clip();
        for (let i = 1; i <= 160; i++) {
          x.fillStyle = i % 2 ? '#1b2d2312' : '#ffffb420';
          x.fillRect(cx + size * Math.sin(117 * i), cy + size * Math.cos(61 * i), size * 0.08, size * 0.05);
        }
        x.restore();
      }
      if (art && variant !== undefined) {
        x.save();
        x.clip();
        x.translate(cx, cy);
        x.scale(size, size);
        paintFloor(x, variant, art.site);
        x.restore();
      }
    };
    const lines = (x: CanvasRenderingContext2D, cx: number, cy: number, id: TerrainId) => {
      const palette = paletteFor(id);
      hexPath(x, cx, cy, size);
      x.strokeStyle = palette ? '#213732a6' : colors.ink;
      x.lineWidth = boardTheme.lineWidth;
      x.lineJoin = 'round';
      x.stroke();
      if (art && id === 'heartFloor') return;
      if (tilted && hasProp(id)) return;
      if (palette) {
        x.save();
        x.translate(cx, cy);
        x.scale(size, size);
        const painted = paintGrowth(x, id, palette, size);
        x.restore();
        if (painted) return;
      }
      const sp = sprites[TERRAIN[id].sprite] as { d: string; fill?: boolean };
      const s = size * 0.55;
      x.save();
      x.translate(cx, cy);
      x.scale(s, s);
      x.lineWidth = 1.4 / s;
      x.lineCap = 'round';
      x.lineJoin = 'round';
      x.strokeStyle = palette ? (id === 'flesh' || id === 'vines' ? '#fff1c9' : '#303636') : colors.inkSoft;
      const path = spritePath(TERRAIN[id].sprite);
      if (sp.fill) {
        x.fillStyle = x.strokeStyle;
        x.fill(path);
      }
      x.stroke(path);
      x.restore();
    };
    for (const id of TERRAIN_IDS) this.atlas.set(id, make((x, cx, cy) => (fill(x, cx, cy, id), lines(x, cx, cy, id))));
    this.floorAtlas.clear();
    if (art) for (const id of TERRAIN_IDS) {
      if (!hasFloorArt(id)) continue;
      this.floorAtlas.set(id, Array.from({ length: 12 }, (_, variant) => make((x, cx, cy) => {
        fill(x, cx, cy, id, variant);
        lines(x, cx, cy, id);
      })));
    }
    this.heartFill = Array.from({ length: art ? 12 : 1 }, (_, variant) =>
      make((x, cx, cy) => fill(x, cx, cy, 'heartFloor', variant)));
    this.heartLines = make((x, cx, cy) => lines(x, cx, cy, 'heartFloor'));
  }

  private drawGround(scene: Scene) {
    const { b, g, h, dpr } = this;
    const { zoom, tilt } = this.cam;
    const pan = { x: this.origin.x + this.pad, y: this.origin.y + this.pad };
    const width = this.width + 2 * this.pad, height = this.height + 2 * this.pad;
    const size = scene.hexSize * zoom;
    if (!this.atlasSize) this.buildAtlas(size, scene.art);
    if (this.surroundDirty) {
      this.surroundDirty = false;
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawSurround(b, width, height, {
        pan, size, tilt, site: scene.art?.site ?? 'overland', seed: scene.art?.seed ?? 0,
      });
    }
    const stretch = size / this.atlasSize;
    for (const [x, c] of [[g, this.ground], [h, this.heart]] as const) {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, c.width, c.height);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const sample = this.atlas.get(TERRAIN_IDS[0])!;
    const iw = (sample.width / dpr) * stretch;
    const ih = (sample.height / dpr) * stretch * tilt;
    const board = this.shown?.board ?? scene.board;
    const layout = board.layout;
    const c = centers(layout, scene.hexSize);
    const heart = TERRAIN_IDS.indexOf('heartFloor');
    let beatOnScreen = false;
    const mx = size * 1.2;
    const count = this.known?.length ?? layout.size;
    for (let n = 0; n < count; n++) {
      const i = this.known ? this.known[n] : n;
      const x = pan.x + c[i * 2] * zoom;
      const y = pan.y + c[i * 2 + 1] * zoom * tilt;
      if (x < -mx || y < -mx || x > width + mx || y > height + mx) continue;
      if ((scene.art || this.relief) && scene.vision && !seen(scene.explored, hexKey(layout.hexes[i]))) continue;
      const code = board.terrain[i];
      const id = TERRAIN_IDS[code];
      const variant = this.variants?.[i] ?? 0;
      if (code === heart && !this.still && seen(scene.explored, hexKey(layout.hexes[i]))) {
        beatOnScreen = true;
        h.drawImage(this.heartFill[variant], x - iw / 2, y - ih / 2, iw, ih);
        g.drawImage(this.heartLines!, x - iw / 2, y - ih / 2, iw, ih);
        continue;
      }
      const image = this.floorAtlas.get(id)?.[variant] ?? this.atlas.get(id)!;
      g.drawImage(image, x - iw / 2, y - ih / 2, iw, ih);
    }
    this.relief?.draw(g, board, c, pan, zoom, size, this.atlasSize * dpr, 'belly', scene.explored, this.sheets, this.known);
    this.heart.classList.toggle('is-beating', beatOnScreen);
    if (scene.features.length || scene.finds.length || scene.tracks.length || scene.places.length || scene.roads.length) {
      g.setTransform(dpr * zoom, 0, 0, dpr * zoom * tilt, dpr * pan.x, dpr * pan.y);
      if (scene.roads.length) drawRoads(g, scene.hexSize, scene.roads);
      drawGroundMarks(g, scene.hexSize, scene.features, scene.finds, scene.tracks);
      drawPlaces(g, scene.hexSize, scene.places, tilt !== 1);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (scene.vision && !scene.art) this.drawFog(scene, scene.vision, pan);
  }

  // ---- fog ----

  private buildFog(scene: Scene, vision: Set<string>) {
    const { board, hexSize: size, explored, deepFog } = scene;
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
      const path = seen(explored, k) ? light : deep;
      const pts = hexCorners({ x: c[i * 2], y: c[i * 2 + 1] }, size * 1.04);
      path.moveTo(pts[0].x, pts[0].y);
      for (let j = 1; j < 6; j++) path.lineTo(pts[j].x, pts[j].y);
      // No closePath: a fill closes each hex anyway, and closePath on a long Path2D is slow in Chromium.
    }
    // Unexplored dungeon tiles show the same undergrowth as the terrain beyond the map.
    x.globalAlpha = (scene.art || this.relief) && explored ? 0 : deepFog;
    x.fillStyle = colors.fogDeep;
    x.fill(deep, 'nonzero');
    x.globalAlpha = scene.art ? 0.62 : fightTheme.fogOpacity;
    x.fillStyle = scene.art ? '#101e20' : colors.fog;
    x.fill(light, 'nonzero');
    x.globalAlpha = 1;
    this.fog = fog;
    this.fogFor = { board, explored, vision, deepFog, size };
  }

  private drawFog(scene: Scene, vision: Set<string>, pan: Point) {
    const f = this.fogFor;
    if (!f || f.board.layout !== scene.board.layout || !sameSet(f.explored, scene.explored) || !sameSet(f.vision, vision) || f.deepFog !== scene.deepFog || f.size !== scene.hexSize) this.buildFog(scene, vision);
    const fog = this.fog!;
    const { zoom, tilt } = this.cam;
    const g = this.g;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(fog, pan.x + this.fogOrigin.x * zoom, pan.y + this.fogOrigin.y * zoom * tilt, (fog.width / FOG_SCALE) * zoom, (fog.height / FOG_SCALE) * zoom * tilt);
  }

  // ---- tokens ----

  /** How long an effect has been showing: from the first frame that drew it. */
  private age = (key: string): number => {
    let t0 = this.fxSeen.get(key);
    if (t0 === undefined) this.fxSeen.set(key, (t0 = this.fxNow));
    return this.fxNow - t0;
  };

  /** Draws the overlays and the tokens. Returns true while something on it still moves by itself. */
  private drawTop(scene: Scene, now: number): boolean {
    const { t, dpr } = this;
    const { pan, zoom, tilt } = this.cam;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.clearRect(0, 0, this.top.width, this.top.height);
    const size = scene.hexSize;
    const r = size * fightTheme.tokenScale;
    const shown = this.shown;
    const units = shown?.units ?? scene.units;
    const strikes = shown?.strikes ?? scene.strikes;
    const shots = shown?.shots ?? scene.shots;
    const floaters = shown?.floaters ?? scene.floaters;
    this.fxNow = now;
    // The lookout and Lab panoramas pass the same set for explored and vision.
    if (scene.art && scene.explored && scene.vision && scene.explored !== scene.vision) {
      const lights = units.filter(u => u.alive && u.side === 'hero').map(u => {
        const slide = this.slides.get(u.id);
        return { hex: u.hex, position: slide ? this.at(slide, now) : hexToPixel(u.hex, 1) };
      });
      t.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.light ??= new DungeonLight();
      this.light.draw(t, shown?.board ?? scene.board, scene.explored, lights, this.width, this.height, pan, size * zoom, tilt);
    }
    t.setTransform(dpr * zoom, 0, 0, dpr * zoom * tilt, dpr * pan.x, dpr * pan.y);
    drawHoverAndSelected(t, size, scene.hover ?? null, scene.selected ?? null);
    drawArenaUnder(t, size, { board: scene.board, rim: scene.rim, moves: scene.moves, plans: scene.plans, activeId: scene.activeId, blasts: scene.blasts, cutting: scene.cutting, drift: scene.drift, hazards: scene.hazards });
    let moving = drawCalls(t, size, scene.places, now, this.still);
    if (drawUnderTokens(t, size, { path: scene.path, pathEnd: scene.pathEnd, marks: shown?.marks ?? scene.marks, picks: scene.picks, targets: scene.targets, aims: shown?.aims ?? scene.aims, strikes }, now, this.age)) moving = true;
    for (const u of units) {
      if (!u.alive || u.hidden) continue;
      if (u.side === 'foe' && !seen(scene.vision, hexKey(u.hex))) continue;
      const s = this.slides.get(u.id);
      const p = s ? this.at(s, now) : hexToPixel(u.hex, 1);
      const x = pan.x + p.x * size * zoom;
      const y = pan.y + p.y * size * zoom * tilt;
      if (x < -size * 3 || y < -size * 3 || x > this.width + size * 3 || y > this.height + size * 3) continue;
      // Tiny sprites lose their silhouettes. Keep the party and visible foes readable.
      if (scene.art && size * zoom < 12) {
        const leader = u.id === scene.leaderId;
        const radius = Math.max(leader ? 4 : 2.5, size * zoom * (leader ? 0.63 : 0.46));
        t.setTransform(dpr, 0, 0, dpr, dpr * x, dpr * y);
        t.beginPath();
        if (u.side === 'foe') {
          t.moveTo(0, -radius);
          t.lineTo(radius, 0);
          t.lineTo(0, radius);
          t.lineTo(-radius, 0);
          t.closePath();
        } else t.arc(0, 0, radius, 0, Math.PI * 2);
        t.fillStyle = u.side === 'foe' ? '#ff6947' : leader ? '#ffce47' : '#9df7e4';
        t.fill();
        t.strokeStyle = '#241e14';
        t.lineWidth = 1.5;
        t.stroke();
        continue;
      }
      t.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * x, dpr * y);
      if (tilt !== 1) {
        t.beginPath();
        if (u.side === 'hero') t.ellipse(0, r * 0.41, r * 0.91, r * 0.34, 0, 0, 2 * Math.PI);
        else {
          t.moveTo(-r, r * 0.4);
          t.lineTo(0, -r * 0.02);
          t.lineTo(r, r * 0.4);
          t.lineTo(0, r * 0.82);
          t.closePath();
        }
        t.fillStyle = '#162622aa';
        t.fill();
        t.strokeStyle = '#322819';
        t.lineWidth = 4;
        t.stroke();
        t.strokeStyle = u.side === 'hero' ? (u.id === scene.leaderId ? '#ffce47' : '#9df7e4') : '#ff6947';
        t.lineWidth = 2.5;
        t.stroke();
        t.translate(0, -r * 0.35);
      }
      this.drawToken(t, u, tilt === 1 ? r : r * 0.78, scene);
    }
    t.setTransform(dpr * zoom, 0, 0, dpr * zoom * tilt, dpr * pan.x, dpr * pan.y);
    if (drawOverTokens(t, size, shots, floaters, this.age)) moving = true;
    // Forget effects that are gone, so one that comes back fades in again.
    const live = new Set<string>([...strikes.map((s) => s.key), ...floaters.map((f) => f.key)]);
    for (const k of [...this.fxSeen.keys()]) if (!live.has(k)) this.fxSeen.delete(k);
    return moving;
  }

  private drawToken(t: CanvasRenderingContext2D, u: TokenView, r: number, scene: Scene) {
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
    const tilted = this.cam.tilt !== 1;
    if (leader && !tilted) ring(r + 4, colors.amber, 3.5);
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
    if (tilted) {
      const party = u.party ?? [u.kind];
      const width = r * (party.length === 1 ? 2.18 : party.length === 2 ? 1.95 : 1.55);
      party.forEach((kind, i) => {
        let image = this.portraits.get(kind);
        if (!image) {
          image = figure(kind, this.atlasSize * this.dpr * 1.25, this.sheets);
          this.portraits.set(kind, image);
        }
        const offset = (i - (party.length - 1) / 2) * r * 0.91;
        t.drawImage(image, offset - width / 2, r - width, width, width);
      });
    } else {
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
      // The creature's glyph; on the overland's squad token, every hero's side by side, the leader first.
      if (u.party) {
        const n = u.party.length;
        const scale = n === 1 ? 0.72 : n === 2 ? 0.5 : 0.42;
        u.party.forEach((k: KindId, i) => drawSprite(t, k, { x: (i - (n - 1) / 2) * r * (n === 2 ? 0.75 : 0.62), y: -1 }, r * scale, colors.ink));
      } else if (scene.art) {
        let image = this.portraits.get(u.kind);
        if (!image) {
          const diameter = this.atlasSize * fightTheme.tokenScale * 2;
          image = portrait(u.kind, diameter * this.dpr, diameter >= 24);
          this.portraits.set(u.kind, image);
        }
        t.drawImage(image, -r, -r, 2 * r, 2 * r);
      } else drawSprite(t, u.kind, { x: 0, y: -1 }, r * 0.72, colors.ink);
    }
    if (u.slowed) {
      // Burrs: a small star of spikes, on the side the fast cue leaves free.
      t.save();
      t.translate(-r * 0.66, -r * 0.95);
      t.beginPath();
      t.arc(0, 0, 8, 0, Math.PI * 2);
      t.fillStyle = colors.paper;
      t.fill();
      t.strokeStyle = colors.ink;
      t.lineWidth = 1.2;
      t.stroke();
      t.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        t.moveTo(-Math.cos(a) * 5, -Math.sin(a) * 5);
        t.lineTo(Math.cos(a) * 5, Math.sin(a) * 5);
      }
      t.stroke();
      t.restore();
    }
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
    const barY = tilted ? r * 1.32 : r + 5;
    if (u.bars) {
      // One thin bar per hero of the squad.
      for (let i = 0; i < u.bars.length; i++) {
        const w = (r * 1.6) / u.bars.length - 2;
        this.bar(t, -r * 0.8 + i * (w + 2) + 1, barY, w, u.bars[i], colors.mossDeep);
      }
      return;
    }
    this.bar(t, -r * 0.8, tilted ? barY : r + 6, r * 1.6, u.hp / u.maxHp, u.side === 'hero' ? colors.mossDeep : colors.danger);
  }

  /** A health bar `w` wide at (x, y), filled to `share`. */
  private bar(t: CanvasRenderingContext2D, x: number, y: number, hpw: number, share: number, color: string) {
    t.save();
    t.translate(x, y);
    t.beginPath();
    t.roundRect(0, 0, hpw, 4, 2);
    t.fillStyle = colors.paper;
    t.fill();
    t.strokeStyle = colors.ink;
    t.lineWidth = 0.8;
    t.stroke();
    const w = hpw * Math.max(0, share);
    if (w > 0) {
      t.beginPath();
      t.roundRect(0, 0, w, 4, 2);
      t.fillStyle = color;
      t.fill();
    }
    t.restore();
  }
}
