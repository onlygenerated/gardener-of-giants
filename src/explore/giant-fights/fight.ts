import { armorOf } from '../../econ/inside';
import { createRng } from '../../rng';
import { FIGHT, isBeaten, runSlots, struck, type Slot, type Strike } from '../run/fight';
import { RUN, carriedKinds, spare, foeOf, hasCounter, holdOf, isFriends, isMachineKey, natureOf, type RunEcon } from '../run/giant';
import { P, WAYS, WAY_NAME, partDef, type PartId, type Way } from '../run/parts';
import { worthOfHit } from '../run/plan';
import { healthNow, leavePerson } from '../run/rules';
import { BOARDS, isFront, type Board, type BoardId } from './board';

// The living giant fought on a board of hexes. What each part does, the giant's health and both ways to win are the full
// run's own (src/explore/run/). New here: where people stand, which parts are beside each other, and the giant's attacks.

export type AttackId = 'stomp' | 'sweep' | 'roar';
export interface Attack {
  id: AttackId;
  /** Where a stomp lands. */
  lane: number;
}
/** What each attack takes from everyone it hits, before armor. The stomp is the full run's blow. */
export const ATTACKS: Record<AttackId, { name: string; outpost: number; camp: number }> = {
  stomp: { name: 'Stomp', outpost: RUN.blow.outpost, camp: RUN.blow.camp },
  sweep: { name: 'Sweep', outpost: 3, camp: 4 },
  roar: { name: 'Roar', outpost: 2, camp: 2 },
};
const ALL: AttackId[] = ['stomp', 'sweep', 'roar'];

export interface BoardFight {
  /** The people, their parts and wounds, the machines and the giant, as the full run keeps them. */
  s: RunEcon;
  board: BoardId;
  camp: boolean;
  /** Everyone and every machine that can be placed, by id, and by "m" and a number. */
  team: string[];
  machines: string[];
  /** The hex of each of them that stands on the board. The rest are in the inventory. */
  at: Record<string, number>;
  /** The fight has begun: parts and machines stay where they are. */
  begun: boolean;
  left: number;
  /** Strikes made. */
  made: number;
  next: Attack;
  /** The attack that landed last. */
  last?: AttackId;
  lost: number;
  fell: string[];
  said: string;
  from: { health: number; calm: number };
  over: { won: boolean; how?: 'down' | 'steered' } | null;
}

export const boardIn = (f: BoardFight): Board => BOARDS[f.board];
/** Everything on the board, in the order it goes off. */
export const unitsOf = (f: BoardFight) => Object.keys(f.at).sort((a, b) => f.at[a] - f.at[b]);
export const peopleIn = (f: BoardFight) => unitsOf(f).filter((x) => !isMachineKey(x));
export const nameIn = (f: BoardFight, key: string) => (isMachineKey(key) ? partDef(partsAt(f, key)[0]!).name : f.s.people.find((x) => x.id === key)!.name);
export const partsAt = (f: BoardFight, key: string): (PartId | null)[] => (isMachineKey(key) ? [f.s.run.machines[Number(key.slice(1))].id] : holdOf(f.s, key));

/** Fight parts, and bare hands, only reach the giant from the front. */
const worksAt = (b: Board, spot: number, id: PartId | null) => isFront(b, spot) || (!!id && partDef(id).way !== 'fight');

/** The hands that go off, with what stands beside each. */
export function slotsOf(f: BoardFight): Slot[] {
  const b = boardIn(f);
  const units = unitsOf(f);
  const spots = units.map((key) => f.at[key]);
  const slots = units.flatMap((key, block): Slot[] => {
    const friends = isMachineKey(key) ? 0 : units.filter((x, i) => !isMachineKey(x) && b.beside[spots[block]].includes(spots[i]) && isFriends(f.s, key, x)).length;
    return partsAt(f, key).flatMap((id, slot) => (worksAt(b, spots[block], id) ? [{ id, block, slot, bond: FIGHT.friend ** friends, set: false, silk: 0 }] : []));
  });
  // Someone's two parts are beside each other too.
  const touch = (x: Slot, y: Slot) => x !== y && (x.block === y.block || b.beside[spots[x.block]].includes(spots[y.block]));
  const wayOf = (x: Slot): Way | null => (x.id ? partDef(x.id).way : null);
  for (const x of slots) x.silk = slots.filter((y) => wayOf(y) === 'silk' && touch(x, y)).length;
  // A matching set: three or more of one kind that hang together, each touching another.
  const seen = new Set<Slot>();
  for (const x of slots) {
    if (seen.has(x) || !x.id) continue;
    const all = [x];
    seen.add(x);
    for (const y of all) for (const z of slots) if (!seen.has(z) && wayOf(z) === wayOf(x) && touch(y, z)) (seen.add(z), all.push(z));
    if (all.length >= FIGHT.set) for (const y of all) y.set = true;
  }
  return slots;
}

export interface Plan extends Omit<Strike, 'set'> {
  units: string[];
  slots: Slot[];
}
/** What a strike does as everyone stands now. */
export function planOf(f: BoardFight): Plan {
  const slots = slotsOf(f);
  return { ...runSlots(foeOf(f.s), slots, f.lost), units: unitsOf(f), slots };
}

const isWide = (f: BoardFight) => foeOf(f.s).nature === 'wide';
/** The hexes an attack falls on. A roar is heard on all of them. */
export function hitBy(f: BoardFight, a: Attack = f.next): number[] {
  const b = boardIn(f);
  const more = isWide(f) ? 1 : 0;
  // The second lane of a wide stomp is the next one, or the one before at the right edge.
  const lanes = [a.lane, ...(more ? [a.lane + 1 < b.lanes ? a.lane + 1 : a.lane - 1] : [])];
  return b.spots.flatMap((x, i) => (a.id === 'roar' || (a.id === 'stomp' ? lanes.includes(x.lane) : x.depth <= more) ? [i] : []));
}
/** What one hit does, after a veil and the counter. */
export const hardness = (f: BoardFight, times: number) => ATTACKS[f.next.id][f.camp ? 'camp' : 'outpost'] * times * (hasCounter(f.s) ? RUN.counterBlow : 1);
/** What the next attack takes from each person where they stand. Machines feel none of them. */
export function lossesOf(f: BoardFight, times = planOf(f).blow): Record<string, number> {
  const hit = hitBy(f);
  return Object.fromEntries(peopleIn(f).map((id) => {
    const who = f.s.people.find((x) => x.id === id)!;
    return [id, hit.includes(f.at[id]) ? Math.max(1, Math.round(hardness(f, times)) - (f.next.id === 'roar' ? 0 : armorOf(f.s, who))) : 0];
  }));
}
/** The machine a giant with long arms breaks after the strike: the last to go off. */
export const breaksNext = (f: BoardFight) => (foeOf(f.s).nature === 'breaker' ? (unitsOf(f).filter(isMachineKey).at(-1) ?? null) : null);

/** Each three attacks have one of every kind, in the same order on both boards. A stomp goes for a lane someone stands in. */
export function attackAt(seed: number, n: number, lanes: number[]): Attack {
  const bag = [...ALL];
  const rng = createRng(seed * 59 + Math.floor(n / 3) * 13 + 7);
  const order = ALL.map(() => bag.splice(Math.floor(rng() * bag.length), 1)[0]);
  const mine = [...new Set(lanes)].sort((a, b) => a - b);
  return { id: order[n % 3], lane: mine[Math.floor(createRng(seed * 97 + n * 31 + 3)() * mine.length)] ?? 0 };
}
const lanesIn = (f: Pick<BoardFight, 'at' | 'board'>) => Object.entries(f.at).filter(([k]) => !isMachineKey(k)).map(([, i]) => BOARDS[f.board].spots[i].lane);

/** A board with nothing on it. All people, parts and machines are in the inventory. */
export function openBoard(s: RunEcon, board: BoardId, team: string[], machines: string[], camp: boolean): BoardFight {
  // Nobody stands anywhere yet, so the first stomp goes for any lane but the outer two.
  const lanes = Array.from({ length: BOARDS[board].lanes - 2 }, (_, i) => i + 1);
  return { s, board, camp, team, machines, at: {}, begun: false, left: camp ? RUN.strikes.camp : RUN.strikes.outpost, made: 0, next: attackAt(s.seed, 0, lanes), lost: 0, fell: [], said: '', from: { health: s.run.health, calm: s.run.calm }, over: null };
}

// ---- setting up ----

/** Something the player can pick up: a person or machine, or a part from the inventory or someone's hand. */
export type Piece = { key: string } | { part: PartId; from?: { who: string; slot: number } };
/** Where it is let go: a hex, and which side of it (the first hand is on the left), or the inventory. */
export type Target = { spot: number; side: number } | 'inventory';

export const waiting = (f: BoardFight, keys: string[]) => (f.begun ? [] : keys.filter((k) => !(k in f.at)));
/** Kinds of part in the inventory, and how many of each. */
export const stockOf = (f: BoardFight) => carriedKinds(f.s).map((id) => ({ id, n: spare(f.s, id) })).filter((x) => x.n > 0);
export const unitAt = (f: BoardFight, spot: number) => Object.keys(f.at).find((k) => f.at[k] === spot);
const withHold = (f: BoardFight, hold: RunEcon['run']['hold']): BoardFight => ({ ...f, s: { ...f.s, run: { ...f.s.run, hold } } });

/** Before the fight everything moves. After, only people who stand on the board do. */
export function canGrab(f: BoardFight, p: Piece): boolean {
  if (f.over) return false;
  if (!f.begun) return true;
  return 'key' in p && p.key in f.at && !isMachineKey(p.key);
}
/** Lets a piece go somewhere. When it cannot go there, the fight comes back as it was, the very same one. */
export function drop(f: BoardFight, p: Piece, to: Target): BoardFight {
  if (!canGrab(f, p)) return f;
  if (to === 'inventory') {
    if (f.begun) return f;
    if ('part' in p) return p.from ? withHold(f, { ...f.s.run.hold, [p.from.who]: holdOf(f.s, p.from.who).map((x, i) => (i === p.from!.slot ? null : x)) }) : f;
    if (!(p.key in f.at)) return f;
    const { [p.key]: _, ...at } = f.at;
    const { [p.key]: __, ...hold } = f.s.run.hold;
    // Their parts go back with them.
    return withHold({ ...f, at }, hold);
  }
  if (!boardIn(f).spots[to.spot]) return f;
  const there = unitAt(f, to.spot);
  if ('key' in p) {
    if (there === p.key) return f;
    // Two on the board trade places. Someone from the inventory needs an empty hex.
    if (there && (!(p.key in f.at) || !canGrab(f, { key: there }))) return f;
    return { ...f, at: { ...f.at, ...(there && { [there]: f.at[p.key] }), [p.key]: to.spot } };
  }
  if (!there || isMachineKey(there)) return f;
  const hands = holdOf(f.s, there);
  // From elsewhere, an empty hand takes it before a part has to make room.
  const slot = p.from?.who !== there && hands[to.side] && !hands[1 - to.side] ? 1 - to.side : to.side;
  if (p.from?.who === there && p.from.slot === slot) return f;
  const hold = { ...f.s.run.hold };
  const old = hands[slot];
  hold[there] = hands.map((x, i) => (i === slot ? p.part : x));
  // What was there goes to where the new part came from.
  if (p.from) hold[p.from.who] = holdOf(withHold(f, hold).s, p.from.who).map((x, i) => (i === p.from!.slot ? old : x));
  return withHold(f, hold);
}
export const begin = (f: BoardFight): BoardFight => (peopleIn(f).length ? { ...f, begun: true } : f);
export const move = (f: BoardFight, key: string, spot: number) => drop(f, { key }, { spot, side: 0 });

/** What each on the board adds to the strike by itself. */
export function addsOf(f: BoardFight, plan = planOf(f)): Record<string, { harm: number; calm: number }> {
  const out = Object.fromEntries(plan.units.map((k) => [k, { harm: 0, calm: 0 }]));
  for (const b of plan.beats) if (b.block >= 0) (out[plan.units[b.block]].harm += b.harm), (out[plan.units[b.block]].calm += b.calm);
  return out;
}
/** What a change on the board does to the coming strike and blow. Lines for the player, empty when nothing changes. */
export function changeText(a: BoardFight, b: BoardFight, moved?: string): string[] {
  const [p, q] = [planOf(a), planOf(b)];
  const sum = (f: BoardFight, blow: number) => Object.values(lossesOf(f, blow)).reduce((n, x) => n + x, 0);
  const lost = [sum(a, p.blow), sum(b, q.blow)];
  const lines: string[] = [];
  const strike = [p.harm !== q.harm && `${p.harm} → ${q.harm} harm`, p.calm !== q.calm && `${p.calm} → ${q.calm} calm`].filter(Boolean);
  if (strike.length) lines.push(`Strike: ${strike.join(', ')}.`);
  const [x, y] = [addsOf(a, p), addsOf(b, q)];
  const others = Object.keys(y).filter((k) => k !== moved && x[k]).flatMap((k) => {
    const by = (['harm', 'calm'] as const).filter((w) => x[k][w] !== y[k][w]).map((w) => `${y[k][w] > x[k][w] ? '+' : '-'}${Math.abs(y[k][w] - x[k][w])} ${w}`);
    return by.length ? [`${nameIn(b, k)} ${by.join(', ')}`] : [];
  });
  if (others.length) lines.push(`Changes others: ${others.slice(0, 3).join('; ')}${others.length > 3 ? `; and ${others.length - 3} more` : ''}.`);
  if (lost[0] !== lost[1]) lines.push(`${ATTACKS[b.next.id].name}: your team loses ${lost[0]} → ${lost[1]} health.`);
  return lines;
}
/** Why someone's parts count as they do where they stand. */
export function whyOf(f: BoardFight, key: string): string[] {
  if (!(key in f.at)) return [];
  const units = unitsOf(f);
  const mine = slotsOf(f).filter((x) => units[x.block] === key);
  const near = boardIn(f).beside[f.at[key]];
  const out: string[] = [];
  const set = mine.find((x) => x.set);
  if (set) out.push(`In a set of ${FIGHT.set} or more touching ${WAY_NAME[partDef(set.id!).way].toLowerCase()} parts: ${FIGHT.setTimes}x.`);
  const friends = isMachineKey(key) ? [] : peopleIn(f).filter((k) => near.includes(f.at[k]) && isFriends(f.s, key, k));
  if (friends.length) out.push(`Beside a friend, ${friends.map((k) => nameIn(f, k)).join(' and ')}: ${Math.round(FIGHT.friend ** friends.length * 100) / 100}x.`);
  const pearl = mine.find((x) => x.id === 'pearl' && x.silk);
  if (pearl) out.push(`Bog pearl has ${pearl.silk} silk ${pearl.silk === 1 ? 'part' : 'parts'} beside it.`);
  return out;
}

/** Everything goes off once, and the giant does what it was seen getting ready for. */
export function doBoardStrike(f: BoardFight): BoardFight {
  if (f.over || !f.begun || !f.left || !peopleIn(f).length) return f;
  const hit = planOf(f);
  const after = struck(foeOf(f.s), hit as unknown as Strike);
  const by = Object.fromEntries(WAYS.map((w) => [w, f.s.run.by[w] + hit.by[w]])) as Record<Way, number>;
  let s: RunEcon = { ...f.s, run: { ...f.s.run, health: after.health, calm: after.calm, poison: after.poison, by } };
  const how = isBeaten(foeOf(s));
  if (how) return { ...f, s, made: f.made + 1, left: f.left - 1, over: { won: true, how } };
  const said: string[] = [];
  /** Who lost how much, so the same loss is told once. */
  const hurt: Record<number, string[]> = {};
  const where = f.next.id === 'roar' ? 'reached everyone' : f.next.id === 'sweep' ? 'hit the front' : `hit lane ${f.next.lane + 1}`;
  const at = { ...f.at };
  const fell: string[] = [];
  let lost = f.lost;
  for (const [id, n] of Object.entries(lossesOf(f, hit.blow))) {
    if (!n) continue;
    const who = s.people.find((x) => x.id === id)!;
    const now = healthNow(s, who);
    lost += Math.min(n, now);
    if (n < now) {
      s = { ...s, wounds: { ...s.wounds, [id]: (s.wounds[id] ?? 0) + n } };
      hurt[n] = [...(hurt[n] ?? []), who.name];
    } else {
      fell.push(id);
      delete at[id];
      said.push(`${who.name} fell.`);
    }
  }
  const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  for (const [n, names] of Object.entries(hurt)) said.push(`${list(names)} lost ${n} health.`);
  said.unshift(`The ${ATTACKS[f.next.id].name.toLowerCase()} ${where}${said.length ? ':' : ', where nobody stood.'}`);
  const broken = breaksNext(f);
  if (broken) {
    delete at[broken];
    said.push(`It broke the ${nameIn(f, broken).toLowerCase()}.`);
  }
  for (const id of fell) s = leavePerson(s, id) as RunEcon;
  const next: BoardFight = { ...f, s, at, lost, last: f.next.id, fell: [...f.fell, ...fell], said: said.join(' '), left: f.left - 1, made: f.made + 1 };
  const out = !next.left || !peopleIn(next).length;
  return { ...next, next: attackAt(s.seed, next.made, lanesIn(next)), over: out ? { won: false } : null };
}

/**
 * Suggest. While setting up it brings in whatever is still in the inventory and leaves what the player placed, or moves
 * everything when nothing is left to bring in. In the fight it only moves people. It is not the best there is.
 */
export function arrange(f: BoardFight, tries = 700): BoardFight {
  const rng = createRng(f.s.seed + f.made * 77 + 5);
  const pick = <T>(from: T[]): T => from[Math.floor(rng() * from.length)];
  const foe = foeOf(f.s);
  const b = boardIn(f);
  const score = (g: BoardFight) => {
    const hit = planOf(g);
    const pain = Object.entries(lossesOf(g, hit.blow)).reduce((n, [id, x]) => n + (x >= healthNow(g.s, g.s.people.find((p) => p.id === id)!) ? 0.25 : x * 0.006), 0);
    return worthOfHit(foe, hit) - pain;
  };
  let best = f;
  let keys = waiting(f, [...f.team, ...f.machines]);
  type Hand = { who: string; slot: number };
  let hands: Hand[] = [];
  if (!f.begun) {
    for (const key of keys) best = move(best, key, pick(b.spots.map((_, i) => i).filter((i) => !unitAt(best, i) && (!isMachineKey(key) || !isFront(b, i)))));
    const empty = peopleIn(best).flatMap((who) => [0, 1].filter((slot) => !holdOf(best.s, who)[slot]).map((slot) => ({ who, slot })));
    for (const part of stockOf(best).flatMap((x) => Array<PartId>(x.n).fill(x.id))) {
      const hand = empty.splice(Math.floor(rng() * empty.length), 1)[0];
      if (!hand) break;
      best = drop(best, { part }, { spot: best.at[hand.who], side: hand.slot });
      hands.push(hand);
    }
    if (!keys.length && !hands.length) hands = peopleIn(best).flatMap((who) => [0, 1].map((slot) => ({ who, slot })));
    else if (!keys.length) keys = [];
  }
  if (!waiting(f, [...f.team, ...f.machines]).length && (f.begun || !stockOf(f).length)) keys = unitsOf(f).filter((key) => canGrab(f, { key }));
  let top = score(best);
  for (let n = 0; n < tries && (keys.length || hands.length); n++) {
    let g = best;
    // Two changes at once now and then, so it can get out of a corner.
    for (let i = rng() < 0.4 ? 2 : 1; i > 0; i--) {
      if (hands.length > 1 && (!keys.length || rng() < 0.6)) {
        const [x, y] = [pick(hands), pick(hands)];
        const part = holdOf(g.s, x.who)[x.slot];
        // Both hands are full, so this trades the two.
        if (part && holdOf(g.s, y.who)[y.slot]) g = drop(g, { part, from: x }, { spot: g.at[y.who], side: y.slot });
      } else if (keys.length) {
        const to = Math.floor(rng() * b.spots.length);
        const there = unitAt(g, to);
        if (!there || keys.includes(there)) g = move(g, pick(keys), to);
      }
    }
    const now = score(g);
    if (now >= top) [best, top] = [g, now];
  }
  return best;
}

/** What a part does here, where the row's own words do not fit a board. */
export const doesHere = (id: PartId) =>
  id === 'echo' ? 'The part that went off just before it goes off again'
  : id === 'pearl' ? `Calms ${P.pearl}, and ${P.pearlBeside} more for each silk part beside it: in the other hand, or on the 6 hexes around`
  : partDef(id).does;
export const natureHere = (s: RunEcon) =>
  ({
    wide: 'Wide blows: a stomp hits 2 lanes, a sweep the front 2 hexes of every lane',
    mender: 'Mends 4% of its health a day, so not during a fight',
    restless: 'Loses 10% of its calm a day, so not during a fight',
    hide: natureOf(s).does,
    breaker: 'Long arms: breaks a machine after every strike',
  })[natureOf(s).nature];
/** Where a part works, in two words. */
export const rangeOf = (id: PartId) => (partDef(id).way === 'fight' ? 'Front only' : 'Any hex');
