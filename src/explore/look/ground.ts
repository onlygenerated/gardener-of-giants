import { DIRECTIONS, hexAdd, hexKey } from '../../hex/hex';
import { createRng } from '../../rng';
import { alpha, mix, shade } from './color';
import type { Board, Cell } from './gen';
import { TILT } from './guide';
import { TAU, fret, leaf, rings, span, type Ctx } from './kit';
import { palette, type Pal, type PlaceId, type Style } from './places';

// Paints everything that lies flat (ground, water, roads, hex lines) once into one picture per board and style.

const SQ3 = Math.sqrt(3);
export const tiltOf = (style: Style) => (style === 'guide' ? TILT : 1);
/** Center of a hex, in units of one hex size, before the tilt. */
export const cx = (c: { q: number }) => 1.5 * c.q;
export const cy = (c: { q: number; r: number }) => SQ3 * (c.r + c.q / 2);

export interface GroundArt {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boundsOf(board: Board): { x: number; y: number; w: number; h: number } {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const c of board.cells.values()) {
    x0 = Math.min(x0, cx(c.hex));
    x1 = Math.max(x1, cx(c.hex));
    y0 = Math.min(y0, cy(c.hex));
    y1 = Math.max(y1, cy(c.hex));
  }
  return { x: x0 - 1, y: y0 - 1, w: x1 - x0 + 2, h: y1 - y0 + 2 };
}

function make(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}

function hexPath(g: Ctx, c: Cell, r: number): void {
  const x = cx(c.hex);
  const y = cy(c.hex);
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else g.moveTo(x + r, y);
  }
  g.closePath();
}

/** The outline between hexes that are in the set and hexes that are not. */
function edges(g: Ctx, set: Map<string, Cell>): void {
  g.beginPath();
  for (const c of set.values()) {
    for (let d = 0; d < 6; d++) {
      if (set.has(hexKey(hexAdd(c.hex, DIRECTIONS[d]!)))) continue;
      const a = (d * TAU) / 6;
      const b = ((d + 1) * TAU) / 6;
      g.moveTo(cx(c.hex) + Math.cos(a), cy(c.hex) + Math.sin(a));
      g.lineTo(cx(c.hex) + Math.cos(b), cy(c.hex) + Math.sin(b));
    }
  }
}

export function paintGround(board: Board, style: Style, res: number): GroundArt {
  const b = boundsOf(board);
  const tilt = tiltOf(style);
  const guide = style === 'guide';
  const [canvas, g] = make(b.w * res, b.h * res * tilt);
  const [scratch, s] = make(canvas.width, canvas.height);
  const place = (ctx: Ctx) => ctx.setTransform(res, 0, 0, res * tilt, -b.x * res, -b.y * res * tilt);
  const pal = (c: Cell): Pal => palette(c.place, c.w, style);
  const cells = [...board.cells.values()];
  const rng = createRng(board.cells.size * 31 + board.level);

  // The base color, spread soft across hexes by painting tiny and scaling up.
  const small = 2.4;
  const [tiny, t] = make(b.w * small, b.h * small * tilt);
  t.setTransform(small, 0, 0, small * tilt, -b.x * small, -b.y * small * tilt);
  for (const c of cells) {
    t.beginPath();
    hexPath(t, c, 1.35);
    t.fillStyle = pal(c).ground;
    t.fill();
  }
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  const [mid, m] = make(tiny.width * 4, tiny.height * 4);
  m.imageSmoothingQuality = 'high';
  m.drawImage(tiny, 0, 0, mid.width, mid.height);
  g.drawImage(mid, 0, 0, canvas.width, canvas.height);
  place(g);
  place(s);

  /** Draws a set of hexes as one shape in the scratch canvas, grown or shrunk by `off`, colored per hex. */
  const region = (set: Map<string, Cell>, off: number, color: (c: Cell) => string) => {
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, scratch.width, scratch.height);
    place(s);
    for (const c of set.values()) {
      s.fillStyle = color(c);
      s.beginPath();
      hexPath(s, c, 1.02);
      s.fill();
      if (off > 0) {
        s.strokeStyle = s.fillStyle;
        s.lineWidth = off * 2;
        s.lineJoin = 'round';
        s.stroke();
      }
    }
    if (off < 0) {
      s.globalCompositeOperation = 'destination-out';
      edges(s, set);
      s.lineWidth = -off * 2;
      s.lineCap = 'round';
      s.stroke();
      s.globalCompositeOperation = 'source-over';
    }
  };
  const stamp = (shadow = 0, color = '#000000') => {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (shadow) {
      g.shadowColor = color;
      g.shadowBlur = shadow * res * 1.3;
      g.shadowOffsetY = shadow * res;
      g.shadowOffsetX = shadow * res * 0.4;
    }
    g.drawImage(scratch, 0, 0);
    g.restore();
  };
  const subset = (ok: (c: Cell) => boolean) => new Map(cells.filter(ok).map((c) => [c.key, c] as const));

  // Mottling: soft patches in the field guide, cut contour sheets in paper.
  if (guide) {
    for (const c of cells) {
      const p = pal(c);
      for (let i = 0; i < 3; i++) {
        const x = cx(c.hex) + span(rng, -1, 1);
        const y = cy(c.hex) + span(rng, -0.9, 0.9);
        const r = span(rng, 0.35, 1.05);
        const f = g.createRadialGradient(x, y, 0, x, y, r);
        const col = i === 0 ? shade(p.ground, -0.06) : p.mottle;
        f.addColorStop(0, alpha(col, i === 0 ? 0.4 : 0.34));
        f.addColorStop(1, alpha(col, 0));
        g.fillStyle = f;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (let i = 0; i < 9; i++) {
        const x = cx(c.hex) + span(rng, -0.95, 0.95);
        const y = cy(c.hex) + span(rng, -0.85, 0.85);
        g.fillStyle = alpha(i % 2 ? shade(p.mottle, 0.08) : shade(p.ground, -0.09), 0.4);
        g.beginPath();
        g.ellipse(x, y, span(rng, 0.02, 0.07), 0.018, span(rng, -0.5, 0.5), 0, TAU);
        g.fill();
      }
    }
  } else {
    const far = board.kind === 'map';
    for (let band = 1; band <= 5; band++) {
      const set = subset((c) => (far ? c.w >= band / 5.5 : noise(c, band) > 0.2 + band * 0.32));
      if (!set.size) continue;
      region(set, far ? 0.04 : -0.1, (c) => alpha(mix(pal(c).ground, pal(c).mottle, 0.35 + band * 0.16), 1));
      stamp(0.09, alpha(palette('quarry', far ? band / 5 : cells[0]!.w, style).shadow, 0.55));
    }
  }

  // On the last two levels the floor itself is one great wheel, turned round the way on.
  if (board.kind === 'inside' && board.level >= 4 && board.exit) {
    const p = palette(board.place!, cells[0]!.w, style);
    const ex = cx(board.exit);
    const ey = cy(board.exit);
    const strong = (board.level === 5 ? 0.42 : 0.26) * (guide ? 0.75 : 1);
    [3.1, 5.6, 8.2, 11, 14, 17.2, 20.6].forEach((r, k) => {
      const n = Math.round(r * (k % 2 ? 2.6 : 3.4));
      const tone = mix(p.ground, [p.accent, p.accent2, p.leaf][k % 3]!, strong);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const x = ex + Math.cos(a) * r;
        const y = ey + Math.sin(a) * r;
        if (k % 2) {
          leaf(g, x, y, a, 1.25, 0.24, tone);
          leaf(g, x, y, a + Math.PI, 0.6, 0.16, mix(p.ground, p.accent2, strong * 0.8));
        } else {
          g.save();
          g.translate(x, y);
          g.rotate(a + Math.PI / 2);
          if (i % 2) fret(g, 0, 0, 0.7, tone, k % 4 === 0);
          else {
            g.fillStyle = tone;
            g.beginPath();
            g.moveTo(-0.36, 0.3);
            g.lineTo(0, -0.5);
            g.lineTo(0.36, 0.3);
            g.fill();
          }
          g.restore();
        }
      }
      g.strokeStyle = tone;
      g.lineWidth = 0.07;
      g.beginPath();
      g.arc(ex, ey, r - 0.75, 0, TAU);
      g.stroke();
    });
  }

  // Floor ornaments, tone on tone, only when wild. The open ground itself stays plain.
  for (const c of cells) {
    if (c.ground !== 'floor' || c.w < 0.45 || (c.w > 0.7 && board.kind === 'inside') || c.roll > 0.2 || c.road) continue;
    motif(g, c.place, cx(c.hex), cy(c.hex), alpha(guide ? shade(pal(c).ground, 0.09) : mix(pal(c).ground, pal(c).accent, 0.35), 0.75), c.roll);
  }

  // Under walls: dark undergrowth, so blocked ground reads at a glance.
  const airy = (c: Cell) => guide && (c.place === 'orchard' || c.place === 'silk') && !c.rim && c.hex.q > 0 && c.hex.q < 12;
  const walls = subset((c) => c.ground === 'wall' && !airy(c));
  if (walls.size) {
    if (guide) {
      region(walls, -0.03, (c) => mix(pal(c).ground, shade(pal(c).wall, -0.2), 0.55));
      g.globalAlpha = board.kind === 'map' ? 0.42 : 0.85;
      stamp();
      g.globalAlpha = 1;
    } else {
      region(walls, 0.05, (c) => mix(pal(c).ground, pal(c).face, board.kind === 'map' ? 0.22 : 0.38));
      stamp(0.1, alpha(cells[0]!.w > 0.5 ? '#000000' : '#5a4a34', 0.5));
    }
  }

  const roads = subset((c) => c.road);
  if (roads.size) {
    const lanes = (width: number, color: (c: Cell) => string) => {
      for (const c of roads.values()) {
        for (let d = 0; d < 3; d++) {
          const n = roads.get(hexKey(hexAdd(c.hex, DIRECTIONS[d]!)));
          if (!n) continue;
          g.strokeStyle = color(c);
          g.lineWidth = width;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(cx(c.hex), cy(c.hex));
          const wob = (c.roll - 0.5) * 0.5;
          g.quadraticCurveTo((cx(c.hex) + cx(n.hex)) / 2 + wob, (cy(c.hex) + cy(n.hex)) / 2 + wob, cx(n.hex), cy(n.hex));
          g.stroke();
        }
      }
    };
    if (guide) {
      lanes(0.56, (c) => alpha(shade(pal(c).ground, -0.12), 0.6));
      lanes(0.42, (c) => shade(mix(pal(c).ground, pal(c).bone, 0.5), -0.02));
      lanes(0.12, (c) => alpha(shade(pal(c).ground, -0.02), 0.5));
    } else {
      lanes(0.5, (c) => alpha(pal(c).shadow, 0.35));
      lanes(0.42, (c) => mix(pal(c).ground, pal(c).line, 0.72));
      g.setLineDash([0.14, 0.2]);
      lanes(0.06, (c) => pal(c).accent);
      g.setLineDash([]);
    }
  }

  const wet = subset((c) => c.ground === 'water' || c.ground === 'stones');
  if (wet.size) {
    if (guide) {
      region(wet, 0.05, (c) => (crusted(c) ? shade(pal(c).wall, 0.05) : shade(mix(pal(c).leaf, pal(c).mottle, 0.5), 0.04)));
      stamp();
      region(wet, -0.1, (c) => shade(pal(c).face, -0.12));
      // The water sits lower than its bank: the same shape, pushed down, clipped to itself.
      const [copy, k] = make(scratch.width, scratch.height);
      k.drawImage(scratch, 0, 0);
      region(wet, -0.1, (c) => pal(c).water);
      k.globalCompositeOperation = 'source-atop';
      k.drawImage(scratch, 0, 0.22 * res);
      k.setTransform(res, 0, 0, res * tilt, -b.x * res, -b.y * res * tilt);
      for (const c of wet.values()) {
        const p = pal(c);
        const x = cx(c.hex);
        const y = cy(c.hex);
        const f = k.createRadialGradient(x, y + 0.2, 0, x, y + 0.2, 1.3);
        f.addColorStop(0, alpha(shade(p.water, -0.1), 0.55));
        f.addColorStop(1, alpha(shade(p.water, -0.1), 0));
        k.fillStyle = f;
        k.fillRect(x - 1.3, y - 1.1, 2.6, 2.6);
        for (let i = 0; i < 2; i++) {
          k.strokeStyle = alpha('#ffffff', 0.28);
          k.lineWidth = 0.035;
          k.beginPath();
          const lx = x + span(rng, -0.7, 0.2);
          const ly = y + span(rng, -0.3, 0.7);
          k.moveTo(lx, ly);
          k.quadraticCurveTo(lx + 0.25, ly - 0.07, lx + 0.5, ly);
          k.stroke();
        }
      }
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(copy, 0, 0);
      g.restore();
      // Grass hanging over the edge.
      for (const c of wet.values()) {
        if (crusted(c)) continue;
        for (let d = 0; d < 6; d++) {
          if (wet.has(hexKey(hexAdd(c.hex, DIRECTIONS[d]!)))) continue;
          for (let i = 0; i < 6; i++) {
            const a = ((d + (i + 0.5) / 6) * TAU) / 6;
            const e = SQ3 / 2 / Math.cos((((i + 0.5) / 6 - 0.5) * TAU) / 6);
            leaf(g, cx(c.hex) + Math.cos(a) * e * 1.03, cy(c.hex) + Math.sin(a) * e * 1.03, a + Math.PI + span(rng, -0.7, 0.7), span(rng, 0.13, 0.22), 0.045, shade(pal(c).leaf, span(rng, -0.04, 0.12)));
          }
        }
      }
    } else {
      const tones = [(p: Pal) => p.line, (p: Pal) => shade(p.water, 0.1), (p: Pal) => p.water, (p: Pal) => shade(p.water, -0.12)];
      tones.forEach((tone, i) => {
        region(wet, 0.08 - i * 0.17, (c) => tone(pal(c)));
        if (i) {
          s.globalCompositeOperation = 'source-atop';
          place(s);
          s.translate(0.03, 0.05);
          s.strokeStyle = alpha('#04121c', 0.3);
          s.lineWidth = 2 * (i * 0.17 - 0.08) + 0.12;
          edges(s, wet);
          s.stroke();
          s.globalCompositeOperation = 'source-over';
        }
        stamp();
      });
    }
  }

  // Hex lines last, quiet enough to forget.
  g.lineJoin = 'round';
  for (const c of cells) {
    if (c.rim) continue;
    const p = pal(c);
    const solid = c.ground === 'wall' && board.kind === 'inside';
    g.beginPath();
    hexPath(g, c, 0.995);
    g.lineWidth = guide ? 0.028 : 0.03;
    if (!guide) g.setLineDash([0.09, 0.075]);
    g.strokeStyle = alpha(guide ? shade(p.ground, -0.2) : c.w > 0.4 ? p.line : p.ink, (guide ? 0.34 : 0.3) * (solid || c.ground === 'water' ? 0.35 : 1));
    g.stroke();
  }
  g.setLineDash([]);
  if (guide || board.kind === 'inside') {
    // The far edge of the world goes soft.
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    const soft = 1.9 * res;
    const W = canvas.width;
    const H = canvas.height;
    for (const [x0, y0, x1, y1] of [[0, 0, soft, 0], [W, 0, W - soft, 0], [0, 0, 0, soft], [0, H, 0, H - soft]] as const) {
      const f = g.createLinearGradient(x0, y0, x1, y1);
      f.addColorStop(0, '#000000ff');
      f.addColorStop(1, '#00000000');
      g.fillStyle = f;
      g.fillRect(0, 0, W, H);
    }
    g.globalCompositeOperation = 'source-over';
  }
  return { canvas, x: b.x, y: b.y, w: b.w, h: b.h };
}

/** Pools with a rim of mineral or wax in place of grass. */
const crusted = (c: Cell) => c.place === 'springs' || c.place === 'hive' || c.place === 'quarry' || c.place === 'ruins';
const noise = (c: Cell, k: number) => Math.sin(c.hex.q * 0.7 + k * 1.7) + Math.cos((c.hex.r + c.hex.q / 2) * 0.62 + k * 0.9);

function motif(g: Ctx, id: PlaceId, x: number, y: number, color: string, roll: number): void {
  const flip = roll > 0.1;
  switch (id) {
    case 'orchard':
    case 'thicket':
      for (let i = 0; i < 6; i++) leaf(g, x, y, (i / 6) * TAU, 0.5, 0.1, color);
      return;
    case 'stream':
    case 'springs':
      return rings(g, x, y, 0.5, color, 3);
    case 'hive':
      for (const r of [0.55, 0.32]) {
        g.strokeStyle = color;
        g.lineWidth = 0.07;
        g.beginPath();
        for (let i = 0; i <= 6; i++) g.lineTo(x + Math.cos((i * TAU) / 6) * r, y + Math.sin((i * TAU) / 6) * r);
        g.stroke();
      }
      return;
    case 'silk':
      g.strokeStyle = color;
      g.lineWidth = 0.04;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * 0.62, y + Math.sin(a) * 0.62);
        g.stroke();
      }
      return rings(g, x, y, 0.5, color, 2);
    default:
      return fret(g, x, y, 0.85, color, flip);
  }
}
