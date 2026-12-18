import { sprites, type SpriteId } from '../../art/sprites';
import { hexCorners, hexToPixel, type Hex, type Point } from '../../hex/hex';
import { colors, fight as fightTheme } from '../../theme';
import type { AimView, FloaterView, MarkView, PickView, ShotView, StrikeView, TargetView } from '../FightOverlay';

// What the canvas board draws over the hexes (engine step 3): the same marks, lines and effects the SVG overlays drew,
// in board pixels at zoom 1 (the caller sets the camera transform). Pure drawing, no state but a few cached shapes.

/** A chamber's feature (the mouth, a bloom, a memory, the heart, a lookout), drawn once its hex has been seen. */
export interface FeatureView {
  hex: Hex;
  sprite: SpriteId;
}

/** How long a strike's flash and a floating number take to fade, as the SVG board's CSS animations did. */
export const FLASH_MS = 380;
export const FLOAT_MS = 700;
/** One beat of the pulse on a creature a pressed attack button can go at. */
export const PICK_PULSE_MS = 1100;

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
  x.font = font(`700 ${px}px`);
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  if (halo) {
    x.lineWidth = halo;
    x.lineJoin = 'round';
    x.strokeStyle = colors.paper;
    x.strokeText(s, at.x, at.y);
  }
  x.fillStyle = color;
  x.fillText(s, at.x, at.y);
}

// ---- on the ground, under the fog ----

/** Chamber features, finds and tracks: drawn with the terrain, so the fog lies over them as it did over the SVG. */
export function drawGroundMarks(x: Ctx, size: number, features: FeatureView[], finds: Hex[], tracks: Hex[]) {
  for (const f of features) {
    hexAt(x, f.hex, size, size * 0.86);
    x.globalAlpha = 0.6;
    x.fillStyle = colors.amberSoft;
    x.fill();
    x.globalAlpha = 1;
    stroke(x, colors.ink, 1.5);
    drawSprite(x, f.sprite, hexToPixel(f.hex, size), size * 0.5, colors.ink);
  }
  for (const h of finds) {
    const c = hexToPixel(h, size);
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

// ---- under the tokens ----

export interface UnderTokens {
  path: Hex[];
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
    hexAt(x, o.path[o.path.length - 1], size, size * 0.8);
    stroke(x, colors.focus, 2.5, [4, 3]);
  }

  for (const m of o.marks) {
    for (const h of m.hexes) {
      hexAt(x, h, size, size * 0.86);
      x.fillStyle = hatchOf(x);
      x.fill();
      stroke(x, colors.danger, 2, [5, 3]);
      const c = px(h);
      text(x, String(m.damage), { x: c.x + size * 0.42, y: c.y - size * 0.38 }, colors.danger, 12);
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
