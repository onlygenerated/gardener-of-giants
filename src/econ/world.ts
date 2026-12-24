import { makeBoard, terrainCode, TERRAIN_IDS, Board } from '../board/board';
import { TERRAIN, type TerrainId } from '../board/terrain';
import { rectangleHexes } from '../fight/state';
import { hexDistance } from '../hex/hex';
import { createRng, type Rng } from '../rng';
import { ECON, SIZES, type SpotId } from './data';

// The economy sandbox's overland: one big hex map, drawn from the game's seed. Camp is near one of the corners and the
// outer edge is closed all the way round. Ridges and waters wander across the land. Some have a gap, and in some a
// corpse lies across the only way through. What the game knows about a place is how far it is from the first camp, in
// steps, and that decides how dangerous it is and how big it tends to be.
// Hexes are handled by their number on the board: row * WORLD_SIZE + column.

export const WORLD_SIZE = 52;

type Land = 'meadow' | 'wood' | 'wet' | 'rock';

/** The ordinary places found in each kind of land, the commoner ones listed more than once. */
const FOUND_IN: Record<Land, SpotId[]> = {
  meadow: ['orchard', 'orchard', 'reeds', 'thicket', 'stream', 'quarry', 'ruins'],
  wood: ['thicket', 'thicket', 'orchard', 'reeds', 'stream', 'quarry', 'ruins'],
  wet: ['reeds', 'reeds', 'stream', 'stream', 'orchard', 'thicket', 'ruins'],
  rock: ['quarry', 'quarry', 'thicket', 'ruins', 'stream', 'orchard'],
};
/** What the first buildings need, always close to camp. */
const NEAR_CAMP: SpotId[] = ['garden', 'thicket', 'quarry', 'stream', 'orchard'];

/** The drawing's own numbers. Lengths are in hexes. */
const DRAW = {
  /** How far camp is from its two edges of the map: this much, plus up to `campRoom`. */
  campIn: 7,
  campRoom: 4,
  /** Stretches of land between the ridges: how far apart their middles are, and how much their borders wander. */
  apart: 10,
  wander: 3.5,
  /** Shares of the borders that are open, have a corpse in the way, or are closed. */
  open: 0.42,
  pass: 0.36,
  /** Share of the open borders with no ridge at all, only one kind of land running into the next. */
  smooth: 0.4,
  /** How much of the land can be walked to before any corpse is cleared. */
  free: [0.2, 0.55],
  /** Ordinary places and corpses on the whole map. */
  places: [58, 66],
  corpses: [20, 24],
  /** Fewest hexes between two places, and between two corpses. */
  placeGap: 3,
  corpseGap: 6,
  /** Fewest hexes from camp to a corpse. */
  corpseAway: 5,
  /** Most steps from camp to the places of NEAR_CAMP, and to the nearest corpse. Both are inside the first scouted ring. */
  nearCamp: 9,
  nearCorpse: 10,
};

export interface Place {
  /** Its place in WORLD.places, nearest camp first. */
  id: number;
  at: number;
  /** An ordinary place's kind. A corpse has none: which giant it is changes from game to game. */
  spot?: SpotId;
  /** An ordinary place's size, as a number in SIZES. */
  size: number;
  /** A corpse's place in the draw, nearest camp first. */
  corpse?: number;
  /** Steps from the first camp once every corpse on the way is cleared. */
  far: number;
  danger: number;
  /** For a corpse lying across a ridge: the hex on its other side. It can only be stepped to once the corpse is cleared. */
  beyond?: number;
}

export interface EconWorld {
  board: Board;
  camp: number;
  places: Place[];
  /** The places that are corpses, in the order of the draw. */
  corpses: Place[];
  /** The place on a hex, or -1. */
  placeAt: Int16Array;
  /** 1 where the ground itself can be walked. */
  open: Uint8Array;
  /** Steps from the first camp to every hex once every corpse is cleared, or -1. */
  far: Int16Array;
}

const HEXES = rectangleHexes(WORLD_SIZE, WORLD_SIZE);
/** Every world has the same hexes, only the ground differs. */
export const LAYOUT = makeBoard(HEXES.map((hex) => ({ hex, terrain: 'meadow' }))).layout;
export const hexOf = (i: number) => HEXES[i];
/** The six neighbors of a hex, -1 off the map. */
export const nearOf = (i: number) => LAYOUT.neighbors.subarray(i * 6, i * 6 + 6);
const NEAR = HEXES.map((_, i) => Array.from(nearOf(i)).filter((n) => n >= 0));
const near = (i: number) => NEAR[i];
const dist = (a: number, b: number) => hexDistance(HEXES[a], HEXES[b]);
/** Every hex within some steps of one, as the crow flies. */
function disc(from: number, reach: number): number[] {
  const met = new Set([from]);
  let ring = [from];
  for (let d = 0; d < reach; d++) ring = ring.flatMap(near).filter((n) => !met.has(n) && met.add(n));
  return [...met];
}
const colOf = (i: number) => i % WORLD_SIZE;
const rowOf = (i: number) => Math.floor(i / WORLD_SIZE);

/** Where a hex is on the page, in hex heights: x to the right, y down. */
export const spotOnPage = (i: number) => ({ x: colOf(i) * 0.866, y: rowOf(i) + (colOf(i) % 2) / 2 });

const roll = (rng: Rng, n: number) => Math.floor(rng() * n);
const between = (rng: Rng, [least, most]: number[]) => least + roll(rng, most - least + 1);
const pick = <T>(rng: Rng, list: readonly T[]): T => list[roll(rng, list.length)];

/** A smooth random field from -1 to 1, changing over about `scale` hexes. */
function field(rng: Rng, scale: number): (x: number, y: number) => number {
  const n = Math.ceil(WORLD_SIZE / scale) + 2;
  const at = Array.from({ length: n * n }, () => rng() * 2 - 1);
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [c, r] = [Math.floor(x / scale), Math.floor(y / scale)];
    const [u, v] = [ease(x / scale - c), ease(y / scale - r)];
    const mix = (row: number) => at[row * n + c] * (1 - u) + at[row * n + c + 1] * u;
    return mix(r) * (1 - v) + mix(r + 1) * v;
  };
}

function pickGround(land: Land, rng: Rng): TerrainId {
  const r = rng();
  const mix: Record<Land, [TerrainId, number][]> = {
    meadow: [['fern', 0.45], ['moss', 0.3], ['pool', 0.1], ['stone', 0.15]],
    wood: [['fern', 0.7], ['moss', 0.2], ['stone', 0.1]],
    wet: [['moss', 0.45], ['pool', 0.35], ['fern', 0.2]],
    rock: [['stone', 0.4], ['moss', 0.35], ['fern', 0.25]],
  };
  let sum = 0;
  for (const [id, share] of mix[land]) if (r < (sum += share)) return id;
  return 'fern';
}

/**
 * A walk outward from a hex over the open ones. Ground beyond a `gate` waits until everything else is reached, so
 * whatever can be got to without crossing a gate is got to that way. `free` counts what comes before the first gate.
 */
function flood(from: number, open: (i: number) => boolean, gate: (i: number) => boolean): { order: number[]; back: Map<number, number>; free: number } {
  const back = new Map([[from, -1]]);
  const order: number[] = [];
  const waiting: number[] = [];
  let queue = [from];
  let free = 0;
  while (queue.length) {
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      order.push(i);
      if (gate(i) && !waiting.includes(i)) {
        waiting.push(i);
        continue;
      }
      for (const n of near(i)) if (!back.has(n) && open(n)) queue.push((back.set(n, i), n));
    }
    free ||= order.length;
    queue = [];
    for (const i of waiting.splice(0)) for (const n of near(i)) if (!back.has(n) && open(n)) queue.push((back.set(n, i), n));
  }
  return { order, back, free };
}

/** One try at a world, or null when it would not make a good game: land cut off, too much or too little of it free, or nothing much near camp. */
function tryWorld(rng: Rng): EconWorld | null {
  const all = HEXES.map((_, i) => i);
  const edge = (c: number, low: boolean) => (low ? c : WORLD_SIZE - 1 - c);
  const [left, top] = [rng() < 0.5, rng() < 0.5];
  const camp = edge(DRAW.campIn + roll(rng, DRAW.campRoom + 1), top) * WORLD_SIZE + edge(DRAW.campIn + roll(rng, DRAW.campRoom + 1), left);

  // Stretches of land: each hex belongs to the nearest of some scattered middles, measured from a spot nudged by two
  // smooth fields so the borders wander.
  const middles = [camp];
  for (let n = 0; n < 400; n++) {
    const i = roll(rng, all.length);
    if (middles.every((m) => dist(m, i) >= DRAW.apart)) middles.push(i);
  }
  const lands = middles.map((_, n): Land => (n === 0 ? 'meadow' : pick(rng, ['meadow', 'wood', 'wet', 'rock'])));
  const [dx, dy] = [field(rng, 7), field(rng, 7)];
  const pages = middles.map(spotOnPage);
  const own = Uint8Array.from(all, (i) => {
    const p = spotOnPage(i);
    const [x, y] = [p.x + dx(colOf(i), rowOf(i)) * DRAW.wander, p.y + dy(colOf(i), rowOf(i)) * DRAW.wander];
    return pages.reduce((best, m, n) => ((m.x - x) ** 2 + (m.y - y) ** 2 < (pages[best].x - x) ** 2 + (pages[best].y - y) ** 2 ? n : best), 0);
  });

  const ground: TerrainId[] = all.map(() => 'meadow');
  const wall = new Uint8Array(all.length);
  const setWall = (i: number, kind: TerrainId) => {
    wall[i] = 1;
    ground[i] = kind;
  };
  // The outer edge, one or two hexes thick: water along wet land, rock along the rest.
  const thick = field(rng, 5);
  for (const i of all) {
    const [c, r] = [colOf(i), rowOf(i)];
    const rim = Math.min(c, r, WORLD_SIZE - 1 - c, WORLD_SIZE - 1 - r);
    if (rim === 0 || (rim === 1 && thick(c, r) > 0)) setWall(i, lands[own[i]] === 'wet' ? 'pool' : 'stone');
  }

  // Where two stretches meet: open, closed, or a corpse in the way. The ways across keep clear of any third stretch.
  const borders = new Map<number, [number, number][]>();
  for (const i of all) for (const n of near(i)) {
    if (own[i] >= own[n]) continue;
    const key = own[i] * 100 + own[n];
    borders.set(key, [...(borders.get(key) ?? []), [i, n]]);
  }
  const smooth = new Set<number>();
  const gaps: number[] = [];
  const passes: [number, number][] = [];
  const water = new Set<number>();
  for (const [key, pairs] of borders) {
    const [a, b] = [Math.floor(key / 100), key % 100];
    const r = rng();
    if (rng() < 0.3) water.add(key);
    if (r < DRAW.open && rng() < DRAW.smooth) {
      smooth.add(key);
      continue;
    }
    if (r >= DRAW.open + DRAW.pass) continue;
    const wide = r < DRAW.open ? 1 + roll(rng, 3) : 0;
    const clear = pairs.filter(([i]) => disc(i, wide + 2).every((n) => (own[n] === a || own[n] === b) && !wall[n]));
    if (!clear.length) continue;
    const [i, n] = pick(rng, clear);
    if (wide) gaps.push(...disc(i, wide));
    else passes.push([i, n]);
  }
  for (const i of all) for (const n of near(i)) {
    const key = Math.min(own[i], own[n]) * 100 + Math.max(own[i], own[n]);
    if (own[i] !== own[n] && !smooth.has(key) && !wall[i]) setWall(i, water.has(key) ? 'pool' : 'stone');
  }
  for (const i of [...gaps, ...passes.flat()]) {
    wall[i] = 0;
    ground[i] = 'meadow';
  }

  // Everything has to hang together, and the corpses have to matter.
  const gated = new Set(passes.flat());
  const first = flood(camp, (i) => !wall[i], (i) => gated.has(i));
  const land = all.filter((i) => !wall[i]).length;
  if (wall[camp] || first.order.length < land * 0.97) return null;
  if (first.free < land * DRAW.free[0] || first.free > land * DRAW.free[1]) return null;
  // Pockets nobody can get to become part of the ridge.
  for (const i of all) if (!wall[i] && !first.back.has(i)) setWall(i, 'stone');
  const inside = first.order;

  for (let n = 0; n < inside.length / 11; n++) {
    const middle = pick(rng, inside);
    const kind = pickGround(lands[own[middle]], rng);
    const reach = TERRAIN[kind].blocksMove ? 1 : 2;
    for (const i of disc(middle, reach)) if (!wall[i] && rng() < 0.7) ground[i] = kind;
  }

  // Places. A pass has its corpse on the side the walk from camp comes to first.
  const raw: { at: number; spot?: SpotId; beyond?: number }[] = [];
  for (const [i, n] of passes) {
    const [at, beyond] = first.order.indexOf(i) < first.order.indexOf(n) ? [i, n] : [n, i];
    raw.push({ at, beyond });
  }
  const roomy = inside.filter((i) => !gated.has(i) && near(i).every((n) => !wall[n] && !gated.has(n)));
  const steps = new Map([[camp, 0]]);
  for (const i of first.order.slice(1, first.free)) steps.set(i, steps.get(first.back.get(i)!)! + 1);
  /** Somewhere far from what is there already, out of a few tries. */
  const spread = (wanted: number[], gap: number, tries: number, from: { at: number }[] = raw): number => {
    let best = -1;
    let far = -1;
    for (let n = 0; n < tries && wanted.length; n++) {
      const i = pick(rng, wanted);
      const d = Math.min(99, ...from.map((p) => dist(p.at, i)));
      if (d > far && dist(i, camp) >= gap && raw.every((p) => dist(p.at, i) >= DRAW.placeGap)) [best, far] = [i, d];
    }
    return far < gap ? -1 : best;
  };
  const close = roomy.filter((i) => (steps.get(i) ?? 99) < DRAW.nearCamp);
  for (const spot of NEAR_CAMP) {
    const at = spread(spot === 'garden' ? close.filter((i) => steps.get(i) === 3) : close, DRAW.placeGap, 12);
    if (at < 0) return null;
    raw.push({ at, spot });
  }
  const corpses = () => raw.filter((p) => !p.spot);
  if (!corpses().some((p) => (steps.get(p.at) ?? 99) < DRAW.nearCorpse)) {
    const at = spread(roomy.filter((i) => (steps.get(i) ?? 99) < DRAW.nearCorpse && dist(i, camp) >= DRAW.corpseAway), DRAW.placeGap, 20);
    if (at < 0) return null;
    raw.push({ at });
  }
  if (corpses().some((p) => dist(p.at, camp) < DRAW.corpseAway)) return null;
  const wantCorpses = between(rng, DRAW.corpses);
  for (let n = 0; n < 80 && corpses().length < wantCorpses; n++) {
    const at = spread(roomy.filter((i) => dist(i, camp) >= DRAW.corpseAway), DRAW.corpseGap, 12, corpses());
    if (at >= 0) raw.push({ at });
  }
  const wantPlaces = between(rng, DRAW.places);
  for (let n = 0; n < 200 && raw.length - corpses().length < wantPlaces; n++) {
    const at = spread(roomy, DRAW.placeGap, 10);
    if (at >= 0) raw.push({ at, spot: pick(rng, FOUND_IN[lands[own[at]]]) });
  }

  // Clear a way from camp to every place, without crossing a corpse where there is another way.
  const lying = new Set(corpses().map((p) => p.at));
  if (raw.some((p) => !first.back.has(p.at))) return null;
  const { back } = flood(camp, (i) => !wall[i], (i) => gated.has(i) || lying.has(i));
  for (const end of raw.flatMap((p) => (p.beyond === undefined ? [p.at] : [p.at, p.beyond]))) for (let i = end; i >= 0; i = back.get(i)!) if (TERRAIN[ground[i]].blocksMove) ground[i] = 'meadow';
  for (const p of raw) ground[p.at] = 'moss';
  ground[camp] = 'meadow';

  const board = new Board(LAYOUT, Uint8Array.from(ground, terrainCode));
  const open = Uint8Array.from(board.terrain, (code) => (TERRAIN[TERRAIN_IDS[code]].blocksMove ? 0 : 1));
  const far = new Int16Array(all.length).fill(-1);
  far[camp] = 0;
  const queue = [camp];
  for (const i of queue) for (const n of near(i)) if (open[n] && far[n] < 0) queue.push(((far[n] = far[i] + 1), n));

  const placeAt = new Int16Array(all.length).fill(-1);
  raw.sort((a, b) => far[a.at] - far[b.at] || a.at - b.at);
  let drawn = 0;
  const places = raw.map((p, id): Place => {
    const d = far[p.at];
    placeAt[p.at] = id;
    if (!p.spot) return { ...p, id, far: d, size: 0, corpse: drawn++, danger: Math.min(ECON.corpseDangerMost, ECON.corpseDangerNear + Math.floor(d / ECON.corpseDangerSteps)) };
    // Near camp places are of middling size and safe. Farther out they can be anything, and more of them are large.
    const home = NEAR_CAMP.includes(p.spot) && d <= DRAW.nearCamp;
    const size = home ? 1 : Math.min(SIZES.length - 1, Math.floor(rng() * 2.2 + d / 60));
    const rough = home ? 0 : Math.max(0, Math.floor(d / ECON.placeDangerSteps + rng() * 1.5 - 0.5));
    return { ...p, id, far: d, size, danger: rough ? rough - 1 + ECON.placeDangerFirst : 0 };
  });
  // Some of the places in the first scouted ring are harder. The garden never is, so the opening stays easy. Drawn last,
  // so nothing else about the land moves.
  const ring = Math.floor((ECON.scoutDays * ECON.turnsPerDay) / ECON.hexTurns / 2);
  const easy = places.filter((p) => p.spot && p.spot !== 'garden' && !p.danger && p.far <= ring);
  for (let n = Math.max(1, Math.floor(easy.length * ECON.hardShare)); n > 0; n--) easy.splice(Math.floor(rng() * easy.length), 1)[0].danger = ECON.hardDanger;
  return { board, camp, places, corpses: places.filter((p) => !p.spot), placeAt, open, far };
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
