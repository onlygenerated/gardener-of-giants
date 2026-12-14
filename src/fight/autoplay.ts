import { hexDistance, hexKey } from '../hex/hex';
import { isMarked } from './ai';
import { distanceField } from './paths';
import { addAction, allLegalMoves, bombHexes, clearPlan, healTargets, pickTarget, posAfter, stockLeft, visibleFoes, whyNot } from './plan';
import { ACTIONS, UNIT_KINDS, type ActionId } from './rules';
import { foesOf, living, nearest, unitById, type FightState, type Unit } from './state';

// A plain planner for the heroes, so tests can play a whole fight without a person. Each hero steps off marked
// hexes, then uses its kit the obvious way: the Brewer salves a hurt ally and bombs the thickest knot of foes,
// the Hunter marks the strongest foe in reach, and everyone shoots, the marked foe first, with the biggest hit
// that fits. With nothing in reach a hero walks toward the nearest foe. Milestone 9's automatic fights grow from here.

function markedByAnyone(s: FightState): string | undefined {
  for (const u of living(s, 'hero')) for (const a of u.plan) if (ACTIONS[a.type].effect === 'mark') return a.target;
  return undefined;
}

function planHero(s: FightState, u: Unit): void {
  const kit = UNIT_KINDS[u.kind].actions;
  const has = (t: ActionId) => kit.includes(t) && stockLeft(u, t) > 0;

  if (isMarked(s, u.hex)) {
    const safe = allLegalMoves(s, u).find((m) => m.type === 'step' && !isMarked(s, m.to));
    if (safe) addAction(s, u, { type: 'step', by: safe.by });
  }

  if (has('salve')) {
    const hurt = healTargets(s, u, 'salve')
      .filter((v) => v.maxHp - v.hp >= 4)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) addAction(s, u, { type: 'salve', target: hurt.id });
  }

  if (has('mark') && !markedByAnyone(s)) {
    const strongest = visibleFoes(s, u)
      .filter((v) => hexDistance(posAfter(u), v.hex) <= (ACTIONS.mark.range ?? 0))
      .sort((a, b) => b.hp - a.hp)[0];
    if (strongest) addAction(s, u, { type: 'mark', target: strongest.id });
  }

  if (has('bomb')) {
    let best: { at: { q: number; r: number }; hits: number } | null = null;
    for (const h of bombHexes(s, u, 'bomb')) {
      const hits = foesOf(s, u).filter((f) => hexDistance(f.hex, h) <= 1).length;
      if (hits && (!best || hits > best.hits)) best = { at: h, hits };
    }
    if (best) addAction(s, u, { type: 'bomb', at: best.at });
  }

  const shots = kit.filter((t) => ACTIONS[t].effect === 'shot').sort((a, b) => (ACTIONS[b].damage ?? 0) - (ACTIONS[a].damage ?? 0));
  for (let guard = 0; guard < 6; guard++) {
    const focus = markedByAnyone(s);
    let fired = false;
    for (const type of shots) {
      const target = pickTarget(s, u, type, focus);
      if (target && !whyNot(s, u, type, target.id) && addAction(s, u, { type, target: target.id })) {
        fired = true;
        break;
      }
    }
    if (fired) continue;
    if (shots.some((t) => pickTarget(s, u, t))) break;
    // Nobody in reach: step toward the nearest foe, seen or not.
    const goal = nearest(posAfter(u), visibleFoes(s, u).length ? visibleFoes(s, u) : foesOf(s, u));
    if (!goal) break;
    const field = distanceField(s, goal.hex);
    const here = field.get(hexKey(posAfter(u))) ?? 99;
    const step = allLegalMoves(s, u)
      .filter((m) => m.type === 'step' && !isMarked(s, m.to))
      .sort((a, b) => (field.get(hexKey(a.to)) ?? 99) - (field.get(hexKey(b.to)) ?? 99))[0];
    if (!step || (field.get(hexKey(step.to)) ?? 99) >= here || hexDistance(step.to, goal.hex) < 1) break;
    if (!addAction(s, u, { type: 'step', by: step.by })) break;
  }
}

export function autoPlanHeroes(s: FightState): void {
  for (const u of living(s, 'hero')) clearPlan(s, u);
  for (const u of living(s, 'hero')) planHero(s, unitById(s, u.id)!);
}
