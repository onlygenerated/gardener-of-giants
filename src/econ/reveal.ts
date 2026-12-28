// When the creature at a giant's heart falls, the squad stops to talk, and then sees the whole of what it was inside
// (src/ui/GiantReveal.tsx). Once for each giant, whether the player or the squad on its own brought the heart down. This
// is the giant's stop card: nothing else stops the game for it.

import { giantAt, isCleared, type Econ } from './economy';
import { HEART } from './inside';
import { worldOf } from './world';

/** Whether the heart has just fallen, and the squad has not looked back yet. */
export function revealDue(s: Econ): boolean {
  const stay = s.inside;
  if (!stay || stay.revealed) return false;
  const p = worldOf(s.seed).places[stay.place];
  // A heart that was down already when the squad went in has been seen.
  return !!giantAt(s, p) && stay.now.corpse.cleared.includes(HEART) && !s.sites[p.id]?.cleared.includes(HEART);
}

/** Whether this is the first giant camp has beaten, which gets the longest talk. */
export const isFirstGiant = (s: Econ): boolean => !worldOf(s.seed).places.some((p) => p.corpse !== undefined && p.id !== s.inside?.place && isCleared(s, p));

export const revealed = (s: Econ): Econ => (s.inside ? { ...s, inside: { ...s.inside, revealed: true } } : s);
