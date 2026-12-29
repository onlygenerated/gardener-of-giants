import { hexDistance, hexKey, type Hex } from '../hex/hex';
import { isMarked } from './ai';
import { distanceField } from './paths';
import { addAction, allLegalMoves, bombHexes, clearPlan, healTargets, pickTarget, posAfter, salveFor, stockLeft, timeLeft, visibleFoes, whyNot, type MoveOption } from './plan';
import { ACTIONS, AUTO, UNIT_KINDS, type ActionId } from './rules';
import { foesOf, living, nearest, retreatHexes, terrainAt, unitById, type FightState, type Unit } from './state';
import { angleBetween, castShot } from './sight';

// The plan the heroes make for themselves in an automatic fight (milestone 9). Each hero steps off marked
// hexes, then uses its kit the obvious way: the Brewer salves a hurt ally and bombs the thickest knot of foes,
// the Hunter marks the strongest foe in reach, and everyone shoots, the marked foe first, with the biggest hit
// that fits. With nothing in reach a hero walks toward the nearest foe.
//
// The stance changes how heroes carry themselves:
// - aggressive: walk up to the foes, salve only when an ally is well hurt;
// - careful: keep some space, stepping back from foes that get close and never walking up to one, and salve sooner.
// On top of the stance the player can pull one hero back (it keeps clear of the fight and only heals) or call a
// retreat (every hero heads for the board edge and the first to reach it pulls the squad out).
// In the open dungeon (milestone 17) the player can also give a hero a focus (it goes for that one foe only) or have it
// hold its ground (it steps only to dodge a strike). Since milestone 18 one hero can play a stance of its own.

export type Stance = 'aggressive' | 'careful';

export interface AutoOptions {
  stance?: Stance;
  /** Hero ids the player pulled back: they keep clear of the foes and only heal. */
  heldBack?: string[];
  /** Everyone heads for the board edge and retreats from it. */
  retreat?: boolean;
  /**
   * Foes the player told heroes to go for (milestone 17): hero id to foe id. While the foe is seen, the hero marks, bombs
   * and shoots only that one, and walks toward it when it is out of reach.
   */
  focus?: Record<string, string>;
  /** Hero ids that stand their ground (sent to a spot, milestone 17): they step only to get off a hex marked for a strike. */
  hold?: string[];
  /** A stance for one hero, over the squad's (a companion hanging back plays careful, milestone 18): hero id to stance. */
  stances?: Record<string, Stance>;
}

export const STANCES: { id: Stance; name: string; note: string }[] = [
  { id: 'aggressive', name: 'Aggressive', note: 'Close in on the foes and use the whole kit.' },
  { id: 'careful', name: 'Careful', note: 'Keep some space from the foes, step back when they close in, and heal sooner.' },
];

/** A creature that lives off parts of its own (the orchid and its feeding roots), while one of those the squad knows of lives. */
export function fedBy(s: FightState, whole: Unit, known: (part: Unit) => boolean): Unit[] {
  return s.units.filter((v) => v.alive && UNIT_KINDS[v.kind].partOf === whole.kind && known(v));
}

/** Whether a shot from `from` at a feeding root gets there: one with the orchid in its line strikes the orchid instead. */
export function clearShot(s: FightState, u: Unit, from: Hex, target: Unit, type: ActionId): boolean {
  const whole = UNIT_KINDS[target.kind].partOf;
  return !whole || castShot(s, { ...u, hex: from }, angleBetween(from, target.hex), ACTIONS[type].range ?? Infinity).hit?.unit.kind !== whole;
}

/** The orchid's feeding roots the squad can see: while one lives, shooting the orchid only feeds it. */
function seenRoots(s: FightState, u: Unit): Unit[] {
  return visibleFoes(s, u).filter((v) => !!UNIT_KINDS[v.kind].partOf);
}

function markedByAnyone(s: FightState): string | undefined {
  for (const u of living(s, 'hero')) for (const a of u.plan) if (ACTIONS[a.type].effect === 'mark') return a.target;
  // A mark already on a foe counts too (in turn order a mark outlives the turn that made it).
  return living(s, 'foe').find((v) => v.marked)?.id;
}

function foeDistance(s: FightState, u: Unit, h: Hex): number {
  const foes = foesOf(s, u);
  return foes.length ? Math.min(...foes.map((f) => hexDistance(h, f.hex))) : Infinity;
}

/** A hex a hero would rather not end on: marked for a strike, or ground that hurts. */
function bad(s: FightState, h: Hex): boolean {
  return isMarked(s, h) || (terrainAt(s.board, h)?.hurts ?? 0) > 0;
}

function addMove(s: FightState, u: Unit, m: MoveOption): boolean {
  return addAction(s, u, { type: m.type, by: m.by });
}

/** Gets off a hex marked for a strike: a step if one is clear, else a dash (a burst marks the hexes round its target too). */
function dodge(s: FightState, u: Unit): void {
  if (!isMarked(s, u.hex)) return;
  const safe = allLegalMoves(s, u)
    .filter((m) => !isMarked(s, m.to) && !bad(s, m.to))
    .sort((a, b) => ACTIONS[a.type].cost - ACTIONS[b.type].cost)[0];
  if (safe) addMove(s, u, safe);
}

function salveIfHurt(s: FightState, u: Unit, missing: number): void {
  if (!salveFor(u, u)) return;
  const hurt = healTargets(s, u, 'salve')
    .filter((v) => v.maxHp - v.hp >= missing)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  if (hurt) addAction(s, u, { type: salveFor(u, hurt)!, target: hurt.id });
}

/** The move that puts the most hexes between this hero and the foes, if any is better than staying. Keeps off bad ground. */
function stepAway(s: FightState, u: Unit): boolean {
  const here = foeDistance(s, u, posAfter(u));
  const best = allLegalMoves(s, u)
    .filter((m) => !bad(s, m.to))
    .map((m) => ({ m, d: foeDistance(s, u, m.to) }))
    .filter((o) => o.d > here)
    .sort((a, b) => b.d - a.d || ACTIONS[a.m.type].cost - ACTIONS[b.m.type].cost)[0];
  return !!best && addMove(s, u, best.m);
}

function planStrikes(s: FightState, u: Unit, focus?: Unit): void {
  const has = (t: ActionId) => u.kit.includes(t) && stockLeft(u, t) > 0;

  // A mark is only worth its time when a shot follows it in the same lane.
  const shotCosts = u.kit.filter((t) => ACTIONS[t].effect === 'shot').map((t) => ACTIONS[t].cost);
  const markFits = timeLeft(u) >= ACTIONS.mark.cost + Math.min(...shotCosts, Infinity);
  const inMarkReach = (v: Unit) => hexDistance(posAfter(u), v.hex) <= (ACTIONS.mark.range ?? 0);
  if (has('mark') && markFits && focus) {
    // A hero told to go for one foe marks that one, unless it is marked already.
    if (!focus.marked && markedByAnyone(s) !== focus.id && !UNIT_KINDS[focus.kind].partOf && inMarkReach(focus)) addAction(s, u, { type: 'mark', target: focus.id });
  } else if (has('mark') && markFits && !markedByAnyone(s)) {
    const strongest = visibleFoes(s, u)
      .filter((v) => !UNIT_KINDS[v.kind].partOf)
      .filter(inMarkReach)
      .sort((a, b) => b.hp - a.hp)[0];
    if (strongest) addAction(s, u, { type: 'mark', target: strongest.id });
  }

  if (has('bomb')) {
    let best: { at: Hex; hits: number } | null = null;
    for (const h of bombHexes(s, u, 'bomb')) {
      // With a focus, only a throw that catches that foe.
      if (focus && hexDistance(focus.hex, h) > 1) continue;
      const hits = foesOf(s, u).filter((f) => hexDistance(f.hex, h) <= 1).length;
      if (hits && (!best || hits > best.hits)) best = { at: h, hits };
    }
    if (best) addAction(s, u, { type: 'bomb', at: best.at });
  }
}

/** The step that gets `u` closest to `goal` by walking, within the stance's rules, if it gets any closer. */
function stepTowardFoe(s: FightState, u: Unit, goal: Unit, stance: Stance): boolean {
  const field = distanceField(s, goal.hex);
  const here = field.get(hexKey(posAfter(u))) ?? 99;
  const step = allLegalMoves(s, u)
    .filter((m) => m.type === 'step' && !isMarked(s, m.to) && (stance === 'aggressive' || (!bad(s, m.to) && foeDistance(s, u, m.to) > AUTO.carefulSpace)))
    .sort((a, b) => (field.get(hexKey(a.to)) ?? 99) - (field.get(hexKey(b.to)) ?? 99))[0];
  if (!step || (field.get(hexKey(step.to)) ?? 99) >= here || hexDistance(step.to, goal.hex) < 1) return false;
  return addMove(s, u, step);
}

/** Shots at one foe the player picked, walking toward it while no shot reaches it (unless the hero holds its ground). */
function planFocusShots(s: FightState, u: Unit, focus: Unit, stance: Stance, hold: boolean): void {
  const shots = u.kit.filter((t) => ACTIONS[t].effect === 'shot').sort((a, b) => (ACTIONS[b].damage ?? 0) - (ACTIONS[a].damage ?? 0));
  for (let guard = 0; guard < 6 && focus.alive; guard++) {
    const fired = shots.some((type) => pickTarget(s, u, type, focus.id)?.id === focus.id && !whyNot(s, u, type, focus.id) && addAction(s, u, { type, target: focus.id }));
    if (fired) continue;
    if (hold || !stepTowardFoe(s, u, focus, stance)) break;
  }
}

function planShots(s: FightState, u: Unit, stance: Stance, hold = false): void {
  const shots = u.kit.filter((t) => ACTIONS[t].effect === 'shot').sort((a, b) => (ACTIONS[b].damage ?? 0) - (ACTIONS[a].damage ?? 0));
  for (let guard = 0; guard < 6; guard++) {
    const roots = seenRoots(s, u);
    // Feeding roots first: the nearest one is the focus while any lives, and a hero out of reach of every root walks to one.
    const focus = roots.length ? nearest(posAfter(u), roots)?.id : markedByAnyone(s);
    let fired = false;
    // With roots about, one with a clear line to it goes before the one in focus: a shot through the orchid hits the orchid.
    const aims = roots.length ? [focus, ...roots.map((r) => r.id).filter((id) => id !== focus)] : [focus];
    for (const clear of roots.length ? [true, false] : [false]) {
      for (const type of shots) {
        for (const aim of aims) {
          const target = pickTarget(s, u, type, aim);
          if (roots.length && target && (!roots.includes(target) || (clear && !clearShot(s, u, posAfter(u), target, type)))) continue;
          if (target && !whyNot(s, u, type, target.id) && addAction(s, u, { type, target: target.id })) {
            fired = true;
            break;
          }
        }
        if (fired) break;
      }
      if (fired) break;
    }
    if (fired) continue;
    if (!roots.length && shots.some((t) => pickTarget(s, u, t))) break;
    if (roots.length && shots.some((t) => { const p = pickTarget(s, u, t, focus); return !!p && roots.includes(p); })) break;
    if (hold) break;
    // Nobody in reach: step toward the nearest foe (a feeding root first), seen or not.
    const goal = nearest(posAfter(u), roots.length ? roots : visibleFoes(s, u).length ? visibleFoes(s, u) : foesOf(s, u));
    if (!goal || !stepTowardFoe(s, u, goal, stance)) break;
  }
}

function planFighter(s: FightState, u: Unit, stance: Stance, opts: AutoOptions): void {
  const hold = !!opts.hold?.includes(u.id);
  // The player's focus counts while that foe lives and the squad can see it.
  const want = unitById(s, opts.focus?.[u.id]);
  const focus = want?.alive && visibleFoes(s, u).includes(want) ? want : undefined;
  dodge(s, u);
  salveIfHurt(s, u, AUTO.salveMissing[stance]);
  if (stance === 'careful' && !hold) {
    // Foes close in: give ground first, then shoot from where the hero ends up.
    for (let n = 0; n < 2 && foeDistance(s, u, posAfter(u)) <= AUTO.carefulSpace; n++) if (!stepAway(s, u)) break;
  }
  planStrikes(s, u, focus);
  if (focus) planFocusShots(s, u, focus, stance, hold);
  else planShots(s, u, stance, hold);
}

/** A hero pulled back keeps clear of the foes and only heals. */
function planHeldBack(s: FightState, u: Unit): void {
  dodge(s, u);
  salveIfHurt(s, u, 1);
  for (let n = 0; n < 2; n++) if (!stepAway(s, u)) break;
}

/** Heads for the nearest hex it can retreat from (the board's edge, or a doorway out of a corpse chamber), then retreats. */
function planRetreat(s: FightState, u: Unit): void {
  dodge(s, u);
  const rim = retreatHexes(s);
  const toRim = (h: Hex) => Math.min(...rim.map((r) => hexDistance(h, r)));
  for (let guard = 0; guard < 6; guard++) {
    if (!whyNot(s, u, 'retreat')) {
      addAction(s, u, { type: 'retreat' });
      return;
    }
    const here = toRim(posAfter(u));
    const next = allLegalMoves(s, u)
      .filter((m) => !isMarked(s, m.to))
      .map((m) => ({ m, d: toRim(m.to) }))
      .filter((o) => o.d < here)
      .sort((a, b) => a.d - b.d || ACTIONS[a.m.type].cost - ACTIONS[b.m.type].cost)[0];
    if (!next || !addMove(s, u, next.m)) return;
  }
}

/** Plans every living hero's lane for the round. Clears whatever was planned before. */
export function autoPlanHeroes(s: FightState, opts: AutoOptions = {}): void {
  const stance = opts.stance ?? 'aggressive';
  const held = opts.heldBack ?? [];
  for (const u of living(s, 'hero')) clearPlan(s, u);
  for (const hero of living(s, 'hero')) {
    const u = unitById(s, hero.id)!;
    if (opts.retreat) planRetreat(s, u);
    else if (held.includes(u.id)) planHeldBack(s, u);
    else planFighter(s, u, opts.stances?.[u.id] ?? stance, opts);
  }
}

/** Something the player should see before the next round of an automatic fight: a hero in trouble, or one who fell. */
export interface Warning {
  hero: string;
  name: string;
  kind: 'hurt' | 'down';
  hp: number;
  maxHp: number;
}

/**
 * The first hero the player has not been warned about yet who is badly hurt or down, or null. A hero is
 * warned about once, as hurt and again as down if it falls anyway. `warned` holds `hurt:id` and `down:id`.
 */
export function healthWarning(s: FightState, warned: string[]): Warning | null {
  for (const u of s.units) {
    if (u.side !== 'hero') continue;
    if (!u.alive && !warned.includes(`down:${u.id}`)) return { hero: u.id, name: u.name, kind: 'down', hp: 0, maxHp: u.maxHp };
    if (u.alive && u.hp / u.maxHp <= AUTO.warnShare && !warned.includes(`hurt:${u.id}`) && !warned.includes(`down:${u.id}`)) {
      return { hero: u.id, name: u.name, kind: 'hurt', hp: u.hp, maxHp: u.maxHp };
    }
  }
  return null;
}

export function warningKey(w: Warning): string {
  return `${w.kind}:${w.hero}`;
}
