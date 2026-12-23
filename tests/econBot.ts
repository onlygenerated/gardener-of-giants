import { type BuildingId, type ResId } from '../src/econ/data';
import {
  atCamp, build, buildOutpost, canPay, canRepair, clearHere, field, foodLasts, homeField, isCleared, nextLevel, outpostBlock, outpostCost,
  canMake, fillPlaces, forgeMakes, makeWeapon, repair, rest, riskOf, route, step, strengthOf, type Econ,
} from '../src/econ/economy';
import { WEAPONS } from '../src/econ/gear';
import { hexOf, nearOf, worldOf, type Place } from '../src/econ/world';
import { hexDistance } from '../src/hex/hex';

// A plain scripted player for the economy sandbox: it clears what is near, builds what it can pay for, puts outposts
// far from the last one and only goes where it is sure to win while there is such a place. It reads the exact numbers, which a player does not see.
// It checks that the game can be played through.

export function walkTo(s: Econ, to: number): Econ {
  for (let n = 0; n < 400 && s.at !== to; n++) {
    const r = route(s, to);
    if (!r || r.far) return s;
    const next = step(s, r.path[0]);
    if (next === s) return s;
    s = next;
  }
  return s;
}

const ORDER: BuildingId[] = ['workshop', 'rack', 'forge', 'hut'];

export function shop(s: Econ): Econ {
  if (!atCamp(s)) return s;
  if (s.tools < 70 && canRepair(s)) s = repair(s);
  for (let pass = 0; pass < 3; pass++) {
    // The least built first. One that waits for a giant part camp has never had does not hold up the others.
    const id = [...ORDER].filter((b) => nextLevel(s, b) && Object.keys(nextLevel(s, b)!.cost).every((r) => s.stores[r as ResId] > 0)).sort((a, b) => s.built[a] - s.built[b])[0];
    if (id) s = build(s, id);
    // Only what makes the squad stronger than it is.
    for (const w of WEAPONS) {
      const next = canMake(s, w) ? makeWeapon(s, w.id) : s;
      if (strengthOf(next) > strengthOf(s)) s = next;
    }
  }
  return s;
}

const seen = (s: Econ, p: Place) => s.explored[p.at] === 1;

/** One decision: a clear, an outpost, a look past the fog, or a day at camp. */
export function turn(s: Econ): Econ {
  s = fillPlaces(shop(s));
  const steps = (i: number) => route(s, i);
  const fits = (p: Place) => {
    const r = steps(p.at);
    if (!r || r.far) return null;
    const there = walkTo(s, p.at);
    return there.at === p.at && foodLasts(there, p) ? there : null;
  };
  // Home for the next forge or weapon as soon as it can be paid for.
  const forge = nextLevel(s, 'forge');
  const arm = WEAPONS.some((w) => forgeMakes(s, w) && !s.weapons.includes(w.id) && canPay(s, w.cost!) && strengthOf({ ...s, weapons: [...s.weapons, w.id] }) > strengthOf(s));
  if (!atCamp(s) && (arm || (forge && canPay(s, forge.cost)))) {
    const home = walkTo(s, worldOf(s.seed).camp);
    if (home.at === worldOf(s.seed).camp) return shop(home);
  }
  const open = worldOf(s.seed).places.filter((p) => seen(s, p) && !isCleared(s, p) && riskOf(s, p) === 0);
  const near = open.map((p) => ({ p, d: steps(p.at)?.path.length ?? 999 })).sort((a, b) => (b.p.corpse !== undefined ? 1 : 0) - (a.p.corpse !== undefined ? 1 : 0) || a.d - b.d);
  for (const { p } of near.slice(0, 6)) {
    const there = fits(p);
    if (there) {
      const done = clearHere(there);
      return outpostBlock(done) === null && homeField(done).dist[done.at] >= 9 ? buildOutpost(done) : done;
    }
  }
  // An outpost on a cleared place far from any base.
  if (canPay(s, outpostCost(s))) {
    const spot = worldOf(s.seed).places.filter((p) => isCleared(s, p)).map((p) => ({ p, d: homeField(s).dist[p.at] })).filter((x) => x.d >= 9).sort((a, b) => b.d - a.d)[0];
    if (spot) {
      const there = walkTo(s, spot.p.at);
      if (there.at === spot.p.at && !outpostBlock(there)) return buildOutpost(there);
    }
  }
  // Once the valley is cleared, wait at camp for the first buildings.
  if (Object.keys(s.holdings).length >= 5 && ORDER.slice(0, 3).some((b) => !s.built[b])) {
    const home = walkTo(s, worldOf(s.seed).camp);
    if (home.at === worldOf(s.seed).camp) return rest(shop(home), 1);
  }
  // The edge of what is known, nearest first.
  const edges: number[] = [];
  const known = field(s, [s.at]).dist;
  for (let i = 0; i < worldOf(s.seed).open.length; i++) if (known[i] > 0 && [...nearOf(i)].some((n) => n >= 0 && !s.explored[n])) edges.push(i);
  edges.sort((a, b) => hexDistance(hexOf(a), hexOf(s.at)) - hexDistance(hexOf(b), hexOf(s.at)));
  for (const i of edges.filter((_, n) => n < 12 || n % 9 === 0).slice(0, 30)) {
    const r = steps(i);
    if (r && !r.far) {
      const there = walkTo(s, i);
      if (there.at === i && there.at !== s.at) return there;
    }
  }
  // Nothing safe is left in reach and nothing more can be built: take the smallest risk there is.
  if (!ORDER.some((b) => nextLevel(s, b))) {
    const bold = worldOf(s.seed).places.filter((p) => seen(s, p) && !isCleared(s, p)).sort((a, b) => riskOf(s, a) - riskOf(s, b));
    for (const p of bold.slice(0, 4)) {
      const there = fits(p);
      if (there) return clearHere(there);
    }
  }
  const home = walkTo(s, worldOf(s.seed).camp);
  return home.at === worldOf(s.seed).camp ? rest(shop(home), 1) : rest(home, 1);
}

