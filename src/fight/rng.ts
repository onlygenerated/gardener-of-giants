import type { FightState } from './state';

// The fight's own seeded random numbers (mulberry32, as in src/rng.ts), with the state kept in the fight
// so a fight replays exactly from a saved copy.

export function nextRand(s: FightState): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
