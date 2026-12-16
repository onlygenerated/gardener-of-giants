import type { TerrainId } from '../board/terrain';
import { planFoes } from '../fight/ai';
import { UNIT_KINDS } from '../fight/rules';
import { updateExplored } from '../fight/sight';
import { boardFrom, makeUnit, type FightState, type Unit } from '../fight/state';
import { arenaRoster, outfit, type ArenaConfig } from '../fight/testFight';
import { hexDistance, hexKey, hexesInRange, type Hex } from '../hex/hex';
import { createRng, type Rng } from '../rng';

// Overland battle rooms (milestone 15). Meeting a beast on the map opens a close-up room: a hexagon of ground built
// from the terrain of the tile the beast stands on, plus one modifier from a small set (fog, mud or high grass). The
// room is built from the fight's seed, so a fight that starts again from a save gets the very same room.

export type RoomModifier = 'fog' | 'mud' | 'grass';

export const ROOM = {
  /** Room size, as the hexagon's radius: 3 is 37 hexes, the size of the old open field. A beast can ask for its own size. */
  radius: 3,
  /** The modifiers a room can roll, one per room. */
  modifiers: ['fog', 'mud', 'grass'] as RoomModifier[],
  /** In fog nobody on the squad sees farther than this many hexes. */
  fogSight: 2,
  /** Mud and high grass come in this many patches, each a hex and its neighbors that are on the board. */
  mudPatches: 2,
  grassPatches: 3,
};

export const ROOM_MODIFIERS: Record<RoomModifier, { name: string; note: string }> = {
  fog: { name: 'Fog', note: `Thick fog: nobody sees more than ${ROOM.fogSight} hexes, so the beast is hidden until it comes close.` },
  mud: { name: 'Mud', note: 'Patches of mud across the middle: every step into one costs extra ticks.' },
  grass: { name: 'High grass', note: 'Patches of high grass: anyone standing in it is in cover from shots fired from afar.' },
};

/** How the tile the beast stands on dresses the room: patches of its own ground and a few boulders. */
interface TileGround {
  patches: { terrain: TerrainId; count: number; reach: number }[];
  boulders: number;
}

const TILE_GROUND: Partial<Record<TerrainId, TileGround>> = {
  meadow: { patches: [{ terrain: 'fern', count: 2, reach: 0 }], boulders: 1 },
  fern: { patches: [{ terrain: 'fern', count: 2, reach: 1 }], boulders: 1 },
  moss: { patches: [{ terrain: 'moss', count: 3, reach: 1 }], boulders: 2 },
};

/** What a room is built from. */
export interface RoomSpec {
  /** The overworld terrain under the beast. */
  tile: TerrainId;
  modifier: RoomModifier;
  radius: number;
}

/** The room for a beast standing on `tile`. The modifier is the beast's own when it has one, otherwise rolled from the seed. */
export function roomFor(tile: TerrainId, seed: number, fixed?: { modifier?: RoomModifier; radius?: number }): RoomSpec {
  const rng = roomRng(seed);
  const modifier = fixed?.modifier ?? ROOM.modifiers[Math.floor(rng() * ROOM.modifiers.length)];
  return { tile, modifier, radius: Math.max(2, fixed?.radius ?? ROOM.radius) };
}

/** The room's own random stream, apart from the fight's, so building the room never changes what the creatures do. */
function roomRng(seed: number): Rng {
  return createRng((seed ^ 0x5bd1e995) >>> 0);
}

/** The hexes of one row of the room, middle first; ties go to the right for creatures and to the left for heroes. */
function row(hexes: Hex[], r: number, right: boolean): Hex[] {
  return hexes
    .filter((h) => h.r === r)
    .sort((a, b) => Math.abs(a.q + r / 2) - Math.abs(b.q + r / 2) || (right ? b.q - a.q : a.q - b.q));
}

/**
 * Where heroes and creatures start. Heroes stand along the south edge, creatures across the north, as on the old open
 * field: one or three heroes on the row above the edge, two on the edge itself; creatures on the row below the north
 * edge, then the edge, then rows further in.
 */
export function roomSlots(radius: number, heroCount: number): { heroes: Hex[]; foes: Hex[] } {
  const hexes = hexesInRange({ q: 0, r: 0 }, radius);
  const heroes = row(hexes, heroCount === 2 ? radius : radius - 1, false).slice(0, heroCount);
  const order = [-(radius - 1), -radius];
  for (let r = -(radius - 2); r < radius - 1; r++) order.push(r);
  const foes = order.flatMap((r) => row(hexes, r, true));
  return { heroes, foes };
}

/** The room's ground: hex key to terrain, meadow where nothing is laid. `keepClear` hexes never get a boulder. */
export function roomGround(spec: RoomSpec, seed: number, keepClear: Hex[] = []): Record<string, TerrainId> {
  const rng = roomRng(seed);
  rng(); // the modifier roll
  const hexes = hexesInRange({ q: 0, r: 0 }, spec.radius);
  const pick = <T,>(list: T[]): T => list[Math.floor(rng() * list.length)];
  const ground: Record<string, TerrainId> = {};
  const lay = (center: Hex, reach: number, terrain: TerrainId) => {
    for (const h of hexesInRange(center, reach)) if (hexDistance(h, { q: 0, r: 0 }) <= spec.radius) ground[hexKey(h)] = terrain;
  };
  const tile = TILE_GROUND[spec.tile] ?? TILE_GROUND.meadow!;
  for (const p of tile.patches) for (let i = 0; i < p.count; i++) lay(pick(hexes), p.reach, p.terrain);
  // The modifier's ground goes over the tile's. Mud lies across the middle rows, between the two sides.
  const middle = hexes.filter((h) => Math.abs(h.r) <= 1);
  if (spec.modifier === 'mud') for (let i = 0; i < ROOM.mudPatches; i++) lay(pick(middle), 1, 'mud');
  if (spec.modifier === 'grass') for (let i = 0; i < ROOM.grassPatches; i++) lay(pick(hexes), 1, 'grass');
  // Boulders last, single hexes, never on a start hex or next to one, so nobody is boxed in.
  const clear = new Set(keepClear.flatMap((h) => hexesInRange(h, 1)).map(hexKey));
  const open = hexes.filter((h) => !clear.has(hexKey(h)) && hexDistance(h, { q: 0, r: 0 }) < spec.radius);
  for (let i = 0; i < tile.boulders && open.length; i++) {
    const at = open.splice(Math.floor(rng() * open.length), 1)[0];
    ground[hexKey(at)] = 'stone';
  }
  return ground;
}

/** A fight in a battle room: the squad along the south edge, the beast across the north, the ground built from `spec`. */
export function newRoomFight(config: Omit<ArenaConfig, 'board' | 'foeAt'>, spec: RoomSpec, seed: number): FightState {
  const roster = arenaRoster(config);
  const heroCount = roster.filter((r) => UNIT_KINDS[r.kind].side === 'hero').length;
  const slots = roomSlots(spec.radius, Math.max(1, heroCount));
  let h = 0;
  let f = 0;
  const units: Unit[] = roster.map((r) => makeUnit(r.id, r.kind, UNIT_KINDS[r.kind].side === 'hero' ? slots.heroes[h++] : slots.foes[f++ % slots.foes.length], r.name));
  outfit(units, config);
  const ground = roomGround(spec, seed, units.map((u) => u.hex));
  const s: FightState = {
    board: boardFrom(hexesInRange({ q: 0, r: 0 }, spec.radius), ground),
    units,
    round: 1,
    phase: 'plan',
    rng: seed >>> 0,
    explored: [],
    fog: spec.modifier === 'fog',
    ...(spec.modifier === 'fog' ? { sightCap: ROOM.fogSight } : {}),
  };
  updateExplored(s);
  planFoes(s);
  return s;
}
