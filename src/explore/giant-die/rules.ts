import { createRng } from '../../rng';
import type { PartId } from '../run/parts';

// The giant rolls, the squad answers. It stands in the middle of six sides. Each turn it rolls a moment: where it is weak, and
// where its attacks land. Five people always stand around it. The player moves them, gives them items, then strikes. It has
// one bar, its health. Below the mark on it, its rider sometimes leans out, and silk on both reins captures it. Each fight
// has its own mix of items from the pool. No drawing here, and all numbers are in D.

export const D = {
  health: 500,
  /** Below this part of its health the rider may lean out, and this is how often. It never does twice in a row. */
  mark: 0.3,
  leans: 0.33,
  buildings: 12,
  silk: 3,
  /** How many kinds of item a fight has, besides silk. */
  satchel: 12,
  belly: 3, hide: 0.5,
  /** The harm of each item. `Each` is for each item before it, turn kept, health lost and so on, as its own line says. */
  ember: 10, point: 6, teethEach: 3, quill: 3, quillAdds: 2, pearl: 4, pearlEach: 4, woundEach: 3, rotPer: 30, borer: 4,
  spore: 4, sporeRisk: 12, bell: 4, bellFirst: 12,
  amber: 1.5,
  /** Turns that small and big items miss after they are used. */
  restSmall: 2, restBig: 4,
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
  belly: { name: 'Belly', does: `Harm here counts ${D.belly}x` },
  hide: { name: 'Hide', does: `Harm here counts ${D.hide}x` },
  reins: { name: 'Reins', does: 'Silk on both reins captures the giant' },
  none: { name: 'Nothing', does: 'Items work as normal from here' },
};
/** What it does back after a strike. `reach` is how many sides next to its own it lands on too. Another giant can have a list of its own. */
export type AttackId = 'foot' | 'tail' | 'spores';
export const ATTACKS: Record<AttackId, { name: string; does: string; wounds: number; stuns: boolean; reach: 0 | 1; rests: number }> = {
  foot: { name: 'Foot', does: 'Takes 1 health from who is here', wounds: 1, stuns: false, reach: 0, rests: 0 },
  tail: { name: 'Tail', does: 'Stuns who is here and beside it for 1 turn', wounds: 0, stuns: true, reach: 1, rests: 0 },
  spores: { name: 'Spores', does: `The item used here rests ${D.spores} turns longer`, wounds: 0, stuns: false, reach: 0, rests: D.spores },
};

export type MomentId = 'rears' | 'stumbles' | 'charges' | 'swings' | 'shakes' | 'leans';
/** Each asks for another plan. `onBelly` puts its first attacks on the bellies, and `back` runs the strike the other way. */
export const MOMENTS: Record<MomentId, { name: string; hint: string; signs: Sign[]; attacks: AttackId[]; onBelly?: boolean; back?: boolean }> = {
  rears: { name: 'It rears up', hint: 'Both weak spots have a foot over them.', signs: ['belly', 'belly', 'hide', 'none', 'none', 'none'], attacks: ['foot', 'foot', 'foot', 'tail'], onBelly: true },
  stumbles: { name: 'It stumbles', hint: 'Four weak spots and no attacks. A good turn for big items.', signs: ['belly', 'belly', 'belly', 'belly', 'none', 'none'], attacks: [] },
  charges: { name: 'It charges', hint: 'Feet on four sides. Keep people safe.', signs: ['belly', 'hide', 'hide', 'none', 'none', 'none'], attacks: ['foot', 'foot', 'foot', 'foot'] },
  swings: { name: 'It swings round', hint: 'This turn, items go off the other way round.', signs: ['belly', 'belly', 'hide', 'hide', 'none', 'none'], attacks: ['tail', 'foot', 'foot'], back: true },
  shakes: { name: 'It shakes', hint: 'Spores on most sides. Save the big items.', signs: ['belly', 'hide', 'hide', 'none', 'none', 'none'], attacks: ['spores', 'spores', 'spores', 'foot', 'foot'] },
  leans: { name: 'Its rider leans out', hint: '', signs: ['reins', 'reins', 'belly', 'hide', 'none', 'none'], attacks: ['foot', 'foot', 'tail'] },
};
const USUAL = (Object.keys(MOMENTS) as MomentId[]).filter((x) => x !== 'leans');

export type ItemId = Extract<PartId, 'ember' | 'teeth' | 'point' | 'quill' | 'pearl' | 'borer' | 'wound' | 'spore' | 'rot' | 'bell' | 'thread' | 'veil' | 'amber' | 'echo' | 'drum' | 'cord'>;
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
/** The pool. */
export const ITEMS: Item[] = [
  item('ember', 'Ember tooth', 'harm', true, `${D.ember} harm`),
  item('teeth', 'Loose teeth', 'harm', true, `${D.teethEach} harm for each item before it`),
  item('wound', 'Wound drinker', 'harm', true, `${D.woundEach} harm for each health your squad has lost`),
  item('rot', 'Rot gland', 'harm', true, `1 harm for every ${D.rotPer} health the giant has left`),
  item('point', 'Bone point', 'harm', false, `${D.point} harm. Thick hide does not weaken it`),
  item('quill', 'Curled quill', 'harm', false, `${D.quill} harm. Every item after it does ${D.quillAdds} more`),
  item('pearl', 'Bog pearl', 'harm', false, `${D.pearl} harm, and ${D.pearlEach} more for each turn you keep it unused`),
  item('spore', 'Spore sac', 'harm', false, `${D.spore} harm, or ${D.sporeRisk} on a side with an attack`),
  item('bell', 'Humming bell', 'harm', false, `${D.bell} harm, or ${D.bellFirst} if it goes off first`),
  item('amber', 'Amber lens', 'help', true, `The next item counts ${D.amber}x`),
  item('echo', 'Echo shell', 'help', true, 'Repeats the item before it from its own side, but not silk'),
  item('veil', 'Moss veil', 'help', true, 'Its holder and the people on both sides are not hurt or stunned'),
  item('thread', 'Heart thread', 'help', false, 'Heals 1 health for its holder'),
  item('borer', 'Hide borer', 'harm', false, `${D.borer} harm. Thick hide does not count for the rest of the strike`),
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
  /** The items of this fight, without silk. */
  satchel: ItemId[];
  /** Turns the pearl was ready and not used. */
  kept: number;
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
    const bare = MOMENTS[id].onBelly ? free.filter((i) => signs[i] === 'belly') : [];
    if (bare.length) {
      attacks[bare[0]] = a;
      continue;
    }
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

/** This fight's items, in the order of the pool. */
export function satchelOf(seed: number): ItemId[] {
  const rng = createRng(seed * 6007 + 11);
  const out = ITEMS.filter((x) => x.id !== SILK).map((x) => x.id);
  while (out.length > D.satchel) out.splice(Math.floor(rng() * out.length), 1);
  return out;
}

export const newFight = (seed: number): Fight => ({
  seed, turn: 0, roll: rollOf(seed, 0, false), health: D.health, buildings: D.buildings, silk: D.silk, satchel: satchelOf(seed), kept: 0,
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
  /** What quills before it added. */
  adds: number;
  /** For an echo, the item it repeated. */
  as?: ItemId;
}
export interface Strike {
  beats: Beat[];
  harm: number;
  /** Which beats use an item that does not have to rest. */
  kept: boolean[];
  /** Sides where someone heals 1, and sides where nobody is hurt or stunned. */
  heals: number[];
  veiled: boolean[];
}
export const timesOf = (sign: Sign) => (sign === 'belly' ? D.belly : sign === 'hide' ? D.hide : 1);
/** The sides in the order they go off: clockwise from the head, or the other way. */
export const orderOf = (id: MomentId) => (MOMENTS[id].back ? [0, 5, 4, 3, 2, 1] : [0, 1, 2, 3, 4, 5]);
export const lostBy = (f: Pick<Fight, 'squad'>) => SQUAD.reduce((n, x, who) => n + x.health - f.squad[who], 0);

/** The harm of an item by itself, on a side with or without an attack, after so many others. */
export function harmOf(f: Fight, id: ItemId, before: number, attacked: boolean): number {
  switch (id) {
    case 'ember': return D.ember;
    case 'teeth': return D.teethEach * before;
    case 'wound': return D.woundEach * lostBy(f);
    case 'rot': return Math.floor(f.health / D.rotPer);
    case 'point': return D.point;
    case 'borer': return D.borer;
    case 'quill': return D.quill;
    case 'pearl': return D.pearl + D.pearlEach * f.kept;
    case 'spore': return attacked ? D.sporeRisk : D.spore;
    case 'bell': return before ? D.bell : D.bellFirst;
    default: return 0;
  }
}
/** What goes off now, one after the other. */
export function strikeOf(f: Fight): Strike {
  const out: Strike = { beats: [], harm: 0, kept: [], heals: [], veiled: Array(SIDES).fill(false) };
  const { signs, attacks, id: moment } = f.roll;
  let last: ItemId | null = null;
  let lens = 1;
  let adds = 0;
  let bored = false;
  for (const side of orderOf(moment)) {
    const spot = f.at[side];
    const id = spot?.item;
    if (!id) continue;
    const as: ItemId | null = id === 'echo' ? (last === SILK ? null : last) : id;
    const isHarm = !!as && itemOf(as).kind === 'harm';
    if (as === 'borer') bored = true;
    const sign = !isHarm || (signs[side] === 'hide' && (bored || as === 'point')) ? 1 : timesOf(signs[side]);
    const hand = isHarm && itemOf(id).big && has(spot.who, 'big') ? D.ana : 1;
    const more = isHarm ? adds : 0;
    const harm = isHarm ? Math.round((harmOf(f, as, out.beats.length, !!attacks[side]) + more) * sign * lens * hand) : 0;
    out.kept.push(last === 'drum');
    out.beats.push({ side, id, harm, sign, lens, hand, adds: more, ...(id === 'echo' && as && { as }) });
    out.harm += harm;
    lens = as === 'amber' ? D.amber : 1;
    if (as === 'quill') adds += D.quillAdds;
    if (as === 'thread') out.heals.push(side);
    if (as === 'veil') for (const by of [0, 1, SIDES - 1]) out.veiled[(side + by) % SIDES] = true;
    // An echo of a drum is a drum for what comes next.
    last = as ?? id;
  }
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
  const strike = strikeOf(f);
  const health = Math.max(0, f.health - strike.harm);
  const silk = (i: number) => f.at[i]?.item === SILK;
  const isHeld = f.roll.id === 'leans' && signs.every((x, i) => x !== 'reins' || silk(i));
  const over: Fight['over'] = health <= 0 ? 'killed' : isHeld ? 'captured' : null;
  const lands = landsOn(attacks, silk);
  const wounds = SQUAD.map(() => 0);
  /** Healing comes before the attacks. */
  const heals = SQUAD.map(() => 0);
  for (const i of strike.heals) {
    const { who } = f.at[i]!;
    heals[who] = Math.min(SQUAD[who].health - f.squad[who], heals[who] + 1);
  }
  const stuns = SQUAD.map(() => false);
  if (!over)
    f.at.forEach((x, i) => {
      if (!x) return;
      wounds[x.who] = strike.veiled[i] ? 0 : Math.min(f.squad[x.who] + heals[x.who], lands[i].wounds);
      stuns[x.who] = lands[i].stuns && !strike.veiled[i] && !has(x.who, 'steady');
    });
  /** Sides with an attack and nobody on them: it goes on to the camp. */
  const missed = attacks.map((a, i) => !!a && !f.at[i]);
  const falls = over ? 0 : Math.min(f.buildings, 1 + missed.filter(Boolean).length);
  return { strike, health, over, lands, wounds, heals, stuns, missed, falls, stopped: attacks.map((a, i) => !!a && silk(i)) };
}

/** Items go off, the giant hits back, buildings fall, and what was used rests. Everyone stays where they are. */
export function doStrike(f: Fight): Fight {
  if (f.over) return f;
  const { strike, health, over, wounds, heals, stuns, falls, stopped } = planOf(f);
  const rest = { ...f.rest };
  for (const { id } of ITEMS) rest[id] = Math.max(0, rest[id] - 1);
  strike.beats.forEach(({ id, side }, i) => {
    if (id === SILK) return;
    const attack = f.roll.attacks[side];
    const isFree = strike.kept[i] || (!itemOf(id).big && has(f.at[side]!.who, 'quick'));
    rest[id] = (isFree ? 0 : restOf(id)) + (attack && !over ? ATTACKS[attack].rests : 0);
  });
  const squad = f.squad.map((n, who) => n + heals[who] - wounds[who]);
  const back = !f.silkBack && !over && f.at.some((x, i) => x && stopped[i] && has(x.who, 'silk'));
  const usedPearl = strike.beats.some((b) => b.id === 'pearl');
  const buildings = f.buildings - falls;
  const turn = f.turn + 1;
  const end = over ?? (buildings && squad.some(Boolean) ? null : 'lost');
  return {
    ...f, health, rest, kept: usedPearl ? 0 : f.kept + (f.rest.pearl ? 0 : 1), squad, buildings, turn, over: end,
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
export const ready = (f: Fight) => ITEMS.filter((x) => (x.id === SILK ? silkLeft(f) > 0 : f.satchel.includes(x.id) && !f.rest[x.id] && !f.at.some((y) => y?.item === x.id))).map((x) => x.id);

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
  if (f.rest[item] || (item !== SILK && !f.satchel.includes(item)) || from === (to ?? -1) || (item === SILK && from < 0 && !silkLeft(f))) return f;
  const had = to === null ? null : f.at[to]!.item;
  return { ...f, at: f.at.map((x, i) => (i === to ? { ...x!, item } : i === from ? { ...x!, item: had } : x)) };
}
