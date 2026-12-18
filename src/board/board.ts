import { DIRECTIONS, hexDistance, hexKey, hexesInRange, type Hex } from '../hex/hex';
import { createRng } from '../rng';
import { TERRAIN, type TerrainId } from './terrain';

// The board (engine step 1, Dec 18). Every hex of a map has a number, its place in the map's list of hexes, and the
// terrain is a list by that number. The numbering, each hex's six neighbors and which hexes are on the rim are worked out
// once per map (a Layout) and shared by every board of that map. A change of ground copies only the terrain list
// (a byte a hex), so a board is never rebuilt cell by cell, and boards whose sight-blocking ground is the same share
// their sight lines (src/fight/sight.ts). Boards are still never changed after they are made: a turn's replay needs the
// board as it was before the turn, and the rules rely on a turn leaving its input as it was.

export interface Cell {
  hex: Hex;
  terrain: TerrainId;
}

/** Terrain ids by their code in a board's terrain list, and back. */
export const TERRAIN_IDS = Object.keys(TERRAIN) as TerrainId[];
const CODE = new Map(TERRAIN_IDS.map((id, i) => [id, i]));
const BLOCKS_SIGHT = TERRAIN_IDS.map((id) => TERRAIN[id].blocksSight);

export function terrainCode(id: TerrainId): number {
  const c = CODE.get(id);
  if (c === undefined) throw new Error(`unknown terrain ${id}`);
  return c;
}

/** The hexes of a map, numbered, with their neighbors. Shared by every board of the map. */
export class Layout {
  /** The hexes, by number. */
  readonly hexes: readonly Hex[];
  /** Six neighbor numbers per hex, in DIRECTIONS order: neighbors[i * 6 + d], or -1 off the board. */
  readonly neighbors: Int32Array;
  /** 1 for a hex on the rim (a neighbor is off the board). */
  readonly edge: Uint8Array;
  private readonly minQ: number;
  private readonly minR: number;
  private readonly width: number;
  private readonly height: number;
  private readonly grid: Int32Array;

  constructor(hexes: readonly Hex[]) {
    this.hexes = hexes.map((h) => ({ q: h.q, r: h.r }));
    let minQ = Infinity, maxQ = -Infinity, minR = Infinity, maxR = -Infinity;
    for (const h of hexes) {
      minQ = Math.min(minQ, h.q);
      maxQ = Math.max(maxQ, h.q);
      minR = Math.min(minR, h.r);
      maxR = Math.max(maxR, h.r);
    }
    if (!hexes.length) minQ = maxQ = minR = maxR = 0;
    this.minQ = minQ;
    this.minR = minR;
    this.width = maxQ - minQ + 1;
    this.height = maxR - minR + 1;
    this.grid = new Int32Array(this.width * this.height).fill(-1);
    hexes.forEach((h, i) => {
      const at = (h.q - minQ) + (h.r - minR) * this.width;
      if (this.grid[at] !== -1) throw new Error(`hex ${hexKey(h)} is on the board twice`);
      this.grid[at] = i;
    });
    this.neighbors = new Int32Array(hexes.length * 6);
    this.edge = new Uint8Array(hexes.length);
    hexes.forEach((h, i) => {
      for (let d = 0; d < 6; d++) {
        const n = this.index(h.q + DIRECTIONS[d].q, h.r + DIRECTIONS[d].r);
        this.neighbors[i * 6 + d] = n;
        if (n < 0) this.edge[i] = 1;
      }
    });
  }

  get size(): number {
    return this.hexes.length;
  }

  /** The number of the hex at (q, r), or -1 when it is not on the board. */
  index(q: number, r: number): number {
    const x = q - this.minQ;
    const y = r - this.minR;
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return -1;
    return this.grid[x + y * this.width];
  }
}

const cellLists = new WeakMap<Board, Cell[]>();
const keyMaps = new WeakMap<Board, Map<string, Cell>>();
const sightKeys = new WeakMap<Board, string>();

export class Board {
  /** The map's numbering and neighbors, shared with every board of the same map. Not enumerable, so a board compares and prints by its terrain alone. */
  declare readonly layout: Layout;
  /** Terrain codes (TERRAIN_IDS) by hex number. */
  readonly terrain: Uint8Array;

  constructor(layout: Layout, terrain: Uint8Array) {
    Object.defineProperty(this, 'layout', { value: layout, enumerable: false });
    this.terrain = terrain;
  }

  /** The hexes with their terrain, in hex number order. Made once per board, when first asked for. */
  get cells(): Cell[] {
    let list = cellLists.get(this);
    if (!list) {
      list = this.layout.hexes.map((hex, i) => ({ hex, terrain: TERRAIN_IDS[this.terrain[i]] }));
      cellLists.set(this, list);
    }
    return list;
  }

  /** The cells by hex key. Made once per board, when first asked for. */
  get byKey(): Map<string, Cell> {
    let map = keyMaps.get(this);
    if (!map) {
      map = new Map(this.cells.map((c) => [hexKey(c.hex), c]));
      keyMaps.set(this, map);
    }
    return map;
  }

  /** Which hexes block sight, as text: boards of one map with the same text see the same way. */
  get sightKey(): string {
    let key = sightKeys.get(this);
    if (key === undefined) {
      let out = '';
      for (let i = 0; i < this.terrain.length; i++) out += BLOCKS_SIGHT[this.terrain[i]] ? '1' : '0';
      key = out;
      sightKeys.set(this, key);
    }
    return key;
  }
}

/** A board of these cells, numbered in the order given. */
export function makeBoard(cells: Cell[]): Board {
  const layout = new Layout(cells.map((c) => c.hex));
  return new Board(layout, Uint8Array.from(cells, (c) => terrainCode(c.terrain)));
}

/** The number of hex `h` on the board, or -1 when it is not on it. */
export function hexIndex(board: Board, h: Hex): number {
  return board.layout.index(h.q, h.r);
}

/** The terrain at `h`, or undefined off the board. Makes no cells: for rules that ask often. */
export function terrainOf(board: Board, h: Hex): TerrainId | undefined {
  const i = board.layout.index(h.q, h.r);
  return i < 0 ? undefined : TERRAIN_IDS[board.terrain[i]];
}

export function cellAt(board: Board, h: Hex): Cell | undefined {
  const i = board.layout.index(h.q, h.r);
  return i < 0 ? undefined : board.cells[i];
}

/**
 * A copy of the board with some hexes turned into other terrain (cut vines, drifted pollen). Only the terrain list is
 * copied; the numbering and neighbors are shared. Hexes off the board are ignored. Returns the same board when nothing
 * changes. The old board is left as it was.
 */
export function withGround(board: Board, changes: Iterable<readonly [Hex, TerrainId]>): Board {
  let terrain: Uint8Array | null = null;
  for (const [h, t] of changes) {
    const i = board.layout.index(h.q, h.r);
    if (i < 0) continue;
    const code = terrainCode(t);
    if ((terrain ?? board.terrain)[i] === code) continue;
    terrain ??= board.terrain.slice();
    terrain[i] = code;
  }
  return terrain ? new Board(board.layout, terrain) : board;
}

/** A copy of the board with one hex turned into another terrain (a cut vine). The old board is left as it was. */
export function withTerrain(board: Board, h: Hex, terrain: TerrainId): Board {
  return withGround(board, [[h, terrain]]);
}

/** True for a hex on the rim of the board: at least one of its six neighbors is off the board. A squad can retreat from here. */
export function isEdge(board: Board, h: Hex): boolean {
  const i = board.layout.index(h.q, h.r);
  return i >= 0 && board.layout.edge[i] === 1;
}

/** Tunables for the milestone 1 test board. */
export const TEST_BOARD = {
  radius: 8,
  seed: 1213,
  /** Patches of fern, moss and water, each spreading this many steps from its center. */
  patches: 14,
  patchReach: [1, 2] as const,
  /** Single boulders scattered over the board. */
  boulders: 9,
};

/**
 * A round test board of meadow with seeded patches of fern, moss and pools and a few boulders.
 * Big enough that it does not fit a phone screen, so scrolling gets exercised.
 */
export function createTestBoard(seed: number = TEST_BOARD.seed, radius: number = TEST_BOARD.radius): Board {
  const rng = createRng(seed);
  const hexes = hexesInRange({ q: 0, r: 0 }, radius);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)];
  const patchKinds: TerrainId[] = ['fern', 'fern', 'moss', 'moss', 'pool'];
  const patches = Array.from({ length: TEST_BOARD.patches }, () => ({
    center: pick(hexes),
    terrain: pick(patchKinds),
    reach: TEST_BOARD.patchReach[0] + Math.floor(rng() * (TEST_BOARD.patchReach[1] - TEST_BOARD.patchReach[0] + 1)),
  }));
  const boulders = new Set(Array.from({ length: TEST_BOARD.boulders }, () => hexKey(pick(hexes))));

  const cells = hexes.map((h): Cell => {
    if (boulders.has(hexKey(h))) return { hex: h, terrain: 'stone' };
    let best: { terrain: TerrainId; d: number } | undefined;
    for (const p of patches) {
      const d = hexDistance(h, p.center);
      if (d <= p.reach && (!best || d < best.d)) best = { terrain: p.terrain, d };
    }
    return { hex: h, terrain: best ? best.terrain : 'meadow' };
  });
  return makeBoard(cells);
}
