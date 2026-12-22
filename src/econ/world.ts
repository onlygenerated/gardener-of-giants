import { makeBoard, terrainCode, TERRAIN_IDS, Board } from '../board/board';
import { TERRAIN, type TerrainId } from '../board/terrain';
import { rectangleHexes } from '../fight/state';
import { hexDistance } from '../hex/hex';
import { createRng, type Rng } from '../rng';
import { ECON, type SpotId } from './data';

// The economy sandbox's overland: one hex map the size of 4 by 4 regions, drawn from the game's seed. Home is in one of
// the corners and the outer edge is closed all the way round. Between two regions runs a ridge or a water two hexes
// thick, which has an open gap, is closed, or has a corpse lying in it that lets the squad through once it is cleared.
// Hexes are handled by their number on the board: row * WORLD_SIZE + column.

export const REGION_SIZE = 13;
export const GRID = 4;
export const WORLD_SIZE = REGION_SIZE * GRID;

type Ground = 'meadow' | 'wood' | 'wet' | 'rock';

/** What a kind of land is called, and the ordinary places found in it, the commoner ones listed more than once. */
const LANDS: Record<Ground, { names: string[]; spots: SpotId[] }> = {
  meadow: { names: ['Long meadow', 'Old orchards', 'Windy downs', 'Bee pastures', 'Sunny slopes'], spots: ['orchard', 'orchard', 'reeds', 'thicket', 'stream', 'quarry', 'ruins'] },
  wood: { names: ['Fern rise', 'Hollow woods', 'Silent grove', 'Black pines', 'Tangle wood'], spots: ['thicket', 'thicket', 'orchard', 'reeds', 'stream', 'quarry', 'ruins'] },
  wet: { names: ['High moor', 'Reed marsh', 'Lake country', 'Drowned fields', 'Mist fen'], spots: ['reeds', 'reeds', 'stream', 'stream', 'orchard', 'thicket', 'ruins'] },
  rock: { names: ['Cloud shelf', 'Stone steps', 'Grey terraces', 'Broken hills', 'Goat crags'], spots: ['quarry', 'quarry', 'thicket', 'ruins', 'stream', 'orchard'] },
};
/** Home has one of everything the first buildings need. */
const HOME_SPOTS: SpotId[] = ['garden', 'thicket', 'quarry', 'stream', 'orchard'];

type Crossing = 'open' | 'pass' | 'shut';
type Wall = 'stone' | 'pool';

/** The border between region a and its neighbor b, to the east of it or to the north. */
export interface Border {
  a: number;
  b: number;
  east: boolean;
  kind: Crossing;
  wall: Wall;
  /** Where along the border the way across is, from the middle, and how many hexes an open gap spreads to each side. */
  shift: number;
  spread: number;
}

/** Bounds on how many regions can be walked to before any corpse is cleared, home included. */
const FREE_REGIONS = [3, 8] as const;
/** Fewest hexes between two places, so none are crowded together. */
const PLACE_GAP = 3;
/** Most steps from camp to a place in the home region, so the first small pack gets to all of them, and to its corpse. */
const HOME_WALK = 9;
const HOME_CORPSE_WALK = 12;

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
  /** Region of every hex: x * GRID + y, with x counted from the left and y from the bottom. */
  regionOf: Uint8Array;
  home: number;
  regions: { name: string; x: number; y: number }[];
  places: Place[];
  borders: Border[];
  /** The places that are corpses, in the order of the draw. */
  corpses: Place[];
  /** The place on a hex, or -1. */
  placeAt: Int16Array;
  /** 1 where the ground itself can be walked. */
  open: Uint8Array;
}

const HEXES = rectangleHexes(WORLD_SIZE, WORLD_SIZE);
/** Every world has the same hexes, only the ground differs. */
export const LAYOUT = makeBoard(HEXES.map((hex) => ({ hex, terrain: 'meadow' }))).layout;
export const hexOf = (i: number) => HEXES[i];
/** The six neighbors of a hex, -1 off the map. */
export const nearOf = (i: number) => LAYOUT.neighbors.subarray(i * 6, i * 6 + 6);

const at = (c: number, w: number) => w * WORLD_SIZE + c;
const roll = (rng: Rng, n: number) => Math.floor(rng() * n);
function shuffle<T>(rng: Rng, list: readonly T[]): T[] {
  const from = [...list];
  return list.map(() => from.splice(roll(rng, from.length), 1)[0]);
}

/** A line's sideways drift, a step at a time, held still round the ways across so that each sits in a straight piece. */
function drift(rng: Rng, least: number, most: number, held: number[]): number[] {
  const out: number[] = [];
  let v = Math.round((least + most) / 2);
  for (let i = 0; i < WORLD_SIZE; i++) {
    if (!held.some((m) => Math.abs(i - m) <= 4) && rng() < 0.5) v = Math.max(least, Math.min(most, v + (rng() < 0.5 ? -1 : 1)));
    out.push(v);
  }
  return out;
}

/**
 * Deals out the borders until they make a good game: home has one open way out and one corpse in the way, every region
 * can be got to, no region holds more than two corpses, and some of the land can only be reached through a corpse.
 */
function dealBorders(rng: Rng, home: number, away: (region: number) => number): Border[] {
  for (;;) {
    const borders: Border[] = [];
    for (let x = 0; x < GRID; x++) for (let y = 0; y < GRID; y++) for (const east of [true, false]) {
      if ((east ? x : y) === GRID - 1) continue;
      const r = rng();
      const spread = 1 + roll(rng, 3);
      const kind = r < 0.4 ? 'open' : r < 0.75 ? 'pass' : 'shut';
      const slack = kind === 'open' ? Math.min(2, 3 - spread) : 2;
      borders.push({
        a: x * GRID + y, b: east ? (x + 1) * GRID + y : x * GRID + y + 1, east, kind, spread, shift: roll(rng, slack * 2 + 1) - slack, wall: rng() < 0.7 ? 'stone' : 'pool',
      });
    }
    const out = borders.filter((b) => b.a === home || b.b === home).map((b) => b.kind).sort();
    if (out[0] !== 'open' || out[1] !== 'pass') continue;
    const walk = (kinds: Crossing[]) => {
      const met = new Set([home]);
      for (const r of met) for (const b of borders) if (kinds.includes(b.kind) && (b.a === r || b.b === r)) met.add(b.a === r ? b.b : b.a);
      return met.size;
    };
    const free = walk(['open']);
    if (free < FREE_REGIONS[0] || free > FREE_REGIONS[1] || walk(['open', 'pass']) < GRID * GRID) continue;
    const held = Array<number>(GRID * GRID).fill(0);
    for (const b of borders) if (b.kind === 'pass') held[away(b.a) < away(b.b) ? b.a : b.b]++;
    if (held.every((n) => n <= 2)) return borders;
  }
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

/** One try at a world, or null when places came out too close together, or home's too far from camp. */
function tryWorld(rng: Rng): EconWorld | null {
  const home = roll(rng, 2) * (GRID - 1) * GRID + roll(rng, 2) * (GRID - 1);
  const [homeX, homeY] = [Math.floor(home / GRID), home % GRID];
  const away = (region: number) => Math.abs(Math.floor(region / GRID) - homeX) + Math.abs((region % GRID) - homeY);
  const dangerOf = (region: number) => ECON.danger[away(region)];
  const borders = dealBorders(rng, home, away);

  // The kinds of land are dealt four at a time, so a world has some of each.
  const kinds = Object.keys(LANDS) as Ground[];
  const deck = [0, 1, 2, 3].flatMap(() => shuffle(rng, kinds));
  const names = Object.fromEntries(kinds.map((k) => [k, shuffle(rng, LANDS[k].names)])) as Record<Ground, string[]>;
  const regions = deck.map((kind, region) => {
    const passes = borders.filter((b) => b.kind === 'pass' && (away(b.a) < away(b.b) ? b.a : b.b) === region).length;
    const last = away(region) === 2 * (GRID - 1);
    const land: Ground = region === home ? 'meadow' : last ? 'rock' : kind;
    const more = last ? 2 : passes === 0 ? (rng() < 0.25 ? 2 : 1) : passes === 1 && region !== home && rng() < 0.3 ? 1 : 0;
    return {
      name: region === home ? 'Home valley' : last ? "World's edge" : names[kind].pop()!,
      x: Math.floor(region / GRID),
      y: region % GRID,
      land,
      spots: region === home ? HOME_SPOTS : shuffle(rng, LANDS[land].spots).slice(0, 3 + roll(rng, 3)),
      /** Corpses lying in the open, on top of any in its ridges. */
      corpses: more,
    };
  });

  const ground: TerrainId[] = HEXES.map(() => 'meadow');
  const wall = new Uint8Array(HEXES.length);
  const regionOf = new Uint8Array(HEXES.length);
  const near = (i: number) => Array.from(nearOf(i)).filter((n) => n >= 0);
  const dist = (a: number, b: number) => hexDistance(HEXES[a], HEXES[b]);
  /** The middle of region (x, y): column and row. */
  const midC = (x: number) => x * REGION_SIZE + 6;
  const midW = (y: number) => (GRID - 1 - y) * REGION_SIZE + 6;
  /** Where a border's way across is: a row for one to the east, a column for one to the north. */
  const wayAt = (b: Border) => (b.east ? midW(b.a % GRID) : midC(Math.floor(b.a / GRID))) + b.shift;

  // lineX[x][w] is the first column past the border east of column x of regions, lineY[y][c] the first row below the one north of row y.
  const ways = (east: boolean, n: number) => borders.filter((b) => b.east === east && (east ? Math.floor(b.a / GRID) : b.a % GRID) === n).map(wayAt);
  const lineX = [0, 1, 2].map((x) => drift(rng, -2, 2, ways(true, x)).map((d) => (x + 1) * REGION_SIZE + d));
  const lineY = [0, 1, 2].map((y) => drift(rng, -2, 2, ways(false, y)).map((d) => (GRID - 1 - y) * REGION_SIZE + d));
  for (let w = 0; w < WORLD_SIZE; w++) {
    for (let c = 0; c < WORLD_SIZE; c++) {
      const x = lineX.filter((l) => c >= l[w]).length;
      const y = lineY.filter((l) => w < l[c]).length;
      regionOf[at(c, w)] = x * GRID + y;
    }
  }
  const setWall = (i: number, w: Wall) => {
    wall[i] = 1;
    ground[i] = w;
  };
  const open = (i: number) => {
    wall[i] = 0;
    ground[i] = 'meadow';
  };
  // The outer edge, one or two hexes thick: water along wet land, rock along the rest.
  const rim = [0, 1, 2, 3].map(() => drift(rng, 1, 2, []));
  for (let w = 0; w < WORLD_SIZE; w++) for (let c = 0; c < WORLD_SIZE; c++) {
    const last = WORLD_SIZE - 1;
    if (c < rim[0][w] || last - c < rim[1][w] || w < rim[2][c] || last - w < rim[3][c]) setWall(at(c, w), regions[regionOf[at(c, w)]].land === 'wet' ? 'pool' : 'stone');
  }
  const places: Place[] = [];
  const gates: { i: number; region: number }[] = [];
  for (const b of borders) {
    const line = b.east ? lineX[Math.floor(b.a / GRID)] : lineY[b.a % GRID];
    const own = b.east ? b.a % GRID : Math.floor(b.a / GRID);
    for (let n = 0; n < WORLD_SIZE; n++) for (const across of [line[n] - 1, line[n]]) {
      const i = b.east ? at(across, n) : at(n, across);
      if ((b.east ? regionOf[i] % GRID : Math.floor(regionOf[i] / GRID)) === own) setWall(i, b.wall);
    }
  }
  // The ways across. The corpse lies on the side nearer home, with one hex of tunnel behind it.
  for (const b of borders) {
    if (b.kind === 'shut') continue;
    const mid = wayAt(b);
    const l = (b.east ? lineX[Math.floor(b.a / GRID)] : lineY[b.a % GRID])[mid];
    const inA = (k: number) => (b.east ? at(l - 1, mid + k) : at(mid + k, l));
    const inB = (k: number) => (b.east ? at(l, mid + k) : at(mid + k, l - 1));
    const wide = b.kind === 'open' ? b.spread : 0;
    for (let k = -wide; k <= wide; k++) [inA(k), inB(k)].forEach(open);
    gates.push({ i: inA(0), region: b.a }, { i: inB(0), region: b.b });
    if (b.kind === 'pass') {
      const nearer = away(b.a) < away(b.b);
      const region = nearer ? b.a : b.b;
      places.push({ id: 0, at: nearer ? inA(0) : inB(0), region, danger: dangerOf(region), pass: true, corpse: 0 });
    }
  }

  // Patches of ground, then places spread well apart, then a way between everything in a region.
  let camp = -1;
  for (let region = 0; region < regions.length; region++) {
    const spec = regions[region];
    const mine = HEXES.map((_, i) => i).filter((i) => regionOf[i] === region && !wall[i]);
    const taken = gates.filter((g) => g.region === region).map((g) => g.i);
    for (let n = 0; n < 13; n++) {
      const center = mine[roll(rng, mine.length)];
      const kind = pickGround(spec.land, rng);
      const reach = TERRAIN[kind].blocksMove ? 1 : 2;
      for (const i of mine) if (dist(i, center) <= reach && rng() < 0.7) ground[i] = kind;
    }
    const inner = mine.filter((i) => near(i).every((n) => !wall[n]));
    const middle = at(midC(spec.x), midW(spec.y));
    /** Where it is farthest from everything else in the region, out of a few tries. */
    const spread = (wanted: number[]) => {
      let best = -1;
      let far = -1;
      for (let n = 0; n < 24 && wanted.length; n++) {
        const i = wanted[roll(rng, wanted.length)];
        const d = Math.min(...taken.map((t) => dist(t, i)));
        if (d > far) [best, far] = [i, d];
      }
      if (far < PLACE_GAP) return -1;
      taken.push(best);
      return best;
    };
    if (region === home && (camp = spread(inner.filter((i) => dist(i, middle) <= 3))) < 0) return null;
    for (const spot of [...spec.spots, ...Array<'corpse'>(spec.corpses).fill('corpse')]) {
      const i = spread(spot === 'garden' ? inner.filter((n) => dist(n, camp) === 3) : inner);
      if (i < 0) return null;
      places.push(spot === 'corpse' ? { id: 0, at: i, region, danger: dangerOf(region), corpse: 0 } : { id: 0, at: i, region, danger: 0, spot });
    }
    // Join every crossing and place to the first by the shortest walk inside the region, clearing what is in the way.
    const from = new Map<number, number>([[taken[0], -1]]);
    for (const i of from.keys()) for (const n of near(i)) if (!from.has(n) && regionOf[n] === region && !wall[n]) from.set(n, i);
    if (taken.some((t) => !from.has(t))) return null;
    for (const t of taken) for (let i = t; i >= 0; i = from.get(i)!) if (TERRAIN[ground[i]].blocksMove) ground[i] = 'meadow';
  }

  places.sort((a, b) => a.danger - b.danger || a.region - b.region || a.at - b.at);
  const corpses = places.filter((p) => p.corpse !== undefined);
  corpses.forEach((p, n) => (p.corpse = n));
  const placeAt = new Int16Array(HEXES.length).fill(-1);
  places.forEach((p, id) => {
    p.id = id;
    placeAt[p.at] = id;
    ground[p.at] = 'moss';
  });
  ground[camp] = 'meadow';
  const board = new Board(LAYOUT, Uint8Array.from(ground, terrainCode));
  const walkable = Uint8Array.from(board.terrain, (code) => (TERRAIN[TERRAIN_IDS[code]].blocksMove ? 0 : 1));
  const steps = new Map<number, number>([[camp, 0]]);
  for (const [i, d] of steps) for (const n of near(i)) if (walkable[n] && regionOf[n] === home && !steps.has(n)) steps.set(n, d + 1);
  if (places.some((p) => p.region === home && steps.get(p.at)! > (p.spot ? HOME_WALK : HOME_CORPSE_WALK))) return null;
  return { board, camp, regionOf, home, regions, borders, places, corpses, placeAt, open: walkable };
}

const worlds = new Map<number, EconWorld>();
/** The world of a game: always the same one for a seed. */
export function worldOf(seed: number): EconWorld {
  let world = worlds.get(seed) ?? null;
  if (!world) {
    const rng = createRng(seed);
    while (!world) world = tryWorld(rng);
    worlds.set(seed, world);
  }
  return world;
}
