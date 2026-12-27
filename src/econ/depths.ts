import { createRng } from '../rng';
import { ARTIFACTS, DEPTHS, ECON, type Amounts, type DepthDef, type ItemId, type ResId } from './data';
import type { Econ } from './economy';
import type { Place } from './world';

// Places that turn out to have more layers (economy sandbox, test-only): quarries go down into mines, and thickets go up
// into great trees. Only some of them hide more, and nobody can tell which: the only sign is that creatures come out of it.
// A Keeper works, explores and guards at once, and is best at their focus. There are three layers. The first is the place
// itself. Each of the others has to be found, and then cleared by the squad. If the creatures are left alone they overrun the place, and the squad has to win it back. The numbers are ECON.depth,
// and what is different for each kind of place is DEPTHS.

/** What the Keeper of such a place gives most of their time to. */
export type Focus = 'yield' | 'explore' | 'guard';
export const FOCUSES: Focus[] = ['yield', 'explore', 'guard'];

/** The last layer, with the boss. */
export const DEEPEST = 3;

export interface Depth {
  /** The deepest layer anyone has found, and the one its map shows: 1 is the place itself. */
  found: number;
  /** That layer has been found and never cleared. The work waits for it. */
  waiting: boolean;
  focus: Focus;
  /** How much of the search for the next layer is done, from 0 to 1. */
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

const FRESH: Depth = { found: 1, waiting: false, focus: 'yield', explored: 0, infested: 0, lost: 0, lying: {} };
/** What is particular to this kind of place, or undefined for one that never has more than one layer. */
export const depthDef = (p: Place): DepthDef | undefined => p.spot && DEPTHS[p.spot];
export const goesDeeper = (p: Place) => !!depthDef(p);
export const depthOf = (s: Econ, p: Place): Depth => s.depths[p.id] ?? FRESH;
export const withDepth = (s: Econ, p: Place, change: Partial<Depth>): Econ => ({ ...s, depths: { ...s.depths, [p.id]: { ...depthOf(s, p), ...change } } });

/** Whether there is a mine under a quarry, or a great tree in a thicket. The player is never told. */
export const hidesMore = (s: Econ, p: Place) => goesDeeper(p) && createRng(s.seed * 53 + p.id * 197 + 11)() < ECON.depth.share;

/** A new layer has been found and waits for the squad. */
export const layerWaits = (s: Econ, p: Place) => depthOf(s, p).waiting;
/** The creatures have taken it. */
export const isOverrun = (s: Econ, p: Place) => !s.holdings[p.id] && depthOf(s, p).lost > 0;
/** There is nothing more to find: the boss is dead, or the whole place was searched and it hides nothing. */
export const isSettled = (s: Econ, p: Place) => {
  const m = depthOf(s, p);
  return !m.waiting && (m.found === DEEPEST || m.explored >= 1);
};
/** Held, with more to find and creatures to keep out: here a Keeper has a focus. */
export const hasFocus = (s: Econ, p: Place) => goesDeeper(p) && !!s.holdings[p.id] && !layerWaits(s, p) && !isSettled(s, p);

/** How dangerous a place is as it stands. Only one with layers changes: when it is overrun, and with each layer found. */
export function dangerOf(s: Econ, p: Place): number {
  const { found, lost } = depthOf(s, p);
  if (found > 1) return Math.max(ECON.depth.dangerLeast[found - 1], p.danger + ECON.depth.dangerMore[found - 1]);
  return lost ? Math.max(ECON.hardDanger, p.danger) : p.danger;
}

/** The layers that are worked, or will be once the one that waits is cleared. */
export const workedLayers = (s: Econ, p: Place) => depthOf(s, p).found - (layerWaits(s, p) ? 1 : 0);

/** The share of a Keeper's yield bonus that they bring. All of it but where they have another focus. */
export const focusShare = (s: Econ, p: Place) => (hasFocus(s, p) && depthOf(s, p).focus !== 'yield' ? ECON.depth.offYield : 1);

/** How much of the search a day adds. `agility` is the Keeper's, as a share of the most there is, and null for nobody. */
export function exploreRate(s: Econ, p: Place, agility: number | null): number {
  if (agility === null || !hasFocus(s, p)) return 0;
  const { found, focus } = depthOf(s, p);
  return ((agility * (focus === 'explore' ? 1 : ECON.depth.offExplore)) / ECON.depth.exploreDays[found - 1]) * (s.items.includes('lantern') ? ECON.depth.lantern : 1);
}

/** The share of the creatures a Keeper with this much strength holds off. All of them with guarding as their focus. */
export const guardShare = (s: Econ, p: Place, strength: number | null) => (strength === null ? 0 : depthOf(s, p).focus === 'guard' ? 1 : strength * ECON.depth.offGuard);

/** How much an infestation grows in a day, or shrinks. Only where there is more, and never while a new layer waits. */
export function infestRate(s: Econ, p: Place, strength: number | null): number {
  if (!hasFocus(s, p) || !hidesMore(s, p)) return 0;
  if (strength !== null && depthOf(s, p).focus === 'guard') return -strength / ECON.depth.driveBackDays;
  return ((1 - guardShare(s, p, strength)) / ECON.depth.overrunDays) * (s.items.includes('bell') ? ECON.depth.bell : 1);
}

/** Artifacts nobody has: not camp, not a boss whose layer is found, not a visitor who has one to sell. */
export function freeArtifacts(s: Econ) {
  const spoken = new Set([...s.items, ...Object.values(s.depths).map((m) => m.artifact), s.visitor?.artifact]);
  return ARTIFACTS.filter((a) => !spoken.has(a.id));
}

/** What the boss will leave: more the more giants camp has cleared. An artifact comes up once in a game. */
export function prizeOf(s: Econ, p: Place, giants: number): Pick<Depth, 'artifact' | 'haul'> {
  const rng = createRng(s.seed * 71 + p.id * 389 + 5);
  const { artifactFirst, artifactPerGiant, artifactMost, haulGiants } = ECON.depth;
  const { haul, haulPerGiant } = depthDef(p)!;
  const free = freeArtifacts(s);
  if (free.length && rng() < Math.min(artifactMost, artifactFirst + giants * artifactPerGiant)) return { artifact: free[Math.floor(rng() * free.length)].id };
  const more = Math.min(giants, haulGiants);
  return { haul: Object.fromEntries((Object.entries(haul) as [ResId, number][]).map(([r, n]) => [r, n + Math.floor(more * (haulPerGiant[r] ?? 0))])) };
}
