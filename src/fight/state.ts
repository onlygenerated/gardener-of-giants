import { cellAt, makeBoard, type Board, type Cell } from '../board/board';
import { TERRAIN, type TerrainId } from '../board/terrain';
import { hexDistance, hexEquals, hexKey, type Hex } from '../hex/hex';
import { UNIT_KINDS, type ActionId, type KindId, type Side } from './rules';

// Fight state is plain data, so a round can be resolved on a copy and a fight can be saved later.

export interface Action {
  type: ActionId;
  /** Moves: the offset from where the unit stands when the move starts. */
  by?: Hex;
  /** Shots and wind-ups: the id of the foe it aims at. */
  target?: string;
}

/** Hexes a wind-up marked, waiting for its strike at the first tick of the next round. */
export interface PendingStrike {
  strike: ActionId;
  hexes: Hex[];
  damage: number;
}

export interface Unit {
  id: string;
  kind: KindId;
  side: Side;
  name: string;
  hex: Hex;
  hp: number;
  maxHp: number;
  alive: boolean;
  plan: Action[];
  pending: PendingStrike | null;
}

export type Phase = 'plan' | 'won' | 'lost' | 'draw';

export interface FightState {
  board: Board;
  units: Unit[];
  round: number;
  phase: Phase;
  /** Seeded RNG state, advanced by the creatures' choices. */
  rng: number;
  /** Hex keys any hero has ever seen. Terrain there stays drawn; units are only shown while seen now. */
  explored: string[];
}

export function makeUnit(id: string, kind: KindId, at: Hex): Unit {
  const k = UNIT_KINDS[kind];
  return { id, kind, side: k.side, name: k.name, hex: { ...at }, hp: k.hp, maxHp: k.hp, alive: true, plan: [], pending: null };
}

export function unitById(s: FightState, id: string | null | undefined): Unit | undefined {
  return id ? s.units.find((u) => u.id === id) : undefined;
}

export function living(s: FightState, side?: Side): Unit[] {
  return s.units.filter((u) => u.alive && (!side || u.side === side));
}

export function foesOf(s: FightState, u: Unit): Unit[] {
  return s.units.filter((v) => v.alive && v.side !== u.side);
}

export function unitAt(s: FightState, h: Hex): Unit | undefined {
  return s.units.find((u) => u.alive && hexEquals(u.hex, h));
}

export function terrainAt(board: Board, h: Hex) {
  const c = cellAt(board, h);
  return c ? TERRAIN[c.terrain] : undefined;
}

/** On the board and not blocked by terrain. Units are checked separately. */
export function walkable(board: Board, h: Hex): boolean {
  const t = terrainAt(board, h);
  return !!t && !t.blocksMove;
}

export function cloneFight(s: FightState): FightState {
  return {
    ...s,
    units: s.units.map((u) => ({
      ...u,
      hex: { ...u.hex },
      plan: u.plan.map((a) => ({ ...a, by: a.by && { ...a.by } })),
      pending: u.pending && { ...u.pending, hexes: u.pending.hexes.map((h) => ({ ...h })) },
    })),
    explored: [...s.explored],
  };
}

/** The nearest of `list` to `from` (ties: lowest hp, then list order). */
export function nearest(from: Hex, list: Unit[]): Unit | undefined {
  let best: Unit | undefined;
  for (const v of list) {
    if (!best) best = v;
    else {
      const d = hexDistance(from, v.hex);
      const bd = hexDistance(from, best.hex);
      if (d < bd || (d === bd && v.hp < best.hp)) best = v;
    }
  }
  return best;
}

/**
 * A rectangle of hexes for a portrait phone: `cols` hexes per row, `rows` rows, odd rows shifted half a hex
 * right. Centered on 0,0 so row r runs from r = -half to +half.
 */
export function rectangleHexes(cols: number, rows: number): Hex[] {
  const out: Hex[] = [];
  const half = Math.floor(rows / 2);
  const left = -Math.floor(cols / 2);
  for (let r = -half; r < rows - half; r++) {
    const q0 = left - Math.floor(r / 2);
    for (let i = 0; i < cols; i++) out.push({ q: q0 + i, r });
  }
  return out;
}

/** Builds a board from a list of hexes and a map of hex keys to terrain (meadow where none is given). */
export function boardFrom(hexes: Hex[], terrain: Record<string, TerrainId>): Board {
  return makeBoard(hexes.map((h): Cell => ({ hex: h, terrain: terrain[hexKey(h)] ?? 'meadow' })));
}
