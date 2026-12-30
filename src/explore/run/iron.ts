import { withDepth } from '../../econ/depths';
import { hexOf, nearOf, worldOf, type Place } from '../../econ/world';
import { hexDistance } from '../../hex/hex';
import { isCleared, type Econ } from './rules';

// A run always has iron to be had late: when the giant stands up and no mine is known that will outlast its walk, the
// ground splits and one quarry's tunnel lies open. It can be walked to, and it is off the giant's way.

/** Steps from camp to every hex over open ground, seen or not, but not past a giant that lies in the way. */
function walks(s: Econ): { steps: Map<number, number>; back: Map<number, number> } {
  const { camp, open, places, placeAt } = worldOf(s.seed);
  const steps = new Map([[camp, 0]]);
  const back = new Map<number, number>();
  for (const [i, d] of steps) {
    const p = places[placeAt[i]];
    if (p && p.corpse !== undefined && !isCleared(s, p)) continue;
    for (const n of nearOf(i)) if (n >= 0 && open[n] && !steps.has(n)) steps.set(n, d + 1) && back.set(n, i);
  }
  return { steps, back };
}

/** Splits the ground if it is needed, and says where. Null: camp knows of a mine that stays, or no quarry is left. `path` is the giant's whole way. */
export function splitGround<T extends Econ>(s: T, path: number[], tramples: number): { s: T; place: Place; steps: number } | null {
  const { places } = worldOf(s.seed);
  const stays = (p: Place) => path.every((h) => hexDistance(hexOf(h), hexOf(p.at)) > tramples);
  const { steps, back } = walks(s);
  const all = places.filter((p) => p.spot === 'quarry' && steps.has(p.at) && s.inside?.place !== p.id && stays(p)).sort((a, b) => steps.get(a.at)! - steps.get(b.at)!);
  if (!all.length || all.some((p) => (s.depths[p.id]?.found ?? 1) > 1)) return null;
  const place = all[0];
  // Everyone in camp saw the dust, so the way there is known.
  const explored = s.explored.slice();
  for (let i: number | undefined = place.at; i !== undefined; i = back.get(i)) for (const n of [i, ...nearOf(i)]) if (n >= 0) explored[n] = 1;
  const read = s.read.slice();
  read[place.id] = Math.max(read[place.id], 2);
  return { s: withDepth({ ...s, explored, read }, place, { found: 2, waiting: true, explored: 0, infested: 0, lost: 0 }) as T, place, steps: steps.get(place.at)! };
}
