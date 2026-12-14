import { hexDistance, hexEquals, hexKey, type Hex } from '../hex/hex';
import { distanceField } from './paths';
import { cost, ghostOf, moveOptions, posAfter, schedule, timeLeft } from './plan';
import { nextRand } from './rng';
import { ACTIONS, AI, UNIT_KINDS, type ActionId } from './rules';
import { lineOfSight } from './sight';
import { foesOf, living, nearest, type Action, type FightState, type Unit } from './state';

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
function bestMove(s: FightState, u: Unit, left: number, score: (h: Hex) => number): { type: ActionId; by: Hex; to: Hex } | null {
  const from = posAfter(u);
  let best: { type: ActionId; by: Hex; to: Hex; sc: number; c: number } | null = null;
  const here = score(from);
  for (const type of UNIT_KINDS[u.kind].actions) {
    if (ACTIONS[type].effect !== 'move' || cost(type) > left) continue;
    for (const m of moveOptions(s, type, from, blockedFor(s, u))) {
      const sc = score(m.to);
      if (sc >= here) continue;
      if (!best || sc < best.sc || (sc === best.sc && cost(type) < best.c)) best = { ...m, sc, c: cost(type) };
    }
  }
  return best && { type: best.type, by: best.by, to: best.to };
}

/** Closes in on `target` with up to `maxMoves` moves, stopping next to it. */
function closeIn(s: FightState, u: Unit, target: Unit, maxMoves: number): void {
  const field = distanceField(s, target.hex);
  const far = (h: Hex) => field.get(hexKey(h)) ?? 99;
  for (let moves = 0; moves < maxMoves && hexDistance(posAfter(u), target.hex) > 1; moves++) {
    const m = bestMove(s, u, timeLeft(u), far);
    if (!m) break;
    u.plan.push({ type: m.type, by: m.by });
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
    return Math.max(0, d - range) * 10 + Math.abs(d - opts.standOff) + line + crowd;
  };
  const settled = (from: Hex) => {
    const d = hexDistance(from, goal.hex);
    const crowd = opts.avoidHeroes && heroes.some((v) => hexDistance(v.hex, from) <= 1);
    return d <= range && d >= Math.min(2, opts.standOff) && lineOfSight(s.board, from, goal.hex) && !crowd;
  };
  for (let moves = 0; moves < opts.maxMoves; moves++) {
    if (settled(posAfter(u))) break;
    const m = bestMove(s, u, timeLeft(u), score);
    if (!m) break;
    u.plan.push({ type: m.type, by: m.by });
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
    default:
      return;
  }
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
