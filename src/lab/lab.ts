import { heroGear, newCamp, type CampState } from '../camp/camp';
import { pathFlasks, pathFor } from '../camp/levels';
import { chamberAt, chamberById, enterCorpse, newCorpse, reveal, walkable, type CorpseState, type Inside } from '../corpse/corpse';
import { autoLeaderChoice, ensureDungeon, inFight, leaderTurn, playTurn, stepInside } from '../corpse/dungeon';
import { MOSSBACK_MAP, type Corpse } from '../corpse/mossback';
import { generateCorpse, type GenMap } from '../gen/generate';
import { fairCorpse, type FairMap } from '../gen/fair';
import { HERO_KINDS, type KindId } from '../fight/rules';
import { cellAt } from '../board/board';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../hex/hex';
import { newOverworld, withHeroes } from '../overworld/world';

// The room lab (a test tool, first slice): pick a squad and drop straight into the Mossback's open dungeon, with no
// camp, story or overworld. Since G2 the Mossback is a generated one, made from the setup's seed (labMap), and the same
// seed is the seed of the run. Since G3 every fight room of that map is played by the automatic planner first, with the
// lab's own squad, and rolled again when the planner loses it too often (labFairMap). Nothing here touches the save, the balance log or the journal: the lab's squad is made
// from a throwaway camp, and a hero who falls in the lab is only gone until the next lab run.

export interface LabSetup {
  /** Heroes in the squad, one to three, in HERO_KINDS order. */
  heroes: KindId[];
  leader: KindId;
  /** Heroes at level 2, with their one path taken. Everyone else is at level 1. */
  level2: KindId[];
  /** The chamber to start beside: the squad stands in the doorway just short of it. The mouth starts at the mouth. */
  start: string;
  seed: number;
}

export const DEFAULT_LAB: LabSetup = { heroes: ['hunter', 'brewer'], leader: 'hunter', level2: [], start: 'a', seed: 5 };

/** Seeds the lab hands out are whole numbers below this, so they stay short enough to read off the screen and type back in. */
export const LAB_SEEDS = 1_000_000;

/** The generated Mossback for a lab seed (side track G2): the same seed always gives the same map. */
export function labMap(seed: number): GenMap {
  return generateCorpse(seed);
}

/** The next seed to try: always a different one, and the same one every time for a given seed, so a reroll can be replayed. */
export function rerollSeed(seed: number): number {
  const next = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const small = next % LAB_SEEDS;
  return small === seed ? (small + 1) % LAB_SEEDS : small;
}

/** A fresh seed for opening the lab: the one place that reads the clock, so the rest stays reproducible. */
export function freshSeed(): number {
  return Math.floor(Math.random() * LAB_SEEDS);
}

/** Chambers the lab can start at: the mouth, and each chamber with a fight, in map order. */
export function labStarts(map: Corpse = MOSSBACK_MAP): { id: string; name: string }[] {
  const entry = chamberAt(map.mouth, map)!;
  return [entry, ...map.chambers.filter((c) => c.fight)].map((c) => ({ id: c.id, name: c.id === entry.id ? `${c.name} (the way in)` : c.name }));
}

/** The throwaway camp the lab squad comes from: the chosen heroes, default weapons, field clothes, a full flask kit. */
export function labCamp(setup: LabSetup): CampState {
  const base = newCamp();
  const heroes: CampState['heroes'] = {};
  for (const h of setup.level2) if (setup.heroes.includes(h)) heroes[h] = { xp: 15, level: 2, path: pathFor(h)?.id ?? null };
  return { ...base, roster: [...setup.heroes], going: [...setup.heroes], leader: setup.leader, heroes };
}

/** The walk from the mouth to the nearest hex of a chamber, fog ignored, or null if there is none. Ends inside the chamber. */
function walkTo(chamber: string, map: Corpse): Hex[] | null {
  const from = new Map<string, Hex | null>([[hexKey(map.mouth), null]]);
  const open: Hex[] = [map.mouth];
  while (open.length) {
    const cur = open.shift()!;
    if (chamberAt(cur, map)?.id === chamber) {
      const path: Hex[] = [];
      for (let h: Hex | null | undefined = cur; h; h = from.get(hexKey(h))) path.unshift(h);
      return path;
    }
    for (const n of neighbors(cur)) {
      if (from.has(hexKey(n)) || !walkable(n, map)) continue;
      from.set(hexKey(n), cur);
      open.push(n);
    }
  }
  return null;
}

/**
 * The corpse with the squad standing just short of `chamber`, on the shortest walk in from the mouth. Every chamber on
 * that walk counts as walked into and cleared, with its fog lifted, so nothing behind the squad wakes.
 */
export function corpseBeside(chamber: string, seed: number, map: Corpse = MOSSBACK_MAP): CorpseState {
  const fresh = newCorpse(seed, map);
  const path = chamberById(chamber, map) ? walkTo(chamber, map) : null;
  if (!path || path.length < 2) return fresh;
  const before = path.slice(0, -1);
  // Stand on the last hex short of the chamber that belongs to a chamber (a doorway hex can belong to none).
  let stand = before.length - 1;
  while (stand > 0 && !chamberAt(before[stand], map)) stand--;
  const at = before[stand];
  const passed = [...new Set(before.map((h) => chamberAt(h, map)?.id).filter((id): id is string => !!id))];
  const seen = new Set<string>();
  for (const id of passed) for (const h of chamberById(id, map)!.hexes) for (const n of [h, ...neighbors(h)]) if (cellAt(map.board, n) && (hexEquals(n, h) || !map.chamberOf.has(hexKey(n)))) seen.add(hexKey(n));
  for (const h of before) seen.add(hexKey(h));
  return {
    ...fresh,
    at,
    trail: before.slice(0, stand + 1).reverse(),
    explored: [...seen],
    entered: passed,
    cleared: passed.filter((id) => chamberById(id, map)?.fight),
    chamber: chamberAt(at, map)!.id,
  };
}

/** A lab run: the squad inside the Mossback with the open dungeon made, standing where the setup says. */
export function labStart(setup: LabSetup, map: Corpse = labMap(setup.seed)): Inside {
  const heroes = HERO_KINDS.filter((k) => setup.heroes.includes(k));
  const camp = labCamp({ ...setup, heroes });
  const lead = heroes.includes(setup.leader) ? setup.leader : heroes[0];
  const extraFlasks = setup.level2.includes('brewer') ? pathFlasks(pathFor('brewer')?.id ?? null) : 0;
  const kit = { bombs: 2, salves: 2 + extraFlasks };
  const world = withHeroes(newOverworld(['hunter']), heroes.map((kind) => ({ kind, gear: heroGear(camp, kind, kit) })), lead);
  const base = setup.start === chamberAt(map.mouth, map)!.id ? newCorpse(setup.seed, map) : corpseBeside(setup.start, setup.seed, map);
  return ensureDungeon({ world, corpse: enterCorpseAt(world, base, map) }, map);
}

/** Like enterCorpse, but keeps where the squad stands when the lab put it beside a chamber. */
function enterCorpseAt(world: Inside['world'], c: CorpseState, map: Corpse): CorpseState {
  if (hexEquals(c.at, map.mouth)) return enterCorpse(world, c, map);
  return reveal({ world, corpse: { ...c, slots: {}, pack: [], prev: null, dungeon: undefined } }, map);
}

/**
 * The automatic planner plays one fight room of `map` (side track G3): the setup's squad starts beside the room, walks in
 * toward its feature until the creatures wake, and the leader is played by the planner until the fight is over. True when
 * the room's creatures all fall and someone is still standing. `play` seeds the dungeon, so each play can go differently.
 * A fight longer than `fightLimit` turns is a stalemate and counts as lost, so the check stays quick on big rooms.
 */
export function plannerWins(setup: LabSetup, map: Corpse, room: string, play: number, limit = 800, fightLimit = 150): boolean {
  let fought = 0;
  let i = labStart({ ...setup, start: room, seed: play }, map);
  const ch = chamberById(room, map)!;
  const goal = ch.at ?? ch.hexes[0];
  // Walk in until a fight starts, fight it out, and, since creatures wake one by one (Bigger maps and sight), walk on toward
  // any creature of the room still asleep until the room is cleared or the squad falls.
  for (let n = 0; n < limit && i.world.squad.length && !i.corpse.cleared.includes(room); n++) {
    if (inFight(i.corpse)) {
      // A fight still going after this many turns is a stalemate, and counts as lost (most planner wins take under 50).
      if (++fought > fightLimit) break;
      i = playTurn(i, leaderTurn(i, map) ? autoLeaderChoice(i, map) : undefined, map).inside;
      continue;
    }
    const left = i.corpse.dungeon?.units.filter((u) => u.alive && u.id.startsWith(`${room}:`)) ?? [];
    const to = left.length ? left.sort((a, b) => hexDistance(a.hex, i.corpse.at) - hexDistance(b.hex, i.corpse.at))[0].hex : goal;
    const path = walkAny(i.corpse.at, to, map);
    if (!path) break;
    // A step onto the creature itself would be a blow: stop next to it and wait, which is close enough to wake it.
    if (path.length === 1 && left.length) {
      i = leaderTurn(i, map) ? playTurn(i, { type: 'wait' }, map).inside : playTurn(i, undefined, map).inside;
      continue;
    }
    i = stepInside(i, path[0], map).inside;
  }
  return i.world.squad.length > 0 && i.corpse.cleared.includes(room);
}

/** The shortest walk from one hex to another over open ground, fog ignored, not counting `from`. */
function walkAny(from: Hex, to: Hex, map: Corpse): Hex[] | null {
  const back = new Map<string, Hex | null>([[hexKey(from), null]]);
  const queue = [from];
  for (let q = 0; q < queue.length; q++) {
    if (hexEquals(queue[q], to)) {
      const path: Hex[] = [];
      for (let h: Hex | null | undefined = to; h && !hexEquals(h, from); h = back.get(hexKey(h))) path.unshift(h);
      return path.length ? path : null;
    }
    for (const n of neighbors(queue[q])) {
      if (back.has(hexKey(n)) || !walkable(n, map)) continue;
      back.set(hexKey(n), queue[q]);
      queue.push(n);
    }
  }
  return null;
}

/** The lab's map for a setup, with every fight room checked by the planner playing the setup's own squad (side track G3). */
export function labFairMap(setup: LabSetup): FairMap {
  return fairCorpse(setup.seed, (map, room, play) => plannerWins(setup, map, room, play));
}

/** What the check did, in a line: how many rolls the rooms needed, and any room that never passed. */
export function fairLine(fair: FairMap): string {
  const name = (id: string) => chamberById(id, fair.map)?.name ?? id;
  const rolled = fair.rooms.filter((r) => r.rerolls > 0).map((r) => `${name(r.id)} ${r.rerolls}`);
  const failed = fair.rooms.filter((r) => !r.passed).map((r) => `${name(r.id)} (best ${r.wins} of ${r.plays})`);
  const head = `Planner check: ${fair.rooms.length} fight rooms, ${fair.rerolls} ${fair.rerolls === 1 ? 'reroll' : 'rerolls'}${rolled.length ? ` (${rolled.join(', ')})` : ''}.`;
  return failed.length ? `${head} Never passed: ${failed.join(', ')}.` : head;
}
