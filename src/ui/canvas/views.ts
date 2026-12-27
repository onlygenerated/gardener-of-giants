import type { SpriteId } from '../../art/sprites';
import { withGround, type Board } from '../../board/board';
import { hexKey, type Hex } from '../../hex/hex';
import type { MoveOption } from '../../fight/plan';
import type { KindId, Side } from '../../fight/rules';

// What the canvas board draws, as plain data the screens hand it (engine step 4: one board for every screen).

export interface UnitView {
  id: string;
  kind: KindId;
  side: Side;
  name: string;
  hex: Hex;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** The Hunter's mark is on it: hero hits do more until the round ends. */
  marked?: boolean;
  /** Alight from an Ember spear hit (milestone 12). */
  burning?: boolean;
  /** Full of burrs (economy sandbox). */
  slowed?: boolean;
  /** A creature hiding in vines: not drawn, as if it were in the fog. */
  hidden?: boolean;
  /** Fast (step F3): two moves to a hero's one. Drawn with a small double chevron. */
  fast?: boolean;
}

export interface PlanView {
  id: string;
  kind: KindId;
  path: Hex[];
  ghost: Hex | null;
}

export interface AimView {
  key: string;
  from: Hex;
  to: Hex;
  clear: boolean;
  /** A shot or a mark goes at a foe, a salve at a hero. */
  kind: 'shot' | 'mark' | 'heal';
}

/**
 * A hero's current target (milestone 17): a line from the hero to the creature it goes for, or to the hex it was sent to.
 * The player's own picks are drawn bolder than the heroes' own.
 */
export interface TargetView {
  key: string;
  from: Hex;
  to: Hex;
  /** The player chose it: a tap on a creature, or an order. */
  ordered: boolean;
  /** A "go here" spot rather than a creature. */
  spot: boolean;
}

/** A planned bomb: the hexes it will cover. */
export interface BlastView {
  key: string;
  hexes: Hex[];
  damage: number;
}

/** A hex or hero the armed Bomb, Salve or Cut can be aimed at, or a creature a pressed attack button can go at. */
export interface PickView {
  hex: Hex;
  kind: 'bomb' | 'heal' | 'cut' | 'target';
}

/** A hero that will end the round in a spore patch, and what that costs it. */
export interface HazardView {
  hex: Hex;
  damage: number;
}

export interface StrikeView {
  key: string;
  hexes: Hex[];
  side: Side;
}

export interface ShotView {
  key: string;
  from: Hex;
  angle: number;
  /** In hex sizes. */
  length: number;
  side: Side;
  hit: boolean;
}

export interface FloaterView {
  key: string;
  hex: Hex;
  text: string;
  kind: 'damage' | 'heal';
}

export interface MarkView {
  hexes: Hex[];
  damage: number;
}

/** A chamber's feature (the mouth, a bloom, a memory, the heart, a lookout), drawn once its hex has been seen. */
export interface FeatureView {
  hex: Hex;
  sprite: SpriteId;
}

/** A place on the overland with something to do. A calling place asks for a visit now: it gets a pulsing ring and a dot. */
export interface PlaceView {
  hex: Hex;
  sprite: SpriteId;
  label: string;
  calling: boolean;
  /** A giant's corpse: drawn in flesh colors, so it stands out from ordinary places. */
  giant?: boolean;
  /** Seen from afar and nothing more: a gray hex with a question mark. */
  unknown?: boolean;
  /** Camp has an outpost here: a small hut is drawn on it. */
  outpost?: boolean;
  /** Drawn larger than its hex by this much. */
  scale?: number;
  /** A second line under the label in the playtest view's blue: what the player is not told. */
  test?: string;
}

/** Where the active hero can move next (the test arena): solid for a Step, a ring for a Dash. */
export type MoveView = MoveOption;

/**
 * A token. The overland's squad is one token with every hero's glyph side by side (`party`) and a thin health bar each
 * (`bars`, as shares of their most) instead of one.
 */
export interface TokenView extends UnitView {
  party?: KindId[];
  bars?: number[];
}

/** Vines cut so far in a shown turn, as ground: the same cuts give the same board, so the canvas draws the ground once. */
const cutBoards = new WeakMap<Board, Map<string, Board>>();
export function withCuts(board: Board, cuts: Hex[]): Board {
  if (!cuts.length) return board;
  let byCuts = cutBoards.get(board);
  if (!byCuts) cutBoards.set(board, (byCuts = new Map()));
  const key = cuts.map(hexKey).join(' ');
  let out = byCuts.get(key);
  if (!out) {
    if (byCuts.size > 16) byCuts.clear();
    byCuts.set(key, (out = withGround(board, cuts.map((h) => [h, 'cutVines'] as const))));
  }
  return out;
}


/** Something to pick up. With an icon (a path on a 24 by 24 grid) and an amount it says what it is worth. */
export interface FindView {
  hex: Hex;
  icon?: string;
  amount?: number;
}
