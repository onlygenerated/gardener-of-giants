import { groundColor, paintGrowth, type Palette } from '../../art/mossback';
import { obstacle, type Sheets } from '../../art/standees';
import { TERRAIN_IDS, type Board, type Layout } from '../../board/board';
import type { TerrainId } from '../../board/terrain';
import { hexCorners, hexKey, type Point } from '../../hex/hex';
import { TILT } from '../../input/view';

type Ctx = CanvasRenderingContext2D;
const orders = new WeakMap<Layout, number[]>();

// The board's storage order is not necessarily the drawing order, especially in the arena.
export function backToFront(layout: Layout) {
  let order = orders.get(layout);
  if (!order) {
    const depth = layout.hexes.map(h => 2 * h.r + h.q);
    order = depth.map((_, i) => i).sort((a, b) => depth[a] - depth[b]);
    orders.set(layout, order);
  }
  return order;
}

const canopy = {
  belly: ['#334930', '#76913e', '#dae47a'],
  flank: ['#174935', '#499951', '#c4eb65'],
  ribs: ['#12483d', '#259483', '#94edb3'],
  heart: ['#173546', '#009990', '#65ffd1'],
};

// Paint upright props in units of one hex radius. Leave the back neighbour's center clear.
function relief(c: Ctx, id: TerrainId, zone: Palette, variant: number, sheets?: Sheets) {
  const [dark, leaf, tip] = canopy[zone];
  const path = (color: string, d: string) => {
    c.fillStyle = color;
    c.fill(new Path2D(d));
  };
  const shadow = (radius: number) => {
    c.beginPath();
    c.ellipse(0.07, 0.21, radius, radius * 0.34, -0.07, 0, Math.PI * 2);
    c.fillStyle = '#1b281d57';
    c.fill();
  };
  const sprig = (x: number, y: number, scale: number) => {
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    path(dark, 'M0 0 Q-.4 -.06 -.48 -.43 Q-.1 -.42 0 0 M0 0 Q.36 -.05 .49 -.44 Q.16 -.44 0 0');
    path(tip, 'M0 0 Q-.19 -.55 .06 -.72 Q.2 -.44 0 0 M0 0 Q-.15 -.52 -.56 -.53 Q-.26 -.55 0 0');
    c.restore();
  };
  if (id === 'meadow') {
    sprig((variant - 1) * 0.39, variant === 2 ? -0.08 : 0.27, 0.26);
    if (variant === 1) path('#ffe28a', 'M0 .2Q-.25 .03 -.04 .09Q.01 -.12 .05 .09Q.28 .04 0 .2');
  } else if (id === 'fern' || id === 'moss') {
    shadow(0.64);
    c.translate((variant - 1) * 0.07, 0.34);
    if (id === 'moss') {
      path(dark, 'M-.66 -.14Q-.61 -.51 -.32 -.45Q.04 -.84 .26 -.45Q.64 -.46 .68 -.11Q.29 .18 -.66 -.14');
      path(leaf, 'M-.67 -.19Q-.45 -.78 -.23 -.54Q.17 -.94 .36 -.52Q.68 -.49 .68 -.2Q.23 -.36 -.07 -.17Z');
      for (let i = 0; i < 18; i++) {
        const x = Math.sin(i * 37 + variant) * 0.45;
        const y = Math.sin(i * 23) * 0.12 - 0.43 + x * x;
        c.fillStyle = i % 3 === 0 ? tip : leaf;
        c.beginPath();
        c.ellipse(x, y, 0.085, 0.055, 0, 0, Math.PI * 2);
        c.fill();
      }
      sprig(-0.25, -0.29, 0.35);
      sprig(0.38, -0.16, 0.26);
      return;
    }
    // Arching fronds with paired leaflets. Vary the splay rather than the footprint.
    c.scale(0.9, 0.92 + variant * 0.05);
    for (const angle of [-0.84, 0.05, 0.86, -1.44, 1.39, -0.36, 0.35]) {
      c.save();
      c.rotate(angle + (variant - 1) * 0.12);
      const k = 1 - Math.abs(angle) * 0.22;
      c.scale(k, k);
      path(dark, 'M-.04 0Q-.23 -.55 .13 -1.04Q-.13 -.54 .04 0');
      for (let i = 0; i < 8; i++) {
        const t = i / 8;
        c.save();
        c.translate(0.56 * t * t - 0.4 * t, -0.19 - 0.83 * t);
        c.scale(1 - t * 0.65, 1 - t * 0.65);
        path(dark, 'M0 0Q-.19 .03 -.22 -.23Q-.1 -.22 0 -.04Q.14 -.28 .25 -.21Q.17 0 0 0');
        path(i > 4 ? tip : leaf, 'M0 -.04Q-.19 -.05 -.22 -.23Q-.06 -.2 0 -.04Q.14 -.28 .25 -.21Q.15 -.09 0 -.04');
        c.restore();
      }
      c.restore();
    }
  } else if (id === 'pool') {
    path('#166c72', 'M-.91 0L-.45 -.52H.45L.91 0L.45 .52H-.45Z');
    path('#48a39a', 'M-.91 0L-.45 -.31H.48L.91 0L.45 .52H-.45Z');
    path('#afe5be', 'M-.56 .18 Q-.24 .08 0 .18 Q-.24 .16 -.56 .18 M.22 -.06 Q.45 -.14 .69 -.03Z');
    c.translate(variant === 1 ? 0.25 : -0.18, 0);
    path(dark, 'M0 .06L.23 -.01C.16 -.2 -.36 -.06 -.22 .09Q-.05 .25 .23 .06Z');
    path(tip, 'M0 0L.23 -.05C.16 -.24 -.36 -.1 -.22 .05Q-.05 .21 .23 .02Z');
  } else if (id === 'stone' || id === 'thicket' || id === 'rib' || id === 'flesh') {
    shadow(0.82);
    c.translate(0, 0.43);
    if (variant === 1) c.scale(-1, 1);
    c.scale(1, 0.88 + variant * 0.06);
    if (sheets && (id === 'stone' || (id === 'thicket' && zone === 'belly'))) {
      obstacle(c, sheets.board, id === 'stone');
    } else {
      const top = id === 'thicket' ? leaf : groundColor(id, zone);
      path(top, 'M-.78 -.85L.78 -.85V-.29L.42 0H-.42L-.78 -.29Z');
      path('#14242791', 'M-.78 -.85H.78V-.29L.42 0H-.42L-.78 -.29Z');
      path('#10212275', 'M.42 -.61L.78 -.85V-.29L.42 0Z');
      path('#ffffda30', 'M-.42 -.61L-.78 -.85V-.29L-.42 0Z');
      path(top, 'M-.78 -.85L-.4 -1.14H.42L.78 -.85L.42 -.56H-.42Z');
      path('#fff8bd85', 'M-.78 -.85L-.4 -1.14H.42L-.32 -1.04Z');
      path('#faca65', 'M-.26 -.39H.24V-.16H.04V-.25H.15V-.31H-.17V-.12H-.26Z');
      c.save();
      c.translate(0, -0.85);
      c.scale(0.69, 0.37);
      paintGrowth(c, id, zone, 32);
      c.restore();
    }
    sprig(-0.45, -0.04, 0.39);
    sprig(0.4, -0.08, 0.28);
  }
}

const props = new Set<TerrainId>(['stone', 'thicket', 'rib', 'flesh', 'fern', 'moss', 'meadow', 'pool']);
export function hasProp(id: TerrainId) {
  return props.has(id);
}

// The first three sides of a flat-top hex face the viewer. Only expose soil
// at an actual edge or fog boundary, never between two explored tiles.
const corners = hexCorners({ x: 0, y: 0 }, 1);
const earth = ['#3a3728', '#554b30', '#79673c'];
function bank(c: Ctx, x: number, y: number, size: number, side: number) {
  const a = corners[side], b = corners[side + 1];
  const ax = x + a.x * size, ay = y + a.y * size * TILT;
  const bx = x + b.x * size, by = y + b.y * size * TILT;
  const rise = size * 0.31;
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.lineTo(bx, by + rise);
  c.lineTo(ax, ay + rise);
  c.closePath();
  c.fillStyle = earth[side];
  c.fill();
  c.lineWidth = 0.8;
  c.strokeStyle = '#282f20';
  c.stroke();
  c.beginPath();
  c.moveTo(ax, ay + rise * 0.18);
  c.lineTo(bx, by + rise * 0.18);
  c.lineWidth = rise * 0.26;
  c.strokeStyle = '#abba597a';
  c.stroke();
}

/** Only render the visible props. The cache lasts until zoom settles or the palette changes. */
export class Relief {
  private images = new Map<string, HTMLCanvasElement>();

  draw(c: Ctx, board: Board, centers: Float64Array, pan: Point, zoom: number, size: number,
    pixels: number, zone: Palette, explored: Set<string> | null | undefined, sheets?: Sheets) {
    const width = c.canvas.width / c.getTransform().a;
    const height = c.canvas.height / c.getTransform().d;
    for (const i of backToFront(board.layout)) {
      const x = pan.x + centers[2 * i] * zoom;
      const y = pan.y + centers[2 * i + 1] * zoom * TILT;
      if (x < -size || x > width + size || y < -size || y > height + size) continue;
      const id = TERRAIN_IDS[board.terrain[i]];
      const h = board.layout.hexes[i];
      if (explored && !explored.has(hexKey(h))) continue;
      if (explored || board.layout.edge[i]) {
        for (let side = 0; side < 3; side++) {
          const n = board.layout.neighbors[i * 6 + side];
          if (n < 0 || (explored && !explored.has(hexKey(board.layout.hexes[n])))) bank(c, x, y, size, side);
        }
      }
      if (!props.has(id)) continue;
      const variant = Math.abs((h.q * 47) ^ (h.r * 19)) % 3;
      const key = id + variant;
      let image = this.images.get(key);
      if (!image) {
        image = document.createElement('canvas');
        image.width = image.height = Math.ceil(2 * pixels);
        const ctx = image.getContext('2d')!;
        ctx.translate(image.width / 2, image.height / 2);
        ctx.scale(image.width / 2, image.height / 2);
        relief(ctx, id, zone, variant, sheets);
        this.images.set(key, image);
      }
      c.drawImage(image, x - size, y - size, size * 2, size * 2);
    }
  }
}
