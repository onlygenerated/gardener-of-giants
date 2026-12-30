import { dangerOf, layerToClear } from '../../src/econ/depths';
import { healthNow, healthOf, isCleared, leftAt, needsClearing, placeHere, squadOf, strengthOf, type Econ } from '../../src/econ/economy';
import { enter, leave } from '../../src/econ/inside';
import { FIRST_ORDERS, answer, answersTo, runOn, sendIn } from '../../src/econ/squad';
import type { Place } from '../../src/econ/world';
import { turnsIn } from '../econBot';

// One real visit to a place: the squad that clears places by itself in the game (src/econ/squad.ts) goes in and fights every
// turn, by the orders it starts the game with, and rests whenever it is asked. It knows only what it has seen. What came of it is noted, for the odds the many scripted runs use (odds.ts).

export const KINDS = ['near', 'harder', 'wild', 'levels', 'giant'] as const;
export type Kind = (typeof KINDS)[number];
/** near: the easy ones by camp. harder: the harder ones by camp. wild: farther out. levels: down a mine or up a great tree. */
export const kindOf = (s: Econ, p: Place): Kind => (p.corpse !== undefined ? 'giant' : layerToClear(s, p) > 1 ? 'levels' : dangerOf(s, p) > 2 ? 'wild' : dangerOf(s, p) > 0 ? 'harder' : 'near');

/** How a squad stood at an entrance, and what came of it. */
export interface Visit {
  kind: Kind;
  /** The squad's strength over the place's danger. */
  over: number;
  /** How many went in, and the share of their health they had. */
  size: number;
  fit: number;
  /** Whether it had been tried before. */
  again: boolean;
  won: boolean;
  /** For each who went in, the leader first: the share of all their health they lost in there. -1: they fell. */
  lost: number[];
  /** What each used in fights, which trains them: s for blows, a for shots, k for things out of the bag. */
  used: string[];
  /** Turns it took, against the shortcut's guess, and the share of what lay there that was carried out. */
  time: number;
  carried: number;
}

/** What a scripted player remembers on top of the game: how often it came out of a place without winning it, how strong it was then, and the luck of this run. */
export interface Memory {
  luck: number;
  /** Visits to places so far. */
  visits: number;
  tried: Record<number, { times: number; over: number; size: number }>;
}
export const memoryOf = (s: Econ): Memory => (s as Econ & { memory?: Memory }).memory ?? { luck: 0, visits: 0, tried: {} };
export const remember = <T extends Econ>(s: T, more: Partial<Memory>): T => ({ ...s, memory: { ...memoryOf(s), ...more } });
export const triesAt = (s: Econ, p: Place) => memoryOf(s).tried[p.id]?.times ?? 0;

export const standing = (s: Econ, p: Place) => {
  const squad = squadOf(s);
  const [now, all] = [squad.reduce((n, x) => n + healthNow(s, x), 0), squad.reduce((n, x) => n + healthOf(s, x), 0)];
  return { kind: kindOf(s, p), over: strengthOf(s) - dangerOf(s, p), size: squad.length, fit: now / all, again: triesAt(s, p) > 0 };
};

const units = (a: Partial<Record<string, number>>) => Object.values(a).reduce<number>((n, x) => n + x!, 0);
const round = (n: number) => Math.round(n * 100) / 100;

/** Fights through the place the squad stands at, and is out again. */
export function fightHere(s: Econ): { s: Econ; visit: Visit } {
  const p = placeHere(s)!;
  const before = standing(s, p);
  const squad = squadOf(s);
  const guess = turnsIn(s, p);
  const lay = units(leftAt(s, p));
  const layer = layerToClear(s, p);
  let n = sendIn(enter(s), FIRST_ORDERS);
  if (!n.inside) throw new Error(`The squad cannot go into place ${p.id} of map ${s.seed}`);
  for (;;) {
    let steps = 0;
    const r = runOn(n, () => ++steps > 20_000);
    n = r.s;
    if (r.stop !== 'ask') break;
    const can = answersTo(n);
    n = answer(n, can.includes('rest') ? 'rest' : 'on');
  }
  const { did } = n.outing;
  const health = n.inside?.now.world.squad;
  const turn = n.turn;
  const out = leave(n);
  const lost = squad.map((x) => {
    const m = health?.find((y) => y.kind === x.id);
    return m ? round(Math.max(0, healthNow(s, x) - m.hp) / healthOf(s, x)) : -1;
  });
  const won = isCleared(out, p) && (!needsClearing(out, p) || layerToClear(out, p) > layer);
  const carried = lay ? Math.max(0, 1 - units(leftAt(out, p, layer)) / lay) : 0;
  return { s: out, visit: { ...before, won, lost, used: squad.map((x) => (did[x.id] ?? []).map((a) => a[0]).join('')), time: round((turn - s.turn) / guess), carried: health ? round(carried) : 0 } };
}
