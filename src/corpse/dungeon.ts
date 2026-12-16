import { cellAt, makeBoard, type Board } from '../board/board';
import { TERRAIN, type TerrainId } from '../board/terrain';
import { autoPlanHeroes, type AutoOptions, type Stance } from '../fight/autoplay';
import { pickTarget } from '../fight/plan';
import { autoHeroChoice, foeChoice, heroChoice, actorOf, startTurns, takeTurn, turnOrder, type OrderEntry, type TurnChoice, type TurnResult } from '../fight/turns';
import { nextRand } from '../fight/rng';
import { ACTIONS, FIGHT, TURNS, UNIT_KINDS, type KindId } from '../fight/rules';
import { lineOfSight, squadVision, visibleFrom } from '../fight/sight';
import { cloneFight, makeUnit, unitById, walkable as fightWalkable, type FightState, type TurnClock, type Unit } from '../fight/state';
import { arenaRoster, outfit } from '../fight/testFight';
import { DIRECTIONS, hexAdd, hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../hex/hex';
import type { OverworldState } from '../overworld/world';
import type { MomentId } from '../story/story';
import { chamberAt, chamberById, corpseBoard, corpseSight, dropFallen, fightWaits, foePlaces, momentFlag, POLLEN_WIND, reveal, stow, arrive, type CorpseState, type Inside, type StepEvent } from './corpse';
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
//   lynx in its moss, the puffcaps in their log, the rooted orchid) and take no turns until the squad comes near. A
//   chamber's creatures wake together, which is a fight starting: when a hero walks into their chamber, when one of them
//   sees a hero (a wanderer by its sight, a sleeper only DUNGEON.noticeNear hexes off), or when one is hurt.
// - Awake creatures hunt the squad by their usual AI, up to DUNGEON.chase hexes out of their chamber. When none of them
//   has seen a hero for DUNGEON.loseTicks they give up, go back to their places in the chamber and lick their wounds (full
//   health again), which is how a squad gets away. When the last of them falls the chamber is cleared.
// - The dungeon is kept in the corpse's save (CorpseState.dungeon) as plain data, so a reload carries on from the last save
//   point: walking into a chamber, a fight starting, a hero falling, a fight ending.

export const DUNGEON = {
  /** Creatures that wander their chamber before they notice the squad. The rest lie still until it comes near. */
  roams: ['mossBoar', 'glowBeetle'] as KindId[],
  /** A wandering creature takes a step on this share of its idle turns; otherwise it waits. */
  roamChance: 0.3,
  /** A creature that lies still notices a hero this close with a clear line, or one in its own chamber. */
  noticeNear: 2,
  /** Awake creatures follow the squad at most this many hexes out of their chamber. */
  chase: 3,
  /** Awake creatures give up once none of them has seen a hero for this many ticks. */
  loseTicks: 120,
  /** In a fight a companion walks back toward the leader once it is farther away than this. */
  leash: 4,
  /** A companion guarding the leader walks back to it once it is farther away than this, in a fight or out of one. */
  guardLeash: 1,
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
  /** Chamber ids whose creatures are awake and hunting the squad: the fights under way. */
  awake: string[];
  /** Chamber id to the tick its creatures last saw a hero. */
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
  /** A chamber's creatures noticed the squad: a fight starts. */
  | { kind: 'wake'; chamber: Chamber }
  /** The last creature of a chamber fell. */
  | { kind: 'won'; chamber: Chamber; loot: { item: string; to: KindId | 'pack' }[]; moments: MomentId[]; report: FightState }
  /** A chamber's creatures lost the squad and went back. */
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
  return roster.map((r, i) => makeUnit(`${ch.id}:${r.id}`, r.kind, at[i], r.name));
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
  for (const u of units) u.kit = u.kit.filter((a) => ACTIONS[a].effect !== 'retreat');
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
  const s = startTurns({ board: map.board, units: [...heroes, ...foes], round: 1, phase: 'plan', rng: (c.seed * 7919 + 13) >>> 0, explored: [] });
  return { units: s.units, turns: s.turns!, round: 1, rng: s.rng, ground: {}, awake: [], lastSeen: {}, battles: {} };
}

/** The dungeon of a corpse, made fresh when it has none (a save from before milestone 16), with the squad reconciled. */
export function ensureDungeon(inside: Inside, map: Corpse = MOSSBACK_MAP): Inside {
  const { world, corpse: c } = inside;
  if (!c.dungeon) return { world, corpse: { ...c, dungeon: openDungeon(world, c, map) } };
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
  return makeBoard(base.cells.map((cell) => {
    const t = d.ground[hexKey(cell.hex)];
    return t ? { hex: cell.hex, terrain: t } : cell;
  }));
}

/** Creatures asleep that lie still: they take no turns. */
function idleIds(d: DungeonState): string[] {
  return d.units.filter((u) => u.side === 'foe' && u.alive && !d.awake.includes(homeOf(u.id) ?? '') && !DUNGEON.roams.includes(u.kind)).map((u) => u.id);
}

/** The dungeon as a fight state the turn-order rules can play. */
export function fightOf(c: CorpseState, map: Corpse = MOSSBACK_MAP): FightState {
  const d = c.dungeon!;
  return {
    board: dungeonBoard(c, d, map),
    units: d.units,
    round: d.round,
    phase: 'plan',
    rng: d.rng,
    explored: [],
    ...(d.wind ? { wind: d.wind } : {}),
    turns: d.turns,
    open: true,
    idle: idleIds(d),
  };
}

/** Puts a played fight state back into the dungeon. */
function store(c: CorpseState, s: FightState, d: DungeonState, map: Corpse): DungeonState {
  const base = corpseBoard(c, map);
  const ground: Record<string, TerrainId> = {};
  for (const cell of s.board.cells) if (cellAt(base, cell.hex)?.terrain !== cell.terrain) ground[hexKey(cell.hex)] = cell.terrain;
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

/** A fight is under way: some chamber's creatures are awake and hunting the squad. */
export function inFight(c: CorpseState): boolean {
  return !!c.dungeon?.awake.length;
}

/** The chamber of every creature that is awake, alive and part of a fight. */
export function awakeFoes(c: CorpseState): Unit[] {
  const d = c.dungeon;
  return d ? d.units.filter((u) => u.side === 'foe' && u.alive && d.awake.includes(homeOf(u.id) ?? '')) : [];
}

// ---- the AI for everyone but the leader ----

/** The first step from `from` toward `to` by walking, round walls and anyone standing in the way, or null. */
function stepToward(s: FightState, from: Hex, to: Hex, mover: Unit): Hex | null {
  const blocked = new Set(s.units.filter((u) => u.alive && u !== mover).map((u) => hexKey(u.hex)));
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
  const next = stepToward(s, u.hex, lead.hex, u);
  if (!next) return { type: 'wait' };
  const c = heroChoice(s, stepChoice(u.hex, next));
  return 'choice' in c ? c.choice : { type: 'wait' };
}

/** The creatures a hero's planner looks at: the awake ones, and the one it was told to go for (which may be asleep). */
function plannerView(s: FightState, awake: string[], extra?: string): FightState {
  return { ...s, units: s.units.filter((v) => isHero(v) || awake.includes(homeOf(v.id) ?? '') || v.id === extra) };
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

/** The awake creature the squad sees that stands nearest to the leader: the one a guard shoots first. */
function nearestToLeader(s: FightState, lead: Unit, awake: string[]): Unit | undefined {
  const seen = squadVision(s);
  return s.units
    .filter((v) => v.side === 'foe' && v.alive && awake.includes(homeOf(v.id) ?? '') && seen.has(hexKey(v.hex)) && !UNIT_KINDS[v.kind].partOf)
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
  const awake = d.awake;
  const rank = s.units.filter((v) => isHero(v) && v.alive && v.id !== leaderId).indexOf(u);
  const hunting = s.units.some((v) => v.side === 'foe' && v.alive && awake.includes(homeOf(v.id) ?? ''));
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
  // "follow" and "hang back": a hanger-back trails a hex farther and fights carefully.
  const trail = stance === 'back' ? rank + 1 : rank;
  if (!hunting || hexDistance(u.hex, lead.hex) > DUNGEON.leash) return followChoice(s, u, lead, trail);
  // In a fight: the automatic planner, looking only at the creatures that are awake.
  const c = autoHeroChoice(view, opts);
  return c.type === 'wait' ? followChoice(s, u, lead, trail) : c;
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

function creatureChoice(s: FightState, u: Unit, awake: string[], map: Corpse): TurnChoice {
  const home = homeOf(u.id) ?? '';
  const ch = chamberById(home, map);
  if (!awake.includes(home)) {
    // Asleep and wandering its chamber.
    if (nextRand(s) >= DUNGEON.roamChance || !ch) return { type: 'wait' };
    const options = DIRECTIONS.map((d) => hexAdd(u.hex, d)).filter((h) => fightWalkable(s.board, h) && chamberAt(h, map)?.id === home && !s.units.some((v) => v.alive && hexEquals(v.hex, h)));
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

/** What the acting unit does, if it is not the leader. Changes `s` (its random state). */
function otherChoice(s: FightState, leaderId: string, d: DungeonState, map: Corpse): TurnChoice {
  const u = actorOf(s)!;
  return isHero(u) ? companionChoice(s, u, leaderId, d) : creatureChoice(s, u, d.awake, map);
}

/** What the leader does when the squad plays itself (an automatic fight, or a test): the automatic planner, else wait. */
export function autoLeaderChoice(inside: Inside, map: Corpse = MOSSBACK_MAP): TurnChoice {
  const s = fightOf(inside.corpse, map);
  const d = inside.corpse.dungeon!;
  const lead = inside.world.leader;
  const aim = aimOf(s, d, lead);
  return autoHeroChoice(plannerView(s, d.awake, aim), aim ? { focus: { [lead]: aim } } : {});
}

// ---- seeing and waking ----

/** Hexes the squad sees now: the leader by its sight (items included) and every hero by its own. */
export function dungeonVision(inside: Inside, map: Corpse = MOSSBACK_MAP): Set<string> {
  const s = fightOf(inside.corpse, map);
  const out = squadVision(s);
  const lead = leaderUnit(inside);
  if (lead) for (const h of visibleFrom(s.board, lead.hex, corpseSight(inside.world, inside.corpse))) out.add(hexKey(h));
  return out;
}

/** True when a creature notices a hero: in its own chamber, or in sight (a wanderer) or close (a sleeper) with a clear line. */
function notices(s: FightState, u: Unit, heroes: Unit[], awake: boolean, map: Corpse): boolean {
  const home = homeOf(u.id);
  const range = awake || DUNGEON.roams.includes(u.kind) ? UNIT_KINDS[u.kind].sight : DUNGEON.noticeNear;
  return heroes.some((h) => (!awake && chamberAt(h.hex, map)?.id === home) || (hexDistance(h.hex, u.hex) <= range && lineOfSight(s.board, u.hex, h.hex)));
}

/** A report of a fight for the balance log and experience: its heroes, its creatures, how it ended and how long it ran. */
function battleReport(s: FightState, d: DungeonState, home: string, phase: FightState['phase']): FightState {
  const b = d.battles[home];
  const heroes = s.units.filter((u) => isHero(u) && (!b || b.heroes.includes(u.id)));
  const foes = s.units.filter((u) => homeOf(u.id) === home);
  const since = b?.since ?? s.turns?.time ?? 0;
  return { ...s, units: [...heroes, ...foes], phase, round: Math.max(1, Math.ceil(((s.turns?.time ?? 0) - since) / FIGHT.roundTicks)) };
}

/** The creatures of a chamber go back to their places at full health and sleep. Its pollen goes back to where the map has it. */
function sendHome(s: FightState, ch: Chamber, c: CorpseState, map: Corpse): void {
  const fresh = chamberCreatures(ch, map);
  const taken = s.units.filter((u) => u.alive && homeOf(u.id) !== ch.id).map((u) => u.hex);
  for (const u of s.units) {
    if (homeOf(u.id) !== ch.id || !u.alive) continue;
    const f = fresh.find((x) => x.id === u.id)!;
    const free = !taken.some((h) => hexEquals(h, f.hex));
    Object.assign(u, { hex: free ? f.hex : u.hex, hp: u.maxHp, pending: null, marked: false, exposed: false, burning: 0, plan: [] });
    taken.push(u.hex);
  }
  if (ch.fight?.foes.includes('orchid')) {
    const base = corpseBoard(c, map);
    s.board = makeBoard(s.board.cells.map((cell) => (chamberAt(cell.hex, map)?.id === ch.id ? cellAt(base, cell.hex)! : cell)));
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
  let dn: DungeonState = { ...d, awake: [...d.awake], lastSeen: { ...d.lastSeen }, battles: { ...d.battles } };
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
  const seen = new Set(c.explored);
  for (const k of squadVision(s)) seen.add(k);
  c = reveal({ world, corpse: { ...c, explored: [...seen] } }, map);

  // Fights end and start.
  const heroes = s.units.filter((u) => isHero(u) && u.alive);
  const now = s.turns!.time;
  for (const id of [...dn.awake]) {
    const ch = chamberById(id, map)!;
    const group = s.units.filter((u) => homeOf(u.id) === id);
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
        // The orchid is beaten and its pollen settles.
        s.board = makeBoard(s.board.cells.map((cell) => (cell.terrain === 'pollen' ? { hex: cell.hex, terrain: 'heartFloor' } : cell)));
        delete s.wind;
      }
      events.push({ kind: 'won', chamber: ch, loot, moments, report: battleReport(s, dn, id, 'won') });
      delete dn.battles[id];
      continue;
    }
    if (group.some((u) => u.alive && notices(s, u, heroes, true, map))) dn.lastSeen[id] = now;
    else if (now - (dn.lastSeen[id] ?? now) >= DUNGEON.loseTicks) {
      const report = battleReport(s, dn, id, 'retreated');
      dn.awake = dn.awake.filter((x) => x !== id);
      sendHome(s, ch, c, map);
      events.push({ kind: 'left', chamber: ch, report });
      delete dn.battles[id];
    }
  }
  for (const ch of map.chambers) {
    if (!fightWaits(c, ch) || dn.awake.includes(ch.id)) continue;
    const group = s.units.filter((u) => homeOf(u.id) === ch.id && u.alive);
    if (!group.length) continue;
    const hurt = group.some((u) => u.hp < u.maxHp);
    if (!hurt && !group.some((u) => notices(s, u, heroes, false, map))) continue;
    // A fight starts. Nobody acts before the leader: the creatures' clocks come up no sooner than the leader's.
    const fresh = !dn.awake.length;
    dn.awake = [...dn.awake, ch.id];
    dn.lastSeen[ch.id] = now;
    dn.battles[ch.id] = { since: now, heroes: heroes.map((u) => u.id) };
    const t = s.turns!;
    const leadClock = t.clocks[leader] ?? now;
    for (const u of group) t.clocks[u.id] = Math.max(t.clocks[u.id] ?? 0, leadClock);
    // The leader strikes first in every fight that starts while no other is under way.
    if (fresh) lead.firstStrike = FIGHT.leaderFirstStrike;
    if (ch.fight?.foes.includes('orchid')) s.wind = { ...POLLEN_WIND };
    events.push({ kind: 'wake', chamber: ch });
  }
  dn = tidyOrders(dn, s, d.awake.length > 0, events.flatMap((e) => (e.kind === 'left' ? [e.chamber.id] : [])));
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
    // An aim at a sleeping creature stands (that is how a fight is opened), but not once its chamber gave up and went home.
    if (heroUp(hero) && unitById(s, target)?.alive && !wentHome.includes(homeOf(target) ?? '')) aims[hero] = target;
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
  if (hexEquals(u.hex, at)) return { why: `The ${u.name} is there already.` };
  if (!inside.corpse.explored.includes(hexKey(at))) return { why: 'Fog. Nobody has seen that hex.' };
  const s = fightOf(inside.corpse, map);
  if (!fightWalkable(s.board, at)) return { why: 'Nobody can stand there.' };
  if (s.units.some((v) => v.alive && hexEquals(v.hex, at))) return { why: 'Someone stands there.' };
  if (!stepToward(s, u.hex, at, u)) return { why: `The ${u.name} has no way there.` };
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
  const out: HeroTarget[] = [];
  let planned: FightState | null = null;
  for (const u of s.units) {
    if (!isHero(u) || !u.alive) continue;
    const spot = d.spots?.[u.id];
    const aim = aimOf(s, d, u.id);
    if (spot) out.push({ hero: u.id, spot, ordered: true });
    else if (aim) out.push({ hero: u.id, target: aim, ordered: true });
    if (aim || !d.awake.length) continue;
    // In a fight, without an aim: the hero's own pick.
    if (u.id === inside.world.leader) {
      const shot = u.kit.find((t) => ACTIONS[t].effect === 'shot');
      const view = plannerView(s, d.awake);
      const t = shot ? pickTarget(view, unitById(view, u.id)!, shot) : undefined;
      if (t) out.push({ hero: u.id, target: t.id, ordered: false });
      continue;
    }
    if (!planned) {
      // Every companion as its stance plays it: guards and holders stand their ground, a guard goes for the creature
      // nearest to the leader, and a hanger-back is careful.
      planned = cloneFight(plannerView(s, d.awake));
      const focus = Object.fromEntries(Object.entries(d.aims ?? {}).filter(([h]) => aimOf(s, d, h)));
      const hold = Object.keys(d.spots ?? {});
      const stances: Record<string, Stance> = {};
      const lead = unitById(s, inside.world.leader);
      for (const v of s.units) {
        if (!isHero(v) || !v.alive || v.id === inside.world.leader || d.spots?.[v.id]) continue;
        const st = stanceOf(d, v.id);
        if (st === 'back') stances[v.id] = 'careful';
        if (st === 'guard' || st === 'hold') hold.push(v.id);
        const threat = st === 'guard' && lead ? nearestToLeader(s, lead, d.awake) : undefined;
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
  if (heroId === inside.world.leader) return { why: `The ${u.name} leads already.` };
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
  // Standing on the mouth does not ask to walk out: only walking onto it does.
  return { inside: r.inside, events: r.events.filter((e) => e.kind !== 'mouth') };
}

// ---- the turn strip ----

/** One entry of the turn strip: who acts, and when. */
export interface StripEntry extends OrderEntry {
  /** This turn is the leader's, as the preview has it after the chosen action. */
  landing?: boolean;
}

/** Who takes the next turns that matter to the squad: the heroes and the creatures that are awake. */
export function turnStrip(inside: Inside, n: number = TURNS.orderShown, map: Corpse = MOSSBACK_MAP): StripEntry[] {
  return stripOf(fightOf(inside.corpse, map), inside.corpse.dungeon!.awake, n);
}

function stripOf(s: FightState, awake: string[], n: number): StripEntry[] {
  const counts = (id: string) => !homeOf(id) || awake.includes(homeOf(id)!);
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
  const long = stripOf(after, inside.corpse.dungeon!.awake, n * 4);
  const i = long.findIndex((e) => e.id === inside.world.leader);
  return long.slice(0, Math.max(n, i + 1)).map((e, k) => (k === i ? { ...e, landing: true } : e));
}

/** How many turns come before the leader's next one after `choice`, from the preview: 0 means it acts again straight away. */
export function turnsBeforeLeader(strip: StripEntry[]): number {
  const i = strip.findIndex((e) => e.landing);
  return i < 0 ? strip.length : i;
}
