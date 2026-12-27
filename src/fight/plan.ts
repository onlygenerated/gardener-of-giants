import { DIRECTIONS, hexAdd, hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../hex/hex';
import { ACTIONS, FIGHT, type ActionId } from './rules';
import { unitSpotted, squadVision } from './sight';
import { canRetreatFrom, foesOf, terrainAt, unitById, walkable, type Action, type FightState, type Unit } from './state';

// Planning a hero's lane, with Sightline's ghost reservations (PR 169). Every hero has its own 60-tick lane.
// While planning, a hero plans around its allies' ghosts: a hex an ally is leaving is open from the tick the
// ally leaves, a hex an ally's plan ends on is claimed, and an ally with no plan yet is open ground, which is
// how a swap or a chain is started. Foes block where they stand now.

export function cost(type: ActionId): number {
  return ACTIONS[type].cost;
}

/** What a planned action takes on the clock: its base cost, plus the drag of any roots a move enters. */
export function actionCost(a: Action): number {
  return cost(a.type) + (a.drag ?? 0);
}

export function usedTicks(plan: Action[]): number {
  return plan.reduce((n, a) => n + actionCost(a), 0);
}

/** Extra ticks for entering these hexes: each root hex adds its drag. */
export function dragOf(s: FightState, entered: Hex[]): number {
  return entered.reduce((n, h) => n + (terrainAt(s.board, h)?.drag ?? 0), 0);
}

export function timeLeft(u: Unit): number {
  return FIGHT.roundTicks - usedTicks(u.plan);
}

/** A plan laid out on the clock. A plan action takes effect on its start tick; time after the last is Wait. */
export function schedule(plan: Action[]): { i: number; start: number; cost: number; action: Action }[] {
  let at = 0;
  return plan.map((action, i) => {
    const c = actionCost(action);
    const out = { i, start: at, cost: c, action };
    at += c;
    return out;
  });
}

/** Where the unit stands after its first `n` actions if every move lands (default: the whole plan). */
export function posAfter(u: Unit, n: number = u.plan.length): Hex {
  let p = u.hex;
  for (const a of u.plan.slice(0, n)) if (ACTIONS[a.type].effect === 'move' && a.by) p = hexAdd(p, a.by);
  return p;
}

/** The ghost: where the plan ends. */
export function ghostOf(u: Unit): Hex {
  return posAfter(u);
}

/** Every hex the plan moves through in order, starting where the unit stands. */
export function planPath(u: Unit): Hex[] {
  const out = [u.hex];
  let p = u.hex;
  for (const a of u.plan) {
    if (ACTIONS[a.type].effect !== 'move' || !a.by) continue;
    p = hexAdd(p, a.by);
    out.push(p);
  }
  return out;
}

/** The tick the unit's first move off its hex starts, or Infinity if it never leaves. */
export function leaveTick(u: Unit): number {
  for (const e of schedule(u.plan)) if (ACTIONS[e.action.type].effect === 'move') return e.start;
  return Infinity;
}

/** What hero `u` cannot enter with a move that starts at tick `at`. */
export function planBlocks(s: FightState, u: Unit, at: number): Hex[] {
  const out: Hex[] = [];
  for (const v of s.units) {
    if (!v.alive || v === u) continue;
    if (v.side !== u.side) {
      out.push(v.hex);
      continue;
    }
    if (!v.plan.length) continue;
    out.push(ghostOf(v));
    if (!(leaveTick(v) <= at)) out.push(v.hex);
  }
  return out;
}

export interface MoveOption {
  type: ActionId;
  by: Hex;
  to: Hex;
  /** Extra ticks for the roots it enters. */
  drag: number;
}

/**
 * Where a move of `type` takes a unit at `from`: straight along one of the six directions, exactly its reach.
 * It cannot end on or run through a blocked hex or terrain that blocks moving. `through` lists hexes it may
 * end on but not run through (allies with no plan yet, who may stay put).
 */
export function moveOptions(s: FightState, type: ActionId, from: Hex, blocked: Hex[], through: Hex[] = []): MoveOption[] {
  const reach = ACTIONS[type].reach ?? 1;
  const isBlocked = (h: Hex) => blocked.some((b) => hexEquals(b, h));
  const out: MoveOption[] = [];
  for (const d of DIRECTIONS) {
    let p = from;
    let ok = true;
    const entered: Hex[] = [];
    for (let k = 1; k <= reach && ok; k++) {
      p = hexAdd(p, d);
      entered.push(p);
      if (!walkable(s.board, p) || isBlocked(p)) ok = false;
      else if (k < reach && through.some((b) => hexEquals(b, p))) ok = false;
    }
    if (ok) out.push({ type, by: { q: d.q * reach, r: d.r * reach }, to: p, drag: dragOf(s, entered) });
  }
  return out;
}

/** Hexes open to the next move of this type added to hero `u`'s plan. A move whose roots would not fit the time left is not offered. */
export function legalMoves(s: FightState, u: Unit, type: ActionId): MoveOption[] {
  if (ACTIONS[type].effect !== 'move') return [];
  const left = timeLeft(u);
  // Turn order: one unit moves at a time, so everyone else simply stands in the way.
  if (s.turns) return moveOptions(s, type, posAfter(u), s.units.filter((v) => v.alive && v !== u).map((v) => v.hex)).filter((m) => cost(type) + m.drag <= left);
  const idle = s.units.filter((v) => v.alive && v !== u && v.side === u.side && !v.plan.length).map((v) => v.hex);
  return moveOptions(s, type, posAfter(u), planBlocks(s, u, usedTicks(u.plan)), idle).filter((m) => cost(type) + m.drag <= left);
}

/** Every move the hero can add next, Step and Dash together. */
export function allLegalMoves(s: FightState, u: Unit): MoveOption[] {
  const left = timeLeft(u);
  return u.kit
    .filter((t) => ACTIONS[t].effect === 'move' && cost(t) <= left)
    .flatMap((t) => legalMoves(s, u, t));
}

/** Foes the squad can see now: the only ones a hero can plan to shoot at. A creature hiding in vines is not one of them. */
export function visibleFoes(s: FightState, u: Unit): Unit[] {
  const seen = squadVision(s);
  return foesOf(s, u).filter((v) => unitSpotted(s, v, seen));
}

/** The foe a shot of this type would aim at: the chosen one if it is seen and in range, else the nearest seen foe in range. */
export function pickTarget(s: FightState, u: Unit, type: ActionId, chosen?: string | null): Unit | undefined {
  const range = ACTIONS[type].range ?? Infinity;
  const from = posAfter(u);
  const seen = visibleFoes(s, u).filter((v) => hexDistance(from, v.hex) <= range);
  const want = unitById(s, chosen);
  if (want && seen.includes(want)) return want;
  return seen.sort((a, b) => hexDistance(from, a.hex) - hexDistance(from, b.hex))[0];
}

/** How many of a limited action (such as bombs) the unit can still plan: its stock less what is already planned. Infinity if unlimited. */
export function stockLeft(u: Unit, type: ActionId): number {
  const have = u.stock[type];
  if (have === undefined) return Infinity;
  return have - u.plan.filter((a) => a.type === type).length;
}

/** Hexes a bomb of this type can be thrown at from where `u` will stand: on the board, in range, and seen. */
export function bombHexes(s: FightState, u: Unit, type: ActionId): Hex[] {
  const range = ACTIONS[type].range ?? 0;
  const from = posAfter(u);
  const seen = squadVision(s);
  return s.board.cells.map((c) => c.hex).filter((h) => hexDistance(from, h) <= range && seen.has(hexKey(h)));
}

/** Hexes next to where `u` will stand that hold vines it could cut, in sight and not already planned: the hexes a Cut can be aimed at. */
export function cutHexes(s: FightState, u: Unit, type: ActionId = 'cut'): Hex[] {
  const seen = squadVision(s);
  return neighbors(posAfter(u)).filter(
    (h) => !!terrainAt(s.board, h)?.cutInto && seen.has(hexKey(h)) && !u.plan.some((a) => a.type === type && a.at && hexEquals(a.at, h)),
  );
}

/** Living heroes a heal of this type could reach from where `u` will stand (itself included). */
export function healTargets(s: FightState, u: Unit, type: ActionId): Unit[] {
  const range = ACTIONS[type].range ?? 0;
  const from = posAfter(u);
  return s.units.filter((v) => v.alive && v.side === u.side && hexDistance(from, v.hex) <= range);
}

/**
 * The salve to use on someone. With two kinds left (economy sandbox) it is the weaker one, unless the stronger would
 * heal them at least 2 more. Undefined when none is left.
 */
export function salveFor(u: Unit, v: Unit): ActionId | undefined {
  const left = u.kit.filter((t) => ACTIONS[t].effect === 'heal' && stockLeft(u, t) > 0).sort((a, b) => (ACTIONS[a].heal ?? 0) - (ACTIONS[b].heal ?? 0));
  const heals = (t: ActionId) => Math.min(v.maxHp - v.hp, (ACTIONS[t].heal ?? 0) + (u.healBonus ?? 0));
  return left.reduce<ActionId | undefined>((best, t) => (best && heals(t) < heals(best) + 2 ? best : t), undefined);
}

/** Seen foes in range that this unit has not already planned to mark. */
function markable(s: FightState, u: Unit, type: ActionId): Unit[] {
  const range = ACTIONS[type].range ?? Infinity;
  return visibleFoes(s, u).filter((v) => hexDistance(posAfter(u), v.hex) <= range && !u.plan.some((a) => a.type === type && a.target === v.id));
}

/** Why hero `u` cannot add an action of this type now, or null when it can. */
export function whyNot(s: FightState, u: Unit, type: ActionId, target?: string | null, at?: Hex | null): string | null {
  if (s.phase !== 'plan') return 'The fight is over';
  if (!u.alive) return `${u.name} is down`;
  if (!u.kit.includes(type)) return 'Not in this kit';
  const def = ACTIONS[type];
  if (stockLeft(u, type) <= 0) return `None left`;
  const left = timeLeft(u);
  if (cost(type) > left) return `Needs ${cost(type)}, ${left} left`;
  if (def.effect === 'move') return legalMoves(s, u, type).length ? null : 'Nowhere to go';
  if (def.effect === 'shot' || def.effect === 'mark') {
    const want = unitById(s, target);
    if (want && want.alive && visibleFoes(s, u).includes(want)) {
      const n = hexDistance(posAfter(u), want.hex);
      if (n > (def.range ?? Infinity)) return `Out of range (${n} > ${def.range})`;
      if (def.effect === 'mark' && u.plan.some((a) => a.type === type && a.target === want.id)) return 'Already marked';
      return null;
    }
    const pick = pickTarget(s, u, type);
    if (!pick) return visibleFoes(s, u).length ? 'Out of range' : 'No foe in sight';
    if (def.effect === 'mark' && !markable(s, u, type).length) return 'Already marked';
    return null;
  }
  if (def.effect === 'lob') {
    if (!at) return bombHexes(s, u, type).length ? null : 'Nowhere to throw';
    if (!bombHexes(s, u, type).some((h) => hexEquals(h, at))) return 'Out of range';
    return null;
  }
  if (def.effect === 'heal') {
    const options = healTargets(s, u, type);
    if (!target) return options.length ? null : 'Nobody in reach';
    return options.some((v) => v.id === target) ? null : 'Out of reach';
  }
  if (def.effect === 'cut') {
    const options = cutHexes(s, u, type);
    if (!at) return options.length ? null : 'No vines in reach';
    return options.some((h) => hexEquals(h, at)) ? null : 'Out of reach';
  }
  if (def.effect === 'retreat') {
    if (u.plan.some((a) => a.type === type)) return 'Already planned';
    return canRetreatFrom(s, posAfter(u)) ? null : s.open ? 'Walk away instead' : 'Not at the edge';
  }
  return null;
}

let settling = false;

/** Adds an action to hero `u`'s plan if it fits. A shot without a target aims at the nearest seen foe in range. */
export function addAction(s: FightState, u: Unit, action: Action): boolean {
  if (!addOne(s, u, action)) return false;
  revalidateAllies(s, u);
  return true;
}

function addOne(s: FightState, u: Unit, action: Action): boolean {
  const def = ACTIONS[action.type];
  if (def.effect === 'move') {
    if (whyNot(s, u, action.type)) return false;
    const by = action.by;
    if (!by || !legalMoves(s, u, action.type).some((m) => hexEquals(m.by, by))) return false;
    const drag = legalMoves(s, u, action.type).find((m) => hexEquals(m.by, by))!.drag;
    u.plan.push(drag ? { type: action.type, by: { ...by }, drag } : { type: action.type, by: { ...by } });
    return true;
  }
  if (def.effect === 'shot' || def.effect === 'mark') {
    if (whyNot(s, u, action.type, action.target)) return false;
    // A mark goes on a foe that is not already marked in this plan, when there is a choice.
    let t = pickTarget(s, u, action.type, action.target);
    if (def.effect === 'mark' && t && u.plan.some((a) => a.type === action.type && a.target === t!.id)) t = markable(s, u, action.type)[0];
    if (!t) return false;
    u.plan.push({ type: action.type, target: t.id });
    return true;
  }
  if (def.effect === 'lob') {
    if (!action.at || whyNot(s, u, action.type, null, action.at)) return false;
    u.plan.push({ type: action.type, at: { ...action.at } });
    return true;
  }
  if (def.effect === 'cut') {
    if (!action.at || whyNot(s, u, action.type, null, action.at)) return false;
    u.plan.push({ type: action.type, at: { ...action.at } });
    return true;
  }
  if (def.effect === 'retreat') {
    if (whyNot(s, u, action.type)) return false;
    u.plan.push({ type: action.type });
    return true;
  }
  if (def.effect === 'heal') {
    if (whyNot(s, u, action.type, action.target)) return false;
    const t = action.target ? unitById(s, action.target) : healTargets(s, u, action.type).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (!t) return false;
    u.plan.push({ type: action.type, target: t.id });
    return true;
  }
  return false;
}

/** Drops action `i` and everything after it that no longer fits. */
export function removeAction(s: FightState, u: Unit, i: number): boolean {
  if (s.phase !== 'plan' || i < 0 || i >= u.plan.length) return false;
  const rest = u.plan.slice(i + 1);
  u.plan.length = i;
  for (const a of rest) if (!addOne(s, u, a)) break;
  revalidateAllies(s, u);
  return true;
}

export function undo(s: FightState, u: Unit): boolean {
  return removeAction(s, u, u.plan.length - 1);
}

export function clearPlan(s: FightState, u: Unit): boolean {
  if (s.phase !== 'plan') return false;
  u.plan = [];
  revalidateAllies(s, u);
  return true;
}

/**
 * After one hero's plan changes, an ally's plan may lean on a hex that is no longer free. Each such plan is
 * cut back to the last action that still fits. Repeats until nothing changes.
 */
function revalidateAllies(s: FightState, changed: Unit): void {
  if (settling) return;
  settling = true;
  try {
    for (let pass = 0; pass < s.units.length + 1; pass++) {
      let any = false;
      for (const v of s.units) {
        if (!v.alive || v === changed || v.side !== changed.side || !v.plan.length) continue;
        const old = v.plan;
        v.plan = [];
        for (const a of old) if (!addOne(s, v, a)) break;
        if (v.plan.length !== old.length) any = true;
      }
      if (!any) break;
    }
  } finally {
    settling = false;
  }
}
