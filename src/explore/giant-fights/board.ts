import { neighbors, hexKey, hexesInRange, type Hex } from '../../hex/hex';

// The two boards a team can stand on against the giant. The giant is always at the top of the page. A board is a list of
// hexes, column by column from the left. The order they go off in, and so their numbers, is the player's choice. No drawing here.

export type BoardId = 'rings' | 'rows';

export interface Spot {
  hex: Hex;
  /** Its column, from the left, and how many hexes of the column lie between it and the giant. */
  lane: number;
  depth: number;
}
export interface Board {
  id: BoardId;
  spots: Spot[];
  lanes: number;
  /** For each spot, the spots right beside it: up to six. */
  beside: number[][];
}

function boardOf(id: BoardId, hexes: Hex[], left: number): Board {
  const spots = hexes.map((hex): Spot => ({ hex, lane: hex.q - left, depth: hexes.filter((x) => x.q === hex.q && x.r < hex.r).length }));
  const at = new Map(hexes.map((h, i) => [hexKey(h), i]));
  return {
    id, spots, lanes: Math.max(...spots.map((x) => x.lane)) + 1,
    beside: hexes.map((h) => neighbors(h).map((n) => at.get(hexKey(n))).filter((i): i is number => i !== undefined)),
  };
}

export const RINGS = 2;
export const WIDE = 5;
export const DEEP = 4;

const rings = hexesInRange({ q: 0, r: 0 }, RINGS).sort((a, b) => a.q - b.q || a.r - b.r);
const rows = Array.from({ length: WIDE }, (_, q) => Array.from({ length: DEEP }, (_, d): Hex => ({ q, r: d - Math.floor(q / 2) }))).flat();

export const BOARDS: Record<BoardId, Board> = { rings: boardOf('rings', rings, -RINGS), rows: boardOf('rows', rows, 0) };
export const isFront = (b: Board, i: number) => b.spots[i].depth === 0;

/** The order hexes go off in. As it starts, column by column, left to right, and top to bottom in each. */
export interface Order {
  /** Row by row. A row is all hexes equally far from the front, so on the rings it bends with the edge. */
  byRow: boolean;
  fromRight: boolean;
  fromBottom: boolean;
}
export const FIRST_ORDER: Order = { byRow: false, fromRight: false, fromBottom: false };
/** The place of each spot in the order, from 0. Its number on the board is one more. */
export function placesOf(b: Board, o: Order): number[] {
  const across = (x: Spot) => (o.fromRight ? -x.lane : x.lane);
  const down = (x: Spot) => (o.fromBottom ? -x.depth : x.depth);
  const inOrder = b.spots.map((_, i) => i).sort((i, j) => {
    const [x, y] = [b.spots[i], b.spots[j]];
    const [side, deep] = [across(x) - across(y), down(x) - down(y)];
    return o.byRow ? deep || side : side || deep;
  });
  const places: number[] = [];
  inOrder.forEach((spot, n) => (places[spot] = n));
  return places;
}
export const orderText = (o: Order) => {
  const [side, deep] = [o.fromRight ? 'right to left' : 'left to right', o.fromBottom ? 'bottom to top' : 'top to bottom'];
  return o.byRow ? `row by row, ${deep}, and ${side} in each` : `column by column, ${side}, and ${deep} in each`;
};
