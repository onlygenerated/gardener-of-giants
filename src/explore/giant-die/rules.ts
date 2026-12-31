import { createRng } from '../../rng';
import type { PartId } from '../run/parts';

// The giant rolls, the squad answers. It stands in the middle of six sides. Each turn it rolls a moment, and every side shows a
// sign. The player puts people and items on the sides, then strikes. No drawing here, and every number is at the top.

export const D = {
  /** How far the bar goes each way. */
  bar: 210,
  buildings: 12,
  people: 5,
  belly: 3, ear: 2, reins: 3, hide: 0.5,
  /** What big and small items pull, and a bell or loose teeth for each item before them. */
  big: 8, small: 6, each: 2,
  amber: 1.5,
  /** Turns a person hit by a foot misses. */
  hurt: 2,
};
export const SIDES = 6;

export type Sign = 'foot' | 'belly' | 'ear' | 'reins' | 'hide' | 'none';
export const SIGNS: Record<Sign, { name: string; does: string }> = {
  foot: { name: 'Foot', does: 'Hits whoever stands here after your strike. They miss 2 turns' },
  belly: { name: 'Belly', does: `Harm from here counts ${D.belly}x` },
  ear: { name: 'Ear', does: `Soothing from here counts ${D.ear}x` },
  reins: { name: 'Reins', does: `Silk items soothe ${D.reins}x from here` },
  hide: { name: 'Thick hide', does: `Harm from here counts ${D.hide}x` },
  none: { name: 'Nothing', does: 'Items work as normal from here' },
};

export type MomentId = 'rears' | 'stumbles' | 'charges' | 'listens' | 'shakes' | 'leans';
export const MOMENTS: Record<MomentId, { name: string; signs: Sign[] }> = {
  rears: { name: 'It rears up', signs: ['belly', 'belly', 'foot', 'foot', 'hide', 'none'] },
  stumbles: { name: 'It stumbles', signs: ['belly', 'ear', 'none', 'none', 'none', 'hide'] },
  charges: { name: 'It charges', signs: ['foot', 'foot', 'foot', 'foot', 'hide', 'none'] },
  listens: { name: 'It listens', signs: ['ear', 'ear', 'ear', 'foot', 'hide', 'none'] },
  shakes: { name: 'It shakes', signs: ['hide', 'hide', 'foot', 'foot', 'reins', 'none'] },
  leans: { name: 'Its rider leans out', signs: ['reins', 'reins', 'foot', 'foot', 'belly', 'none'] },
};
const MOMENT_IDS = Object.keys(MOMENTS) as MomentId[];

export type ItemId = Extract<PartId, 'ember' | 'teeth' | 'point' | 'cord' | 'bell' | 'thread' | 'quill' | 'pearl' | 'amber' | 'echo' | 'veil' | 'drum'>;
export interface Item {
  id: ItemId;
  name: string;
  /** What it pulls toward. One that follows does what another item does, and a helper pulls nowhere. */
  kind: 'harm' | 'soothe' | 'follow' | 'help';
  silk?: boolean;
  /** Turns it misses after it is used. Small items 1, big ones 2. */
  rest: 1 | 2;
  does: string;
}
const item = (id: ItemId, name: string, kind: Item['kind'], rest: 1 | 2, does: string, silk = false): Item => ({ id, name, kind, rest, does, silk });
export const ITEMS: Item[] = [
  item('ember', 'Ember tooth', 'harm', 2, `${D.big} harm`),
  item('teeth', 'Loose teeth', 'harm', 2, `${D.each} harm for each item before it`),
  item('point', 'Bone point', 'harm', 1, `${D.small} harm`),
  item('cord', 'Silk cord', 'soothe', 2, `Silk. Soothes ${D.big}`, true),
  item('bell', 'Humming bell', 'soothe', 2, `Soothes ${D.each} for each item before it`),
  item('thread', 'Heart thread', 'soothe', 1, `Silk. Soothes ${D.small}`, true),
  item('quill', 'Curled quill', 'follow', 1, `${D.small} harm or soothing, like the item before it`),
  item('pearl', 'Bog pearl', 'follow', 1, `${D.small} harm or soothing, like the item after it`),
  item('amber', 'Amber lens', 'help', 2, `The next item counts ${D.amber}x`),
  item('echo', 'Echo shell', 'help', 2, 'Does what the item before it does, from its own side'),
  item('veil', 'Moss veil', 'help', 2, 'Feet hit no one this turn'),
  item('drum', 'Skin drum', 'help', 1, 'The next item does not have to rest'),
];
const byId = new Map(ITEMS.map((x) => [x.id, x]));
export const itemOf = (id: ItemId) => byId.get(id)!;

export interface Spot {
  who: number;
  item: ItemId | null;
}
export interface Fight {
  seed: number;
  turn: number;
  /** Below 0 is harm, above 0 is soothing. */
  bar: number;
  buildings: number;
  /** Turns until each is ready again. 0 is now. */
  rest: Record<ItemId, number>;
  hurt: number[];
  /** The six sides, clockwise from the head. */
  at: (Spot | null)[];
  over: null | 'down' | 'control' | 'lost';
}

/** The moment and the signs of a turn. They hang on the seed and the turn alone, so the same fight can be played again. */
export function rollOf(seed: number, turn: number): { id: MomentId; signs: Sign[] } {
  const rng = createRng(seed * 1009 + 17);
  let id: MomentId | null = null;
  let signs: Sign[] = [];
  for (let t = 0; t <= turn; t++) {
    const from = MOMENT_IDS.filter((x) => x !== id);
    id = from[Math.floor(rng() * from.length)];
    const before = signs;
    // No more than one side keeps its sign from the turn before.
    do {
      signs = [...MOMENTS[id].signs];
      for (let i = SIDES - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [signs[i], signs[j]] = [signs[j], signs[i]];
      }
    } while (signs.filter((x, i) => x === before[i]).length > 1);
  }
  return { id: id!, signs };
}

export const newFight = (seed: number): Fight => ({
  seed, turn: 0, bar: 0, buildings: D.buildings,
  rest: Object.fromEntries(ITEMS.map((x) => [x.id, 0])) as Record<ItemId, number>,
  hurt: Array(D.people).fill(0),
  at: Array(SIDES).fill(null),
  over: null,
});

export interface Beat {
  side: number;
  id: ItemId;
  /** What it did: below 0 is harm, above 0 is soothing. */
  pull: number;
  /** What multiplied it. */
  sign: number;
  lens: number;
  /** For an echo, the item it repeated. */
  as?: ItemId;
}
export interface Strike {
  beats: Beat[];
  pull: number;
  /** Items that do not have to rest. */
  kept: ItemId[];
  veiled: boolean;
}

/** How many times an item counts from a side with this sign. `way` is -1 for harm and 1 for soothing. */
export function timesOf(it: Item, way: number, sign: Sign): number {
  if (!way) return 1;
  if (way < 0) return sign === 'belly' ? D.belly : sign === 'hide' ? D.hide : 1;
  return sign === 'ear' ? D.ear : sign === 'reins' && it.silk ? D.reins : 1;
}
const WAY = { harm: -1, soothe: 1, follow: 0, help: 0 };

/** Everything goes off clockwise from the head. */
export function strikeOf(items: (ItemId | null)[], signs: Sign[]): Strike {
  const out: Strike = { beats: [], pull: 0, kept: [], veiled: false };
  const all = items.flatMap((id, side) => (id ? [{ id, side }] : []));
  // An echo stands for what went off before it. Then each has a way of its own, except the two that take it from others.
  const as = all.map((x, i) => (x.id === 'echo' ? (all[i - 1]?.id ?? null) : x.id));
  const own = as.map((id) => (id ? WAY[itemOf(id).kind] : 0));
  let lens = 1;
  all.forEach(({ id, side }, i) => {
    const it = as[i] && itemOf(as[i]);
    // Helpers in between do not matter.
    const way = as[i] === 'quill' ? (own.slice(0, i).reverse().find(Boolean) ?? 0) : as[i] === 'pearl' ? (own.slice(i + 1).find(Boolean) ?? 0) : own[i];
    const sign = it ? timesOf(it, way, signs[side]) : 1;
    const n = as[i] === 'bell' || as[i] === 'teeth' ? D.each * i : it?.rest === 2 ? D.big : D.small;
    const pull = way * Math.round(n * sign * lens);
    if (as[i - 1] === 'drum') out.kept.push(id);
    out.beats.push({ side, id, pull, sign, lens, ...(id === 'echo' && as[i] && { as: as[i]! }) });
    out.pull += pull;
    lens = as[i] === 'amber' ? D.amber : 1;
    if (id === 'veil') out.veiled = true;
  });
  return out;
}
const clamp = (n: number) => Math.max(-D.bar, Math.min(D.bar, n));

/** What a strike now would do. Nothing in it is random, so this is what happens. */
export function planOf(f: Fight) {
  const { signs } = rollOf(f.seed, f.turn);
  const strike = strikeOf(f.at.map((x) => x?.item ?? null), signs);
  const bar = clamp(f.bar + strike.pull);
  const over: Fight['over'] = bar <= -D.bar ? 'down' : bar >= D.bar ? 'control' : null;
  const hit = strike.veiled || over ? [] : f.at.flatMap((x, i) => (x && signs[i] === 'foot' ? [x.who] : []));
  return { signs, strike, bar, over, hit };
}

/** Items go off, feet come down, a building falls, and what was used rests. */
export function doStrike(f: Fight): Fight {
  if (f.over) return f;
  const { strike, bar, over, hit } = planOf(f);
  const rest = { ...f.rest };
  for (const { id } of ITEMS) rest[id] = Math.max(0, rest[id] - 1);
  for (const { id } of strike.beats) rest[id] = strike.kept.includes(id) ? 0 : itemOf(id).rest;
  const hurt = f.hurt.map((n, who) => (hit.includes(who) ? D.hurt : Math.max(0, n - 1)));
  const buildings = f.buildings - (over ? 0 : 1);
  return {
    ...f, bar, rest, hurt, buildings, turn: f.turn + 1,
    at: Array(SIDES).fill(null),
    over: over ?? (buildings ? null : 'lost'),
  };
}

// ---- putting people and items down ----

export type Thing = { who: number } | { item: ItemId };
const swap = (at: Fight['at'], a: number, b: number) => at.map((x, i) => (i === a ? at[b] : i === b ? at[a] : x));
export const waiting = (f: Fight) => f.hurt.flatMap((n, who) => (n || f.at.some((x) => x?.who === who) ? [] : [who]));
export const ready = (f: Fight) => ITEMS.filter((x) => !f.rest[x.id] && !f.at.some((y) => y?.item === x.id)).map((x) => x.id);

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
  const from = f.at.findIndex((x) => x?.item === item);
  if (f.rest[item] || from === (to ?? -1)) return f;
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
