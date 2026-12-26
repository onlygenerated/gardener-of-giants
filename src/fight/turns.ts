import { planOneFoe } from './ai';
import { autoPlanHeroes, type AutoOptions } from './autoplay';
import { nextRand } from './rng';
import { addAction, whyNot } from './plan';
import { driftPollen, noteExposure, playTick, roundEnd, type Frame } from './resolve';
import { ACTIONS, FIGHT, SLOWED, SPEED, SPEEDS, TURNS, UNIT_KINDS, type ActionId, type Speed } from './rules';
import { updateExplored } from './sight';
import { cloneFight, living, unitById, type Action, type FightState, type Unit } from './state';

// The turn-order battle system: Sightline's tick clock, as an alternative to the simultaneous rounds of resolve.ts.
//
// - Every unit, hero or creature, has its own clock, starting at 0. The lowest clock acts next. Ties go to heroes, then to
//   the order the units are listed in.
// - The acting unit takes ONE action from its kit. It happens at once (the same rules as a tick of a round: playTick), and
//   its cost goes on its clock: quick, normal or slow (step F3, SPEEDS in rules.ts; a move into roots is slow, and a fast
//   creature's moves are one speed quicker, so it takes two steps to a hero's one). One unit moves at a time, so there are no clashes.
// - A wind-up takes at least TURNS.windupTicks on the clock with its hexes marked. Its strike lands the moment that unit's
//   clock comes up again (it can do nothing else), so whoever acts in between can step off the marked hexes.
// - After a strike a creature rests TURNS.windupRest ticks before it winds up again.
// - The Hunter's mark lasts TURNS.markTicks of clock time. A Wait (TURNS.waitCost) is for a unit with nothing useful to do.
// - Rounds still pass on the clock: every FIGHT.roundTicks, anyone in spores breathes them in, pollen drifts, burning
//   creatures burn and the round count goes up, so the draw after FIGHT.maxRounds comes at the same time as in rounds.
// - Units with no actions (the orchid's feeding roots) never take a turn.

/** A turn's choice: an action, or a Wait. */
export type TurnChoice = Action | { type: 'wait' };

export interface TurnResult {
  /** The acting unit and what it did. */
  by: string;
  choice: ActionId | 'wait';
  /** The tick the turn happened on, and what it cost. */
  at: number;
  cost: number;
  /** The turn as replay frames: the action at `at`, then a frame for each round boundary it carried the fight past. */
  frames: Frame[];
  state: FightState;
}

/** Whether a unit takes turns: alive, with something in its kit, and not asleep (a creature idle in the open dungeon). */
export function takesTurns(u: Unit, s?: FightState): boolean {
  return u.alive && u.kit.length > 0 && !s?.idle?.includes(u.id);
}

/** Switches a fight that has not started to turn order: clocks at 0 and no planned lanes. Pure. */
export function startTurns(s: FightState): FightState {
  const next = cloneFight(s);
  const zero = Object.fromEntries(next.units.map((u) => [u.id, 0]));
  next.turns = { clocks: { ...zero }, spent: { ...zero }, acts: { ...zero }, time: 0, markedUntil: {}, attacked: [], moved: [], struckAt: {} };
  for (const u of next.units) u.plan = [];
  return next;
}

/** Switches a fight that has not started back to simultaneous rounds. Pure. */
export function stopTurns(s: FightState, planFoes: (s: FightState) => void): FightState {
  const next = cloneFight(s);
  delete next.turns;
  for (const u of next.units) u.plan = [];
  planFoes(next);
  return next;
}

/** True before anyone has taken a turn (or, in rounds, before the first round is played): the battle system can still be switched. */
export function notStarted(s: FightState): boolean {
  if (s.phase !== 'plan' || s.round !== 1) return false;
  return !s.turns || Object.values(s.turns.acts).every((n) => !n);
}

function before(a: Unit, ca: number, b: Unit, cb: number): boolean {
  if (ca !== cb) return ca < cb;
  if (a.side !== b.side) return a.side === 'hero';
  return false;
}

/** The unit whose turn it is, or undefined when the fight is over or not in turn order. */
export function actorOf(s: FightState): Unit | undefined {
  if (!s.turns || s.phase !== 'plan') return undefined;
  let best: Unit | undefined;
  for (const u of s.units) if (takesTurns(u, s) && (!best || before(u, s.turns.clocks[u.id] ?? 0, best, s.turns.clocks[best.id] ?? 0))) best = u;
  return best;
}

/** How fast a choice is in turn order (step F3): a move into roots is slow, and a fast unit's moves are one speed quicker. */
export function turnSpeed(c: TurnChoice, u?: Unit): Speed {
  if (c.type === 'wait') return 'quick';
  const a = c as Action;
  let speed = SPEED[a.type];
  if (ACTIONS[a.type].effect === 'move') {
    if (a.drag) speed = 'slow';
    if (u && UNIT_KINDS[u.kind]?.fast) speed = speed === 'slow' ? 'normal' : 'quick';
  }
  return speed;
}

/** What a choice costs on the clock in turn order: quick, normal or slow (step F3). A wind-up is never shorter than TURNS.windupTicks. Slowed units pay SLOWED times as much. */
export function turnCost(c: TurnChoice, u?: Unit): number {
  const times = u?.slowed ? SLOWED : 1;
  if (c.type === 'wait') return TURNS.waitCost * times;
  const base = SPEEDS[turnSpeed(c, u)] * times;
  return ACTIONS[c.type].effect === 'windup' ? Math.max(base, TURNS.windupTicks) : base;
}

export interface OrderEntry {
  id: string;
  /** The tick the turn comes up: exact for the first, a guess for the rest. */
  at: number;
  /** Its wind-up lands on this turn. */
  strike: boolean;
}

/**
 * The next `n` turns. The first is exact; after that each unit's next action is guessed to cost what its actions have
 * averaged so far (a Step before it has acted), and a unit that has wound up is known to strike next.
 */
export function turnOrder(s: FightState, n: number = TURNS.orderShown): OrderEntry[] {
  if (!s.turns || s.phase !== 'plan') return [];
  const t = s.turns;
  const sim = s.units.filter((u) => takesTurns(u, s)).map((u) => ({
    u,
    clock: t.clocks[u.id] ?? 0,
    avg: t.acts[u.id] ? t.spent[u.id] / t.acts[u.id] : turnCost({ type: 'step', by: { q: 0, r: 0 } } as TurnChoice, u),
    strike: u.pending ? turnCost({ type: u.pending.strike } as TurnChoice, u) : 0,
  }));
  const out: OrderEntry[] = [];
  for (let i = 0; i < n && sim.length; i++) {
    let b = sim[0];
    for (const x of sim) if (x !== b && before(x.u, x.clock, b.u, b.clock)) b = x;
    out.push({ id: b.u.id, at: Math.round(b.clock), strike: !!b.strike });
    b.clock += b.strike || b.avg;
    b.strike = 0;
  }
  return out;
}

/**
 * Turns a hero's wish into a legal action, using the planning rules (range, sight, stock, where it can step), or returns
 * the reason it cannot. A shot or a mark without a target aims at the nearest seen foe in range, as in rounds.
 */
export function heroChoice(s: FightState, wish: TurnChoice): { choice: TurnChoice } | { why: string } {
  const u = actorOf(s);
  if (!u || u.side !== 'hero') return { why: 'Not a hero\'s turn' };
  if (wish.type === 'wait') return { choice: wish };
  const probe = cloneFight(s);
  const p = unitById(probe, u.id)!;
  p.plan = [];
  const a = wish as Action;
  if (!addAction(probe, p, a)) return { why: whyNot(probe, p, a.type, a.target, a.at) ?? 'That does not work now.' };
  return { choice: p.plan[0] };
}

/** The acting unit takes its turn. A unit with a wind-up can only strike. Pure: `s` is not changed. */
export function takeTurn(s: FightState, choice: TurnChoice): TurnResult {
  const next = cloneFight(s);
  const u = actorOf(next);
  if (!u || !next.turns) throw new Error('No turn to take');
  const t = next.turns;
  const at = t.clocks[u.id] ?? 0;
  t.time = at;
  // Marks that have run their time wear off before anyone acts.
  for (const [id, until] of Object.entries(t.markedUntil)) {
    if (until > at) continue;
    const v = unitById(next, id);
    if (v) v.marked = false;
    delete t.markedUntil[id];
  }
  const c: TurnChoice = u.pending ? { type: u.pending.strike } : choice;
  if (u.pending) t.struckAt[u.id] = at;
  const cost = turnCost(c, u);
  const frames: Frame[] = [];
  let out = false;
  if (c.type !== 'wait') {
    const played = playTick(next, new Map([[u.id, c as Action]]), at);
    out = played.out;
    for (const m of played.frame.marks) if (m.ok) t.markedUntil[m.target] = at + TURNS.markTicks;
    // Striking gives a creature that hides away at once, and for the rest of the round after this one.
    const attacked = new Set(t.attacked);
    const moved = new Set(t.moved);
    noteExposure(played.frame, attacked, moved);
    t.attacked = [...attacked];
    t.moved = [...moved];
    for (const v of next.units) if (attacked.has(v.id) || (UNIT_KINDS[v.kind].movesGiveAway && moved.has(v.id))) v.exposed = true;
    frames.push(played.frame);
  } else {
    const after: Frame['after'] = {};
    for (const v of next.units) after[v.id] = { hex: { ...v.hex }, hp: v.hp, alive: v.alive, ...(v.burning ? { burning: true } : {}) };
    frames.push({ tick: at, moves: [], shots: [], strikes: [], windups: [], marks: [], heals: [], cuts: [], retreats: [], spores: [], burns: [], lit: [], fell: [], after });
  }
  t.clocks[u.id] = at + cost;
  t.spent[u.id] = (t.spent[u.id] ?? 0) + cost;
  t.acts[u.id] = (t.acts[u.id] ?? 0) + 1;
  if (u.named && c.type !== 'wait') t.used = { ...t.used, [u.id]: { ...t.used?.[u.id], [c.type]: (t.used?.[u.id]?.[c.type] ?? 0) + 1 } };
  for (const v of next.units) v.plan = [];
  updateExplored(next);

  if (!settle(next, out)) {
    // Round boundaries the clock has now passed: everything that happens as a round ends, once per boundary.
    for (let guard = 0; guard < FIGHT.maxRounds + 1 && next.phase === 'plan'; guard++) {
      const who = actorOf(next);
      if (!who || (t.clocks[who.id] ?? 0) < next.round * FIGHT.roundTicks) break;
      const end = roundEnd(next, at + frames.length * 3);
      if (end) frames.push(end);
      if (settle(next, false)) break;
      for (const v of next.units) v.exposed = t.attacked.includes(v.id) || (!!UNIT_KINDS[v.kind].movesGiveAway && t.moved.includes(v.id));
      t.attacked = [];
      t.moved = [];
      if (next.round >= FIGHT.maxRounds && !next.open) {
        next.phase = 'draw';
        break;
      }
      next.round += 1;
      driftPollen(next);
    }
  }
  return { by: u.id, choice: c.type, at, cost, frames, state: next };
}

/** Ends the fight if a side is down or the squad pulled out. True when it ended. */
function settle(s: FightState, retreated: boolean): boolean {
  if (!living(s, 'hero').length) s.phase = 'lost';
  // The open dungeon never ends in a win: creatures come and go, and the squad walks on.
  else if (s.open) return false;
  else if (!living(s, 'foe').length) s.phase = 'won';
  else if (retreated) s.phase = 'retreated';
  return s.phase !== 'plan';
}

/**
 * What the acting creature does: it plans a round's lane from where it stands, as in rounds, and takes the first action.
 * A wind-up that the lane saves for later is taken now with a fair chance (one in however many attacks the lane holds),
 * so the moss boar still paws the ground and the orchid still draws back its vine. Changes `s` (its random state).
 */
export function foeChoice(s: FightState): TurnChoice {
  const u = actorOf(s);
  if (!u || u.side !== 'foe') return { type: 'wait' };
  if (u.pending) return { type: u.pending.strike };
  const probe = cloneFight(s);
  const p = unitById(probe, u.id)!;
  planOneFoe(probe, p);
  s.rng = probe.rng;
  // A creature that struck a moment ago does not wind up again yet.
  const t = s.turns!;
  const resting = t.struckAt[u.id] !== undefined && (t.clocks[u.id] ?? 0) - t.struckAt[u.id] < TURNS.windupRest;
  const plan = resting ? p.plan.filter((a) => ACTIONS[a.type].effect !== 'windup') : p.plan;
  if (!plan.length) return { type: 'wait' };
  const first = plan[0];
  if (ACTIONS[first.type].effect === 'move') return first;
  const windup = plan.find((a) => ACTIONS[a.type].effect === 'windup');
  if (windup && windup !== first) {
    const attacks = plan.filter((a) => ACTIONS[a.type].effect !== 'move').length;
    if (nextRand(s) < 1 / attacks) return windup;
  }
  return first;
}

/** The acting creature takes its turn. Pure. */
export function foeTurn(s: FightState): TurnResult {
  const work = cloneFight(s);
  return takeTurn(work, foeChoice(work));
}

/** What the acting hero does in an automatic fight: the automatic plan for a round, first action only. */
export function autoHeroChoice(s: FightState, opts: AutoOptions = {}): TurnChoice {
  const u = actorOf(s);
  if (!u || u.side !== 'hero') return { type: 'wait' };
  const probe = cloneFight(s);
  autoPlanHeroes(probe, opts);
  const a = unitById(probe, u.id)!.plan[0];
  return a ?? { type: 'wait' };
}

/** Plays one turn whoever it belongs to: the creatures by their AI, heroes by the automatic planner. For tests and automatic fights. */
export function autoTurn(s: FightState, opts: AutoOptions = {}): TurnResult {
  const u = actorOf(s);
  if (u?.side === 'foe') return foeTurn(s);
  return takeTurn(s, autoHeroChoice(s, opts));
}
