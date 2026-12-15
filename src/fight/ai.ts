import { hexDistance, hexEquals, hexKey, type Hex } from '../hex/hex';
import { distanceField } from './paths';
import { cost, ghostOf, moveOptions, posAfter, schedule, timeLeft } from './plan';
import { nextRand } from './rng';
import { ACTIONS, AI, UNIT_KINDS, type ActionId } from './rules';
import { lineOfSight } from './sight';
import { foesOf, living, nearest, terrainAt, type Action, type FightState, type Unit } from './state';

// How the creatures plan a round. Each living foe plans in turn and avoids the hexes the ones
// before it claimed. A wind-up from last round always opens the plan with its strike at tick 0.

function chooseTarget(s: FightState, u: Unit): Unit | undefined {
  const heroes = foesOf(s, u);
  if (heroes.length > 1 && nextRand(s) < AI.spread) return heroes[Math.floor(nextRand(s) * heroes.length)];
  return nearest(u.hex, heroes);
}

/** Hexes a foe planning now must not move into: everyone else where they stand, and the ghosts of foes that planned first. */
function blockedFor(s: FightState, u: Unit): Hex[] {
  const out: Hex[] = [];
  for (const v of s.units) {
    if (!v.alive || v === u) continue;
    out.push(v.hex);
    if (v.side === u.side && v.plan.length) out.push(ghostOf(v));
  }
  return out;
}

/** The move (from the unit's kit, fitting in `left` ticks) that best lowers `score`, or null if none helps. */
function bestMove(s: FightState, u: Unit, left: number, score: (h: Hex) => number): { type: ActionId; by: Hex; to: Hex; drag: number } | null {
  const from = posAfter(u);
  let best: { type: ActionId; by: Hex; to: Hex; drag: number; sc: number; c: number } | null = null;
  const here = score(from);
  // Creatures keep out of spore patches they would have to stand in as the round ends, unless they are already in one.
  const hurts = (h: Hex) => !UNIT_KINDS[u.kind].sporeproof && !!terrainAt(s.board, h)?.hurts;
  const inSpores = hurts(from);
  for (const type of u.kit) {
    if (ACTIONS[type].effect !== 'move' || cost(type) > left) continue;
    for (const m of moveOptions(s, type, from, blockedFor(s, u))) {
      if (cost(type) + m.drag > left || (!inSpores && hurts(m.to))) continue;
      const sc = score(m.to);
      if (sc >= here) continue;
      const c = cost(type) + m.drag;
      if (!best || sc < best.sc || (sc === best.sc && c < best.c)) best = { ...m, sc, c };
    }
  }
  return best && { type: best.type, by: best.by, to: best.to, drag: best.drag };
}

/** A move for a foe's plan, carrying the drag of any roots it enters. */
function moveAction(m: { type: ActionId; by: Hex; drag: number }): Action {
  return m.drag ? { type: m.type, by: m.by, drag: m.drag } : { type: m.type, by: m.by };
}

/** Closes in on `target` with up to `maxMoves` moves, stopping next to it. */
function closeIn(s: FightState, u: Unit, target: Unit, maxMoves: number): void {
  const field = distanceField(s, target.hex);
  const far = (h: Hex) => field.get(hexKey(h)) ?? 99;
  for (let moves = 0; moves < maxMoves && hexDistance(posAfter(u), target.hex) > 1; moves++) {
    const m = bestMove(s, u, timeLeft(u), far);
    if (!m) break;
    u.plan.push(moveAction(m));
  }
}

/** True when the foe is not already opening its round with the strike of last round's wind-up. */
function freeToWindUp(u: Unit): boolean {
  return !u.plan.length || ACTIONS[u.plan[0].type].effect !== 'strike';
}

/** Fills the rest of the lane with `attack` against an adjacent target, leaving room for a wind-up if asked. */
function attackAdjacent(s: FightState, u: Unit, target: Unit, attack: ActionId, windup: ActionId | null = null, windupChance = 0): void {
  if (hexDistance(posAfter(u), target.hex) > 1) return;
  const doWindup = windup && freeToWindUp(u) ? nextRand(s) < windupChance : false;
  const keep = doWindup && windup ? cost(windup) : 0;
  while (timeLeft(u) - keep >= cost(attack)) u.plan.push({ type: attack, target: target.id });
  if (doWindup && windup && timeLeft(u) >= cost(windup)) u.plan.push({ type: windup, target: target.id });
}

/** Melee creatures: close in, then attack with what is left of the lane. */
function planMelee(s: FightState, u: Unit, target: Unit, maxMoves: number, attack: ActionId, windup: ActionId | null = null, windupChance = 0): void {
  closeIn(s, u, target, maxMoves);
  attackAdjacent(s, u, target, attack, windup, windupChance);
}

/**
 * Creatures that shoot: get to about `standOff` hexes from `goal` with a clear line, then shoot `pick` (chosen
 * from where the creature ends up) as often as the lane allows. `avoidHeroes` makes a hero next to a hex cost it,
 * so a creature steps out of melee first.
 */
function planShooter(
  s: FightState,
  u: Unit,
  goal: Unit,
  opts: { attack: ActionId; standOff: number; maxMoves: number; avoidHeroes: boolean; pick: (from: Hex, inRange: Unit[]) => Unit | undefined },
): void {
  const range = ACTIONS[opts.attack].range ?? 4;
  const heroes = foesOf(s, u);
  const field = distanceField(s, goal.hex);
  // Lower is better: first get within range, then be near the stand-off distance with a clear line, out of melee.
  const score = (h: Hex) => {
    const d = Math.min(field.get(hexKey(h)) ?? 99, hexDistance(h, goal.hex) + 2);
    const line = lineOfSight(s.board, h, goal.hex) ? 0 : 3;
    const crowd = opts.avoidHeroes ? heroes.filter((v) => hexDistance(v.hex, h) <= 1).length * 8 : 0;
    // A creature that hides prefers to lash from undergrowth, as long as it is still in range with a clear line.
    const cover = hides && terrainAt(s.board, h)?.hides ? -AI.hideBonus : 0;
    return Math.max(0, d - range) * 10 + Math.abs(d - opts.standOff) + line + crowd + cover;
  };
  const hides = !!UNIT_KINDS[u.kind].hides;
  const settled = (from: Hex) => {
    const d = hexDistance(from, goal.hex);
    const crowd = opts.avoidHeroes && heroes.some((v) => hexDistance(v.hex, from) <= 1);
    const hidden = !hides || !!terrainAt(s.board, from)?.hides;
    return d <= range && d >= Math.min(2, opts.standOff) && lineOfSight(s.board, from, goal.hex) && !crowd && hidden;
  };
  for (let moves = 0; moves < opts.maxMoves; moves++) {
    if (settled(posAfter(u))) break;
    const m = bestMove(s, u, timeLeft(u), score);
    if (!m) break;
    u.plan.push(moveAction(m));
  }
  const from = posAfter(u);
  const inRange = heroes.filter((v) => hexDistance(from, v.hex) <= range && lineOfSight(s.board, from, v.hex));
  const target = opts.pick(from, inRange);
  if (!target) return;
  while (timeLeft(u) >= cost(opts.attack)) u.plan.push({ type: opts.attack, target: target.id });
}

/** The hero with the least health, the nearest of them first. */
function weakest(from: Hex, list: Unit[]): Unit | undefined {
  return [...list].sort((a, b) => a.hp - b.hp || hexDistance(from, a.hex) - hexDistance(from, b.hex))[0];
}

/** True when the terrain under `h` lets a creature that hides lie unseen. */
function hidesAt(s: FightState, h: Hex): boolean {
  return !!terrainAt(s.board, h)?.hides;
}

/**
 * The moss lynx stalks. Far off it creeps toward its target through moss, then holds about `stalkDistance` hexes
 * out, hidden, until it crouches (a wind-up the squad can see, a round before the pounce). After a pounce it closes
 * in and claws.
 */
function planLynx(s: FightState, u: Unit, target: Unit): void {
  const T = AI.mossLynx;
  if (u.plan.length) {
    // It just pounced: the strike opens the round, then it closes in on whoever is nearest and claws.
    return planMelee(s, u, target, T.maxMoves, 'claw');
  }
  if (hexDistance(u.hex, target.hex) <= 1) return planMelee(s, u, target, T.maxMoves, 'claw', 'crouch', T.meleeCrouchChance);
  const field = distanceField(s, target.hex);
  // Lower is better: distance to the target, and moss is a little better than open ground.
  const score = (h: Hex) => (field.get(hexKey(h)) ?? 99) - (hidesAt(s, h) ? 0.5 : 0);
  for (let moves = 0; moves < T.maxMoves && hexDistance(posAfter(u), target.hex) > T.stalkDistance; moves++) {
    const m = bestMove(s, u, timeLeft(u), score);
    if (!m) break;
    u.plan.push(moveAction(m));
  }
  const d = hexDistance(posAfter(u), target.hex);
  if (d <= T.stalkDistance && d > 1 && timeLeft(u) >= cost('crouch') && nextRand(s) < T.crouchChance) u.plan.push({ type: 'crouch', target: target.id });
}

/**
 * The strangler orchid never moves. Each round: the lash it drew back last round lands first; it feeds when it is hurt
 * and a root lives; it thorns any hero within reach; and it draws a vine back at the nearest hero in lash range, which the
 * squad can read a round ahead. It does not draw a vine back in the round its last lash lands.
 */
function planOrchid(s: FightState, u: Unit, heroes: Unit[]): void {
  const T = AI.orchid;
  const roots = s.units.filter((v) => v.alive && UNIT_KINDS[v.kind].partOf === u.kind).length;
  if (roots && u.maxHp - u.hp >= T.feedMissing && timeLeft(u) >= cost('feed')) u.plan.push({ type: 'feed' });
  // A vine that just lashed needs a round to coil again, so the squad gets a quiet round between lashes.
  const lashAt = u.pending ? undefined : nearest(u.hex, heroes.filter((h) => hexDistance(u.hex, h.hex) <= T.lashRange));
  const keep = lashAt ? cost('drawBack') : 0;
  const close = nearest(u.hex, heroes.filter((h) => hexDistance(u.hex, h.hex) <= T.thornRange));
  if (close) while (timeLeft(u) - keep >= cost('thorn')) u.plan.push({ type: 'thorn', target: close.id });
  if (lashAt && timeLeft(u) >= cost('drawBack')) u.plan.push({ type: 'drawBack', target: lashAt.id });
}

function planFoe(s: FightState, u: Unit): void {
  const heroes = foesOf(s, u);
  if (!heroes.length) return;
  switch (u.kind) {
    case 'boar':
      return planMelee(s, u, chooseTarget(s, u)!, AI.boar.maxMoves, 'gore');
    case 'mossBoar':
      return planMelee(s, u, chooseTarget(s, u)!, AI.mossBoar.maxMoves, 'gore', 'pawGround', AI.mossBoar.windupChance);
    case 'puffcap':
      return planMelee(s, u, chooseTarget(s, u)!, AI.puffcap.maxMoves, 'nip');
    case 'glowBeetle':
      return planMelee(s, u, chooseTarget(s, u)!, AI.glowBeetle.maxMoves, 'bite');
    case 'deer': {
      // Slip out of melee, then send insects at the weakest hero within range.
      const goal = weakest(u.hex, heroes)!;
      return planShooter(s, u, goal, { attack: 'insects', standOff: AI.deer.standOff, maxMoves: AI.deer.maxMoves, avoidHeroes: true, pick: weakest });
    }
    case 'vineSnake': {
      const goal = chooseTarget(s, u)!;
      return planShooter(s, u, goal, { attack: 'lash', standOff: AI.vineSnake.standOff, maxMoves: AI.vineSnake.maxMoves, avoidHeroes: false, pick: (from, list) => list.find((v) => v === goal) ?? weakest(from, list) });
    }
    case 'mossLynx':
      return planLynx(s, u, chooseTarget(s, u)!);
    case 'orchid':
      return planOrchid(s, u, heroes);
    default:
      return;
  }
}

/** One foe plans a lane from where it stands, as if a round started now (the turn-order system takes its first action). */
export function planOneFoe(s: FightState, u: Unit): void {
  u.plan = [];
  if (!u.alive) return;
  if (u.pending) u.plan.push({ type: u.pending.strike });
  planFoe(s, u);
}

/** Every living foe plans its round. Heroes' plans are left alone. */
export function planFoes(s: FightState): void {
  for (const u of s.units) {
    if (u.side !== 'foe') continue;
    u.plan = [];
    if (!u.alive) continue;
    if (u.pending) u.plan.push({ type: u.pending.strike });
    planFoe(s, u);
  }
}

/** What the squad can read of a foe's plan before it plays. With a living Hunter every attack and its time is shown,
 *  so a wind-up can be read a round early. Without one, only the attacks that start right away are. */
export function revealedPlan(s: FightState, u: Unit): { i: number; start: number; cost: number; action: Action }[] {
  const hunter = s.units.some((v) => v.alive && v.kind === 'hunter');
  return schedule(u.plan).filter((e) => ACTIONS[e.action.type].effect !== 'move' && (hunter || e.start === 0));
}

/** Who each foe is going for this round, for the lanes: the target of its first aimed action. */
export function intentOf(u: Unit): string | null {
  return u.plan.find((a) => a.target)?.target ?? null;
}

/** True if the hex is marked by a wind-up waiting to land at the start of this round. */
export function isMarked(s: FightState, h: Hex): boolean {
  return living(s, 'foe').some((u) => u.pending?.hexes.some((m) => hexEquals(m, h)));
}
