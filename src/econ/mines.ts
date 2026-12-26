import { createRng } from '../rng';
import { ARTIFACTS, ECON, type Amounts, type ItemId, type ResId } from './data';
import type { Econ } from './economy';
import type { Place } from './world';

// Quarries that turn out to be mines (economy sandbox, test-only). Some quarries hide a tunnel, and nobody can tell which:
// the only sign is that creatures come up from below. A Keeper mines, explores and guards at once, and is best at their
// focus. A mine has three layers. The first is the quarry. Each of the others has to be found, and then cleared by the
// squad. If the creatures are left alone they overrun the place, and the squad has to win it back. The numbers are ECON.mine.

/** What a quarry's Keeper gives most of their time to. */
export type Focus = 'yield' | 'explore' | 'guard';
export const FOCUSES: Focus[] = ['yield', 'explore', 'guard'];

/** The bottom layer, with the boss. */
export const DEEPEST = 3;

export interface Mine {
  /** The deepest layer anyone has found, and the one its map shows: 1 is the quarry itself. */
  found: number;
  /** That layer has been found and never cleared. Mining waits for it. */
  waiting: boolean;
  focus: Focus;
  /** How much of the search for what lies below is done, from 0 to 1. */
  explored: number;
  /** From 0 to 1, when it is overrun. */
  infested: number;
  /** Times it was overrun since this layer was found. Each time the squad finds a new map. */
  lost: number;
  /** What the squad had left lying in the map before this one. It lies in the new one. */
  lying: Amounts;
  /** What the boss leaves: an artifact, or a haul to carry out. Settled when its layer is found. */
  artifact?: ItemId;
  haul?: Amounts;
}

const FRESH: Mine = { found: 1, waiting: false, focus: 'yield', explored: 0, infested: 0, lost: 0, lying: {} };
export const isQuarry = (p: Place) => p.spot === 'quarry';
export const mineOf = (s: Econ, p: Place): Mine => s.mines[p.id] ?? FRESH;
export const withMine = (s: Econ, p: Place, change: Partial<Mine>): Econ => ({ ...s, mines: { ...s.mines, [p.id]: { ...mineOf(s, p), ...change } } });

/** Whether there is a mine under a quarry. The player is never told. */
export const hidesMine = (s: Econ, p: Place) => isQuarry(p) && createRng(s.seed * 53 + p.id * 197 + 11)() < ECON.mine.share;

/** A new layer has been found and waits for the squad. */
export const tunnelAt = (s: Econ, p: Place) => mineOf(s, p).waiting;
/** The creatures have taken it. */
export const isOverrun = (s: Econ, p: Place) => !s.holdings[p.id] && mineOf(s, p).lost > 0;
/** There is nothing more to find: the boss is dead, or the whole quarry was searched and nothing lies below. */
export const isSettled = (s: Econ, p: Place) => {
  const m = mineOf(s, p);
  return !m.waiting && (m.found === DEEPEST || m.explored >= 1);
};
/** Held, with more to find and creatures to keep out: here a Keeper has a focus. */
export const hasFocus = (s: Econ, p: Place) => isQuarry(p) && !!s.holdings[p.id] && !tunnelAt(s, p) && !isSettled(s, p);

/** How dangerous a place is as it stands. Only a quarry changes: when it is overrun, and the deeper it goes. */
export function dangerOf(s: Econ, p: Place): number {
  const { found, lost } = mineOf(s, p);
  if (found > 1) return Math.max(ECON.mine.dangerLeast[found - 1], p.danger + ECON.mine.dangerMore[found - 1]);
  return lost ? Math.max(ECON.hardDanger, p.danger) : p.danger;
}

/** The layers that are worked, or will be once the one that waits is cleared. */
export const mined = (s: Econ, p: Place) => mineOf(s, p).found - (tunnelAt(s, p) ? 1 : 0);

/** The share of a Keeper's yield bonus that they bring. All of it anywhere but in a quarry where they do something else. */
export const mineShare = (s: Econ, p: Place) => (hasFocus(s, p) && mineOf(s, p).focus !== 'yield' ? ECON.mine.offYield : 1);

/** How much of the search a day adds. `agility` is the Keeper's, as a share of the most there is, and null for nobody. */
export function exploreRate(s: Econ, p: Place, agility: number | null): number {
  if (agility === null || !hasFocus(s, p)) return 0;
  const { found, focus } = mineOf(s, p);
  return ((agility * (focus === 'explore' ? 1 : ECON.mine.offExplore)) / ECON.mine.exploreDays[found - 1]) * (s.items.includes('lantern') ? ECON.mine.lantern : 1);
}

/** The share of the creatures a Keeper with this much strength holds off. All of them with guarding as their focus. */
export const guardShare = (s: Econ, p: Place, strength: number | null) => (strength === null ? 0 : mineOf(s, p).focus === 'guard' ? 1 : strength * ECON.mine.offGuard);

/** How much an infestation grows in a day, or shrinks. Only over a mine, and never while a tunnel waits. */
export function infestRate(s: Econ, p: Place, strength: number | null): number {
  if (!hasFocus(s, p) || !hidesMine(s, p)) return 0;
  if (strength !== null && mineOf(s, p).focus === 'guard') return -strength / ECON.mine.driveBackDays;
  return ((1 - guardShare(s, p, strength)) / ECON.mine.overrunDays) * (s.items.includes('bell') ? ECON.mine.bell : 1);
}

/** Artifacts nobody has: not camp, not a boss whose layer is found, not a visitor who has one to sell. */
export function freeArtifacts(s: Econ) {
  const spoken = new Set([...s.items, ...Object.values(s.mines).map((m) => m.artifact), s.visitor?.artifact]);
  return ARTIFACTS.filter((a) => !spoken.has(a.id));
}

/** What the boss will leave: more the more giants camp has cleared. An artifact comes up once in a game. */
export function prizeOf(s: Econ, p: Place, giants: number): Pick<Mine, 'artifact' | 'haul'> {
  const rng = createRng(s.seed * 71 + p.id * 389 + 5);
  const { artifactFirst, artifactPerGiant, artifactMost, haul, haulPerGiant, haulGiants } = ECON.mine;
  const free = freeArtifacts(s);
  if (free.length && rng() < Math.min(artifactMost, artifactFirst + giants * artifactPerGiant)) return { artifact: free[Math.floor(rng() * free.length)].id };
  const more = Math.min(giants, haulGiants);
  return { haul: Object.fromEntries((Object.entries(haul) as [ResId, number][]).map(([r, n]) => [r, n + Math.floor(more * (haulPerGiant[r] ?? 0))])) };
}
