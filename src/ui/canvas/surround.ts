import { groundNoise, type DungeonArt } from '../../art/terrain';
import type { Point } from '../../hex/hex';

type Site = DungeonArt['site'] | 'overland';
const colors: Record<Site, readonly string[]> = {
  garden: ['#344533', '#2b3d30', '#3b5035', '#485936', '#626943'],
  mossback: ['#323e37', '#293833', '#3b473a', '#4c5540', '#656342'],
  overland: ['#43533b', '#394b36', '#4a5e42', '#596a44', '#6e754b'],
};

const patchRadius = 4;
const sprites = new Map<Site, HTMLCanvasElement[]>();

function makePatches(site: Site) {
  const swatches = colors[site];
  return Array.from({ length: 8 }, (_, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const c = canvas.getContext('2d')!;
    c.translate(96, 96);
    for (let j = 0; j < 52; j++) {
      const angle = j * 2.39996 + i;
      const dist = 74 * Math.sqrt(groundNoise(i, j, 1));
      const x = Math.cos(angle) * dist;
      const y = Math.sin(angle) * dist;
      const r = 5 + 21 * groundNoise(i, j, 2);
      c.save();
      c.translate(x, y);
      c.rotate(angle * 0.44);
      c.fillStyle = swatches[1 + Math.floor(groundNoise(i, j, 3) * 3)];
      c.beginPath();
      c.ellipse(0, 0, r, r * .65, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = swatches[3 + Math.floor(groundNoise(i, j, 4) * 2)];
      c.globalAlpha = 0.62;
      c.beginPath();
      c.ellipse(-r * .29, -r * .21, r * .51, r * .22, -.2, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    // Feather patch edges so the undergrowth overlaps without a visible lattice.
    const edge = c.createRadialGradient(0, 0, 51, 0, 0, 95);
    edge.addColorStop(0, '#000');
    edge.addColorStop(1, '#0000');
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = edge;
    c.fillRect(-96, -96, 192, 192);
    return canvas;
  });
}

/** Draw scenery in board coordinates. It has no hexes, so it cannot take taps or become a route. */
export function drawSurround(c: CanvasRenderingContext2D, width: number, height: number,
  { pan, size, tilt, site, seed }: { pan: Point; size: number; tilt: number; site: Site; seed: number }) {
  let patches = sprites.get(site);
  if (!patches) {
    patches = makePatches(site);
    sprites.set(site, patches);
  }
  c.fillStyle = colors[site][0];
  c.fillRect(0, 0, width, height);
  // Fade out fine canopy detail at overview scale without moving the patches.
  if (size <= 4) return;
  c.save();
  c.globalAlpha = Math.min(1, (size - 4) / 10);
  const stepX = size * patchRadius;
  const stepY = stepX * tilt;
  const minX = Math.floor(-pan.x / stepX) - 2;
  const maxX = Math.ceil((width - pan.x) / stepX) + 2;
  const minY = Math.floor(-pan.y / stepY) - 2;
  const maxY = Math.ceil((height - pan.y) / stepY) + 2;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const stamp = patches[Math.floor(groundNoise(x, y, seed) * patches.length)];
      const px = pan.x + (x - 0.75 + groundNoise(x, y, seed + 4) * 0.5) * stepX;
      const py = pan.y + (y - 0.75 + groundNoise(x, y, seed + 5) * 0.5) * stepY;
      c.drawImage(stamp, px, py, stepX * 1.5, stepY * 1.5);
    }
  }
  c.restore();
}
