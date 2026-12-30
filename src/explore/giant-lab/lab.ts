import { armorOf } from '../../econ/inside';
import type { Person } from '../../econ/people';
import { createRng } from '../../rng';
import { FIRST_ORDER, isFront, type Board, type Order } from '../giant-fights/board';
import { deal, type Deal } from '../giant-fights/deal';
import type { Piece, Target } from '../giant-fights/fight';
import { isWeakTo, pieceDef, reaches, type MachineKind } from '../giant-fights/pieces';
import { MACHINE } from '../run/fight';
import { foeOf, isFriends, natureOf, type GiantKind, type NatureId } from '../run/giant';
import { offered, type PartId, type Way } from '../run/parts';
import { healthNow } from '../run/rules';
import { boardFor, placesFor, sideOf, turnBetween, type PlayId } from './ground';
import { runStrike, type Hit } from './strike';
import { GROUND, LAB, MOODS, MOOD_BIG, PLAY, POOL, STAGES, STAMINA, TURN, CHARGE, MACHINE_TIMES, SIZE_TIMES, sizeOf, versionOf, type Rules, type VersionId } from './versions';

// A fight in the lab: who stands where, what they carry, what goes off, the giant's attacks, and what each version adds. The
// strike itself is in strike.ts. Plain data and pure functions, so scripted players can fight thousands of them.

export type AttackId = 'stomp' | 'sweep' | 'roar' | 'lob' | 'scatter' | 'tail';
export const ATTACKS: Record<AttackId, { name: string; takes: number; around?: number }> = {
  stomp: { name: 'Stomp', takes: 8 },
  sweep: { name: 'Sweep', takes: 5 },
  roar: { name: 'Roar', takes: 2 },
  lob: { name: 'Lob', takes: 8, around: 4 },
  scatter: { name: 'Scatter', takes: 5 },
  tail: { name: 'Tail swipe', takes: 6 },
};
export const SCATTER = 6;
export interface Attack {
  id: AttackId;
  /** The hexes it lands on, fixed when it is announced. */
  hits: Record<number, number>;
}
export type GiftId = 'high' | 'spring' | 'echo';
export interface Gift {
  id: GiftId;
  spot: number;
  left: number;
}

/** What never changes in one fight. */
export interface Setup {
  deal: number;
  version: VersionId;
  rules: Rules;
  board: Board;
  giant: { kind: GiantKind; name: string; nature: NatureId; does: string };
  weak: Way | null;
  weakTimes: number;
  people: Record<string, { person: Person; most: number; armor: number }>;
  machines: Record<string, MachineKind>;
  friends: Set<string>;
  parts: Partial<Record<PartId, number>>;
  /** The best strike Suggest found for this team under the shared rules, and the size of its biggest hits. All versions are sized by it. */
  power: number;
  big: number;
}
/** What the giant has left. Calm goes up to need. Stages use the second line instead. */
export interface FoeState {
  health: number;
  most: number;
  calm: number;
  need: number;
  poison: number;
  stage: 1 | 2 | 3;
  plates: number;
  rage: number;
  rageMost: number;
  heart: number;
  heartMost: number;
}
export interface Lab {
  set: Setup;
  hold: Record<string, (PartId | null)[]>;
  at: Record<string, number>;
  /** Where everyone stood when the round began. */
  from: Record<string, number>;
  health: Record<string, number>;
  lost: number;
  begun: boolean;
  round: number;
  camp: number;
  foe: FoeState;
  next: Attack[];
  order: Order;
  /** Pieces the player holds back, by person or machine and the place in their hands: "p1.0". */
  off: Record<string, boolean>;
  mood: number;
  /** The round each trick was last used in. */
  tricks: Record<string, number>;
  energy: number;
  /** Rounds until a piece is ready, and rounds it has been ready without going off. */
  wait: Record<string, number>;
  held: Record<string, number>;
  stamina: Record<string, number>;
  face: number;
  cracks: number[];
  holes: Record<number, number>;
  gifts: Gift[];
  play: PlayId;
  path: number[];
  rests: Partial<Record<PlayId, number>>;
  /** What each kind of piece has done so far, in harm and calm. */
  did: Record<string, number>;
  best: number;
  fell: string[];
  broke: string[];
  said: string[];
  over: { won: boolean; how?: 'down' | 'calm' } | null;
}

export const isMachine = (key: string) => key[0] === 'm' && /^m\d/.test(key);
export const pairOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const handsOf = (f: Lab, key: string): (PartId | null)[] => (isMachine(key) ? [f.set.machines[key]] : (f.hold[key] ?? (f.set.rules.stamina ? [] : [null, null])));
export const roomIn = (f: Lab, key: string) => STAMINA.room - handsOf(f, key).reduce((n, id) => n + (id ? sizeOf(id) : 0), 0);
export const nameOf = (f: Lab, key: string) => (isMachine(key) ? pieceDef(f.set.machines[key]).name : f.set.people[key].person.name);
export const mostHealth = (f: Lab, key: string) => (isMachine(key) ? MACHINE.health : f.set.people[key].most);
export const unitAt = (f: Lab, spot: number) => Object.keys(f.at).find((k) => f.at[k] === spot);
export const peopleOn = (f: Lab) => Object.keys(f.at).filter((k) => !isMachine(k));
export const machinesOn = (f: Lab) => Object.keys(f.at).filter(isMachine);
export const placesOfLab = (f: Lab) => placesFor(f.set.rules, f.order, f.face, f.play, f.path);

// ---- moving ----

/** People who stand on another hex than when the round began. Going back undoes it. */
export const moved = (f: Lab) => (f.begun ? peopleOn(f).filter((k) => f.from[k] !== undefined && f.from[k] !== f.at[k]) : []);
export const spare = (f: Lab, id: PartId) => (f.set.parts[id] ?? 0) - Object.values(f.hold).flat().filter((x) => x === id).length;
export const stockOf = (f: Lab) => (Object.keys(f.set.parts) as PartId[]).map((id) => ({ id, n: spare(f, id) })).filter((x) => x.n > 0);
export const waitingPeople = (f: Lab) => (f.begun ? [] : Object.keys(f.set.people).filter((k) => !(k in f.at)));
export const waitingMachines = (f: Lab) => (f.begun ? [] : Object.keys(f.set.machines).filter((k) => !(k in f.at)));

function mayMove(f: Lab): boolean {
  const { rules } = f.set;
  const n = moved(f).length;
  if (rules.moves !== undefined) return n <= rules.moves;
  if (rules.pool) return n * POOL.move <= f.energy;
  return moved(f).every((k) => f.stamina[k] >= STAMINA.move);
}
export function canGrab(f: Lab, p: Piece): boolean {
  if (f.over) return false;
  return !f.begun || ('key' in p && p.key in f.at && !isMachine(p.key));
}
const without = <T,>(all: Record<string, T>, key: string) => {
  const { [key]: _, ...rest } = all;
  return rest;
};
/** Lets a piece go on a hex or in the inventory. Where it cannot go, the very same fight comes back. */
export function drop(f: Lab, p: Piece, to: Target): Lab {
  if (!canGrab(f, p)) return f;
  if (to === 'inventory') {
    if (f.begun) return f;
    if ('part' in p) {
      if (!p.from) return f;
      const { who, slot } = p.from;
      return { ...f, hold: { ...f.hold, [who]: f.set.rules.stamina ? handsOf(f, who).filter((_, i) => i !== slot) : handsOf(f, who).map((x, i) => (i === slot ? null : x)) } };
    }
    return p.key in f.at ? { ...f, at: without(f.at, p.key), hold: without(f.hold, p.key) } : f;
  }
  if (!f.set.board.spots[to.spot] || f.holes[to.spot]) return f;
  const there = unitAt(f, to.spot);
  if ('key' in p) {
    if (there === p.key) return f;
    if (there && (!(p.key in f.at) || !canGrab(f, { key: there }))) return f;
    if (!(p.key in f.at) && isMachine(p.key) && machinesOn(f).length >= LAB.machines) return f;
    const next = { ...f, at: { ...f.at, ...(there && { [there]: f.at[p.key] }), [p.key]: to.spot } };
    return f.begun && !mayMove(next) ? f : next;
  }
  if (!there || isMachine(there) || (!p.from && spare(f, p.part) < 1)) return f;
  const hands = handsOf(f, there);
  if (f.set.rules.stamina) {
    if (p.from?.who === there || roomIn(f, there) < sizeOf(p.part)) return f;
    const g = p.from ? drop(f, p, 'inventory') : f;
    return { ...g, hold: { ...g.hold, [there]: [...hands, p.part] } };
  }
  const slot = p.from?.who !== there && hands[to.side] && !hands[1 - to.side] ? 1 - to.side : to.side;
  if (p.from?.who === there && p.from.slot === slot) return f;
  const old = hands[slot];
  const hold = { ...f.hold, [there]: hands.map((x, i) => (i === slot ? p.part : x)) };
  if (p.from) hold[p.from.who] = (hold[p.from.who] ?? [null, null]).map((x, i) => (i === p.from!.slot ? old : x));
  return { ...f, hold };
}

// ---- what goes off ----

export interface Slot {
  key: string;
  i: number;
  id: PartId;
  spot: number;
  /** What its bonuses add to 1. */
  more: number;
  /** What everything about its place and its version multiplies that by. */
  times: number;
  /** What its size makes of its numbers. */
  size: number;
  set: boolean;
  silk: number;
  loom: number;
  /** Units on a drawn path before this one, or -1. */
  onPath: number;
}
export type Why = 'far' | 'off' | 'wait' | 'energy' | 'stamina' | 'worker';
const costOf = (id: PartId, machine: boolean) => (machine ? POOL.machine : sizeOf(id));
export const energyOf = (id: PartId) => costOf(id, pieceDef(id).way === 'machine' && id !== 'crank');
export const chargeOf = (f: Lab, slot: string) => Math.min(CHARGE.most, 1 + CHARGE.each * (f.held[slot] ?? 0));
const isWorked = (f: Lab, near: number[], stamina: Record<string, number>) =>
  near.flatMap((spot) => peopleOn(f).filter((k) => f.at[k] === spot && stamina[k] >= 3)).sort((a, b) => stamina[b] - stamina[a])[0];

export function sizeTimes(r: Rules, id: PartId, machine: boolean): number {
  const way = r.pool ? 'pool' : r.recharge ? 'recharge' : r.stamina ? 'stamina' : null;
  return !way ? 1 : machine ? MACHINE_TIMES[way] : SIZE_TIMES[sizeOf(id)];
}
/** Every piece that goes off, in order, with what stands around it, and why the others do not. Also what is left of energy and stamina. */
export function slotsOf(f: Lab): { slots: Slot[]; quiet: Record<string, Why>; energy: number; stamina: Record<string, number> } {
  const { board, rules, friends, weak, weakTimes } = f.set;
  const places = placesOfLab(f);
  const units = Object.keys(f.at).sort((a, b) => places[f.at[a]] - places[f.at[b]]);
  const quiet: Record<string, Why> = {};
  const gone = moved(f);
  let energy = f.energy - gone.length * POOL.move;
  const stamina = { ...f.stamina };
  for (const k of gone) stamina[k] -= STAMINA.move;
  const slots: Slot[] = [];
  let onPath = 0;
  for (const key of units) {
    const spot = f.at[key];
    const { lane, depth } = board.spots[spot];
    const machine = isMachine(key);
    const pals = machine ? 0 : board.beside[spot].filter((n) => units.some((k) => f.at[k] === n && friends.has(pairOf(key, k)))).length;
    const side = rules.turns ? sideOf(lane, f.face) : null;
    const gift = f.gifts.find((g) => g.spot === spot)?.id;
    const nth = rules.plays && f.play === 'path' && f.path.includes(spot) ? onPath++ : -1;
    handsOf(f, key).forEach((id, i) => {
      if (!id) return;
      const at = `${key}.${i}`;
      if (!reaches(id, depth)) return void (quiet[at] = 'far');
      if (rules.recharge && f.wait[at] > 0) return void (quiet[at] = 'wait');
      if (f.off[at]) return void (quiet[at] = 'off');
      if (rules.pool) {
        if (energy < costOf(id, machine)) return void (quiet[at] = 'energy');
        energy -= costOf(id, machine);
      }
      if (rules.stamina) {
        const who = machine ? isWorked(f, board.beside[spot], stamina) : key;
        if (!who) return void (quiet[at] = 'worker');
        const cost = machine ? 3 : sizeOf(id);
        if (stamina[who] < cost) return void (quiet[at] = 'stamina');
        stamina[who] -= cost;
      }
      slots.push({
        key, i, id, spot, onPath: nth, set: false, silk: 0, loom: 0,
        more: LAB.friendMore * pals + (isWeakTo(id, weak) ? weakTimes - 1 : 0) + (gift === 'high' ? GROUND.high - 1 : 0) + (rules.plays && f.play === 'front' && depth === 0 ? PLAY.frontMore : 0) + (nth > 0 ? PLAY.pathMore * nth : 0),
        times: (side === 'back' ? TURN.back : side === 'face' ? TURN.face : 1) * (rules.recharge ? chargeOf(f, at) : 1),
        size: sizeTimes(rules, id, machine),
      });
    });
  }
  if (rules.pool && f.energy - energy >= POOL.allIn) for (const x of slots) x.times *= POOL.allInTimes;
  const touch = (x: Slot, y: Slot) => x !== y && (x.key === y.key || board.beside[x.spot].includes(y.spot));
  const kind = (x: Slot) => pieceDef(x.id).kind;
  for (const x of slots) {
    if (kind(x) !== 'silk') continue;
    x.silk = slots.filter((y) => kind(y) === 'silk' && touch(x, y)).length;
    x.loom = slots.filter((y) => y.id === 'loom' && touch(x, y)).length;
  }
  const seen = new Set<Slot>();
  for (const x of slots) {
    if (seen.has(x)) continue;
    const all = [x];
    seen.add(x);
    for (const y of all) for (const z of slots) if (!seen.has(z) && kind(z) === kind(x) && touch(y, z)) (seen.add(z), all.push(z));
    if (all.length >= LAB.set) for (const y of all) (y.set = true), (y.more += LAB.setMore);
  }
  return { slots, quiet, energy, stamina };
}

export interface Plan extends Hit {
  slots: Slot[];
  quiet: Record<string, Why>;
  energy: number;
  stamina: Record<string, number>;
}
export function planOf(f: Lab, record = false): Plan {
  const all = slotsOf(f);
  return { ...runStrike(f, all.slots, record), ...all };
}

// ---- the giant's attacks ----

/** What the coming attacks take on each hex, before armor. */
export function hitsOf(f: Lab, blow = 1): Record<number, number> {
  const out: Record<number, number> = {};
  for (const a of f.next) for (const [spot, n] of Object.entries(a.hits)) out[Number(spot)] = (out[Number(spot)] ?? 0) + n * blow;
  return out;
}
export const blowTimes = (f: Lab, plan: Plan) => plan.blow * (f.set.rules.mood ? MOODS[f.mood].blow : 1) * (f.set.rules.plays && f.play === 'cover' ? PLAY.cover : 1);
export function lossesOf(f: Lab, plan = planOf(f)): Record<string, number> {
  const hits = hitsOf(f, blowTimes(f, plan));
  const out: Record<string, number> = {};
  for (const [key, spot] of Object.entries(f.at)) {
    const n = hits[spot] ?? 0;
    if (!n) continue;
    out[key] = Math.max(1, Math.round(isMachine(key) ? n * (f.set.giant.nature === 'breaker' ? MACHINE.longArms : 1) : n - f.set.people[key].armor));
  }
  return out;
}

const EASY: AttackId[] = ['stomp', 'sweep', 'roar', 'lob', 'scatter'];
const RING: AttackId[] = ['stomp', 'sweep', 'roar', 'lob', 'tail'];
/** The nth attack. All five come once before any comes again. It aims at where people stand when it is announced. */
function attackAt(f: Lab, n: number): Attack {
  const { board, rules, deal: seed, giant } = f.set;
  const mix = <T,>(from: T[], rng: () => number) => {
    const bag = [...from];
    return from.map(() => bag.splice(Math.floor(rng() * bag.length), 1)[0]);
  };
  const kinds = rules.turns ? RING : EASY;
  const id = mix(kinds, createRng(seed * 59 + Math.floor(n / kinds.length) * 13 + 7))[n % kinds.length];
  const rng = createRng(seed * 97 + n * 31 + 3);
  const spots = board.spots.map((_, i) => i);
  const aims = peopleOn(f).map((k) => f.at[k]).sort((a, b) => a - b);
  const at = aims.length ? aims[Math.floor(rng() * aims.length)] : spots[Math.floor(rng() * spots.length)];
  const { takes, around } = ATTACKS[id];
  const wide = giant.nature === 'wide' ? 1 : 0;
  const on = (list: number[]) => Object.fromEntries(list.map((i) => [i, takes]));
  const { lane } = board.spots[at];
  const turned = (i: number) => turnBetween(board.spots[i].lane, f.face);
  const other = lane + 1 < board.lanes ? lane + 1 : lane - 1;
  const hits = {
    roar: () => on(spots),
    lob: () => ({ ...Object.fromEntries(board.beside[at].map((i) => [i, around!])), ...on([at]) }),
    scatter: () => on(mix(spots, rng).slice(0, SCATTER)),
    tail: () => on(spots.filter((i) => turned(i) >= 5 - wide)),
    stomp: () => on(spots.filter((i) => (rules.turns ? turned(i) <= 1 + wide : board.spots[i].lane === lane || (wide && board.spots[i].lane === other)))),
    sweep: () => on(spots.filter((i) => (rules.turns ? turned(i) <= 3 + wide : board.spots[i].depth <= wide))),
  }[id]();
  return { id, hits };
}
function announce(f: Lab): Attack[] {
  // Two attacks a round while it rages, so they are counted apart.
  const n = f.round - 1;
  return f.set.rules.stages && f.foe.stage === 2 ? [attackAt(f, n), attackAt(f, n + 502)] : [attackAt(f, n)];
}

// ---- opening a fight ----

const deals = new Map<number, Deal>();
const dealt = (n: number) => deals.get(n) ?? (deals.set(n, deal(n, 'last')), deals.get(n)!);
/** More of the small and medium parts this team already has, so that packs can be filled. The same for every version that has packs. */
function morePacked(d: Deal): Partial<Record<PartId, number>> {
  const out = { ...d.s.run.parts };
  const kinds = offered(d.s.seed).filter((id) => out[id] && sizeOf(id) < 3);
  const rng = createRng(d.s.seed * 577 + 11);
  let room = d.team.length * STAMINA.room + 2 - Object.entries(out).reduce((n, [id, k]) => n + sizeOf(id as PartId) * k!, 0);
  while (room > 0 && kinds.length) {
    const id = kinds[Math.floor(rng() * kinds.length)];
    out[id]!++;
    room -= sizeOf(id);
  }
  return out;
}

/** A fight with an empty board. `power` and `big` come from sizeUp in suggest.ts. */
export function openLab(version: VersionId, seed: number, power: number, big: number, rules = versionOf(version).rules): Lab {
  const d = dealt(seed);
  const foe = foeOf(d.s);
  const people = Object.fromEntries(d.team.map((id) => {
    const person = d.s.people.find((x) => x.id === id)!;
    return [id, { person, most: healthNow(d.s, person), armor: armorOf(d.s, person) }];
  }));
  const friends = new Set(d.team.flatMap((a, i) => d.team.slice(i + 1).filter((b) => isFriends(d.s, a, b)).map((b) => pairOf(a, b))));
  const set: Setup = {
    deal: seed, version, rules, board: boardFor(rules), giant: { kind: d.s.run.kind, ...natureOf(d.s) }, weak: foe.weak, weakTimes: foe.weakTimes ?? 2, people, machines: d.machines, friends,
    parts: rules.stamina ? morePacked(d) : { ...d.s.run.parts }, power, big,
  };
  const round = (n: number, to = 50) => Math.max(to, Math.round(n / to) * to);
  const most = round(power * rules.size, 100);
  const f: Lab = {
    set, hold: {}, at: {}, from: {}, health: { ...Object.fromEntries(Object.entries(people).map(([k, x]) => [k, x.most])), ...Object.fromEntries(Object.keys(d.machines).map((k) => [k, MACHINE.health])) },
    lost: 0, begun: false, round: 1, camp: LAB.camp,
    foe: { health: most, most, calm: 0, need: round(most / 1.2, 100), poison: 0, stage: 1, plates: STAGES.plates, rage: round(power * STAGES.rage * rules.size), rageMost: round(power * STAGES.rage * rules.size), heart: round(power * STAGES.heart * rules.size), heartMost: round(power * STAGES.heart * rules.size) },
    next: [], order: FIRST_ORDER, off: {}, mood: 2, tricks: {}, energy: POOL.gain, wait: {}, held: {}, stamina: Object.fromEntries(d.team.map((k) => [k, STAMINA.start])),
    face: 6, cracks: [], holes: {}, gifts: [], play: 'out', path: [], rests: {}, did: {}, best: 0, fell: [], broke: [], said: [], over: null,
  };
  return { ...f, next: announce(f), gifts: rules.ground ? giftsAfter(f) : [] };
}
export const begin = (f: Lab): Lab => {
  if (!peopleOn(f).length || f.begun) return f;
  const g = { ...f, begun: true, from: f.at };
  // It takes aim at the team as it stands now.
  return { ...g, next: announce(g) };
};

// ---- what the versions add between rounds ----

function giftsAfter(f: Lab): Gift[] {
  const gifts = f.gifts.map((g) => ({ ...g, left: g.left - 1 })).filter((g) => g.left > 0 && !f.holes[g.spot]);
  const rng = createRng(f.set.deal * 131 + f.round * 17 + 5);
  const free = f.set.board.spots.map((_, i) => i).filter((i) => !f.holes[i] && !f.cracks.includes(i) && !gifts.some((g) => g.spot === i));
  const kinds: GiftId[] = ['high', 'spring', 'echo'];
  while (gifts.length < GROUND.gifts && free.length) {
    const id = kinds.find((k) => !gifts.some((g) => g.id === k)) ?? 'high';
    gifts.push({ id, spot: free.splice(Math.floor(rng() * free.length), 1)[0], left: GROUND.lasts });
  }
  return gifts;
}
export const needNow = (foe: FoeState) => Math.ceil(foe.need * (0.5 + (0.5 * Math.max(0, foe.health)) / foe.most));
export const isBeaten = (r: Rules, foe: FoeState): 'down' | 'calm' | null => (r.endless ? null : r.stages ? (foe.stage === 3 && foe.heart <= 0 ? 'down' : null) : foe.health <= 0 ? 'down' : foe.calm >= needNow(foe) ? 'calm' : null);
/** The mood after a strike: harm pushes it up, calm down, and both at once back toward the middle. */
export function moodAfter(f: Lab, hit: Hit): number {
  const [h, c] = [hit.harm / f.foe.most, hit.calm / f.foe.need];
  if (f.mood === 0 && hit.harm > 0) return 4;
  if (h + c < 0.01) return f.mood;
  const step = Math.max(h, c) >= MOOD_BIG ? 2 : 1;
  if (h > 1.5 * c) return Math.min(4, f.mood + step);
  if (c > 1.5 * h) return Math.max(0, f.mood - step);
  return f.mood + Math.sign(2 - f.mood);
}
/** Where it faces after a strike: toward whoever did the most, but only so far in one round. */
export function faceAfter(f: Lab, hit: Hit): number {
  const by: Record<string, number> = {};
  for (const b of hit.beats) if (b.key) by[b.key] = (by[b.key] ?? 0) + b.harm + b.calm;
  const top = Object.keys(by).filter((k) => k in f.at).sort((a, b) => by[b] - by[a])[0];
  if (!top || !by[top]) return f.face;
  const { lane } = f.set.board.spots[f.at[top]];
  const way = (lane - f.face + 12) % 12;
  const turn = Math.min(TURN.most, turnBetween(lane, f.face));
  return (f.face + (way <= 6 ? turn : 12 - turn)) % 12;
}

const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** One round: the strike, the attacks, a building at camp, and whatever the version does in between. */
export function strike(f: Lab): Lab {
  if (f.over || !f.begun || !peopleOn(f).length) return f;
  const { rules, board, giant } = f.set;
  const plan = planOf(f);
  const did = { ...f.did };
  for (const b of plan.beats) if (b.harm + b.calm) did[b.id] = (did[b.id] ?? 0) + b.harm + b.calm;
  const best = Math.max(f.best, plan.harm + plan.calm);
  const how = isBeaten(rules, plan.foe);
  if (how) return { ...f, foe: plan.foe, did, best, said: [], over: { won: true, how } };

  const said: string[] = [];
  const losses = lossesOf(f, plan);
  let at = { ...f.at };
  const health = { ...f.health };
  const [fell, broke] = [[...f.fell], [...f.broke]];
  let lost = f.lost;
  const takes = (key: string, n: number) => {
    if (!isMachine(key)) lost += Math.min(n, health[key]);
    health[key] -= n;
    if (health[key] > 0) return;
    health[key] = 0;
    at = without(at, key);
    (isMachine(key) ? broke : fell).push(nameOf(f, key));
    said.push(isMachine(key) ? `The ${nameOf(f, key).toLowerCase()} broke.` : `${nameOf(f, key)} fell.`);
  };
  const names = f.next.map((a) => ATTACKS[a.id].name.toLowerCase());
  const hurt = Object.keys(losses);
  const quiet = blowTimes(f, plan) === 0;
  said.push(quiet ? 'It sleeps through its turn.' : hurt.length ? `The ${listed(names)} hit ${listed(hurt.map((k) => (isMachine(k) ? `the ${nameOf(f, k).toLowerCase()}` : nameOf(f, k))))}.` : `The ${listed(names)} hit nobody.`);
  for (const [key, n] of Object.entries(losses)) takes(key, n);

  const foe: FoeState = { ...plan.foe };
  // Giants that mend or are restless do it here too, since the fight goes on for longer.
  if (giant.nature === 'mender') foe.health = Math.min(foe.most, foe.health + Math.round(foe.most * LAB.mends));
  if (giant.nature === 'restless') foe.calm = Math.round(foe.calm * (1 - LAB.wears));
  if (rules.stages) {
    if (foe.stage === 2) {
      const missed = Object.keys(at).filter((k) => !isMachine(k) && !losses[k]).length;
      if (f.foe.stage === 2 && missed) {
        const n = Math.round(foe.rageMost * STAGES.dodge * missed);
        foe.rage -= n;
        said.push(`It missed ${missed}, and its rage falls by ${n}.`);
        if (foe.rage <= 0) (foe.stage = 3), (foe.rage = 0);
      }
    }
    if (foe.stage === 3 && plan.foe.stage === 3) {
      const back = Math.round((Math.min(f.foe.stage === 3 ? f.foe.heart : foe.heartMost, foe.heartMost) - foe.heart) * STAGES.heals);
      if (back > 0) (foe.heart += back), said.push(`Its heart heals ${back}.`);
    }
    if (foe.stage !== f.foe.stage) said.push(foe.stage === 2 ? 'The hide is open. Now it rages, and attacks twice a round.' : 'Its rage is spent. The heart lies open.');
  }

  // Resting, energy and what is ready.
  const used = new Set(plan.slots.map((x) => x.key));
  const gone = moved(f);
  const rested = rules.choose ? Object.keys(at).filter((k) => !isMachine(k) && !used.has(k) && !gone.includes(k)) : [];
  for (const k of rested) health[k] = Math.min(mostHealth(f, k), health[k] + LAB.rest);
  const [wait, held] = [{ ...f.wait }, { ...f.held }];
  if (rules.recharge) {
    const went = new Set(plan.slots.map((x) => `${x.key}.${x.i}`));
    for (const key of Object.keys(f.at)) handsOf(f, key).forEach((id, i) => {
      const k = `${key}.${i}`;
      if (!id) return;
      if (went.has(k)) (wait[k] = (isMachine(key) ? 3 : sizeOf(id)) - 1), (held[k] = 0);
      else if (wait[k] > 0) wait[k]--;
      else held[k] = (held[k] ?? 0) + 1;
    });
  }
  const stamina = Object.fromEntries(Object.entries(plan.stamina).map(([k, n]) => [k, Math.min(STAMINA.most, n + STAMINA.gain + (rested.includes(k) ? STAMINA.rest : 0))]));

  // The ground.
  let [holes, cracks] = [f.holes, f.cracks];
  if (rules.ground) {
    for (const k of Object.keys(at)) if (f.gifts.some((g) => g.id === 'spring' && g.spot === at[k]) && health[k] < mostHealth(f, k)) (health[k] = Math.min(mostHealth(f, k), health[k] + GROUND.spring)), said.push(`The spring heals ${nameOf(f, k)}.`);
    holes = Object.fromEntries(Object.entries(holes).map(([i, n]) => [i, n - 1]).filter(([, n]) => Number(n) > 0));
    for (const i of cracks) holes[i] = GROUND.hole;
    for (const k of Object.keys(at)) {
      if (!holes[at[k]]) continue;
      const free = board.spots.map((_, i) => i).filter((i) => !holes[i] && !Object.values(at).includes(i));
      const near = free.sort((a, b) => stepsBetween(board, at[k], a) - stepsBetween(board, at[k], b) || a - b)[0];
      said.push(`The ground gives way under ${isMachine(k) ? `the ${nameOf(f, k).toLowerCase()}` : nameOf(f, k)}.`);
      at = near === undefined ? without(at, k) : { ...at, [k]: near };
      takes(k, GROUND.fall);
    }
    const rng = createRng(f.set.deal * 211 + f.round * 29 + 1);
    const struck = f.next.filter((a) => a.id !== 'roar').flatMap((a) => Object.keys(a.hits).map(Number)).filter((i) => !holes[i]);
    cracks = [];
    while (cracks.length < GROUND.cracks && struck.length) cracks.push(struck.splice(Math.floor(rng() * struck.length), 1)[0]);
  }
  const rests = Object.fromEntries(Object.entries(f.rests).map(([k, n]) => [k, n - 1]).filter(([, n]) => Number(n) > 0));
  if (rules.plays) rests[f.play] = PLAY.rests;

  const next: Lab = {
    ...f, foe, did, best, at, from: at, health, lost, fell, broke, wait, held, stamina, holes, cracks, rests,
    round: f.round + 1, camp: f.camp - 1, energy: Math.min(POOL.most, plan.energy + POOL.gain), mood: rules.mood ? moodAfter(f, plan) : f.mood, face: rules.turns ? faceAfter(f, plan) : f.face,
    tricks: rules.tricks ? { ...f.tricks, ...Object.fromEntries(plan.tricks.map((t) => [t, f.round])) } : f.tricks,
  };
  said.push(`Camp loses its ${CAMP_NAMES[LAB.camp - f.camp]}.`);
  next.said = said;
  next.gifts = rules.ground ? giftsAfter(next) : f.gifts;
  if (rules.plays && rests[next.play]) next.play = (Object.keys(PLAY_ORDER) as PlayId[]).find((p) => !rests[p] && p !== 'path')!;
  next.next = announce(next);
  if (!peopleOn(next).length || next.camp <= 0) next.over = { won: false };
  return next;
}
const PLAY_ORDER: Record<PlayId, 1> = { out: 1, in: 1, zigzag: 1, front: 1, cover: 1, path: 1 };
import { CAMP } from './versions';
const CAMP_NAMES = CAMP.map((x) => x.name.toLowerCase());
export function stepsBetween(b: Board, x: number, y: number): number {
  const [p, q] = [b.spots[x].hex, b.spots[y].hex];
  const [dq, dr] = [p.q - q.q, p.r - q.r];
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** A tap on a piece: it is held back, or goes off again. */
export function toggle(f: Lab, slot: string): Lab {
  if (!f.set.rules.choose || !f.begun || f.over) return f;
  return { ...f, off: { ...f.off, [slot]: !f.off[slot] } };
}
export function setPlay(f: Lab, play: PlayId, path: number[] = f.path): Lab {
  if (!f.set.rules.plays || f.rests[play] || f.over) return f;
  return { ...f, play, path };
}
/** Whether a hex can come next on a drawn path: beside the last one, not on it yet, and within the limit. */
export const canStep = (f: Lab, path: number[], spot: number) => path.length < PLAY.path && !path.includes(spot) && (!path.length || f.set.board.beside[path.at(-1)!].includes(spot));

/** How much of the giant is left, from 1 to 0. */
export function leftOf(r: Rules, foe: FoeState): number {
  if (r.stages) return foe.stage === 1 ? 0.67 + (0.33 * Math.max(0, foe.plates)) / STAGES.plates : foe.stage === 2 ? 0.34 + (0.33 * foe.rage) / foe.rageMost : (0.34 * Math.max(0, foe.heart)) / foe.heartMost;
  return Math.max(0, Math.min(foe.health / foe.most, 1 - foe.calm / needNow(foe)));
}
export { isFront };
