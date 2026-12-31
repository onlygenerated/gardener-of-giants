import { createRng } from '../../rng';
import type { PartId } from '../run/parts';

// The giant rolls, the squad answers. It stands in the middle of six sides. Each turn it rolls a moment: where it is weak, and
// where its attacks land. The player puts people and items on the sides, then strikes. It has one bar, its health. Below the
// mark on it, its rider sometimes leans out, and silk on both reins captures it. No drawing here, and all numbers are in D.

export const D = {
  health: 300,
  /** Below this part of its health the rider may lean out, and this is how often. It never does twice in a row. */
  mark: 0.3,
  leans: 0.33,
  buildings: 12,
  people: 5,
  silk: 4,
  belly: 3, hide: 0.5,
  /** The harm of big and small items, and of loose teeth for each item before them. */
  big: 10, small: 6, each: 3,
  amber: 1.5,
  /** Turns that small and big items miss after they are used. */
  restSmall: 1, restBig: 3,
  /** Turns a person who is hit misses, and how much longer an item rests that was used in spores. */
  hurt: 4, spores: 2,
  /** How often an attack lands on or next to a belly. The rest land anywhere. */
  near: 0.7,
};
export const SIDES = 6;
export const MARK = () => Math.round(D.health * D.mark);

/** Where it is weak or strong. */
export type Sign = 'belly' | 'hide' | 'reins' | 'none';
export const SIGNS: Record<Sign, { name: string; does: string }> = {
  belly: { name: 'Belly', does: `Harm from here counts ${D.belly}x` },
  hide: { name: 'Hide', does: `Thick. Harm from here counts ${D.hide}x` },
  reins: { name: 'Reins', does: 'Silk on both reins captures the giant' },
  none: { name: 'Nothing', does: 'Items work as normal from here' },
};
/** What it does back after a strike. `reach` is how many sides next to its own it hits too. Another giant can have a list of its own. */
export type AttackId = 'foot' | 'tail' | 'spores';
export const ATTACKS: Record<AttackId, { name: string; does: string; hits: boolean; reach: number; rests: number }> = {
  foot: { name: 'Foot', does: `Hits who is here. They miss ${D.hurt} turns`, hits: true, reach: 0, rests: 0 },
  tail: { name: 'Tail', does: 'Hits who is here and on both sides next to it (dashed)', hits: true, reach: 1, rests: 0 },
  spores: { name: 'Spores', does: `The item used here rests ${D.spores} turns longer`, hits: false, reach: 0, rests: D.spores },
};

export type MomentId = 'rears' | 'stumbles' | 'charges' | 'swings' | 'shakes' | 'leans';
export const MOMENTS: Record<MomentId, { name: string; signs: Sign[]; attacks: AttackId[] }> = {
  rears: { name: 'It rears up', signs: ['belly', 'belly', 'hide', 'none', 'none', 'none'], attacks: ['foot', 'foot'] },
  stumbles: { name: 'It stumbles', signs: ['belly', 'belly', 'hide', 'hide', 'none', 'none'], attacks: ['tail'] },
  charges: { name: 'It charges', signs: ['belly', 'hide', 'hide', 'none', 'none', 'none'], attacks: ['foot', 'foot', 'foot'] },
  swings: { name: 'It swings round', signs: ['belly', 'hide', 'none', 'none', 'none', 'none'], attacks: ['tail', 'foot'] },
  shakes: { name: 'It shakes', signs: ['belly', 'hide', 'hide', 'none', 'none', 'none'], attacks: ['spores', 'spores', 'tail'] },
  leans: { name: 'Its rider leans out', signs: ['reins', 'reins', 'belly', 'hide', 'none', 'none'], attacks: ['foot', 'tail'] },
};
const USUAL = (Object.keys(MOMENTS) as MomentId[]).filter((x) => x !== 'leans');

export type ItemId = Extract<PartId, 'ember' | 'teeth' | 'point' | 'quill' | 'pearl' | 'amber' | 'echo' | 'drum' | 'cord'>;
/** Silk is the one item there are several of, and each is used once. */
export const SILK: ItemId = 'cord';
export interface Item {
  id: ItemId;
  name: string;
  kind: 'harm' | 'help' | 'silk';
  big: boolean;
  does: string;
}
const item = (id: ItemId, name: string, kind: Item['kind'], big: boolean, does: string): Item => ({ id, name, kind, big, does });
export const ITEMS: Item[] = [
  item('ember', 'Ember tooth', 'harm', true, `${D.big} harm`),
  item('teeth', 'Loose teeth', 'harm', true, `${D.each} harm for each item before it`),
  item('point', 'Bone point', 'harm', false, `${D.small} harm`),
  item('quill', 'Curled quill', 'harm', false, `${D.small} harm`),
  item('pearl', 'Bog pearl', 'harm', false, `${D.small} harm`),
  item('amber', 'Amber lens', 'help', true, `The next item counts ${D.amber}x`),
  item('echo', 'Echo shell', 'help', true, 'Repeats the item before it from its own side, but not silk'),
  item('drum', 'Skin drum', 'help', false, 'The next item does not have to rest'),
  item(SILK, 'Silk', 'silk', false, 'Stops the attack on its side. Used once'),
];
const byId = new Map(ITEMS.map((x) => [x.id, x]));
export const itemOf = (id: ItemId) => byId.get(id)!;
export const restOf = (id: ItemId) => (itemOf(id).big ? D.restBig : D.restSmall);

export interface Roll {
  id: MomentId;
  signs: Sign[];
  attacks: (AttackId | null)[];
}
export interface Spot {
  who: number;
  item: ItemId | null;
}
export interface Fight {
  seed: number;
  turn: number;
  roll: Roll;
  health: number;
  buildings: number;
  /** Pieces of silk left, with those that lie on a side now. */
  silk: number;
  /** Turns until each is ready again. 0 is now. */
  rest: Record<ItemId, number>;
  hurt: number[];
  /** The six sides, clockwise from the head. */
  at: (Spot | null)[];
  over: null | 'killed' | 'captured' | 'lost';
}

/** What it does on a turn. It hangs on the seed, the turn, the turn before and whether it is below the mark. */
export function rollOf(seed: number, turn: number, low: boolean, before?: Roll): Roll {
  const rng = createRng(seed * 1009 + turn * 7919 + 17);
  const any = <T>(from: T[]) => from[Math.floor(rng() * from.length)];
  const out = rng() < D.leans;
  const from = USUAL.filter((x) => x !== before?.id);
  const id = low && out && before?.id !== 'leans' ? 'leans' : any(from);
  let signs: Sign[];
  // A belly never stays where it was, and few other signs do.
  do {
    signs = [...MOMENTS[id].signs];
    for (let i = SIDES - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [signs[i], signs[j]] = [signs[j], signs[i]];
    }
  } while (before && signs.some((x, i) => x === 'belly' && before.signs[i] === 'belly'));
  const attacks: Roll['attacks'] = Array(SIDES).fill(null);
  const all = [0, 1, 2, 3, 4, 5];
  const beside = (i: number, j: number) => [0, 1, SIDES - 1].includes((i - j + SIDES) % SIDES);
  for (const a of MOMENTS[id].attacks) {
    const free = all.filter((i) => !attacks[i]);
    const near = free.filter((i) => all.some((j) => signs[j] === 'belly' && beside(i, j)));
    attacks[any(rng() < D.near && near.length ? near : free)] = a;
  }
  return { id, signs, attacks };
}

export const newFight = (seed: number): Fight => ({
  seed, turn: 0, roll: rollOf(seed, 0, false), health: D.health, buildings: D.buildings, silk: D.silk,
  rest: Object.fromEntries(ITEMS.map((x) => [x.id, 0])) as Record<ItemId, number>,
  hurt: Array(D.people).fill(0),
  at: Array(SIDES).fill(null),
  over: null,
});

export interface Beat {
  side: number;
  id: ItemId;
  harm: number;
  /** What multiplied it. */
  sign: number;
  lens: number;
  /** For an echo, the item it repeated. */
  as?: ItemId;
}
export interface Strike {
  beats: Beat[];
  harm: number;
  /** Which beats use an item that does not have to rest. */
  kept: boolean[];
}
export const timesOf = (sign: Sign) => (sign === 'belly' ? D.belly : sign === 'hide' ? D.hide : 1);

/** Everything goes off clockwise from the head. */
export function strikeOf(items: (ItemId | null)[], signs: Sign[]): Strike {
  const out: Strike = { beats: [], harm: 0, kept: [] };
  let last: ItemId | null = null;
  let lens = 1;
  items.forEach((id, side) => {
    if (!id) return;
    const as: ItemId | null = id === 'echo' ? (last === SILK ? null : last) : id;
    const isHarm = !!as && itemOf(as).kind === 'harm';
    const sign = isHarm ? timesOf(signs[side]) : 1;
    const n = !isHarm ? 0 : as === 'teeth' ? D.each * out.beats.length : itemOf(as).big ? D.big : D.small;
    const harm = Math.round(n * sign * lens);
    out.kept.push(last === 'drum');
    out.beats.push({ side, id, harm, sign, lens, ...(id === 'echo' && as && { as }) });
    out.harm += harm;
    lens = as === 'amber' ? D.amber : 1;
    // An echo of a drum is a drum for what comes next.
    last = as ?? id;
  });
  return out;
}
/** The sides where someone would be hit, after silk has stopped what it can. */
export const dangerOf = (attacks: Roll['attacks'], silk: (side: number) => boolean) =>
  attacks.map((_, i) => attacks.some((a, j) => a && ATTACKS[a].hits && !silk(j) && [0, 1, SIDES - 1].includes((i - j + SIDES) % SIDES) && (i === j || ATTACKS[a].reach > 0)));

/** What a strike now would do. Nothing in it is random, so this is what happens. */
export function planOf(f: Fight) {
  const { signs, attacks } = f.roll;
  const items = f.at.map((x) => x?.item ?? null);
  const strike = strikeOf(items, signs);
  const health = Math.max(0, f.health - strike.harm);
  const isHeld = f.roll.id === 'leans' && signs.every((x, i) => x !== 'reins' || items[i] === SILK);
  const over: Fight['over'] = health <= 0 ? 'killed' : isHeld ? 'captured' : null;
  const silk = (i: number) => items[i] === SILK;
  const danger = dangerOf(attacks, silk);
  const hit = over ? [] : f.at.flatMap((x, i) => (x && danger[i] ? [x.who] : []));
  return { strike, health, over, hit, danger, stopped: attacks.map((a, i) => !!a && silk(i)) };
}

/** Items go off, the giant hits back, a building falls, and what was used rests. */
export function doStrike(f: Fight): Fight {
  if (f.over) return f;
  const { strike, health, over, hit } = planOf(f);
  const rest = { ...f.rest };
  for (const { id } of ITEMS) rest[id] = Math.max(0, rest[id] - 1);
  strike.beats.forEach(({ id, side }, i) => {
    const attack = f.roll.attacks[side];
    if (id !== SILK) rest[id] = (strike.kept[i] ? 0 : restOf(id)) + (attack && !over ? ATTACKS[attack].rests : 0);
  });
  const buildings = f.buildings - (over ? 0 : 1);
  const turn = f.turn + 1;
  const end = over ?? (buildings ? null : 'lost');
  return {
    ...f, health, rest, buildings, turn, over: end,
    silk: f.silk - strike.beats.filter((b) => b.id === SILK).length,
    hurt: f.hurt.map((n, who) => (hit.includes(who) ? D.hurt : Math.max(0, n - 1))),
    at: Array(SIDES).fill(null),
    roll: end ? f.roll : rollOf(f.seed, turn, health < MARK(), f.roll),
  };
}

// ---- putting people and items down ----

/** Silk needs `from`, the side it lies on, to tell the pieces apart. Without it, it is one from the satchel. */
export type Thing = { who: number } | { item: ItemId; from?: number };
const swap = (at: Fight['at'], a: number, b: number) => at.map((x, i) => (i === a ? at[b] : i === b ? at[a] : x));
export const waiting = (f: Fight) => f.hurt.flatMap((n, who) => (n || f.at.some((x) => x?.who === who) ? [] : [who]));
export const silkLeft = (f: Fight) => f.silk - f.at.filter((x) => x?.item === SILK).length;
export const ready = (f: Fight) => ITEMS.filter((x) => (x.id === SILK ? silkLeft(f) > 0 : !f.rest[x.id] && !f.at.some((y) => y?.item === x.id))).map((x) => x.id);

/** Moves a person or an item to a side, or with null back to the squad or the satchel. Gives the same fight back if it cannot. */
export function put(f: Fight, thing: Thing, to: number | null): Fight {
  if (f.over) return f;
  if ('who' in thing) {
    const from = f.at.findIndex((x) => x?.who === thing.who);
    if (f.hurt[thing.who] || from === (to ?? -1)) return f;
    if (to === null) return { ...f, at: f.at.map((x, i) => (i === from ? null : x)) };
    if (from >= 0) return { ...f, at: swap(f.at, from, to) };
    // Someone new takes the place, and the item that lay ready there.
    return { ...f, at: f.at.map((x, i) => (i === to ? { who: thing.who, item: x?.item ?? null } : x)) };
  }
  const { item } = thing;
  const from = item === SILK ? (thing.from ?? -1) : f.at.findIndex((x) => x?.item === item);
  if (f.rest[item] || from === (to ?? -1) || (item === SILK && from < 0 && !silkLeft(f))) return f;
  if (to === null) return { ...f, at: f.at.map((x, i) => (i === from ? { ...x!, item: null } : x)) };
  let at = f.at;
  if (!at[to]) {
    // An empty side: whoever holds it goes there, or else the next person who waits, or stands with empty hands.
    if (from >= 0) return { ...f, at: swap(at, from, to) };
    const idle = at.findIndex((x) => x && !x.item);
    const who = waiting(f)[0] ?? at[idle]?.who;
    if (who === undefined) return f;
    at = at.map((x, i) => (i === to ? { who, item: null } : x?.who === who ? null : x));
  }
  const had = at[to]!.item;
  return { ...f, at: at.map((x, i) => (i === to ? { ...x!, item } : i === from ? { ...x!, item: had } : x)) };
}
