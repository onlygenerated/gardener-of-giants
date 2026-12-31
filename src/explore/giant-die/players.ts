import { createRng, type Rng } from '../../rng';
import { ATTACKS, MARK, SIDES, SILK, SQUAD, doStrike, harmOf, itemOf, newFight, planOf, restOf, silkLeft, timesOf, type Fight, type ItemId } from './rules';

// Scripted players, to see if planning, moving and using people's strengths pay, and if silk is a real choice. None of them
// knows what the giant rolls next. Run with `node tools/giant-die.mjs`.

type At = Fight['at'];
export type Player = (f: Fight, memo: Memo) => At;
export interface Memo {
  rng: Rng;
  set?: ItemId[];
}
const usable = (f: Fight) => f.satchel.filter((id) => !f.rest[id]);

/** What using an item now costs, in harm it may do later: much for a big one, and little for a small one. */
export const PRICE: Record<ItemId, number> = { ember: 28, teeth: 26, wound: 24, rot: 18, amber: 20, echo: 29, veil: 18, thread: 6, point: 8, quill: 10, pearl: 12, spore: 15, bell: 15, borer: 5, drum: 4, cord: 0 };
/** What the player thinks other things are worth, in harm. */
export const WORTH = { silk: 9, wound: 9, last: 30, building: 16, stun: 2, kept: 3 };
interface Aim {
  from: ItemId[];
  saves: boolean;
  moves: boolean;
  /** False for one who does not know what each person is good at. */
  strengths: boolean;
  /** False for one who looks at each item by itself, and not at what comes before it. */
  order: boolean;
  /** Pieces of silk it may use now. */
  silk: number;
  /** Has to hold both reins, if it can. */
  reins: boolean;
  /** Must not kill. */
  spares: boolean;
}
/** The best way to stand and hold items it can find, by trying changes one by one from several starts. */
function plan(f: Fight, m: Memo, given: Partial<Aim> = {}): At {
  const { rng } = m;
  const aim: Aim = { from: usable(f), saves: true, moves: true, strengths: true, order: true, silk: 0, reins: false, spares: false, ...given };
  const { signs, attacks } = f.roll;
  // One who does not know the strengths plans as if everyone were Dot, only without her strength either.
  const { strengths } = aim;
  const worthOf = (at: At) => {
    const p = planOf({ ...f, at });
    let harm = p.strike.harm;
    if (!strengths) harm = p.strike.beats.reduce((n, b) => n + b.harm / b.hand, 0);
    if (!aim.order) {
      harm = 0;
      at.forEach((x, i) => {
        if (!x?.item || x.item === SILK) return;
        const own = harmOf(f, x.item, 2, !!attacks[i]);
        harm += own ? own * timesOf(signs[i]) : 3;
      });
    }
    if (p.over === 'killed') return aim.spares ? -1e6 : 1000;
    if (p.over === 'captured') return aim.reins ? 2000 : -1e6;
    let worth = harm;
    p.strike.beats.forEach((b, i) => {
      const who = at[b.side]!.who;
      if (b.id === SILK) return void (worth -= strengths && SQUAD[who].strength === 'silk' && !f.silkBack && p.stopped[b.side] ? 1 : WORTH.silk);
      const isFree = p.strike.kept[i] || (strengths && SQUAD[who].strength === 'quick' && !itemOf(b.id).big);
      if (aim.saves && !isFree) worth -= PRICE[b.id] + (b.id === 'pearl' ? f.kept * WORTH.kept : 0);
      const a = attacks[b.side];
      if (a) worth -= (ATTACKS[a].rests * PRICE[b.id]) / restOf(b.id);
    });
    at.forEach((x, i) => {
      if (!x) return;
      const n = p.strike.veiled[i] ? 0 : p.lands[i].wounds;
      if (p.heals[x.who]) worth += f.squad[x.who] === 1 ? WORTH.last / 2 : WORTH.wound;
      // Whoever has more health left can take it better. One who ignores strengths still sees the bars.
      if (n) worth -= f.squad[x.who] <= n ? WORTH.last : (WORTH.wound * 3) / f.squad[x.who];
      if (p.lands[i].stuns && !p.strike.veiled[i] && !(strengths && SQUAD[x.who].strength === 'steady')) worth -= WORTH.stun;
    });
    return worth - (p.falls - 1) * WORTH.building;
  };
  const bare: At = f.at.map((x) => x && { who: x.who, item: null });
  const free = [...Array(SIDES).keys()].filter((i) => !bare[i] || !f.stunned[bare[i].who]);
  let best = { at: bare, worth: worthOf(bare) };
  for (let start = 0; start < 9; start++) {
    let at = bare;
    if (start) {
      const bag = [...aim.from].sort(() => rng() - 0.5);
      at = at.map((x) => x && { who: x.who, item: bag.pop() ?? null });
      if (aim.moves && free.length > 1) for (let n = 0; n < 4; n++) at = swapped(at, free[Math.floor(rng() * free.length)], free[Math.floor(rng() * free.length)]);
      if (aim.reins && start > 2) at = at.map((x, i) => (x && signs[i] === 'reins' ? { ...x, item: SILK } : x?.item === SILK ? { ...x, item: null } : x));
    }
    let worth = worthOf(at);
    for (let better = true; better; ) {
      better = false;
      const tries: At[] = [];
      const has = (id: ItemId) => at.some((x) => x?.item === id);
      const silks = at.filter((x) => x?.item === SILK).length;
      for (let i = 0; i < SIDES; i++) {
        for (let j = i + 1; j < SIDES; j++) {
          if (aim.moves && free.includes(i) && free.includes(j)) tries.push(swapped(at, i, j));
          const [a, b] = [at[i], at[j]];
          if (a && b && a.item !== b.item) tries.push(at.map((x, k) => (k === i ? { ...a, item: b.item } : k === j ? { ...b, item: a.item } : x)));
        }
        const here = at[i];
        if (!here) continue;
        const give = (item: ItemId | null) => tries.push(at.map((x, k) => (k === i ? { ...here, item } : x)));
        if (here.item) give(null);
        for (const id of aim.from) if (!has(id)) give(id);
        if (here.item !== SILK && silks < (aim.reins ? f.silk : aim.silk) && (attacks[i] || signs[i] === 'reins')) give(SILK);
      }
      for (const t of tries) {
        const w = worthOf(t);
        if (w > worth + 1e-9) [at, worth, better] = [t, w, true];
      }
    }
    if (worth > best.worth) best = { at, worth };
  }
  return best.at;
}
const swapped = (at: At, i: number, j: number): At => at.map((x, k) => (k === i ? at[j] : k === j ? at[i] : x));

/** Goes for the kill. Moves people, uses their strengths, and uses silk on attacks from the start. */
export const killer: Player = (f, m) => plan(f, m, { silk: silkLeft(f) });
export const still: Player = (f, m) => plan(f, m, { silk: silkLeft(f), moves: false });
export const blind: Player = (f, m) => plan(f, m, { silk: silkLeft(f), strengths: false });
export const bare: Player = (f, m) => plan(f, m);
export const spender: Player = (f, m) => plan(f, m, { silk: silkLeft(f), saves: false });

/** Moves people to the best sides for their items and out of harm, but never thinks of the order, or of later. */
export const simple: Player = (f, m) => plan(f, m, { silk: silkLeft(f), strengths: false, saves: false, order: false });
/** The same, but it keeps items for a better turn. */
export const thrifty: Player = (f, m) => plan(f, m, { silk: silkLeft(f), strengths: false, order: false });

const canHold = (f: Fight) => f.roll.id === 'leans' && f.silk >= 2;
/** Kills if it can, and captures if the chance comes by. Keeps two pieces of silk for it. */
export const taker: Player = (f, m) => plan(f, m, { silk: Math.max(0, f.silk - 2), reins: canHold(f) });
/** Wants the capture: it never kills until few buildings are left, and waits for the rider below the mark. */
export const catcher = (until: number): Player => (f, m) => {
  const waits = f.silk >= 2 && f.buildings > until;
  return plan(f, m, { silk: Math.max(0, f.silk - 2), reins: canHold(f), spares: waits, ...(waits && f.health < MARK() && { from: [] }) });
};
/** Gives each item to who stands on the side that suits it, and never moves anyone or thinks of the order. */
export const matcher: Player = (f, m) => {
  const at = f.at.map((x) => x && { who: x.who, item: null as ItemId | null });
  const own = usable(f).map(itemOf);
  const pairs = own.filter((x) => x.kind === 'harm').flatMap((x) => f.roll.signs.map((s, i) => ({ id: x.id, i, n: harmOf(f, x.id, 2, !!f.roll.attacks[i]) * timesOf(s) }))).sort((a, b) => b.n - a.n);
  for (const p of pairs) if (at[p.i] && !at[p.i]!.item && !at.some((x) => x?.item === p.id)) at[p.i]!.item = p.id;
  for (const x of own.filter((y) => y.kind === 'help').sort(() => m.rng() - 0.5)) {
    const spot = at.find((y) => y && !y.item);
    if (spot) spot.item = x.id;
  }
  return at;
};
/** Finds its best five on the first turn, and uses the same five whenever they are ready, in the best way it can. */
export const repeater: Player = (f, m) => {
  const at = plan(f, m, { saves: false, silk: silkLeft(f), ...(m.set && { from: usable(f).filter((x) => m.set!.includes(x)) }) });
  m.set ??= at.flatMap((x) => (x?.item && x.item !== SILK ? [x.item] : []));
  return at;
};

export function playOut(seed: number, player: Player) {
  let f = newFight(seed);
  const m: Memo = { rng: createRng(seed * 31 + 5) };
  let [wounds, stuns, moved, extra] = [0, 0, 0, 0];
  /** The items of each strike, and the harm each one did in all. */
  const used: ItemId[][] = [];
  const harm: Partial<Record<ItemId, number>> = {};
  while (!f.over) {
    const at = player(f, m);
    for (const [i, x] of at.entries()) if (x && f.at[i]?.who !== x.who) {
      if (f.stunned[x.who]) throw new Error(`moved ${SQUAD[x.who].name}, who is stunned`);
      moved++;
    }
    const before = f;
    used.push(at.flatMap((x) => (x?.item ? [x.item] : [])));
    for (const b of planOf({ ...f, at }).strike.beats) harm[b.id] = (harm[b.id] ?? 0) + b.harm;
    f = doStrike({ ...f, at });
    wounds += before.squad.reduce((n, x, i) => n + x - f.squad[i], 0);
    stuns += f.stunned.filter(Boolean).length;
    extra += Math.max(0, before.buildings - f.buildings - 1);
  }
  return { satchel: f.satchel, used, harm, over: f.over, turns: f.turn, left: f.buildings, wounds, stuns, moved, extra, out: f.squad.filter((n) => !n).length };
}
