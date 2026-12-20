import { makeBoard, withGround, type Cell } from '../board/board';
import { TERRAIN, type TerrainId } from '../board/terrain';
import type { Chamber, ChamberFight, Corpse, Find } from '../corpse/mossback';
import { rectangleHexes } from '../fight/state';
import type { KindId } from '../fight/rules';
import { hexDistance, hexKey, neighbor, neighbors, type Hex } from '../hex/hex';
import { createRng, type Rng } from '../rng';
import { GEN, MOSSBACK_RECIPES, chamberDef, findsOf, type Heading, type RoomRecipe } from './recipes';

// The generator (side track G1): a seed and a list of room recipes in, a corpse map shaped like MOSSBACK_MAP out.
//
// Rooms are laid one at a time. The first is the mouth, on the bottom row. Each next room hangs off an earlier one: a
// doorway hex is picked on the earlier room's rim, and the new room grows out from the hex beyond it. A growing room may
// never touch another room or another doorway, so the only way between two rooms is that one doorway hex, and every
// room is reached from the mouth. Then each room gets its feature, its finds and its ground, and the walls take the
// wall of the nearest room. A layout that does not fit is thrown away and rolled again; every roll comes from the seed,
// so the same seed always gives the same map.

export interface GenMap extends Corpse {
  seed: number;
  /** The doorway hexes. Each is one hex between two rooms and belongs to neither. */
  doors: Hex[];
  /** How many rooms each room is from the mouth: the mouth is 0. */
  depth: Record<string, number>;
  /** Layouts rolled before one fit. */
  tries: number;
}

/**
 * Directions by weight for each heading. 0 south-east, 1 south, 2 south-west, 3 north-west, 4 north, 5 north-east.
 * Flat-top hexes have no straight east or west, so a side room leans a little up or down.
 */
const HEADING: Record<Heading, number[]> = {
  up: [0, 0, 0, 2, 4, 2],
  side: [1, 0, 1, 3, 0, 3],
};

const DOOR = '+';

export function generateCorpse(seed: number, recipes: RoomRecipe[] = MOSSBACK_RECIPES): GenMap {
  checkRecipes(recipes);
  for (let t = 0; t < GEN.maxTries; t++) {
    const map = layout(createRng(mix(seed, t)), recipes);
    if (map) return { ...map, seed, tries: t + 1 };
  }
  throw new Error(`No layout fits seed ${seed} after ${GEN.maxTries} tries`);
}

/** A recipe list the generator can lay out: the first is the mouth, each room hangs off one before it, ids are unique. */
export function checkRecipes(recipes: RoomRecipe[]): void {
  if (!recipes.length || recipes[0].feature !== 'mouth') throw new Error('The first recipe must be the mouth');
  const seen = new Set<string>();
  for (const r of recipes) {
    if (seen.has(r.id)) throw new Error(`Recipe '${r.id}' is listed twice`);
    if (r.from && !seen.has(r.from)) throw new Error(`Recipe '${r.id}' hangs off '${r.from}', which is not laid before it`);
    if ((r.foes?.length || r.definition?.fight) && !r.feature) throw new Error(`Recipe '${r.id}' has creatures but no feature for them to wait round`);
    if (r.size[0] < 1 || r.size[0] > r.size[1]) throw new Error(`Recipe '${r.id}' has a bad size`);
    if (!r.definition) chamberDef(r.id);
    seen.add(r.id);
  }
}

function mix(seed: number, t: number): number {
  return (seed ^ Math.imul(t + 1, 0x9e3779b1)) >>> 0;
}

interface Room {
  recipe: RoomRecipe;
  hexes: Hex[];
  door?: Hex;
  depth: number;
}

function layout(rng: Rng, recipes: RoomRecipe[]): Omit<GenMap, 'seed' | 'tries'> | null {
  const { cols, rows } = GEN;
  const all = rectangleHexes(cols, rows);
  const place = new Map<string, [number, number]>(all.map((h, i) => [hexKey(h), [i % cols, Math.floor(i / cols)]]));
  const onBoard = (h: Hex) => place.has(hexKey(h));
  const rim = (h: Hex) => neighbors(h).some((n) => !onBoard(n));
  const owner = new Map<string, string>();
  const rooms = new Map<string, Room>();
  const doors: Hex[] = [];
  const int = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

  /** A hex the room may take: free, off the rim (the mouth may use the bottom row), and touching nothing but its own room and doorway. */
  const fits = (h: Hex, id: string, door: Hex | undefined, mouth: boolean) => {
    const at = place.get(hexKey(h));
    if (!at || owner.has(hexKey(h))) return false;
    if (rim(h) && !(mouth && at[1] === rows - 1 && at[0] > 0 && at[0] < cols - 1)) return false;
    return neighbors(h).every((n) => {
      const o = owner.get(hexKey(n));
      return o === undefined || o === id || (!!door && hexKey(n) === hexKey(door));
    });
  };

  for (let i = 0; i < recipes.length; i++) {
    const r = recipes[i];
    if (i === 0) {
      const start = all[(rows - 1) * cols + int(GEN.mouthInset, cols - 1 - GEN.mouthInset)];
      const hexes = grow(r, start, undefined, -1, (h) => fits(h, r.id, undefined, true), owner, rng);
      if (!hexes) return null;
      rooms.set(r.id, { recipe: r, hexes, depth: 0 });
      continue;
    }
    const parent = rooms.get(r.from ?? recipes[i - 1].id)!;
    // Doorway spots on the parent's rim, by the heading's weights. Neither the doorway nor the hex beyond it may touch another room.
    const spots: { door: Hex; start: Hex; dir: number; w: number }[] = [];
    for (const p of parent.hexes) {
      for (let dir = 0; dir < 6; dir++) {
        const w = HEADING[r.heading][dir];
        if (!w) continue;
        const door = neighbor(p, dir);
        const start = neighbor(door, dir);
        if (!onBoard(door) || rim(door) || owner.has(hexKey(door)) || !onBoard(start) || rim(start) || owner.has(hexKey(start))) continue;
        if (!neighbors(door).every((n) => !owner.has(hexKey(n)) || owner.get(hexKey(n)) === parent.recipe.id)) continue;
        if (neighbors(start).some((n) => owner.has(hexKey(n)))) continue;
        spots.push({ door, start, dir, w });
      }
    }
    let placed: Room | null = null;
    for (let k = 0; k < GEN.doorTries && spots.length && !placed; k++) {
      const s = spots.splice(weighted(rng, spots.map((x) => x.w)), 1)[0];
      owner.set(hexKey(s.door), DOOR);
      const hexes = grow(r, s.start, s.door, s.dir, (h) => fits(h, r.id, s.door, false), owner, rng);
      if (hexes) placed = { recipe: r, hexes, door: s.door, depth: parent.depth + 1 };
      else owner.delete(hexKey(s.door));
    }
    if (!placed) return null;
    rooms.set(r.id, placed);
    doors.push(placed.door!);
  }

  // Ground: rooms, then doorways, then walls.
  const ground = new Map<string, TerrainId>();
  const features = new Map<string, Hex>();
  const finds: Find[] = [];
  for (const room of rooms.values()) {
    const feature = pickFeature(room, rows, place, rng);
    if (feature) features.set(room.recipe.id, feature);
    const keep = new Set<string>();
    if (feature) keep.add(hexKey(feature));
    if (room.door) for (const n of neighbors(room.door)) if (owner.get(hexKey(n)) === room.recipe.id) keep.add(hexKey(n));
    // Doorways out of this room keep their inner hexes open too.
    for (const other of rooms.values()) if (other.door && other !== room) for (const n of neighbors(other.door)) if (owner.get(hexKey(n)) === room.recipe.id) keep.add(hexKey(n));
    for (const f of room.recipe.definition ? [] : findsOf(room.recipe.id)) {
      const open = room.hexes.filter((h) => !keep.has(hexKey(h)));
      if (!open.length) return null;
      const hex = open[Math.floor(rng() * open.length)];
      keep.add(hexKey(hex));
      finds.push({ ...f, at: place.get(hexKey(hex))!, hex, chamber: room.recipe.id });
    }
    if (!paint(room, feature, keep, ground, rng)) return null;
  }
  for (const room of rooms.values()) if (room.door) ground.set(hexKey(room.door), room.recipe.door ?? room.recipe.floor);
  // Walls take the wall of the nearest room, spreading out from every room at once.
  const wallOf = new Map<string, TerrainId>();
  const queue: Hex[] = [];
  for (const room of rooms.values()) for (const h of room.door ? [room.door, ...room.hexes] : room.hexes) {
    wallOf.set(hexKey(h), room.recipe.wall);
    queue.push(h);
  }
  for (let q = 0; q < queue.length; q++) {
    for (const n of neighbors(queue[q])) {
      if (!onBoard(n) || wallOf.has(hexKey(n))) continue;
      wallOf.set(hexKey(n), wallOf.get(hexKey(queue[q]))!);
      queue.push(n);
    }
  }
  const cells: Cell[] = all.map((h) => ({ hex: h, terrain: ground.get(hexKey(h)) ?? wallOf.get(hexKey(h)) ?? 'thicket' }));
  const board = makeBoard(cells);

  // The landmark rule: a deep room's feature lies far along the walk from the mouth.
  const mouth = features.get(recipes[0].id)!;
  if (!landmarksHold(mouth, board, recipes, recipes.map((r) => ({ id: r.id, at: features.get(r.id) })))) return null;

  const chamberOf = new Map<string, string>();
  for (const room of rooms.values()) for (const h of room.hexes) chamberOf.set(hexKey(h), room.recipe.id);
  const chambers: Chamber[] = recipes.map((r) => {
    const room = rooms.get(r.id)!;
    const at = features.get(r.id);
    const location = at ? { feature: place.get(hexKey(at))!, at } : {};
    if (r.definition) return { id: r.id, ...r.definition, ...location, hexes: room.hexes };
    const { feature: _drop, fight: baseFight, ...def } = chamberDef(r.id);
    const fight: ChamberFight | undefined = r.foes?.length && baseFight ? { ...baseFight, foes: rollFoes(r, rng) } : undefined;
    return { ...def, ...location, ...(fight ? { fight } : {}), hexes: room.hexes };
  });
  const depth: Record<string, number> = {};
  for (const room of rooms.values()) depth[room.recipe.id] = room.depth;
  return { board, chambers, chamberOf, mouth, finds, doors, depth };
}

/**
 * The map with one room rolled again (side track G3): the same place, doorway, feature and finds, but its ground and its
 * creatures rolled afresh from roll `n`. Null when that roll does not fit (the ground cannot be laid, or the landmark rule
 * no longer holds); the next roll may. The same map, room and roll always give the same result.
 */
export function rerollRoom(map: GenMap, id: string, n: number, recipes: RoomRecipe[] = MOSSBACK_RECIPES): GenMap | null {
  const recipe = recipes.find((r) => r.id === id);
  const chamber = map.chambers.find((c) => c.id === id);
  if (!recipe || !chamber) throw new Error(`No room '${id}' to reroll`);
  const rng = createRng(mix(mix(map.seed, 0x7f000 + n), [...id].reduce((h, ch) => Math.imul(h, 31) + ch.charCodeAt(0), 7)));
  const mine = new Set(chamber.hexes.map(hexKey));
  // Kept as floor, as when the room was first laid: the feature, the finds, and the hexes just inside every doorway.
  const keep = new Set<string>();
  if (chamber.at) keep.add(hexKey(chamber.at));
  for (const f of map.finds) if (f.chamber === id) keep.add(hexKey(f.hex));
  for (const d of map.doors) for (const h of neighbors(d)) if (mine.has(hexKey(h))) keep.add(hexKey(h));
  const ground = new Map<string, TerrainId>();
  if (!paint({ recipe, hexes: chamber.hexes, depth: 0 }, chamber.at, keep, ground, rng)) return null;
  const board = withGround(map.board, chamber.hexes.map((h) => [h, ground.get(hexKey(h))!] as const));
  if (!landmarksHold(map.mouth, board, recipes, map.chambers)) return null;
  const chambers = map.chambers.map((c) => (c.id === id && c.fight ? { ...c, fight: { ...c.fight, foes: rollFoes(recipe, rng) } } : c));
  return { ...map, board, chambers };
}

/** Every deep landmark's feature lies far along the walk from the mouth (GEN.deep). */
function landmarksHold(mouth: Hex, board: ReturnType<typeof makeBoard>, recipes: RoomRecipe[], chambers: { id: string; at?: Hex }[]): boolean {
  const walk = walkFrom(mouth, board);
  const longest = Math.max(...walk.values());
  return recipes.every((r) => {
    if (r.landmark !== 'deep') return true;
    const at = chambers.find((c) => c.id === r.id)?.at;
    const d = at && walk.get(hexKey(at));
    return d !== undefined && d >= GEN.deep * longest;
  });
}

/** Grows a room from `start`, one hex at a time. Null when it cannot reach the recipe's smallest size. */
function grow(r: RoomRecipe, start: Hex, door: Hex | undefined, dir: number, fits: (h: Hex) => boolean, owner: Map<string, string>, rng: Rng): Hex[] | null {
  if (!fits(start)) return null;
  const target = r.size[0] + Math.floor(rng() * (r.size[1] - r.size[0] + 1));
  const hexes: Hex[] = [start];
  const mine = new Set([hexKey(start)]);
  owner.set(hexKey(start), r.id);
  if (r.shape === 'tunnel') {
    // A tunnel winds a hex at a time, never touching itself, so it stays one hex wide.
    let at = start;
    let heading = dir;
    while (hexes.length < target) {
      const options = [heading - 1, heading, heading + 1]
        .map((d) => (d + 6) % 6)
        .filter((d) => HEADING.up[d] > 0)
        .map((d) => ({ d, h: neighbor(at, d) }))
        .filter(({ h }) => fits(h) && neighbors(h).every((n) => !owner.has(hexKey(n)) || hexKey(n) === hexKey(at)) && (!door || hexKey(h) !== hexKey(door)));
      if (!options.length) break;
      const pick = options[weighted(rng, options.map((o) => (o.d === heading ? 2 : 1)))];
      at = pick.h;
      heading = pick.d;
      hexes.push(at);
      mine.add(hexKey(at));
      owner.set(hexKey(at), r.id);
    }
  } else {
    while (hexes.length < target) {
      const seen = new Set<string>();
      const frontier: Hex[] = [];
      for (const h of hexes) for (const n of neighbors(h)) if (!mine.has(hexKey(n)) && !seen.has(hexKey(n))) {
        seen.add(hexKey(n));
        if (fits(n)) frontier.push(n);
      }
      if (!frontier.length) break;
      const w = frontier.map((h) => neighbors(h).filter((n) => mine.has(hexKey(n))).length ** GEN.roundness);
      const h = frontier[weighted(rng, w)];
      hexes.push(h);
      mine.add(hexKey(h));
      owner.set(hexKey(h), r.id);
    }
  }
  if (hexes.length >= r.size[0]) return hexes;
  for (const h of hexes) owner.delete(hexKey(h));
  return null;
}

function pickFeature(room: Room, rows: number, place: Map<string, [number, number]>, rng: Rng): Hex | undefined {
  const rule = room.recipe.feature;
  if (!rule) return undefined;
  const mine = new Set(room.hexes.map(hexKey));
  let best: Hex[] = [];
  if (rule === 'mouth') {
    const bottom = room.hexes.filter((h) => place.get(hexKey(h))![1] === rows - 1).sort((a, b) => place.get(hexKey(a))![0] - place.get(hexKey(b))![0]);
    best = [bottom[Math.floor((bottom.length - 1) / 2)]];
  } else {
    // Center: the hex farthest from the room's edge. Far: the hex the longest walk from the doorway.
    const score = new Map<string, number>();
    if (rule === 'center') {
      const outside = room.hexes.flatMap((h) => neighbors(h)).filter((n) => !mine.has(hexKey(n)));
      for (const h of room.hexes) score.set(hexKey(h), Math.min(...outside.map((o) => hexDistance(h, o))));
    } else {
      const from = room.door ?? room.hexes[0];
      const queue = [from];
      const dist = new Map([[hexKey(from), 0]]);
      for (let q = 0; q < queue.length; q++) {
        for (const n of neighbors(queue[q])) {
          if (!mine.has(hexKey(n)) || dist.has(hexKey(n))) continue;
          dist.set(hexKey(n), dist.get(hexKey(queue[q]))! + 1);
          queue.push(n);
        }
      }
      for (const h of room.hexes) score.set(hexKey(h), dist.get(hexKey(h)) ?? 0);
    }
    const top = Math.max(...score.values());
    best = room.hexes.filter((h) => score.get(hexKey(h)) === top);
  }
  return best[Math.floor(rng() * best.length)];
}

/** Paints a room's ground. False when the recipe's ground cannot fit. */
function paint(room: Room, feature: Hex | undefined, keep: Set<string>, ground: Map<string, TerrainId>, rng: Rng): boolean {
  const r = room.recipe;
  const mine = new Set(room.hexes.map(hexKey));
  for (const k of keep) ground.set(k, r.floor);
  const fixed = new Set(keep);
  // Ground round the feature first: the orchid's roots and pollen.
  for (const a of r.around ?? []) {
    const near = room.hexes.filter((h) => feature && hexDistance(h, feature) <= a.reach && !fixed.has(hexKey(h)));
    if (near.length < a.count) return false;
    for (let n = 0; n < a.count; n++) {
      const h = near.splice(Math.floor(rng() * near.length), 1)[0];
      ground.set(hexKey(h), a.terrain);
      fixed.add(hexKey(h));
    }
  }
  // The rest by weight, often copying a painted neighbor so ground comes in patches.
  const kinds = Object.keys(r.ground) as TerrainId[];
  const weights = kinds.map((t) => r.ground[t]!);
  const order = shuffle(room.hexes.filter((h) => !fixed.has(hexKey(h))), rng);
  for (const h of order) {
    const painted = neighbors(h).filter((n) => mine.has(hexKey(n)) && ground.has(hexKey(n)) && kinds.includes(ground.get(hexKey(n))!));
    const t = painted.length && rng() < GEN.clump ? ground.get(hexKey(painted[Math.floor(rng() * painted.length)]))! : kinds[weighted(rng, weights)];
    ground.set(hexKey(h), t);
  }
  // At least this much of a ground.
  for (const [t, n] of Object.entries(r.atLeast ?? {}) as [TerrainId, number][]) {
    const others = shuffle(order.filter((h) => ground.get(hexKey(h)) !== t), rng);
    let have = room.hexes.filter((h) => ground.get(hexKey(h)) === t).length;
    while (have < n && others.length) {
      ground.set(hexKey(others.pop()!), t);
      have++;
    }
    if (have < n) return false;
  }
  // Ground that blocks the way never cuts the room in two: where it would, it goes back to floor.
  for (const h of order) {
    if (!TERRAIN[ground.get(hexKey(h))!].blocksMove) continue;
    if (!roomJoined(room, ground)) ground.set(hexKey(h), r.floor);
  }
  return roomJoined(room, ground);
}

/** Every open hex of the room can reach every other without leaving it. */
function roomJoined(room: Room, ground: Map<string, TerrainId>): boolean {
  const open = room.hexes.filter((h) => !TERRAIN[ground.get(hexKey(h))!].blocksMove);
  if (!open.length) return false;
  const keys = new Set(open.map(hexKey));
  const queue = [open[0]];
  const seen = new Set([hexKey(open[0])]);
  for (let q = 0; q < queue.length; q++) {
    for (const n of neighbors(queue[q])) {
      if (!keys.has(hexKey(n)) || seen.has(hexKey(n))) continue;
      seen.add(hexKey(n));
      queue.push(n);
    }
  }
  return seen.size === open.length;
}

/** Steps from `from` to every hex the squad can walk to. */
export function walkFrom(from: Hex, board: ReturnType<typeof makeBoard>): Map<string, number> {
  const dist = new Map([[hexKey(from), 0]]);
  const queue = [from];
  for (let q = 0; q < queue.length; q++) {
    for (const n of neighbors(queue[q])) {
      const cell = board.byKey.get(hexKey(n));
      if (!cell || TERRAIN[cell.terrain].blocksMove || dist.has(hexKey(n))) continue;
      dist.set(hexKey(n), dist.get(hexKey(queue[q]))! + 1);
      queue.push(n);
    }
  }
  return dist;
}

/** The creatures of a fight room: each kind its own count, in recipe order. */
function rollFoes(r: RoomRecipe, rng: Rng): KindId[] {
  const out: KindId[] = [];
  for (const f of r.foes ?? []) {
    const n = f.count[0] + Math.floor(rng() * (f.count[1] - f.count[0] + 1));
    for (let i = 0; i < n; i++) out.push(f.kind);
  }
  return out;
}

function weighted(rng: Rng, weights: number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (x < 0) return i;
  }
  return weights.length - 1;
}

function shuffle<T>(list: T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const GLYPH: Partial<Record<TerrainId, string>> = {
  thicket: '#', rib: 'R', flesh: 'W', meadow: '.', fern: 'f', moss: 'm', vines: 'v', roots: 'r', spores: 'x', pool: 'o', vein: 'u', heartFloor: 'h', pollen: 'p', stone: 's',
};

/** The map as two text grids, the way mossback.ts draws the hand-made one: chambers ('+' a doorway) and ground. */
export function drawGrids(map: GenMap): { chambers: string[]; ground: string[] } {
  const { cols, rows } = GEN;
  const all = rectangleHexes(cols, rows);
  const doors = new Set(map.doors.map(hexKey));
  const chambers: string[] = [];
  const ground: string[] = [];
  for (let row = 0; row < rows; row++) {
    const line = all.slice(row * cols, (row + 1) * cols);
    chambers.push(line.map((h) => (doors.has(hexKey(h)) ? '+' : map.chamberOf.get(hexKey(h)) ?? '.')).join(''));
    ground.push(line.map((h) => GLYPH[map.board.byKey.get(hexKey(h))!.terrain] ?? '?').join(''));
  }
  return { chambers, ground };
}
