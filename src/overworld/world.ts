import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import type { HeroGear } from '../fight/state';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import { hexEquals, hexKey, neighbors, type Hex } from '../hex/hex';
import { WORLD, type HexMap, type Place } from './map';

// The overland's state and rules, plain data with no drawing, so they can be tested without a browser.
// The squad is the heroes who are alive, one token on one hex (milestone 15). Nothing on the map fights since
// milestone 19. Heroes carry their wounds out of the Mossback and heal at camp. The state still names a leader:
// the one chosen at camp, who leads inside a corpse and strikes first in a fight.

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

/** What someone in the squad is called, for `called` (src/fight/state.ts). */
export function memberName(s: OverworldState, kind: KindId): { name: string; named?: boolean } {
  const own = s.squad.find((m) => m.kind === kind)?.gear?.name;
  return own ? { name: own, named: true } : { name: UNIT_KINDS[kind].name };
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
}

/** A fresh squad of these heroes at full health, standing at camp. The first one leads unless another is named. */
export function newOverworld(kinds: KindId[] = ['hunter'], leader: KindId = kinds[0]): OverworldState {
  return { leader: kinds.includes(leader) ? leader : kinds[0], squad: kinds.map((kind) => member({ kind })), at: WORLD.camp };
}

/** A new squad of full-health heroes at camp. */
export function withSquad(s: OverworldState, kinds: KindId[], leader: KindId): OverworldState {
  return withHeroes(s, kinds.map((kind) => ({ kind })), leader);
}

/** Like withSquad, for heroes that carry gear from camp. */
export function withHeroes(s: OverworldState, heroes: Hero[], leader: KindId): OverworldState {
  const kinds = heroes.map((h) => h.kind);
  return { ...s, squad: heroes.map(member), leader: kinds.includes(leader) ? leader : kinds[0], at: WORLD.camp };
}

/** A hero joins the squad at full health, as the Brewer does at the wilting garden. Camp's gear is handed out on the next outing. */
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

/** The place on a hex, if there is one. */
export function placeAt(h: Hex, map: HexMap = WORLD): Place | undefined {
  return map.places.find((p) => hexEquals(p.hex, h));
}

export function walkable(h: Hex, map: HexMap = WORLD): boolean {
  const cell = cellAt(map.board, h);
  return !!cell && !TERRAIN[cell.terrain].blocksMove;
}

/** The shortest walk from `from` to `to` over ground that can be walked, not counting `from`, or null if there is none. */
export function findPath(from: Hex, to: Hex, map: HexMap = WORLD): Hex[] | null {
  if (hexEquals(from, to) || !walkable(to, map)) return null;
  const prev = new Map<string, Hex | null>([[hexKey(from), null]]);
  const queue: Hex[] = [from];
  for (let i = 0; i < queue.length && !prev.has(hexKey(to)); i++) {
    for (const n of neighbors(queue[i])) {
      const k = hexKey(n);
      if (prev.has(k) || !walkable(n, map)) continue;
      prev.set(k, queue[i]);
      queue.push(n);
    }
  }
  if (!prev.has(hexKey(to))) return null;
  const path: Hex[] = [];
  for (let h: Hex | null | undefined = to; h && !hexEquals(h, from); h = prev.get(hexKey(h))) path.unshift(h);
  return path;
}

/** The squad takes one step onto `h`. */
export function stepTo(s: OverworldState, h: Hex): OverworldState {
  return { ...s, at: h };
}

/** The squad's heroes, the leader first: what the one token on the map shows. */
export function squadOrder(s: OverworldState): KindId[] {
  const kinds = s.squad.map((m) => m.kind);
  return [...kinds.filter((k) => k === s.leader), ...kinds.filter((k) => k !== s.leader)];
}

/** Camp: the squad is back, everyone heals fully. */
export function returnToCamp(s: OverworldState): OverworldState {
  return { ...s, squad: s.squad.map((m) => ({ ...m, hp: m.maxHp })), at: WORLD.camp };
}

/**
 * The Mossback cannot be entered until the Brewer has joined the squad. Once the squad has been inside, it can go
 * back in without the Brewer, so a lone survivor can still finish the run.
 */
export function canEnterHill(s: OverworldState, beenInside = false): boolean {
  return beenInside || s.squad.some((m) => m.kind === 'brewer');
}
