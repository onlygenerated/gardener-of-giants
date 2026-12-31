import { createRng } from '../../rng';
import type { PartId } from '../run/parts';

// The giant rolls, the squad answers. It stands in the middle of six sides. Each turn it rolls a moment: where it is weak, and
// where its attacks land. Five people
// always stand around it. The player moves them, gives them items, then strikes. It has one bar, its health. Below the
// mark on it, its rider sometimes leans out, and silk on both reins captures it. No drawing here, and all numbers are in D.

export const D = {
  health: 400,
  /** Below this part of its health the rider may lean out, and this is how often. It never does twice in a row. */
  mark: 0.3,
  leans: 0.33,
  buildings: 12,
  silk: 4,
  belly: 3, hide: 0.5,
  /** The harm of big and small items, and of loose teeth for each item before them. */
  big: 10, small: 6, each: 3,
  amber: 1.5,
  /** Turns that small and big items miss after they are used. */
  restSmall: 1, restBig: 3,
  /** How much longer an item rests that was used in spores. */
  spores: 2,
  /** What Ana's big items count. */
  ana: 1.5,
  /** How often an attack lands on or next to a belly. The rest land anywhere. */
  near: 0.7,
};
export const SIDES = 6;
/** The squad. Each has segments of health and one strength. */
export type Strength = 'big' | 'tough' | 'silk' | 'steady' | 'quick';
export const SQUAD: { name: string; color: string; health: number; strength: Strength; does: string }[] = [
  { name: 'Ana', color: '#d9b48a', health: 3, strength: 'big', does: `Big items do ${D.ana}x harm` },
  { name: 'Bo', color: '#a9bd8c', health: 4, strength: 'tough', does: 'Has 4 health, not 3' },
  { name: 'Cy', color: '#9db7b4', health: 3, strength: 'silk', does: 'Gets the first silk back that stops an attack' },
  { name: 'Dot', color: '#d6a5a0', health: 3, strength: 'steady', does: 'Cannot be stunned' },
  { name: 'Eli', color: '#c3aed6', health: 3, strength: 'quick', does: 'Small items do not have to rest' },
];
const has = (who: number, x: Strength) => SQUAD[who].strength === x;
export const MARK = () => Math.round(D.health * D.mark);

/** Where it is weak or strong. */
export type Sign = 'belly' | 'hide' | 'reins' | 'none';
export const SIGNS: Record<Sign, { name: string; does: string }> = {
  belly: { name: 'Belly', does: `Harm from here counts ${D.belly}x` },
  hide: { name: 'Hide', does: `Thick. Harm from here counts ${D.hide}x` },
  reins: { name: 'Reins', does: 'Silk on both reins captures the giant' },
  none: { name: 'Nothing', does: 'Items work as normal from here' },
};
/** What it does back after a strike. `reach` is how many sides next to its own it lands on too. Another giant can have a list of its own. */
export type AttackId = 'foot' | 'tail' | 'spores';
export const ATTACKS: Record<AttackId, { name: string; does: string; wounds: number; stuns: boolean; reach: 0 | 1; rests: number }> = {
  foot: { name: 'Foot', does: 'Takes 1 health from who is here', wounds: 1, stuns: false, reach: 0, rests: 0 },
  tail: { name: 'Tail', does: 'Stuns who is here and on both sides next to it for 1 turn', wounds: 0, stuns: true, reach: 1, rests: 0 },
  spores: { name: 'Spores', does: `The item used here rests ${D.spores} turns longer`, wounds: 0, stuns: false, reach: 0, rests: D.spores },
};

export type MomentId = 'rears' | 'stumbles' | 'charges' | 'swings' | 'shakes' | 'leans';
export const MOMENTS: Record<MomentId, { name: string; signs: Sign[]; attacks: AttackId[] }> = {
  rears: { name: 'It rears up', signs: ['belly', 'belly', 'hide', 'none', 'none', 'none'], attacks: ['foot', 'foot', 'spores'] },
  stumbles: { name: 'It stumbles', signs: ['belly', 'belly', 'hide', 'hide', 'none', 'none'], attacks: ['tail', 'foot'] },
  charges: { name: 'It charges', signs: ['belly', 'hide', 'hide', 'none', 'none', 'none'], attacks: ['foot', 'foot', 'foot'] },
  swings: { name: 'It swings round', signs: ['belly', 'hide', 'none', 'none', 'none', 'none'], attacks: ['tail', 'foot', 'foot'] },
  shakes: { name: 'It shakes', signs: ['belly', 'hide', 'hide', 'none', 'none', 'none'], attacks: ['spores', 'spores', 'tail', 'foot'] },
  leans: { name: 'Its rider leans out', signs: ['reins', 'reins', 'belly', 'hide', 'none', 'none'], attacks: ['foot', 'foot', 'tail'] },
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
  /** Health of each person. At 0 they are out of the fight. */
  squad: number[];
  /** Who cannot be moved this turn. */
  stunned: boolean[];
  /** Cy has had a silk back. */
  silkBack: boolean;
  /** Who stands on the six sides, clockwise from the head. */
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

/** Everyone on a side of their own, in an order that hangs on the seed. */
function startAt(seed: number): Fight['at'] {
  const rng = createRng(seed * 4241 + 3);
  const at: Fight['at'] = Array.from({ length: SIDES }, (_, i) => (i < SQUAD.length ? { who: i, item: null } : null));
  for (let i = SIDES - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [at[i], at[j]] = [at[j], at[i]];
  }
  return at;
}

export const newFight = (seed: number): Fight => ({
  seed, turn: 0, roll: rollOf(seed, 0, false), health: D.health, buildings: D.buildings, silk: D.silk,
  rest: Object.fromEntries(ITEMS.map((x) => [x.id, 0])) as Record<ItemId, number>,
  squad: SQUAD.map((x) => x.health),
  stunned: SQUAD.map(() => false),
  silkBack: false,
  at: startAt(seed),
  over: null,
});

export interface Beat {
  side: number;
  id: ItemId;
  harm: number;
  /** What multiplied it. */
  sign: number;
  lens: number;
  /** What Ana makes of it. */
  hand: number;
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
export function strikeOf(at: Fight['at'], signs: Sign[]): Strike {
  const out: Strike = { beats: [], harm: 0, kept: [] };
  let last: ItemId | null = null;
  let lens = 1;
  at.forEach((spot, side) => {
    const id = spot?.item;
    if (!id) return;
    const as: ItemId | null = id === 'echo' ? (last === SILK ? null : last) : id;
    const isHarm = !!as && itemOf(as).kind === 'harm';
    const sign = isHarm ? timesOf(signs[side]) : 1;
    const n = !isHarm ? 0 : as === 'teeth' ? D.each * out.beats.length : itemOf(as).big ? D.big : D.small;
    const hand = isHarm && itemOf(id).big && has(spot.who, 'big') ? D.ana : 1;
    const harm = Math.round(n * sign * lens * hand);
    out.kept.push(last === 'drum');
    out.beats.push({ side, id, harm, sign, lens, hand, ...(id === 'echo' && as && { as }) });
    out.harm += harm;
    lens = as === 'amber' ? D.amber : 1;
    // An echo of a drum is a drum for what comes next.
    last = as ?? id;
  });
  return out;
}
/** What lands on each side, after silk has stopped what it can. */
export const landsOn = (attacks: Roll['attacks'], silk: (side: number) => boolean) =>
  attacks.map((_, i) => {
    const out = { wounds: 0, stuns: false };
    for (const by of [0, 1, SIDES - 1]) {
      const j = (i + by) % SIDES;
      const a = attacks[j] && !silk(j) ? ATTACKS[attacks[j]] : null;
      if (!a || (by && !a.reach)) continue;
      out.wounds += a.wounds;
      out.stuns ||= a.stuns;
    }
    return out;
  });

/** What a strike now would do. Nothing in it is random, so this is what happens. */
export function planOf(f: Fight) {
  const { signs, attacks } = f.roll;
  const strike = strikeOf(f.at, signs);
  const health = Math.max(0, f.health - strike.harm);
  const silk = (i: number) => f.at[i]?.item === SILK;
  const isHeld = f.roll.id === 'leans' && signs.every((x, i) => x !== 'reins' || silk(i));
  const over: Fight['over'] = health <= 0 ? 'killed' : isHeld ? 'captured' : null;
  const lands = landsOn(attacks, silk);
  const wounds = SQUAD.map(() => 0);
  const stuns = SQUAD.map(() => false);
  if (!over)
    f.at.forEach((x, i) => {
      if (!x) return;
      wounds[x.who] = Math.min(f.squad[x.who], lands[i].wounds);
      stuns[x.who] = lands[i].stuns && !has(x.who, 'steady');
    });
  /** Sides with an attack and nobody on them: it goes on to the camp. */
  const missed = attacks.map((a, i) => !!a && !f.at[i]);
  const falls = over ? 0 : Math.min(f.buildings, 1 + missed.filter(Boolean).length);
  return { strike, health, over, lands, wounds, stuns, missed, falls, stopped: attacks.map((a, i) => !!a && silk(i)) };
}

/** Items go off, the giant hits back, buildings fall, and what was used rests. Everyone stays where they are. */
export function doStrike(f: Fight): Fight {
  if (f.over) return f;
  const { strike, health, over, wounds, stuns, falls, stopped } = planOf(f);
  const rest = { ...f.rest };
  for (const { id } of ITEMS) rest[id] = Math.max(0, rest[id] - 1);
  strike.beats.forEach(({ id, side }, i) => {
    if (id === SILK) return;
    const attack = f.roll.attacks[side];
    const isFree = strike.kept[i] || (!itemOf(id).big && has(f.at[side]!.who, 'quick'));
    rest[id] = (isFree ? 0 : restOf(id)) + (attack && !over ? ATTACKS[attack].rests : 0);
  });
  const squad = f.squad.map((n, who) => n - wounds[who]);
  const back = !f.silkBack && !over && f.at.some((x, i) => x && stopped[i] && has(x.who, 'silk'));
  const buildings = f.buildings - falls;
  const turn = f.turn + 1;
  const end = over ?? (buildings && squad.some(Boolean) ? null : 'lost');
  return {
    ...f, health, rest, squad, buildings, turn, over: end,
    stunned: stuns.map((x, who) => x && squad[who] > 0),
    silk: f.silk - strike.beats.filter((b) => b.id === SILK).length + (back ? 1 : 0),
    silkBack: f.silkBack || back,
    at: f.at.map((x) => (x && squad[x.who] ? { who: x.who, item: null } : null)),
    roll: end ? f.roll : rollOf(f.seed, turn, health < MARK(), f.roll),
  };
}

// ---- moving people and handing out items ----

/** Silk needs `from`, the side it lies on, to tell the pieces apart. Without it, it is one from the satchel. */
export type Thing = { who: number } | { item: ItemId; from?: number };
export const silkLeft = (f: Fight) => f.silk - f.at.filter((x) => x?.item === SILK).length;
export const ready = (f: Fight) => ITEMS.filter((x) => (x.id === SILK ? silkLeft(f) > 0 : !f.rest[x.id] && !f.at.some((y) => y?.item === x.id))).map((x) => x.id);

/** Why a person or an item cannot go to a side. Null is the satchel, where only items go. */
export function whyNot(f: Fight, thing: Thing, to: number | null): string {
  const stuck = (who?: number) => (who !== undefined && f.stunned[who] ? `${SQUAD[who].name} is stunned, and stays put this turn.` : '');
  if ('who' in thing) return to === null ? 'Everyone stays around the giant.' : stuck(thing.who) || stuck(f.at[to]?.who);
  return to !== null && !f.at[to] ? 'Nobody stands there. Drag someone over first.' : '';
}
/** Moves a person to a side, or an item to a person or back to the satchel. Two of a kind swap. Gives the same fight back if it cannot. */
export function put(f: Fight, thing: Thing, to: number | null): Fight {
  if (f.over || whyNot(f, thing, to)) return f;
  if ('who' in thing) {
    const from = f.at.findIndex((x) => x?.who === thing.who);
    return from < 0 || from === to ? f : { ...f, at: f.at.map((x, i) => (i === from ? f.at[to!] : i === to ? f.at[from] : x)) };
  }
  const { item } = thing;
  const from = item === SILK ? (thing.from ?? -1) : f.at.findIndex((x) => x?.item === item);
  if (f.rest[item] || from === (to ?? -1) || (item === SILK && from < 0 && !silkLeft(f))) return f;
  const had = to === null ? null : f.at[to]!.item;
  return { ...f, at: f.at.map((x, i) => (i === to ? { ...x!, item } : i === from ? { ...x!, item: had } : x)) };
}
