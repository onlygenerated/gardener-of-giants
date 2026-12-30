import { hexRound, type Hex } from '../../hex/hex';
import { hexDistance } from '../../hex/hex';
import type { Econ } from '../../econ/economy';

// The game's own rules, and the little a run needs on top of them.
export * from '../../econ/economy';

/** Someone who fell is gone for good. Their weapons and armor stay with camp. */
export function leavePerson(s: Econ, id: string): Econ {
  const keep = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id));
  const people = s.people.filter((x) => x.id !== id);
  const lead = s.lead === id ? (people.find((x) => x.job === 'trip')?.id ?? s.lead) : s.lead;
  return { ...s, people, lead, fallen: [...s.fallen, id], picks: keep(s.picks), armor: keep(s.armor), wounds: keep(s.wounds) };
}

/** The hexes in a straight line from one to another. */
export function hexLine(a: Hex, b: Hex): Hex[] {
  const n = hexDistance(a, b);
  // A nudge, so a line between two hexes always falls to the same side.
  return Array.from({ length: n + 1 }, (_, i) => hexRound(a.q + ((b.q - a.q) * i) / Math.max(1, n) + 1e-4, a.r + ((b.r - a.r) * i) / Math.max(1, n) + 2e-4));
}
