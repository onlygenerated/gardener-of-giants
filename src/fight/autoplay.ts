import { hexDistance, hexKey } from '../hex/hex';
import { isMarked } from './ai';
import { distanceField } from './paths';
import { addAction, allLegalMoves, clearPlan, pickTarget, posAfter, visibleFoes, whyNot } from './plan';
import { foesOf, living, nearest, type FightState } from './state';

// A plain planner for the heroes, so tests can play a whole fight without a person. It steps off marked
// hexes, shoots the nearest foe it can see, and walks toward the foes when none is in reach.
// Milestone 9's automatic fights will grow from here.

export function autoPlanHeroes(s: FightState): void {
  for (const u of living(s, 'hero')) {
    clearPlan(s, u);
    if (isMarked(s, u.hex)) {
      const safe = allLegalMoves(s, u).find((m) => m.type === 'step' && !isMarked(s, m.to));
      if (safe) addAction(s, u, { type: 'step', by: safe.by });
    }
    for (let guard = 0; guard < 6; guard++) {
      const target = pickTarget(s, u, 'aimed') ?? pickTarget(s, u, 'quick');
      if (target) {
        if (!whyNot(s, u, 'aimed', target.id) && addAction(s, u, { type: 'aimed', target: target.id })) continue;
        if (!whyNot(s, u, 'quick', target.id) && addAction(s, u, { type: 'quick', target: target.id })) continue;
        break;
      }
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
}
