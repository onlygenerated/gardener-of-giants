import { hexToPixel, neighbors, hexKey, hexesInRange, type Hex } from '../../hex/hex';

// The two boards a team can stand on against the giant. The giant is always at the top of the page. A board is a list of
// hexes in the order they go off, so a hex's place in the list is also its number on the board. No drawing here.

export type BoardId = 'rings' | 'rows';

export interface Spot {
  hex: Hex;
  /** Its lane, from the left, and how many hexes of the lane lie between it and the giant. */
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
export const WIDE = 6;
export const DEEP = 4;

/** How far around from straight up a hex lies, clockwise. */
const around = (h: Hex) => {
  const { x, y } = hexToPixel(h, 1);
  return (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
};
/** From the middle outward, and clockwise in each ring from the hex nearest the giant. */
const rings = Array.from({ length: RINGS + 1 }, (_, n) =>
  hexesInRange({ q: 0, r: 0 }, n).filter((h) => Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r)) === n).sort((a, b) => around(a) - around(b)),
).flat();
/** Lane by lane from the left, front to back. */
const rows = Array.from({ length: WIDE }, (_, q) => Array.from({ length: DEEP }, (_, d): Hex => ({ q, r: d - Math.floor(q / 2) }))).flat();

export const BOARDS: Record<BoardId, Board> = { rings: boardOf('rings', rings, -RINGS), rows: boardOf('rows', rows, 0) };
export const isFront = (b: Board, i: number) => b.spots[i].depth === 0;
