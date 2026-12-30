import { ECON, type Amounts, type BuildingId, type ResId } from '../src/econ/data';
import {
  atCamp, bank, build, buildOutpost, canPay, canRepair, capOf, elapse, field, giantAt, homeField, income, isCleared, leftAt, makeTools, needsClearing, setFocus, nextLevel, outpostBlock, outpostCost,
  canMake, fillPlaces, forgeMakes, makeWeapon, repair, placeHere, guessTurns, rest, route, step, strengthOf, win, type Econ,
} from '../src/econ/economy';
import { WEAPONS } from '../src/econ/gear';
import { dangerOf, hasFocus, depthOf, layerKey, layerToClear, layerWaits } from '../src/econ/depths';
import { hexOf, nearOf, worldOf, type Place } from '../src/econ/world';
import { hexDistance } from '../src/hex/hex';

// A plain scripted player for the economy sandbox: it clears what is near, builds what it can pay for, puts outposts
// far from the last one and only goes where it is sure to win while there is such a place. It reads the exact numbers, which a player does not see.
// Places are not really fought through here, which would take too long: tests/econInside.test.ts does that for some.
// It checks that the game can be played through.

export function walkTo(s: Econ, to: number): Econ {
  for (let n = 0; n < 400 && s.at !== to; n++) {
    const r = route(s, to);
    if (!r) return s;
    const next = step(s, r[0]);
    if (next === s) return s;
    s = next;
  }
  return s;
}

/** Turns there and back through a giant's own map, as a planner that knows the way to the heart takes them and picks up what it sees. A little over the average. */
export const GIANT_TURNS = 160;
export const turnsIn = (s: Econ, p: Place) => (p.corpse === undefined ? guessTurns(s, p) : GIANT_TURNS);
export const strongEnough = (s: Econ, p: Place) => strengthOf(s) >= dangerOf(s, p);

/** The share of a place that a planner carries out when it picks up what it sees (econWalk.ts, over 40 random maps). */
const CARRIED = { near: 0.95, wild: 0.81, giant: { own: 0.72, silk: 0.8, other: 0.55 } };

/** What the squad would carry out of a place, or of the new layer of one. Parts of a unit are kept for the next one, so the shares hold over many places. */
function carry(s: Econ, p: Place): Econ {
  const owed = { ...s.owed };
  const got: Amounts = {};
  const own = giantAt(s, p)?.gives;
  for (const [r, n] of Object.entries(leftAt(s, p)) as [ResId, number][]) {
    const share = p.spot ? (dangerOf(s, p) ? CARRIED.wild : CARRIED.near) : r === own ? CARRIED.giant.own : r === 'silk' ? CARRIED.giant.silk : CARRIED.giant.other;
    const due = (owed[`carry:${r}`] ?? 0) + n * share;
    got[r] = Math.floor(due + 1e-6);
    owed[`carry:${r}`] = due - got[r]!;
  }
  return { ...bank(s, got), owed, left: { ...s.left, [layerKey(p, layerToClear(s, p))]: {} } };
}

/** Clears where the squad stands. Nothing is really fought here: the turns pass, and the squad wins what it is strong enough for. */
export function clear(s: Econ): Econ {
  const p = placeHere(s)!;
  return win(carry(elapse(s, turnsIn(s, p)), p), p);
}

const ORDER: BuildingId[] = ['workshop', 'rack', 'forge', 'hut'];

/** Camp has or is paid everything the next level needs, and has room for all of it, so waiting gets it built. A few finds of something no place pays do not count. */
const inSight = (s: Econ, b: BuildingId) =>
  !!nextLevel(s, b) && Object.entries(nextLevel(s, b)!.cost).every(([r, n]) => (s.stores[r as ResId] >= n || !!income(s)[r as ResId]) && capOf(s, r as ResId) >= n);

export function shop(s: Econ, order: BuildingId[] = ORDER, first?: BuildingId): Econ {
  if (!atCamp(s)) return s;
  if (s.tools < 70 && canRepair(s)) s = repair(s);
  s = makeTools(s);
  for (let pass = 0; pass < 3; pass++) {
    // The least built first. One that waits for a giant part camp has never had does not hold up the others.
    const id = order.filter((b) => inSight(s, b)).sort((a, b) => Number(b === first) - Number(a === first) || s.built[a] - s.built[b])[0];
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

/** Every quarry and thicket is searched, but guarded once an infestation is halfway or there is a new layer to clear first. */
const focused = (s: Econ): Econ =>
  worldOf(s.seed).places.filter((p) => hasFocus(s, p)).reduce((n, p) => setFocus(n, p, depthOf(n, p).infested >= ECON.depth.warnAt || layerWaits(n, p) ? 'guard' : depthOf(n, p).focus === 'guard' && depthOf(n, p).infested > 0 ? 'guard' : 'explore'), s);

/** What another scripted player does its own way (tests/choices). Left out, this one plays as it always has. */
export interface Manner {
  /** Goes into the place it stands at, in place of the sure win. */
  clear?: (s: Econ) => Econ;
  /** Whether it dares to go into a place. */
  dares?: (s: Econ, p: Place) => boolean;
  /** Places it stays away from for now, also when nothing else is left. */
  shuns?: (s: Econ, p: Place) => boolean;
  /** Builds and makes, in place of the usual way. */
  shop?: (s: Econ) => Econ;
}

/** One decision: a clear, an outpost, a look past the fog, or a day at camp. */
export function turn(s: Econ, { clear: goIn = clear, dares = strongEnough, shuns = () => false, shop: buys = shop }: Manner = {}): Econ {
  s = focused(fillPlaces(buys(s)));
  const steps = (i: number) => route(s, i);
  const fits = (p: Place) => {
    if (!steps(p.at)) return null;
    const there = walkTo(s, p.at);
    return there.at === p.at ? there : null;
  };
  // Home for the next forge or weapon as soon as it can be paid for.
  const forge = nextLevel(s, 'forge');
  const arm = WEAPONS.some((w) => forgeMakes(s, w) && !s.weapons.includes(w.id) && canPay(s, w.cost!) && strengthOf({ ...s, weapons: [...s.weapons, w.id] }) > strengthOf(s));
  if (!atCamp(s) && (arm || (forge && canPay(s, forge.cost)))) {
    const home = walkTo(s, worldOf(s.seed).camp);
    if (home.at === worldOf(s.seed).camp) return buys(home);
  }
  const open = worldOf(s.seed).places.filter((p) => seen(s, p) && needsClearing(s, p) && dares(s, p) && !shuns(s, p));
  const near = open.map((p) => ({ p, d: steps(p.at)?.length ?? 999 })).sort((a, b) => (b.p.corpse !== undefined ? 1 : 0) - (a.p.corpse !== undefined ? 1 : 0) || a.d - b.d);
  for (const { p } of near.slice(0, 6)) {
    const there = fits(p);
    if (there) {
      const done = goIn(there);
      return done.at === there.at && isCleared(done, p) && outpostBlock(done) === null && homeField(done).dist[done.at] >= 9 ? buildOutpost(done) : done;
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
    if (home.at === worldOf(s.seed).camp) return rest(buys(home), 1);
  }
  // The edge of what is known, nearest first.
  const edges: number[] = [];
  const known = field(s, [s.at]).dist;
  for (let i = 0; i < worldOf(s.seed).open.length; i++) if (known[i] > 0 && [...nearOf(i)].some((n) => n >= 0 && !s.explored[n])) edges.push(i);
  edges.sort((a, b) => hexDistance(hexOf(a), hexOf(s.at)) - hexDistance(hexOf(b), hexOf(s.at)));
  for (const i of edges.filter((_, n) => n < 12 || n % 9 === 0).slice(0, 30)) {
    const r = steps(i);
    if (r) {
      const there = walkTo(s, i);
      if (there.at === i && there.at !== s.at) return there;
    }
  }
  // Nothing safe is left in reach and waiting builds nothing more: take the least dangerous place there is.
  if (!ORDER.some((b) => inSight(s, b))) {
    const bold = worldOf(s.seed).places.filter((p) => seen(s, p) && needsClearing(s, p) && !shuns(s, p)).sort((a, b) => dangerOf(s, a) - dangerOf(s, b));
    for (const p of bold.slice(0, 4)) {
      const there = fits(p);
      if (there) return goIn(there);
    }
  }
  const home = walkTo(s, worldOf(s.seed).camp);
  return home.at === worldOf(s.seed).camp ? rest(buys(home), 1) : rest(home, 1);
}

