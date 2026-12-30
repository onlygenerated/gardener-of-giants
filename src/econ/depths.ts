import { createRng } from '../rng';
import { ARTIFACTS, DEPTHS, ECON, SIZES, type Amounts, type DepthDef, type ItemId, type ResId } from './data';
import type { Econ } from './economy';
import { worldOf, type Place } from './world';

// Places that turn out to have more layers (the game's economy): quarries go down into mines, and thickets go up
// into great trees. Only some of them hide more, and nobody can tell which: the only sign is that creatures come out of it.
// A Keeper works, explores and guards at once, and is best at their focus. There are three layers, which the player reads as
// levels. The first is the place itself. Each of the others has to be found, and then cleared by the squad. Every layer has a
// map of its own for the whole game, with stairs to the next one, and the only way in and out is the entrance of the first.
//
// Work goes on in the layers that are clear while a new one waits, and so do the creatures. If they are left alone they
// overrun the place. Then nothing is worked until the squad has cleared the deepest layer found. A few large places far
// from camp have their second layer open from the start. The numbers are ECON.depth, and what is different for each kind
// of place is DEPTHS.

/** What the Keeper of such a place gives most of their time to. */
export type Focus = 'yield' | 'explore' | 'guard';
export const FOCUSES: Focus[] = ['yield', 'explore', 'guard'];

/** The last layer, with the boss. */
export const DEEPEST = 3;

export interface Depth {
  /** The deepest layer there is a way to: 1 is the place itself. */
  found: number;
  /** That layer has never been cleared. Those before it are worked meanwhile. */
  waiting: boolean;
  focus: Focus;
  /** How much of the search for the next layer is done, from 0 to 1. */
  explored: number;
  /** From 0 to 1, when it is overrun. */
  infested: number;
  /** Times it was overrun since this layer was found. */
  lost: number;
  /** What the boss leaves: an artifact, or a haul to carry out. Settled when its layer is found. */
  artifact?: ItemId;
  haul?: Amounts;
}

const FRESH: Depth = { found: 1, waiting: false, focus: 'yield', explored: 0, infested: 0, lost: 0 };
const OPEN: Depth = { ...FRESH, found: 2, waiting: true };
/** What is particular to this kind of place, or undefined for one that never has more than one layer. */
export const depthDef = (p: Place): DepthDef | undefined => p.spot && DEPTHS[p.spot];
export const goesDeeper = (p: Place) => !!depthDef(p);
export const depthOf = (s: Econ, p: Place): Depth => s.depths[p.id] ?? (startsOpen(s, p) ? OPEN : FRESH);
export const withDepth = (s: Econ, p: Place, change: Partial<Depth>): Econ => ({ ...s, depths: { ...s.depths, [p.id]: { ...depthOf(s, p), ...change } } });

/** Whether there is a mine under a quarry, or a great tree in a thicket. The player is never told. */
export const hidesMore = (s: Econ, p: Place) => goesDeeper(p) && (drawnDeep(s.seed, p) || (s.depths[p.id]?.found ?? 1) > 1 || (!!s.tune?.sureMine && p.id === sureMine(s.seed)));
const drawnDeep = (seed: number, p: Place) => createRng(seed * 53 + p.id * 197 + 11)() < ECON.depth.share;
/** Where a game is sure to have a mine near camp (Tune.sureMine): under one of its two nearest quarries, the farther one if neither was drawn. */
function sureMine(seed: number): number | undefined {
  const [a, b] = worldOf(seed).places.filter((p) => p.spot === 'quarry');
  return !a || drawnDeep(seed, a) ? a?.id : (b ?? a).id;
}

/** Whether the way to the second layer is open from the start: in some of the large places far from camp that hide more. */
export const startsOpen = (s: Econ, p: Place) =>
  goesDeeper(p) && p.size === SIZES.length - 1 && p.danger >= ECON.placeDangerFirst && hidesMore(s, p) && createRng(s.seed * 59 + p.id * 211 + 17)() < ECON.depth.openShare;

/** How many layers are clear, from the first one down. When a place is overrun its deepest layer has to be cleared again. */
export function clearedLayers(s: Econ, p: Place): number {
  const { found, waiting, lost } = depthOf(s, p);
  return s.holdings[p.id] ? found - (waiting ? 1 : 0) : lost ? found - 1 : 0;
}
/** The layer the squad has to clear next, or the last one found when all of them are clear. */
export const layerToClear = (s: Econ, p: Place) => Math.min(depthOf(s, p).found, clearedLayers(s, p) + 1);
/** Layers the player knows of. Nobody can tell from outside that a second one is open. */
export const knownLayers = (s: Econ, p: Place) => Math.max(layerToClear(s, p), s.holdings[p.id] ? depthOf(s, p).found : 1, s.inside?.place === p.id ? s.inside.level : 1);
/** What a layer is kept under in Econ.sites and Econ.left. */
export const layerKey = (p: Place, layer: number) => (layer > 1 ? `${p.id}-${layer}` : `${p.id}`);

/** Camp holds the place, and a new layer of it waits for the squad. */
export const layerWaits = (s: Econ, p: Place) => !!s.holdings[p.id] && depthOf(s, p).waiting;
/** The creatures have taken it. */
export const isOverrun = (s: Econ, p: Place) => !s.holdings[p.id] && depthOf(s, p).lost > 0;
/** There is nothing more to find: the boss is dead, or the whole place was searched and it hides nothing. */
export const isSettled = (s: Econ, p: Place) => {
  const m = depthOf(s, p);
  return !m.waiting && (m.found === DEEPEST || m.explored >= 1);
};
/** Held, with more to find and creatures to keep out: here a Keeper has a focus. */
export const hasFocus = (s: Econ, p: Place) => goesDeeper(p) && !!s.holdings[p.id] && !isSettled(s, p);
/** What a Keeper's time goes to. There is nothing to explore while a new layer waits, so then an explorer works. */
export const busyWith = (s: Econ, p: Place): Focus => {
  const { focus } = depthOf(s, p);
  return !hasFocus(s, p) || (focus === 'explore' && layerWaits(s, p)) ? 'yield' : focus;
};

/** How dangerous a layer is, by default the one the squad has to clear. The first is more dangerous once it was overrun. */
export function dangerOf(s: Econ, p: Place, layer = layerToClear(s, p)): number {
  if (layer > 1) return Math.max(ECON.depth.dangerLeast[layer - 1], p.danger + ECON.depth.dangerMore[layer - 1]);
  return isRetaken(s, p) ? Math.max(ECON.hardDanger, p.danger) : p.danger;
}
/** The first layer was overrun, and what lives in it now is not what lived there first. */
export const isRetaken = (s: Econ, p: Place) => depthOf(s, p).found === 1 && depthOf(s, p).lost > 0;

/** The layers that are worked, or will be once the squad has cleared the place. */
export const workedLayers = (s: Econ, p: Place) => (s.holdings[p.id] ? clearedLayers(s, p) : layerToClear(s, p));

/** The share of a Keeper's yield bonus that they bring. All of it but where they have another focus. */
export const focusShare = (s: Econ, p: Place) => (busyWith(s, p) === 'yield' ? 1 : ECON.depth.offYield);

/** How much of the search a day adds. `agility` is the Keeper's, as a share of the most there is, and null for nobody. */
export function exploreRate(s: Econ, p: Place, agility: number | null): number {
  if (agility === null || !hasFocus(s, p) || layerWaits(s, p)) return 0;
  const { found, focus } = depthOf(s, p);
  return ((agility * (focus === 'explore' ? 1 : ECON.depth.offExplore)) / ECON.depth.exploreDays[found - 1]) * (s.items.includes('lantern') ? ECON.depth.lantern : 1);
}

/** The share of the creatures a Keeper with this much strength holds off. All of them with guarding as their focus. */
export const guardShare = (s: Econ, p: Place, strength: number | null) => (strength === null ? 0 : depthOf(s, p).focus === 'guard' ? 1 : strength * ECON.depth.offGuard);

/** How much an infestation grows in a day, or shrinks. Only where there is more, also while a new layer waits. */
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
