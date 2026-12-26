import { cellAt, withTerrain, type Board } from '../board/board';
import { DIRECTIONS, directionAt, hexAdd, hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../hex/hex';
import { planFoes } from './ai';
import { schedule } from './plan';
import { ACTIONS, BURN, FIGHT, LIVING, UNIT_KINDS } from './rules';
import { angleBetween, castShot, updateExplored } from './sight';
import { canRetreatFrom, cloneFight, living, nearest, terrainAt, unitById, walkable, type Action, type FightState, type Unit } from './state';

// One round, Sightline's classic way. Every lane plays on one shared 60-tick clock. On each tick:
//   1. shots and wind-ups that start this tick lock their aim where the target stands now;
//   2. moves that start this tick resolve together (clashes, swaps and chains below);
//   3. shots land along their locked line, and strikes land on their marked hexes, against where units now stand;
//   4. damage is dealt all at once, so two units can fell each other on the same tick.
// The round stops early when a side is wiped out.

export interface MoveEvent {
  id: string;
  from: Hex;
  to: Hex;
  /** It tried to move and could not. */
  blocked: boolean;
  /** It met a foe heading for the same hex and stopped one hex short. */
  clash: boolean;
}

export interface ShotEvent {
  by: string;
  type: Action['type'];
  from: Hex;
  /** Radians, screen y down. */
  angle: number;
  /** How far the line runs, in hex sizes. */
  length: number;
  target: string;
  hit: string | null;
  damage: number;
  cover: boolean;
}

export interface StrikeEvent {
  by: string;
  type: Action['type'];
  hexes: Hex[];
  hits: { id: string; damage: number }[];
}

export interface MarkEvent {
  by: string;
  target: string;
  /** False when the foe had slipped out of range or was already down. */
  ok: boolean;
}

export interface HealEvent {
  by: string;
  target: string;
  /** Hit points actually restored. 0 if the hero was already whole or nobody was in reach. */
  amount: number;
  ok: boolean;
}

export interface WindupEvent {
  by: string;
  type: Action['type'];
  target: string;
  hexes: Hex[];
  /** What the strike will do to whoever stands there. */
  damage: number;
}

export interface CutEvent {
  by: string;
  at: Hex;
  /** False when the hero was not next to the vines any more (or they were already cut). */
  ok: boolean;
  /** Burned away by a torch, not cut. */
  burnt?: boolean;
}

export interface RetreatEvent {
  by: string;
  /** False when the hero was not on a board-edge hex when it started, or fell on that tick. */
  ok: boolean;
}

export interface SporeEvent {
  id: string;
  damage: number;
}

export interface BurnEvent {
  id: string;
  damage: number;
}

export interface Frame {
  tick: number;
  moves: MoveEvent[];
  shots: ShotEvent[];
  strikes: StrikeEvent[];
  windups: WindupEvent[];
  marks: MarkEvent[];
  heals: HealEvent[];
  cuts: CutEvent[];
  retreats: RetreatEvent[];
  /** Units that stood in a spore patch as the round ended. Only on the frame at the end of the round. */
  spores: SporeEvent[];
  /** Burning units as the round ended (milestone 12). Only on the frame at the end of the round. */
  burns: BurnEvent[];
  /** Units set alight on this tick, by an Ember spear hit or a torch. */
  lit: string[];
  /** Units slowed on this tick. */
  slowed?: string[];
  /** Units that fell on this tick. */
  fell: string[];
  /** Where everyone stands and how they are after this tick. */
  after: Record<string, { hex: Hex; hp: number; alive: boolean; burning?: boolean }>;
}

export interface RoundResult {
  frames: Frame[];
  /** The state after the round: plans cleared, foes planned for the next round, or the fight over. */
  state: FightState;
}

function snapshot(s: FightState): Frame['after'] {
  const out: Frame['after'] = {};
  for (const u of s.units) out[u.id] = { hex: { ...u.hex }, hp: u.hp, alive: u.alive, ...(u.burning ? { burning: true } : {}) };
  return out;
}

/** The hexes a wind-up marks, locked when it starts: an arc in front of the attacker, or a burst round the target. */
export function markHexes(s: FightState, from: Hex, at: Hex, shape: 'arc' | 'burst' | 'line'): Hex[] {
  if (shape === 'burst') return [at, ...neighbors(at)].filter((h) => terrainAt(s.board, h));
  const ang = angleBetween(from, at);
  const d0 = directionAt(ang);
  if (shape === 'line') {
    // Three hexes in a straight line toward the target, starting next to the attacker.
    const out: Hex[] = [];
    let p = from;
    for (let k = 0; k < 3; k++) {
      p = hexAdd(p, DIRECTIONS[d0]);
      if (terrainAt(s.board, p)) out.push(p);
    }
    return out;
  }
  // The three hexes in front of the attacker: the one toward the target and its two neighbors round the attacker.
  return [(d0 + 5) % 6, d0, (d0 + 1) % 6].map((d) => hexAdd(from, DIRECTIONS[d])).filter((h) => terrainAt(s.board, h));
}

interface Tentative {
  to: Hex;
  ok: boolean;
  clash: boolean;
  by: Hex;
}

/** Resolves every move that starts on this tick at once. */
function resolveMoves(s: FightState, movers: Map<string, Action>, out: MoveEvent[]): void {
  const tent = new Map<string, Tentative>();
  const alive = s.units.filter((u) => u.alive);
  for (const u of alive) {
    const a = movers.get(u.id);
    if (!a?.by) continue;
    const to = hexAdd(u.hex, a.by);
    const k = hexDistance({ q: 0, r: 0 }, a.by);
    let ok = walkable(s.board, to);
    // A move of more than one hex cannot run through anyone standing in the way, or through terrain.
    for (let j = 1; ok && j < k; j++) {
      const mid = { q: u.hex.q + (a.by.q / k) * j, r: u.hex.r + (a.by.r / k) * j };
      if (!walkable(s.board, mid) || alive.some((v) => v !== u && hexEquals(v.hex, mid))) ok = false;
    }
    tent.set(u.id, { to, ok, clash: false, by: a.by });
  }
  // Each pass judges everyone from the same snapshot. Two movers of one side aiming at one hex are both blocked.
  // A hero and a foe aiming at one hex both stop one hex short on their own path. Allies may swap, or follow
  // one another into a hex being left, since end positions are judged together. A hero and a foe cannot trade places.
  const fought = new Set<string>();
  const shortOf = (u: Unit, t: Tentative): Hex | null => {
    const k = hexDistance({ q: 0, r: 0 }, t.by);
    if (k < 2) return null;
    return { q: u.hex.q + (t.by.q / k) * (k - 1), r: u.hex.r + (t.by.r / k) * (k - 1) };
  };
  for (let pass = 0; pass < alive.length * 2 + 2; pass++) {
    const fail: string[] = [];
    const head: string[] = [];
    for (const u of alive) {
      const t = tent.get(u.id);
      if (!t?.ok) continue;
      let verdict: 'fail' | 'head' | null = null;
      for (const o of alive) {
        if (o === u || verdict === 'fail') continue;
        const ot = tent.get(o.id);
        const moving = !!ot?.ok;
        const oEnd = moving ? ot!.to : o.hex;
        const foes = o.side !== u.side;
        if (hexEquals(t.to, oEnd)) verdict = foes && moving && !fought.has(u.id) ? (verdict ?? 'head') : 'fail';
        else if (hexEquals(t.to, o.hex) && moving && hexEquals(ot!.to, u.hex) && foes) verdict = 'fail';
      }
      if (verdict === 'fail') fail.push(u.id);
      else if (verdict === 'head') head.push(u.id);
    }
    if (!fail.length && !head.length) break;
    for (const id of fail) tent.get(id)!.ok = false;
    for (const id of head) {
      const u = unitById(s, id)!;
      const t = tent.get(id)!;
      fought.add(id);
      const sh = shortOf(u, t);
      if (sh) t.to = sh;
      else t.ok = false;
      t.clash = true;
    }
  }
  // Final guard: no two units ever end on one hex. A mover that would is stopped where it started.
  for (let g = 0; g < alive.length + 1; g++) {
    const seen = new Map<string, Unit>();
    let bad: Unit | null = null;
    for (const u of alive) {
      const t = tent.get(u.id);
      const key = hexKey(t?.ok ? t.to : u.hex);
      const there = seen.get(key);
      if (there) {
        bad = t?.ok ? u : tent.get(there.id)?.ok ? there : null;
        if (bad) break;
      } else seen.set(key, u);
    }
    if (!bad) break;
    const bt = tent.get(bad.id)!;
    bt.ok = false;
    bt.clash = true;
  }
  for (const u of alive) {
    const t = tent.get(u.id);
    if (!t) continue;
    const from = { ...u.hex };
    if (t.ok) u.hex = { ...t.to };
    out.push({ id: u.id, from, to: { ...u.hex }, blocked: !t.ok, clash: t.clash });
  }
}

/**
 * Damage one hit does to `unit`, from `base`. In order: cover halves a ranged hit (rounded up); armor takes
 * its share off, to a least of 1; a swarm hit does more while a packmate stands next to the victim; and the
 * Hunter's mark adds its bonus to any hero hit. The squad leader's first hit of the fight adds its first-strike bonus.
 */
export function hitDamage(s: FightState, source: Unit, unit: Unit, base: number, ranged: boolean): { damage: number; cover: boolean } {
  const cover = ranged && !!terrainAt(s.board, unit.hex)?.cover && hexDistance(source.hex, unit.hex) > 1;
  let damage = cover ? Math.ceil(base * FIGHT.coverFactor) : base;
  if (unit.armor) damage = Math.max(1, damage - unit.armor);
  const swarm = UNIT_KINDS[source.kind].swarm ?? 0;
  if (swarm && s.units.some((v) => v.alive && v !== source && v.kind === source.kind && hexDistance(v.hex, unit.hex) === 1)) damage += swarm;
  if (unit.marked && source.side === 'hero') damage += (ACTIONS.mark.bonus ?? 0) + markExtra(s);
  if (source.firstStrike) damage += source.firstStrike;
  return { damage, cover };
}

/** What a living Tracker adds to the mark (milestone 12). */
export function markExtra(s: FightState): number {
  return Math.max(0, ...s.units.filter((u) => u.alive && u.side === 'hero').map((u) => u.markBonus ?? 0));
}

/** Damage a shot does to `unit`. A hero's level-up path (milestone 12) or its weapon can add to every shot, and so can a sandbox giant's danger for its creatures. */
export function shotDamage(s: FightState, shooter: Unit, unit: Unit, base: number): { damage: number; cover: boolean } {
  const hit = hitDamage(s, shooter, unit, base + (shooter.shotBonus ?? 0), true);
  return { ...hit, damage: weakened(shooter, hit.damage) };
}

/** A blow or shot from a hungry hero does less, though never nothing. */
const weakened = (by: Unit, damage: number): number => (by.weak ? Math.max(1, damage - by.weak) : damage);

/** A curtain of vines: the hex and every one that hangs together with it. Empty when there are none at `at`. */
export function vinesFrom(board: Board, at: Hex): Hex[] {
  if (!terrainAt(board, at)?.cutInto) return [];
  const out = [{ ...at }];
  const seen = new Set([hexKey(at)]);
  for (const h of out) {
    for (const n of neighbors(h)) {
      if (seen.has(hexKey(n)) || !terrainAt(board, n)?.cutInto) continue;
      seen.add(hexKey(n));
      out.push(n);
    }
  }
  return out;
}

/**
 * Plays every action in `starting` that starts on one tick, on `next` (changed in place): locks, moves, cuts, heals,
 * then shots, bombs and strikes, then damage all at once, then deaths and bursts, then retreats. The round system calls it
 * once a tick with every lane's action; the turn-order system calls it once a turn with the acting unit's one action.
 * `out` is true when a retreat pulled the squad out.
 */
export function playTick(next: FightState, starting: Map<string, Action>, tick: number): { frame: Frame; out: boolean } {
  const frame: Frame = { tick, moves: [], shots: [], strikes: [], windups: [], marks: [], heals: [], cuts: [], retreats: [], spores: [], burns: [], lit: [], fell: [], after: {} };
  const aim = new Map<string, { angle: number; target: string }>();

  // 0. Limited actions (the Brewer's bombs and salves) are used up as they start.
  for (const [id, a] of starting) {
    const u = unitById(next, id)!;
    if (u.stock[a.type] !== undefined) u.stock[a.type] = Math.max(0, (u.stock[a.type] ?? 0) - 1);
  }

  // 1. Locks, before anyone moves. Aim locks where the target stands. A wind-up marks its hexes. The Hunter's
  //    mark lands on its foe, so hits on this same tick already count. A salve picks the hero it reaches.
  const healLock = new Map<string, Unit | null>();
  for (const [id, a] of starting) {
    const u = unitById(next, id)!;
    const def = ACTIONS[a.type];
    if (def.effect === 'heal') {
      const want = unitById(next, a.target);
      const ok = !!want && want.alive && want.side === u.side && hexDistance(u.hex, want.hex) <= (def.range ?? 0);
      healLock.set(id, ok ? want! : null);
      if (!ok) frame.heals.push({ by: id, target: a.target ?? '', amount: 0, ok: false });
      continue;
    }
    if (def.effect === 'mark') {
      const want = unitById(next, a.target);
      const ok = !!want && want.alive && want.side !== u.side && hexDistance(u.hex, want.hex) <= (def.range ?? 0);
      if (ok) want!.marked = true;
      frame.marks.push({ by: id, target: a.target ?? '', ok });
      continue;
    }
    if (def.effect !== 'shot' && def.effect !== 'windup') continue;
    const want = unitById(next, a.target);
    const target = want?.alive && want.side !== u.side ? want : nearest(u.hex, living(next).filter((v) => v.side !== u.side));
    if (!target) continue;
    if (def.effect === 'shot') aim.set(id, { angle: angleBetween(u.hex, target.hex), target: target.id });
    else {
      const hexes = markHexes(next, u.hex, target.hex, def.shape ?? 'arc');
      const strike = def.strike!;
      const damage = weakened(u, (ACTIONS[strike].damage ?? 0) + (u.shotBonus ?? 0));
      u.pending = { strike, hexes, damage };
      frame.windups.push({ by: id, type: a.type, target: target.id, hexes, damage });
    }
  }

  // 2. Moves.
  const movers = new Map([...starting].filter(([, a]) => ACTIONS[a.type].effect === 'move'));
  if (movers.size) resolveMoves(next, movers, frame.moves);

  // 2b. Cuts: a hero next to vines hacks them down, so shots landing on this tick already see through.
  for (const [id, a] of starting) {
    if (ACTIONS[a.type].effect !== 'cut' || !a.at) continue;
    const u = unitById(next, id)!;
    const into = terrainAt(next.board, a.at)?.cutInto;
    const ok = !!into && hexDistance(u.hex, a.at) === 1;
    if (ok) next.board = withTerrain(next.board, a.at, into!);
    frame.cuts.push({ by: id, at: { ...a.at }, ok });
  }

  // 3. Salves heal first (and the orchid feeds from its roots), then shots, bombs and strikes land against where units stand now.
  for (const [id, who] of healLock) {
    if (!who) continue;
    const def = ACTIONS[starting.get(id)!.type];
    const amount = Math.min((def.heal ?? 0) + (unitById(next, id)?.healBonus ?? 0), who.maxHp - who.hp);
    who.hp += amount;
    frame.heals.push({ by: id, target: who.id, amount, ok: true });
  }
  for (const [id, a] of starting) {
    if (ACTIONS[a.type].effect !== 'feed') continue;
    const u = unitById(next, id)!;
    const roots = next.units.filter((v) => v.alive && UNIT_KINDS[v.kind].partOf === u.kind).length;
    const amount = Math.min((ACTIONS[a.type].heal ?? 0) * roots, u.maxHp - u.hp);
    u.hp += amount;
    frame.heals.push({ by: id, target: id, amount, ok: roots > 0 });
  }
  const dealt: { unit: Unit; damage: number; ignite?: boolean; /** Lit whatever it is made of. */ inFlames?: boolean; slow?: number }[] = [];
  for (const [id, a] of starting) {
    const u = unitById(next, id)!;
    const def = ACTIONS[a.type];
    if (def.effect === 'shot') {
      const lock = aim.get(id);
      if (!lock) continue;
      const { hit, length } = castShot(next, u, lock.angle, def.range ?? 99);
      const ev: ShotEvent = { by: id, type: a.type, from: { ...u.hex }, angle: lock.angle, length, target: lock.target, hit: null, damage: 0, cover: false };
      if (hit) {
        const d = shotDamage(next, u, hit.unit, (def.damage ?? 0) + (def.melee ? 0 : (u.aimBonus ?? 0)));
        ev.hit = hit.unit.id;
        ev.damage = d.damage;
        ev.cover = d.cover;
        dealt.push({ unit: hit.unit, damage: d.damage, ignite: u.ignites });
        u.firstStrike = 0;
        if (def.splash) {
          const near = next.units.filter((v) => v.alive && v !== hit.unit && v.side !== u.side && hexDistance(v.hex, hit.unit.hex) === 1);
          const splash = weakened(u, def.splash);
          for (const v of near) dealt.push({ unit: v, damage: splash });
          if (near.length) frame.strikes.push({ by: id, type: a.type, hexes: near.map((v) => ({ ...v.hex })), hits: near.map((v) => ({ id: v.id, damage: splash })) });
        }
      }
      frame.shots.push(ev);
    } else if (def.effect === 'lob') {
      if (!a.at) continue;
      const vines = def.burns ? vinesFrom(next.board, a.at) : [];
      const hexes = def.burns ? (vines.length ? vines : [a.at]) : (def.radius ?? 1) > 1 ? next.board.cells.map((c) => c.hex).filter((h) => hexDistance(h, a.at!) <= def.radius!) : [a.at, ...neighbors(a.at)].filter((h) => terrainAt(next.board, h));
      for (const h of vines) {
        next.board = withTerrain(next.board, h, terrainAt(next.board, h)!.cutInto!);
        frame.cuts.push({ by: id, at: { ...h }, ok: true, burnt: true });
      }
      const ev: StrikeEvent = { by: id, type: a.type, hexes, hits: [] };
      for (const v of next.units) {
        if (!v.alive || v.side === u.side || !hexes.some((h) => hexEquals(h, v.hex))) continue;
        const d = hitDamage(next, u, v, def.damage ?? 0, false);
        dealt.push({ unit: v, damage: d.damage, ignite: def.burns, inFlames: vines.length > 0, slow: def.slows && def.slows + (u.slowBonus ?? 0) });
        ev.hits.push({ id: v.id, damage: d.damage });
      }
      if (ev.hits.length) u.firstStrike = 0;
      frame.strikes.push(ev);
    } else if (def.effect === 'strike') {
      const p = u.pending;
      u.pending = null;
      if (!p) continue;
      const ev: StrikeEvent = { by: id, type: a.type, hexes: p.hexes, hits: [] };
      for (const v of next.units) {
        if (!v.alive || v.side === u.side || !p.hexes.some((h) => hexEquals(h, v.hex))) continue;
        dealt.push({ unit: v, damage: p.damage });
        ev.hits.push({ id: v.id, damage: p.damage });
      }
      frame.strikes.push(ev);
    }
  }

  // 4. Damage all at once. What dies may burst: a puffcap hurts every hero on its hex or next to it.
  for (const d of dealt) d.unit.hp = Math.max(0, d.unit.hp - d.damage);
  // An Ember spear hit sets a moss or fungus creature alight (it burns as each round ends).
  for (const d of dealt) {
    if (d.slow && d.unit.hp > 0) {
      d.unit.slowed = d.slow;
      (frame.slowed ??= []).push(d.unit.id);
    }
    if (d.ignite && d.unit.hp > 0 && (d.inFlames || UNIT_KINDS[d.unit.kind].flammable)) {
      d.unit.burning = BURN.rounds;
      if (!frame.lit.includes(d.unit.id)) frame.lit.push(d.unit.id);
    }
  }
  const fallen: Unit[] = [];
  for (const u of next.units) {
    if (u.alive && u.hp <= 0) {
      u.alive = false;
      u.pending = null;
      frame.fell.push(u.id);
      fallen.push(u);
    }
  }
  // A creature's parts wither with it: the orchid's feeding roots fall the moment the orchid does.
  for (const u of fallen) {
    for (const v of next.units) {
      if (v.alive && UNIT_KINDS[v.kind].partOf === u.kind) {
        v.alive = false;
        v.pending = null;
        frame.fell.push(v.id);
      }
    }
  }
  for (const u of fallen) {
    const burst = UNIT_KINDS[u.kind].onDeath;
    if (!burst) continue;
    const hexes = [u.hex, ...neighbors(u.hex)].filter((h) => terrainAt(next.board, h));
    const ev: StrikeEvent = { by: u.id, type: burst, hexes, hits: [] };
    for (const v of next.units) {
      if (!v.alive || v.side === u.side || !hexes.some((h) => hexEquals(h, v.hex))) continue;
      const damage = ACTIONS[burst].damage ?? 0;
      v.hp = Math.max(0, v.hp - damage);
      ev.hits.push({ id: v.id, damage });
      if (v.hp <= 0) {
        v.alive = false;
        v.pending = null;
        frame.fell.push(v.id);
      }
    }
    frame.strikes.push(ev);
  }
  // 5. Retreat: a hero still standing on a board-edge hex pulls the whole squad out, unless the fight ended on this tick.
  let out = false;
  for (const [id, a] of starting) {
    if (ACTIONS[a.type].effect !== 'retreat') continue;
    const u = unitById(next, id)!;
    const ok = u.alive && canRetreatFrom(next, u.hex);
    frame.retreats.push({ by: id, ok });
    if (ok) out = true;
  }
  frame.after = snapshot(next);
  return { frame, out };
}

/** The end of a round: anyone still standing in a spore patch breathes it in, and burning creatures burn. Null if nothing happened. */
export function roundEnd(next: FightState, tick: number = FIGHT.roundTicks): Frame | null {
  const end: Frame = { tick, moves: [], shots: [], strikes: [], windups: [], marks: [], heals: [], cuts: [], retreats: [], spores: [], burns: [], lit: [], fell: [], after: {} };
  for (const u of next.units) {
    const ground = cellAt(next.board, u.hex)?.terrain;
    // In the open dungeon a spore vent stings on the step in instead (src/corpse/dungeon.ts); pollen still hurts here.
    const damage = u.alive && !UNIT_KINDS[u.kind].sporeproof && !(next.open && ground === 'spores') ? terrainAt(next.board, u.hex)?.hurts ?? 0 : 0;
    if (!damage) continue;
    u.hp = Math.max(0, u.hp - damage);
    end.spores.push({ id: u.id, damage });
    if (u.hp <= 0) {
      u.alive = false;
      u.pending = null;
      end.fell.push(u.id);
    }
  }
  for (const u of next.units) if (u.slowed) u.slowed -= 1;
  // Burning creatures take fire damage as the round ends, for BURN.rounds rounds.
  for (const u of next.units) {
    if (!u.alive || !u.burning) continue;
    u.hp = Math.max(0, u.hp - BURN.damage);
    u.burning -= 1;
    end.burns.push({ id: u.id, damage: BURN.damage });
    if (u.hp <= 0) {
      u.alive = false;
      u.pending = null;
      u.burning = 0;
      end.fell.push(u.id);
    }
  }
  // A creature that fell to the fire takes its parts with it, as in a fight.
  for (const u of next.units) {
    if (u.alive || !end.fell.includes(u.id)) continue;
    for (const v of next.units) {
      if (v.alive && UNIT_KINDS[v.kind].partOf === u.kind) {
        v.alive = false;
        v.pending = null;
        end.fell.push(v.id);
      }
    }
  }
  if (!end.spores.length && !end.burns.length) return null;
  end.after = snapshot(next);
  return end;
}

/** Who struck, wound up or moved in a frame: a creature that hides is given away by it. */
export function noteExposure(frame: Frame, attacked: Set<string>, moved: Set<string>): void {
  for (const e of frame.shots) attacked.add(e.by);
  for (const e of frame.strikes) attacked.add(e.by);
  for (const e of frame.windups) attacked.add(e.by);
  for (const e of frame.moves) if (!e.blocked && !hexEquals(e.from, e.to)) moved.add(e.id);
}

/** Plays the round from the plans in `s`. Pure: `s` is not changed. */
export function resolveRound(s: FightState): RoundResult {
  const next = cloneFight(s);
  const frames: Frame[] = [];
  const sched = new Map(next.units.map((u) => [u.id, schedule(u.plan)]));
  /** Everyone who struck or wound up this round: a creature that hides is given away by it. */
  const attacked = new Set<string>();
  /** Everyone who moved this round: that gives away a creature that stalks (the moss lynx). */
  const moved = new Set<string>();
  let retreated = false;

  for (let tick = 0; tick < FIGHT.roundTicks; tick++) {
    const starting = new Map<string, Action>();
    for (const u of next.units) {
      if (!u.alive) continue;
      const e = sched.get(u.id)!.find((x) => x.start === tick);
      if (e) starting.set(u.id, e.action);
    }
    if (!starting.size) continue;
    const { frame, out } = playTick(next, starting, tick);
    noteExposure(frame, attacked, moved);
    frames.push(frame);
    if (!living(next, 'hero').length || !living(next, 'foe').length) break;
    if (out) {
      retreated = true;
      break;
    }
  }

  // The round is over. Anyone still standing in a spore patch breathes it in, friend and foe alike.
  if (!retreated && living(next, 'hero').length && living(next, 'foe').length) {
    const end = roundEnd(next);
    if (end) frames.push(end);
  }

  finishRound(next, attacked, moved, retreated);
  return { frames, state: next };
}

/** Clears the plans, checks for the end, and lets the foes plan the next round. */
function finishRound(s: FightState, attacked: Set<string>, moved: Set<string>, retreated: boolean): void {
  for (const u of s.units) {
    u.plan = [];
    u.marked = false;
    u.exposed = attacked.has(u.id) || (!!UNIT_KINDS[u.kind].movesGiveAway && moved.has(u.id));
  }
  updateExplored(s);
  if (!living(s, 'hero').length) s.phase = 'lost';
  else if (!living(s, 'foe').length) s.phase = 'won';
  else if (retreated) s.phase = 'retreated';
  else if (s.round >= FIGHT.maxRounds) s.phase = 'draw';
  else {
    s.round += 1;
    driftPollen(s);
    planFoes(s);
  }
}

/**
 * Pollen clouds drift (milestone 10): each moves `LIVING.pollenDrift` hexes along the wind, and one that would leave the
 * beating floor (off the board, or into a wall or doorway inside a corpse) comes back in on the far side of its row. The old hex goes back to beating floor, and a cloud never settles on a hex
 * that is not beating floor or already holds a cloud. Runs as a round ends, so the clouds the squad sees when it plans are
 * the clouds that hurt at the end of that round.
 */
export function driftPollen(s: FightState): void {
  if (!s.wind) return;
  const clouds = s.board.cells.filter((c) => c.terrain === 'pollen').map((c) => c.hex);
  if (!clouds.length) return;
  const wind = s.wind;
  const back = { q: -wind.q, r: -wind.r };
  const floor = (h: Hex) => {
    const t = cellAt(s.board, h)?.terrain;
    return t === 'heartFloor' || t === 'pollen';
  };
  const targets = clouds.map((h) => {
    let p = h;
    for (let k = 0; k < LIVING.pollenDrift; k++) {
      const n = hexAdd(p, wind);
      if (floor(n)) p = n;
      else {
        p = h;
        while (floor(hexAdd(p, back))) p = hexAdd(p, back);
        break;
      }
    }
    return p;
  });
  let board = s.board;
  for (const h of clouds) board = withTerrain(board, h, 'heartFloor');
  for (const h of targets) if (cellAt(board, h)?.terrain === 'heartFloor') board = withTerrain(board, h, 'pollen');
  s.board = board;
}

/** The hexes pollen will drift onto at the end of this round, for showing the squad where it is heading. */
export function pollenNext(s: FightState): Hex[] {
  if (!s.wind) return [];
  const probe = { ...s, board: s.board };
  driftPollen(probe);
  return probe.board.cells.filter((c) => c.terrain === 'pollen' && cellAt(s.board, c.hex)?.terrain !== 'pollen').map((c) => c.hex);
}
