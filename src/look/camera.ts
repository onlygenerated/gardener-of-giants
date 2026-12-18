import { TERRAIN, type TerrainId } from '../board/terrain';
import { MOSSBACK, MOSSBACK_MAP } from '../corpse/mossback';
import { rectangleHexes } from '../fight/state';
import { DIRECTIONS, hexDistance, hexKey, hexToPixel, pixelToHex, type Hex } from '../hex/hex';

// A test page for the draft visual style proposal (docs/proposals/visual-style.md), not part of the game:
// `npm run dev`, then open /src/look/camera.html. It draws the hand-made Mossback twice, straight down and in a
// three-quarter view, side by side, with pinch to zoom, a run depth slider for the palette and an old or recent
// switch for corpse age. Nothing here is used by the game, and nothing in the game imports it.

// ---------- Tunables ----------

const LOOK = {
  /** Three-quarter view: how much the ground is squashed vertically (1 is straight down). */
  tilt: 0.6,
  /** Height, in hex sizes, of each kind of thing that stands up in the three-quarter view. */
  height: { thicket: 1.0, rib: 0.75, flesh: 0.9, stone: 0.6, floor: 0.08, tree: 1.5 },
  /** Hexes of forest drawn around the Mossback's grid on each side. */
  margin: 6,
  /** A wall hex this many steps or fewer from walkable ground is part of the body; farther is forest outside. */
  bodyReach: 2,
  /** Ribs reach a bit farther, so they poke out of the body as a hint. */
  ribReach: 3,
  /** Share of forest hexes that hold a tree. */
  trees: 0.3,
  /** Start this many hexes across the smaller side of a panel. */
  startHexesAcross: 9,
  /** Below this many px per hex size, small details (ferns, grass, moss) are skipped. */
  detailZoom: 9,
  maxZoom: 140,
  /** Seconds between the lynx's quick lunges, and how long a lunge lasts. */
  lungeEvery: 3.5,
  lungeTime: 0.18,
};

// ---------- Palette: muted paperback, and the wild Technicolor end it moves toward with depth ----------

type Rgb = [number, number, number];
const hex2rgb = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

const MUTED = {
  bg: '#e9dfc8',
  forest: '#a59d7c',
  forestDeep: '#7f7a5c',
  tree: '#6f7a58',
  treeLight: '#8d9870',
  trunk: '#6b5a45',
  thicket: '#5d6b4d',
  thicketLight: '#77866a',
  side: '#3e4636',
  rib: '#ddd2b8',
  flesh: '#bd9283',
  meadow: '#d9d2b3',
  fern: '#a9b88e',
  fernInk: '#6f8458',
  moss: '#93a77f',
  mossDot: '#b6c59d',
  vines: '#6f8f62',
  roots: '#c4a77d',
  rootInk: '#8a6c4a',
  spores: '#d3cf98',
  sporeDot: '#efe7b0',
  pool: '#9fb7b2',
  poolLight: '#c9dbd4',
  vein: '#cba69a',
  heartFloor: '#c99a8f',
  pollen: '#ddd08b',
  fog: '#f1ead9',
  hero: '#c7954c',
  heroInk: '#3b3328',
  mask: '#efe6d2',
  lynx: '#7f9466',
  glyph: '#3b3328',
  outline: '#f3ecdc',
};

type PaletteKey = keyof typeof MUTED;

const WILD: Record<PaletteKey, string> = {
  bg: '#1f3b3a',
  forest: '#1f6f55',
  forestDeep: '#134c44',
  tree: '#0f7d5c',
  treeLight: '#2fc28a',
  trunk: '#7a3b2a',
  thicket: '#0e6b5a',
  thicketLight: '#25b38f',
  side: '#0b3a35',
  rib: '#f6e08a',
  flesh: '#e0457b',
  meadow: '#9fd36b',
  fern: '#3fc27a',
  fernInk: '#0b6e4c',
  moss: '#28b0a0',
  mossDot: '#7ff0d0',
  vines: '#14a06a',
  roots: '#e6902f',
  rootInk: '#a14a1c',
  spores: '#f2d43a',
  sporeDot: '#fff27a',
  pool: '#1fb3d6',
  poolLight: '#8ff0ff',
  vein: '#e0628c',
  heartFloor: '#ef5b7a',
  pollen: '#ffd23f',
  fog: '#bff0e0',
  hero: '#f2a31b',
  heroInk: '#20140c',
  mask: '#ffe9a8',
  lynx: '#1fae7a',
  glyph: '#d6206b',
  outline: '#ffe9a8',
};

function mix(a: string, b: string, t: number): string {
  const x = hex2rgb(a);
  const y = hex2rgb(b);
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function shade(color: string, f: number): string {
  const m = color.match(/\d+/g)!.map(Number);
  return `rgb(${m.map((v) => Math.round(v * f)).join(',')})`;
}

let pal: Record<PaletteKey, string> = { ...MUTED };

// ---------- The map: the Mossback grid plus forest around it ----------

type Kind = 'outside' | 'wall' | 'floor';

interface Tile {
  hex: Hex;
  key: string;
  x: number;
  y: number;
  terrain: TerrainId | 'forest';
  kind: Kind;
  /** A per-hex random number for details. */
  seed: number;
  tree: boolean;
}

function hash(q: number, r: number): number {
  let h = Math.imul(q * 374761393 + r * 668265263, 1274126177);
  h ^= h >>> 13;
  h = Math.imul(h, 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const corpse = MOSSBACK_MAP;
const floorHexes = corpse.board.cells.filter((c) => !TERRAIN[c.terrain].blocksMove || c.terrain === 'pool').map((c) => c.hex);

function nearFloor(h: Hex, reach: number): boolean {
  for (const f of floorHexes) if (hexDistance(f, h) <= reach) return true;
  return false;
}

const pointyTiles: Tile[] = rectangleHexes(MOSSBACK.cols + LOOK.margin * 2, MOSSBACK.rows + LOOK.margin * 2).map((h) => {
  const cell = corpse.board.byKey.get(hexKey(h));
  const p = hexToPixel(h, 1);
  const seed = hash(h.q, h.r);
  let terrain: Tile['terrain'] = 'forest';
  let kind: Kind = 'outside';
  if (cell) {
    const t = TERRAIN[cell.terrain];
    if (!t.blocksMove || cell.terrain === 'pool') {
      terrain = cell.terrain;
      kind = 'floor';
    } else if (nearFloor(h, cell.terrain === 'rib' ? LOOK.ribReach : LOOK.bodyReach)) {
      terrain = cell.terrain;
      kind = 'wall';
    }
  }
  return { hex: h, key: hexKey(h), x: p.x, y: p.y, terrain, kind, seed, tree: kind === 'outside' && seed < LOOK.trees };
});
const pointyByKey = new Map(pointyTiles.map((t) => [t.key, t]));

// ---------- Hex orientation: pointy-top (as the game draws today) or flat-top (Phil's pick, Dec 18) ----------

type Orientation = 'pointy' | 'flat';
const SQRT3 = Math.sqrt(3);

interface Geometry {
  /** The six corners of a unit hex, clockwise. */
  corners: { x: number; y: number }[];
  /** For each of the six DIRECTIONS, the two corners of the edge shared with that neighbor. */
  edge: [number, number][];
  /** Directions whose shared edge faces the viewer in the three-quarter view. */
  front: number[];
  toPixel: (h: Hex) => { x: number; y: number };
}

const cornersFrom = (startDeg: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i + startDeg);
    return { x: Math.cos(a), y: Math.sin(a) };
  });

const GEOMETRY: Record<Orientation, Geometry> = {
  pointy: { corners: cornersFrom(-90), edge: [[1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 1]], front: [1, 2], toPixel: (h) => hexToPixel(h, 1) },
  flat: { corners: cornersFrom(0), edge: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]], front: [0, 1, 2], toPixel: (h) => ({ x: 1.5 * h.q, y: SQRT3 * (h.r + h.q / 2) }) },
};

const mapBounds = {
  minX: Math.min(...pointyTiles.map((t) => t.x)) - 1,
  maxX: Math.max(...pointyTiles.map((t) => t.x)) + 1,
  minY: Math.min(...pointyTiles.map((t) => t.y)) - 1,
  maxY: Math.max(...pointyTiles.map((t) => t.y)) + 1,
};

/**
 * Flat-top hexes for the test page only: each one takes the ground of the pointy-top Mossback hex under its center, so the
 * body keeps its shape. A flat hex that touches walkable ground near its center counts as walkable, so one-hex tunnels
 * and doorways stay open. A real flat-top Mossback would be redrawn by hand.
 */
function flatTiles(): Tile[] {
  const out: Tile[] = [];
  const g = GEOMETRY.flat;
  const under = (x: number, y: number) => pointyByKey.get(hexKey(pixelToHex({ x, y }, 1)));
  for (let q = Math.floor(mapBounds.minX / 1.5); q <= Math.ceil(mapBounds.maxX / 1.5); q++) {
    for (let r = Math.floor(mapBounds.minY / SQRT3 - q / 2) - 1; r <= Math.ceil(mapBounds.maxY / SQRT3 - q / 2) + 1; r++) {
      const h = { q, r };
      const p = g.toPixel(h);
      let src = under(p.x, p.y);
      if (!src) continue;
      if (src.kind !== 'floor') {
        for (let i = 0; i < 6; i++) {
          const near = under(p.x + g.corners[i].x * 0.45, p.y + g.corners[i].y * 0.45);
          if (near?.kind === 'floor') {
            src = near;
            break;
          }
        }
      }
      const seed = hash(q, r);
      out.push({ hex: h, key: hexKey(h), x: p.x, y: p.y, terrain: src.terrain, kind: src.kind, seed, tree: src.kind === 'outside' && seed < LOOK.trees });
    }
  }
  return out;
}

const lynxChamber = corpse.chambers.find((c) => c.id === 'f')!;
const lynxAt = hexToPixel(lynxChamber.at!, 1);
const heroAt = hexToPixel(rectangleHexes(MOSSBACK.cols, MOSSBACK.rows)[26 * MOSSBACK.cols + 4], 1);
const runCenter = lynxChamber.hexes.map((h) => hexToPixel(h, 1)).reduce((a, p) => ({ x: a.x + p.x / lynxChamber.hexes.length, y: a.y + p.y / lynxChamber.hexes.length }), { x: 0, y: 0 });

let geom: Geometry = GEOMETRY.pointy;
let tiles: Tile[] = [];
let byKey = new Map<string, Tile>();
/** Edges between the body and the forest: the giant's outline. */
let outline: { t: Tile; dir: number }[] = [];
let heroTile: Tile;
let lynxTile: Tile;

function nearestFloor(at: { x: number; y: number }): Tile {
  let best = tiles[0];
  let bestD = Infinity;
  for (const t of tiles) {
    const d = (t.x - at.x) ** 2 + (t.y - at.y) ** 2;
    if (t.kind === 'floor' && d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

function setOrientation(o: Orientation): void {
  geom = GEOMETRY[o];
  tiles = o === 'pointy' ? [...pointyTiles] : flatTiles();
  // Back to front, so the three-quarter view can paint nearer hexes over farther ones.
  tiles.sort((a, b) => a.y - b.y || a.x - b.x);
  byKey = new Map(tiles.map((t) => [t.key, t]));
  outline = [];
  for (const t of tiles) {
    if (t.kind === 'outside') continue;
    DIRECTIONS.forEach((d, dir) => {
      const n = byKey.get(hexKey({ q: t.hex.q + d.q, r: t.hex.r + d.r }));
      if (!n || n.kind === 'outside') outline.push({ t, dir });
    });
  }
  heroTile = nearestFloor(heroAt);
  lynxTile = nearestFloor(lynxAt);
}

// ---------- Settings ----------

const state = {
  depth: 0,
  /** 0 is an old corpse (land with hints), 1 a recent one (clearly a body). */
  age: 0,
  linked: true,
};

function wallHeight(t: Tile): number {
  if (t.kind === 'floor') return LOOK.height.floor;
  if (t.kind === 'outside') return 0;
  const base = LOOK.height[t.terrain as 'thicket' | 'rib' | 'flesh' | 'stone'] ?? LOOK.height.thicket;
  return t.terrain === 'rib' ? base + state.age * 0.25 : base;
}

function topColor(t: Tile): string {
  const age = state.age;
  switch (t.terrain) {
    case 'forest':
      return t.seed < 0.5 ? pal.forest : mix2(pal.forest, pal.forestDeep, 0.35);
    case 'thicket':
      return mix2(pal.thicket, pal.flesh, age * 0.6);
    case 'flesh':
      return mix2(pal.thicket, pal.flesh, 0.35 + age * 0.65);
    case 'rib':
      return mix2(pal.thicket, pal.rib, 0.55 + age * 0.45);
    case 'stone':
      return pal.rib;
    case 'cutVines':
      return pal.fern;
    default: {
      const c = pal[t.terrain as PaletteKey] ?? pal.meadow;
      return age > 0 ? mix2(c, pal.flesh, age * 0.18) : c;
    }
  }
}

/** Mix of two rgb() or #hex colors. */
function mix2(a: string, b: string, t: number): string {
  const parse = (c: string): Rgb => (c.startsWith('#') ? hex2rgb(c) : (c.match(/\d+/g)!.map(Number) as Rgb));
  const x = parse(a);
  const y = parse(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
}

function updatePalette(): void {
  const next = {} as Record<PaletteKey, string>;
  for (const k of Object.keys(MUTED) as PaletteKey[]) next[k] = mix(MUTED[k], WILD[k], state.depth);
  pal = next;
}

// ---------- Views ----------

interface View {
  cx: number;
  cy: number;
  zoom: number;
}

interface Panel {
  name: string;
  tilt: number;
  rise: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  view: View;
}

document.title = 'Gardener of Giants: camera test';
const ICONS = {
  bag: 'M7 9h10l1 11H6z M9 9V7a3 3 0 0 1 6 0v2 M9 13h6',
  book: 'M5 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H5z M19 5h-6 M19 5v12h-6 M8 9h2',
  map: 'M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z M9 4v14 M15 6v14',
  sword: 'M19 5l-9 9 M19 5h-3 M19 5v3 M8 12l4 4 M9 15l-4 4',
  time: 'M7 4h10 M7 20h10 M8 4c0 5 8 5 8 8s-8 3-8 8 M16 4c0 5-8 5-8 8s8 3 8 8',
};
const icon = (d: string) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
document.body.innerHTML = `
<style>
  html, body { margin: 0; height: 100%; background: #e9dfc8; color: #2b2620; overflow: hidden;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  #app { display: flex; flex-direction: column; height: 100%; }
  #bar { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; padding: 8px 10px; font-size: 14px;
    background: rgba(246, 240, 226, 0.92); }
  #bar strong { font-family: Georgia, "Iowan Old Style", Palatino, serif; font-size: 16px; font-weight: normal; }
  #bar label { display: flex; align-items: center; gap: 6px; }
  #bar input[type=range] { width: 110px; }
  .seg { display: inline-flex; border: 1px solid #a3977f; border-radius: 999px; overflow: hidden; }
  .seg button { border: 0; background: transparent; padding: 6px 11px; font: inherit; color: inherit; min-height: 32px; }
  .seg button.on { background: #2b2620; color: #f6f0e2; }
  #reset { border: 1px solid #a3977f; border-radius: 999px; background: transparent; padding: 6px 12px; font: inherit; min-height: 32px; }
  body:not(.game) #cam, body.game #link { display: none; }
  #stage { flex: 1; min-height: 0; display: grid; gap: 8px; padding: 6px; }
  #stage.compare { grid-template: "map" minmax(0, 1fr) / minmax(0, 1fr); }
  #stage.compare .hud { display: none; }
  #stage.game.tall { grid-template-areas: "bars" "map" "msg" "btns"; grid-template-rows: auto minmax(0, 1fr) auto auto; grid-template-columns: minmax(0, 1fr); }
  #stage.game.wide { grid-template-areas: "bars map btns" ". map btns" "msg map btns"; grid-template-columns: minmax(190px, 250px) minmax(0, 1fr) 76px; grid-template-rows: auto minmax(0, 1fr) auto; }
  #panels { grid-area: map; display: flex; gap: 6px; min-height: 0; min-width: 0; }
  #stage.tall #panels { flex-direction: column; }
  #stage.game .panel.off { display: none; }
  .panel { position: relative; flex: 1; min-width: 0; min-height: 0; border-radius: 6px; overflow: hidden; }
  .panel canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; display: block; }
  .tag { position: absolute; left: 8px; top: 8px; padding: 4px 10px; font-size: 13px; letter-spacing: 0.04em;
    background: rgba(246, 240, 226, 0.85); pointer-events: none; }
  .tag::before, .tag::after, .plate::before, .plate::after { content: ""; position: absolute; width: 6px; height: 6px; border: 1.5px solid #6a604f; }
  .tag::before, .plate::before { left: -2px; top: -2px; border-right: 0; border-bottom: 0; }
  .tag::after, .plate::after { right: -2px; bottom: -2px; border-left: 0; border-top: 0; }
  .hint { position: absolute; right: 8px; bottom: 8px; font-size: 12px; color: #6a604f; background: rgba(246,240,226,0.75);
    padding: 3px 8px; border-radius: 999px; pointer-events: none; }
  .plate { position: relative; background: #f3ecdc; border: 1px solid #c9bb9b; border-radius: 4px; padding: 8px 12px;
    display: flex; align-items: center; gap: 8px; font-size: 14px; }
  #hud-bars { grid-area: bars; display: flex; justify-content: space-between; gap: 8px; }
  #stage.wide #hud-bars { flex-direction: column; justify-content: flex-start; }
  .health { flex: 1; height: 8px; min-width: 70px; border-radius: 4px; background: #d8ccb0; overflow: hidden; }
  .health i { display: block; height: 100%; width: 70%; background: #a8432a; }
  .time { letter-spacing: 2px; color: #4a4236; }
  #hud-msg { grid-area: msg; color: #4a4236; font-family: Georgia, "Iowan Old Style", Palatino, serif; }
  #stage.tall #hud-msg { min-height: 24px; }
  #stage.wide #hud-msg { align-items: flex-start; min-height: 120px; }
  #hud-btns { grid-area: btns; display: flex; justify-content: space-around; gap: 6px; }
  #stage.wide #hud-btns { flex-direction: column; justify-content: center; align-items: center; }
  .round { position: relative; width: 54px; height: 54px; flex: none; border-radius: 50%; border: 1.5px solid #8a7d64; background: #f3ecdc;
    color: #3b3328; display: grid; place-items: center; padding: 0; }
  .round::after { content: ""; position: absolute; inset: 4px; border-radius: 50%; border: 1px dashed #c9bb9b; }
</style>
<div id="app">
  <div id="bar">
    <strong>Camera test</strong>
    <span class="seg" id="shape"><button data-v="1" class="on">Flat-top</button><button data-v="0">Pointy-top</button></span>
    <span class="seg" id="mode"><button data-v="0" class="on">Side by side</button><button data-v="1">Game screen</button></span>
    <span class="seg" id="cam"><button data-v="0">Straight down</button><button data-v="1" class="on">Three-quarter</button></span>
    <label>Run depth <input id="depth" type="range" min="0" max="100" value="0"></label>
    <span class="seg" id="age"><button data-v="0" class="on">Old corpse</button><button data-v="1">Recent</button></span>
    <span class="seg" id="link"><button data-v="1" class="on">Linked</button><button data-v="0">Apart</button></span>
    <button id="reset">Reset</button>
  </div>
  <div id="stage" class="compare">
    <div id="hud-bars" class="hud">
      <div class="plate"><span aria-hidden="true">&#9829;</span><span class="health"><i></i></span></div>
      <div class="plate"><span aria-hidden="true">&#9788;</span><span class="time">&#9670;&#9670;&#9670;&#9671;&#9671;</span><span aria-hidden="true">&#9790;</span></div>
    </div>
    <div id="panels">
      <div class="panel"><canvas id="top"></canvas><span class="tag">Straight down</span><span class="hint">Pinch or wheel to zoom</span></div>
      <div class="panel"><canvas id="tq"></canvas><span class="tag">Three-quarter</span></div>
    </div>
    <div id="hud-msg" class="hud plate"><span aria-hidden="true">&#10086;</span><span>A moss lynx watches from the ferns.</span></div>
    <div id="hud-btns" class="hud">
      <button class="round" aria-label="Bag">${icon(ICONS.bag)}</button>
      <button class="round" aria-label="Journal">${icon(ICONS.book)}</button>
      <button class="round" aria-label="Map">${icon(ICONS.map)}</button>
      <button class="round" aria-label="Wait">${icon(ICONS.time)}</button>
      <button class="round" aria-label="Attack">${icon(ICONS.sword)}</button>
    </div>
  </div>
</div>`;

const shared: View = { cx: runCenter.x, cy: runCenter.y, zoom: 30 };

function makePanel(id: string, name: string, tilt: number, rise: number): Panel {
  const canvas = document.getElementById(id) as HTMLCanvasElement;
  return { name, tilt, rise, canvas, ctx: canvas.getContext('2d')!, w: 0, h: 0, view: shared };
}

const panels = [makePanel('top', 'Straight down', 1, 0), makePanel('tq', 'Three-quarter', LOOK.tilt, 1)];
const stageEl = document.getElementById('stage')!;

function resize(): void {
  const tall = window.innerHeight > window.innerWidth;
  stageEl.classList.toggle('tall', tall);
  stageEl.classList.toggle('wide', !tall);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const p of panels) {
    const r = p.canvas.getBoundingClientRect();
    p.w = r.width;
    p.h = r.height;
    p.canvas.width = Math.round(r.width * dpr);
    p.canvas.height = Math.round(r.height * dpr);
    p.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}

const shown = () => panels.filter((p) => p.w > 0 && p.h > 0);

function minZoom(p: Panel): number {
  const fit = Math.min(p.w / (mapBounds.maxX - mapBounds.minX), p.h / ((mapBounds.maxY - mapBounds.minY) * p.tilt));
  return fit * 0.8;
}

function clampZoom(v: View): void {
  const lo = Math.min(...shown().map(minZoom));
  v.zoom = Math.max(lo, Math.min(LOOK.maxZoom, v.zoom));
  v.cx = Math.max(mapBounds.minX, Math.min(mapBounds.maxX, v.cx));
  v.cy = Math.max(mapBounds.minY, Math.min(mapBounds.maxY, v.cy));
}

function resetViews(): void {
  const small = Math.min(...shown().map((p) => Math.min(p.w, p.h)));
  const view = { cx: runCenter.x, cy: runCenter.y, zoom: small / (LOOK.startHexesAcross * Math.sqrt(3)) };
  Object.assign(shared, view);
  for (const p of panels) p.view = state.linked ? shared : { ...view };
}

// ---------- Input: drag to pan, pinch or wheel to zoom ----------

function zoomAt(p: Panel, px: number, py: number, factor: number): void {
  const v = p.view;
  const wx = (px - p.w / 2) / v.zoom + v.cx;
  const wy = (py - p.h / 2) / (v.zoom * p.tilt) + v.cy;
  v.zoom *= factor;
  clampZoom(v);
  v.cx = wx - (px - p.w / 2) / v.zoom;
  v.cy = wy - (py - p.h / 2) / (v.zoom * p.tilt);
  clampZoom(v);
}

function pan(p: Panel, dx: number, dy: number): void {
  p.view.cx -= dx / p.view.zoom;
  p.view.cy -= dy / (p.view.zoom * p.tilt);
  clampZoom(p.view);
}

for (const p of panels) {
  const pts = new Map<number, { x: number; y: number }>();
  const local = (e: PointerEvent | WheelEvent) => {
    const r = p.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pair = () => {
    const [a, b] = [...pts.values()];
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  p.canvas.addEventListener('pointerdown', (e) => {
    p.canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, local(e));
  });
  p.canvas.addEventListener('pointermove', (e) => {
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    const now = local(e);
    if (pts.size === 1) {
      pan(p, now.x - prev.x, now.y - prev.y);
      pts.set(e.pointerId, now);
    } else if (pts.size === 2) {
      const before = pair();
      pts.set(e.pointerId, now);
      const after = pair();
      if (before.dist > 0) zoomAt(p, after.mid.x, after.mid.y, after.dist / before.dist);
      pan(p, after.mid.x - before.mid.x, after.mid.y - before.mid.y);
    }
  });
  const up = (e: PointerEvent) => pts.delete(e.pointerId);
  p.canvas.addEventListener('pointerup', up);
  p.canvas.addEventListener('pointercancel', up);
  p.canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const at = local(e);
      zoomAt(p, at.x, at.y, Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );
}

const depthInput = document.getElementById('depth') as HTMLInputElement;
depthInput.addEventListener('input', () => {
  state.depth = Number(depthInput.value) / 100;
  updatePalette();
});

function segment(id: string, onPick: (v: number) => void): void {
  const el = document.getElementById(id)!;
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    onPick(Number(b.dataset.v));
  });
}
segment('age', (v) => (state.age = v));
segment('link', (v) => {
  state.linked = v === 1;
  if (state.linked) {
    Object.assign(shared, panels[1].view);
    for (const p of panels) p.view = shared;
  } else {
    for (const p of panels) p.view = { ...p.view };
  }
});
document.getElementById('reset')!.addEventListener('click', resetViews);

const settings = { game: false, cam: 1 };
function applyScreen(): void {
  document.body.classList.toggle('game', settings.game);
  stageEl.classList.toggle('game', settings.game);
  stageEl.classList.toggle('compare', !settings.game);
  panels.forEach((p, i) => p.canvas.parentElement!.classList.toggle('off', settings.game && i !== settings.cam));
  if (settings.game) {
    // One view on the game screen: it keeps the camera of the view picked.
    Object.assign(shared, panels[settings.cam].view);
    for (const p of panels) p.view = shared;
  } else if (!state.linked) {
    for (const p of panels) p.view = { ...shared };
  }
  requestAnimationFrame(resize);
}
segment('shape', (v) => setOrientation(v === 1 ? 'flat' : 'pointy'));
segment('mode', (v) => {
  settings.game = v === 1;
  applyScreen();
});
segment('cam', (v) => {
  settings.cam = v;
  applyScreen();
});

// ---------- Drawing ----------

function project(p: Panel, x: number, y: number, z: number): { x: number; y: number } {
  const v = p.view;
  return { x: (x - v.cx) * v.zoom + p.w / 2, y: (y - v.cy) * v.zoom * p.tilt + p.h / 2 - z * v.zoom * p.rise };
}

function hexPath(ctx: CanvasRenderingContext2D, p: Panel, t: Tile, z: number, scale = 1): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const c = project(p, t.x + geom.corners[i].x * scale, t.y + geom.corners[i].y * scale, z);
    if (i === 0) ctx.moveTo(c.x, c.y);
    else ctx.lineTo(c.x, c.y);
  }
  ctx.closePath();
}

function drawSides(ctx: CanvasRenderingContext2D, p: Panel, t: Tile, z: number, color: string): void {
  // Only the two lower edges face the viewer. Skip a face hidden behind an equally tall neighbor.
  for (const dir of geom.front) {
    const d = DIRECTIONS[dir];
    const n = byKey.get(hexKey({ q: t.hex.q + d.q, r: t.hex.r + d.r }));
    const nz = n ? wallHeight(n) : 0;
    if (nz >= z) continue;
    const [i, j] = geom.edge[dir];
    const a = project(p, t.x + geom.corners[i].x, t.y + geom.corners[i].y, z);
    const b = project(p, t.x + geom.corners[j].x, t.y + geom.corners[j].y, z);
    const b0 = project(p, t.x + geom.corners[j].x, t.y + geom.corners[j].y, nz);
    const a0 = project(p, t.x + geom.corners[i].x, t.y + geom.corners[i].y, nz);
    // Faces turned right sit in shadow, faces turned left catch the light.
    const mx = (geom.corners[i].x + geom.corners[j].x) / 2;
    ctx.fillStyle = shade(color, 0.68 - 0.1 * mx);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b0.x, b0.y);
    ctx.lineTo(a0.x, a0.y);
    ctx.closePath();
    ctx.fill();
  }
}

/** A stem from a base point. Upright in the three-quarter view, laid flat outward in the view from above. */
function stem(p: Panel, base: { x: number; y: number }, len: number, angle: number, sway: number): { x: number; y: number } {
  const L = len * p.view.zoom;
  if (p.rise > 0) return { x: base.x + Math.sin(angle * 0.35 + sway) * L, y: base.y - Math.cos(angle * 0.35 + sway) * L };
  const a = angle + sway * 0.6;
  return { x: base.x + Math.cos(a) * L * 0.55, y: base.y + Math.sin(a) * L * 0.55 };
}

function drawDetail(ctx: CanvasRenderingContext2D, p: Panel, t: Tile, z: number, time: number): void {
  const zoom = p.view.zoom;
  const c = project(p, t.x, t.y, z);
  const s = t.seed;
  const sway = Math.sin(time * 1.3 + s * 12) * 0.12;
  ctx.lineCap = 'round';
  switch (t.terrain) {
    case 'meadow': {
      ctx.strokeStyle = shade(topColor(t), 0.8);
      ctx.lineWidth = Math.max(1, zoom * 0.04);
      for (let i = 0; i < 4; i++) {
        const base = project(p, t.x + Math.cos(s * 40 + i * 1.7) * 0.5, t.y + Math.sin(s * 40 + i * 1.7) * 0.5, z);
        const tip = stem(p, base, 0.18, i * 1.6, sway);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();
      }
      break;
    }
    case 'fern':
    case 'cutVines': {
      ctx.strokeStyle = pal.fernInk;
      ctx.lineWidth = Math.max(1, zoom * 0.05);
      const n = 5;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + s * 6 - (p.rise > 0 ? Math.PI : 0);
        const base = p.rise > 0 ? project(p, t.x + (i - 2) * 0.16, t.y + 0.15, z) : c;
        const tip = stem(p, base, 0.6, p.rise > 0 ? (i - 2) * 0.9 : ang, sway);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.quadraticCurveTo((base.x + tip.x) / 2 + zoom * 0.08, (base.y + tip.y) / 2, tip.x, tip.y);
        ctx.stroke();
      }
      break;
    }
    case 'moss': {
      const breathe = 1 + Math.sin(time * 0.9 + s * 20) * 0.06;
      ctx.fillStyle = pal.mossDot;
      for (let i = 0; i < 4; i++) {
        const q = project(p, t.x + Math.cos(s * 30 + i * 1.9) * 0.42, t.y + Math.sin(s * 30 + i * 1.9) * 0.42, z);
        ctx.beginPath();
        ctx.ellipse(q.x, q.y - (p.rise ? zoom * 0.05 : 0), zoom * 0.16 * breathe, zoom * 0.16 * breathe * p.tilt, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'vines': {
      ctx.strokeStyle = shade(pal.vines, 0.7);
      ctx.lineWidth = Math.max(1, zoom * 0.06);
      for (let i = 0; i < 4; i++) {
        const ox = (i - 1.5) * 0.3;
        if (p.rise > 0) {
          const top = project(p, t.x + ox, t.y, z + 0.95);
          const bot = project(p, t.x + ox + Math.sin(time + i + s * 9) * 0.06, t.y, z);
          ctx.beginPath();
          ctx.moveTo(top.x, top.y);
          ctx.quadraticCurveTo(top.x + zoom * 0.1 * Math.sin(time * 1.1 + i), (top.y + bot.y) / 2, bot.x, bot.y);
          ctx.stroke();
        } else {
          const a = project(p, t.x + ox, t.y - 0.6, z);
          const b = project(p, t.x + ox, t.y + 0.6, z);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(a.x + zoom * 0.15 * Math.sin(time + i), (a.y + b.y) / 2, b.x, b.y);
          ctx.stroke();
        }
      }
      break;
    }
    case 'roots': {
      ctx.strokeStyle = pal.rootInk;
      ctx.lineWidth = Math.max(1, zoom * 0.07);
      for (let i = 0; i < 2; i++) {
        const a = project(p, t.x - 0.6, t.y + (i - 0.5) * 0.5, z);
        const m = project(p, t.x, t.y + (i - 0.5) * 0.5 + (s - 0.5), z);
        const b = project(p, t.x + 0.6, t.y + (i - 0.5) * 0.4, z);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(m.x, m.y, b.x, b.y);
        ctx.stroke();
      }
      break;
    }
    case 'pool': {
      ctx.fillStyle = pal.poolLight;
      const r = 0.3 + Math.sin(time * 1.5 + s * 9) * 0.05;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, zoom * r, zoom * r * 0.5 * p.tilt, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      break;
  }
}

/** Spores and pollen drift up from their patch; drawn always, since they are the hazard. */
function drawMotes(ctx: CanvasRenderingContext2D, p: Panel, t: Tile, z: number, time: number): void {
  if (t.terrain !== 'spores' && t.terrain !== 'pollen') return;
  ctx.fillStyle = t.terrain === 'spores' ? pal.sporeDot : pal.pollen;
  for (let i = 0; i < 6; i++) {
    const phase = (time * 0.25 + i / 6 + t.seed) % 1;
    const ox = Math.sin(i * 2.3 + t.seed * 10 + time * 0.6) * 0.5;
    const oy = Math.cos(i * 1.7 + t.seed * 7) * 0.4;
    const lift = p.rise > 0 ? phase * 1.2 : 0;
    const drift = p.rise > 0 ? 0 : (phase - 0.5) * 0.6;
    const q = project(p, t.x + ox + drift, t.y + oy - drift * 0.5, z + lift);
    ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.9;
    ctx.beginPath();
    ctx.arc(q.x, q.y, Math.max(1, p.view.zoom * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCanopy(ctx: CanvasRenderingContext2D, p: Panel, t: Tile, z: number, dark: string, light: string, size: number): void {
  const zoom = p.view.zoom;
  const s = t.seed;
  for (let i = 0; i < 3; i++) {
    const q = project(p, t.x + Math.cos(s * 50 + i * 2.1) * 0.3, t.y + Math.sin(s * 50 + i * 2.1) * 0.3, z);
    const r = zoom * size * (0.75 + ((s * (i + 3) * 7) % 1) * 0.3);
    ctx.fillStyle = i === 2 ? light : dark;
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, r, r * (p.rise > 0 ? 0.8 : 1), 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTree(ctx: CanvasRenderingContext2D, p: Panel, t: Tile, time: number): void {
  const zoom = p.view.zoom;
  const sway = Math.sin(time * 0.8 + t.seed * 30) * 0.04;
  if (p.rise > 0) {
    const base = project(p, t.x, t.y, 0);
    const top = project(p, t.x + sway, t.y, LOOK.height.tree);
    ctx.strokeStyle = pal.trunk;
    ctx.lineWidth = zoom * 0.18;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    drawCanopy(ctx, p, { ...t, x: t.x + sway }, LOOK.height.tree, pal.tree, pal.treeLight, 0.55);
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    const sh = project(p, t.x + 0.15, t.y + 0.2, 0);
    ctx.beginPath();
    ctx.arc(sh.x, sh.y, zoom * 0.85, 0, Math.PI * 2);
    ctx.fill();
    drawCanopy(ctx, p, { ...t, x: t.x + sway }, 0, pal.tree, pal.treeLight, 0.55);
  }
}

/** A mask-like face with Maya-style glyph marks, used for both the lynx and (plainer) the hero. */
function drawFigure(ctx: CanvasRenderingContext2D, p: Panel, t: Tile, z: number, time: number, who: 'hero' | 'lynx'): void {
  const zoom = p.view.zoom;
  let x = t.x;
  let y = t.y;
  if (who === 'lynx') {
    const phase = (time % LOOK.lungeEvery) / LOOK.lungeTime;
    if (phase < 1) {
      const k = Math.sin(phase * Math.PI) * 0.55;
      x += (heroTile.x - t.x) * k * 0.35;
      y += (heroTile.y - t.y) * k * 0.35;
    }
  }
  const breathe = 1 + Math.sin(time * (who === 'lynx' ? 1.6 : 1.2)) * 0.035;
  const foot = project(p, x, y, z);
  const body = who === 'lynx' ? pal.lynx : pal.hero;
  // Shadow.
  ctx.fillStyle = 'rgba(30,24,16,0.22)';
  ctx.beginPath();
  ctx.ellipse(foot.x, foot.y, zoom * 0.5, zoom * 0.5 * p.tilt * (p.rise ? 0.7 : 1), 0, 0, Math.PI * 2);
  ctx.fill();

  const h = p.rise > 0 ? 1.15 : 0.5;
  const cy = foot.y - zoom * (p.rise > 0 ? h * 0.45 : 0.05);
  const cx = foot.x;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(breathe, breathe);
  // Body.
  ctx.fillStyle = body;
  ctx.beginPath();
  if (who === 'lynx') ctx.ellipse(0, 0, zoom * 0.48, zoom * (p.rise ? 0.42 : 0.36), 0, 0, Math.PI * 2);
  else ctx.ellipse(0, 0, zoom * 0.32, zoom * (p.rise ? 0.5 : 0.32), 0, 0, Math.PI * 2);
  ctx.fill();
  // Glyph marks: a stepped fret and dots on the body.
  ctx.strokeStyle = pal.glyph;
  ctx.lineWidth = Math.max(1, zoom * 0.045);
  const u = zoom * 0.09;
  ctx.beginPath();
  ctx.moveTo(-3 * u, 2 * u);
  ctx.lineTo(-2 * u, 2 * u);
  ctx.lineTo(-2 * u, 1 * u);
  ctx.lineTo(-1 * u, 1 * u);
  ctx.lineTo(-1 * u, 2 * u);
  ctx.moveTo(1 * u, 2 * u);
  ctx.lineTo(1 * u, 1 * u);
  ctx.lineTo(2 * u, 1 * u);
  ctx.lineTo(2 * u, 2 * u);
  ctx.lineTo(3 * u, 2 * u);
  ctx.stroke();
  // Mask face.
  const fy = p.rise ? -zoom * 0.32 : -zoom * 0.06;
  const fw = zoom * (who === 'lynx' ? 0.3 : 0.22);
  ctx.fillStyle = pal.mask;
  ctx.beginPath();
  ctx.moveTo(-fw, fy - fw * 0.8);
  ctx.lineTo(fw, fy - fw * 0.8);
  ctx.lineTo(fw * 0.85, fy + fw * 0.3);
  ctx.lineTo(0, fy + fw * 1.1);
  ctx.lineTo(-fw * 0.85, fy + fw * 0.3);
  ctx.closePath();
  ctx.fill();
  if (who === 'lynx') {
    // Ear tufts.
    ctx.beginPath();
    ctx.moveTo(-fw, fy - fw * 0.8);
    ctx.lineTo(-fw * 0.8, fy - fw * 1.6);
    ctx.lineTo(-fw * 0.35, fy - fw * 0.8);
    ctx.moveTo(fw, fy - fw * 0.8);
    ctx.lineTo(fw * 0.8, fy - fw * 1.6);
    ctx.lineTo(fw * 0.35, fy - fw * 0.8);
    ctx.fill();
  }
  // Slanted eye slits and a center line.
  ctx.strokeStyle = pal.heroInk;
  ctx.lineWidth = Math.max(1, zoom * 0.05);
  ctx.beginPath();
  ctx.moveTo(-fw * 0.65, fy - fw * 0.25);
  ctx.lineTo(-fw * 0.2, fy - fw * 0.05);
  ctx.moveTo(fw * 0.65, fy - fw * 0.25);
  ctx.lineTo(fw * 0.2, fy - fw * 0.05);
  ctx.moveTo(0, fy + fw * 0.25);
  ctx.lineTo(0, fy + fw * 0.8);
  ctx.stroke();
  ctx.restore();
}

function drawFog(ctx: CanvasRenderingContext2D, p: Panel, time: number): void {
  for (let i = 0; i < 4; i++) {
    const wx = runCenter.x + Math.sin(time * 0.05 + i * 2) * 8 + (i - 1.5) * 6;
    const wy = runCenter.y + Math.cos(time * 0.04 + i * 1.3) * 10 + (i - 1.5) * 9;
    const c = project(p, wx, wy, 0.6);
    const r = p.view.zoom * 9;
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
    g.addColorStop(0, pal.fog.replace('rgb', 'rgba').replace(')', ',0.22)'));
    g.addColorStop(1, pal.fog.replace('rgb', 'rgba').replace(')', ',0)'));
    ctx.fillStyle = g;
    ctx.fillRect(c.x - r, c.y - r, r * 2, r * 2);
  }
}

function drawPanel(p: Panel, time: number): void {
  const { ctx, w, h } = p;
  if (w === 0 || h === 0) return;
  const zoom = p.view.zoom;
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);
  const detail = zoom >= LOOK.detailZoom;
  const pad = zoom * 2.5;
  for (const t of tiles) {
    const g = project(p, t.x, t.y, 0);
    if (g.x < -pad || g.x > w + pad || g.y < -pad || g.y > h + pad * 2) continue;
    const z = p.rise > 0 ? wallHeight(t) : 0;
    const color = topColor(t);
    if (p.rise > 0 && z > 0) drawSides(ctx, p, t, z, color);
    // In the view from above, walls read through a darker edge instead of height.
    ctx.fillStyle = color;
    hexPath(ctx, p, t, z, 1.02);
    ctx.fill();
    if (t.kind === 'floor' && detail) {
      ctx.strokeStyle = 'rgba(40,32,20,0.10)';
      ctx.lineWidth = 1;
      hexPath(ctx, p, t, z, 0.97);
      ctx.stroke();
    }
    if (t.kind === 'wall') {
      if (t.terrain === 'thicket') drawCanopy(ctx, p, t, z, shade(color, 0.85), mix2(color, pal.thicketLight, 0.5), 0.42);
      else if (t.terrain === 'rib' && detail) {
        ctx.strokeStyle = shade(color, 0.8);
        ctx.lineWidth = zoom * 0.06;
        const a = project(p, t.x - 0.7, t.y + 0.2, z);
        const m = project(p, t.x, t.y - 0.4, z);
        const b = project(p, t.x + 0.7, t.y + 0.2, z);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(m.x, m.y, b.x, b.y);
        ctx.stroke();
      } else if (t.terrain === 'flesh') {
        const pulse = 0.5 + Math.sin(time * 1.4) * 0.5;
        ctx.fillStyle = `rgba(255,220,220,${0.08 + pulse * 0.08 * (0.3 + state.age)})`;
        hexPath(ctx, p, t, z, 0.6);
        ctx.fill();
      }
    }
    if (t.terrain === 'heartFloor') {
      const pulse = Math.max(0, Math.sin(time * 2.4)) ** 3;
      ctx.fillStyle = `rgba(255,230,230,${pulse * 0.25})`;
      hexPath(ctx, p, t, z, 1);
      ctx.fill();
    }
    if (t.kind === 'floor' && detail) drawDetail(ctx, p, t, z, time);
    drawMotes(ctx, p, t, z, time);
    if (t.tree) drawTree(ctx, p, t, time);
    if (t === heroTile) drawFigure(ctx, p, t, z, time, 'hero');
    if (t === lynxTile) drawFigure(ctx, p, t, z, time, 'lynx');
  }
  // The giant's outline: faint on an old corpse, plain on a recent one.
  const alpha = 0.08 + state.age * 0.6;
  ctx.strokeStyle = pal.outline.replace('rgb', 'rgba').replace(')', `,${alpha})`);
  ctx.lineWidth = Math.max(1.5, zoom * 0.12);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const { t, dir } of outline) {
    const [i, j] = geom.edge[dir];
    const z = p.rise > 0 ? wallHeight(t) : 0;
    const a = project(p, t.x + geom.corners[i].x, t.y + geom.corners[i].y, z);
    const b = project(p, t.x + geom.corners[j].x, t.y + geom.corners[j].y, z);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
  drawFog(ctx, p, time);
}

function frame(ms: number): void {
  const time = ms / 1000;
  for (const p of panels) drawPanel(p, time);
  requestAnimationFrame(frame);
}

updatePalette();
setOrientation('flat');
resize();
resetViews();
const sizeWatch = new ResizeObserver(() => {
  resize();
  for (const p of shown()) clampZoom(p.view);
});
for (const p of panels) sizeWatch.observe(p.canvas);
window.addEventListener('resize', resize);
requestAnimationFrame(frame);
