import { hexKey, neighbors, type Hex } from '../hex/hex';
import { walkable, type FightState } from './state';

/**
 * Steps from every walkable hex to `goal`, going round terrain that blocks moving (units are ignored, since
 * they move). The goal itself counts even if it is not walkable. Hexes that cannot reach it are missing.
 */
export function distanceField(s: FightState, goal: Hex): Map<string, number> {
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
