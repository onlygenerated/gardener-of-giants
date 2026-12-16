import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import type { FightState, HeroGear } from '../fight/state';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import { hexDistance, hexEquals, hexKey, hexesInRange, neighbors, type Hex } from '../hex/hex';
import { OVERWORLD, WORLD, type Encounter, type Poi, type World } from './map';
import { newRoomFight, roomFor, type RoomSpec } from './room';

// The overworld's state and rules, plain data with no drawing, so they can be tested without a browser.
// The squad is the heroes who are alive. On the map it is one token on one hex (milestone 15): the leader and
// followers only matter inside a corpse and in a battle room. Heroes carry their wounds from fight to fight and heal at camp.
// The overworld state still names a leader: the one chosen at camp, who leads inside the Mossback and strikes first in a fight.

export interface Member {
  kind: KindId;
  hp: number;
  /** Full health, which armor from camp can raise or lower. */
  maxHp: number;
  /** What camp gave this hero: weapon shots, armor and, for the Brewer, the flasks left. The kind's own kit when missing. */
  gear?: HeroGear;
}

/** A hero going out, with what camp handed over. */
export interface Hero {
  kind: KindId;
  gear?: HeroGear;
}

function member(h: Hero): Member {
  const maxHp = Math.max(1, UNIT_KINDS[h.kind].hp + (h.gear?.hpBonus ?? 0));
  return { kind: h.kind, hp: maxHp, maxHp, gear: h.gear };
}

export interface OverworldState {
  leader: KindId;
  /** Living heroes only. A hero who falls is gone for good. */
  squad: Member[];
  /** The hex the squad's one token stands on. */
  at: Hex;
  /** Hex keys the squad has seen. Fog stays lifted. */
  explored: string[];
  /** Ids of beasts that have been beaten. */
  defeated: string[];
}

export type FightOutcome = 'won' | 'lost' | 'retreated' | 'draw';

/** How far the squad sees on the map: as far as whoever in it sees farthest, gear included. */
export function squadSight(s: OverworldState): number {
  const best = Math.max(0, ...s.squad.map((m) => UNIT_KINDS[m.kind].sight + (m.gear?.sightBonus ?? 0)));
  return (best || UNIT_KINDS[s.leader].sight) + OVERWORLD.sightBonus;
}

/** Lifts fog around the squad. */
function reveal(s: OverworldState, world: World): OverworldState {
  const seen = new Set(s.explored);
  for (const h of hexesInRange(s.at, squadSight(s))) if (cellAt(world.board, h)) seen.add(hexKey(h));
  return seen.size === s.explored.length ? s : { ...s, explored: [...seen] };
}

/** A fresh squad of these heroes at full health, standing at camp. The first one leads unless another is named. */
export function newOverworld(kinds: KindId[] = ['hunter'], leader: KindId = kinds[0], world: World = WORLD): OverworldState {
  const squad = kinds.map((kind) => member({ kind }));
  return reveal({ leader: kinds.includes(leader) ? leader : kinds[0], squad, at: world.camp, explored: [], defeated: [] }, world);
}

/** The same world and beasts, with a new squad of full-health heroes at camp. Fog and beaten beasts are kept. */
export function withSquad(s: OverworldState, kinds: KindId[], leader: KindId, world: World = WORLD): OverworldState {
  return withHeroes(s, kinds.map((kind) => ({ kind })), leader, world);
}

/** Like withSquad, for heroes that carry gear from camp. */
export function withHeroes(s: OverworldState, heroes: Hero[], leader: KindId, world: World = WORLD): OverworldState {
  const kinds = heroes.map((h) => h.kind);
  return reveal({ ...s, squad: heroes.map(member), leader: kinds.includes(leader) ? leader : kinds[0], at: world.camp }, world);
}

/** A hero joins the squad on the map at full health, as the Brewer does at the wilting garden. Camp's gear is handed out on the next outing. */
export function withMember(s: OverworldState, kind: KindId): OverworldState {
  if (s.squad.some((m) => m.kind === kind)) return s;
  return { ...s, squad: [...s.squad, member({ kind })] };
}

/** Heroes who fell in a fight leave the squad right away; the next one in line leads if the leader fell. */
export function withoutFallen(s: OverworldState, fallen: KindId[]): OverworldState {
  const squad = s.squad.filter((m) => !fallen.includes(m.kind));
  if (squad.length === s.squad.length) return s;
  return { ...s, squad, leader: squad.some((m) => m.kind === s.leader) ? s.leader : (squad[0]?.kind ?? s.leader) };
}

export function isExplored(s: OverworldState, h: Hex): boolean {
  return s.explored.includes(hexKey(h));
}

export function encounterAt(s: OverworldState, h: Hex, world: World = WORLD): Encounter | undefined {
  return world.encounters.find((e) => hexEquals(e.hex, h) && !s.defeated.includes(e.id));
}

export function poiAt(h: Hex, world: World = WORLD): Poi | undefined {
  return world.pois.find((p) => hexEquals(p.hex, h));
}

export function walkable(h: Hex, world: World = WORLD): boolean {
  const cell = cellAt(world.board, h);
  return !!cell && !TERRAIN[cell.terrain].blocksMove;
}

/**
 * The shortest walk from the squad to `to`, not counting where it stands now, or null if there is none.
 * It crosses only hexes the leader has seen, and goes round beasts that are still there; a beast is only
 * walked into when it is the target.
 */
export function findPath(s: OverworldState, to: Hex, world: World = WORLD): Hex[] | null {
  if (hexEquals(s.at, to) || !walkable(to, world) || !isExplored(s, to)) return null;
  const explored = new Set(s.explored);
  const from = new Map<string, Hex | null>([[hexKey(s.at), null]]);
  const queue: Hex[] = [s.at];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    if (hexEquals(cur, to)) break;
    for (const n of neighbors(cur)) {
      const k = hexKey(n);
      if (from.has(k) || !explored.has(k) || !walkable(n, world)) continue;
      if (!hexEquals(n, to) && encounterAt(s, n, world)) continue;
      from.set(k, cur);
      queue.push(n);
    }
  }
  if (!from.has(hexKey(to))) return null;
  const path: Hex[] = [];
  for (let h: Hex | null | undefined = to; h && !hexEquals(h, s.at); h = from.get(hexKey(h))) path.unshift(h);
  return path;
}

/** The squad takes one step onto `h` and the fog lifts. */
export function stepTo(s: OverworldState, h: Hex, world: World = WORLD): OverworldState {
  return reveal({ ...s, at: h }, world);
}

/** The squad's one token on the map: where it stands and who is in it, the leader first. */
export interface PartyToken {
  hex: Hex;
  /** Heroes in the squad, the leader first. The token shows the first one. */
  kinds: KindId[];
}

export function partyToken(s: OverworldState): PartyToken {
  const kinds = s.squad.map((m) => m.kind);
  return { hex: s.at, kinds: [...kinds.filter((k) => k === s.leader), ...kinds.filter((k) => k !== s.leader)] };
}

/** Camp: the squad is back, everyone heals fully. */
export function returnToCamp(s: OverworldState, world: World = WORLD): OverworldState {
  return reveal({ ...s, squad: s.squad.map((m) => ({ ...m, hp: m.maxHp })), at: world.camp }, world);
}

/**
 * The Mossback cannot be entered until the Brewer has joined the squad. Once the squad has been inside, it can go
 * back in without the Brewer, so a lone survivor can still finish the run.
 */
export function canEnterHill(s: OverworldState, beenInside = false): boolean {
  return beenInside || s.squad.some((m) => m.kind === 'brewer');
}

/** A Hunter in the squad reads tracks of beasts hiding just past the fog edge: the hexes where tracks show. */
export function trackHexes(s: OverworldState, world: World = WORLD): Hex[] {
  if (!s.squad.some((m) => m.kind === 'hunter')) return [];
  const reach = squadSight(s) + OVERWORLD.trackReach;
  return world.encounters.filter((e) => !s.defeated.includes(e.id) && !isExplored(s, e.hex) && hexDistance(s.at, e.hex) <= reach).map((e) => e.hex);
}

/** The battle room a beast's fight plays in: the terrain of the tile it stands on and one modifier, from the fight's seed. */
export function encounterRoom(enc: Encounter, seed: number, world: World = WORLD): RoomSpec {
  return roomFor(cellAt(world.board, enc.hex)?.terrain ?? 'meadow', seed, { modifier: enc.modifier, radius: enc.roomRadius });
}

/** The fight a beast starts: the squad as it stands, wounds and all, against the beast in a battle room (milestone 15). */
export function startEncounter(s: OverworldState, enc: Encounter, seed: number, world: World = WORLD): FightState {
  const heroHp = Object.fromEntries(s.squad.map((m) => [m.kind, m.hp]));
  const gear = Object.fromEntries(s.squad.flatMap((m) => (m.gear ? [[m.kind, m.gear]] : [])));
  return newRoomFight({ heroes: s.squad.map((m) => m.kind), foes: enc.foes, heroHp, foeHp: enc.foeHp, gear, leader: s.leader }, encounterRoom(enc, seed, world), seed);
}

/**
 * What a finished fight does to the map.
 * - won: the beast is gone and the squad walks on into its hex.
 * - retreated: the squad goes back to camp and the beast stays where it was.
 * - draw: both sides back away; the squad stays where it stood and the beast waits.
 * - lost: every hero is down for good.
 * Wounds carry over, and a hero who fell is out of the squad.
 */
export function applyFight(s: OverworldState, enc: Encounter, fight: FightState, world: World = WORLD): { state: OverworldState; outcome: FightOutcome } {
  const squad = s.squad.flatMap((m) => {
    const u = fight.units.find((x) => x.id === m.kind);
    // What is left of the Brewer's flasks goes with the hero to the next fight.
    return u && u.alive ? [{ ...m, hp: u.hp, gear: m.gear?.stock ? { ...m.gear, stock: { ...u.stock } } : m.gear }] : [];
  });
  const leader = squad.some((m) => m.kind === s.leader) ? s.leader : (squad[0]?.kind ?? s.leader);
  const base: OverworldState = { ...s, squad, leader };
  if (!squad.length || fight.phase === 'lost') return { state: { ...base, squad: [] }, outcome: 'lost' };
  if (fight.phase === 'retreated') return { state: returnToCamp(base, world), outcome: 'retreated' };
  if (fight.phase === 'won') return { state: stepTo({ ...base, defeated: [...base.defeated, enc.id] }, enc.hex, world), outcome: 'won' };
  return { state: base, outcome: 'draw' };
}
