import { TERRAIN_IDS, type Board } from '../board/board';
import { TERRAIN, type TerrainId } from '../board/terrain';
import type { Hex } from '../hex/hex';

export interface DungeonArt {
  site: 'garden' | 'mossback';
  seed: number;
  floorBoard?: Board;
  entry: Hex;
  end: Hex;
}

/** The same mark stays with a patch of ground through camera and game state changes. */
export function groundNoise(x: number, y: number, salt: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 0x100000000;
}

function distances(board: Board, start: Hex) {
  const { layout } = board;
  const at = layout.index(start.q, start.r);
  const out = new Int32Array(layout.size).fill(-1);
  if (at === -1) return out;
  const queue = [at];
  out[at] = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    for (let d = 0; d < 6; d++) {
      const next = layout.neighbors[i * 6 + d];
      if (next < 0 || out[next] !== -1 || TERRAIN[TERRAIN_IDS[board.terrain[next]]].blocksMove) continue;
      out[next] = out[i] + 1;
      queue.push(next);
    }
  }
  return out;
}

/** Position along a route from the gate to the finale, with side branches sharing their junction's depth. */
export function floorVariants(board: Board, art: DungeonArt) {
  board = art.floorBoard ?? board;
  const fromEntry = distances(board, art.entry);
  const fromEnd = distances(board, art.end);
  const length = fromEntry[board.layout.index(art.end.q, art.end.r)] ?? 0;
  return Uint8Array.from(board.layout.hexes, ({ q, r }, i) => {
    const depth = length > 0 && fromEntry[i] >= 0 && fromEnd[i] >= 0 ? (fromEntry[i] - fromEnd[i] + length) / (2 * length) : 0;
    const chance = groundNoise(q, r, art.seed);
    const motif = Math.floor(groundNoise(q, r, art.seed + 1) * 4);
    if (chance < depth ** 2 * 0.48) return 8 + motif;
    if (chance < 0.19 + depth * 0.62) return 4 + motif;
    return motif;
  });
}

export function hasFloorArt(id: TerrainId) {
  return id === 'meadow' || id === 'vein' || id === 'heartFloor';
}

/** Low-contrast marks live outside the center where standees and effects are drawn. */
export function paintFloor(c: CanvasRenderingContext2D, variant: number, site: DungeonArt['site']) {
  const motif = variant % 4;
  const vivid = variant >= 8;
  c.fillStyle = ['#fff0ad18', '#253a3916', '#cc91421b', '#384f7b18'][motif];
  c.fillRect(-1, -1, 2, 2);
  c.rotate(motif * Math.PI / 3 + Math.PI / 6);
  c.translate(0.53, 0);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (variant < 4 || motif === 0) {
    c.fillStyle = vivid ? '#ffcf52bc' : '#fff2bd59';
    for (const [x, y, radius] of [[0.07, -0.19, .041], [-0.03, -0.1, .035], [0.14, -0.06, .024], [.03, .17, .027]]) {
      c.beginPath();
      c.ellipse(x, y, radius * 1.5, radius, 0, 0, 2 * Math.PI);
      c.fill();
    }
    if (variant < 4) return;
  }
  c.lineWidth = vivid ? 0.036 : 0.027;
  const bright = site === 'garden' ? ['#ae45947e', '#4b49c18a', '#076e8faf', '#a648518f'] :
    ['#af377e99', '#724294ae', '#136e9aa0', '#b740608f'];
  c.strokeStyle = vivid ? bright[motif] : '#4d604049';
  const figures = [
    'M-.2 .14 Q.16 .25 .17 -.02 Q.17 -.18 .04 -.18 Q-.1 -.18 -.08 -.06 Q-.07 .04 .06 .02',
    'M-.22 .2 Q-.02 .09 .16 -.22 M-.08 .12 Q-.2 -.04 -.18 -.11 Q-.06 -.08 -.03 .03 M.04 -.03 Q.12 -.04 .23 .01 Q.12 .1 .01 .05',
    'M-.19 -.16 L.1 -.16 L.1 -.07 L-.04 -.07 L-.04 .07 L.15 .07 L.15 .17 L-.14 .17 L-.14 .04',
    'M-.22 -.15 Q.13 -.15 .14 -.02 Q.13 .08 -.12 .1 M-.14 -.22 Q.23 -.22 .24 0 Q.23 .17 -.18 .2',
  ];
  c.stroke(new Path2D(figures[motif]));
  if (!vivid) return;
  c.translate(-0.03, 0.06);
  c.scale(0.86, 0.86);
  c.strokeStyle = motif % 2 === 0 ? '#ffe287b9' : '#91e5c8ae';
  c.stroke(new Path2D(figures[motif]));
}
