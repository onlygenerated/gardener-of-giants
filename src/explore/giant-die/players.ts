import { createRng, type Rng } from '../../rng';
import { D, ITEMS, SIDES, doStrike, itemOf, newFight, rollOf, strikeOf, timesOf, type Fight, type Item, type ItemId, type Sign } from './rules';

// Scripted players, to see if planning pays. None of them knows what the giant rolls next. Run with `node tools/giant-die.mjs`.

type Row = (ItemId | null)[];
export type Player = (f: Fight, signs: Sign[], memo: Memo) => Row;
export interface Memo {
  rng: Rng;
  /** Which end it goes for: -1 down, 1 control. 0 is not chosen yet. */
  way: number;
  set?: ItemId[];
  row?: Row;
}
const usable = (f: Fight) => ITEMS.filter((x) => !f.rest[x.id]).map((x) => x.id);
const hands = (f: Fight) => f.hurt.filter((n) => !n).length;

/** What using an item now costs, in points of pull that it may give later. */
const PRICE: Record<ItemId, number> = { ember: 12, teeth: 10, point: 4, cord: 12, bell: 10, thread: 4, quill: 4, pearl: 4, amber: 9, echo: 9, drum: 1, veil: 5 };
const FOOT = 7;

/** The best row it can find by trying changes one by one from several starts. */
function search(f: Fight, signs: Sign[], from: ItemId[], rng: Rng, way: number, saves: number, foot: number): { row: Row; worth: number } {
  const most = hands(f);
  const need = D.bar - way * f.bar;
  const worthOf = (row: Row) => {
    const s = strikeOf(row, signs);
    const pull = s.pull * way;
    if (pull >= need) return 1000;
    let worth = pull;
    for (const b of s.beats) if (!s.kept.includes(b.id)) worth -= saves * PRICE[b.id];
    if (!s.veiled) for (const b of s.beats) if (signs[b.side] === 'foot') worth -= foot;
    return worth;
  };
  let best = { row: Array(SIDES).fill(null) as Row, worth: 0 };
  const pool = from.filter((id) => itemOf(id).kind !== (way < 0 ? 'soothe' : 'harm'));
  for (let start = 0; start < 14; start++) {
    let row: Row = Array(SIDES).fill(null);
    const bag = [...pool].sort(() => rng() - 0.5);
    for (const side of [0, 1, 2, 3, 4, 5].sort(() => rng() - 0.5).slice(0, most)) row[side] = bag.pop() ?? null;
    let worth = worthOf(row);
    for (let better = true; better; ) {
      better = false;
      const tries: Row[] = [];
      for (let i = 0; i < SIDES; i++) {
        for (let j = i + 1; j < SIDES; j++) tries.push(row.map((x, k) => (k === i ? row[j] : k === j ? row[i] : x)));
        if (row[i]) tries.push(row.map((x, k) => (k === i ? null : x)));
        if (row[i] || row.filter(Boolean).length < most) for (const id of pool) if (!row.includes(id)) tries.push(row.map((x, k) => (k === i ? id : x)));
      }
      for (const t of tries) {
        const w = worthOf(t);
        if (w > worth + 1e-9) [row, worth, better] = [t, w, true];
      }
    }
    if (worth > best.worth) best = { row, worth };
  }
  return best;
}
/** Goes for the end that looks better on the first turn, and stays with it. */
const pick = (m: Memo, go: (way: number) => { row: Row; worth: number }) => {
  if (m.way) return go(m.way).row;
  const [a, b] = [go(-1), go(1)];
  if (a.worth === b.worth) return a.row;
  m.way = a.worth > b.worth ? -1 : 1;
  return a.worth > b.worth ? a.row : b.row;
};

/** Plans the order, saves big items for good signs and keeps people off the feet. */
export const planner: Player = (f, signs, m) => pick(m, (way) => search(f, signs, usable(f), m.rng, way, 1, FOOT));
/** Plans the order, but saves nothing. */
export const spender: Player = (f, signs, m) => pick(m, (way) => search(f, signs, usable(f), m.rng, way, 0, FOOT));
/** Puts each item on the sign that suits it, and never thinks of the order or the next turn. */
export const matcher: Player = (f, signs, m) =>
  pick(m, (way) => {
    const row: Row = Array(SIDES).fill(null);
    let left = hands(f);
    let worth = 0;
    const own = usable(f).map(itemOf).filter((x) => x.kind === 'follow' || x.kind === (way < 0 ? 'harm' : 'soothe'));
    const size = (x: Item) => (x.id === 'bell' || x.id === 'teeth' ? D.each * 2 : x.rest === 2 ? D.big : D.small);
    const pairs = own.flatMap((x) => signs.map((s, side) => ({ x, side, n: size(x) * timesOf(x, way, s) - (s === 'foot' ? 8 : 0) }))).sort((a, b) => b.n - a.n);
    for (const p of pairs) if (left && p.n > 0 && !row[p.side] && !row.includes(p.x.id)) (row[p.side] = p.x.id), left--, (worth += p.n);
    // Whoever is left takes a helper to a side where no foot lands.
    for (const x of usable(f).filter((id) => itemOf(id).kind === 'help').sort(() => m.rng() - 0.5)) {
      const free = signs.flatMap((s, i) => (!row[i] && s !== 'foot' ? [i] : []));
      if (left && free.length) (row[free[Math.floor(m.rng() * free.length)]] = x), left--;
    }
    return { row, worth };
  });
/** Finds its best five on the first turn, and uses the same five whenever they are ready, on the best sides for them. */
export const repeater: Player = (f, signs, m) => {
  const row = pick(m, (way) => search(f, signs, m.set ? usable(f).filter((x) => m.set!.includes(x)) : usable(f), m.rng, way, 0, FOOT));
  m.set ??= row.filter((x): x is ItemId => !!x);
  return row;
};
/** The same, but only strikes once all five are back. */
export const waiter: Player = (f, signs, m) => (m.set && m.set.some((id) => f.rest[id]) ? Array(SIDES).fill(null) : repeater(f, signs, m));
/** The very same row every turn, with whatever of it is ready. */
export const copier: Player = (f, signs, m) => {
  m.row ??= pick(m, (way) => search(f, signs, usable(f), m.rng, way, 0, FOOT));
  let left = hands(f);
  return m.row.map((id) => (id && !f.rest[id] && left-- > 0 ? id : null));
};
export const only = (way: number, p: Player): Player => (f, signs, m) => ((m.way = way), p(f, signs, m));

export function playOut(seed: number, player: Player) {
  let f = newFight(seed);
  const m: Memo = { rng: createRng(seed * 31 + 5), way: 0 };
  const uses = {} as Record<ItemId, number>;
  const pulls: number[] = [];
  let hits = 0;
  while (!f.over) {
    const row = player(f, rollOf(f.seed, f.turn).signs, m);
    const who = f.hurt.flatMap((n, i) => (n ? [] : [i]));
    const before = f;
    f = doStrike({ ...f, at: row.map((id) => (id ? { who: who.shift()!, item: id } : null)) });
    for (const id of row) if (id) uses[id] = (uses[id] ?? 0) + 1;
    pulls.push(Math.abs(f.bar - before.bar));
    hits += f.hurt.filter(Boolean).length;
  }
  return { won: f.over !== 'lost', over: f.over, turns: f.turn, left: f.buildings, way: m.way, uses, pulls, hits };
}
