import { hexDistance, hexKey, neighbors, type Hex } from '../../hex/hex';
import { createRng, type Rng } from '../../rng';
import { PLACES, type PlaceId } from './places';

// Lays out the map and the levels inside each place. Pure data, no drawing. Each kind of place has its own plan,
// so it walks differently as well as looking different.

export type Ground = 'floor' | 'wall' | 'water' | 'stones';

export interface Cell {
  key: string;
  hex: Hex;
  ground: Ground;
  place: PlaceId;
  /** How wild this hex is drawn, 0 to 1. */
  w: number;
  /** A fixed random number for this hex, for picking variants. */
  roll: number;
  /** Something standing or growing here that does not block the way. */
  decor: boolean;
  /** The outer rim, drawn but never reached. */
  rim: boolean;
  road: boolean;
}

export interface Board {
  id: string;
  kind: 'map' | 'inside';
  place: PlaceId | null;
  level: number;
  cells: Map<string, Cell>;
  start: Hex;
  exit: Hex | null;
  finds: Set<string>;
  sites: { place: PlaceId; hex: Hex }[];
  camp: Hex | null;
  walker: Hex[];
}

export const LEVELS = 5;
const COLS = 13;
const ROWS = 14;
const at = (col: number, row: number): Hex => ({ q: col, r: row - Math.floor(col / 2) });
const rowOf = (h: Hex) => h.r + Math.floor(h.q / 2);
export const passable = (c: Cell | undefined): boolean => !!c && !c.rim && (c.ground === 'floor' || c.ground === 'stones');

/** Shortest walk between two hexes, without the first. Null when there is none. */
export function findPath(cells: Map<string, Cell>, from: Hex, to: Hex, ok = passable): Hex[] | null {
  const goal = hexKey(to);
  if (!ok(cells.get(goal))) return null;
  const back = new Map<string, Hex | null>([[hexKey(from), null]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const h = queue[i]!;
    if (hexKey(h) === goal) {
      const path: Hex[] = [];
      for (let p: Hex | null = h; p && back.get(hexKey(p)); p = back.get(hexKey(p))!) path.unshift(p);
      return path;
    }
    for (const n of neighbors(h)) {
      const k = hexKey(n);
      if (back.has(k) || !ok(cells.get(k))) continue;
      back.set(k, h);
      queue.push(n);
    }
  }
  return null;
}

type Plan = (col: number, row: number, h: Hex) => Ground;

function plan(id: PlaceId, level: number, rng: Rng): Plan {
  const center = at(6, 7);
  switch (id) {
    case 'orchard': {
      const gapRow = 5 + Math.floor(rng() * 4);
      return (col, row) => {
        if (level >= 2 && row === gapRow && col !== 3 && col !== 9) return 'wall';
        if (col % 2 === 0 && (row + (col % 4 === 0 ? 0 : 1)) % 2 === 0) return rng() < 0.82 ? 'wall' : 'floor';
        return 'floor';
      };
    }
    case 'stream': {
      const phase = rng() * 6;
      const mid = 5.5 + rng() * 2;
      const swing = 1.6 + level * 0.25;
      return (col, row) => {
        const bank = Math.abs(row - (mid + Math.sin(col * 0.62 + phase) * swing));
        if (bank < 1.05 + level * 0.12) return 'water';
        const second = level >= 2 && Math.abs(col - (6 + Math.sin(row * 0.8 + phase) * 1.4)) < 0.8 && row > mid;
        if (second) return 'water';
        return rng() < 0.13 ? 'wall' : 'floor';
      };
    }
    case 'thicket': {
      const open = new Set<string>();
      let p = at(6, 12);
      let guard = 0;
      while (open.size < 58 && guard++ < 4000) {
        open.add(hexKey(p));
        const n = neighbors(p)[Math.floor(rng() * 6)]!;
        const row = rowOf(n);
        if (n.q >= 1 && n.q < COLS - 1 && row >= 1 && row < ROWS - 1) p = rng() < 0.03 ? center : n;
      }
      return (_c, _r, h) => (open.has(hexKey(h)) ? 'floor' : 'wall');
    }
    case 'reeds': {
      const a = rng() * 6;
      const b = rng() * 6;
      return (col, row) => {
        const v = Math.sin(col * 0.9 + a) + Math.sin(row * 0.85 + b) + Math.sin((col + row) * 0.6 + a);
        if (v > 0.95) return 'water';
        if (v < -0.55 && rng() < 0.85) return 'wall';
        return rng() < 0.12 ? 'wall' : 'floor';
      };
    }
    case 'quarry': {
      const ramps = [Math.floor(rng() * 6), Math.floor(rng() * 6)];
      return (_c, _r, h) => {
        const d = hexDistance(h, center);
        const side = Math.floor(((Math.atan2(rowOf(h) - 7, h.q - 6) / Math.PI + 1) * 3) % 6);
        if (d <= 1) return level % 2 === 0 ? 'water' : 'floor';
        if (d === 3) return side === ramps[0] ? 'floor' : 'wall';
        if (d === 5) return side === ramps[1] || side === (ramps[1]! + 3) % 6 ? 'floor' : 'wall';
        return rng() < 0.06 ? 'wall' : 'floor';
      };
    }
    case 'ruins': {
      const doorsA = [2 + Math.floor(rng() * 2), 6 + Math.floor(rng() * 2), 11];
      const doorsB = [2, 6, 10];
      return (col, row) => {
        const v = col === 4 || col === 8;
        const hWall = row === 4 || row === 9;
        if (v && !doorsA.includes(row)) return rng() < 0.84 ? 'wall' : 'floor';
        if (hWall && !doorsB.includes(col)) return rng() < 0.84 ? 'wall' : 'floor';
        if (col === 6 && (row === 6 || row === 7) && level % 2 === 1) return 'water';
        return rng() < 0.05 ? 'wall' : 'floor';
      };
    }
    case 'springs': {
      const pools = [at(3, 4), at(9, 3), at(6, 7), at(2, 9), at(10, 9)].filter((_, i) => i < 3 + Math.min(2, level));
      return (_c, _r, h) => {
        let d = 9;
        let pool = pools[0]!;
        for (const c of pools) if (hexDistance(h, c) < d) [d, pool] = [hexDistance(h, c), c];
        if (d <= 1) return 'water';
        if (d === 2 && rowOf(h) < rowOf(pool)) return 'wall';
        return rng() < 0.06 ? 'wall' : 'floor';
      };
    }
    case 'silk':
      return (_c, _r, h) => {
        const d = hexDistance(h, center);
        const x = h.q - center.q;
        const y = h.r - center.r;
        const spoke = x === 0 || y === 0 || x + y === 0;
        if (d <= 1 || d === 3 || d === 5) return rng() < 0.05 && d > 1 ? 'wall' : 'floor';
        if (spoke) return 'floor';
        return d === 2 && level === 5 ? 'floor' : 'wall';
      };
    case 'hive': {
      const door = new Map<string, boolean>();
      return (_c, _r, h) => {
        const x = h.q - center.q;
        const y = h.r - center.r;
        let best = 9;
        for (let i = -4; i <= 4; i++)
          for (let j = -4; j <= 4; j++) best = Math.min(best, hexDistance({ q: x, r: y }, { q: 2 * i + 4 * j, r: 2 * i - 2 * j }));
        if (best === 0 && hexDistance(h, center) > 0 && rng() < 0.25 + level * 0.08) return 'water';
        if (best <= 1) return 'floor';
        const k = hexKey(h);
        // Halfway between two rooms, so a hole here is a door.
        const between = x % 2 === 0 ? false : Math.abs(y) % 2 === 1;
        if (!door.has(k)) door.set(k, between ? rng() < 0.75 : false);
        return door.get(k) || (x % 2 === 0 && y % 2 === 0 && rng() < 0.4) ? 'floor' : 'wall';
      };
    }
  }
}

export function makeInside(seed: number, id: PlaceId, level: number): Board {
  const index = PLACES.findIndex((p) => p.id === id);
  const rng = createRng(seed * 7919 + index * 101 + level * 13);
  const layout = plan(id, level, rng);
  const cells = new Map<string, Cell>();
  const w = (level - 1) / (LEVELS - 1);
  for (let col = -2; col < COLS + 2; col++) {
    for (let row = -2; row < ROWS + 2; row++) {
      const h = at(col, row);
      const rim = col < 0 || row < 0 || col >= COLS || row >= ROWS;
      const edge = rim || col === 0 || row === 0 || col === COLS - 1 || row === ROWS - 1;
      const key = hexKey(h);
      const ground = edge ? 'wall' : layout(col, row, h);
      cells.set(key, { key, hex: h, ground, place: id, w, roll: rng(), decor: rng() < 0.2, rim, road: false });
    }
  }
  const start = at(6, ROWS - 2);
  const exit = level === LEVELS ? at(6, id === 'silk' || id === 'quarry' ? 7 : 2) : at(rng() < 0.5 ? 2 + Math.floor(rng() * 3) : 8 + Math.floor(rng() * 3), 1 + Math.floor(rng() * 2));
  const clear = (h: Hex) => {
    const c = cells.get(hexKey(h));
    if (c && !c.rim) c.ground = 'floor';
  };
  clear(start);
  clear(exit);
  if (level === LEVELS) neighbors(exit).forEach(clear);
  joinUp(cells, start, exit);

  // Join up islands until there is enough room to wander.
  let seen = flood(cells, start);
  for (let i = 0; i < 12 && seen.size < 45; i++) {
    const island = [...cells.values()].find((c) => passable(c) && !seen.has(c.key));
    if (!island) break;
    joinUp(cells, start, island.hex);
    seen = flood(cells, start);
  }

  // Finds go to the far corners, spread out.
  const reach = [...cells.values()].filter((c) => c.ground === 'floor' && !c.rim && seen.has(c.key));
  const picked: Hex[] = [start, exit];
  const finds = new Set<string>();
  for (let i = 0; i < 4; i++) {
    let best: Cell | null = null;
    let score = 1;
    for (const c of reach) {
      const s = Math.min(...picked.map((p) => hexDistance(p, c.hex))) + c.roll;
      if (s > score) [best, score] = [c, s];
    }
    if (!best) break;
    picked.push(best.hex);
    finds.add(best.key);
    best.decor = false;
  }
  for (const h of [start, exit]) cells.get(hexKey(h))!.decor = false;
  const roam = reach.filter((c) => hexDistance(c.hex, start) > 4 && !finds.has(c.key));
  const walker = roam.length ? [roam[Math.floor(rng() * roam.length)]!.hex] : [];
  return { id: `${id}${level}`, kind: 'inside', place: id, level, cells, start, exit, finds, sites: [], camp: null, walker };
}

/** Every hex that can be walked to. */
function flood(cells: Map<string, Cell>, from: Hex): Set<string> {
  const seen = new Set([hexKey(from)]);
  const queue = [from];
  for (let h = queue.pop(); h; h = queue.pop()) {
    for (const n of neighbors(h)) {
      const k = hexKey(n);
      if (seen.has(k) || !passable(cells.get(k))) continue;
      seen.add(k);
      queue.push(n);
    }
  }
  return seen;
}

/** Opens the cheapest way from start to exit when there is none: water becomes stepping stones, walls become floor. */
function joinUp(cells: Map<string, Cell>, start: Hex, exit: Hex): void {
  const cost = (c: Cell) => (c.rim ? 999 : c.ground === 'water' ? 3 : c.ground === 'wall' ? 5 : 0.2);
  const best = new Map<string, number>([[hexKey(start), 0]]);
  const back = new Map<string, Hex>();
  const open: Hex[] = [start];
  while (open.length) {
    open.sort((a, b) => best.get(hexKey(b))! - best.get(hexKey(a))!);
    const h = open.pop()!;
    for (const n of neighbors(h)) {
      const c = cells.get(hexKey(n));
      if (!c || c.rim) continue;
      const total = best.get(hexKey(h))! + cost(c);
      if (total >= (best.get(c.key) ?? Infinity)) continue;
      best.set(c.key, total);
      back.set(c.key, h);
      open.push(n);
    }
  }
  for (let h: Hex | undefined = exit; h; h = back.get(hexKey(h))) {
    const c = cells.get(hexKey(h))!;
    if (c.ground === 'water') c.ground = 'stones';
    if (c.ground === 'wall') c.ground = 'floor';
  }
}

const MAP_COLS = 17;
const MAP_ROWS = 24;
/** Where each place sits on the map, before the seed moves it a little. Farther from camp is wilder. */
const SPOTS: Record<PlaceId, [number, number]> = {
  orchard: [5, 18],
  stream: [12, 18],
  reeds: [2, 14],
  quarry: [8, 14],
  thicket: [14, 13],
  ruins: [3, 9],
  springs: [10, 9],
  silk: [14, 4],
  hive: [5, 3],
};

export function makeMap(seed: number): Board {
  const rng = createRng(seed * 104729 + 5);
  const camp = at(8, 21);
  const sites = PLACES.map((p) => {
    const [c, r] = SPOTS[p.id];
    return { place: p.id, hex: at(c + Math.floor(rng() * 3) - 1, r + Math.floor(rng() * 3) - 1) };
  });
  const far = Math.max(...sites.map((s) => hexDistance(s.hex, camp)));
  const cells = new Map<string, Cell>();
  for (let col = -2; col < MAP_COLS + 2; col++) {
    for (let row = -2; row < MAP_ROWS + 2; row++) {
      const h = at(col, row);
      const rim = col < 0 || row < 0 || col >= MAP_COLS || row >= MAP_ROWS;
      let near = sites[0]!;
      let d = 99;
      for (const s of sites) {
        const v = hexDistance(h, s.hex) + rng() * 0.9;
        if (v < d) [near, d] = [s, v];
      }
      const roll = rng();
      const away = hexDistance(h, camp);
      const w = Math.min(1, Math.max(0, (away - 2) / (far - 2)));
      const wet = near.place === 'stream' || near.place === 'reeds' || near.place === 'springs';
      let ground: Ground = 'floor';
      if (rim) ground = 'wall';
      else if (d > 1.4 && away > 2) {
        if (wet && roll < (near.place === 'springs' ? 0.16 : 0.26)) ground = 'water';
        else if (rng() < 0.27) ground = 'wall';
      }
      const key = hexKey(h);
      cells.set(key, { key, hex: h, ground, place: near.place, w, roll, decor: rng() < 0.16, rim, road: false });
    }
  }
  for (const s of sites) {
    joinUp(cells, camp, s.hex);
    for (const h of findPath(cells, camp, s.hex) ?? []) cells.get(hexKey(h))!.road = true;
    cells.get(hexKey(s.hex))!.decor = false;
  }
  const home = cells.get(hexKey(camp))!;
  home.road = true;
  home.decor = false;
  return { id: 'map', kind: 'map', place: null, level: 0, cells, start: camp, exit: null, finds: new Set(), sites, camp, walker: [] };
}
