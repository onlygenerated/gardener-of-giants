import { hexDistance, hexKey, hexToPixel, hexesInRange, neighbors } from '../../hex/hex';
import { BOARDS, placesOf, type Board, type Order } from '../giant-fights/board';
import type { Rules } from './versions';

// The hexes of the lab: the game's rings, and the same rings with the giant in the middle. Also the playbooks, which are
// firing orders with a bonus. No drawing here.

const O = { q: 0, r: 0 };
/** The giant stands on the middle hex. A lane is one of 12 directions around it, clockwise from the top. Depth 0 is right beside it. */
function around(): Board {
  const hexes = hexesInRange(O, 2).filter((h) => hexDistance(h, O) > 0);
  const at = new Map(hexes.map((h, i) => [hexKey(h), i]));
  const spots = hexes.map((hex) => {
    const p = hexToPixel(hex, 1);
    return { hex, lane: (Math.round((Math.atan2(p.x, -p.y) * 6) / Math.PI) + 12) % 12, depth: hexDistance(hex, O) - 1 };
  });
  return { id: 'rings', spots, lanes: 12, beside: hexes.map((h) => neighbors(h).map((n) => at.get(hexKey(n))).filter((i): i is number => i !== undefined)) };
}
export const AROUND = around();
export const boardFor = (r: Rules): Board => (r.turns ? AROUND : BOARDS.rings);
/** How many of the 12 directions lie between two of them. */
export const turnBetween = (a: number, b: number) => Math.min((a - b + 12) % 12, (b - a + 12) % 12);
/** Which side of the giant a direction is on, when it faces another. */
export const sideOf = (lane: number, face: number): 'face' | 'side' | 'back' => {
  const d = turnBetween(lane, face);
  return d <= 1 ? 'face' : d >= 4 ? 'back' : 'side';
};

export type PlayId = 'out' | 'in' | 'zigzag' | 'front' | 'cover' | 'path';
export const PLAYS: { id: PlayId; name: string; does: string; order: string }[] = [
  { id: 'out', name: 'Middle out', order: 'From the middle hex to the edge', does: 'The first 4 pieces do 2x' },
  { id: 'in', name: 'Spiral in', order: 'Around the edge, then in to the middle', does: 'Each piece adds 0.1x to all after it' },
  { id: 'zigzag', name: 'Zigzag', order: 'Down one column and up the next', does: 'Every 4th piece goes off twice' },
  { id: 'front', name: 'Front first', order: 'From the front to the back', does: 'Pieces on front hexes do 2.5x' },
  { id: 'cover', name: 'Cover', order: 'From the back to the front', does: 'Its attack does 0.5x' },
  { id: 'path', name: 'Your path', order: 'Along a path you draw over 8 hexes, then the rest', does: 'Each hex with someone on it adds 0.2x to the next' },
];

const rings = BOARDS.rings;
const angle = (i: number) => {
  const p = hexToPixel(rings.spots[i].hex, 1);
  return (Math.atan2(p.x, -p.y) + 2 * Math.PI) % (2 * Math.PI);
};
const far = (i: number) => hexDistance(rings.spots[i].hex, O);
const all = rings.spots.map((_, i) => i);
const by = (...keys: ((i: number) => number)[]) => [...all].sort((a, b) => keys.reduce((n, k) => n || k(a) - k(b), 0));
const FIXED: Record<Exclude<PlayId, 'path'>, number[]> = {
  out: by(far, angle),
  in: by((i) => -far(i), angle),
  zigzag: by((i) => rings.spots[i].lane, (i) => (rings.spots[i].lane % 2 ? -1 : 1) * rings.spots[i].depth),
  front: by((i) => rings.spots[i].depth, (i) => rings.spots[i].lane),
  cover: by((i) => -rings.spots[i].depth, (i) => rings.spots[i].lane),
};
/** The hexes in the order a playbook sets them off. */
export const spotsIn = (play: PlayId, path: number[]) => (play === 'path' ? [...path, ...FIXED.zigzag.filter((i) => !path.includes(i))] : FIXED[play]);

const toPlaces = (inOrder: number[]) => {
  const places: number[] = [];
  inOrder.forEach((spot, n) => (places[spot] = n));
  return places;
};
/** The place of each hex in the order, from 0. Around the giant it starts in front of its face. */
export function placesFor(r: Rules, order: Order, face: number, play: PlayId, path: number[]): number[] {
  if (r.plays) return toPlaces(spotsIn(play, path));
  if (!r.turns) return placesOf(rings, order);
  return placesOf({ ...AROUND, spots: AROUND.spots.map((x) => ({ ...x, lane: (x.lane - face + 12) % 12 })) }, order);
}
