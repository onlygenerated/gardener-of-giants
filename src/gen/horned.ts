import { makeBoard, withGround } from '../board/board';
import type { TerrainId } from '../board/terrain';
import type { ChamberDef, Corpse, Find } from '../corpse/mossback';
import { rectangleHexes } from '../fight/state';
import { hexDistance, hexKey, neighbors, type Hex } from '../hex/hex';
import { createRng } from '../rng';
import { terrainPatches, type TerrainMix } from './terrain';

import { drawGiant, type Giant } from './giants';

export type Point = [number, number];
const mixes: Record<string, TerrainMix> = {
  a: { moss: .10, roots: .06 }, b: { moss: .18, roots: .11 }, c: { moss: .24, roots: .08 },
  d: { moss: .12, roots: .18 }, e: { moss: .24, roots: .12 }, f: { moss: .25, roots: .08 },
  g: { moss: .14, roots: .16 }, h: { moss: .2, roots: .07 }, i: { moss: .16, roots: .11 },
  k: { moss: .13, roots: .08 },
};

// Draw connected swaths on the staggered hex grid. The labels only assign encounters and harvests.
export function hornedMossback(seed: number, definitions: ChamberDef[], giant?: Giant): Corpse {
  const [cols, rows] = giant ? [55,86] : [43,78];
  const grid = rectangleHexes(cols, rows);
  const at = ([x, y]: Point) => grid[y * cols + x];
  const rng = createRng(seed);
  const roll = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
  const owners = new Map<string, string>();
  const bone = new Set<string>();
  function trail(id: string, radius: number, ...points: Point[]) {
    const mark = (x: number, y: number) => {
      for (let col = Math.floor(x-radius); col <= x+radius; col++) {
        for (let row = Math.floor(y-radius-1); row <= y+radius+1; row++) {
          if (col < 1 || col >= cols-1 || row < 1 || row >= rows-1) continue;
          if (Math.hypot(col-x, row+(col%2)*.5-y) > radius) continue;
          const key = hexKey(at([col, row]));
          if (id === 'bone') bone.add(key);
          else owners.set(key, id);
        }
      }
    };
    mark(...points[0]);
    for (let n = 1; n < points.length; n++) {
      const [x,y] = points[n-1], [a,b] = points[n];
      const steps = Math.ceil(Math.hypot(a-x,b-y)*2);
      for (let i = 1; i <= steps; i++) mark(x+(a-x)*i/steps, y+(b-y)*i/steps);
    }
  }

  function mossback() {
    // Branches wind to different sides of the two main clearings. Some reconnect, others end in deposits.
    const entry: Point = [roll(13,28),75];
    const west = rng() < .5;
    const boar: Point = [west ? roll(8,15) : roll(26,34), roll(63,66)];
    const log: Point = [west ? roll(23,31) : roll(10,17), roll(51,54)];
    const sap: Point = [west ? roll(29,36) : roll(6,12), roll(60,65)];
    const shelf: Point = [west ? roll(5,10) : roll(32,37), roll(48,53)];
    const lynx: Point = [roll(12,17),43];
    const trailWidth = () => 1.45 + rng()*1.1;
    trail('a', trailWidth(), entry, [entry[0]+roll(-6,6),71], [boar[0],69], boar);
    trail('c', trailWidth(), boar, [roll(15,26),roll(57,62)], sap);
    trail('c', roll(3,5), sap);
    trail('a', 1.6, entry, [sap[0]+roll(-3,3),70], sap);
    trail('e', trailWidth(), boar, [shelf[0],roll(54,59)], shelf);
    trail('e', roll(3,5), shelf);
    trail('d', trailWidth(), boar, [log[0]+roll(-5,5),58], log);
    if (rng() < .5) trail('d', 1.7, sap, [log[0]+roll(-6,6),56], log);
    else trail('e', 1.8, shelf, [roll(16,24),50], log);
    trail('f', trailWidth(), log, [roll(15,26),48], lynx);
    if (rng() < .5) trail('e', 1.6, shelf, [shelf[0],46], lynx);
    // Keep room for harvests even where connecting paths overlap.
    trail('c', 1.4, sap);
    trail('e', 1.4, shelf);
    trail('b', 4.3, boar);
    trail('d', 4.5, log);
    trail('a', 1.8, entry);

    // A continuous outer flank and breastbone keep both ends of every rib reachable.
    const crest: Point = [roll(27,30), roll(18,20)];
    const shoulder: Point = [roll(35,38), roll(24,27)];
    const flank: Point = [roll(36,39), roll(31,34)];
    const haunch: Point = [roll(29,33), roll(41,44)];
    const breast: Point = [roll(10,14), 38];
    trail('g', trailWidth(), lynx, [roll(20,24),roll(42,46)], haunch, [roll(34,37),38], flank);
    trail('h', 2.3, flank, shoulder, crest, [roll(23,25),21], [21,roll(24,26)]);
    trail('h', 2.55, [32,22], crest);
    trail('i', 2.3, lynx, breast, [13,32]);
    trail('g', 1.8, [12,32], [8,roll(34,37)], [4,37], [2,roll(39,42)]);

    // Break one or two ribs near the breastbone or flank to change which crossings work.
    const crossings: [Point, Point, Point, Point][] = [
      [breast, [roll(19,23),roll(38,40)], [roll(27,30),roll(36,38)], flank],
      [[13,32], [roll(20,24),roll(33,35)], [roll(28,31),roll(30,33)], shoulder],
      [[14,30], [roll(20,23),roll(27,29)], [26,roll(24,26)], crest],
    ];
    const open = roll(0,2);
    const broken = (open + roll(1,2)) % 3;
    crossings.forEach((points, index) => {
      if (index === broken || (index !== open && rng() < .5)) {
        if (rng() < .5) points.shift();
        else points.pop();
      }
      trail(index === 0 ? 'g' : 'i', 1.35 + rng() * .55, ...points);
    });
    trail('f', 4.6, lynx);
    const heart: Point = [13,32];
    trail('j', 5.1, heart);

    // The cut across the neck is filled with dense growth until the orchid falls.
    trail('k', 2.2, [12,28], [13,24], [16,18], [12,13]);
    trail('k', 3.8, [12,12], [8,12], [5,14]);
    trail('k', 2.4, [5,12], [3,12]);
    trail('k', 2.2, [10,11], [13,6]);
    trail('bone', 1.15, [9,8], [13,9], [17,7], [17,4], [15,2]);
    trail('bone', .65, [15,2], [13,1]);
    trail('bone', 1.35, [14,13], [19,13], [22,11], [24,8]);
    trail('bone', .8, [24,8], [24,6], [22,4]);

    const features: Record<string, Point> = { a: entry, b: boar, d: log, f: lynx, j: heart, k: [13,6] };
    return { features, prize: [3,12] as Point };
  }

  const { features, prize: snout }: { features: Record<string, Point>, prize: Point } =
    giant ? drawGiant(giant, trail, roll) : mossback();
  const { a: entry, j: heart } = features;
  const terrain = new Map<string, TerrainId>();
  const chambers = definitions.map((def, index) => {
    const id = def.id;
    const feature = features[id];
    const hexes = grid.filter(h => owners.get(hexKey(h)) === id);
    const patches = terrainPatches(seed ^ Math.imul(index+1, 0x9e3779b1), hexes, mixes[id] ?? {});
    for (const h of hexes) {
      const key = hexKey(h);
      terrain.set(key, id === 'j' ? 'heartFloor' : patches.get(key) ?? 'meadow');
    }
    if (feature && id !== 'j') terrain.set(hexKey(at(feature)), id === 'f' ? 'moss' : 'meadow');
    return { ...def, ...(giant ? { enterMoment: undefined, winMoment: undefined } : {}), name: id === 'k' ? (giant ? 'Lookout' : 'Horn lookout') : def.name, feature, at: feature && at(feature), hexes };
  });
  const ring = neighbors(at(heart));
  for (const i of [0,2,4]) terrain.set(hexKey(ring[i]), 'roots');
  const pollen = [[-2,1],[1,3],[3,-1]].map(([x,y]) => at([heart[0]+x,heart[1]+y]));
  const outline = new Set<string>(bone);
  const lock: Hex[] = [];
  const board = makeBoard(grid.map((hex, index) => {
    const key = hexKey(hex);
    const row = Math.floor(index / cols);
    const floor = terrain.get(key);
    if (floor && row === 24 && (giant ? owners.get(key) === 'k' : index % cols < 17)) lock.push(hex);
    if (floor || neighbors(hex).some(n => owners.has(hexKey(n)))) outline.add(key);
    const wall = bone.has(key) || (row < 43 && row > 17 && index % cols > 14) ? 'rib' : 'thicket';
    return { hex, terrain: floor ?? wall };
  }));

  const finds: Find[] = [];

  const occupied = new Set([...Object.values(features).map(p => hexKey(at(p))),hexKey(at(snout))]);
  const deposits: Record<string,string[]> = { c: ['c-sap','c-resin'], e: ['e-moss'], g: ['g-bark','g-bone'], h: ['h-spores'], i: ['i-glow','i-moss'] };
  for (const ch of chambers) {
    const sites = ch.hexes.filter(h => !occupied.has(hexKey(h)) && hexDistance(h,at(heart)) > 2);
    for (const id of deposits[ch.id] ?? []) {
      if (!sites.length) break;
      const [hex] = sites.splice(roll(0, sites.length-1),1);
      const index = grid.indexOf(hex);
      finds.push({ id, hex, chamber: ch.id, at: [index%cols, Math.floor(index/cols)], herb: id === 'c-resin' || id === 'i-moss' });
    }
  }
  finds.push({ id: 'k-amber', hex: at(snout), at: snout, chamber: 'k' });
  return { board, chambers, chamberOf: owners, mouth: at(entry), finds, pollen, outline,
    sealed: withGround(board, lock.map(h => [h, 'thicket'] as const)) };
}
