import { cellAt, withGround, type Board } from '../board/board';
import { holdWeapon } from '../camp/camp';
import { kitWith, meleeAction, startWeapons, weaponById, type WeaponDef } from '../camp/items';
import { TERRAIN, type TerrainId } from '../board/terrain';
import { autoPlanHeroes, type AutoOptions, type Stance, clearShot, fedBy } from '../fight/autoplay';
import { bombHexes, cutHexes, pickTarget, salveFor, stockLeft, visibleFoes } from '../fight/plan';
import { autoHeroChoice, foeChoice, heroChoice, actorOf, startTurns, takeTurn, turnOrder, type OrderEntry, type TurnChoice, type TurnResult } from '../fight/turns';
import { vinesFrom } from '../fight/resolve';
import { nextRand } from '../fight/rng';
import { ACTIONS, FIGHT, SPEEDS, TURNS, UNIT_KINDS, type ActionId, type KindId } from '../fight/rules';
import { lineOfSight, squadVision, lightFrom } from '../fight/sight';
import { called, cloneFight, makeUnit, terrainAt, unitById, walkable as fightWalkable, type FightState, type TurnClock, type Unit } from '../fight/state';
import { arenaRoster, outfit } from '../fight/testFight';
import { DIRECTIONS, hexAdd, hexDistance, hexEquals, hexKey, neighbors, parseHexKey, type Hex } from '../hex/hex';
import type { OverworldState } from '../overworld/world';
import type { MomentId } from '../story/story';
import { chamberAt, chamberById, corpseBoard, dropFallen, fightWaits, foePlaces, momentFlag, POLLEN_WIND, stow, arrive, type CorpseState, type Inside, type StepEvent } from './corpse';
import { MOSSBACK, MOSSBACK_MAP, type Chamber, type Corpse } from './mossback';

// The open dungeon (milestone 16). Inside a corpse there is no fight lock and no separate fight: the whole map runs on one
// turn-order clock (src/fight/turns.ts), with every hero and every creature on it.
//
// - The player steers one leader. Time moves only when the leader acts: the leader's turn waits for the player, and every
//   other hero and creature takes its turns, in clock order, until the leader's comes up again.
// - The other heroes are companions, each with a stance (milestone 18, "stances and the lead" below): follow, guard the
//   leader, hang back and shoot, or hold position. On "follow" they keep close behind the leader away from a fight, and in
//   a fight they fight by the automatic planner (src/fight/autoplay.ts) but never stray more than DUNGEON.leash hexes from
//   it. The player can aim the leader, give a companion an order (milestone 17, "aiming and orders" below) and make any
//   living hero the leader at any time.
// - Creatures start in their chambers. The moss boar and the glow beetles wander their chamber; the rest lie still (the
//   lynx in its moss, the puffcaps in their log, the rooted orchid) and take no turns until the squad comes near.
// - Step F1 (one mode): each creature is asleep, wandering or hunting on its own. It starts hunting when it notices a hero
//   or when it is hurt. A chamber no longer wakes as one, and the screen does not switch into a fight mode.
// - Bigger maps and sight: a creature that is not hunting notices a hero only inside its wake range (DUNGEON.wake for a
//   sleeper, DUNGEON.wakeRoaming for a wanderer, both with a clear line), which is shorter than any hero's sight, or when a
//   hero attacks within DUNGEON.noise of it. Wanderers stay near their place (DUNGEON.roamReach). So the squad sees a
//   creature before it stirs, and all three heroes can get into a room before a fight starts. Once hunting, a creature
//   keeps the squad in view by its full sight.
// - Hunting creatures go after the squad by their usual AI, up to DUNGEON.chase hexes out of their chamber. One that has
//   not seen a hero for DUNGEON.loseTicks gives up on its own: it licks its wounds (full health again) and walks back to
//   its place, which is how a squad gets away. When the last creature of a chamber falls the chamber is cleared.
// - A chamber with any creature hunting counts as a fight under way, but only for the balance log and experience.
// - The dungeon is kept in the corpse's save (CorpseState.dungeon) as plain data, so a reload carries on from the last save
//   point: walking into a chamber, a fight starting, a hero falling, a fight ending.

export const DUNGEON = {
  /** Creatures that wander their chamber before they notice the squad. The rest lie still until it comes near. */
  roams: ['mossBoar', 'glowBeetle'] as KindId[],
  /** A wandering creature takes a step on this share of its idle turns; otherwise it waits. */
  roamChance: 0.3,
  /**
   * Wake range (Bigger maps and sight): a creature that lies still notices a hero only this close, with a clear line. A
   * hunting creature sees by its full sight instead.
   */
  wake: 2,
  /** Wake range of a wandering creature: a little more alert than a sleeper, still shorter than a hero's sight. */
  wakeRoaming: 3,
  /** A wandering creature stays within this many hexes of its place, so it does not drift to the doorway. */
  roamReach: 2,
  /** Noise: a hero's attack wakes every creature this close to the hero or to what it hit, seen or not. */
  noise: 4,
  /** Awake creatures follow the squad at most this many hexes out of their chamber. */
  chase: 3,
  /** Awake creatures give up once none of them has seen a hero for this many ticks. */
  loseTicks: 120,
  /** In a fight a companion walks back toward the leader once it is farther away than this. */
  leash: 4,
  /** A companion guarding the leader walks back to it once it is farther away than this, in a fight or out of one. */
  guardLeash: 1,
  /** A companion on "follow" with no shot steps to get one, but only onto a hex at most this far from the leader (step F1). */
  keepUp: 2,
};

/**
 * How a companion carries itself when it has no order (milestone 18). An order (a focus or a spot) comes first; once it
 * ends the companion goes back to its stance.
 */
export type CompanionStance = 'follow' | 'guard' | 'back' | 'hold';

export const COMPANION_STANCES: { id: CompanionStance; name: string; tag: string; note: string }[] = [
  { id: 'follow', name: 'Follow', tag: 'follows', note: 'Keeps close behind the leader and fights by its own judgment, never far from the leader.' },
  { id: 'guard', name: 'Guard', tag: 'guards the leader', note: 'Stays next to the leader and shoots whatever is nearest to it first.' },
  { id: 'back', name: 'Hang back', tag: 'hangs back', note: 'Trails behind, keeps its distance from the foes and shoots from there.' },
  { id: 'hold', name: 'Hold', tag: 'holds here', note: 'Stays where it stands now, fights from there, and steps off only to dodge a strike.' },
];

/** The dungeon as kept in a save: plain data, with the board kept as the ground that differs from the map. */
export interface DungeonState {
  units: Unit[];
  turns: TurnClock;
  round: number;
  rng: number;
  wind?: Hex;
  /** Ground that is not as the map draws it: vines cut, pollen drifted. Hex key to ground. */
  ground: Record<string, TerrainId>;
  /** Chamber ids with any creature hunting the squad: the fights under way, for the balance log. */
  awake: string[];
  /**
   * Creature ids hunting the squad (step F1). Missing in a save from before F1: then every creature of an awake chamber
   * hunts.
   */
  hunting?: string[];
  /** Creature id to the tick it last saw a hero, while it hunts. */
  lastSeen: Record<string, number>;
  /** Fights under way, for the balance log: chamber id to the tick it began and the heroes in it. */
  battles: Record<string, { since: number; heroes: string[] }>;
  /**
   * Who each hero aims at (milestone 17): hero id to creature id. The leader's comes from a tap on a creature, a
   * companion's from a "focus this one" order. Gone when the creature falls or goes home.
   */
  aims?: Record<string, string>;
  /** Where companions were sent ("go here", milestone 17): hero id to hex. A companion has an aim or a spot, never both. */
  spots?: Record<string, Hex>;
  /** Each companion's stance (milestone 18): hero id to stance. "follow" when missing. */
  stances?: Record<string, CompanionStance>;
  /** Where a companion on "hold" holds (milestone 18): the hex it stood on when told. Hero id to hex. */
  posts?: Record<string, Hex>;
}

/** Everything that can happen on a turn in the open dungeon, for the screen to show. */
export type DungeonEvent =
  | StepEvent
  /**
   * Creatures of a chamber noticed the squad and hunt it. `opens` when none of that chamber hunted before: a fight under
   * way starts, for the log and a save.
   */
  | { kind: 'wake'; chamber: Chamber; creatures: string[]; opens: boolean }
  /** The last creature of a chamber fell. */
  | { kind: 'won'; chamber: Chamber; loot: { item: string; to: KindId | 'pack' }[]; moments: MomentId[]; report: FightState }
  /** The last creature of a chamber still hunting lost the squad and went back. */
  | { kind: 'left'; chamber: Chamber; report: FightState }
  | { kind: 'fell'; heroes: KindId[] }
  /** Every hero is down. Reports for the fights under way go with it. */
  | { kind: 'lost'; reports: { chamber: Chamber; report: FightState }[] };

/** The chamber a creature belongs to, from its id (`chamber:id`), or null for a hero. */
export function homeOf(id: string): string | null {
  const i = id.indexOf(':');
  return i > 0 ? id.slice(0, i) : null;
}

function isHero(u: Unit): boolean {
  return u.side === 'hero';
}

/** A chamber's creatures as they start: round its feature, at full health. */
function chamberCreatures(ch: Chamber, map: Corpse): Unit[] {
  const roster = arenaRoster({ heroes: [], foes: ch.fight!.foes });
  const at = foePlaces(ch, roster, [], undefined, map);
  const { healthCap: cap, healthScale: scale, harder } = ch.fight!;
  return roster.map((r, i) => {
    const unit = makeUnit(`${ch.id}:${r.id}`, r.kind, at[i], r.name);
    if (scale) unit.hp = unit.maxHp = Math.max(1, Math.round(unit.maxHp * scale));
    if (harder) unit.shotBonus = harder;
    if (cap) unit.hp = unit.maxHp = Math.min(cap, unit.maxHp);
    return unit;
  });
}

const homes = new WeakMap<Corpse, Map<string, Hex>>();

/** Where a creature starts and goes back to when it gives up: its place in its chamber. */
function homeHex(id: string, map: Corpse): Hex | undefined {
  let m = homes.get(map);
  if (!m) {
    m = new Map();
    for (const ch of map.chambers) if (ch.fight) for (const u of chamberCreatures(ch, map)) m.set(u.id, u.hex);
    homes.set(map, m);
  }
  return m.get(id);
}

/** Creatures hunting the squad. A save from before step F1 has no list: every living creature of an awake chamber. */
export function huntingIds(d: DungeonState): string[] {
  return d.hunting ?? d.units.filter((u) => u.side === 'foe' && u.alive && d.awake.includes(homeOf(u.id) ?? '')).map((u) => u.id);
}

/**
 * A hero's kit with a blow it strikes by walking into a creature (step F2). Camp's gear always brings one (its melee weapon
 * or bare hands); a hero with no gear (tests, the Lab) gets its starting melee weapon's.
 */
function withMelee(kit: ActionId[], kind: KindId): ActionId[] {
  if (kit.some((a) => ACTIONS[a].melee)) return kit;
  const start = startWeapons(kind).melee;
  const blows = start ? weaponById(start).actions.filter((a) => ACTIONS[a].melee) : [];
  return [...kit, ...(blows.length ? blows : ['hit' as ActionId])];
}

/** Hero units for the squad, with camp's gear and wounds. The open dungeon has no Retreat: the squad walks away. */
function heroUnits(world: OverworldState, places: Map<KindId, Hex>): Unit[] {
  const config = {
    heroes: world.squad.map((m) => m.kind),
    foes: [],
    heroHp: Object.fromEntries(world.squad.map((m) => [m.kind, m.hp])),
    gear: Object.fromEntries(world.squad.flatMap((m) => (m.gear ? [[m.kind, m.gear]] : []))),
    leader: world.leader,
  };
  const roster = arenaRoster(config).filter((r) => places.has(r.kind));
  const units = roster.map((r) => makeUnit(r.id, r.kind, places.get(r.kind)!, r.name));
  outfit(units, config);
  for (const u of units) u.kit = withMelee(u.kit.filter((a) => ACTIONS[a].effect !== 'retreat'), u.kind);
  return units;
}

/** Where each hero stands: the leader on the corpse's `at`, the others on the trail behind it, spread out when bunched. */
function heroPlaces(world: OverworldState, c: CorpseState, taken: Hex[], map: Corpse): Map<KindId, Hex> {
  const out = new Map<KindId, Hex>();
  const used = new Set(taken.map(hexKey));
  const order = [world.leader, ...world.squad.map((m) => m.kind).filter((k) => k !== world.leader)].filter((k) => world.squad.some((m) => m.kind === k));
  order.forEach((k, i) => {
    const want = i === 0 ? c.at : (c.trail[i] ?? c.trail[c.trail.length - 1] ?? c.at);
    const at = used.has(hexKey(want)) || !walkableIn(c, want, map) ? nearestFree(c, want, used, map) : want;
    if (!at) return;
    used.add(hexKey(at));
    out.set(k, at);
  });
  return out;
}

function walkableIn(c: CorpseState, h: Hex, map: Corpse): boolean {
  const cell = cellAt(map.board, h);
  return !!cell && !TERRAIN[cell.terrain].blocksMove && c.explored.includes(hexKey(h));
}

/** The nearest open hex the squad has seen to `from` that is not in `used`, by walking. */
function nearestFree(c: CorpseState, from: Hex, used: Set<string>, map: Corpse): Hex | undefined {
  const seen = new Set([hexKey(from)]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    for (const n of neighbors(queue[i])) {
      const k = hexKey(n);
      if (seen.has(k) || !cellAt(map.board, n) || TERRAIN[cellAt(map.board, n)!.terrain].blocksMove) continue;
      seen.add(k);
      if (!used.has(k) && c.explored.includes(k)) return n;
      queue.push(n);
    }
  }
  return undefined;
}

/**
 * The dungeon as the squad walks in: the heroes where the corpse puts them, and the creatures of every chamber not yet
 * cleared at their places, asleep, at full health. Every clock starts at 0.
 */
export function openDungeon(world: OverworldState, c: CorpseState, map: Corpse = MOSSBACK_MAP): DungeonState {
  const foes = map.chambers.filter((ch) => fightWaits(c, ch)).flatMap((ch) => chamberCreatures(ch, map));
  const heroes = heroUnits(world, heroPlaces(world, c, foes.map((u) => u.hex), map));
  const s = startTurns({ board: corpseBoard(c, map), units: [...heroes, ...foes], round: 1, phase: 'plan', rng: (c.seed * 7919 + 13) >>> 0, explored: [] });
  return { units: s.units, turns: s.turns!, round: 1, rng: s.rng, ground: {}, awake: [], hunting: [], lastSeen: {}, battles: {} };
}

/** The dungeon of a corpse, made fresh when it has none (a save from before milestone 16), with the squad reconciled. */
export function ensureDungeon(inside: Inside, map: Corpse = MOSSBACK_MAP): Inside {
  const { world, corpse: c } = inside;
  if (!c.dungeon) {
    const corpse = { ...c, dungeon: openDungeon(world, c, map) };
    const lit = dungeonVision({ world, corpse }, map);
    return { world, corpse: { ...corpse, explored: [...new Set([...c.explored, ...lit])] } };
  }
  // Heroes who fell since the save (a death is saved at once) are down; anyone missing from the units is added by the leader.
  const units = c.dungeon.units.map((u) => (isHero(u) && u.alive && !world.squad.some((m) => m.kind === u.kind) ? { ...u, alive: false } : u));
  const missing = world.squad.filter((m) => !units.some((u) => u.id === m.kind && u.alive));
  if (!missing.length && units.every((u, i) => u === c.dungeon!.units[i])) return inside;
  const lead = units.find((u) => u.id === world.leader && u.alive)?.hex ?? c.at;
  const used = new Set(units.filter((u) => u.alive).map((u) => hexKey(u.hex)));
  const extra = heroUnits(
    { ...world, squad: missing },
    new Map(missing.flatMap((m) => {
      const at = nearestFree(c, lead, used, map);
      if (!at) return [];
      used.add(hexKey(at));
      return [[m.kind, at] as [KindId, Hex]];
    })),
  );
  const turns = { ...c.dungeon.turns, clocks: { ...c.dungeon.turns.clocks } };
  const now = Math.min(...Object.entries(turns.clocks).filter(([id]) => units.some((u) => u.id === id && u.alive)).map(([, t]) => t), Infinity);
  for (const u of extra) turns.clocks[u.id] = Number.isFinite(now) ? now : 0;
  return { world, corpse: { ...c, dungeon: { ...c.dungeon, units: [...units.filter((u) => !extra.some((x) => x.id === u.id)), ...extra], turns } } };
}

/** The board as the squad finds it now: the map, pollen settled where the orchid is beaten, and the dungeon's own changes. */
function dungeonBoard(c: CorpseState, d: DungeonState, map: Corpse): Board {
  const base = corpseBoard(c, map);
  const keys = Object.keys(d.ground);
  if (!keys.length) return base;
  // The same ground gives the same board object, so what is worked out from it (sight lines, the drawn hexes) is kept
  // from one turn to the next (engine step 1). Only the terrain list is copied, a byte a hex.
  let boards = groundBoards.get(base);
  if (!boards) groundBoards.set(base, (boards = new Map()));
  const key = keys.sort().map((k) => `${k}=${d.ground[k]}`).join(' ');
  let board = boards.get(key);
  if (!board) {
    if (boards.size >= GROUND_BOARDS_KEEP) boards.delete(boards.keys().next().value!);
    boards.set(key, (board = withGround(base, keys.map((k) => [parseHexKey(k), d.ground[k]] as const))));
  }
  return board;
}

const GROUND_BOARDS_KEEP = 32;
const groundBoards = new WeakMap<Board, Map<string, Board>>();

/** Creatures asleep in their place that lie still: they take no turns. One walking back after giving up is not asleep yet. */
function idleIds(d: DungeonState, map: Corpse): string[] {
  const hunting = huntingIds(d);
  return d.units
    .filter((u) => {
      if (u.side !== 'foe' || !u.alive || hunting.includes(u.id) || DUNGEON.roams.includes(u.kind)) return false;
      const home = homeHex(u.id, map);
      return !home || hexEquals(home, u.hex) || !UNIT_KINDS[u.kind].actions.some((a) => ACTIONS[a].effect === 'move');
    })
    .map((u) => u.id);
}

/** The dungeon as a fight state the turn-order rules can play. */
export function fightOf(c: CorpseState, map: Corpse = MOSSBACK_MAP): FightState {
  const d = c.dungeon!;
  return {
    board: dungeonBoard(c, d, map),
    // A save from before step F2 has heroes without their blow.
    units: d.units.map((u) => (isHero(u) && !u.kit.some((a) => ACTIONS[a].melee) ? { ...u, kit: withMelee(u.kit, u.kind) } : u)),
    round: d.round,
    phase: 'plan',
    rng: d.rng,
    explored: [],
    ...(d.wind ? { wind: d.wind } : {}),
    turns: d.turns,
    open: true,
    idle: idleIds(d, map),
  };
}

/** Puts a played fight state back into the dungeon. */
function store(c: CorpseState, s: FightState, d: DungeonState, map: Corpse): DungeonState {
  const base = corpseBoard(c, map);
  // Boards are immutable. Ordinary movement leaves the saved terrain changes intact.
  let ground = d.ground;
  if (s.board !== dungeonBoard(c, d, map)) {
    ground = {};
    for (let i = 0; i < base.layout.size; i++) {
      if (base.terrain[i] === s.board.terrain[i]) continue;
      const cell = s.board.cells[i];
      ground[hexKey(cell.hex)] = cell.terrain;
    }
  }
  return { ...d, units: s.units, turns: s.turns!, round: s.round, rng: s.rng, wind: s.wind, ground };
}

// ---- who acts ----

export function leaderUnit(inside: Inside): Unit | undefined {
  return inside.corpse.dungeon?.units.find((u) => u.id === inside.world.leader && u.alive);
}

/** The unit whose turn it is. */
export function whoActs(inside: Inside, map: Corpse = MOSSBACK_MAP): Unit | undefined {
  return actorOf(fightOf(inside.corpse, map));
}

/** True when the leader's turn has come and the dungeon waits for the player. */
export function leaderTurn(inside: Inside, map: Corpse = MOSSBACK_MAP): boolean {
  return whoActs(inside, map)?.id === inside.world.leader;
}

/** Some creature is hunting the squad. The screen no longer changes for it (step F1); walking out waits until none does. */
export function inFight(c: CorpseState): boolean {
  return !!c.dungeon && huntingIds(c.dungeon).length > 0;
}

/** Every living creature hunting the squad. */
export function awakeFoes(c: CorpseState): Unit[] {
  const d = c.dungeon;
  if (!d) return [];
  const hunting = huntingIds(d);
  return d.units.filter((u) => u.side === 'foe' && u.alive && hunting.includes(u.id));
}

// ---- the AI for everyone but the leader ----

/** The first step from `from` toward `to` by walking, round walls and anyone standing in the way, or null. */
function stepToward(s: FightState, from: Hex, to: Hex, mover: Unit, passHeroes = false): Hex | null {
  const blocked = new Set(s.units.filter((u) => u.alive && u !== mover && !(passHeroes && isHero(u))).map((u) => hexKey(u.hex)));
  if (passHeroes) {
    // Plans through other heroes (a file of heroes in a tunnel), but only steps onto a free hex.
    const next = stepToward(s, from, to, mover);
    if (next) return next;
  }
  const goal = hexKey(to);
  const back = new Map<string, Hex | null>([[hexKey(from), null]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const n of neighbors(cur)) {
      const k = hexKey(n);
      if (back.has(k) || !fightWalkable(s.board, n)) continue;
      if (k === goal) {
        let h: Hex = cur;
        let prev: Hex = n;
        while (!hexEquals(h, from)) {
          prev = h;
          h = back.get(hexKey(h))!;
        }
        if (passHeroes && s.units.some((u) => u.alive && u !== mover && hexEquals(u.hex, prev))) return null;
        return hexEquals(prev, n) && blocked.has(k) ? null : prev;
      }
      if (blocked.has(k)) continue;
      back.set(k, cur);
      queue.push(n);
    }
  }
  return null;
}

function stepChoice(from: Hex, to: Hex): TurnChoice {
  return { type: 'step', by: { q: to.q - from.q, r: to.r - from.r } };
}

/** A companion on "follow": keep close behind the leader. The first companion stays next to it, the next within two, and so on. */
function followChoice(s: FightState, u: Unit, lead: Unit, rank: number): TurnChoice {
  if (hexDistance(u.hex, lead.hex) <= rank + 1) return { type: 'wait' };
  // In a tunnel the way to the leader runs through the other companions: keep up behind them.
  const next = stepToward(s, u.hex, lead.hex, u, true);
  if (!next) return { type: 'wait' };
  const c = heroChoice(s, stepChoice(u.hex, next));
  return 'choice' in c ? c.choice : { type: 'wait' };
}

/** The creatures a hero's planner looks at: the hunting ones, and the one it was told to go for (which may be asleep). */
function plannerView(s: FightState, hunting: string[], extra?: string): FightState {
  return { ...s, units: s.units.filter((v) => isHero(v) || hunting.includes(v.id) || v.id === extra) };
}

/** The creature a hero aims at, while it lives. */
function aimOf(s: FightState, d: DungeonState, heroId: string): string | undefined {
  const id = d.aims?.[heroId];
  return id && unitById(s, id)?.alive ? id : undefined;
}

/** A companion's stance, "follow" when the player gave none. */
export function stanceOf(d: DungeonState | undefined, heroId: string): CompanionStance {
  return d?.stances?.[heroId] ?? 'follow';
}

/** The hunting creature the squad sees that stands nearest to the leader: the one a guard shoots first. */
function nearestToLeader(s: FightState, lead: Unit, hunting: string[]): Unit | undefined {
  const seen = squadVision(s);
  return s.units
    .filter((v) => v.side === 'foe' && v.alive && hunting.includes(v.id) && seen.has(hexKey(v.hex)) && !UNIT_KINDS[v.kind].partOf && !fedBy(s, v, (p) => seen.has(hexKey(p.hex))).length)
    .sort((a, b) => hexDistance(a.hex, lead.hex) - hexDistance(b.hex, lead.hex))[0];
}

/** The planner's options for one companion by its stance: a guard and a holder stand their ground, a hanger-back is careful. */
function stanceOptions(stance: CompanionStance, id: string): AutoOptions {
  if (stance === 'back') return { stances: { [id]: 'careful' } };
  if (stance === 'guard' || stance === 'hold') return { hold: [id] };
  return {};
}

function companionChoice(s: FightState, u: Unit, leaderId: string, d: DungeonState): TurnChoice {
  const lead = unitById(s, leaderId);
  if (!lead?.alive) return { type: 'wait' };
  const awake = huntingIds(d);
  const rank = s.units.filter((v) => isHero(v) && v.alive && v.id !== leaderId).indexOf(u);
  const hunting = s.units.some((v) => v.side === 'foe' && v.alive && awake.includes(v.id));
  const spot = d.spots?.[u.id];
  const aim = aimOf(s, d, u.id);
  const stance = stanceOf(d, u.id);
  // Sent to a spot: walk there, dodging a strike on the way; once there, fight from it without walking off.
  if (spot && !hexEquals(u.hex, spot)) {
    const next = stepToward(s, u.hex, spot, u);
    if (next) {
      const c = heroChoice(s, stepChoice(u.hex, next));
      if ('choice' in c) return c.choice;
    }
  }
  if (spot && hunting) {
    const c = autoHeroChoice(plannerView(s, awake), { hold: [u.id] });
    return c;
  }
  // Told to go for a creature: the planner aims at it, however far from the leader that takes the companion.
  if (aim) {
    const c = autoHeroChoice(plannerView(s, awake, aim), { ...(stance === 'back' ? stanceOptions('back', u.id) : {}), focus: { [u.id]: aim } });
    if (c.type !== 'wait') return c;
  }
  const view = plannerView(s, awake);
  const opts = stanceOptions(stance, u.id);
  if (stance === 'hold') {
    // Holds its post: fights from it, and walks back to it once it had to step off.
    if (hunting) {
      const c = autoHeroChoice(view, opts);
      if (c.type !== 'wait') return c;
    }
    const post = d.posts?.[u.id];
    return post && !hexEquals(u.hex, post) ? walkChoice(s, u, post) : { type: 'wait' };
  }
  if (stance === 'guard') {
    // Keeps next to the leader; in a fight shoots the creature nearest to the leader first, else whatever it can reach.
    if (!hunting || hexDistance(u.hex, lead.hex) > DUNGEON.guardLeash) return followChoice(s, u, lead, 0);
    const threat = nearestToLeader(s, lead, awake);
    const first = threat ? autoHeroChoice(view, { ...opts, focus: { [u.id]: threat.id } }) : { type: 'wait' as const };
    const c = first.type !== 'wait' ? first : autoHeroChoice(view, opts);
    return c.type === 'wait' ? followChoice(s, u, lead, 0) : c;
  }
  // "follow" (step F1): stay close, and hit any hunting creature in reach from where it stands.
  if (stance === 'follow') return (hunting && keepUpChoice(s, u, lead, awake, aim)) || followChoice(s, u, lead, rank);
  // "hang back": trails a hex farther and fights carefully.
  const trail = rank + 1;
  if (!hunting || hexDistance(u.hex, lead.hex) > DUNGEON.leash) return followChoice(s, u, lead, trail);
  // In a fight: the automatic planner, looking only at the creatures that hunt.
  const c = autoHeroChoice(view, opts);
  return c.type === 'wait' ? followChoice(s, u, lead, trail) : c;
}

/** Damage a shot does for each tick it costs: how a companion picks between its shots. */
function shotWorth(type: ActionId): number {
  const def = ACTIONS[type];
  return (def.damage ?? 0) / def.cost;
}

/**
 * A companion on "follow" in step F1: no planner. It salves a hero at half health or less in reach, else shoots a hunting
 * creature it can see and reach from where it stands (the one it was told to go for first, then the nearest), with the
 * shot that does the most damage for its time. It leaves the orchid alone while it can get a shot at one of its roots. Null when there is nothing to do, so it keeps close to the leader instead.
 */
function keepUpChoice(s: FightState, u: Unit, lead: Unit, hunting: string[], aim?: string): TurnChoice | null {
  const salve = u.kit.find((t) => ACTIONS[t].effect === 'heal' && stockLeft(u, t) > 0);
  if (salve) {
    const range = ACTIONS[salve].range ?? 0;
    const hurt = s.units
      .filter((v) => isHero(v) && v.alive && v.hp * 2 <= v.maxHp && hexDistance(u.hex, v.hex) <= range)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) {
      const c = heroChoice(s, { type: salveFor(u, hurt)!, target: hurt.id });
      if ('choice' in c) return c.choice;
    }
  }
  const shots = u.kit.filter((t) => ACTIONS[t].effect === 'shot' && stockLeft(u, t) > 0).sort((a, b) => shotWorth(b) - shotWorth(a) || (ACTIONS[b].damage ?? 0) - (ACTIONS[a].damage ?? 0));
  // Hitting the orchid while a root feeds it gets nowhere, unless the player told this companion to.
  const seen = squadVision(s);
  const hunters = s.units.filter((v) => v.side === 'foe' && v.alive && hunting.includes(v.id));
  const targets = hunters.filter((v) => v.id === aim || !fedBy(s, v, (p) => seen.has(hexKey(p.hex))).length);
  const foes = targets
    .filter((v) => lineOfSight(s.board, u.hex, v.hex))
    .sort((a, b) => (b.id === aim ? 1 : 0) - (a.id === aim ? 1 : 0) || hexDistance(u.hex, a.hex) - hexDistance(u.hex, b.hex));
  const shootFirst = (list: Unit[], clear = false): TurnChoice | null => {
    for (const v of list) {
      for (const t of shots) {
        if (hexDistance(u.hex, v.hex) > (ACTIONS[t].range ?? Infinity)) continue;
        if (clear && !clearShot(s, u, u.hex, v, t)) continue;
        const c = heroChoice(s, { type: t, target: v.id });
        if ('choice' in c) return c.choice;
      }
    }
    return null;
  };
  // A shot through the orchid hits the orchid, so one with a clear line goes first.
  const shot = shootFirst(foes, true) ?? shootFirst(foes);
  if (shot) return shot;
  // Nothing in reach from here (a doorway's vines or the leader in the way): a step that stays close to the leader and
  // gives it a shot, keeping off the hexes next to a creature when it can.
  const reach = Math.max(0, ...shots.map((t) => ACTIONS[t].range ?? 0));
  if (!shots.length) return null;
  const options = neighbors(u.hex)
    .filter((h) => fightWalkable(s.board, h) && !s.units.some((v) => v.alive && hexEquals(v.hex, h)) && hexDistance(h, lead.hex) <= DUNGEON.keepUp)
    .filter((h) => targets.some((v) => seen.has(hexKey(v.hex)) && hexDistance(h, v.hex) <= reach && lineOfSight(s.board, h, v.hex)))
    .sort((a, b) => hunters.filter((v) => hexDistance(v.hex, a) <= 1).length - hunters.filter((v) => hexDistance(v.hex, b) <= 1).length || hexDistance(a, lead.hex) - hexDistance(b, lead.hex));
  for (const h of options) {
    const c = heroChoice(s, stepChoice(u.hex, h));
    if ('choice' in c) return c.choice;
  }
  // No root can be got at from here or a step off: better to hit what feeds on it than to stand idle under its lashes.
  const fed = shootFirst(hunters.filter((v) => !targets.includes(v) && lineOfSight(s.board, u.hex, v.hex)));
  if (fed) return fed;
  // Still nothing: the leader holds a doorway and its vine curtain hides the fight. Cut the vines next to the leader, so the
  // companion can shoot past it (shots pass allies).
  const cut = u.kit.find((t) => ACTIONS[t].effect === 'cut');
  if (cut) {
    for (const h of cutHexes(s, u, cut).filter((x) => hexDistance(x, lead.hex) <= 1)) {
      const c = heroChoice(s, { type: cut, at: h });
      if ('choice' in c) return c.choice;
    }
  }
  return null;
}


/** A step toward a hex by walking, or a wait when there is no way. */
function walkChoice(s: FightState, u: Unit, to: Hex): TurnChoice {
  const next = stepToward(s, u.hex, to, u);
  if (!next) return { type: 'wait' };
  const c = heroChoice(s, stepChoice(u.hex, next));
  return 'choice' in c ? c.choice : { type: 'wait' };
}

/** Hexes within DUNGEON.chase of a chamber: how far its creatures follow the squad. */
function territory(ch: Chamber): (h: Hex) => boolean {
  return (h) => ch.hexes.some((x) => hexDistance(x, h) <= DUNGEON.chase);
}

function creatureChoice(s: FightState, u: Unit, hunting: string[], map: Corpse): TurnChoice {
  const home = homeOf(u.id) ?? '';
  const ch = chamberById(home, map);
  if (!hunting.includes(u.id)) {
    // Gave up and away from its place: walks back. A wanderer only needs to be in its chamber again.
    const place = homeHex(u.id, map);
    const wanders = DUNGEON.roams.includes(u.kind);
    if (place && (wanders ? chamberAt(u.hex, map)?.id !== home : !hexEquals(u.hex, place))) return walkChoiceFoe(s, u, place);
    // Asleep, or wandering its chamber.
    if (!wanders || nextRand(s) >= DUNGEON.roamChance || !ch) return { type: 'wait' };
    const options = DIRECTIONS.map((d) => hexAdd(u.hex, d)).filter(
      (h) => fightWalkable(s.board, h) && chamberAt(h, map)?.id === home && (!place || hexDistance(h, place) <= DUNGEON.roamReach) && !s.units.some((v) => v.alive && hexEquals(v.hex, h)),
    );
    if (!options.length) return { type: 'wait' };
    return stepChoice(u.hex, options[Math.floor(nextRand(s) * options.length)]);
  }
  const c = foeChoice(s);
  if (c.type !== 'wait' && ACTIONS[c.type].effect === 'move' && ch) {
    const a = c as { by?: Hex };
    if (a.by && !territory(ch)(hexAdd(u.hex, a.by))) return { type: 'wait' };
  }
  return c;
}

/** A creature's step toward a hex, or a wait when the way is blocked. */
function walkChoiceFoe(s: FightState, u: Unit, to: Hex): TurnChoice {
  const next = stepToward(s, u.hex, to, u);
  return next ? stepChoice(u.hex, next) : { type: 'wait' };
}

/** What the acting unit does, if it is not the leader. Changes `s` (its random state). */
function otherChoice(s: FightState, leaderId: string, d: DungeonState, map: Corpse): TurnChoice {
  const u = actorOf(s)!;
  return isHero(u) ? companionChoice(s, u, leaderId, d) : creatureChoice(s, u, huntingIds(d), map);
}

/** What the leader does when the squad plays itself (an automatic fight, or a test): the automatic planner, else wait. */
export function autoLeaderChoice(inside: Inside, map: Corpse = MOSSBACK_MAP): TurnChoice {
  const s = fightOf(inside.corpse, map);
  const d = inside.corpse.dungeon!;
  const lead = inside.world.leader;
  const aim = aimOf(s, d, lead);
  return autoHeroChoice(plannerView(s, huntingIds(d), aim), aim ? { focus: { [lead]: aim } } : {});
}

// ---- seeing and waking ----

function squadLight(s: FightState): Set<string> {
  const lit = new Set<string>();
  for (const u of s.units) {
    if (u.alive && isHero(u)) for (const key of lightFrom(s.board, u.hex)) lit.add(key);
  }
  return lit;
}

export function dungeonVision(inside: Inside, map: Corpse = MOSSBACK_MAP): Set<string> {
  return squadLight(fightOf(inside.corpse, map));
}

/** How close a hero must come, with a clear line, before a creature that is not hunting notices it. */
export function wakeRange(kind: KindId): number {
  return DUNGEON.roams.includes(kind) ? DUNGEON.wakeRoaming : DUNGEON.wake;
}

/**
 * True when a creature notices a hero, with a clear line: by its sight while it hunts, only inside its wake range while it
 * sleeps or wanders (Bigger maps and sight). A sleeper never notices a hero with Light Step this way.
 */
function notices(s: FightState, u: Unit, heroes: Unit[], hunting: boolean): boolean {
  const sleeps = !hunting && !DUNGEON.roams.includes(u.kind);
  const range = hunting ? UNIT_KINDS[u.kind].sight : wakeRange(u.kind);
  return heroes.some((h) => !(sleeps && h.traits?.includes('lightStep')) && hexDistance(h.hex, u.hex) <= range && lineOfSight(s.board, u.hex, h.hex));
}

/** True when a hero's action makes noise: any attack, thrown or struck. */
function noisy(actor: Unit, pick: TurnChoice): boolean {
  return isHero(actor) && pick.type !== 'wait' && ['shot', 'lob', 'strike'].includes(ACTIONS[pick.type].effect);
}

/** A creature and the parts of it, or the whole a part belongs to (the orchid and its feeding roots): they hunt together. */
function linked(s: FightState, u: Unit): Unit[] {
  const home = homeOf(u.id);
  const part = UNIT_KINDS[u.kind].partOf;
  const whole = part ?? u.kind;
  return s.units.filter((v) => v.alive && homeOf(v.id) === home && (v === u || (part && v.kind === whole) || UNIT_KINDS[v.kind].partOf === whole));
}

/** A report of a fight for the balance log and experience: its heroes, its creatures, how it ended and how long it ran. */
function battleReport(s: FightState, d: DungeonState, home: string, phase: FightState['phase']): FightState {
  const b = d.battles[home];
  const heroes = s.units.filter((u) => isHero(u) && (!b || b.heroes.includes(u.id)));
  const foes = s.units.filter((u) => homeOf(u.id) === home);
  const since = b?.since ?? s.turns?.time ?? 0;
  return { ...s, units: [...heroes, ...foes], phase, round: Math.max(1, Math.ceil(((s.turns?.time ?? 0) - since) / FIGHT.roundTicks)) };
}

/**
 * A creature gives up the hunt: it licks its wounds (full health again) and, on its next turns, walks back to its place.
 * The orchid's pollen clears when the fight ends.
 */
function giveUp(s: FightState, u: Unit, c: CorpseState, map: Corpse): void {
  Object.assign(u, { hp: u.maxHp, pending: null, marked: false, exposed: false, burning: 0, slowed: 0, plan: [] });
  if (u.kind === 'orchid') {
    const home = homeOf(u.id);
    const base = corpseBoard(c, map);
    const hexes = map.chambers.find((ch) => ch.id === home)?.hexes ?? [];
    s.board = withGround(s.board, hexes.flatMap((h) => {
      const t = cellAt(base, h)?.terrain;
      return t ? [[h, t] as const] : [];
    }));
    delete s.wind;
  }
}

// ---- a turn ----

export interface Played {
  inside: Inside;
  turn: TurnResult;
  events: DungeonEvent[];
}

/**
 * Plays the next turn of the open dungeon. The leader's turn needs `choice`; anyone else's is chosen by its AI. Then, in
 * order: a hero who stepped onto a spore vent is stung; heroes who fell leave the squad (the lead passes on if the leader
 * fell); the leader's step is walked into the corpse (chambers, story pauses, finds, features); the fog lifts; fights end
 * (all of a chamber's creatures down, or the squad lost) and start (a chamber's creatures notice the squad). Pure.
 */
export function playTurn(inside: Inside, choice?: TurnChoice, map: Corpse = MOSSBACK_MAP): Played {
  let { world, corpse: c } = inside;
  const d = c.dungeon!;
  const s0 = fightOf(c, map);
  const actor = actorOf(s0);
  if (!actor) throw new Error('Nobody can act');
  const work = cloneFight(s0);
  let pick: TurnChoice;
  if (actor.id === world.leader) {
    if (!choice) throw new Error('The leader needs a choice');
    pick = choice;
  } else pick = otherChoice(work, world.leader, d, map);

  // The leader can step onto a companion's hex: they swap places.
  const by = pick.type !== 'wait' && ACTIONS[pick.type].effect === 'move' ? (pick as { by?: Hex }).by : undefined;
  const swapWith = by && isHero(actor) ? work.units.find((u) => u.alive && isHero(u) && u !== actor && hexEquals(u.hex, hexAdd(actor.hex, by))) : undefined;
  if (swapWith) swapWith.hex = { ...actor.hex };
  const from = { ...actor.hex };
  const turn = takeTurn(work, pick);
  const s = turn.state;
  if (swapWith) {
    const moved = unitById(s, actor.id)!;
    if (hexEquals(moved.hex, from)) unitById(s, swapWith.id)!.hex = hexAdd(from, by!);
  }
  const events: DungeonEvent[] = [];

  // A hero who walked onto a spore vent breathes it in (never below 1).
  const me = unitById(s, actor.id)!;
  if (isHero(me) && me.alive && !hexEquals(me.hex, from) && cellAt(s.board, me.hex)?.terrain === 'spores') {
    me.hp = Math.max(1, me.hp - MOSSBACK.ventDamage);
    events.push({ kind: 'vent', damage: MOSSBACK.ventDamage });
  }

  // The squad follows the hero units: wounds, flasks, and who fell.
  const fell = world.squad.filter((m) => !s.units.some((u) => u.id === m.kind && u.alive)).map((m) => m.kind);
  const squad = world.squad.flatMap((m) => {
    const u = s.units.find((x) => x.id === m.kind && x.alive);
    return u ? [{ ...m, hp: u.hp, gear: m.gear?.stock ? { ...m.gear, stock: { ...u.stock } } : m.gear }] : [];
  });
  const leader = squad.some((m) => m.kind === world.leader) ? world.leader : (squad[0]?.kind ?? world.leader);
  world = { ...world, squad, leader };
  if (fell.length) {
    events.push({ kind: 'fell', heroes: fell });
    c = dropFallen(c, squad.map((m) => m.kind));
  }
  let dn: DungeonState = { ...d, awake: [...d.awake], hunting: [...huntingIds(d)], lastSeen: { ...d.lastSeen }, battles: { ...d.battles } };
  if (!squad.length) {
    const reports = dn.awake.map((id) => ({ chamber: chamberById(id, map)!, report: battleReport(s, dn, id, 'lost') }));
    events.push({ kind: 'lost', reports });
    dn = store(c, s, dn, map);
    return { inside: { world, corpse: { ...c, slots: {}, pack: [], dungeon: dn } }, turn, events };
  }

  // The leader walked: chambers, story pauses, finds and features. The squad's places go in the corpse's trail.
  const lead = unitById(s, leader)!;
  const others = s.units.filter((u) => isHero(u) && u.alive && u.id !== leader).map((u) => u.hex);
  const moved = !hexEquals(lead.hex, c.at);
  c = { ...c, trail: [lead.hex, ...others] };
  if (moved) {
    const r = arrive({ world, corpse: c }, lead.hex, map);
    world = r.inside.world;
    c = r.inside.corpse;
    events.push(...r.events.filter((e) => e.kind !== 'vent'));
  }
  // What the squad sees now stays seen.
  // A sleeping creature's turn cannot uncover ground. Recheck on hero movement or a terrain change.
  if (s.board !== s0.board || s.units.some((u, i) => {
    if (!isHero(u) || !u.alive) return false;
    const before = s0.units[i];
    return !before || u.id !== before.id || !before.alive || !hexEquals(u.hex, before.hex);
  })) {
    const seen = new Set(c.explored);
    for (const k of squadLight(s)) seen.add(k);
    if (seen.size !== c.explored.length) c = { ...c, explored: [...seen] };
  }

  // Each creature on its own (step F1): hunters that lost the squad give up, others that notice it or are hurt hunt.
  const heroes = s.units.filter((u) => isHero(u) && u.alive);
  const now = s.turns!.time;
  const wasHunted = dn.hunting!.length > 0;
  let hunting = dn.hunting!.filter((id) => unitById(s, id)?.alive);
  const gaveUp: string[] = [];
  for (const id of [...hunting]) {
    const u = unitById(s, id)!;
    if (notices(s, u, heroes, true)) dn.lastSeen[id] = now;
    else if (now - (dn.lastSeen[id] ?? now) >= DUNGEON.loseTicks && !UNIT_KINDS[u.kind].partOf) {
      // A whole gives up with its parts.
      for (const v of linked(s, u)) {
        hunting = hunting.filter((x) => x !== v.id);
        delete dn.lastSeen[v.id];
        gaveUp.push(v.id);
        giveUp(s, v, c, map);
      }
    }
  }
  const noticed = new Map<string, string[]>();
  // Noise: a hero's attack is heard round the hero and round whatever it hit.
  const hit = turn.frames.flatMap((f) => f.shots.map((x) => unitById(s, x.target)?.hex)).filter((h): h is Hex => !!h);
  const loud = noisy(actor, pick) ? [from, ...hit] : [];
  for (const u of s.units) {
    if (u.side !== 'foe' || !u.alive || hunting.includes(u.id) || gaveUp.includes(u.id)) continue;
    const home = homeOf(u.id) ?? '';
    if (!fightWaits(c, chamberById(home, map))) continue;
    const heard = loud.some((h) => hexDistance(u.hex, h) <= DUNGEON.noise);
    if (u.hp >= u.maxHp && !heard && !notices(s, u, heroes, false)) continue;
    for (const v of linked(s, u)) {
      if (hunting.includes(v.id)) continue;
      hunting.push(v.id);
      dn.lastSeen[v.id] = now;
      noticed.set(home, [...(noticed.get(home) ?? []), v.id]);
    }
  }
  dn.hunting = hunting;
  const t = s.turns!;
  const leadClock = t.clocks[leader] ?? now;
  // Nobody that just noticed the squad acts before the leader, and the leader strikes first when nothing hunted before.
  for (const ids of noticed.values()) for (const id of ids) t.clocks[id] = Math.max(t.clocks[id] ?? 0, leadClock);
  if (noticed.size && !wasHunted) lead.firstStrike = FIGHT.leaderFirstStrike;

  // Fights under way, chamber by chamber, for the log: won when the last creature falls, left when none hunts any more.
  for (const ch of map.chambers) {
    if (!fightWaits(c, ch)) continue;
    const id = ch.id;
    const group = s.units.filter((u) => homeOf(u.id) === id);
    if (!group.length) continue;
    if (group.every((u) => !u.alive)) {
      dn.awake = dn.awake.filter((x) => x !== id);
      c = { ...c, cleared: [...c.cleared, id] };
      const loot: { item: string; to: KindId | 'pack' }[] = [];
      for (const item of ch.fight?.loot ?? []) {
        const r = stow(world, c, item);
        c = r.corpse;
        loot.push({ item, to: r.to });
      }
      const moments: MomentId[] = [];
      if (ch.winMoment && !c.done.includes(momentFlag(ch.winMoment))) {
        c = { ...c, done: [...c.done, momentFlag(ch.winMoment)] };
        moments.push(ch.winMoment);
      }
      if (ch.fight?.foes.includes('orchid')) {
        // Release the neck in the same turn, before storing terrain deltas.
        if (map.sealed) s.board = map.board;
        // The orchid is beaten and its pollen settles.
        s.board = withGround(s.board, s.board.cells.filter((cell) => cell.terrain === 'pollen').map((cell) => [cell.hex, 'heartFloor'] as const));
        delete s.wind;
      }
      events.push({ kind: 'won', chamber: ch, loot, moments, report: battleReport(s, dn, id, 'won') });
      delete dn.battles[id];
      continue;
    }
    const hunts = group.some((u) => u.alive && hunting.includes(u.id));
    const was = dn.awake.includes(id);
    if (was && !hunts) {
      events.push({ kind: 'left', chamber: ch, report: battleReport(s, dn, id, 'retreated') });
      dn.awake = dn.awake.filter((x) => x !== id);
      delete dn.battles[id];
    }
    const fresh = noticed.get(id);
    if (fresh) {
      if (!was) {
        dn.awake = [...dn.awake, id];
        dn.battles[id] = { since: now, heroes: heroes.map((u) => u.id) };
      }
      if (fresh.some((x) => unitById(s, x)?.kind === 'orchid')) {
        s.wind = { ...POLLEN_WIND };
        s.board = withGround(s.board, (map.pollen ?? []).map((hex) => [hex, 'pollen'] as const));
      }
      events.push({ kind: 'wake', chamber: ch, creatures: fresh, opens: !was });
    }
  }
  dn = tidyOrders(dn, s, d.awake.length > 0, gaveUp);
  dn = store(c, s, dn, map);
  return { inside: { world, corpse: { ...c, dungeon: dn } }, turn, events };
}

/**
 * Orders that are done (milestone 17): an aim at a creature that fell or went home to sleep, a spot reached with no fight
 * under way, every spot once the last fight ends, and anything a fallen hero was told.
 */
function tidyOrders(d: DungeonState, s: FightState, wasFighting: boolean, wentHome: string[]): DungeonState {
  if (!d.aims && !d.spots) return d;
  const heroUp = (id: string) => s.units.some((u) => u.id === id && isHero(u) && u.alive);
  const aims: Record<string, string> = {};
  for (const [hero, target] of Object.entries(d.aims ?? {})) {
    // An aim at a sleeping creature stands (that is how a fight is opened), but not once it gave up and went home.
    if (heroUp(hero) && unitById(s, target)?.alive && !wentHome.includes(target)) aims[hero] = target;
  }
  const spots: Record<string, Hex> = {};
  const fightEnded = wasFighting && !d.awake.length;
  for (const [hero, at] of Object.entries(d.spots ?? {})) {
    const u = unitById(s, hero);
    if (!u || !heroUp(hero) || fightEnded) continue;
    if (!d.awake.length && hexEquals(u.hex, at)) continue;
    spots[hero] = at;
  }
  return { ...d, aims, spots };
}

/** Events that should stop a run of turns so the screen can show them. */
export function stops(e: DungeonEvent): boolean {
  return e.kind !== 'find' && e.kind !== 'vent' && e.kind !== 'enter';
}

/**
 * Everyone but the leader takes their turns, in clock order, until the leader's turn comes up or something happens the
 * screen must show (a fight starting or ending, a hero falling). `limit` caps the turns played.
 */
export function playOthers(inside: Inside, map: Corpse = MOSSBACK_MAP, limit = 200): { inside: Inside; turns: TurnResult[]; events: DungeonEvent[] } {
  const turns: TurnResult[] = [];
  const events: DungeonEvent[] = [];
  for (let i = 0; i < limit; i++) {
    const who = whoActs(inside, map);
    if (!who || who.id === inside.world.leader) break;
    const r = playTurn(inside, undefined, map);
    inside = r.inside;
    turns.push(r.turn);
    events.push(...r.events);
    if (r.events.some(stops)) break;
  }
  return { inside, turns, events };
}

/** The leader's Step onto a neighboring hex (or a swap with a companion standing there), if the rules allow it. */
export function stepChoiceTo(inside: Inside, h: Hex, map: Corpse = MOSSBACK_MAP): TurnChoice | null {
  const lead = leaderUnit(inside);
  if (!lead || hexDistance(lead.hex, h) !== 1) return null;
  const s = fightOf(inside.corpse, map);
  const probe = cloneFight(s);
  // A companion in the way steps aside onto the leader's hex.
  const mate = probe.units.find((u) => u.alive && isHero(u) && u.id !== lead.id && hexEquals(u.hex, h));
  if (mate) mate.alive = false;
  const c = heroChoice(probe, stepChoice(lead.hex, h));
  return 'choice' in c ? c.choice : null;
}

/**
 * The leader steps onto a neighboring hex and everyone else takes their turns until the leader's comes up again. This is
 * how the squad walks away from a fight; the screen walks a path this way, one step at a time. When the step is not
 * possible nothing happens but the others' turns.
 */
export function stepInside(inside: Inside, h: Hex, map: Corpse = MOSSBACK_MAP): { inside: Inside; events: DungeonEvent[] } {
  const events: DungeonEvent[] = [];
  if (!leaderTurn(inside, map)) {
    const r = playOthers(inside, map);
    inside = r.inside;
    events.push(...r.events);
    if (r.events.some(stops) || !leaderTurn(inside, map)) return { inside, events };
  }
  const choice = stepChoiceTo(inside, h, map);
  if (!choice) return { inside, events };
  const r = playTurn(inside, choice, map);
  inside = r.inside;
  events.push(...r.events);
  if (r.events.some(stops)) return { inside, events };
  const o = playOthers(inside, map);
  return { inside: o.inside, events: [...events, ...o.events] };
}

// ---- aiming and orders (milestone 17) ----
//
// Tapping a creature sets the leader's aim: its shots and marks go there while it is in reach. A companion can be told to
// go for a creature ("focus this one") or to go to a hex ("go here") without the player taking it over. Orders cost no
// time. Every hero's target is drawn on the map (heroTargets).

/** Why an order cannot be given, for the hint line. */
export interface Refused {
  why: string;
}

function aliveHero(inside: Inside, heroId: string): Unit | undefined {
  return inside.corpse.dungeon?.units.find((u) => u.id === heroId && isHero(u) && u.alive);
}

function withOrders(inside: Inside, aims: Record<string, string>, spots: Record<string, Hex>): Inside {
  const d = inside.corpse.dungeon!;
  return { ...inside, corpse: { ...inside.corpse, dungeon: { ...d, aims, spots } } };
}

/**
 * A hero aims at a creature: the leader's own target, or a companion's "focus this one". Null takes the aim away. A
 * companion's aim replaces any spot it was sent to. Pure.
 */
export function setAim(inside: Inside, heroId: string, foeId: string | null): Inside | Refused {
  const d = inside.corpse.dungeon;
  const u = aliveHero(inside, heroId);
  if (!d || !u) return { why: 'That hero is not here.' };
  const aims = { ...(d.aims ?? {}) };
  const spots = { ...(d.spots ?? {}) };
  if (foeId === null) {
    delete aims[heroId];
    return withOrders(inside, aims, spots);
  }
  const foe = d.units.find((v) => v.id === foeId && v.side === 'foe' && v.alive);
  if (!foe) return { why: 'Nothing to aim at there.' };
  aims[heroId] = foeId;
  delete spots[heroId];
  return withOrders(inside, aims, spots);
}

/** A companion is sent to a hex ("go here"): it walks there and fights from it. Null calls it back. Replaces its aim. Pure. */
export function sendTo(inside: Inside, heroId: string, at: Hex | null, map: Corpse = MOSSBACK_MAP): Inside | Refused {
  const d = inside.corpse.dungeon;
  const u = aliveHero(inside, heroId);
  if (!d || !u) return { why: 'That hero is not here.' };
  if (heroId === inside.world.leader) return { why: 'The leader goes where you tap.' };
  const aims = { ...(d.aims ?? {}) };
  const spots = { ...(d.spots ?? {}) };
  if (at === null) {
    delete spots[heroId];
    return withOrders(inside, aims, spots);
  }
  if (hexEquals(u.hex, at)) return { why: `${called(u, true)} is there already.` };
  if (!inside.corpse.explored.includes(hexKey(at))) return { why: 'Fog. Nobody has seen that hex.' };
  const s = fightOf(inside.corpse, map);
  if (!fightWalkable(s.board, at)) return { why: 'Nobody can stand there.' };
  if (s.units.some((v) => v.alive && hexEquals(v.hex, at))) return { why: 'Someone stands there.' };
  if (!stepToward(s, u.hex, at, u)) return { why: `${called(u, true)} has no way there.` };
  delete aims[heroId];
  spots[heroId] = { ...at };
  return withOrders(inside, aims, spots);
}

/** Takes back everything a companion was told: it goes back to its stance. Pure. */
export function clearOrders(inside: Inside, heroId: string): Inside {
  const d = inside.corpse.dungeon;
  if (!d) return inside;
  const aims = { ...(d.aims ?? {}) };
  const spots = { ...(d.spots ?? {}) };
  delete aims[heroId];
  delete spots[heroId];
  return withOrders(inside, aims, spots);
}

/** What a hero was told, for the squad list and the hint: go for a creature, go to a hex, or nothing. */
export type Order = { kind: 'focus'; target: string } | { kind: 'spot'; at: Hex } | null;

export function orderOf(inside: Inside, heroId: string): Order {
  const d = inside.corpse.dungeon;
  if (!d) return null;
  const spot = d.spots?.[heroId];
  if (spot) return { kind: 'spot', at: spot };
  const aim = d.aims?.[heroId];
  return aim && d.units.some((u) => u.id === aim && u.alive) ? { kind: 'focus', target: aim } : null;
}

/** One hero's current target as drawn on the map. */
export interface HeroTarget {
  hero: string;
  /** The creature it goes for. */
  target?: string;
  /** The hex it was sent to. */
  spot?: Hex;
  /** The player chose it (a tap or an order), rather than the hero's own pick in a fight. */
  ordered: boolean;
}

/**
 * Every living hero's current target. An aim or a spot the player gave comes first. Otherwise, in a fight, the leader's is
 * the creature its first shot would go at (the nearest in reach), and a companion's is the creature its planner would
 * shoot or mark next. Creatures the squad cannot see are left for the screen to hide.
 */
export function heroTargets(inside: Inside, map: Corpse = MOSSBACK_MAP): HeroTarget[] {
  const d = inside.corpse.dungeon;
  if (!d) return [];
  const s = fightOf(inside.corpse, map);
  const hunting = huntingIds(d);
  const out: HeroTarget[] = [];
  let planned: FightState | null = null;
  for (const u of s.units) {
    if (!isHero(u) || !u.alive) continue;
    const spot = d.spots?.[u.id];
    const aim = aimOf(s, d, u.id);
    if (spot) out.push({ hero: u.id, spot, ordered: true });
    else if (aim) out.push({ hero: u.id, target: aim, ordered: true });
    if (aim || !hunting.length) continue;
    // In a fight, without an aim: the hero's own pick.
    if (u.id === inside.world.leader) {
      const shot = u.kit.find((t) => ACTIONS[t].effect === 'shot');
      const view = plannerView(s, hunting);
      const t = shot ? pickTarget(view, unitById(view, u.id)!, shot) : undefined;
      if (t) out.push({ hero: u.id, target: t.id, ordered: false });
      continue;
    }
    if (!planned) {
      // Every companion as its stance plays it: guards and holders stand their ground, a guard goes for the creature
      // nearest to the leader, and a hanger-back is careful.
      planned = cloneFight(plannerView(s, hunting));
      const focus = Object.fromEntries(Object.entries(d.aims ?? {}).filter(([h]) => aimOf(s, d, h)));
      const hold = Object.keys(d.spots ?? {});
      const stances: Record<string, Stance> = {};
      const lead = unitById(s, inside.world.leader);
      for (const v of s.units) {
        if (!isHero(v) || !v.alive || v.id === inside.world.leader || d.spots?.[v.id]) continue;
        const st = stanceOf(d, v.id);
        if (st === 'back') stances[v.id] = 'careful';
        if (st === 'guard' || st === 'hold') hold.push(v.id);
        const threat = st === 'guard' && lead ? nearestToLeader(s, lead, hunting) : undefined;
        if (threat && !focus[v.id]) focus[v.id] = threat.id;
      }
      autoPlanHeroes(planned, { focus, hold, stances });
    }
    const next = unitById(planned, u.id)!.plan.find((a) => a.target && unitById(planned!, a.target)?.side === 'foe');
    if (next?.target) out.push({ hero: u.id, target: next.target, ordered: false });
  }
  return out;
}

// ---- stances and the lead (milestone 18) ----
//
// Each companion has a stance the player can change at any time, at no cost in time. Any living hero can be made the
// leader at any time too: the player steers it from then on, and the old leader goes back to its own stance.

/** A companion takes a stance. Any order it had (a focus or a spot) is dropped, so the stance shows at once. Pure. */
export function setStance(inside: Inside, heroId: string, stance: CompanionStance): Inside | Refused {
  const d = inside.corpse.dungeon;
  const u = aliveHero(inside, heroId);
  if (!d || !u) return { why: 'That hero is not here.' };
  if (heroId === inside.world.leader) return { why: 'The leader goes where you tap.' };
  const cleared = clearOrders(inside, heroId).corpse.dungeon!;
  const stances = { ...(d.stances ?? {}), [heroId]: stance };
  const posts = { ...(d.posts ?? {}) };
  if (stance === 'hold') posts[heroId] = { ...u.hex };
  else delete posts[heroId];
  return { ...inside, corpse: { ...inside.corpse, dungeon: { ...cleared, stances, posts } } };
}

/**
 * Makes a living hero the leader, on anyone's turn and at no cost in time. The player steers it from its next turn on; the
 * old leader goes back to AI with its own stance ("follow" unless it was given another), and keeps its aim as a focus. A
 * spot the new leader was sent to is dropped (the leader goes where you tap), but its aim stays as the leader's target.
 * The corpse follows the new leader: where it stands is where the squad is, so its chamber, a find or a feature under it
 * counts as if it had just walked there. Pure.
 */
export function makeLeader(inside: Inside, heroId: string, map: Corpse = MOSSBACK_MAP): { inside: Inside; events: StepEvent[] } | Refused {
  const d = inside.corpse.dungeon;
  const u = aliveHero(inside, heroId);
  if (!d || !u || !inside.world.squad.some((m) => m.kind === heroId)) return { why: 'That hero is not here.' };
  if (heroId === inside.world.leader) return { why: `${called(u, true)} leads already.` };
  const world = { ...inside.world, leader: heroId as KindId };
  const spots = { ...(d.spots ?? {}) };
  const posts = { ...(d.posts ?? {}) };
  delete spots[heroId];
  delete posts[heroId];
  // A hero holding its post goes on holding where it stood; the old leader, put on hold before, holds where it stands now.
  const old = d.units.find((v) => v.id === inside.world.leader && v.alive);
  if (old && stanceOf(d, old.id) === 'hold') posts[old.id] = { ...old.hex };
  const others = d.units.filter((v) => isHero(v) && v.alive && v.id !== heroId).map((v) => v.hex);
  const corpse: CorpseState = { ...inside.corpse, trail: [u.hex, ...others], dungeon: { ...d, spots, posts } };
  const r = arrive({ world, corpse }, u.hex, map);
  // Standing on the mouth or the stairs does not ask anything: only walking onto them does.
  return { inside: r.inside, events: r.events.filter((e) => e.kind !== 'mouth' && e.kind !== 'stairs') };
}

// ---- the turn strip ----

/** One entry of the turn strip: who acts, and when. */
export interface StripEntry extends OrderEntry {
  /** This turn is the leader's, as the preview has it after the chosen action. */
  landing?: boolean;
}

/** Who takes the next turns that matter to the squad: the heroes and the creatures that hunt it. */
export function turnStrip(inside: Inside, n: number = TURNS.orderShown, map: Corpse = MOSSBACK_MAP): StripEntry[] {
  return stripOf(fightOf(inside.corpse, map), huntingIds(inside.corpse.dungeon!), n);
}

function stripOf(s: FightState, hunting: string[], n: number): StripEntry[] {
  const counts = (id: string) => !homeOf(id) || hunting.includes(id);
  return turnOrder(s, n * 4)
    .filter((e) => counts(e.id))
    .slice(0, n);
}

/**
 * The turn strip as it would be after the leader takes `choice`: where the leader lands among everyone else's turns. Null
 * when the leader cannot do that now. The first leader entry is marked `landing`; the strip runs past `n` turns to reach it.
 */
export function previewStrip(inside: Inside, choice: TurnChoice, n: number = TURNS.orderShown, map: Corpse = MOSSBACK_MAP): StripEntry[] | null {
  if (!leaderTurn(inside, map)) return null;
  const s = fightOf(inside.corpse, map);
  let after: FightState;
  try {
    after = takeTurn(cloneFight(s), choice).state;
  } catch {
    return null;
  }
  // At least n turns, and on to the leader's next one when that comes later, so the landing is always shown.
  const long = stripOf(after, huntingIds(inside.corpse.dungeon!), n * 4);
  const i = long.findIndex((e) => e.id === inside.world.leader);
  return long.slice(0, Math.max(n, i + 1)).map((e, k) => (k === i ? { ...e, landing: true } : e));
}

/** How many turns come before the leader's next one after `choice`, from the preview: 0 means it acts again straight away. */
export function turnsBeforeLeader(strip: StripEntry[]): number {
  const i = strip.findIndex((e) => e.landing);
  return i < 0 ? strip.length : i;
}

// The leader's actions come from walking into creatures and from the dock (two weapon slots, Dec 17):
// - Walking into a creature next to the leader strikes it with the melee weapon (or bare hands). Melee is only ever a bump,
//   except a weapon with reach (a spear): its Reach button strikes a creature two hexes off.
// - Fire shoots the ranged weapon. Ranged attacks happen only through it, never by bumping.
// - The special (a mark, a bomb, or a second shot) and the flask (a salve) go at a target too.
// Each targeted button lists what it can go at (barTargets); the screen highlights those and the player taps one. The
// first option is the default: the leader's aim while it is seen and in reach, else the nearest.

/** What a dock button would do now: the choice and a label, or why it cannot. */
export type BarPick = { choice: TurnChoice; label: string } | { why: string };

/** The dock's targeted buttons. */
export type BarKey = 'shot' | 'reach' | 'special' | 'flask' | 'bomb' | 'bigBomb' | 'torch';
/** The bag's throws (economy sandbox) and their buttons. */
const THROWS: Partial<Record<BarKey, ActionId>> = { bomb: 'burrBomb', bigBomb: 'bigBurr', torch: 'torch' };

/** One thing a targeted button can go at: the unit, or a hex of vines, what the leader would do, and a label. */
export interface BarOption {
  /** The unit's id, or empty for a hex. */
  target: string;
  at?: Hex;
  choice: TurnChoice;
  label: string;
}

export type BarTargets = { options: BarOption[] } | { why: string };

/** Walking into a creature next to the leader strikes it with the melee weapon. Null when no living creature stands there. */
export function bumpChoice(inside: Inside, h: Hex, map: Corpse = MOSSBACK_MAP): BarPick | null {
  const lead = leaderUnit(inside);
  if (!lead || hexDistance(lead.hex, h) !== 1) return null;
  const s = fightOf(inside.corpse, map);
  const foe = s.units.find((u) => u.side === 'foe' && u.alive && hexEquals(u.hex, h));
  if (!foe) return null;
  const blow = meleeAction(lead.kit);
  const c = heroChoice(s, { type: blow, target: foe.id });
  return 'choice' in c ? { choice: c.choice, label: `${ACTIONS[blow].name}: the ${foe.name}` } : { why: c.why };
}

/** The leader's ranged shots (never its melee blow), best damage first, then quickest. */
export function leaderShots(u: Unit): ActionId[] {
  return u.kit.filter((t) => ACTIONS[t].effect === 'shot' && !ACTIONS[t].melee).sort((a, b) => (ACTIONS[b].damage ?? 0) - (ACTIONS[a].damage ?? 0) || ACTIONS[a].cost - ACTIONS[b].cost);
}

/** The leader's melee blow with reach (a spear): one whose range is more than a hex. */
export function reachOf(u: Unit): ActionId | undefined {
  return u.kit.find((t) => ACTIONS[t].melee && (ACTIONS[t].range ?? 1) > 1);
}

/** The leader's special: a mark or a bomb when its kit has one, else its quickest ranged shot that is not its main one. */
export function specialOf(u: Unit): ActionId | undefined {
  const own = u.kit.find((t) => ACTIONS[t].effect === 'mark' || (ACTIONS[t].effect === 'lob' && !ACTIONS[t].fromBag));
  if (own) return own;
  const shots = leaderShots(u);
  return shots.slice(1).sort((a, b) => ACTIONS[a].cost - ACTIONS[b].cost)[0];
}

/** The creatures the leader can go at, its aim first, then nearest: those the squad sees, not hidden in moss or vines. */
function foesInSight(s: FightState, inside: Inside, lead: Unit): Unit[] {
  const aim = inside.corpse.dungeon?.aims?.[lead.id];
  return visibleFoes(s, lead)
    .sort((a, b) => (b.id === aim ? 1 : 0) - (a.id === aim ? 1 : 0) || hexDistance(a.hex, lead.hex) - hexDistance(b.hex, lead.hex));
}

/** What a targeted dock button can go at now, the default first, or why it cannot be used. */
export function barTargets(inside: Inside, key: BarKey, map: Corpse = MOSSBACK_MAP): BarTargets {
  const s = fightOf(inside.corpse, map);
  const lead = s.units.find((u) => u.id === inside.world.leader && u.alive);
  if (!lead) return { why: 'Nobody leads.' };
  if (key === 'flask') {
    if (!lead.kit.some((t) => ACTIONS[t].effect === 'heal')) return { why: 'No salve in this kit.' };
    const any = salveFor(lead, lead);
    if (!any) return { why: 'None left' };
    const range = ACTIONS[any].range ?? 0;
    const hurt = s.units.filter((v) => isHero(v) && v.alive && v.hp < v.maxHp && hexDistance(v.hex, lead.hex) <= range).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    const options = hurt.flatMap((v): BarOption[] => {
      const salve = salveFor(lead, v)!;
      const c = heroChoice(s, { type: salve, target: v.id });
      return 'choice' in c ? [{ target: v.id, choice: c.choice, label: `${ACTIONS[salve].name} on ${called(v)}${v.id === lead.id ? ' (you)' : ''}` }] : [];
    });
    return options.length ? { options } : { why: 'Nobody hurt near' };
  }
  // The actions this button can use, tried in order for each creature.
  let types: ActionId[];
  if (key === 'shot') {
    types = leaderShots(lead);
    if (!types.length) return { why: 'No ranged weapon in hand.' };
  } else if (key === 'reach') {
    const r = reachOf(lead);
    if (!r) return { why: 'No reach weapon in hand.' };
    types = [r];
  } else if (THROWS[key]) {
    const t = THROWS[key]!;
    if (!lead.kit.includes(t) || !(stockLeft(lead, t) > 0)) return { why: 'None left' };
    if (key === 'torch') return torchTargets(s, inside, lead);
    types = [t];
  } else {
    const t = specialOf(lead);
    if (!t) return { why: 'No special' };
    if (stockLeft(lead, t) <= 0) return { why: 'None left' };
    types = [t];
  }
  const foes = foesInSight(s, inside, lead);
  if (!foes.length) return { why: 'None in sight' };
  const options: BarOption[] = [];
  for (const v of foes) {
    const d = hexDistance(lead.hex, v.hex);
    // Reach is for a creature more than a hex off: one next to the leader is struck by walking into it.
    if (key === 'reach' && d < 2) continue;
    for (const t of types) {
      const def = ACTIONS[t];
      if (d > (def.range ?? Infinity) || stockLeft(lead, t) <= 0) continue;
      // A bomb would hurt nobody on the squad (no friendly fire), so it is thrown right on the creature.
      const wish: TurnChoice = def.effect === 'lob' ? { type: t, at: { ...v.hex } } : { type: t, target: v.id };
      const c = heroChoice(s, wish);
      if ('choice' in c) {
        options.push({ target: v.id, choice: c.choice, label: `${def.name} ${def.effect === 'lob' ? 'on' : 'at'} the ${v.name}` });
        break;
      }
    }
  }
  return options.length ? { options } : { why: 'Out of range' };
}

/** What a torch can go at: a creature that would burn, or the nearest hex of each curtain of vines in reach. */
function torchTargets(s: FightState, inside: Inside, lead: Unit): BarTargets {
  const option = (at: Hex, target: string, what: string): BarOption[] => {
    const c = heroChoice(s, { type: 'torch', at: { ...at } });
    return 'choice' in c ? [{ target, ...(target ? {} : { at }), choice: c.choice, label: `${ACTIONS.torch.name} on the ${what}` }] : [];
  };
  const foes = foesInSight(s, inside, lead).filter((v) => UNIT_KINDS[v.kind].flammable || terrainAt(s.board, v.hex)?.cutInto);
  const options = foes.flatMap((v) => option(v.hex, v.id, v.name));
  const done = new Set<string>();
  const near = bombHexes(s, lead, 'torch').filter((h) => terrainAt(s.board, h)?.cutInto).sort((a, b) => hexDistance(a, lead.hex) - hexDistance(b, lead.hex));
  for (const h of near) {
    if (done.has(hexKey(h))) continue;
    for (const v of vinesFrom(s.board, h)) done.add(hexKey(v));
    options.push(...option(h, '', 'vines'));
  }
  return options.length ? { options } : { why: 'Nothing to burn in reach' };
}

/** A targeted button's default: the first option, or why it cannot be used. */
function firstPick(t: BarTargets): BarPick {
  return 'why' in t ? t : { choice: t.options[0].choice, label: t.options[0].label };
}

/** Fire: the leader's hardest-hitting ranged shot that reaches the target, at the aim first. */
export function barShot(inside: Inside, map: Corpse = MOSSBACK_MAP): BarPick {
  return firstPick(barTargets(inside, 'shot', map));
}

/** Reach: the leader's spear at a creature two hexes off. */
export function barReach(inside: Inside, map: Corpse = MOSSBACK_MAP): BarPick {
  return firstPick(barTargets(inside, 'reach', map));
}

/** The leader's special: a mark or another shot at the target, or a bomb thrown on it. */
export function barSpecial(inside: Inside, map: Corpse = MOSSBACK_MAP): BarPick {
  return firstPick(barTargets(inside, 'special', map));
}

/** The flask: the leader's salve on the most hurt hero in reach (itself included). Null when its kit has none. */
export function barFlask(inside: Inside, map: Corpse = MOSSBACK_MAP): BarPick | null {
  const lead = leaderUnit(inside);
  if (!lead?.kit.some((t) => ACTIONS[t].effect === 'heal')) return null;
  return firstPick(barTargets(inside, 'flask', map));
}

// ---- the bag (Dec 17) ----
// Each hero carries its other weapons from the stockpile in the bag and can change what it holds inside a corpse. With no
// creature hunting the squad that is free; while any hunts it, it takes the leader's turn, as long as a normal action.

/** What a hero holds and carries: its two hands (the same id twice for a two-handed weapon) and its spare weapons. */
export interface Bag {
  melee: string | null;
  ranged: string | null;
  spares: string[];
}

export function bagOf(inside: Inside, heroId: KindId): Bag {
  const gear = inside.world.squad.find((m) => m.kind === heroId)?.gear;
  const start = startWeapons(heroId);
  return {
    melee: gear && 'melee' in gear ? (gear.melee ?? null) : start.melee,
    ranged: gear && 'ranged' in gear ? (gear.ranged ?? null) : start.ranged,
    spares: gear?.spares ?? [],
  };
}

/** Changing weapons takes the leader's turn while any creature hunts the squad. */
export function equipCosts(inside: Inside): boolean {
  return inFight(inside.corpse);
}

/**
 * A hero takes a weapon from the bag in hand. What it held there goes into the bag (a two-handed weapon frees both hands).
 * Free when nothing hunts the squad; while something does, only on the leader's turn, and the leader's turn is spent: the
 * rest of the dungeon then plays on as after any other action. `played` is that turn, for the screen to show.
 */
export function equip(inside: Inside, heroId: KindId, weaponId: string, map: Corpse = MOSSBACK_MAP): { inside: Inside; played?: Played } | Refused {
  const hero = aliveHero(inside, heroId);
  if (!hero) return { why: 'That hero is not here.' };
  const bag = bagOf(inside, heroId);
  if (!bag.spares.includes(weaponId)) return { why: 'That weapon is not in the bag.' };
  const w: WeaponDef = weaponById(weaponId);
  if (w.hero !== hero.kind) return { why: `Only the ${UNIT_KINDS[w.hero].name} can use the ${w.name}.` };
  const costs = equipCosts(inside);
  if (costs && !leaderTurn(inside, map)) return { why: 'Wait for the leader\'s turn to change weapons in a fight.' };
  const held = holdWeapon({ melee: bag.melee, ranged: bag.ranged, armor: null }, w);
  const dropped = [bag.melee, bag.ranged].filter((id): id is string => !!id && id !== held.melee && id !== held.ranged);
  const spares = [...new Set([...bag.spares.filter((id) => id !== weaponId), ...dropped])];
  const meleeDef = held.melee ? weaponById(held.melee) : null;
  const rangedDef = held.ranged ? weaponById(held.ranged) : null;
  const ignites = !!(meleeDef?.ignites || rangedDef?.ignites);
  const kit = kitWith(hero.kind, meleeDef, rangedDef);
  const world = {
    ...inside.world,
    squad: inside.world.squad.map((m) => (m.kind === heroId ? { ...m, gear: { ...m.gear, kit, melee: held.melee, ranged: held.ranged, spares, ignites } } : m)),
  };
  const d = inside.corpse.dungeon!;
  const units = d.units.map((u) => (u.id === hero.id ? { ...u, kit: withMelee(kit.filter((a) => ACTIONS[a].effect !== 'retreat'), u.kind), ignites } : u));
  const next: Inside = { world, corpse: { ...inside.corpse, dungeon: { ...d, units } } };
  if (!costs) return { inside: next };
  // The leader's turn goes on it: a wait, made as long as a normal action.
  const played = playTurn(next, { type: 'wait' }, map);
  const pd = played.inside.corpse.dungeon;
  const lead = inside.world.leader;
  if (pd && pd.turns.clocks[lead] !== undefined) {
    const turns = { ...pd.turns, clocks: { ...pd.turns.clocks, [lead]: pd.turns.clocks[lead] + SPEEDS.normal - TURNS.waitCost } };
    played.inside = { ...played.inside, corpse: { ...played.inside.corpse, dungeon: { ...pd, turns } } };
  }
  return { inside: played.inside, played };
}
