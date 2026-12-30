import { armorOf } from '../../econ/inside';
import { createRng } from '../../rng';
import { FIGHT, MACHINE, isBeaten } from '../run/fight';
import { RUN, carriedKinds, partsOwned, spare, foeOf, hasCounter, holdOf, isFriends, isMachineKey, natureOf, type RunEcon } from '../run/giant';
import { P, WAYS, WAY_NAME, type PartId, type Way } from '../run/parts';
import { healthNow, leavePerson } from '../run/rules';
import { BOARDS, FIRST_ORDER, placesOf, type Board, type BoardId, type Order } from './board';
import { pieceDef, reaches, type MachineKind, type PieceId } from './pieces';
import { runSlots, worthOf, type Hit, type Slot } from './strike';

// The living giant fought on a board of hexes: where people and machines stand, what is beside what, and the giant's
// attacks. The full run fights it on the rings (src/explore/run/battle.ts), and the sandbox here on either board. The
// parts, the giant's health and both ways to win are the run's.

export type AttackId = 'stomp' | 'sweep' | 'roar' | 'lob' | 'scatter';
export interface Attack {
  id: AttackId;
  /** Where a stomp lands. */
  lane: number;
  /** The middle of a lob, or every hex of a scatter. */
  spots: number[];
}
interface Harm {
  outpost: number;
  camp: number;
}
/** What each attack takes from everyone it hits, before armor. The stomp is the full run's blow. `around`: on the hexes beside. */
export const ATTACKS: Record<AttackId, Harm & { name: string; around?: Harm }> = {
  stomp: { name: 'Stomp', outpost: RUN.blow.outpost, camp: RUN.blow.camp },
  sweep: { name: 'Sweep', outpost: 3, camp: 4 },
  roar: { name: 'Roar', outpost: 2, camp: 2 },
  lob: { name: 'Lob', outpost: 6, camp: 8, around: { outpost: 3, camp: 4 } },
  scatter: { name: 'Scatter', outpost: 3, camp: 4 },
};
const ALL = Object.keys(ATTACKS) as AttackId[];
/** Hexes a scatter falls on. */
export const SCATTER = 5;
export { MACHINE };
/** Machines that can be set up, out of how many. */
export const ROOM = { last: { most: 3, of: 5 }, outpost: { most: 2, of: 3 } };

export interface BoardFight {
  /** The people, their parts and wounds, the machines and the giant, as the full run keeps them. */
  s: RunEcon;
  board: BoardId;
  camp: boolean;
  /** Everyone and every machine that can be placed, by id, and by "m" and a number. */
  team: string[];
  machines: string[];
  /** What each machine is, and how many of them can be placed. */
  kinds: Record<string, MachineKind>;
  room: number;
  /** People that can be placed, when there are more to choose from. */
  most: number;
  /** Health each machine has lost. */
  dents: Record<string, number>;
  /** The order hexes go off in, as the player set it. */
  order: Order;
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
  /** The names of those who fell. */
  fell: string[];
  said: string;
  from: { health: number; calm: number };
  over: { won: boolean; how?: 'down' | 'steered' } | null;
}

export const boardIn = (f: BoardFight): Board => BOARDS[f.board];
/** Each hex's place in the order, from 0. */
export const placesIn = (f: BoardFight) => placesOf(boardIn(f), f.order);
/** Everything on the board, in the order it goes off. */
export const unitsOf = (f: BoardFight) => {
  const places = placesIn(f);
  return Object.keys(f.at).sort((a, b) => places[f.at[a]] - places[f.at[b]]);
};
export const peopleIn = (f: BoardFight) => unitsOf(f).filter((x) => !isMachineKey(x));
export const nameIn = (f: BoardFight, key: string) => (isMachineKey(key) ? pieceDef(partsAt(f, key)[0]!).name : f.s.people.find((x) => x.id === key)!.name);
export const partsAt = (f: BoardFight, key: string): (PieceId | null)[] => (isMachineKey(key) ? [f.kinds[key]] : holdOf(f.s, key));

/** The hands that go off, with what stands beside each. */
export function slotsOf(f: BoardFight): Slot[] {
  const b = boardIn(f);
  const units = unitsOf(f);
  const spots = units.map((key) => f.at[key]);
  const slots = units.flatMap((key, block): Slot[] => {
    const friends = isMachineKey(key) ? 0 : units.filter((x, i) => !isMachineKey(x) && b.beside[spots[block]].includes(spots[i]) && isFriends(f.s, key, x)).length;
    return partsAt(f, key).flatMap((id, slot) => (reaches(id, b.spots[spots[block]].depth) ? [{ id, block, slot, bond: FIGHT.friend ** friends, set: false, silk: 0, loom: 0 }] : []));
  });
  // Someone's two parts are beside each other too.
  const touch = (x: Slot, y: Slot) => x !== y && (x.block === y.block || b.beside[spots[x.block]].includes(spots[y.block]));
  const wayOf = (x: Slot): Way | null => (x.id ? pieceDef(x.id).kind : null);
  for (const x of slots) {
    x.silk = slots.filter((y) => wayOf(y) === 'silk' && touch(x, y)).length;
    if (wayOf(x) === 'silk') x.loom = P.loom * slots.filter((y) => y.id === 'loom' && touch(x, y)).length;
  }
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

export interface Plan extends Hit {
  units: string[];
  slots: Slot[];
}
/** What a strike does as everyone stands now. */
export function planOf(f: BoardFight): Plan {
  const slots = slotsOf(f);
  return { ...runSlots(foeOf(f.s), slots, f.lost), units: unitsOf(f), slots };
}

const isWide = (f: BoardFight) => foeOf(f.s).nature === 'wide';
/** What the Crafter's counter leaves of every attack. */
export const counterOf = (f: BoardFight) => (hasCounter(f.s) ? RUN.counterBlow : 1);
/** The hexes an attack falls on, and what it takes there before a veil and armor. A roar is heard on all of them. */
export function hitsOf(f: BoardFight, a: Attack = f.next): Record<number, number> {
  const b = boardIn(f);
  const more = isWide(f) ? 1 : 0;
  const where = f.camp ? 'camp' : 'outpost';
  const { around, ...all } = ATTACKS[a.id];
  const on = (spots: number[], n = all[where]) => Object.fromEntries(spots.map((i) => [i, n * counterOf(f)]));
  if (a.id === 'lob') return { ...on(b.beside[a.spots[0]], around![where]), ...on(a.spots) };
  if (a.id === 'scatter') return on(a.spots);
  // The second column of a wide stomp is the next one, or the one before at the right edge.
  const lanes = [a.lane, ...(more ? [a.lane + 1 < b.lanes ? a.lane + 1 : a.lane - 1] : [])];
  return on(b.spots.flatMap((x, i) => (a.id === 'roar' || (a.id === 'stomp' ? lanes.includes(x.lane) : x.depth <= more) ? [i] : [])));
}
export const hitBy = (f: BoardFight, a: Attack = f.next) => Object.keys(hitsOf(f, a)).map(Number);
/** What the next attack takes from each person where they stand. */
export function lossesOf(f: BoardFight, times = planOf(f).blow): Record<string, number> {
  const hits = hitsOf(f);
  return Object.fromEntries(peopleIn(f).map((id) => {
    const who = f.s.people.find((x) => x.id === id)!;
    const n = hits[f.at[id]];
    return [id, n ? Math.max(1, Math.round(n * times) - (f.next.id === 'roar' ? 0 : armorOf(f.s, who))) : 0];
  }));
}
export const machineHealth = (f: BoardFight, key: string) => MACHINE.health - (f.dents[key] ?? 0);
/** What it takes from each machine: the same as from a person without armor, and more from a giant with long arms. */
export function dentsOf(f: BoardFight, times = planOf(f).blow): Record<string, number> {
  const hits = hitsOf(f);
  const all = times * (foeOf(f.s).nature === 'breaker' ? MACHINE.longArms : 1);
  return Object.fromEntries(unitsOf(f).filter(isMachineKey).map((key) => [key, hits[f.at[key]] ? Math.max(1, Math.round(hits[f.at[key]] * all)) : 0]));
}

/**
 * The attack after n strikes. All five come once before any comes again, in the same order on both boards. A stomp goes for a
 * column someone stands in and a lob for someone, by the hexes of the people on the board. A scatter falls anywhere.
 */
export function attackAt(seed: number, n: number, board: BoardId, people: number[]): Attack {
  const b = BOARDS[board];
  const mix = <T>(from: T[], rng: () => number) => {
    const bag = [...from];
    return from.map(() => bag.splice(Math.floor(rng() * bag.length), 1)[0]);
  };
  const id = mix(ALL, createRng(seed * 59 + Math.floor(n / ALL.length) * 13 + 7))[n % ALL.length];
  const rng = createRng(seed * 97 + n * 31 + 3);
  // Nobody stands anywhere before the fight is set up, so it aims somewhere in the middle.
  const aims = people.length ? [...people].sort((x, y) => x - y) : b.spots.flatMap((_, i) => (b.beside[i].length === 6 ? [i] : []));
  const at = aims[Math.floor(rng() * aims.length)];
  return { id, lane: b.spots[at].lane, spots: id === 'lob' ? [at] : id === 'scatter' ? mix(b.spots.map((_, i) => i), rng).slice(0, SCATTER).sort((x, y) => x - y) : [] };
}

/** A board with nothing on it. All people, parts and machines are in the inventory. */
export function openBoard(s: RunEcon, board: BoardId, team: string[], kinds: Record<string, MachineKind>, camp: boolean, most = team.length): BoardFight {
  return {
    dents: {}, order: FIRST_ORDER, s, board, camp, team, machines: Object.keys(kinds), kinds, room: ROOM[camp ? 'last' : 'outpost'].most, most: Math.min(most, team.length), at: {}, begun: false, left: camp ? RUN.strikes.camp : RUN.strikes.outpost, made: 0,
    next: attackAt(s.seed, s.run.strikes ?? 0, board, []), lost: 0, fell: [], said: '', from: { health: s.run.health, calm: s.run.calm }, over: null,
  };
}

// ---- setting up ----

/** Something the player can pick up: a person or machine, or a part from the inventory or someone's hand. */
export type Piece = { key: string } | { part: PartId; from?: { who: string; slot: number } };
/** Where it is let go: a hex, and which side of it (the first hand is on the left), or the inventory. */
export type Target = { spot: number; side: number } | 'inventory';

export const waiting = (f: BoardFight, keys: string[]) => (f.begun ? [] : keys.filter((k) => !(k in f.at)));
export const placed = (f: BoardFight) => f.machines.filter((k) => k in f.at).length;
/** Machines that can still be brought in. */
export const machinesLeft = (f: BoardFight) => (f.begun ? 0 : Math.min(f.room, f.machines.length) - placed(f));
/** People that can still be brought in. */
export const peopleLeft = (f: BoardFight) => (f.begun ? 0 : f.most - Object.keys(f.at).filter((k) => !isMachineKey(k)).length);
/** Parts in people's hands, and how many could be: two for each who can be placed, or all there are. */
export function partsIn(f: BoardFight): { held: number; most: number } {
  const held = Object.values(f.s.run.hold).flat().filter(Boolean).length;
  return { held, most: Math.min(f.most * 2, carriedKinds(f.s).reduce((n, id) => n + partsOwned(f.s, id), 0)) };
}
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
    if (!(p.key in f.at) && !(isMachineKey(p.key) ? machinesLeft(f) : peopleLeft(f))) return f;
    return { ...f, at: { ...f.at, ...(there && { [there]: f.at[p.key] }), [p.key]: to.spot } };
  }
  if (!there || isMachineKey(there) || (!p.from && spare(f.s, p.part) < 1)) return f;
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
  const dents = [dentsOf(a, p.blow), dentsOf(b, q.blow)].map((x) => Object.values(x).reduce((n, y) => n + y, 0));
  if (dents[0] !== dents[1]) lines.push(`${ATTACKS[b.next.id].name}: machines lose ${dents[0]} → ${dents[1]} health.`);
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
  if (set) out.push(`In a set of ${FIGHT.set} or more touching ${WAY_NAME[pieceDef(set.id!).kind].toLowerCase()} pieces: ${FIGHT.setTimes}x.`);
  const friends = isMachineKey(key) ? [] : peopleIn(f).filter((k) => near.includes(f.at[k]) && isFriends(f.s, key, k));
  if (friends.length) out.push(`Beside a friend, ${friends.map((k) => nameIn(f, k)).join(' and ')}: ${Math.round(FIGHT.friend ** friends.length * 100) / 100}x.`);
  const pearl = mine.find((x) => x.id === 'pearl' && x.silk);
  if (pearl) out.push(`Bog pearl has ${pearl.silk} silk ${pearl.silk === 1 ? 'piece' : 'pieces'} beside it.`);
  const loom = mine.find((x) => x.loom);
  if (loom) out.push(`Beside a loom: ${loom.loom} more for each silk piece that calms.`);
  return out;
}

/** Everything goes off once, and the giant does what it was seen getting ready for. */
export function doBoardStrike(f: BoardFight): BoardFight {
  if (f.over || !f.begun || !f.left || !peopleIn(f).length) return f;
  const hit = planOf(f);
  const by = Object.fromEntries(WAYS.map((w) => [w, f.s.run.by[w] + hit.by[w]])) as Record<Way, number>;
  let s: RunEcon = { ...f.s, run: { ...f.s.run, health: Math.max(0, f.s.run.health - hit.harm), calm: f.s.run.calm + hit.calm, poison: hit.poison, by } };
  const how = isBeaten(foeOf(s));
  if (how) return { ...f, s, made: f.made + 1, left: f.left - 1, over: { won: true, how } };
  const said: string[] = [];
  /** Who lost how much, so the same loss is told once. */
  const hurt: Record<number, string[]> = {};
  const at = { ...f.at };
  const fell: string[] = [];
  const names: string[] = [];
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
      names.push(who.name);
      delete at[id];
      said.push(`${who.name} fell.`);
    }
  }
  const dents = { ...f.dents };
  for (const [key, n] of Object.entries(dentsOf(f, hit.blow))) {
    if (!n) continue;
    dents[key] = (dents[key] ?? 0) + n;
    const name = `The ${nameIn(f, key).toLowerCase()}`;
    if (dents[key] >= MACHINE.health) {
      delete at[key];
      said.push(`${name} broke.`);
    } else hurt[n] = [...(hurt[n] ?? []), name];
  }
  const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  const inside = (names: string[]) => list(names.map((x, i) => (i ? x.replace(/^The /, 'the ') : x)));
  for (const [n, names] of Object.entries(hurt)) said.push(`${inside(names)} lost ${n} health.`);
  const places = placesIn(f);
  const at0 = f.next.spots.map((i) => places[i] + 1).sort((x, y) => x - y).map(String);
  const where = { roar: 'reached everyone', sweep: 'hit the front', stomp: `hit column ${f.next.lane + 1}`, lob: `landed on hex ${at0[0]} and the hexes around it`, scatter: `hit hexes ${list(at0)}` }[f.next.id];
  said.unshift(`The ${ATTACKS[f.next.id].name.toLowerCase()} ${where}${said.length ? ':' : ', where nothing stood.'}`);
  for (const id of fell) s = leavePerson(s, id) as RunEcon;
  // Their parts stay with camp.
  if (fell.length) s = { ...s, run: { ...s.run, hold: Object.fromEntries(Object.entries(s.run.hold).filter(([id]) => !fell.includes(id))) } };
  const next: BoardFight = { ...f, s, at, dents, lost, last: f.next.id, fell: [...f.fell, ...names], said: said.join(' '), left: f.left - 1, made: f.made + 1 };
  const out = !next.left || !peopleIn(next).length;
  return { ...next, next: attackAt(s.seed, (s.run.strikes ?? 0) + next.made, next.board, peopleIn(next).map((k) => next.at[k])), over: out ? { won: false } : null };
}

/**
 * Suggest. While setting up it brings in whatever is still in the inventory and leaves what the player placed, or changes
 * everything when nothing is left to bring in. In the fight it only moves people. It starts over a few times and keeps the
 * best it found, which may not be the best there is. It goes by the player's order and leaves that alone.
 */
export function arrange(f: BoardFight, tries = 700, starts = f.begun ? 1 : 3): BoardFight {
  const foe = foeOf(f.s);
  const score = (g: BoardFight) => {
    const hit = planOf(g);
    const pain = Object.entries(lossesOf(g, hit.blow)).reduce((n, [id, x]) => n + (x >= healthNow(g.s, g.s.people.find((p) => p.id === id)!) ? 0.25 : x * 0.006), 0) + Object.entries(dentsOf(g, hit.blow)).reduce((n, [key, x]) => n + (x >= machineHealth(g, key) ? 0.1 : x * 0.004), 0);
    return worthOf(foe, hit) - pain;
  };
  let [best, top] = [f, -Infinity];
  for (let n = 0; n < starts; n++) {
    const g = arrangeOnce(f, score, tries, n);
    const now = score(g);
    if (now > top) [best, top] = [g, now];
  }
  return best;
}
function arrangeOnce(f: BoardFight, score: (g: BoardFight) => number, tries: number, nth: number): BoardFight {
  const rng = createRng(f.s.seed + f.made * 77 + nth * 1009 + 5);
  const pick = <T>(from: T[]): T => from[Math.floor(rng() * from.length)];
  const b = boardIn(f);
  const all = b.spots.map((_, i) => i);
  type Hand = { who: string; slot: number };
  const handsOf = (g: BoardFight): Hand[] => peopleIn(g).flatMap((who) => [0, 1].map((slot) => ({ who, slot })));
  let best = f;
  /** What it may move, trade or take back. */
  let keys = waiting(f, f.team).slice(0, peopleLeft(f));
  let hands: Hand[] = [];
  let machines: string[] = [];
  if (!f.begun) {
    const room = machinesLeft(f);
    const isDone = !keys.length && !room && (!stockOf(f).length || handsOf(f).every((h) => holdOf(f.s, h.who)[h.slot]));
    for (const key of keys) best = move(best, key, pick(all.filter((i) => !unitAt(best, i))));
    for (let i = 0; i < room; i++) {
      const key = pick(waiting(best, f.machines));
      best = move(best, key, pick(all.filter((x) => !unitAt(best, x))));
      machines.push(key);
    }
    const empty = handsOf(best).filter((h) => !holdOf(best.s, h.who)[h.slot]);
    for (const part of stockOf(best).flatMap((x) => Array<PartId>(x.n).fill(x.id))) {
      const hand = empty.splice(Math.floor(rng() * empty.length), 1)[0];
      if (!hand) break;
      best = drop(best, { part }, { spot: best.at[hand.who], side: hand.slot });
      hands.push(hand);
    }
    hands.push(...empty);
    if (isDone) [keys, machines, hands] = [[...peopleIn(f)], f.machines.filter((k) => k in f.at), handsOf(f)];
  } else keys = peopleIn(f);
  // Machines it brought in may be traded for ones still in the inventory.
  const fixed = f.machines.filter((k) => k in f.at && !machines.includes(k));
  let top = score(best);
  for (let n = 0; n < tries && (keys.length || hands.length || machines.length); n++) {
    let g = best;
    // Two changes at once now and then, so it can get out of a corner.
    for (let i = rng() < 0.4 ? 2 : 1; i > 0; i--) {
      const mine = f.machines.filter((k) => k in g.at && !fixed.includes(k) && machines.length);
      const loose = [...keys, ...(f.begun ? [] : mine)];
      const out = f.begun ? [] : f.machines.filter((k) => !(k in g.at));
      const what = rng();
      if (hands.length > 1 && (!loose.length || what < 0.5)) {
        const [x, y] = [pick(hands), pick(hands)];
        const stock = stockOf(g);
        // With more parts than hands, now and then one from the inventory takes the place of another.
        if (stock.length && rng() < 0.3) g = drop(g, { part: pick(stock).id }, { spot: g.at[y.who], side: y.slot });
        else {
          const part = holdOf(g.s, x.who)[x.slot];
          // Full hands trade, and an empty one takes the part.
          if (part) g = drop(g, { part, from: x }, { spot: g.at[y.who], side: y.slot });
        }
      } else if (mine.length && out.length && what < 0.62) {
        const old = pick(mine);
        g = move(drop(g, { key: old }, 'inventory'), pick(out), g.at[old]);
      } else if (loose.length) {
        const to = pick(all);
        const there = unitAt(g, to);
        if (!there || loose.includes(there)) g = move(g, pick(loose), to);
      }
    }
    const now = score(g);
    if (now >= top) [best, top] = [g, now];
  }
  return best;
}

/** What makes this giant special, as it goes in a fight. */
export function natureHere(s: RunEcon): string {
  const { nature, does } = natureOf(s);
  if (hasCounter(s)) return `Countered: "${does}" no longer holds. Its attacks do ${RUN.counterBlow}x`;
  if (nature === 'mender') return 'Mends 4% of its health a day, so not during a fight';
  if (nature === 'restless') return 'Loses 10% of its calm a day, so not during a fight';
  return does;
}
