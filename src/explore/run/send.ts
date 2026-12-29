import { estimateOf } from '../../econ/advisor';
import { ECON } from '../../econ/data';
import { ARMOR } from '../../econ/gear';
import type { Person } from '../../econ/people';
import { SQUAD } from '../../econ/squad';
import type { Place } from '../../econ/world';
import type { RunEcon } from './giant';
import { atCamp, healthNow, healthOf, isCleared, isHungry, spareArmor, squadOf, wear, type Econ } from './rules';

// What a run asks about before the squad is sent: what someone new to it wears, what is worth a second tap on Send, and
// whether the squad knows enough about a place to walk straight in. No drawing here.

/** The first in the squad who has not been asked what they carry and wear. */
export const gearDue = (s: RunEcon): Person | undefined => (s.run.geared ? squadOf(s).find((x) => !s.run.geared!.includes(x.id)) : undefined);
export const markGeared = (s: RunEcon, id: string): RunEcon => ({ ...s, run: { ...s.run, geared: [...(s.run.geared ?? []), id] } });

/** Someone who wears nothing is handed the best armor there is to spare. */
export function dressed(s: RunEcon, id: string): RunEcon {
  const best = !s.armor[id] && [...ARMOR].reverse().find((a) => spareArmor(s, a.id) > 0);
  return best ? (wear(s, id, best.id) as RunEcon) : s;
}

/** Whether a squad sent to a place from afar stops at the entrance: nobody can tell its size or its danger. */
export function asksAtEntrance(s: Econ, p: Place): boolean {
  if (isCleared(s, p)) return false;
  const guess = estimateOf(s, p);
  return !guess?.size || !guess.danger;
}

/** What is worth a second tap before the squad is sent: someone badly hurt, a hungry camp, or room for someone who is free. */
export function warningsOf(s: Econ): string[] {
  const squad = squadOf(s);
  const hurt = squad.filter((x) => healthNow(s, x) / healthOf(s, x) <= SQUAD.badly);
  const free = atCamp(s) && squad.length < ECON.squadMost ? s.people.filter((x) => x.job === 'free') : [];
  return [
    ...hurt.map((x) => `${x.name} is badly hurt.`),
    ...(isHungry(s) ? ['Camp is hungry, so the squad hits weaker.'] : []),
    ...(free.length ? [`${free[0].name} is free and could go too.`] : []),
  ];
}
