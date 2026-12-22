import { makeBoard, terrainCode, TERRAIN_IDS, Board } from '../board/board';
import { TERRAIN, type TerrainId } from '../board/terrain';
import { rectangleHexes } from '../fight/state';
import { hexDistance } from '../hex/hex';
import { createRng, type Rng } from '../rng';
import { ECON, type SpotId } from './data';

// The economy sandbox's overland: one hex map the size of 4 by 4 regions, with home in the bottom left corner. The
// ground is a placeholder made from the tables below and always comes out the same; which giant lies where is drawn anew
// for each game (economy.ts). Between two regions runs a ridge or a water two hexes thick, which is either open in the
// middle, closed, or has a corpse lying in it that lets the squad through once it is cleared.
// Hexes are handled by their number on the board: row * WORLD_SIZE + column.

export const REGION_SIZE = 13;
export const GRID = 4;
export const WORLD_SIZE = REGION_SIZE * GRID;
const GROUND_SEED = 1222;

type Ground = 'meadow' | 'wood' | 'wet' | 'rock';

interface RegionSpec {
  name: string;
  ground: Ground;
  spots: SpotId[];
  /** Corpses lying in the open, on top of any in its ridges. */
  corpses: number;
}

/** By column, then by row counted up from home's. */
const REGION_SPECS: RegionSpec[][] = [
  [
    { name: 'Home valley', ground: 'meadow', spots: ['garden', 'thicket', 'quarry', 'stream', 'orchard'], corpses: 0 },
    { name: 'Fern rise', ground: 'wood', spots: ['thicket', 'quarry', 'stream'], corpses: 1 },
    { name: 'High moor', ground: 'wet', spots: ['reeds', 'stream', 'ruins', 'quarry'], corpses: 1 },
    { name: 'Cloud shelf', ground: 'rock', spots: ['quarry', 'thicket', 'ruins'], corpses: 0 },
  ],
  [
    { name: 'Long meadow', ground: 'meadow', spots: ['orchard', 'reeds', 'thicket', 'ruins'], corpses: 0 },
    { name: 'Stone steps', ground: 'rock', spots: ['quarry', 'thicket', 'ruins', 'stream'], corpses: 0 },
    { name: 'Hollow woods', ground: 'wood', spots: ['thicket', 'orchard', 'reeds', 'ruins'], corpses: 1 },
    { name: 'Grey terraces', ground: 'rock', spots: ['quarry', 'orchard', 'stream', 'ruins'], corpses: 1 },
  ],
  [
    { name: 'Reed marsh', ground: 'wet', spots: ['reeds', 'stream', 'ruins'], corpses: 1 },
    { name: 'Old orchards', ground: 'meadow', spots: ['orchard', 'orchard', 'thicket', 'stream'], corpses: 0 },
    { name: 'Windy downs', ground: 'meadow', spots: ['orchard', 'reeds', 'quarry'], corpses: 0 },
    { name: 'Silent grove', ground: 'wood', spots: ['thicket', 'reeds', 'orchard'], corpses: 0 },
  ],
  [
    { name: 'Lake country', ground: 'wet', spots: ['stream', 'reeds', 'orchard', 'ruins'], corpses: 1 },
    { name: 'Black pines', ground: 'wood', spots: ['thicket', 'thicket', 'quarry'], corpses: 1 },
    { name: 'Drowned fields', ground: 'wet', spots: ['stream', 'reeds', 'ruins', 'orchard'], corpses: 1 },
    { name: "World's edge", ground: 'rock', spots: ['ruins', 'quarry', 'stream'], corpses: 2 },
  ],
];

type Crossing = 'open' | 'pass' | 'shut';
type Wall = 'stone' | 'pool';
type Border = [Crossing, Wall];

/** EAST[x][y]: between region (x, y) and (x + 1, y). */
const EAST: Border[][] = [
  [['open', 'stone'], ['shut', 'stone'], ['open', 'pool'], ['pass', 'stone']],
  [['pass', 'stone'], ['open', 'stone'], ['shut', 'pool'], ['open', 'stone']],
  [['open', 'pool'], ['pass', 'stone'], ['open', 'pool'], ['pass', 'stone']],
];
/** NORTH[x][y]: between region (x, y) and (x, y + 1). */
const NORTH: Border[][] = [
  [['pass', 'stone'], ['open', 'stone'], ['shut', 'stone']],
  [['pass', 'stone'], ['pass', 'stone'], ['open', 'stone']],
  [['shut', 'pool'], ['open', 'pool'], ['pass', 'stone']],
  [['open', 'pool'], ['shut', 'stone'], ['open', 'pool']],
];

export interface Place {
  /** Its place in WORLD.places. */
  id: number;
  at: number;
  region: number;
  /** An ordinary place's kind. A corpse has none: which giant it is changes from game to game. */
  spot?: SpotId;
  /** A corpse's place in the draw, nearest home first. */
  corpse?: number;
  danger: number;
  /** A corpse lying in a ridge: the way through once it is cleared. */
  pass?: boolean;
}

export interface EconWorld {
  board: Board;
  camp: number;
  /** Region of every hex: x * GRID + y. */
  regionOf: Uint8Array;
  regions: { name: string; x: number; y: number }[];
  places: Place[];
  /** The place on a hex, or -1. */
  placeAt: Int16Array;
}

const at = (c: number, w: number) => w * WORLD_SIZE + c;

/** A border's sideways drift, a step at a time, held still round its middle so that a gap or a corpse sits in a straight piece. */
function drift(rng: Rng, middles: number[]): number[] {
  const out: number[] = [];
  let v = 0;
  for (let i = 0; i < WORLD_SIZE; i++) {
    const held = middles.some((m) => Math.abs(i - m) <= 4);
    if (!held && rng() < 0.5) v = Math.max(-1, Math.min(1, v + (rng() < 0.5 ? -1 : 1)));
    out.push(v);
  }
  return out;
}

function pickGround(kind: Ground, rng: Rng): TerrainId {
  const r = rng();
  const mix: Record<Ground, [TerrainId, number][]> = {
    meadow: [['fern', 0.45], ['moss', 0.3], ['pool', 0.1], ['stone', 0.15]],
    wood: [['fern', 0.7], ['moss', 0.2], ['stone', 0.1]],
    wet: [['moss', 0.45], ['pool', 0.35], ['fern', 0.2]],
    rock: [['stone', 0.4], ['moss', 0.35], ['fern', 0.25]],
  };
  let sum = 0;
  for (const [id, share] of mix[kind]) if (r < (sum += share)) return id;
  return 'fern';
}

export function buildWorld(seed = GROUND_SEED): EconWorld {
  const rng = createRng(seed);
  const hexes = rectangleHexes(WORLD_SIZE, WORLD_SIZE);
  const { layout } = makeBoard(hexes.map((hex) => ({ hex, terrain: 'meadow' })));
  const ground: TerrainId[] = hexes.map(() => 'meadow');
  const wall = new Uint8Array(hexes.length);
  const regionOf = new Uint8Array(hexes.length);
  const near = (i: number) => Array.from(layout.neighbors.slice(i * 6, i * 6 + 6)).filter((n) => n >= 0);
  const dist = (a: number, b: number) => hexDistance(hexes[a], hexes[b]);
  /** The middle of region (x, y): column and row. */
  const midC = (x: number) => x * REGION_SIZE + 6;
  const midW = (y: number) => (GRID - 1 - y) * REGION_SIZE + 6;
  const mids = [0, 1, 2, 3];

  // Borders: lineX[x][w] is the first column past the border east of region x, lineY[y][c] the first row below the one north of region y.
  const lineX = [0, 1, 2].map((x) => drift(rng, mids.map(midW)).map((d) => (x + 1) * REGION_SIZE + d));
  const lineY = [0, 1, 2].map((y) => drift(rng, mids.map(midC)).map((d) => (GRID - 1 - y) * REGION_SIZE + d));
  for (let w = 0; w < WORLD_SIZE; w++) {
    for (let c = 0; c < WORLD_SIZE; c++) {
      const x = lineX.filter((l) => c >= l[w]).length;
      const y = lineY.filter((l) => w < l[c]).length;
      regionOf[at(c, w)] = x * GRID + y;
    }
  }
  const gates: { i: number; regions: [number, number] }[] = [];
  const places: Place[] = [];
  const dangerOf = (region: number) => ECON.danger[Math.floor(region / GRID) + (region % GRID)];
  const setWall = (i: number, w: Wall) => {
    wall[i] = 1;
    ground[i] = w;
  };
  const open = (i: number) => {
    wall[i] = 0;
    ground[i] = 'meadow';
  };
  for (let x = 0; x < GRID - 1; x++) for (let y = 0; y < GRID; y++) {
    const w = EAST[x][y][1];
    for (let row = 0; row < WORLD_SIZE; row++) for (const c of [lineX[x][row] - 1, lineX[x][row]]) if (regionOf[at(c, row)] % GRID === y) setWall(at(c, row), w);
  }
  for (let x = 0; x < GRID; x++) for (let y = 0; y < GRID - 1; y++) {
    const w = NORTH[x][y][1];
    for (let c = 0; c < WORLD_SIZE; c++) for (const row of [lineY[y][c] - 1, lineY[y][c]]) if (Math.floor(regionOf[at(c, row)] / GRID) === x) setWall(at(c, row), w);
  }
  // The ways across. The corpse lies on the side nearer home, with one hex of tunnel behind it.
  const cross = (kind: Crossing, inner: (k: number) => number, outer: (k: number) => number, a: number, b: number) => {
    if (kind === 'shut') return;
    if (kind === 'open') for (const k of [-3, -2, -1, 1, 2, 3]) [inner(k), outer(k)].forEach(open);
    [inner(0), outer(0)].forEach(open);
    if (kind === 'pass') places.push({ id: 0, at: inner(0), region: a, danger: dangerOf(a), pass: true, corpse: 0 });
    gates.push({ i: inner(0), regions: [a, a] }, { i: outer(0), regions: [b, b] });
  };
  for (let x = 0; x < GRID - 1; x++) for (let y = 0; y < GRID; y++) {
    const l = lineX[x][midW(y)];
    cross(EAST[x][y][0], (k) => at(l - 1, midW(y) + k), (k) => at(l, midW(y) + k), x * GRID + y, (x + 1) * GRID + y);
  }
  for (let x = 0; x < GRID; x++) for (let y = 0; y < GRID - 1; y++) {
    const l = lineY[y][midC(x)];
    cross(NORTH[x][y][0], (k) => at(midC(x) + k, l), (k) => at(midC(x) + k, l - 1), x * GRID + y, x * GRID + y + 1);
  }

  // Patches of ground, then places spread well apart, then a way between everything in a region.
  const camp = at(5, 46);
  for (let x = 0; x < GRID; x++) for (let y = 0; y < GRID; y++) {
    const region = x * GRID + y;
    const spec = REGION_SPECS[x][y];
    const mine = hexes.map((_, i) => i).filter((i) => regionOf[i] === region && !wall[i]);
    const crossings = gates.filter((g) => g.regions[0] === region).map((g) => g.i);
    for (let n = 0; n < 13; n++) {
      const center = mine[Math.floor(rng() * mine.length)];
      const kind = pickGround(spec.ground, rng);
      const reach = TERRAIN[kind].blocksMove ? 1 : 2;
      for (const i of mine) if (dist(i, center) <= reach && rng() < 0.7) ground[i] = kind;
    }
    const taken = [...crossings, ...(region === 0 ? [camp] : [])];
    const inner = mine.filter((i) => near(i).length === 6 && near(i).every((n) => !wall[n]));
    const spots: (SpotId | 'corpse')[] = [...spec.spots, ...Array<'corpse'>(spec.corpses).fill('corpse')];
    for (const spot of spots) {
      // The garden is close to camp. Everything else goes where it is farthest from the rest, out of a few tries.
      const wanted = spot === 'garden' ? inner.filter((i) => dist(i, camp) === 3) : inner;
      let best = wanted[0];
      let far = -1;
      for (let n = 0; n < 24; n++) {
        const i = wanted[Math.floor(rng() * wanted.length)];
        const d = Math.min(...taken.map((t) => dist(t, i)));
        if (d > far) [best, far] = [i, d];
      }
      taken.push(best);
      places.push(spot === 'corpse' ? { id: 0, at: best, region, danger: dangerOf(region), corpse: 0 } : { id: 0, at: best, region, danger: 0, spot });
    }
    // Join every crossing and place to the first by the shortest walk inside the region, clearing what is in the way.
    const from = new Map<number, number>([[taken[0], -1]]);
    for (const i of from.keys()) for (const n of near(i)) if (!from.has(n) && regionOf[n] === region && !wall[n]) from.set(n, i);
    for (const t of taken) for (let i = t; i >= 0; i = from.get(i)!) if (TERRAIN[ground[i]].blocksMove) ground[i] = 'meadow';
  }

  places.sort((a, b) => a.danger - b.danger || a.region - b.region || a.at - b.at);
  let corpses = 0;
  const placeAt = new Int16Array(hexes.length).fill(-1);
  places.forEach((p, id) => {
    p.id = id;
    if (p.corpse !== undefined) p.corpse = corpses++;
    placeAt[p.at] = id;
    ground[p.at] = 'moss';
  });
  ground[camp] = 'meadow';
  const regions = REGION_SPECS.flatMap((column, x) => column.map((r, y) => ({ name: r.name, x, y })));
  return { board: new Board(layout, Uint8Array.from(ground, terrainCode)), camp, regionOf, regions, places, placeAt };
}

export const WORLD: EconWorld = buildWorld();
export const CORPSES = WORLD.places.filter((p) => p.corpse !== undefined);

/** 1 where the ground itself can be walked. */
export const OPEN = Uint8Array.from(WORLD.board.terrain, (code) => (TERRAIN[TERRAIN_IDS[code]].blocksMove ? 0 : 1));
export const hexOf = (i: number) => WORLD.board.layout.hexes[i];
/** The six neighbors of a hex, -1 off the map. */
export const nearOf = (i: number) => WORLD.board.layout.neighbors.subarray(i * 6, i * 6 + 6);
