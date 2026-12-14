import { hexDistance, hexEquals, hexKey, type Hex } from '../hex/hex';
import { distanceField } from './paths';
import { cost, ghostOf, moveOptions, posAfter, timeLeft } from './plan';
import { nextRand } from './rng';
import { ACTIONS, AI, UNIT_KINDS, type ActionId } from './rules';
import { lineOfSight } from './sight';
import { foesOf, living, nearest, type FightState, type Unit } from './state';

// How the placeholder creatures plan a round. Each living foe plans in turn and avoids the hexes the ones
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

function planThornback(s: FightState, u: Unit, target: Unit): void {
  const tune = AI.thornback;
  const field = distanceField(s, target.hex);
  const far = (h: Hex) => field.get(hexKey(h)) ?? 99;
  for (let moves = 0; moves < tune.maxMoves && hexDistance(posAfter(u), target.hex) > 1; moves++) {
    const m = bestMove(s, u, timeLeft(u), far);
    if (!m) break;
    u.plan.push({ type: m.type, by: m.by });
  }
  if (hexDistance(posAfter(u), target.hex) > 1) return;
  const windup = !u.plan.length || ACTIONS[u.plan[0].type].effect !== 'strike' ? nextRand(s) < tune.windupChance : false;
  const keep = windup ? cost('rearUp') : 0;
  while (timeLeft(u) - keep >= cost('gore')) u.plan.push({ type: 'gore', target: target.id });
  if (windup && timeLeft(u) >= cost('rearUp')) u.plan.push({ type: 'rearUp', target: target.id });
}

function planSpitter(s: FightState, u: Unit, target: Unit): void {
  const tune = AI.spitter;
  const range = ACTIONS.spit.range ?? 4;
  const field = distanceField(s, target.hex);
  // Lower is better: first get within range, then be near the stand-off distance with a clear line.
  const score = (h: Hex) => {
    const d = Math.min(field.get(hexKey(h)) ?? 99, hexDistance(h, target.hex) + 2);
    const line = lineOfSight(s.board, h, target.hex) ? 0 : 3;
    return Math.max(0, d - range) * 10 + Math.abs(d - tune.standOff) + line;
  };
  for (let moves = 0; moves < tune.maxMoves; moves++) {
    const from = posAfter(u);
    const d = hexDistance(from, target.hex);
    if (d <= range && d >= 2 && lineOfSight(s.board, from, target.hex)) break;
    const m = bestMove(s, u, timeLeft(u), score);
    if (!m) break;
    u.plan.push({ type: m.type, by: m.by });
  }
  const from = posAfter(u);
  if (hexDistance(from, target.hex) > range || !lineOfSight(s.board, from, target.hex)) return;
  const windup = !u.plan.length || ACTIONS[u.plan[0].type].effect !== 'strike' ? nextRand(s) < tune.windupChance : false;
  const keep = windup ? cost('swell') : 0;
  while (timeLeft(u) - keep >= cost('spit')) u.plan.push({ type: 'spit', target: target.id });
  if (windup && timeLeft(u) >= cost('swell')) u.plan.push({ type: 'swell', target: target.id });
}

/** Every living foe plans its round. Heroes' plans are left alone. */
export function planFoes(s: FightState): void {
  for (const u of s.units) {
    if (u.side !== 'foe') continue;
    u.plan = [];
    if (!u.alive) continue;
    if (u.pending) u.plan.push({ type: u.pending.strike });
    const target = chooseTarget(s, u);
    if (!target) continue;
    if (u.kind === 'thornback') planThornback(s, u, target);
    else if (u.kind === 'spitter') planSpitter(s, u, target);
  }
}

/** Who each foe is going for this round, for the lanes: the target of its first aimed action. */
export function intentOf(u: Unit): string | null {
  return u.plan.find((a) => a.target)?.target ?? null;
}

/** True if the hex is marked by a wind-up waiting to land at the start of this round. */
export function isMarked(s: FightState, h: Hex): boolean {
  return living(s, 'foe').some((u) => u.pending?.hexes.some((m) => hexEquals(m, h)));
}
