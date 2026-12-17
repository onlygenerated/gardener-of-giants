import { expect } from 'vitest';
import { heroGear, newCamp, recruit } from '../src/camp/camp';
import { chamberAt, chamberById, corpsePath, enterCorpse, isSeen, newCorpse, walkable, type Inside } from '../src/corpse/corpse';
import { autoLeaderChoice, dungeonVision, ensureDungeon, fightOf, homeOf, inFight, leaderTurn, playOthers, playTurn, stepInside, type DungeonEvent } from '../src/corpse/dungeon';
import { ACTIONS } from '../src/fight/rules';
import { unitSpotted } from '../src/fight/sight';
import { heroChoice } from '../src/fight/turns';
import type { Unit } from '../src/fight/state';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import type { KindId } from '../src/fight/rules';
import type { FightState } from '../src/fight/state';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';
import { newOverworld, withHeroes, type OverworldState } from '../src/overworld/world';

// Shared by the tests that need a squad inside the Mossback. Since milestone 16 the Mossback is an open dungeon
// (src/corpse/dungeon.ts): the squad walks a step at a time on one turn-order clock with every creature on the map, and a
// fight is the creatures of a chamber waking up. Not a test file itself.

export const map = MOSSBACK_MAP;

/** A squad with camp's gear, wounds as given, at full health otherwise. */
export function squad(kinds: KindId[] = ['hunter', 'brewer'], leader: KindId = kinds[0], hp: Partial<Record<KindId, number>> = {}): OverworldState {
  const camp = recruit(recruit(newCamp(), 'brewer'), 'spotter');
  const w = withHeroes(newOverworld(['hunter']), kinds.map((kind) => ({ kind, gear: heroGear(camp, kind) })), leader);
  return { ...w, squad: w.squad.map((m) => ({ ...m, hp: Math.min(m.maxHp, hp[m.kind] ?? m.maxHp) })) };
}

/** The squad just inside the belly mouth, with the open dungeon made. */
export function goIn(kinds?: KindId[], leader?: KindId, hp: Partial<Record<KindId, number>> = {}): Inside {
  const world = squad(kinds, leader, hp);
  return ensureDungeon({ world, corpse: enterCorpse(world, newCorpse(5)) });
}

/** Where a hero stands in the dungeon. */
export function heroAt(i: Inside, kind: KindId): Hex | undefined {
  return i.corpse.dungeon!.units.find((u) => u.id === kind && u.alive)?.hex;
}

/**
 * Walks toward a hex the way the screen does, step by step, stopping when a fight starts. While the hex is still in
 * fog it heads for the seen hex of the same chamber nearest to it, as a player would, and when none of that chamber is
 * seen yet, for the edge of the fog nearest to it (a seen hex next to unseen floor). Returns every event.
 */
export function walk(i: Inside, to: Hex): { inside: Inside; events: DungeonEvent[] } {
  const events: DungeonEvent[] = [];
  // Since the maps doubled (Bigger maps and sight) the goal is picked again every step, as the fog lifts on the way.
  for (let guard = 0; guard < 200 && !hexEquals(i.corpse.at, to); guard++) {
    const goal = goalToward(i, to);
    if (hexEquals(i.corpse.at, goal)) break;
    const path = corpsePath(i.corpse, goal);
    expect(path, `no path to ${hexKey(goal)}`).not.toBeNull();
    const before = i.corpse.at;
    const r = stepInside(i, path![0]);
    i = r.inside;
    events.push(...r.events);
    if (r.events.some((e) => e.kind === 'wake' || e.kind === 'lost')) break;
    // Someone in the way: wait a turn for them to move.
    if (hexEquals(before, i.corpse.at) && leaderTurn(i)) i = playOthers(playTurn(i, { type: 'wait' }).inside).inside;
  }
  return { inside: i, events };
}

/** Where a player heading for `to` walks now: `to` itself once seen, else the nearest seen hex of its chamber, else the fog edge. */
export function goalToward(i: Inside, to: Hex): Hex {
  if (isSeen(i.corpse, to)) return to;
  const ch = chamberAt(to);
  const near = (list: Hex[]) => list.filter((h) => isSeen(i.corpse, h) && corpsePath(i.corpse, h)).sort((a, b) => hexDistance(a, to) - hexDistance(b, to));
  const inChamber = near(ch?.hexes ?? []);
  const edge = near(map.board.cells.map((c) => c.hex).filter((h) => neighbors(h).some((n) => walkable(n) && !isSeen(i.corpse, n))));
  return inChamber[0] ?? edge[0] ?? to;
}

/**
 * Plays the leader's turns by the automatic planner, and everyone else's by their AI, until no fight is under way. Since
 * step F1 creatures notice the squad one by one, so once nothing hunts it the leader goes after the creatures still asleep
 * in the chambers that fought: it shoots one in view, or walks toward the nearest. Stops when those chambers are cleared.
 */
export function fightOut(i: Inside, limit = 600): { inside: Inside; events: DungeonEvent[] } {
  const events: DungeonEvent[] = [];
  const chambers = new Set(i.corpse.dungeon!.awake);
  for (let n = 0; n < limit && i.world.squad.length; n++) {
    for (const id of i.corpse.dungeon!.awake) chambers.add(id);
    if (inFight(i.corpse)) {
      const r = playTurn(i, leaderTurn(i) ? autoLeaderChoice(i) : undefined);
      i = r.inside;
      events.push(...r.events);
      continue;
    }
    const left = [...chambers].filter((id) => !i.corpse.cleared.includes(id));
    if (!left.length) break;
    if (!leaderTurn(i)) {
      const o = playOthers(i);
      i = o.inside;
      events.push(...o.events);
      continue;
    }
    const opened = left.map((id) => openOn(i, id)).find((x) => x);
    if (opened) {
      i = opened.inside;
      events.push(...opened.events);
      continue;
    }
    const lead = heroAt(i, i.world.leader)!;
    const sleeper = fightOf(i.corpse).units.filter((u) => u.side === 'foe' && u.alive && left.includes(homeOf(u.id) ?? '')).sort((a, b) => hexDistance(a.hex, lead) - hexDistance(b.hex, lead))[0];
    if (!sleeper) break;
    const goal = goalToward(i, sleeper.hex);
    const path = corpsePath(i.corpse, hexEquals(goal, sleeper.hex) ? neighbors(sleeper.hex).filter((h) => walkable(h)).sort((a, b) => hexDistance(a, lead) - hexDistance(b, lead))[0] : goal);
    if (!path?.length) break;
    const r = stepInside(i, path[0]);
    i = r.inside;
    events.push(...r.events);
  }
  return { inside: i, events };
}

/** Every creature that is awake falls at once, and the next turn clears their chambers. */
export function winNow(i: Inside): { inside: Inside; events: DungeonEvent[] } {
  const d = i.corpse.dungeon!;
  const units = d.units.map((u) => (u.side === 'foe' && d.awake.includes(homeOf(u.id) ?? '') ? { ...u, alive: false, hp: 0, pending: null } : u));
  const x: Inside = { ...i, corpse: { ...i.corpse, dungeon: { ...d, units } } };
  const r = playTurn(x, leaderTurn(x) ? { type: 'wait' } : undefined);
  return { inside: r.inside, events: r.events };
}

/** Sets the heroes' hit points, in the squad and in the dungeon. */
export function withHp(i: Inside, hp: Partial<Record<KindId, number>>): Inside {
  const squadNow = i.world.squad.map((m) => ({ ...m, hp: Math.min(m.maxHp, hp[m.kind] ?? m.maxHp) }));
  const d = i.corpse.dungeon!;
  const units = d.units.map((u) => (u.side === 'hero' ? { ...u, hp: squadNow.find((m) => m.kind === u.id)?.hp ?? u.hp } : u));
  return { world: { ...i.world, squad: squadNow }, corpse: { ...i.corpse, dungeon: { ...d, units } } };
}

/**
 * Walks in from the mouth, chamber by chamber in map order, winning every fight on the way at once, until the creatures
 * in chamber `id` wake. Returns the squad standing where that fight begins, with the wounds asked for.
 */
export function reachFight(id: string, kinds?: KindId[], leader?: KindId, hp: Partial<Record<KindId, number>> = {}): Inside {
  // The walk is the same every time for one squad, so it is made once (nothing changes an Inside in place).
  const key = `${id}|${(kinds ?? []).join(',')}|${leader ?? ''}`;
  const known = reached.get(key);
  if (known) return withHp(known, hp);
  const r = walkToFight(id, kinds, leader);
  reached.set(key, r);
  return withHp(r, hp);
}

const reached = new Map<string, Inside>();

function walkToFight(id: string, kinds?: KindId[], leader?: KindId, hp: Partial<Record<KindId, number>> = {}): Inside {
  let i = goIn(kinds, leader, hp);
  for (const ch of map.chambers) {
    const target = ch.at ?? ch.hexes[0];
    for (let guard = 0; guard < 6 && !hexEquals(i.corpse.at, target); guard++) {
      const r = walk(i, target);
      i = r.inside;
      if (i.corpse.dungeon!.awake.includes(id)) return withHp(i, hp);
      if (inFight(i.corpse)) i = winNow(i).inside;
    }
  }
  throw new Error(`never reached the fight in ${chamberById(id)?.name ?? id}`);
}

/** The creatures of chamber `id` the squad can see now. */
export function seenOf(i: Inside, id: string): Unit[] {
  const s = fightOf(i.corpse);
  const vision = dungeonVision(i);
  return s.units.filter((u) => u.side === 'foe' && u.alive && homeOf(u.id) === id && vision.has(hexKey(u.hex)) && unitSpotted(s, u, vision));
}

/** When a creature of chamber `id` is in view, the leader shoots it with its hardest shot in reach, which starts it hunting. */
function openOn(i: Inside, id: string): { inside: Inside; events: DungeonEvent[] } | null {
  if (!leaderTurn(i)) return null;
  const s = fightOf(i.corpse);
  const me = s.units.find((u) => u.id === i.world.leader)!;
  const shots = me.kit.filter((t) => ACTIONS[t].effect === 'shot').sort((a, b) => (ACTIONS[b].damage ?? 0) - (ACTIONS[a].damage ?? 0));
  for (const v of seenOf(i, id)) {
    for (const t of shots) {
      const c = heroChoice(s, { type: t, target: v.id });
      if ('choice' in c) return playTurn(i, c.choice);
    }
  }
  return null;
}

/**
 * One chamber's fight on its own, for the tests of how a fight plays: the heroes and that chamber's creatures where they
 * stand, on the dungeon's ground, with the clock started again at 0 and the fight ending when a side is down (the open
 * dungeon itself never ends). The creatures of other chambers are left out, and the creatures' ids lose their chamber
 * (`b:mossBoar` is `mossBoar` here), as in the arena. A seed, when given, replaces the dungeon's random state.
 */
export function battleOf(i: Inside, id: string, seed?: number): FightState {
  const s = fightOf(i.corpse);
  const units = s.units.filter((u) => u.side === 'hero' || homeOf(u.id) === id);
  // Every creature of the chamber is in this fight, the ones still asleep too (step F1 wakes them one by one): like a
  // creature that notices the squad, none acts before the leader.
  const lead = s.turns!.clocks[i.world.leader] ?? 0;
  const t = { ...s.turns!, clocks: Object.fromEntries(Object.entries(s.turns!.clocks).map(([k, v]) => [k, homeOf(k) === id ? Math.max(v, lead) : v])) };
  const zero = Math.min(...units.filter((u) => u.alive).map((u) => t.clocks[u.id] ?? 0));
  const shift = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([k]) => units.some((u) => u.id === k)).map(([k, v]) => [k, Math.max(0, v - zero)]));
  const bare = (x: string) => (homeOf(x) ? x.slice(x.indexOf(':') + 1) : x);
  const ids = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [bare(k), v]));
  return {
    ...s,
    units: units.map((u) => ({ ...u, id: bare(u.id), hex: { ...u.hex }, stock: { ...u.stock }, kit: [...u.kit] })),
    round: 1,
    open: false,
    idle: [],
    rng: seed === undefined ? s.rng : seed >>> 0,
    turns: { ...t, clocks: ids(shift(t.clocks)), spent: Object.fromEntries(units.map((u) => [bare(u.id), 0])), acts: Object.fromEntries(units.map((u) => [bare(u.id), 0])), time: 0, markedUntil: {}, struckAt: {}, attacked: [], moved: [] },
  };
}

/**
 * The squad is suddenly in chamber `to`, out of the fight's sight, and waits there until every fight under way has lost
 * track of it. Returns the events of the wait.
 */
export function getAway(i: Inside, to: string): { inside: Inside; events: DungeonEvent[] } {
  const open = chamberById(to)!.hexes.filter((h) => walkable(h));
  const d = i.corpse.dungeon!;
  const heroes = d.units.filter((u) => u.side === 'hero' && u.alive).map((u) => u.id);
  const order = [i.world.leader, ...heroes.filter((id) => id !== i.world.leader)];
  const units = d.units.map((u) => (heroes.includes(u.id) ? { ...u, hex: open[order.indexOf(u.id)] } : u));
  let x: Inside = { ...i, corpse: { ...i.corpse, at: open[0], trail: order.map((_, k) => open[k]), chamber: to, dungeon: { ...d, units } } };
  const events: DungeonEvent[] = [];
  const o = playOthers(x);
  x = o.inside;
  events.push(...o.events);
  for (let n = 0; n < 80 && inFight(x.corpse); n++) {
    const t = playTurn(x, { type: 'wait' });
    const p = playOthers(t.inside);
    x = p.inside;
    events.push(...t.events, ...p.events);
  }
  return { inside: x, events };
}
