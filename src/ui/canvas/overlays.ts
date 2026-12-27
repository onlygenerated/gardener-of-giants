import { sprites, type SpriteId } from '../../art/sprites';
import { nameSpot } from './names';
import { cellAt, type Board } from '../../board/board';
import { hexCorners, hexToPixel, pixelToHex, type Hex, type Point } from '../../hex/hex';
import { board as boardTheme, colors, fight as fightTheme } from '../../theme';
import type { AimView, BlastView, FeatureView, FindView, FloaterView, HazardView, MarkView, MoveView, PickView, PlaceView, PlanView, ShotView, StrikeView, TargetView } from './views';

// What the canvas board draws over the hexes (engine step 3): the same marks, lines and effects the SVG overlays drew,
// in board pixels at zoom 1 (the caller sets the camera transform). Pure drawing, no state but a few cached shapes.

/** How long a strike's flash and a floating number take to fade, as the SVG board's CSS animations did. */
export const FLASH_MS = 380;
export const FLOAT_MS = 700;
/** One beat of the pulse on a creature a pressed attack button can go at. */
export const PICK_PULSE_MS = 1100;
/** One beat of the ring on an overland place that asks for a visit. */
export const CALL_PULSE_MS = 1600;

type Ctx = CanvasRenderingContext2D;

const spritePaths = new Map<string, Path2D>();
export function spritePath(id: SpriteId): Path2D {
  let p = spritePaths.get(id);
  if (!p) spritePaths.set(id, (p = new Path2D(sprites[id].d)));
  return p;
}

/** A sprite centred at `at`, `scale` board px across its unit box, with a stroke `width` px wide whatever the scale. */
export function drawSprite(x: Ctx, id: SpriteId, at: Point, scale: number, color: string, width = 1.6) {
  const sp = sprites[id] as { d: string; fill?: boolean };
  x.save();
  x.translate(at.x, at.y);
  x.scale(scale, scale);
  x.lineWidth = width / scale;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  x.strokeStyle = color;
  const path = spritePath(id);
  if (sp.fill) {
    x.fillStyle = color;
    x.fill(path);
  }
  x.stroke(path);
  x.restore();
}

function hexAt(x: Ctx, h: Hex, size: number, radius: number) {
  const pts = hexCorners(hexToPixel(h, size), radius);
  x.beginPath();
  pts.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)));
  x.closePath();
}

function line(x: Ctx, a: Point, b: Point) {
  x.beginPath();
  x.moveTo(a.x, a.y);
  x.lineTo(b.x, b.y);
  x.stroke();
}

function stroke(x: Ctx, color: string, width: number, dash: number[] = []) {
  x.strokeStyle = color;
  x.lineWidth = width;
  x.setLineDash(dash);
  x.stroke();
  x.setLineDash([]);
}

let uiFont = '';
/** The UI font, from the page's CSS, so board numbers match the rest of the game. */
function font(weightPx: string): string {
  if (!uiFont) uiFont = (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue('--f-ui').trim()) || 'system-ui, sans-serif';
  return `${weightPx} ${uiFont}`;
}

let hatch: { ctx: Ctx; pattern: CanvasPattern | null } | null = null;
/** The wind-up mark's diagonal hatching, as the SVG `#hatch` pattern drew it. */
function hatchOf(x: Ctx): CanvasPattern | string {
  if (hatch?.ctx === x) return hatch.pattern ?? colors.dangerSoft;
  const k = 4;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 6 * k;
  const t = tile.getContext('2d')!;
  t.globalAlpha = 0.55;
  t.fillStyle = colors.dangerSoft;
  t.fillRect(0, 0, tile.width, tile.height);
  t.globalAlpha = 1;
  t.fillStyle = colors.danger;
  t.fillRect(-0.8 * k, 0, 1.6 * k, tile.height);
  t.fillRect(tile.width - 0.8 * k, 0, 1.6 * k, tile.height);
  const pattern = x.createPattern(tile, 'repeat');
  pattern?.setTransform(new DOMMatrix().rotate(45).scale(1 / k));
  hatch = { ctx: x, pattern };
  return pattern ?? colors.dangerSoft;
}

function text(x: Ctx, s: string, at: Point, color: string, px: number, halo = 0) {
  // Ground geometry follows the camera. Labels stay upright at their anchor.
  const matrix = x.getTransform();
  x.save();
  x.translate(at.x, at.y);
  x.scale(1, matrix.a / matrix.d);
  x.font = font(`700 ${px}px`);
  x.setLineDash([]);
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  if (halo) {
    x.lineWidth = halo;
    x.lineJoin = 'round';
    x.strokeStyle = colors.paper;
    x.strokeText(s, 0, 0);
  }
  x.fillStyle = color;
  x.fillText(s, 0, 0);
  x.restore();
}

// ---- on the ground, under the fog ----

const iconPaths = new Map<string, Path2D>();
/** A find that says what it is worth: its material's line icon (on a 24 by 24 grid) and how much, upright on a small plate. */
function drawWorth(x: Ctx, size: number, at: Point, icon: string, amount: number) {
  let path = iconPaths.get(icon);
  if (!path) iconPaths.set(icon, (path = new Path2D(icon)));
  const matrix = x.getTransform();
  const [w, h] = [size * 1.5, size * 0.92];
  x.save();
  x.translate(at.x, at.y);
  x.scale(1, matrix.a / matrix.d);
  x.beginPath();
  x.roundRect(-w / 2, -h / 2, w, h, h / 2);
  x.fillStyle = colors.amberSoft;
  x.fill();
  stroke(x, colors.ink, 1.5);
  x.fillStyle = colors.ink;
  x.font = font(`700 ${size * 0.72}px`);
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  x.fillText(String(amount), size * 0.36, size * 0.26);
  const k = (size * 0.74) / 24;
  x.translate(-size * 0.3 - 12 * k, -12 * k);
  x.scale(k, k);
  x.lineWidth = 1.5 / k;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  x.strokeStyle = colors.ink;
  x.stroke(path);
  x.restore();
}

/** Chamber features, finds and tracks: drawn with the terrain, so the fog lies over them as it did over the SVG. */
export function drawGroundMarks(x: Ctx, size: number, features: FeatureView[], finds: FindView[], tracks: Hex[]) {
  for (const f of features) {
    hexAt(x, f.hex, size, size * 0.86);
    x.globalAlpha = 0.6;
    x.fillStyle = colors.amberSoft;
    x.fill();
    x.globalAlpha = 1;
    stroke(x, colors.ink, 1.5);
    drawSprite(x, f.sprite, hexToPixel(f.hex, size), size * 0.5, colors.ink);
  }
  for (const f of finds) {
    const c = hexToPixel(f.hex, size);
    if (f.icon) {
      drawWorth(x, size, c, f.icon, f.amount ?? 1);
      continue;
    }
    x.beginPath();
    x.arc(c.x, c.y, size * 0.5, 0, Math.PI * 2);
    x.fillStyle = colors.amberSoft;
    x.fill();
    stroke(x, colors.ink, 1.5);
    drawSprite(x, 'find', c, size * 0.38, colors.ink);
  }
  for (const h of tracks) {
    const c = hexToPixel(h, size);
    x.beginPath();
    x.arc(c.x, c.y, size * 0.5, 0, Math.PI * 2);
    x.globalAlpha = 0.75;
    x.fillStyle = colors.paper;
    x.fill();
    x.globalAlpha = 1;
    drawSprite(x, 'tracks', c, size * 0.4, colors.ink, 1.2);
  }
}

/** Dirt roads: lists of hexes, drawn as one worn track with its bends rounded off. */
export function drawRoads(x: Ctx, size: number, roads: Hex[][]) {
  const track = new Path2D();
  for (const road of roads) {
    const pts = road.map((h) => hexToPixel(h, size));
    track.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) track.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    track.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  }
  x.save();
  x.lineCap = 'round';
  x.lineJoin = 'round';
  for (const [color, width] of [[colors.roadEdge, 0.44], [colors.road, 0.32]] as const) {
    x.strokeStyle = color;
    x.lineWidth = size * width;
    x.stroke(track);
  }
  x.restore();
}

/** Overland places: an amber hex with the place's glyph and its name under it. Their call rings are drawn on top. */
export function drawPlaces(x: Ctx, size: number, places: PlaceView[], tilted = false) {
  for (const p of places) {
    const c = hexToPixel(p.hex, size);
    const big = p.scale ?? 1;
    hexAt(x, p.hex, size, size * 0.96 * big);
    x.fillStyle = p.unknown ? colors.stone : p.giant ? colors.flesh : colors.amber;
    x.fill();
    x.lineJoin = 'round';
    stroke(x, colors.ink, 2.5);
    hexAt(x, p.hex, size, size * 0.78 * big);
    x.fillStyle = p.unknown ? colors.bone : p.giant ? colors.dangerSoft : colors.amberSoft;
    x.fill();
    if (p.unknown) text(x, '?', { x: c.x, y: c.y + size * 0.26 }, colors.ink, size * 0.8);
    else drawSprite(x, p.sprite, { x: c.x, y: c.y - size * 0.08 }, size * 0.48 * big, colors.ink, 2);
    if (p.outpost) {
      // A small hut at its shoulder.
      const at = { x: c.x + size * 0.62 * big, y: c.y - size * 0.55 * big };
      x.beginPath();
      x.arc(at.x, at.y, size * 0.34, 0, Math.PI * 2);
      x.fillStyle = colors.paper;
      x.fill();
      stroke(x, colors.ink, 1.5);
      drawSprite(x, 'hut', at, size * 0.24, colors.ink, 1.5);
    }
    const { y: under, px } = nameSpot(p, size, tilted);
    text(x, p.label, { x: c.x, y: under }, colors.ink, px, tilted ? 4 : 3);
    if (p.test) text(x, p.test, { x: c.x, y: under + size * (tilted ? 0.62 : 0.4) }, colors.aim, px - 1, tilted ? 4 : 3);
  }
}

/** The outer sides of the board's rim hexes, worked out once per map and hex size. */
const rims = new WeakMap<object, Map<number, [Point, Point][]>>();
function rimSegments(board: Board, size: number): [Point, Point][] {
  let bySize = rims.get(board.layout);
  if (!bySize) rims.set(board.layout, (bySize = new Map()));
  let out = bySize.get(size);
  if (out) return out;
  out = [];
  for (const h of board.layout.hexes) {
    const c = hexToPixel(h, size);
    const corners = hexCorners(c, size);
    for (let i = 0; i < 6; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 6];
      const beyond = pixelToHex({ x: a.x + b.x - c.x, y: a.y + b.y - c.y }, size);
      if (!cellAt(board, beyond)) out.push([a, b]);
    }
  }
  bySize.set(size, out);
  return out;
}

// ---- under the tokens ----

/** The hex under the mouse, and the picked hex (the test board). */
export function drawHoverAndSelected(x: Ctx, size: number, hover: Hex | null, selected: Hex | null) {
  if (hover) {
    hexAt(x, hover, size, size);
    x.globalAlpha = 0.45;
    x.fillStyle = colors.amberSoft;
    x.fill();
    x.globalAlpha = 1;
    stroke(x, colors.ink, boardTheme.lineWidth * 1.6);
  }
  if (selected) {
    hexAt(x, selected, size, size * 0.9);
    x.globalAlpha = 0.35;
    x.fillStyle = colors.amber;
    x.fill();
    x.globalAlpha = 1;
    x.lineJoin = 'round';
    stroke(x, colors.focus, boardTheme.selectedLineWidth);
  }
}

/** The ring and dot on places that ask for a visit. Returns true while one pulses. */
export function drawCalls(x: Ctx, size: number, places: PlaceView[], now: number, still: boolean): boolean {
  let moving = false;
  for (const p of places) {
    if (!p.calling) continue;
    const c = hexToPixel(p.hex, size);
    let alpha = 1;
    if (!still) {
      const t = (now % CALL_PULSE_MS) / CALL_PULSE_MS;
      alpha = 1 - 0.65 * ((1 - Math.cos(t * Math.PI * 2)) / 2);
      moving = true;
    }
    x.globalAlpha = alpha;
    hexAt(x, p.hex, size, size * 1.12);
    x.lineJoin = 'round';
    stroke(x, colors.focus, 3, [6, 4]);
    x.globalAlpha = 1;
    x.beginPath();
    x.arc(c.x + size * 0.55, c.y - size * 0.55, size * 0.16, 0, Math.PI * 2);
    x.fillStyle = colors.focus;
    x.fill();
    stroke(x, colors.paper, 1.5);
  }
  return moving;
}

/** What only the test arena plans with: the rim, move targets, plan paths and ghosts, bombs, cuts, drift and spores. */
export interface ArenaMarks {
  board: Board;
  rim: boolean;
  moves: MoveView[];
  plans: PlanView[];
  activeId: string | null;
  blasts: BlastView[];
  cutting: Hex[];
  drift: Hex[];
  hazards: HazardView[];
}

export function drawArenaUnder(x: Ctx, size: number, o: ArenaMarks) {
  const px = (h: Hex) => hexToPixel(h, size);
  const r = size * fightTheme.tokenScale;
  if (o.rim) {
    x.globalAlpha = 0.9;
    x.lineCap = 'round';
    for (const [a, b] of rimSegments(o.board, size)) {
      line0(x, a, b);
      stroke(x, colors.mossDeep, 4, [1, 6]);
    }
    x.globalAlpha = 1;
  }
  for (const m of o.moves) {
    hexAt(x, m.to, size, size * 0.8);
    if (m.type === 'step') {
      x.globalAlpha = 0.75;
      x.fillStyle = colors.amberSoft;
      x.fill();
      x.globalAlpha = 1;
    }
    stroke(x, colors.focus, m.type === 'step' ? 1.5 : 2, m.type === 'step' ? [] : [4, 3]);
    if (m.drag > 0) text(x, `+${m.drag}`, { x: px(m.to).x, y: px(m.to).y + size * 0.62 }, colors.ink, 11, 3);
  }
  for (const pl of o.plans) {
    x.globalAlpha = pl.id === o.activeId ? 1 : 0.6;
    if (pl.path.length > 1) {
      x.beginPath();
      pl.path.forEach((h, i) => (i ? x.lineTo(px(h).x, px(h).y) : x.moveTo(px(h).x, px(h).y)));
      x.lineCap = 'round';
      stroke(x, colors.ink, 2, [2, 5]);
    }
    if (pl.ghost) {
      const c = px(pl.ghost);
      const a = x.globalAlpha;
      x.beginPath();
      x.arc(c.x, c.y, r, 0, Math.PI * 2);
      x.globalAlpha = a * 0.45;
      x.fillStyle = colors.heroToken;
      x.fill();
      x.globalAlpha = a;
      stroke(x, colors.ink, 1.5, [3, 3]);
      drawSprite(x, pl.kind, c, r * 0.75, colors.inkSoft, 1.2);
    }
    x.globalAlpha = 1;
  }
  for (const b of o.blasts) {
    for (const h of b.hexes) {
      const c = px(h);
      hexAt(x, h, size, size * 0.86);
      x.globalAlpha = 0.7;
      x.fillStyle = colors.amberSoft;
      x.fill();
      x.globalAlpha = 1;
      stroke(x, colors.amber, 2.5, [3, 3]);
      text(x, String(b.damage), { x: c.x + size * 0.42, y: c.y - size * 0.38 }, colors.ink, 12);
    }
  }
  for (const h of o.cutting) {
    const c = px(h);
    hexAt(x, h, size, size * 0.86);
    stroke(x, colors.ink, 2.5, [3, 3]);
    x.lineCap = 'round';
    line0(x, { x: c.x - size * 0.42, y: c.y + size * 0.42 }, { x: c.x + size * 0.42, y: c.y - size * 0.42 });
    stroke(x, colors.ink, 3);
  }
  for (const h of o.drift) {
    hexAt(x, h, size, size * 0.8);
    x.lineCap = 'round';
    stroke(x, colors.amber, 2, [2, 5]);
  }
  for (const hz of o.hazards) {
    const c = px(hz.hex);
    const at = { x: c.x + size * 0.55, y: c.y - size * 0.6 };
    x.beginPath();
    x.arc(at.x, at.y, 10, 0, Math.PI * 2);
    x.fillStyle = colors.danger;
    x.fill();
    stroke(x, colors.ink, 1.2);
    text(x, `-${hz.damage}`, { x: at.x, y: at.y + 4 }, colors.paper, 12);
  }
}

function line0(x: Ctx, a: Point, b: Point) {
  x.beginPath();
  x.moveTo(a.x, a.y);
  x.lineTo(b.x, b.y);
}

export interface UnderTokens {
  path: Hex[];
  /** Outline the walk's last hex. */
  pathEnd: boolean;
  marks: MarkView[];
  picks: PickView[];
  targets: TargetView[];
  aims: AimView[];
  strikes: StrikeView[];
}

/**
 * The walk ahead, wind-up marks, what a pressed button can go at, every hero's target, aim lines and strike flashes.
 * `age(key)` is how long an effect has been showing. Returns true while something here still moves.
 */
export function drawUnderTokens(x: Ctx, size: number, o: UnderTokens, now: number, age: (key: string) => number): boolean {
  let moving = false;
  const px = (h: Hex) => hexToPixel(h, size);
  const r = size * fightTheme.tokenScale;

  if (o.path.length > 0) {
    x.beginPath();
    o.path.forEach((h, i) => (i ? x.lineTo(px(h).x, px(h).y) : x.moveTo(px(h).x, px(h).y)));
    x.lineCap = 'round';
    x.lineJoin = 'round';
    stroke(x, colors.ink, 2, [2, 5]);
    if (o.pathEnd) {
      hexAt(x, o.path[o.path.length - 1], size, size * 0.8);
      stroke(x, colors.focus, 2.5, [4, 3]);
    }
  }

  for (const m of o.marks) {
    for (const h of m.hexes) {
      hexAt(x, h, size, size * 0.86);
      x.fillStyle = hatchOf(x);
      x.fill();
      stroke(x, colors.danger, 2, [5, 3]);
      const c = px(h);
      text(x, String(m.damage), { x: c.x + size * 0.42, y: c.y - size * 0.38 }, colors.danger, 12, 3);
    }
  }

  for (const k of o.picks) {
    hexAt(x, k.hex, size, size * 0.8);
    let alpha = 0.55;
    if (k.kind === 'target') {
      // The SVG board pulsed these between 0.55 and 0.2.
      const t = (now % PICK_PULSE_MS) / PICK_PULSE_MS;
      const w = (1 - Math.cos(t * Math.PI * 2)) / 2;
      alpha = 0.55 - 0.35 * w;
      moving = true;
    }
    x.globalAlpha = alpha;
    x.fillStyle = k.kind === 'bomb' ? colors.amberSoft : k.kind === 'target' ? colors.dangerSoft : colors.fern;
    x.fill();
    x.globalAlpha = 1;
    stroke(x, k.kind === 'bomb' ? colors.amber : k.kind === 'cut' ? colors.vine : k.kind === 'target' ? colors.danger : colors.mossDeep, k.kind === 'target' ? 3 : 2, [4, 3]);
  }

  for (const t of o.targets) {
    const f = px(t.from);
    const to = px(t.to);
    const dx = to.x - f.x;
    const dy = to.y - f.y;
    const len = Math.hypot(dx, dy) || 1;
    // Stop short of the tokens at both ends (a spot has no token at its end).
    const a = Math.min(r + 2, len / 3);
    const b = t.spot ? 0 : Math.min(r + 4, len / 3);
    const p1 = { x: f.x + (dx * a) / len, y: f.y + (dy * a) / len };
    const p2 = { x: to.x - (dx * b) / len, y: to.y - (dy * b) / len };
    x.globalAlpha = t.ordered ? 0.95 : 0.5;
    x.lineCap = 'round';
    x.beginPath();
    x.moveTo(p1.x, p1.y);
    x.lineTo(p2.x, p2.y);
    stroke(x, colors.aim, t.ordered ? 2.5 : 1.8, t.ordered ? [9, 5] : [2, 6]);
    if (!t.spot) {
      x.beginPath();
      x.arc(p2.x, p2.y, t.ordered ? 3.5 : 2.5, 0, Math.PI * 2);
      x.fillStyle = colors.aim;
      x.fill();
    } else {
      x.strokeStyle = colors.ink;
      x.lineJoin = 'round';
      x.lineWidth = 2;
      line(x, { x: to.x - size * 0.1, y: to.y + size * 0.35 }, { x: to.x - size * 0.1, y: to.y - size * 0.45 });
      x.beginPath();
      x.moveTo(to.x - size * 0.1, to.y - size * 0.45);
      x.lineTo(to.x + size * 0.38, to.y - size * 0.28);
      x.lineTo(to.x - size * 0.1, to.y - size * 0.1);
      x.closePath();
      x.fillStyle = colors.aim;
      x.fill();
      stroke(x, colors.ink, 1.2);
    }
    x.globalAlpha = 1;
  }

  for (const a of o.aims) {
    x.beginPath();
    x.moveTo(px(a.from).x, px(a.from).y);
    x.lineTo(px(a.to).x, px(a.to).y);
    x.lineCap = 'round';
    stroke(
      x,
      !a.clear ? colors.danger : a.kind === 'heal' ? colors.mossDeep : a.kind === 'mark' ? colors.focus : colors.aim,
      a.kind === 'shot' ? 2 : 3,
      a.clear ? (a.kind === 'shot' ? [7, 4] : [2, 5]) : [2, 4],
    );
  }

  for (const st of o.strikes) {
    const t = Math.min(1, age(st.key) / FLASH_MS);
    if (t < 1) moving = true;
    const fade = 1 - (1 - t) * (1 - t);
    x.globalAlpha = 0.5 * (1 - 0.8 * fade);
    x.fillStyle = st.side === 'hero' ? colors.amber : colors.danger;
    for (const h of st.hexes) {
      hexAt(x, h, size, size * 0.9);
      x.fill();
    }
    x.globalAlpha = 1;
  }
  return moving;
}

// ---- over the tokens ----

/** Shot lines, then the numbers that float up off a hit. Returns true while a number still floats. */
export function drawOverTokens(x: Ctx, size: number, shots: ShotView[], floaters: FloaterView[], age: (key: string) => number): boolean {
  let moving = false;
  const r = size * fightTheme.tokenScale;
  for (const s of shots) {
    const o = hexToPixel(s.from, size);
    const len = s.length * size;
    x.beginPath();
    x.moveTo(o.x, o.y);
    x.lineTo(o.x + Math.cos(s.angle) * len, o.y + Math.sin(s.angle) * len);
    x.lineCap = 'round';
    stroke(x, s.side === 'hero' ? colors.aim : colors.danger, s.hit ? 3 : 2, s.hit ? [] : [4, 4]);
  }
  for (const f of floaters) {
    const t = Math.min(1, age(f.key) / FLOAT_MS);
    if (t < 1) moving = true;
    const e = 1 - (1 - t) * (1 - t);
    const c = hexToPixel(f.hex, size);
    x.globalAlpha = 1 - 0.8 * e;
    text(x, f.text, { x: c.x, y: c.y - r - 4 + 4 - 14 * e }, f.kind === 'heal' ? colors.mossDeep : colors.danger, 15, 3);
    x.globalAlpha = 1;
  }
  return moving;
}
