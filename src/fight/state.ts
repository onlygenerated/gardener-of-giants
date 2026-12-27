import { isEdge, makeBoard, terrainOf, type Board, type Cell } from '../board/board';
import { TERRAIN, type TerrainId } from '../board/terrain';
import { hexDistance, hexEquals, hexKey, type Hex } from '../hex/hex';
import { UNIT_KINDS, type ActionId, type KindId, type Side, type Trait } from './rules';

// Fight state is plain data, so a round can be resolved on a copy and a fight can be saved later.

export interface Action {
  type: ActionId;
  /** Moves: the offset from where the unit stands when the move starts. */
  by?: Hex;
  /** Moves: extra ticks the move costs for the roots it enters, worked out when it was planned. */
  drag?: number;
  /** Shots, wind-ups, marks and salves: the id of the unit it aims at. */
  target?: string;
  /** Bombs: the hex it is thrown at. */
  at?: Hex;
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
  /** `name` is a person's own, such as Fern, and not what they are, such as the Hunter (economy sandbox). See `called`. */
  named?: boolean;
  hex: Hex;
  hp: number;
  maxHp: number;
  alive: boolean;
  plan: Action[];
  pending: PendingStrike | null;
  /** The Hunter marked this foe: hero hits on it do more until the round ends. */
  marked: boolean;
  /** It struck from hiding this round, so it can be seen until a round passes without it attacking. */
  exposed?: boolean;
  /** What is left of its limited actions this fight, such as the Brewer's bombs and salves. */
  stock: Partial<Record<ActionId, number>>;
  /** The actions it can use. A hero's weapon from camp swaps its shots; otherwise its kind's list. */
  kit: ActionId[];
  /** Taken off every hit to a least of 1: its kind's armor, or the armor a hero wears from camp. */
  armor: number;
  /** Its traits (sight and waking hooks, see TRAITS). None yet in play. */
  traits?: Trait[];
  /** The squad's leader strikes first (milestone 8): this much extra damage on its first hit of the fight, then gone. */
  firstStrike?: number;
  /** Rounds of burning left (milestone 12). Burning units take damage as each round ends. */
  burning?: number;
  /** Rounds of being slowed left (a burr bomb, economy sandbox). */
  slowed?: number;
  /** Its shots set moss and fungus creatures burning (the Ember spear). */
  ignites?: boolean;
  /** Level-up path bonuses (milestone 12): more damage on every shot, more on the Hunter's mark, more from a salve. */
  shotBonus?: number;
  markBonus?: number;
  healBonus?: number;
  /** More damage on shots alone, not on blows (economy sandbox). */
  aimBonus?: number;
  /** Rounds longer their burr bomb slows (economy sandbox). */
  slowBonus?: number;
  /** Taken off each blow and shot, never below 1: a hungry squad (economy sandbox). */
  weak?: number;
}

/** What camp hands a hero for one fight (milestone 6). Anything left out is the kind's own value. */
export interface HeroGear {
  kit?: ActionId[];
  armor?: number;
  /** Added to the kind's hit points, negative for heavy armor. */
  hpBonus?: number;
  /** The Brewer's flasks: replaces the kind's per-fight stock. */
  stock?: Partial<Record<ActionId, number>>;
  /** The weapon sets moss and fungus creatures burning (milestone 12). */
  ignites?: boolean;
  /** The weapons in hand (two weapon slots): ids, the same one twice for a two-handed weapon, null for an empty hand. */
  melee?: string | null;
  ranged?: string | null;
  /** Weapons in the bag (Dec 17): the hero's other weapons, carried on the way, to change into inside a corpse. */
  spares?: string[];
  /** From the hero's level-up path (milestone 12). Shots do this much more; the Hunter's mark and the Brewer's salve do more. */
  shotBonus?: number;
  markBonus?: number;
  healBonus?: number;
  slowBonus?: number;
  aimBonus?: number;
  /** The person's own name, in place of the kind's (economy sandbox). */
  name?: string;
  /** Hexes the hero sees farther on the maps (the Lookout). Fights have no fog, so only the Mossback uses it. */
  sightBonus?: number;
  /** Taken off each blow and shot, never below 1: a hungry squad (economy sandbox). */
  weak?: number;
}

/** `retreated`: a hero left by the board edge and the squad pulled out. The fight is over and the survivors go home. */
export type Phase = 'plan' | 'won' | 'lost' | 'draw' | 'retreated';

export interface FightState {
  board: Board;
  units: Unit[];
  round: number;
  phase: Phase;
  /** Seeded RNG state, advanced by the creatures' choices. */
  rng: number;
  /** Hex keys any hero has ever seen. Terrain there stays drawn; units are only shown while seen now. */
  explored: string[];
  /** False in the open test arena: every hex is always seen. Missing means fog is on. */
  fog?: boolean;
  /** The way pollen clouds drift each round (milestone 10), as a hex step. Missing means nothing drifts. */
  wind?: Hex;
  /** Set when the fight uses the turn-order system (src/fight/turns.ts) instead of simultaneous rounds. */
  turns?: TurnClock;
  /**
   * The open dungeon inside a corpse (milestone 16, src/corpse/dungeon.ts): one turn-order clock for the whole map that never
   * ends in a win or a draw. Creatures come and go, only the squad falling ends it, and spore vents hurt on the step in
   * (the dungeon's own rule) rather than as a round ends.
   */
  open?: boolean;
  /** Units that take no turns for now: creatures asleep in their chamber in the open dungeon. */
  idle?: string[];
}

/**
 * The turn-order system's clock. Each unit acts when its own clock is the lowest. `round` on the fight still counts every
 * FIGHT.roundTicks of clock time, so spores, pollen, burning and the draw keep their pace.
 */
export interface TurnClock {
  /** The tick each unit's next turn comes up. */
  clocks: Record<string, number>;
  /** Ticks spent and turns taken by each unit, to guess the order further ahead. */
  spent: Record<string, number>;
  acts: Record<string, number>;
  /** The tick of the latest turn. */
  time: number;
  /** Foe id to the tick the Hunter's mark on it wears off. */
  markedUntil: Record<string, number>;
  /** Who struck or wound up, and who moved, since the last round boundary: that gives away a creature that hides. */
  attacked: string[];
  moved: string[];
  /** The tick each creature's last wind-up struck, so it rests a while before the next. */
  struckAt: Record<string, number>;
  /** How often each person with a name of their own took each action, which is what they learn from (economy sandbox). */
  used?: Record<string, Partial<Record<ActionId, number>>>;
}

export function makeUnit(id: string, kind: KindId, at: Hex, name?: string): Unit {
  const k = UNIT_KINDS[kind];
  return { id, kind, side: k.side, name: name ?? k.name, hex: { ...at }, hp: k.hp, maxHp: k.hp, alive: true, plan: [], pending: null, marked: false, stock: { ...k.stock }, kit: [...k.actions], armor: k.armor ?? 0 };
}

/** How to speak of a unit: "the Hunter", or just "Fern" for someone with a name of their own. `start`: at the start of a sentence. */
export const called = (u: { name: string; named?: boolean }, start = false): string => (u.named ? u.name : `${start ? 'The' : 'the'} ${u.name}`);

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
  const id = terrainOf(board, h);
  return id ? TERRAIN[id] : undefined;
}

/** On the board and not blocked by terrain. Units are checked separately. */
export function walkable(board: Board, h: Hex): boolean {
  const t = terrainAt(board, h);
  return !!t && !t.blocksMove;
}

/** The hexes a hero can retreat from: every hex on the rim of the board. */
export function retreatHexes(s: FightState): Hex[] {
  return s.board.cells.map((c) => c.hex).filter((h) => isEdge(s.board, h));
}

/** A hero standing on `h` can retreat: the rim of the board. The open dungeon has no retreat: the squad simply walks away. */
export function canRetreatFrom(s: FightState, h: Hex): boolean {
  return !s.open && isEdge(s.board, h);
}

export function cloneFight(s: FightState): FightState {
  return {
    ...s,
    wind: s.wind && { ...s.wind },
    units: s.units.map((u) => ({
      ...u,
      hex: { ...u.hex },
      plan: u.plan.map((a) => ({ ...a, by: a.by && { ...a.by }, at: a.at && { ...a.at } })),
      stock: { ...u.stock },
      kit: [...u.kit],
      pending: u.pending && { ...u.pending, hexes: u.pending.hexes.map((h) => ({ ...h })) },
    })),
    explored: [...s.explored],
    idle: s.idle && [...s.idle],
    turns: s.turns && {
      ...s.turns,
      clocks: { ...s.turns.clocks },
      spent: { ...s.turns.spent },
      acts: { ...s.turns.acts },
      markedUntil: { ...s.turns.markedUntil },
      struckAt: { ...s.turns.struckAt },
      attacked: [...s.turns.attacked],
      moved: [...s.turns.moved],
    },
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
 * A rectangle of flat-top hexes: `cols` straight columns, `rows` hexes down each, odd columns (counting the left one
 * as 0) shifted half a hex down. Listed row by row, top to bottom, so the hex at column c of row w is at w * cols + c.
 * Centered near 0,0.
 */
export function rectangleHexes(cols: number, rows: number): Hex[] {
  const out: Hex[] = [];
  const half = Math.floor(rows / 2);
  const left = -Math.floor(cols / 2);
  for (let w = 0; w < rows; w++) {
    for (let c = 0; c < cols; c++) out.push({ q: left + c, r: w - half - Math.floor(c / 2) - Math.floor(left / 2) });
  }
  return out;
}

/** Builds a board from a list of hexes and a map of hex keys to terrain (meadow where none is given). */
export function boardFrom(hexes: Hex[], terrain: Record<string, TerrainId>): Board {
  return makeBoard(hexes.map((h): Cell => ({ hex: h, terrain: terrain[hexKey(h)] ?? 'meadow' })));
}
