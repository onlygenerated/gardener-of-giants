import { chamberById, slotsOf, applyItem, visibleFinds, type Inside } from '../corpse/corpse';
import { barTargets, bumpChoice, clearOrders, dungeonVision, fightOf, homeOf, huntingIds, inFight, leaderTurn, leaderUnit, playOthers, playTurn, sendTo, setStance, stanceOf, stepChoiceTo, wakeRange, type BarKey, type DungeonEvent } from '../corpse/dungeon';
import { itemDef, type Corpse } from '../corpse/mossback';
import { withGround, type Board } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { ACTIONS, AUTO, UNIT_KINDS, type KindId } from '../fight/rules';
import { isConcealed } from '../fight/sight';
import type { FightState, Unit } from '../fight/state';
import { fedBy } from '../fight/autoplay';
import { autoHeroChoice, type TurnChoice } from '../fight/turns';
import { hexDistance, hexEquals, hexKey, type Hex } from '../hex/hex';
import { hasLeft, isCleared, needsClearing, type Econ, type Stay } from './economy';
import { clearedLayers, dangerOf } from './depths';
import { HEART, canHone, goOn, hone, isWon, mapOf, moreBeyond, placeInside, see, takeStairs, type Way } from './inside';
import { isBossRoom } from './sites';

// The squad on its own (economy sandbox, a test): it goes through a place by itself, by who went, what they carry and the
// orders it got at the entrance. It plays the leader's turns by the same rules as a tap would, so nothing in a fight, on
// the day clock or in what a place pays is different.
//
// - It knows only what the squad has seen: ground out of the fog, finds in sight, and creatures it sees or remembers. It
//   never looks at the rest of the map, and it is not told which rooms are left.
// - In a fight the leader plays by the automatic planner (src/fight/autoplay.ts), and the companions as they always do.
// - Out of one it goes for the nearest thing worth it: a find, a creature that has to fall, or the edge of the fog.
// - In a mine or a great tree it takes the stairs on once a level is clear, for as long as there is something to clear
//   there, and walks back up through all of them.
// - It stops for the player up to SQUAD.stops times. The player can take over on any turn, and hand it back.

export interface Orders {
  fight: 'aggressive' | 'careful';
  take: 'all' | 'goal';
  leave: 'hurt' | 'never';
}
export const FIRST_ORDERS: Orders = { fight: 'careful', take: 'all', leave: 'hurt' };

export const SQUAD = {
  /** The most stops for a choice in one visit. */
  stops: 3,
  /** At or under this share of their health someone is badly hurt. Over the second they count as well again, and a careful squad uses its salves from there down. */
  badly: AUTO.warnShare,
  well: 0.6,
  /** A rest: turns on the day clock, and the health everyone gets back over them. */
  restTurns: 20,
  restHeals: 3,
  /** Steps out of the way for a find, going straight for the goal. */
  detour: 3,
  /** Steps farther it goes for something it knows of than for the edge of the fog. */
  known: 4,
  /** Extra steps it would walk to keep out of a sleeping creature's notice, or out of spores. */
  shy: 6,
  /** How far along the way out the others run when the squad pulls back. */
  ahead: 7,
  /** Turns with nothing gained before it walks up to what it fights, before it stops being careful, before it gives up and leaves, and before it asks for help. */
  blunt: 9,
  press: 25,
  giveUp: 110,
  lost: 260,
  /** Turns it waits for a hunting creature that is out of sight, when careful. */
  patience: 5,
  /** Something this tough is worth a bomb by itself. */
  bombHealth: 7,
};

export type AskWhy = 'hurt' | 'side' | 'fight' | 'last' | 'boss' | 'stuck';
/** A stop for the player. `who` are the ids of the badly hurt, and `room` the name of the room it is about. */
export interface Ask {
  why: AskWhy;
  who: string[];
  room: string;
  roomId: string;
}
export type Answer = 'on' | 'rest' | 'leave' | 'look';

export interface Auto {
  orders: Orders;
  /** False while the player steers. */
  on: boolean;
  ask: Ask | null;
  /** Stops made so far, and what they were about, so nothing is asked twice. */
  stops: number;
  asked: string[];
  /** On its way out, and why. */
  out: 'done' | 'hurt' | 'told' | 'stuck' | null;
  /** Turns of rest left. */
  rest: number;
  /** A side room the player sent it into. */
  fetch: string | null;
  /** Where it last saw each creature. */
  known: Record<string, Hex>;
  /** Cover it has looked into. */
  searched: string[];
  /** The edge of the fog it walks to. */
  goal: Hex | null;
  /** Turns since it gained anything, and the lowest the creatures' health and the way out have been. */
  quiet: number;
  mark: string;
  low: number;
  /** What it is doing, for the screen. */
  doing: string;
}

const newAuto = (orders: Orders): Auto => ({ orders, on: true, ask: null, stops: 0, asked: [], out: null, rest: 0, fetch: null, known: {}, searched: [], goal: null, quiet: 0, mark: '', low: Infinity, doing: 'Going in' });

const withAuto = (s: Econ, over: Partial<Auto>): Econ => ({ ...s, inside: { ...s.inside!, auto: { ...s.inside!.auto!, ...over } } });
const withNow = (s: Econ, now: Inside): Econ => ({ ...s, inside: { ...s.inside!, now } });

/** The squad goes on by itself from here, by these orders. */
export const sendIn = (s: Econ, orders: Orders): Econ => (s.inside ? { ...s, inside: { ...s.inside, auto: newAuto(orders) } } : s);

/** Everyone but the leader follows and fights as they always do, whatever they were told before. */
function regroup(now: Inside): Inside {
  for (const m of now.world.squad) {
    now = clearOrders(now, m.kind);
    if (m.kind === now.world.leader || stanceOf(now.corpse.dungeon, m.kind) === 'follow') continue;
    const r = setStance(now, m.kind, 'follow');
    if (!('why' in r)) now = r;
  }
  return now;
}

/** The player steers from the next turn on, with everyone following as they always do. */
export function takeOver(s: Econ): Econ {
  if (!s.inside?.auto?.on) return s;
  return withAuto(withNow(s, regroup(s.inside.now)), { on: false, ask: null, rest: 0 });
}
/** The squad goes on by itself again. */
export const handBack = (s: Econ): Econ => (s.inside?.auto && !s.inside.auto.on ? withAuto(withNow(s, regroup(s.inside.now)), { on: true, ask: null, out: null, rest: 0, goal: null, quiet: 0, mark: '', low: Infinity }) : s);

/** The choices at a stop, the one that goes on first. */
export function answersTo(s: Econ): Answer[] {
  const { auto, now } = s.inside!;
  const why = auto!.ask!.why;
  if (why === 'stuck') return ['on'];
  const hurt = now.world.squad.some((m) => m.hp < m.maxHp);
  return ['on', ...(why === 'side' ? (['look'] as const) : hurt ? (['rest'] as const) : []), 'leave'];
}
export function answer(s: Econ, a: Answer): Econ {
  const auto = s.inside?.auto;
  if (!auto?.ask) return s;
  const fresh = { ask: null, quiet: 0, low: Infinity };
  if (a === 'leave') return withAuto(s, { ...fresh, out: 'told' });
  // After a rest it goes on, also when it was on its way out because someone was hurt.
  return withAuto(s, { ...fresh, out: null, rest: a === 'rest' ? SQUAD.restTurns : 0, fetch: a === 'look' ? auto.ask.roomId : auto.fetch });
}

/** Health for these heroes, in the squad and in the dungeon alike. */
function setHealth(now: Inside, hp: (kind: KindId, hp: number, most: number) => number): Inside {
  const squad = now.world.squad.map((m) => ({ ...m, hp: hp(m.kind, m.hp, m.maxHp) }));
  const d = now.corpse.dungeon!;
  const units = d.units.map((u) => (u.side === 'hero' && u.alive ? { ...u, hp: squad.find((m) => m.kind === u.kind)?.hp ?? u.hp } : u));
  return { world: { ...now.world, squad }, corpse: { ...now.corpse, dungeon: { ...d, units } } };
}

/** Anyone down to half drinks the healing find they carry. It takes no time, as by hand. */
function drink(now: Inside): Inside {
  for (const m of now.world.squad) {
    const id = m.hp * 2 <= m.maxHp && slotsOf(now.corpse, m.kind).find((x) => itemDef(x).heal);
    if (!id) continue;
    const used = applyItem(now, id);
    const hp = used.world.squad.find((x) => x.kind === m.kind)!.hp;
    now = setHealth(used, (k, was) => (k === m.kind ? hp : was));
  }
  return now;
}

const moves = (kind: KindId) => UNIT_KINDS[kind].actions.some((x) => ACTIONS[x].effect === 'move');

/** The board with everything the squad has not seen walled off, for the planner. */
const fogged = new WeakMap<string[], { board: Board; seen: Board }>();
function seenBoard(board: Board, explored: string[]): Board {
  const had = fogged.get(explored);
  if (had?.board === board) return had.seen;
  const known = new Set(explored);
  const seen = withGround(board, board.layout.hexes.filter((h) => !known.has(hexKey(h))).map((h) => [h, 'stone'] as const));
  fogged.set(explored, { board, seen });
  return seen;
}

interface View {
  now: Inside;
  map: Corpse;
  /** The ground as the squad knows it. Unseen hexes are walls. */
  board: Board;
  fight: FightState;
  lead: Unit;
  /** Creatures in sight now, and those that hunt. */
  foes: Unit[];
  hunters: string[];
  known: Set<string>;
  /** The same by the board's hex number. */
  lit: Uint8Array;
}

function look(now: Inside, map: Corpse): View {
  const fight = fightOf(now.corpse, map);
  const vision = dungeonVision(now, map);
  const heroes = fight.units.filter((u) => u.side === 'hero' && u.alive).map((u) => u.hex);
  const foes = fight.units.filter((u) => u.side === 'foe' && u.alive && vision.has(hexKey(u.hex)) && !isConcealed(fight.board, u.kind, u.hex, !!u.exposed, heroes));
  const known = new Set(now.corpse.explored);
  return { now, map, fight, lit: Uint8Array.from(fight.board.layout.hexes, (h) => (known.has(hexKey(h)) ? 1 : 0)), known, board: seenBoard(fight.board, now.corpse.explored), lead: leaderUnit(now)!, foes, hunters: huntingIds(now.corpse.dungeon!) };
}

/** What the planner does with only the creatures in sight: those that hunt, and one the squad goes for. */
function planned(v: View, remembered: Auto['known'], stance: Orders['fight'], focus?: string): TurnChoice {
  const units = v.fight.units.flatMap((u) => {
    if (u.side === 'hero') return [u];
    const hex = remembered[u.id];
    return hex && u.alive && (v.hunters.includes(u.id) || u.id === focus) ? [{ ...u, hex }] : [];
  });
  // Careful is letting them come: the leader stands its ground, shoots, and steps only off a hex about to be struck.
  return autoHeroChoice({ ...v.fight, board: v.board, units }, { stance: 'aggressive', ...(stance === 'careful' && { hold: [v.lead.id] }), ...(focus && { focus: { [v.lead.id]: focus } }) });
}

/** What going through a creature costs a way: more than any way round it. */
const THROUGH = 1000;

/** Steps from the leader to every hex it knows a way to. */
interface Ways {
  cost: Float64Array;
  from: Int32Array;
}
function waysFrom(v: View, shun: Unit[]): Ways {
  const { layout } = v.board;
  const cost = new Float64Array(layout.size).fill(Infinity);
  const from = new Int32Array(layout.size).fill(-1);
  const extra = new Map<number, number>();
  const add = (h: Hex, n: number) => {
    const i = layout.index(h.q, h.r);
    if (i >= 0) extra.set(i, (extra.get(i) ?? 0) + n);
  };
  for (const u of shun) for (const h of layout.hexes) if (hexDistance(h, u.hex) <= wakeRange(u.kind)) add(h, SQUAD.shy);
  for (const u of v.foes) for (const h of u.pending?.hexes ?? []) add(h, SQUAD.shy);
  // A bloom does something to whoever steps on it. That is for the player to try.
  for (const ch of v.map.chambers) if (ch.type === 'bloom' && ch.at) add(ch.at, 60);
  // A living creature is gone round: a way goes on past its hex only when there is no other. A rooted one stays
  // where it was seen.
  const held = new Set(
    v.fight.units
      .filter((u) => u.side === 'foe' && u.alive && (v.foes.includes(u) || (!moves(u.kind) && v.known.has(hexKey(u.hex)))))
      .map((u) => layout.index(u.hex.q, u.hex.r)),
  );
  const start = layout.index(v.lead.hex.q, v.lead.hex.r);
  cost[start] = 0;
  // Costs are small whole numbers, so a list for each cost does for a queue.
  const lists: number[][] = [[start]];
  for (let c = 0; c < lists.length; c++) {
    for (const i of lists[c] ?? []) {
      if (cost[i] !== c) continue;
      for (let d = 0; d < 6; d++) {
        const n = layout.neighbors[i * 6 + d];
        if (n < 0) continue;
        const t = TERRAIN[v.board.cells[n].terrain];
        if (t.blocksMove) continue;
        const next = c + 1 + (t.hurts ? SQUAD.shy : 0) + (extra.get(n) ?? 0) + (held.has(i) && i !== start ? THROUGH : 0);
        if (next >= cost[n]) continue;
        cost[n] = next;
        from[n] = i;
        (lists[next] ??= []).push(n);
      }
    }
  }
  return { cost, from };
}

const costTo = (v: View, w: Ways, h: Hex) => w.cost[v.board.layout.index(h.q, h.r)] ?? Infinity;
/** The first step on the way to a hex, or null when the leader stands there or knows no way. */
function firstStep(v: View, w: Ways, to: Hex): Hex | null {
  const { layout } = v.board;
  const start = layout.index(v.lead.hex.q, v.lead.hex.r);
  let i = layout.index(to.q, to.r);
  if (i === start || i < 0 || !Number.isFinite(w.cost[i])) return null;
  while (w.from[i] !== start) i = w.from[i];
  return layout.hexes[i];
}

const WAIT: TurnChoice = { type: 'wait' };
/** One step toward a hex. Something nobody saw may stand in the way: then it is struck. */
function walk(v: View, w: Ways, to: Hex): TurnChoice {
  const next = firstStep(v, w, to);
  if (!next) return WAIT;
  const step = stepChoiceTo(v.now, next, v.map);
  if (step) return step;
  // No way but through. The orchid is not struck while a root in sight can be got at.
  const there = v.foes.find((u) => hexEquals(u.hex, next));
  const root = there && fedBy(v.fight, there, (p) => v.foes.includes(p))[0];
  if (root) {
    const c = planned(v, { [there.id]: there.hex, [root.id]: root.hex }, 'aggressive', root.id);
    if (c.type !== 'wait') return c;
  }
  const bump = bumpChoice(v.now, next, v.map);
  return bump && 'choice' in bump ? bump.choice : WAIT;
}

/** The companions run ahead for the way out, in place of standing to shoot. */
function pullBack(v: View, w: Ways): Inside {
  const { layout } = v.board;
  const way: Hex[] = [];
  for (let i = layout.index(v.map.mouth.q, v.map.mouth.r); i >= 0 && w.from[i] >= 0; i = w.from[i]) way.unshift(layout.hexes[i]);
  let { now } = v;
  now.world.squad.filter((m) => m.kind !== v.lead.kind).forEach((m, n) => {
    const to = way[Math.min(way.length - 1, SQUAD.ahead + n)];
    const r = to && sendTo(now, m.kind, to, v.map);
    if (r && !('why' in r)) now = r;
  });
  return now;
}

/** Hexes of open ground next to the fog, with how many hexes of it they touch. */
function edges(v: View, w: Ways): { hex: Hex; cost: number; dark: number }[] {
  const { layout } = v.board;
  const out: { hex: Hex; cost: number; dark: number }[] = [];
  for (let i = 0; i < layout.size; i++) {
    if (!Number.isFinite(w.cost[i])) continue;
    let dark = 0;
    for (let d = 0; d < 6; d++) {
      const n = layout.neighbors[i * 6 + d];
      if (n >= 0 && !v.lit[n]) dark++;
    }
    if (dark) out.push({ hex: layout.hexes[i], cost: w.cost[i], dark });
  }
  return out;
}

const nearestOf = <T extends { cost: number }>(all: T[]): T | undefined => all.filter((x) => Number.isFinite(x.cost)).sort((a, b) => a.cost - b.cost)[0];

/** How far round the hex it is aimed at each throw strikes. */
const SPLASH: Partial<Record<BarKey, number>> = { torch: 0, bomb: 1, bigBomb: 2 };

/** Something from the bag that is worth throwing now. */
function thrown(v: View): TurnChoice | null {
  const pick = (key: BarKey, good: (u: Unit) => boolean): TurnChoice | null => {
    const t = barTargets(v.now, key, v.map);
    if ('why' in t) return null;
    // Nothing is thrown where it would catch the orchid while a root feeds it.
    const fed = v.foes.filter((u) => fedBy(v.fight, u, (p) => v.foes.includes(p)).length);
    const caught = (at: Hex) => fed.some((u) => hexDistance(u.hex, at) <= SPLASH[key]!);
    const o = t.options.find((x) => v.foes.some((u) => u.id === x.target && v.hunters.includes(u.id) && !caught(u.hex) && good(u)));
    return o?.choice ?? null;
  };
  const crowd = (u: Unit) => v.foes.filter((f) => v.hunters.includes(f.id) && hexDistance(f.hex, u.hex) <= 1).length;
  const wide = (u: Unit) => v.foes.filter((f) => v.hunters.includes(f.id) && hexDistance(f.hex, u.hex) <= 2).length;
  const bombs = (near: (u: Unit) => number) => (u: Unit) => !u.slowed && !UNIT_KINDS[u.kind].partOf && (near(u) > 1 || u.hp >= SQUAD.bombHealth);
  return pick('torch', (u) => !!UNIT_KINDS[u.kind].flammable && !u.burning && u.hp > 2) ?? pick('bigBomb', bombs(wide)) ?? pick('bomb', bombs(crowd));
}

/** stairs: it is on another level now, and its next turn is there. */
export type Drive = { s: Econ; do: 'turn'; choice: TurnChoice } | { s: Econ; do: 'ask' | 'out' | 'stairs' };

/** What the leader does on its turn, by the squad's orders. `s` comes back with what the squad knows now. Pure. */
export function drive(s: Econ): Drive {
  // The easy places near camp are not worth a whetstone.
  if (canHone(s) && dangerOf(s, placeInside(s), s.inside!.level) > 0 && inFight(s.inside!.now.corpse)) s = hone(s);
  const map = mapOf(s, placeInside(s));
  const giant = !placeInside(s).spot;
  const stay = s.inside as Stay & { auto: Auto };
  let auto: Auto = { ...stay.auto };
  const { orders } = auto;
  if (auto.ask) return { s, do: 'ask' };
  let now = drink(stay.now);
  const hunted = inFight(now.corpse);
  // Careful is letting them come. Nothing is gained by that against a creature that is rooted.
  const { units } = now.corpse.dungeon!;
  const coming = huntingIds(now.corpse.dungeon!).some((id) => moves(units.find((u) => u.id === id)!.kind));
  const careful = orders.fight === 'careful' && coming;

  // A rest is standing still, until something comes.
  if (auto.rest > 0) {
    const done = SQUAD.restTurns - auto.rest + 1;
    const heals = Math.floor((done * SQUAD.restHeals) / SQUAD.restTurns) - Math.floor(((done - 1) * SQUAD.restHeals) / SQUAD.restTurns);
    if (heals) now = setHealth(now, (_, hp, most) => Math.min(most, hp + heals));
    auto.rest = hunted ? 0 : auto.rest - 1;
    if (!hunted) return { s: withAuto(withNow(s, now), { ...auto, doing: 'Resting' }), do: 'turn', choice: WAIT };
  }

  const v = look(now, map);
  const { corpse } = now;
  const end = (choice: TurnChoice, doing: string): Drive => ({ s: withAuto(withNow(s, now), { ...auto, doing }), do: 'turn', choice });
  const ask = (why: AskWhy, over: Partial<Ask> = {}): Drive => {
    auto.stops += why === 'stuck' ? 0 : 1;
    return { s: withAuto(withNow(s, now), { ...auto, ask: { why, who: [], room: '', roomId: '', ...over } }), do: 'ask' };
  };

  const stairs = (way: Way): Drive => ({ s: takeStairs(withAuto(withNow(s, now), auto), way), do: 'stairs' });

  // What it remembers: creatures in sight, less those that are gone from where it saw them.
  const vision = dungeonVision(now, map);
  auto.known = Object.fromEntries(Object.entries(auto.known).filter(([id, h]) => !vision.has(hexKey(h)) && !corpse.cleared.includes(homeOf(id) ?? '')));
  for (const u of v.foes) auto.known[u.id] = { ...u.hex };
  const heroes = v.fight.units.filter((u) => u.side === 'hero' && u.alive);
  const near = [v.lead.hex, ...v.board.layout.hexes.filter((h) => heroes.some((u) => hexDistance(u.hex, h) <= 1))].filter((h) => TERRAIN[v.board.cells[v.board.layout.index(h.q, h.r)].terrain].hides).map(hexKey);
  if (near.some((k) => !auto.searched.includes(k))) auto.searched = [...new Set([...auto.searched, ...near])];

  // Whether it is getting anywhere: new ground, a find, a creature worse off than ever, or nearer the way out.
  const mark = `${corpse.explored.length} ${corpse.taken.length} ${corpse.cleared.length} ${auto.out}`;
  const low = auto.out ? hexDistance(v.lead.hex, map.mouth) : v.fight.units.reduce((n, u) => n + (u.side === 'foe' && u.alive ? u.hp : 0), 0);
  auto.quiet = mark !== auto.mark || low < auto.low ? 0 : auto.quiet + 1;
  auto.low = mark.split(' ')[3] !== auto.mark.split(' ')[3] ? low : Math.min(low, auto.low);
  auto.mark = mark;
  if (auto.out && auto.quiet > SQUAD.lost) return ask('stuck');
  if (!auto.out && auto.quiet > SQUAD.giveUp) auto = { ...auto, out: 'stuck', quiet: 0, low: Infinity };
  const stance = careful && auto.quiet <= SQUAD.press ? 'careful' : 'aggressive';

  // Who is badly hurt, and nobody has said yet that it is all right to go on.
  const share = (kind: KindId) => {
    const m = now.world.squad.find((x) => x.kind === kind)!;
    return m.hp / m.maxHp;
  };
  const alive = now.world.squad.map((m) => m.kind);
  auto.asked = auto.asked.filter((k) => !k.startsWith('hurt:') || (alive.includes(k.slice(5) as KindId) && share(k.slice(5) as KindId) < SQUAD.well));
  const badly = alive.filter((k) => share(k) <= SQUAD.badly && !auto.asked.includes(`hurt:${k}`));
  const heal = orders.fight === 'careful' ? SQUAD.well : SQUAD.badly;
  if (alive.some((k) => share(k) <= heal)) {
    const flask = barTargets(now, 'flask', map);
    const o = 'options' in flask ? flask.options.find((x) => share(x.target as KindId) <= heal) : undefined;
    if (o) return end(o.choice, 'Using a salve');
  }
  const leaving = !!auto.out && auto.out !== 'done';
  if (badly.length && auto.out !== 'done' && auto.out !== 'told') {
    if (!hunted) {
      auto.asked = [...auto.asked, ...badly.map((k) => `hurt:${k}`)];
      if (auto.stops < SQUAD.stops) return ask('hurt', { who: badly });
      if (orders.leave === 'hurt') auto.out = 'hurt';
    } else if (orders.leave === 'hurt') auto.out = 'hurt';
  }

  // The boss of a mine or a great tree is asked about as soon as any of its room comes into sight. Waiting until it sees the boss, or picks it as
  // its next fight, is too late: a lynx hides until the squad is close enough to be noticed.
  const bottom = map.chambers.find((ch) => isBossRoom(ch.name));
  if (bottom && !auto.out && auto.stops < SQUAD.stops && !auto.asked.includes(`fight:${bottom.id}`) && bottom.hexes.some((h) => v.known.has(hexKey(h)))) {
    const boss = v.fight.units.find((u) => u.side === 'foe' && u.alive && homeOf(u.id) === bottom.id);
    if (boss && !v.hunters.includes(boss.id)) {
      auto.asked = [...auto.asked, `fight:${bottom.id}`];
      return ask('boss', { room: bottom.name, roomId: bottom.id });
    }
  }

  const hunting = v.foes.filter((u) => v.hunters.includes(u.id));
  const idle = Object.entries(auto.known).flatMap(([id, hex]) => {
    const u = v.fight.units.find((x) => x.id === id)!;
    return v.hunters.includes(id) ? [] : [{ ...u, hex }];
  });

  // On the way out it only fights what stands in its way.
  if (auto.out) {
    if (hexEquals(v.lead.hex, map.mouth)) return stay.level > 1 ? stairs(-1) : { s: withAuto(withNow(s, now), auto), do: 'out' };
    if (hunting.length && !leaving) return end(thrown(v) ?? planned(v, auto.known, stance), 'Fighting');
    const w = waysFrom(v, idle);
    if (hunted && leaving) now = pullBack(v, w);
    const go = walk(v, w, map.mouth);
    if (go !== WAIT) return end(go, hunting.length ? 'Pulling out' : 'Heading out');
    return end(hunting.length ? planned(v, auto.known, 'aggressive') : WAIT, 'Heading out');
  }

  // When its shots get it nowhere it goes up to what it fights, below.
  const closeIn = auto.quiet > SQUAD.blunt;
  if (hunting.length && !closeIn) {
    const c = thrown(v) ?? planned(v, auto.known, stance);
    if (c.type !== 'wait' || stance === 'careful') return end(c, 'Fighting');
  }

  // Creatures that hunt the squad out of its sight: a careful squad lets them come, a bold one goes after them.
  const chased = Object.entries(auto.known).filter(([id]) => v.hunters.includes(id));
  if (hunted && stance === 'careful' && !hunting.length && auto.quiet < SQUAD.patience) return end(WAIT, 'Waiting for them');

  const w = waysFrom(v, idle);
  const last = (id: string) => giant && homeOf(id) === HEART;
  const won = isWon(s);
  /** Goes for a creature: with a shot as soon as there is one, else a step closer. A creature that is fed has its roots gone for first. */
  const attack = (target: string, seenAt: Hex): Drive => {
    const whole = v.fight.units.find((u) => u.id === target)!;
    const roots = fedBy(v.fight, whole, (p) => !!auto.known[p.id] && Number.isFinite(costTo(v, w, auto.known[p.id])));
    const root = nearestOf(roots.map((p) => ({ id: p.id, hex: auto.known[p.id], cost: costTo(v, w, auto.known[p.id]) })));
    const [id, hex] = root ? [root.id, root.hex] : [target, seenAt];
    const room = homeOf(id) ?? '';
    const ch = chamberById(room, map)!;
    const worn = now.world.squad.some((m) => m.hp < m.maxHp * SQUAD.well);
    const key = `fight:${room}`;
    const { kind } = v.fight.units.find((u) => u.id === id)!;
    if (!hunted && auto.stops < SQUAD.stops && !auto.asked.includes(key) && (last(id) || worn)) {
      auto.asked = [...auto.asked, key];
      return ask(last(id) ? 'last' : 'fight', { room: ch.name, roomId: room });
    }
    const seen = v.foes.some((u) => u.id === id);
    // A rooted one reaches as far as the squad shoots, so it goes up close before that wakes it.
    const c = seen && (hunted || moves(kind)) ? planned(v, auto.known, 'aggressive', id) : WAIT;
    const other = c.type === 'wait' || ACTIONS[c.type].effect === 'move' || (hunted && c.target !== id);
    return end(other ? walk(v, w, hex) : c, `Going for the ${UNIT_KINDS[kind].name}`);
  };

  const chase = nearestOf(chased.map(([id, hex]) => ({ id, hex, cost: costTo(v, w, hex) - (UNIT_KINDS[v.fight.units.find((u) => u.id === id)!.kind].partOf ? 4 : 0) })));
  if (chase) return attack(chase.id, chase.hex);

  // Everything worth going for that it knows of.
  const all = orders.take === 'all';
  const lying = visibleFinds(corpse, map).map((f) => ({ hex: f.hex, room: f.chamber, cost: costTo(v, w, f.hex) })).filter((f) => f.cost > 0);
  const finds = lying.filter((f) => all || f.cost <= SQUAD.detour || f.room === auto.fetch);
  if (auto.fetch && !lying.some((f) => f.room === auto.fetch && Number.isFinite(f.cost))) auto.fetch = null;
  const find = nearestOf(finds);
  if (find && !all) return end(walk(v, w, find.hex), 'Picking something up');

  // The heart's creature has parts it feeds through: those first.
  const prey = idle.map((u) => ({ id: u.id, hex: u.hex, cost: costTo(v, w, u.hex) + (UNIT_KINDS[u.kind].partOf ? 0 : 1) }));
  const heart = nearestOf(prey.filter((x) => last(x.id)));
  const others = nearestOf(prey.filter((x) => !last(x.id) && (!giant || all)));

  // There is more to do past the stairs, once it is done here.
  const on = won && !!map.stairs && moreBeyond(s, all);
  const seenStairs = on && v.known.has(hexKey(map.stairs!));
  const goOnward = (): Drive => (hexEquals(v.lead.hex, map.stairs!) ? stairs(1) : end(walk(v, w, map.stairs!), 'Taking the stairs'));
  // It read at the entrance what an ordinary place holds, and what is left in a place that is cleared. Nobody knows that of
  // a new layer.
  const p = placeInside(s);
  const read = giant ? isCleared(s, p) : stay.level === 1 || stay.level <= clearedLayers(s, p);
  // A giant is won once its heart is down, with creatures maybe still about in its side rooms. What they would leave behind
  // is there to be carried out too.
  const uncleared = all ? map.chambers.filter((ch) => ch.fight?.loot.length && !corpse.cleared.includes(ch.id)) : [];
  const done = won && (!all || (read && !uncleared.length && !map.finds.some((f) => !corpse.taken.includes(f.id))));
  if (done && seenStairs) return goOnward();
  if (done && !on) auto.out = 'done';
  if (auto.out) return end(walk(v, waysFrom(v, idle), map.mouth), 'Heading out');

  if (!all && heart) return attack(heart.id, heart.hex);
  if (!all && others) return attack(others.id, others.hex);

  if (giant && !all && !won && auto.stops < SQUAD.stops - 1) {
    const side = nearestOf(lying.filter((f) => !auto.asked.includes(`side:${f.room}`)));
    if (side) {
      auto.asked = [...auto.asked, `side:${side.room}`];
      return ask('side', { room: chamberById(side.room, map)!.name, roomId: side.room });
    }
  }

  // A gap of a single hex is worth the walk only while it does not know where to go.
  const rim = edges(v, w).filter((e) => (!won && !heart) || e.dark > 1);
  // Going straight, it heads away from the entrance. Otherwise it takes what is near, and leaves small gaps for last.
  const worth = rim.map((e) => ({ ...e, cost: all ? e.cost + (e.dark < 2 ? 12 : 0) : 200 + e.cost - 2 * hexDistance(e.hex, map.mouth) + (e.dark < 2 ? 6 : 0) }));
  const held = auto.goal && worth.find((e) => hexEquals(e.hex, auto.goal!));
  const edge = held || nearestOf(worth);
  auto.goal = edge?.hex ?? null;
  const edgeCost = edge ? edge.cost : Infinity;
  if (all && find && find.cost <= edgeCost + SQUAD.known && find.cost <= (others?.cost ?? Infinity)) return end(walk(v, w, find.hex), 'Picking something up');
  if (others && others.cost <= edgeCost + SQUAD.known) return attack(others.id, others.hex);
  if (edge) return end(walk(v, w, edge.hex), 'Exploring');
  if (heart) return attack(heart.id, heart.hex);
  if (seenStairs) return goOnward();
  if (won && !uncleared.length) {
    auto.out = 'done';
    return end(walk(v, w, map.mouth), 'Heading out');
  }

  // Nothing left in sight, and not won or not every creature down: something hides, or has wandered off. It looks into cover, then through the rooms.
  const spots = v.board.layout.hexes.filter((h) => TERRAIN[v.board.cells[v.board.layout.index(h.q, h.r)].terrain].hides);
  const cover = nearestOf(spots.filter((h) => !auto.searched.includes(hexKey(h))).map((hex) => ({ hex, cost: costTo(v, w, hex) })));
  if (cover) return end(walk(v, w, cover.hex), 'Searching');
  const rooms = map.chambers.flatMap((ch) => {
    // A room with a creature and nothing to mark it is looked for where its creature stood.
    const hex = ch.at ?? (ch.fight ? ch.hexes[0] : undefined);
    return hex && v.known.has(hexKey(hex)) && ch.type !== 'entry' && !corpse.cleared.includes(ch.id) && !auto.searched.includes(`room:${ch.id}`) ? [{ id: ch.id, hex }] : [];
  });
  const room = nearestOf(rooms.map(({ id, hex }) => ({ id, hex, cost: costTo(v, w, hex) })));
  if (room) {
    if (hexDistance(room.hex, v.lead.hex) <= 1) auto.searched = [...auto.searched, `room:${room.id}`];
    return end(walk(v, w, room.hex), 'Searching');
  }
  // It has been everywhere. In a place that is won, what is left has got away.
  if (won) {
    auto.out = 'done';
    return end(walk(v, w, map.mouth), 'Heading out');
  }
  auto.searched = [];
  return end(WAIT, 'Searching');
}

export interface Ran {
  s: Econ;
  /** Why it came to a halt: a choice, the way out, nobody left, or only the end of what was asked for. */
  stop: 'ask' | 'out' | 'lost' | null;
  events: DungeonEvent[];
}

/** The squad goes on without anyone watching, until it stops or `enough` says so. */
export function runOn(s: Econ, enough: (now: Econ) => boolean = () => false): Ran {
  const events: DungeonEvent[] = [];
  while (s.inside?.auto?.on) {
    const map = mapOf(s, placeInside(s));
    const { now } = s.inside;
    if (!leaderTurn(now, map)) {
      const r = playOthers(now, map);
      events.push(...r.events);
      s = goOn(s, r.inside);
    } else {
      const d = drive(s);
      s = d.s;
      if (d.do === 'stairs') {
        if (enough(s)) break;
        continue;
      }
      if (d.do !== 'turn') return { s, stop: d.do, events };
      const r = playTurn(s.inside!.now, d.choice, map);
      events.push(...r.events);
      s = goOn(s, r.inside);
      if (s.inside) {
        const kinds = look(s.inside.now, map).foes.map((u) => u.kind);
        if (kinds.length) s = see(s, kinds);
      }
    }
    if (!s.inside) return { s, stop: 'lost', events };
    if (enough(s)) break;
  }
  return { s, stop: null, events };
}

/** Whether the squad can be sent into the place it stands at. */
export const canSend = (s: Econ, p: Parameters<typeof hasLeft>[1]) => s.at === p.at && !s.inside && (needsClearing(s, p) || hasLeft(s, p));
