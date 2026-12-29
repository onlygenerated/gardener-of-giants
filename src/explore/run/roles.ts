import { ECON } from '../../econ/data';
import type { Attribute, CampJob, Job, Person } from '../../econ/people';
import { atCamp, isHungry, lineUp, note, practiceOf, squadOf, type Econ } from './rules';
import type { Way } from './parts';

const AWAY = 'Who goes out can only be changed at camp.';

// The three roles a run adds to the camp jobs: each speeds up the making of one kind of part, any number of people can
// share one, and their speeds add up. The game's camp jobs hold one person each, so these rules live here.

export type RoleId = 'carver' | 'weaver' | 'engineer';
export interface Role {
  id: RoleId;
  way: Way;
  name: string;
  uses: Attribute;
}
export const ROLES: Role[] = [
  { id: 'carver', way: 'fight', name: 'Bone carver', uses: 'strength' },
  { id: 'weaver', way: 'silk', name: 'Silk weaver', uses: 'knack' },
  { id: 'engineer', way: 'machine', name: 'Engineer', uses: 'wits' },
];
export const roleFor = (way: Way) => ROLES.find((r) => r.way === way)!;
export const roleById = (job: Job): Role | undefined => ROLES.find((r) => r.id === (job as string));
/** A role is a job the game does not know, which keeps its own rules off these people. */
export const asJob = (id: RoleId) => id as string as CampJob;
export const onRole = (s: Econ, way: Way): Person[] => s.people.filter((x) => (x.job as string) === roleFor(way).id);

/** Parts a day that one person makes: a share for turning up, and more for each point of the role's attribute. */
export const SPEED = { base: 0.2, each: 0.06 };
export const speedOf = (who: Person, way: Way) => SPEED.base + who.attributes[roleFor(way).uses] * SPEED.each;
/** Everyone in a role together. A hungry camp makes nothing. */
export const lineRate = (s: Econ, way: Way) => (isHungry(s) ? 0 : onRole(s, way).reduce((n, x) => n + speedOf(x, way), 0));

/** Why someone cannot take a role now, or null when they can. */
export function roleBlock(s: Econ, id: string): string | null {
  const who = s.people.find((x) => x.id === id);
  if (!who) return 'Nobody by that name is here.';
  if (who.job !== 'trip') return null;
  if (!atCamp(s)) return AWAY;
  return squadOf(s).length === 1 ? 'Someone has to go out.' : null;
}
export function giveRole<T extends Econ>(s: T, id: string, role: RoleId): T {
  if (roleBlock(s, id)) return s;
  const line = squadOf(s).map((x) => x.id).filter((x) => x !== id);
  const next = { ...s, people: s.people.map((x) => (x.id === id ? { ...x, job: asJob(role) } : x)) };
  return lineUp(next, line) as T;
}

/** A day's work trains the role's attribute, as the game's camp jobs do, for those who had something to make. */
export function trainRoles<T extends Econ>(s: T, busy: (way: Way) => boolean): T {
  if (isHungry(s)) return s;
  const better: { who: string; text: string }[] = [];
  const people = s.people.map((who) => {
    const role = roleById(who.job);
    const now = role && busy(role.way) ? practiceOf(who, role.uses) : null;
    if (!role || !now) return who;
    const a = role.uses;
    const gained = who.training?.[a]?.gained ?? 0;
    const done = now.days + 1;
    if (done < now.of) return { ...who, training: { ...who.training, [a]: { gained, days: done } } };
    better.push({ who: who.id, text: `${who.name}'s ${a[0].toUpperCase()}${a.slice(1)} is ${Math.min(ECON.attributeTop, who.attributes[a] + 1)} now.` });
    return { ...who, attributes: { ...who.attributes, [a]: who.attributes[a] + 1 }, training: { ...who.training, [a]: { gained: gained + 1, days: done - now.of } } };
  });
  return better.reduce((n, x) => note(n, 'trained', x.text, { who: x.who }) as T, { ...s, people });
}
