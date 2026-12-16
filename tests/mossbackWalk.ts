import { expect } from 'vitest';
import { heroGear, newCamp, recruit } from '../src/camp/camp';
import { applyChamberFight, chamberAt, chamberById, corpsePath, enterCorpse, isSeen, newCorpse, startChamberFight, stepInside, walkable, type Inside, type StepEvent } from '../src/corpse/corpse';
import { MOSSBACK_MAP, type Chamber } from '../src/corpse/mossback';
import type { KindId } from '../src/fight/rules';
import type { FightState } from '../src/fight/state';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';
import { newOverworld, withHeroes, type OverworldState } from '../src/overworld/world';

// Shared by the tests that need a squad inside the Mossback (milestone 13: fights play in place, so a fight needs the
// squad standing at the chamber, not a bare roster). Not a test file itself.

export const map = MOSSBACK_MAP;

/** A squad with camp's gear, wounds as given, at full health otherwise. */
export function squad(kinds: KindId[] = ['hunter', 'brewer'], leader: KindId = kinds[0], hp: Partial<Record<KindId, number>> = {}): OverworldState {
  const camp = recruit(recruit(newCamp(), 'brewer'), 'spotter');
  const w = withHeroes(newOverworld(['hunter']), kinds.map((kind) => ({ kind, gear: heroGear(camp, kind) })), leader);
  return { ...w, squad: w.squad.map((m) => ({ ...m, hp: Math.min(m.maxHp, hp[m.kind] ?? m.maxHp) })) };
}

/** The squad just inside the belly mouth. */
export function goIn(kinds?: KindId[], leader?: KindId, hp: Partial<Record<KindId, number>> = {}): Inside {
  const world = squad(kinds, leader, hp);
  return { world, corpse: enterCorpse(world, newCorpse(5)) };
}

/**
 * Walks toward a hex the way the screen does, step by step, stopping when a fight starts. When the hex is still in
 * fog it walks to the seen hex of the same chamber nearest to it first, as a player would, and when none of that
 * chamber is seen yet, to the edge of the fog nearest to it (a seen hex next to unseen floor). Returns every event.
 */
export function walk(i: Inside, to: Hex): { inside: Inside; events: StepEvent[] } {
  let goal = to;
  if (!isSeen(i.corpse, to)) {
    const ch = chamberAt(to);
    const near = (list: Hex[]) => list.filter((h) => isSeen(i.corpse, h) && corpsePath(i.corpse, h)).sort((a, b) => hexDistance(a, to) - hexDistance(b, to));
    const inChamber = near(ch?.hexes ?? []);
    const edge = near(map.board.cells.map((c) => c.hex).filter((h) => neighbors(h).some((n) => walkable(n) && !isSeen(i.corpse, n))));
    if (inChamber.length) goal = inChamber[0];
    else if (edge.length) goal = edge[0];
  }
  const path = corpsePath(i.corpse, goal);
  expect(path, `no path to ${hexKey(goal)}`).not.toBeNull();
  const events: StepEvent[] = [];
  for (const h of path!) {
    const r = stepInside(i, h);
    i = r.inside;
    events.push(...r.events);
    if (r.events.some((e) => e.kind === 'fight')) break;
  }
  return { inside: i, events };
}

/** A won fight in place: every creature down, the heroes as they started. */
export function wonFight(i: Inside, ch: Chamber, seed = 1): FightState {
  const s = startChamberFight(i.world, i.corpse, ch, seed);
  for (const u of s.units) if (u.side === 'foe') u.alive = false;
  s.phase = 'won';
  return s;
}

/**
 * Walks in from the mouth, chamber by chamber in map order, winning every fight on the way, until the fight in chamber
 * `id` starts. Returns the squad standing where that fight begins.
 */
export function reachFight(id: string, kinds?: KindId[], leader?: KindId, hp: Partial<Record<KindId, number>> = {}): Inside {
  let i = goIn(kinds, leader, hp);
  // Wounds are what the test asks for, whatever the walk in cost.
  const heal = (x: Inside): Inside => ({ ...x, world: { ...x.world, squad: x.world.squad.map((m) => ({ ...m, hp: Math.min(m.maxHp, hp[m.kind] ?? m.maxHp) })) } });
  for (const ch of map.chambers) {
    const target = ch.at ?? ch.hexes[0];
    for (let guard = 0; guard < 5 && !hexEquals(i.corpse.at, target); guard++) {
      const r = walk(i, target);
      i = r.inside;
      const fight = r.events.find((e) => e.kind === 'fight');
      if (fight && fight.kind === 'fight') {
        if (fight.chamber.id === id) return heal(i);
        i = applyChamberFight(i, fight.chamber, wonFight(i, fight.chamber)).inside;
        continue;
      }
    }
  }
  throw new Error(`never reached the fight in ${chamberById(id)?.name ?? id}`);
}
