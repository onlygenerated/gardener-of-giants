import { generateCorpse, rerollRoom, type GenMap } from './generate';
import { GEN, MOSSBACK_RECIPES, type RoomRecipe } from './recipes';

// The fairness check (side track G3): before the squad reaches a fight room, the automatic planner plays it. A room the
// planner cannot win often enough is rolled again (its ground and creatures, not its place), up to a limit, so wins land
// near 80 to 90 percent. It is a gate on generation, not a metrics project: the one number it reports is how many rolls
// each room needed. Who plays the room is passed in (the lab plays it with its own squad), so this file stays free of the
// dungeon, and a test can hand in a player that always loses.

/** Plays fight room `room` of `map` once, with `play` seeding the fight. True when the squad wins. */
export type RoomPlayer = (map: GenMap, room: string, play: number) => boolean;

export interface RoomCheck {
  id: string;
  /** Times the room was rolled again: until it passed, or GEN.fairRerolls when it never did. */
  rerolls: number;
  /** The planner's wins and plays on the roll that stays. */
  wins: number;
  plays: number;
  passed: boolean;
}

export interface FairMap {
  map: GenMap;
  rooms: RoomCheck[];
  /** Rerolls over every room. */
  rerolls: number;
}

/** The generated map for a seed with every fight room checked by `player`, in recipe order. Deterministic for a seed and player. */
export function fairCorpse(seed: number, player: RoomPlayer, recipes: RoomRecipe[] = MOSSBACK_RECIPES): FairMap {
  let map = generateCorpse(seed, recipes);
  const rooms: RoomCheck[] = [];
  for (const id of map.chambers.filter((c) => c.fight).map((c) => c.id)) {
    let best: { map: GenMap; wins: number; plays: number } | null = null;
    let n = 0;
    for (; n <= GEN.fairRerolls; n++) {
      const roll = n === 0 ? map : rerollRoom(map, id, n, recipes);
      if (!roll) continue;
      const { wins, plays } = score((p) => player(roll, id, playSeed(seed, id, n, p)));
      if (!best || wins > best.wins) best = { map: roll, wins, plays };
      if (wins >= GEN.fairWins) break;
    }
    map = best!.map;
    rooms.push({ id, rerolls: Math.min(n, GEN.fairRerolls), wins: best!.wins, plays: best!.plays, passed: best!.wins >= GEN.fairWins });
  }
  return { map, rooms, rerolls: rooms.reduce((a, r) => a + r.rerolls, 0) };
}

/** Plays a room up to GEN.fairPlays times, stopping as soon as it has passed or can no longer pass. */
function score(play: (p: number) => boolean): { wins: number; plays: number } {
  let wins = 0;
  let plays = 0;
  while (plays < GEN.fairPlays && wins < GEN.fairWins && wins + (GEN.fairPlays - plays) >= GEN.fairWins) {
    if (play(plays)) wins++;
    plays++;
  }
  return { wins, plays };
}

/** The seed of one play: different for every seed, room, roll and play, and the same every time for those four. */
function playSeed(seed: number, id: string, n: number, p: number): number {
  let h = (seed ^ 0x51ed27) >>> 0;
  for (const x of [...id].map((c) => c.charCodeAt(0)).concat(n, p)) h = (Math.imul(h ^ x, 0x01000193) + 0x9e3779b9) >>> 0;
  return h;
}
