// Approach A, the rules: you see where every blow will land before it lands, then you move, shove and break parts to spoil it.
// Pure functions on plain data. Every change is reported as an event with a copy of the units after it, so the screen can play it back.
import {
  DIRECTIONS, brokenParts, cell, clone, createRng, facing, fallen, groundAt, hexAdd, hexDistance, inLand, makeLand, makeParts, neighbors, open, pathTo, reach,
  type Hex, type Land, type PartId, type Parts, type Rng, type Side, type Mood,
} from './kit';
import { GIANTS, type Kind } from './art';

export type Shape = 'front3' | 'around' | 'line' | 'blast' | 'one';
export interface Move {
  id: string;
  name: string;
  /** What it does besides damage, in a few words. */
  note: string;
  dmg: number;
  min: number;
  max: number;
  /** Goes over things and lands from above: reaches head and back, whichever way the giant faces. */
  high?: boolean;
  shape: Shape;
  push?: number;
  /** Rushes up to the target first, and hits harder the farther it ran. */
  charge?: boolean;
  /** The giant cannot step or turn until its next turn is over. */
  pin?: boolean;
  /** The next blow it has lined up lands for half. */
  daze?: boolean;
  /** Extra damage to the silk harness. */
  cuts?: number;
  pull?: boolean;
  /** Needs this part to work. */
  uses?: PartId;
  fx: 'bolt' | 'rock' | 'harpoon' | 'dust' | 'silk' | 'fire' | 'none';
}
export interface Spec {
  name: string;
  kind: Kind;
  hp: number;
  parts?: Parts;
  speed: number;
  flies?: boolean;
  /** A shot spoils after moving more than this. */
  moves: Move[];
}
const m = (id: string, name: string, dmg: number, min: number, max: number, shape: Shape, fx: Move['fx'], note: string, more: Partial<Move> = {}): Move => ({ id, name, dmg, min, max, shape, fx, note, ...more });

export const SPECS = {
  tallow: {
    name: 'Tallow', kind: 'mossback', hp: 0, speed: 2, parts: makeParts(8, 9, 10, 9, 0),
    moves: [
      m('gore', 'Gore', 4, 1, 1, 'one', 'none', 'Shoves it 1 hex', { push: 1, uses: 'arms' }),
      m('stomp', 'Stomp', 2, 0, 0, 'around', 'none', 'All hexes around it, and shoves', { push: 1, uses: 'legs' }),
      m('toss', 'Toss a boulder', 3, 2, 4, 'one', 'rock', 'Lands from above', { high: true, uses: 'head' }),
    ],
  },
  boar: {
    name: 'Great boar', kind: 'boar', hp: 6, speed: 3,
    moves: [m('charge', 'Charge', 2, 1, 4, 'one', 'none', '+1 for each hex it runs, and shoves', { push: 1, charge: true })],
  },
  moth: {
    name: 'Great moth', kind: 'moth', hp: 4, speed: 4, flies: true,
    moves: [
      m('cut', 'Cut the silk', 2, 1, 1, 'one', 'silk', '+2 to a silk harness', { high: true, cuts: 2 }),
      m('dust', 'Dust', 1, 1, 2, 'one', 'dust', 'Its next blow lands for half', { high: true, daze: true }),
    ],
  },
  kettle: {
    name: 'Steam crawler', kind: 'crawler', hp: 6, speed: 3,
    moves: [
      m('harpoon', 'Harpoon', 2, 1, 3, 'one', 'harpoon', 'Pins a giant, drags anything smaller', { pin: true, pull: true }),
      m('ram', 'Ram', 2, 1, 1, 'one', 'none', 'Shoves it 1 hex', { push: 1 }),
    ],
  },
  tom: {
    name: 'Long ballista', kind: 'ballista', hp: 4, speed: 1,
    moves: [m('bolt', 'Heavy bolt', 5, 3, 7, 'one', 'bolt', 'Needs a clear side to aim at')],
  },
  titan: {
    name: 'Titan', kind: 'titan', hp: 0, speed: 2, parts: makeParts(10, 13, 14, 12, 16),
    moves: [
      m('slam', 'Slam', 4, 1, 1, 'front3', 'none', 'Three hexes in front', { uses: 'arms' }),
      m('hurl', 'Hurl a rock', 3, 2, 5, 'blast', 'rock', 'Splashes for 1', { high: true, uses: 'arms' }),
      m('kick', 'Kick', 2, 1, 1, 'one', 'none', 'Shoves', { push: 1, uses: 'legs' }),
      m('butt', 'Headbutt', 2, 1, 1, 'one', 'none', '', {}),
    ],
  },
  burrow: {
    name: 'Burrowback', kind: 'burrowback', hp: 0, speed: 2, parts: makeParts(9, 10, 11, 17, 14),
    moves: [
      m('ram', 'Ram', 3, 1, 4, 'line', 'none', 'Runs through a line', { push: 1, uses: 'legs' }),
      m('gouge', 'Gouge', 3, 1, 1, 'one', 'none', '', { uses: 'arms' }),
      m('butt', 'Headbutt', 2, 1, 1, 'one', 'none', '', {}),
    ],
  },
  stag: {
    name: 'Rootstag', kind: 'rootstag', hp: 0, speed: 3, parts: makeParts(8, 12, 9, 10, 12),
    moves: [
      m('roots', 'Raise roots', 2, 2, 4, 'blast', 'fire', 'Seven hexes, 2 each', { uses: 'arms', high: true }),
      m('butt', 'Antlers', 3, 1, 1, 'front3', 'none', '', { uses: 'head' }),
      m('kick', 'Kick', 2, 1, 1, 'one', 'none', '', {}),
    ],
  },
  wagon: { name: 'Bolt wagon', kind: 'wagon', hp: 5, speed: 2, moves: [m('bolts', 'Bolts', 2, 1, 5, 'line', 'bolt', 'Hits the first thing in line')] },
  mortar: { name: 'Mortar', kind: 'mortar', hp: 4, speed: 1, moves: [m('shell', 'Fire pot', 2, 3, 6, 'blast', 'fire', 'Splashes for 1', { high: true })] },
  beetle: { name: 'War beetle', kind: 'beetle', hp: 4, speed: 3, moves: [m('bite', 'Bite', 2, 1, 1, 'one', 'none', '')] },
} satisfies Record<string, Spec>;
export type SpecId = keyof typeof SPECS;

export interface Unit {
  id: string;
  spec: SpecId;
  side: Side;
  at: Hex;
  face: number;
  hp: number;
  parts?: Parts;
  moved: boolean;
  acted: boolean;
  pinned: boolean;
  dazed: boolean;
  /** Its next blow: which one, and where, counted from where it stands. */
  plan: { move: number; dir: number; off: Hex } | null;
}
export interface Place {
  id: string;
  name: string;
  kind: 'orchard' | 'quarry' | 'outpost';
  at: Hex;
  hp: number;
  max: number;
}
export interface Battle {
  land: Land;
  units: Unit[];
  places: Place[];
  round: number;
  seed: number;
  over: null | { won: boolean; words: string };
  log: string[];
  rolls: number;
}
export type Ev =
  | { t: 'move'; id: string; path: Hex[] }
  | { t: 'attack'; id: string; to: Hex; fx: Move['fx']; name: string }
  | { t: 'hurt'; at: Hex; n: number; part?: PartId; broke?: boolean }
  | { t: 'word'; at: Hex; words: string; tone: 'good' | 'bad' | 'plain' }
  | { t: 'fall'; at: Hex; giant: boolean }
  | { t: 'free'; at: Hex }
  | { t: 'crash'; at: Hex };
export interface Beat {
  ev: Ev;
  after: { units: Unit[]; places: Place[] };
}

export const specOf = (u: Unit): Spec => SPECS[u.spec];
export const isGiant = (u: Unit) => GIANTS.has(specOf(u).kind);
export const maxHp = (u: Unit) => specOf(u).hp;
const same = (a: Hex, b: Hex) => a.q === b.q && a.r === b.r;
export const unitAt = (b: Battle, h: Hex) => b.units.find((u) => same(u.at, h));
export const placeAt = (b: Battle, h: Hex) => b.places.find((p) => p.hp > 0 && same(p.at, h));
export const broken = (u: Unit) => (u.parts ? brokenParts(u.parts) : []);
export const usable = (u: Unit, mv: Move) => !mv.uses || !broken(u).includes(mv.uses);
/** Broken legs leave a giant 1 hex a turn, and a blind one only strikes what is next to it. */
export const speedOf = (u: Unit) => (u.pinned ? 0 : broken(u).includes('legs') ? 1 : specOf(u).speed);
export const rangeOf = (u: Unit, mv: Move) => (broken(u).includes('head') ? Math.min(1, mv.max) : mv.max);

export interface Setup {
  id: string;
  name: string;
  note: string;
  foes: SpecId[];
  mood: Mood;
}
export const SETUPS: Setup[] = [
  { id: 'one', name: 'One Titan', note: 'A Titan and two war beetles', foes: ['titan', 'beetle', 'beetle'], mood: 'meadow' },
  { id: 'two', name: 'Two giants', note: 'Titan, Burrowback, bolt wagon, beetle', foes: ['titan', 'burrow', 'wagon', 'beetle'], mood: 'dusk' },
  { id: 'three', name: 'The herd', note: 'Three giants, mortar, bolt wagon, beetle', foes: ['titan', 'burrow', 'stag', 'mortar', 'wagon', 'beetle'], mood: 'ember' },
];

/** Giants you freed come along to the next battle, on your side. */
export type Ally = 'titan' | 'burrow' | 'stag';
export const isAlly = (s: SpecId): s is Ally => s === 'titan' || s === 'burrow' || s === 'stag';

export function start(seed: number, setup: Setup, allies: Ally[] = []): Battle {
  const cols = 11;
  const rows = 11;
  const us: [SpecId, Hex][] = [['tallow', cell(5, 7)], ['boar', cell(3, 7)], ['moth', cell(7, 7)], ['kettle', cell(8, 9)], ['tom', cell(3, 9)]];
  allies.slice(0, 3).forEach((a, i) => us.push([a, [cell(6, 8), cell(2, 8), cell(4, 8)][i]]));
  const spots = [cell(5, 1), cell(2, 1), cell(8, 1), cell(4, 0), cell(10, 1), cell(6, 1)];
  const homes: [Place['kind'], string, Hex][] = [['orchard', 'Orchard', cell(1, 6)], ['quarry', 'Quarry', cell(9, 6)], ['outpost', 'Outpost', cell(5, 10)]];
  const land = makeLand(seed, { cols, rows, woods: 5, hills: 3, peaks: 3, water: 2, bogs: 1, mood: setup.mood }, [...us.map((u) => u[1]), ...spots, ...homes.map((h) => h[2])]);
  const make = (spec: SpecId, side: Side, at: Hex, i: number): Unit => {
    const s: Spec = SPECS[spec];
    const parts = s.parts && clone(s.parts);
    if (parts && side === 'us') parts.harness = { hp: 0, max: 0 };
    return { id: `${side}${i}`, spec, side, at, face: side === 'us' ? 4 : 1, hp: s.hp, parts, moved: false, acted: false, pinned: false, dazed: false, plan: null };
  };
  const b: Battle = {
    land, seed, round: 1, over: null, rolls: 0,
    units: [...us.map(([s, at], i) => make(s, 'us', at, i)), ...setup.foes.map((s, i) => make(s, 'foe', spots[i], i))],
    places: homes.map(([kind, name, at], i) => ({ id: `p${i}`, kind, name, at, hp: setup.id === 'three' ? 9 : 6, max: setup.id === 'three' ? 9 : 6 })),
    log: ['Red stripes show where each blow will land.'],
  };
  foePlans(b, []);
  return b;
}

const rngOf = (b: Battle): Rng => createRng(b.seed * 131 + ++b.rolls * 7919);

export function reachable(b: Battle, u: Unit) {
  const flies = !!specOf(u).flies;
  const giant = isGiant(u);
  const all = reach(u.at, speedOf(u), (to) => {
    if (!open(b.land, to, giant, flies)) return Infinity;
    const other = unitAt(b, to);
    if (other && other.side !== u.side && !flies) return Infinity;
    const g = groundAt(b.land, to);
    return flies ? 1 : g === 'bog' || g === 'water' || (g === 'hill' && !giant) ? 2 : 1;
  });
  for (const [k, v] of all) if (!same(v.at, u.at) && (unitAt(b, v.at) || placeAt(b, v.at))) all.delete(k);
  return all;
}

/** Which parts can be hit from there. In front: head, arms and legs. Behind: back, legs and the harness. From above: head and back. */
export function openParts(target: Unit, from: Hex, mv: Move): PartId[] {
  if (!target.parts) return [];
  const p = target.parts;
  const d = (facing(target.at, from) - target.face + 6) % 6;
  const front = d === 0 || d === 1 || d === 5;
  const list: PartId[] = mv.high ? ['head', 'back'] : front ? ['head', 'arms', 'legs'] : ['back', 'legs'];
  // The rider is shielded from the front until the giant is on its knees.
  if (!front || p.legs.hp <= 0) list.push('harness');
  return list.filter((k) => p[k].hp > 0);
}
export function damageTo(b: Battle, u: Unit, mv: Move, target: Unit | null, part: PartId | null, ran = 0): number {
  let n = mv.dmg + (mv.charge ? ran : 0);
  if (part === 'harness' && mv.cuts) n += mv.cuts;
  if (groundAt(b.land, u.at) === 'hill' && mv.max > 1 && !mv.charge) n += 1;
  if (u.dazed) n = Math.floor(n / 2);
  if (target && !target.parts && groundAt(b.land, target.at) === 'wood' && mv.max > 1 && !mv.high && !mv.charge) n -= 1;
  return Math.max(1, n);
}
/** The hex a charge starts its blow from, and how far it ran. Null when nothing is clear. */
export function chargeSpot(b: Battle, u: Unit, to: Hex): { at: Hex; ran: number; path: Hex[] } | null {
  const dir = facing(u.at, to);
  const path = [u.at];
  let h = u.at;
  for (let i = 0; i < 4; i++) {
    const n = hexAdd(h, DIRECTIONS[dir]);
    if (same(n, to)) return { at: h, ran: i, path };
    if (!open(b.land, n, false) || unitAt(b, n) || placeAt(b, n)) return null;
    h = n;
    path.push(h);
  }
  return null;
}
export function targets(b: Battle, u: Unit, mv: Move): Unit[] {
  if (!usable(u, mv)) return [];
  if (mv.shape === 'around') return b.units.filter((t) => t.side === 'foe' && hexDistance(t.at, u.at) === 1);
  return b.units.filter((t) => {
    if (t.side !== 'foe') return false;
    const d = hexDistance(t.at, u.at);
    if (d < mv.min || d > rangeOf(u, mv)) return false;
    if (mv.charge) return !!chargeSpot(b, u, t.at);
    if (mv.shape === 'line' && !area(b, u.at, mv, facing(u.at, t.at), t.at, u).some((h) => same(h, t.at))) return false;
    return !t.parts || openParts(t, u.at, mv).length > 0;
  });
}
/** Every hex a blow would land on. The first one is its heart; the rest of a blast is splash. */
export function area(b: Battle, at: Hex, mv: Move, dir: number, to: Hex, self: Unit): Hex[] {
  const out: Hex[] = [];
  if (mv.shape === 'front3') for (const d of [0, 1, 5]) out.push(hexAdd(at, DIRECTIONS[(dir + d) % 6]));
  else if (mv.shape === 'around') out.push(...neighbors(at));
  else if (mv.shape === 'blast') out.push(to, ...neighbors(to));
  else if (mv.shape === 'line') {
    let h = at;
    for (let i = 0; i < mv.max; i++) {
      h = hexAdd(h, DIRECTIONS[dir]);
      if (!inLand(b.land, h) || groundAt(b.land, h) === 'peak') break;
      out.push(h);
      const hit = unitAt(b, h);
      if (mv.fx === 'bolt' && ((hit && hit !== self) || placeAt(b, h))) break;
    }
  } else out.push(to);
  return out.filter((h) => inLand(b.land, h));
}
export function planArea(b: Battle, u: Unit): Hex[] {
  if (!u.plan) return [];
  const mv = specOf(u).moves[u.plan.move];
  if (!usable(u, mv)) return [];
  return area(b, u.at, mv, u.plan.dir, hexAdd(u.at, u.plan.off), u);
}

class Tape {
  beats: Beat[] = [];
  private b: Battle;
  constructor(b: Battle) {
    this.b = b;
  }
  add(ev: Ev) {
    this.beats.push({ ev, after: clone({ units: this.b.units, places: this.b.places }) });
  }
}

function drop(b: Battle, tape: Tape, u: Unit, words: string) {
  b.units = b.units.filter((x) => x !== u);
  tape.add({ t: 'fall', at: u.at, giant: isGiant(u) });
  b.log.unshift(words);
}
function hurt(b: Battle, tape: Tape, u: Unit, n: number, part: PartId | null) {
  if (!b.units.includes(u)) return;
  if (!u.parts) {
    u.hp -= n;
    tape.add({ t: 'hurt', at: u.at, n });
    if (u.hp <= 0) drop(b, tape, u, `${specOf(u).name} is down.`);
    return;
  }
  const p = part && u.parts[part].hp > 0 ? part : (['legs', 'arms', 'back', 'head'] as PartId[]).find((k) => u.parts![k].hp > 0);
  if (!p) return;
  u.parts[p].hp = Math.max(0, u.parts[p].hp - n);
  const broke = u.parts[p].hp === 0;
  tape.add({ t: 'hurt', at: u.at, n, part: p, broke });
  if (!broke) return;
  if (p === 'harness') {
    u.side = 'free';
    u.plan = null;
    u.pinned = u.dazed = false;
    tape.add({ t: 'free', at: u.at });
    b.log.unshift(`The silk is cut. The ${specOf(u).name} is free, and it turns on its riders.`);
  } else if (fallen(u.parts)) drop(b, tape, u, u.side === 'us' ? `${specOf(u).name} has fallen.` : `The ${specOf(u).name} falls. Its body is a new place to explore.`);
  else b.log.unshift(`${specOf(u).name}: ${BROKE[p]}`);
}
export const BROKE: Record<PartId, string> = {
  head: 'blind now. It can only strike what is next to it.',
  arms: 'its arms are done. The big blows are gone.',
  legs: 'down on its knees. 1 hex a turn, and the harness is open from any side.',
  back: 'its back is broken. One step closer to falling.',
  harness: 'free.',
};
function shove(b: Battle, tape: Tape, u: Unit, dir: number, by: Unit) {
  if (!b.units.includes(u) || (isGiant(u) && !isGiant(by))) return;
  const to = hexAdd(u.at, DIRECTIONS[dir]);
  if (!inLand(b.land, to)) return;
  const other = unitAt(b, to);
  const wall = groundAt(b.land, to) === 'peak' && !specOf(u).flies;
  if (other || wall || placeAt(b, to)) {
    tape.add({ t: 'crash', at: u.at });
    const heavy = isGiant(u) ? 3 : 2;
    hurt(b, tape, u, heavy, 'back');
    if (other) hurt(b, tape, other, isGiant(u) ? 3 : 1, 'legs');
    return;
  }
  u.at = to;
  tape.add({ t: 'move', id: u.id, path: [to] });
  if (groundAt(b.land, to) === 'water' && !specOf(u).flies) {
    if (isGiant(u)) hurt(b, tape, u, 3, 'legs');
    else drop(b, tape, u, `${specOf(u).name} is swept away.`);
  }
}

export function walk(b0: Battle, id: string, to: Hex): { b: Battle; beats: Beat[] } {
  const b = clone(b0);
  const tape = new Tape(b);
  const u = b.units.find((x) => x.id === id)!;
  const path = pathTo(reachable(b, u), to).slice(1);
  if (!path.length) return { b, beats: [] };
  u.face = facing(path[path.length - 2] ?? u.at, to);
  u.at = to;
  u.moved = true;
  tape.add({ t: 'move', id, path });
  return { b, beats: tape.beats };
}

export function strike(b0: Battle, id: string, moveIdx: number, to: Hex, part: PartId | null): { b: Battle; beats: Beat[] } {
  const b = clone(b0);
  const tape = new Tape(b);
  const u = b.units.find((x) => x.id === id)!;
  blow(b, tape, u, moveIdx, facing(u.at, to), to, part);
  u.acted = u.moved = true;
  check(b);
  return { b, beats: tape.beats };
}

function blow(b: Battle, tape: Tape, u: Unit, moveIdx: number, dir: number, to: Hex, part: PartId | null) {
  const mv = specOf(u).moves[moveIdx];
  let ran = 0;
  if (mv.shape !== 'around') u.face = dir;
  if (mv.charge) {
    const c = chargeSpot(b, u, to);
    if (c && c.ran) {
      ran = c.ran;
      u.at = c.at;
      tape.add({ t: 'move', id: u.id, path: c.path.slice(1) });
    }
  }
  const from = u.at;
  const hexes = area(b, from, mv, dir, to, u);
  tape.add({ t: 'attack', id: u.id, to: mv.shape === 'line' ? hexes[hexes.length - 1] ?? to : to, fx: mv.fx, name: mv.name });
  const hits = hexes.map((h) => ({ h, unit: unitAt(b, h), place: placeAt(b, h) }));
  hits.forEach(({ h, unit, place }, i) => {
    const splash = mv.shape === 'blast' && i > 0;
    if (unit && unit !== u && !(u.side === 'us' && unit.side === 'us')) {
      let n = damageTo(b, u, mv, unit, part, ran);
      if (splash) n = u.spec === 'stag' ? n : 1;
      const at = unit.parts ? part ?? firstOpen(unit, from, mv) : null;
      hurt(b, tape, unit, n, at);
      if (mv.daze && b.units.includes(unit) && unit.side === 'foe') {
        unit.dazed = true;
        tape.add({ t: 'word', at: unit.at, words: 'Dazed', tone: 'good' });
      }
      if (mv.pin && unit.parts && b.units.includes(unit) && unit.side === 'foe') {
        unit.pinned = true;
        tape.add({ t: 'word', at: unit.at, words: 'Pinned', tone: 'good' });
      } else if (mv.pull && b.units.includes(unit) && !unit.parts && hexDistance(from, unit.at) > 1) shove(b, tape, unit, facing(unit.at, from), u);
      if (mv.push) shove(b, tape, unit, mv.shape === 'line' ? dir : facing(from, h), u);
    }
    if (place && u.side === 'foe') {
      const n = Math.min(place.hp, splash && u.spec !== 'stag' ? 1 : damageTo(b, u, mv, null, null));
      place.hp -= n;
      tape.add({ t: 'hurt', at: h, n });
      if (place.hp <= 0) {
        tape.add({ t: 'fall', at: h, giant: true });
        b.log.unshift(`${place.name} is lost.`);
      }
    }
  });
  // A ram carries the giant along its line as far as it is clear.
  if (mv.shape === 'line' && mv.fx === 'none' && b.units.includes(u)) {
    const path: Hex[] = [];
    for (const h of hexes) {
      if (unitAt(b, h) || placeAt(b, h) || groundAt(b.land, h) === 'peak') break;
      path.push(h);
    }
    if (path.length) {
      u.at = path[path.length - 1];
      tape.add({ t: 'move', id: u.id, path });
    }
  }
}
const firstOpen = (t: Unit, from: Hex, mv: Move) => openParts(t, from, mv).sort((x, y) => (x === 'harness' ? 1 : 0) - (y === 'harness' ? 1 : 0) || t.parts![y].hp - t.parts![x].hp)[0] ?? null;

function check(b: Battle) {
  if (b.over) return;
  const giants = b.units.filter((u) => u.side === 'foe' && isGiant(u));
  const free = b.units.filter((u) => u.side === 'free').length;
  const lost = b.places.filter((p) => p.hp <= 0).length;
  if (!giants.length) b.over = { won: true, words: free ? `${free} ${free > 1 ? 'giants' : 'giant'} set free. The riders run for it.` : 'The last giant falls. The riders run for it.' };
  else if (!b.units.some((u) => u.side === 'us')) b.over = { won: false, words: 'Nobody is left to fight.' };
  else if (lost >= 2) b.over = { won: false, words: 'Two places are lost. You pull back to camp, which holds.' };
}

/** Foes that can move do, then every foe lines up the blow it will land at the end of your next turn. */
function foePlans(b: Battle, beats: Beat[]) {
  const tape = new Tape(b);
  const rng = rngOf(b);
  const claimed: Hex[] = [];
  for (const u of b.units.filter((x) => x.side === 'foe')) {
    let best = { s: -Infinity, at: u.at, plan: null as Unit['plan'], face: u.face };
    const spots = [...reachable(b, u).values()];
    const goals = [...b.units.filter((x) => x.side !== 'foe').map((x) => x.at), ...b.places.filter((p) => p.hp > 0).map((p) => p.at)];
    const turns = u.pinned ? [u.face] : [0, 1, 2, 3, 4, 5];
    for (const spot of spots) {
      const near = goals.length ? Math.min(...goals.map((g) => hexDistance(g, spot.at))) : 0;
      specOf(u).moves.forEach((mv, i) => {
        if (!usable(u, mv)) return;
        const aims: { dir: number; to: Hex }[] =
          mv.shape === 'line' || mv.shape === 'front3'
            ? turns.map((dir) => ({ dir, to: hexAdd(spot.at, DIRECTIONS[dir]) }))
            : goals.filter((g) => hexDistance(g, spot.at) >= mv.min && hexDistance(g, spot.at) <= rangeOf(u, mv)).map((g) => ({ dir: facing(spot.at, g), to: g }));
        for (const a of aims) {
          if (u.pinned && a.dir !== u.face && !mv.high) continue;
          let s = rng() * 1.2 - near * 0.15;
          let harm = 0;
          const old = u.at;
          u.at = spot.at;
          area(b, spot.at, mv, a.dir, a.to, u).forEach((h, j) => {
            const hit = unitAt(b, h);
            const pl = placeAt(b, h);
            const n = mv.shape === 'blast' && j > 0 && u.spec !== 'stag' ? 1 : mv.dmg;
            if ((hit && hit.side !== 'foe') || pl) harm += n;
            if (hit && hit !== u) s += hit.side === 'foe' ? -n * 1.6 : n * (hit.parts ? 1 : 1.25);
            if (pl) s += n * 1.5;
            if (claimed.some((c) => same(c, h))) s -= 1.2;
          });
          u.at = old;
          if (harm > 0 && s > best.s) best = { s, at: spot.at, plan: { move: i, dir: a.dir, off: { q: a.to.q - spot.at.q, r: a.to.r - spot.at.r } }, face: a.dir };
        }
      });
      const idle = -near - 1;
      if (idle > best.s) best = { s: idle, at: spot.at, plan: null, face: goals.length ? facing(spot.at, goals.reduce((p, g) => (hexDistance(g, spot.at) < hexDistance(p, spot.at) ? g : p))) : u.face };
    }
    const path = same(best.at, u.at) ? [] : pathTo(reachable(b, u), best.at).slice(1);
    u.at = best.at;
    if (!u.pinned) u.face = best.face;
    u.plan = best.plan;
    claimed.push(...planArea(b, u));
    if (path.length) tape.add({ t: 'move', id: u.id, path });
  }
  for (const u of b.units) if (u.side === 'foe') u.pinned = false;
  beats.push(...tape.beats);
}

function freeTurn(b: Battle, tape: Tape) {
  for (const u of b.units.filter((x) => x.side === 'free')) {
    const foes = b.units.filter((x) => x.side === 'foe');
    if (!foes.length) return;
    const spots = [...reachable(b, u).values()].sort((x, y) => Math.min(...foes.map((f) => hexDistance(f.at, x.at))) - Math.min(...foes.map((f) => hexDistance(f.at, y.at))) || x.cost - y.cost);
    if (!same(spots[0].at, u.at)) {
      const path = pathTo(reachable(b, u), spots[0].at).slice(1);
      u.at = spots[0].at;
      tape.add({ t: 'move', id: u.id, path });
    }
    const near = foes.find((f) => hexDistance(f.at, u.at) === 1);
    if (near) {
      const i = specOf(u).moves.findIndex((mv) => usable(u, mv) && (mv.shape === 'one' || mv.shape === 'front3') && mv.min <= 1);
      if (i >= 0) {
        // It never strikes your side: a free giant uses only a blow at one body.
        u.face = facing(u.at, near.at);
        tape.add({ t: 'attack', id: u.id, to: near.at, fx: 'none', name: 'Payback' });
        hurt(b, tape, near, 3, firstOpen(near, u.at, specOf(u).moves[i]));
      }
    }
  }
}

export function endTurn(b0: Battle): { b: Battle; beats: Beat[] } {
  const b = clone(b0);
  const tape = new Tape(b);
  freeTurn(b, tape);
  for (const id of b.units.filter((u) => u.side === 'foe').map((u) => u.id)) {
    const u = b.units.find((x) => x.id === id);
    if (!u || u.side !== 'foe' || !u.plan) continue;
    const mv = specOf(u).moves[u.plan.move];
    if (usable(u, mv)) blow(b, tape, u, u.plan.move, u.plan.dir, hexAdd(u.at, u.plan.off), null);
    else tape.add({ t: 'word', at: u.at, words: 'Spoiled', tone: 'good' });
    u.plan = null;
    u.dazed = false;
  }
  check(b);
  if (!b.over) {
    for (const u of b.units) u.moved = u.acted = false;
    b.round++;
    const beats = tape.beats;
    foePlans(b, beats);
    return { b, beats };
  }
  return { b, beats: tape.beats };
}

/** What the blows lined up right now would do if you ended the turn here: health lost by each unit and place, by id. */
export function forecast(b: Battle): Map<string, { n: number; falls: boolean }> {
  const out = new Map<string, { n: number; falls: boolean }>();
  const { beats } = endTurn(b);
  const note = (id: string, n: number, falls: boolean) => {
    const old = out.get(id);
    out.set(id, { n: (old?.n ?? 0) + n, falls: falls || !!old?.falls });
  };
  let before: { units: Unit[]; places: Place[] } = b;
  for (const { ev, after } of beats) {
    if (ev.t === 'hurt') {
      const u = before.units.find((x) => same(x.at, ev.at));
      const p = before.places.find((x) => same(x.at, ev.at) && x.hp > 0);
      if (u) note(u.id, ev.n, false);
      else if (p) note(p.id, ev.n, p.hp <= ev.n);
    } else if (ev.t === 'fall') {
      const u = before.units.find((x) => same(x.at, ev.at));
      if (u) note(u.id, 0, true);
    }
    // A unit that falls is already gone from the copy after its last blow, so keep the older one until it is noted.
    if (ev.t !== 'attack') before = { units: [...after.units, ...before.units.filter((x) => !after.units.some((y) => y.id === x.id))], places: after.places };
  }
  return out;
}

/** A plain player for checking that the fights can be won, and how long they run. */
export function autoTurn(b: Battle): Battle {
  for (const id of b.units.filter((u) => u.side === 'us').map((u) => u.id)) {
    const u0 = b.units.find((x) => x.id === id);
    if (!u0 || b.over) continue;
    let best = { s: 0, to: null as Hex | null, act: null as null | [number, Hex, PartId | null] };
    for (const spot of reachable(b, u0).values()) {
      const u = { ...u0, at: spot.at };
      const b2 = { ...b, units: b.units.map((x) => (x.id === id ? u : x)) };
      const danger = b.units.filter((f) => f.side === 'foe').some((f) => planArea(b2, f).some((h) => same(h, spot.at))) ? 2.5 : 0;
      const near = Math.min(...b.units.filter((f) => f.side === 'foe').map((f) => hexDistance(f.at, spot.at)));
      const s0 = -danger - Math.abs(near - (u.spec === 'tom' ? 5 : 1)) * 0.2;
      if (s0 > best.s || !best.to) best = { s: s0, to: spot.at, act: null };
      specOf(u).moves.forEach((mv, i) => {
        for (const t of targets(b2, u, mv)) {
          const parts: (PartId | null)[] = t.parts ? openParts(t, mv.charge ? chargeSpot(b2, u, t.at)!.at : spot.at, mv) : [null];
          for (const p of parts) {
            const n = damageTo(b2, u, mv, t, p, mv.charge ? chargeSpot(b2, u, t.at)!.ran : 0);
            const left = p ? t.parts![p].hp : t.hp;
            const s = s0 + Math.min(n, left) + (n >= left ? 3 : 0) + (p === 'harness' ? 2 : 0) + (p ? (1 - left / t.parts![p].max) * 1.5 : 0) + (mv.push ? 0.5 : 0) + (mv.daze ? 1 : 0);
            if (s > best.s) best = { s, to: spot.at, act: [i, t.at, p] };
          }
        }
      });
    }
    if (best.to && !same(best.to, u0.at)) b = walk(b, id, best.to).b;
    if (best.act) b = strike(b, id, ...best.act).b;
  }
  return b.over ? b : endTurn(b).b;
}
