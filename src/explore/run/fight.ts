import type { NatureId } from './giant';
import type { Way } from './parts';

// How the living giant stands, and the numbers every fight against it uses. The fight itself is in ../giant-fights/.

export interface Foe {
  health: number;
  most: number;
  calm: number;
  /** What the calm bar takes while the giant is whole. */
  need: number;
  poison: number;
  nature: NatureId | null;
  /** The kind of part it is weak to, once the Trader has learned it. */
  weak: Way | null;
  /** How many times over that kind counts. */
  weakTimes?: number;
}

export interface Beat {
  /** Which person or machine, in the order they go off, and which of their parts. Block -1: the poison at the end. */
  block: number;
  slot: number;
  harm: number;
  calm: number;
  poison: number;
  /** So far in this strike. */
  count: number;
  harmed: number;
  calmed: number;
  /** What everything counts now. */
  times: number;
}

export const FIGHT = {
  /** Someone without a part uses their own weapon, which barely scratches it. */
  scratch: 1,
  friend: 1.25,
  weak: 2,
  /** What each person in the role that suits the giant adds to that. */
  helper: 0.75,
  /** Hide, for the giant that has it: taken off every hit. */
  hide: 2,
  mostParts: 200,
  /** The most one strike can take off its health, or add to its calm, as a share of the whole bar. */
  most: 0.4,
  /** A matching set: this many touching pieces of one kind, and what each of them then counts. */
  set: 3,
  setTimes: 2,
};

/** A machine's health in a fight, and how many times as much an attack takes from it when the giant has long arms. */
export const MACHINE = { health: 15, longArms: 2 };

/** The calm it takes now. The weaker the giant, the less: down to half. */
export const needNow = (f: Pick<Foe, 'health' | 'most' | 'need'>, health = f.health) => Math.ceil(f.need * (0.5 + (0.5 * Math.max(0, health)) / f.most));
export const isBeaten = (f: Foe): 'down' | 'steered' | null => (f.health <= 0 ? 'down' : f.calm >= needNow(f) ? 'steered' : null);
