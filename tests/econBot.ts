import { ECON, type BuildingId } from '../src/econ/data';
import {
  atCamp, build, buildOutpost, canPay, canRepair, clearBlock, clearHere, homeField, isCleared, makeKit, nextLevel, outpostBlock, outpostCost,
  repair, rest, riskOf, route, step, type Econ,
} from '../src/econ/economy';
import { hexOf, nearOf, worldOf, type Place } from '../src/econ/world';
import { hexDistance } from '../src/hex/hex';

// A plain scripted player for the economy sandbox: it clears what is near, builds what it can pay for, puts outposts
// far from the last one and only goes into a corpse it is sure to win. It checks that the numbers can be played through.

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
  // Leave a kit's worth behind once there is a workshop, and save for an outpost before the later levels.
  for (let pass = 0; pass < 3; pass++) {
    const id = [...ORDER].filter((b) => nextLevel(s, b)).sort((a, b) => s.built[a] - s.built[b])[0];
    if (id) s = build(s, id);
  }
  if (s.built.workshop) s = makeKit(s);
  return s;
}

const seen = (s: Econ, p: Place) => s.explored[p.at] === 1;

/** One decision: a clear, an outpost, a look past the fog, or a day at camp. */
export function turn(s: Econ): Econ {
  s = shop(s);
  const steps = (i: number) => route(s, i);
  const fits = (p: Place) => {
    const r = steps(p.at);
    if (!r || r.far) return null;
    const there = walkTo(s, p.at);
    return there.at === p.at && !clearBlock(there, p) ? there : null;
  };
  // Home for a kit when a corpse it could win is known, or for the next forge when none is.
  const known = worldOf(s.seed).places.filter((p) => p.corpse !== undefined && seen(s, p) && !isCleared(s, p));
  const forge = nextLevel(s, 'forge');
  if (!atCamp(s) && s.built.workshop && ((!s.kits && canPay(s, ECON.kitCost) && known.some((p) => riskOf(s, p) === 0)) || (forge && canPay(s, forge.cost)))) {
    const home = walkTo(s, worldOf(s.seed).camp);
    if (home.at === worldOf(s.seed).camp) return shop(home);
  }
  const open = worldOf(s.seed).places.filter((p) => seen(s, p) && !isCleared(s, p) && (p.corpse === undefined || (s.kits > 0 && riskOf(s, p) === 0)));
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
  for (let i = 0; i < worldOf(s.seed).open.length; i++) if (worldOf(s.seed).open[i] && s.explored[i] && [...nearOf(i)].some((n) => n >= 0 && !s.explored[n])) edges.push(i);
  edges.sort((a, b) => hexDistance(hexOf(a), hexOf(s.at)) - hexDistance(hexOf(b), hexOf(s.at)));
  for (const i of edges.filter((_, n) => n < 12 || n % 9 === 0).slice(0, 30)) {
    const r = steps(i);
    if (r && !r.far) {
      const there = walkTo(s, i);
      if (there.at === i && there.at !== s.at) return there;
    }
  }
  const home = walkTo(s, worldOf(s.seed).camp);
  return home.at === worldOf(s.seed).camp ? rest(shop(home), 1) : rest(home, 1);
}

