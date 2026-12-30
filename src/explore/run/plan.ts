import { createRng } from '../../rng';
import { healthNow } from './rules';
import type { Person } from '../../econ/people';
import { needNow, type Foe, type Strike } from './fight';
import { blocksOf, foeOf, isMachineKey, partsOwned, setHold, setRow, blowOn, strikeNow, isFriends, type Run, type RunEcon } from './giant';
import { isMachine, offered, partDef, type PartId, type Way } from './parts';
import { strike } from './fight';

// Finds a good row by trying many small changes, for the "Suggest a row" button and for the scripted players. It looks one
// strike ahead and does not find the best there is, so there is something left for the player.

/** How far one strike with this row brings the end, from 0. Both bars count, the one that is closer to done the most. */
export function worthOf(s: RunEcon, row: string[]): number {
  const foe = foeOf(s);
  return worthOfHit(foe, strike(foe, blocksOf(s, row), s.run.fight?.lost ?? 0));
}
export function worthOfHit(foe: Foe, hit: Pick<Strike, 'harm' | 'calm' | 'poison'>): number {
  const harm = hit.harm / Math.max(1, foe.health);
  const calm = hit.calm / Math.max(1, needNow(foe) - foe.calm);
  // Poison that stays goes on hurting.
  return Math.max(harm, calm) + 0.4 * Math.min(harm, calm) + (0.7 * hit.poison) / Math.max(1, foe.health);
}

/** What those parts could be: everything camp has that is carried, the way it was found. */
function pool(s: RunEcon, only?: Way): PartId[] {
  return offered(s.seed).filter((id) => !isMachine(id) && (!only || partDef(id).way === only)).flatMap((id) => Array.from({ length: partsOwned(s, id) }, () => id));
}

export interface Plan {
  row: string[];
  hold: Run['hold'];
}

/** Who should carry what, and in which order they stand. `only`: with parts of one way. */
export function suggest(s: RunEcon, team: string[], machines: string[], only?: Way, tries = 700): Plan {
  const rng = createRng(s.seed * 5 + s.turn + 1);
  const pick = (n: number) => Math.floor(rng() * n);
  const all: (PartId | null)[] = pool(s, only);
  while (all.length < team.length * 2) all.push(null);
  const size = team.length * 2;
  let parts = [...all];
  for (let i = parts.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [parts[i], parts[j]] = [parts[j], parts[i]];
  }
  let row = [...machines, ...team];
  const others = Object.fromEntries(Object.entries(s.run.hold).map(([id]) => [id, [null, null]]));
  const planOf = (r: string[], p: (PartId | null)[]): Plan => ({ row: r, hold: { ...others, ...Object.fromEntries(team.map((id, i) => [id, [p[i * 2], p[i * 2 + 1]]])) } });
  const score = (p: Plan) => worthOf({ ...s, run: { ...s.run, fight: null, hold: p.hold } }, p.row);
  let best = score(planOf(row, parts));
  // Single swaps seldom build a matching set from nothing, so it also starts from the parts laid out by way.
  for (const order of [['machine', 'fight', 'silk'], ['machine', 'silk', 'fight']] as Way[][]) {
    const rank = (id: PartId | null) => (id ? order.indexOf(partDef(id).way) : order.length);
    const sorted = [...all].sort((a, b) => rank(a) - rank(b));
    const now = score(planOf(row, sorted));
    if (now > best) [parts, best] = [sorted, now];
  }
  for (let n = 0; n < tries; n++) {
    const [r, p] = [[...row], [...parts]];
    if (rng() < 0.3 && r.length > 1) {
      const [x] = r.splice(pick(r.length), 1);
      r.splice(pick(r.length + 1), 0, x);
    } else {
      const [i, j] = [pick(size), pick(p.length)];
      [p[i], p[j]] = [p[j], p[i]];
    }
    const now = score(planOf(r, p));
    if (now >= best) [row, parts, best] = [r, p, now];
  }
  return planOf(row, parts);
}
export const usePlan = (s: RunEcon, p: Plan): RunEcon => setRow(setHold(s, p.hold), p.row);

/** The better order for the next strike, when hands are full: some harm for the people who would be hurt. */
export function reorder(s: RunEcon, tries = 150): RunEcon {
  const f = s.run.fight;
  if (!f) return s;
  const rng = createRng(s.seed + f.left * 77 + s.run.tries.length);
  const score = (row: string[]) => {
    const hit = strikeNow(s, row);
    const blows = blowOn(s, { ...f, row }, hit.blow);
    const pain = Object.entries(blows).reduce((n, [id, b]) => n + (b >= healthNow(s, s.people.find((x) => x.id === id)!) ? 0.25 : b * 0.006), 0);
    return worthOf(s, row) - pain;
  };
  let row = f.row;
  let best = score(row);
  for (let n = 0; n < tries && row.length > 1; n++) {
    const r = [...row];
    const [x] = r.splice(Math.floor(rng() * r.length), 1);
    r.splice(Math.floor(rng() * (r.length + 1)), 0, x);
    const now = score(r);
    if (now > best) [row, best] = [r, now];
  }
  return setRow(s, row);
}

/** The team for a last stand: whoever has the most health, friends first among equals. */
export const strongest = (s: RunEcon, all: Person[], most: number): string[] =>
  [...all].sort((a, b) => healthNow(s, b) - healthNow(s, a) || Number(all.some((x) => isFriends(s, x.id, b.id))) - Number(all.some((x) => isFriends(s, x.id, a.id)))).slice(0, most).map((x) => x.id);
export { isMachineKey };
