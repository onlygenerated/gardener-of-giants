import { createRng, type Rng } from '../../rng';
import { ATTACKS, D, ITEMS, MARK, SIDES, SILK, dangerOf, doStrike, itemOf, newFight, restOf, strikeOf, timesOf, type Fight, type ItemId } from './rules';

// Scripted players, to see if planning pays and if silk is a real choice. None of them knows what the giant rolls next. Run
// with `node tools/giant-die.mjs`.

type Row = (ItemId | null)[];
export type Player = (f: Fight, memo: Memo) => Row;
export interface Memo {
  rng: Rng;
  set?: ItemId[];
  row?: Row;
}
const usable = (f: Fight) => ITEMS.filter((x) => x.id !== SILK && !f.rest[x.id]).map((x) => x.id);
const hands = (f: Fight) => f.hurt.filter((n) => !n).length;
const empty = (): Row => Array(SIDES).fill(null);

/** What using an item now costs, in harm it may do later: much for a big one, and little for a small one. */
const PRICE: Record<ItemId, number> = { ember: 14, teeth: 14, point: 4, quill: 4, pearl: 4, amber: 9, echo: 12, drum: 1, cord: 0 };
interface Aim {
  from: ItemId[];
  saves: boolean;
  /** Pieces of silk it may use now, and how much harm one has to be worth. */
  silk: number;
  silkPrice?: number;
  hit?: number;
  /** Already lying there, and not to be moved. */
  fixed?: Row;
  /** Harm it must stay below, so as not to kill. */
  most?: number;
}
/** The best row it can find by trying changes one by one from several starts. */
function search(f: Fight, rng: Rng, aim: Aim): { row: Row; worth: number } {
  const { signs, attacks } = f.roll;
  const { from: pool, silkPrice = 9, hit = Math.min(30, D.hurt * 5.5), fixed = empty() } = aim;
  const most = hands(f);
  const held = fixed.filter(Boolean).length;
  const worthOf = (row: Row) => {
    const s = strikeOf(row, signs);
    if (aim.most !== undefined && s.harm >= aim.most) return -1e6;
    if (s.harm >= f.health) return 1000;
    let worth = s.harm;
    const danger = dangerOf(attacks, (i) => row[i] === SILK);
    s.beats.forEach((b, i) => {
      if (danger[b.side]) worth -= hit;
      if (b.id === SILK) return void (worth -= fixed[b.side] ? 0 : silkPrice);
      const a = attacks[b.side];
      const per = PRICE[b.id] / restOf(b.id);
      if (aim.saves && !s.kept[i]) worth -= PRICE[b.id];
      if (a) worth -= ATTACKS[a].rests * per;
    });
    return worth;
  };
  let best = { row: fixed, worth: worthOf(fixed) };
  const sides = [0, 1, 2, 3, 4, 5].filter((i) => !fixed[i]);
  for (let start = 0; start < 12; start++) {
    let row: Row = [...fixed];
    const bag = [...pool].sort(() => rng() - 0.5);
    if (start) for (const side of [...sides].sort(() => rng() - 0.5).slice(0, most - held)) row[side] = bag.pop() ?? null;
    let worth = worthOf(row);
    for (let better = true; better; ) {
      better = false;
      const tries: Row[] = [];
      const silks = row.filter((x) => x === SILK).length - held;
      for (const i of sides) {
        for (const j of sides) if (j > i) tries.push(row.map((x, k) => (k === i ? row[j] : k === j ? row[i] : x)));
        if (row[i]) tries.push(row.map((x, k) => (k === i ? null : x)));
        if (!row[i] && row.filter(Boolean).length >= most) continue;
        for (const id of pool) if (!row.includes(id)) tries.push(row.map((x, k) => (k === i ? id : x)));
        if (silks < aim.silk && attacks[i] && row[i] !== SILK) tries.push(row.map((x, k) => (k === i ? SILK : x)));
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
const plan = (f: Fight, m: Memo, aim: Partial<Aim> = {}) => search(f, m.rng, { from: usable(f), saves: true, silk: 0, ...aim });

/** Goes for the kill. Uses silk on attacks from the start. */
export const killer: Player = (f, m) => plan(f, m, { silk: f.silk }).row;
/** The same, but never uses silk. */
export const bare: Player = (f, m) => plan(f, m).row;
/** The same as killer, but uses everything it can each turn. */
export const spender: Player = (f, m) => plan(f, m, { silk: f.silk, saves: false }).row;

const isLow = (f: Fight) => f.health < MARK();
const reins = (f: Fight): Row | null => (f.roll.id === 'leans' && f.silk >= 2 && hands(f) >= 2 ? f.roll.signs.map((s) => (s === 'reins' ? SILK : null)) : null);
/** Kills if it can, and captures if the chance comes by. Keeps two pieces of silk for it. */
export const taker: Player = (f, m) => reins(f) ?? plan(f, m, { silk: Math.max(0, f.silk - 2) }).row;
/** Wants the capture: below the mark it stops doing harm and waits for the rider, until few buildings are left. */
export const catcher = (keeps: number, until: number): Player => (f, m) => {
  const row = reins(f);
  if (row) return row;
  if (isLow(f) && f.silk >= 2 && f.buildings > until) return empty();
  return plan(f, m, { silk: Math.max(0, f.silk - keeps), ...(f.silk >= 2 && f.buildings > until && { most: f.health }) }).row;
};
/** Puts each item on the sign that suits it, away from attacks, and never thinks of the order or the next turn. */
export const matcher: Player = (f, m) => {
  const row = empty();
  const { signs, attacks } = f.roll;
  const danger = dangerOf(attacks, () => false);
  let left = hands(f);
  const own = usable(f).map(itemOf).filter((x) => x.kind === 'harm');
  const pairs = own.flatMap((x) => signs.map((s, side) => ({ x, side, n: (x.id === 'teeth' ? D.each * 2 : x.big ? D.big : D.small) * timesOf(s) - (danger[side] ? 11 : 0) }))).sort((a, b) => b.n - a.n);
  for (const p of pairs) if (left && p.n > 0 && !row[p.side] && !row.includes(p.x.id)) (row[p.side] = p.x.id), left--;
  for (const x of usable(f).filter((id) => itemOf(id).kind === 'help').sort(() => m.rng() - 0.5)) {
    const free = signs.flatMap((_, i) => (!row[i] && !danger[i] ? [i] : []));
    if (left && free.length) (row[free[Math.floor(m.rng() * free.length)]] = x), left--;
  }
  return row;
};
/** Finds its best five on the first turn, and uses the same five whenever they are ready, on the best sides for them. */
export const repeater: Player = (f, m) => {
  const { row } = plan(f, m, { saves: false, silk: f.silk, ...(m.set && { from: usable(f).filter((x) => m.set!.includes(x)) }) });
  m.set ??= row.filter((x): x is ItemId => !!x && x !== SILK);
  return row;
};

export function playOut(seed: number, player: Player) {
  let f = newFight(seed);
  const m: Memo = { rng: createRng(seed * 31 + 5) };
  const uses = {} as Record<ItemId, number>;
  let hits = 0;
  let low = 0;
  while (!f.over) {
    const row = player(f, m);
    const who = f.hurt.flatMap((n, i) => (n ? [] : [i]));
    if (isLow(f)) low++;
    f = doStrike({ ...f, at: row.map((id) => (id ? { who: who.shift()!, item: id } : null)) });
    for (const id of row) if (id) uses[id] = (uses[id] ?? 0) + 1;
    hits += f.hurt.filter((n) => n === D.hurt).length;
  }
  return { over: f.over, turns: f.turn, left: f.buildings, uses, hits, low };
}
