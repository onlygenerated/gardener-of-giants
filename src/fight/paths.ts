import { TERRAIN_IDS } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { hexKey, neighbors, type Hex } from '../hex/hex';
import { walkable, type FightState } from './state';

const BLOCKS_MOVE = TERRAIN_IDS.map((id) => TERRAIN[id].blocksMove);

/**
 * Steps from every walkable hex to `goal`, going round terrain that blocks moving (units are ignored, since
 * they move). The goal itself counts even if it is not walkable. Hexes that cannot reach it are missing.
 */
export function distanceField(s: FightState, goal: Hex): Map<string, number> {
  const layout = s.board.layout;
  const start = layout.index(goal.q, goal.r);
  if (start < 0) return distanceFieldOff(s, goal);
  // On the board: a walk over hex numbers with the neighbors worked out once (engine step 1).
  const terrain = s.board.terrain;
  const dist = new Int32Array(layout.size).fill(-1);
  dist[start] = 0;
  const out = new Map<string, number>([[hexKey(goal), 0]]);
  let frontier = [start];
  let d = 0;
  while (frontier.length) {
    d++;
    const next: number[] = [];
    for (const i of frontier) {
      for (let k = 0; k < 6; k++) {
        const n = layout.neighbors[i * 6 + k];
        if (n < 0 || dist[n] >= 0 || BLOCKS_MOVE[terrain[n]]) continue;
        dist[n] = d;
        out.set(hexKey(layout.hexes[n]), d);
        next.push(n);
      }
    }
    frontier = next;
  }
  return out;
}

/** The same for a goal off the board (it still counts): the walk by hex keys. */
function distanceFieldOff(s: FightState, goal: Hex): Map<string, number> {
  const out = new Map<string, number>([[hexKey(goal), 0]]);
  let frontier = [goal];
  let d = 0;
  while (frontier.length) {
    d++;
    const next: Hex[] = [];
    for (const h of frontier) {
      for (const n of neighbors(h)) {
        const k = hexKey(n);
        if (out.has(k) || !walkable(s.board, n)) continue;
        out.set(k, d);
        next.push(n);
      }
    }
    frontier = next;
  }
  return out;
}
