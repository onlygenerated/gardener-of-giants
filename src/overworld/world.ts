import type { HeroGear } from '../fight/state';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import { ROADS, type WaypointId } from './map';

// The overland's state and rules, plain data with no drawing, so they can be tested without a browser.
// The squad is the heroes who are alive, one token standing on a waypoint (milestone 19). Heroes carry their wounds
// out of the Mossback and heal at camp. The state still names a leader: the one chosen at camp, who leads inside a
// corpse and strikes first in a fight.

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
  /** The waypoint the squad stands on. */
  at: WaypointId;
}

/** A fresh squad of these heroes at full health, standing at camp. The first one leads unless another is named. */
export function newOverworld(kinds: KindId[] = ['hunter'], leader: KindId = kinds[0]): OverworldState {
  return { leader: kinds.includes(leader) ? leader : kinds[0], squad: kinds.map((kind) => member({ kind })), at: 'camp' };
}

/** A new squad of full-health heroes at camp. */
export function withSquad(s: OverworldState, kinds: KindId[], leader: KindId): OverworldState {
  return withHeroes(s, kinds.map((kind) => ({ kind })), leader);
}

/** Like withSquad, for heroes that carry gear from camp. */
export function withHeroes(s: OverworldState, heroes: Hero[], leader: KindId): OverworldState {
  const kinds = heroes.map((h) => h.kind);
  return { ...s, squad: heroes.map(member), leader: kinds.includes(leader) ? leader : kinds[0], at: 'camp' };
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

/** Waypoints one road away. */
export function nextTo(id: WaypointId): WaypointId[] {
  return ROADS.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
}

/** The waypoints the squad passes on the way from `from` to `to`, by the fewest roads, not counting `from`. Empty when already there. */
export function route(from: WaypointId, to: WaypointId): WaypointId[] {
  if (from === to) return [];
  const prev = new Map<WaypointId, WaypointId | null>([[from, null]]);
  const queue: WaypointId[] = [from];
  for (let i = 0; i < queue.length && !prev.has(to); i++) {
    for (const n of nextTo(queue[i])) {
      if (prev.has(n)) continue;
      prev.set(n, queue[i]);
      queue.push(n);
    }
  }
  if (!prev.has(to)) return [];
  const path: WaypointId[] = [];
  for (let w: WaypointId | null | undefined = to; w && w !== from; w = prev.get(w)) path.unshift(w);
  return path;
}

/** The squad walks one road, onto `to`. */
export function walkTo(s: OverworldState, to: WaypointId): OverworldState {
  return { ...s, at: to };
}

/** The squad's heroes, the leader first: what the one token on the map shows. */
export function squadOrder(s: OverworldState): KindId[] {
  const kinds = s.squad.map((m) => m.kind);
  return [...kinds.filter((k) => k === s.leader), ...kinds.filter((k) => k !== s.leader)];
}

/** Camp: the squad is back, everyone heals fully. */
export function returnToCamp(s: OverworldState): OverworldState {
  return { ...s, squad: s.squad.map((m) => ({ ...m, hp: m.maxHp })), at: 'camp' };
}

/**
 * The Mossback cannot be entered until the Brewer has joined the squad. Once the squad has been inside, it can go
 * back in without the Brewer, so a lone survivor can still finish the run.
 */
export function canEnterHill(s: OverworldState, beenInside = false): boolean {
  return beenInside || s.squad.some((m) => m.kind === 'brewer');
}
