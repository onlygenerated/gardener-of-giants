import { DUNGEON_SIGHT, lightFrom } from '../../fight/sight';
import { hexCorners, hexToPixel, parseHexKey, type Hex, type Point } from '../../hex/hex';
import type { Board } from '../../board/board';

// Paths in unit hex coordinates survive pan, zoom and tilt. Sight results are cached by board and origin.
const shadows = new WeakMap<readonly string[], Path2D>();
function footprint(keys: Iterable<string>) {
  const path = new Path2D();
  for (const key of keys) {
    const points = hexCorners(hexToPixel(parseHexKey(key), 1), 1.04);
    path.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < 6; i++) path.lineTo(points[i].x, points[i].y);
  }
  return path;
}

export class DungeonLight {
  private mask = document.createElement('canvas');
  private explored?: Set<string>;
  private ground = new Path2D();

  draw(target: CanvasRenderingContext2D, board: Board, explored: Set<string>,
    heroes: { hex: Hex; position: Point }[], width: number, height: number,
    pan: Point, size: number, tilt: number) {
    if (this.explored !== explored) {
      this.explored = explored;
      this.ground = footprint(explored);
    }
    const mask = this.mask;
    const scale = .33;
    const w = Math.ceil(width * scale), h = Math.ceil(height * scale);
    if (mask.width !== w || mask.height !== h) {
      mask.width = w;
      mask.height = h;
    }
    const ctx = mask.getContext('2d')!;
    ctx.resetTransform();
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(size * scale, 0, 0, size * scale * tilt, pan.x * scale, pan.y * scale);
    ctx.fillStyle = '#101e20';
    ctx.fill(this.ground);
    // Cut a soft pool from the shadow, clipped independently to each hero's unobstructed sight.
    ctx.globalCompositeOperation = 'destination-out';
    for (const { hex, position: { x, y } } of heroes) {
      const keys = lightFrom(board, hex);
      let path = shadows.get(keys);
      if (!path) shadows.set(keys, path = footprint(keys));
      const gradient = ctx.createRadialGradient(x, y, 4 * Math.sqrt(3), x, y, DUNGEON_SIGHT * Math.sqrt(3));
      gradient.addColorStop(0, '#000');
      gradient.addColorStop(.25, 'rgba(0,0,0,.86)');
      gradient.addColorStop(.75, 'rgba(0,0,0,.14)');
      gradient.addColorStop(1, 'transparent');
      ctx.fillStyle = gradient;
      ctx.fill(path);
    }
    ctx.globalCompositeOperation = 'source-over';
    target.save();
    target.globalAlpha = .62;
    target.drawImage(mask, 0, 0, w / scale, h / scale);
    target.restore();
  }
}
