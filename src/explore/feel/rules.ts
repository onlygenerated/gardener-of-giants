import { DIRECTIONS, hexAdd, hexDistance, hexKey, hexesInRange, hexRound, neighbors, parseHexKey, type Hex } from '../../hex/hex';
import { AREAS, FIGHT, FOES, HEROES, HERO_KINDS, type Act, type AreaKind, type FoeKind, type HeroKind } from './data';

// The sandbox's own small fight: every person walks up to 3 and acts once, then the creatures go. The rules change the
// state at once and list what happened, and the stage plays that list back.

export type Tile = 'floor' | 'grass' | 'rock' | 'water' | 'ash';
export type DamageKind = 'hit' | 'shot' | 'poison' | 'fire' | 'blast' | 'claw';

export interface Unit {
  id: string;
  side: 'hero' | 'foe';
  kind: HeroKind | FoeKind;
  name: string;
  at: Hex;
  hp: number;
  max: number;
  poison: number;
  burn: number;
  facing: number;
  /** Heroes. */
  moved: number;
  acted: boolean;
  rest: number;
  /** Creatures. */
  holds: string | null;
  tell: Hex[];
  under: boolean;
  dazed: boolean;
  swell: number;
  echo: Act | null;
}

export interface Ground {
  fire: number;
  gas: number;
}

export interface Fight {
  area: AreaKind;
  round: number;
  tiles: Map<string, Tile>;
  ground: Map<string, Ground>;
  units: Unit[];
  /** Creatures still to come in. */
  waiting: FoeKind[];
  bonus: number;
  over: 'win' | 'lose' | null;
  rng: () => number;
}

export type Ev =
  | { t: 'walk'; id: string; to: Hex; how: 'walk' | 'fly' | 'push' | 'hop' | 'pull' }
  | { t: 'face'; id: string; facing: number }
  | { t: 'strike'; id: string; at: Hex; how: 'club' | 'sweep' | 'bite' | 'spear' | 'grab' }
  | { t: 'shot'; from: Hex; to: Hex; how: 'arrow' | 'firearrow' | 'dart' | 'pot' | 'tongue' | 'echo'; id: string }
  | { t: 'hurt'; id: string; n: number; hp: number; how: DamageKind }
  | { t: 'note'; id: string; text: string; tone: 'good' | 'bad' | 'plain' }
  | { t: 'status'; id: string; poison: number; burn: number }
  | { t: 'ground'; key: string; fire: number; gas: number; tile: Tile }
  | { t: 'burst'; at: Hex; radius: number; how: 'fire' | 'gas' | 'blast' | 'dirt' }
  | { t: 'tell'; id: string; hexes: Hex[] }
  | { t: 'under'; id: string; under: boolean; dazed: boolean; at: Hex }
  | { t: 'swell'; id: string; n: number }
  | { t: 'hold'; id: string; target: string | null }
  | { t: 'dead'; id: string }
  | { t: 'wind'; id: string }
  | { t: 'arrive'; id: string; unit: Unit }
  | { t: 'heal'; id: string; n: number; hp: number }
  | { t: 'turn'; who: 'you' | 'them'; round: number };

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ORIGIN: Hex = { q: 0, r: 0 };

const blank = { poison: 0, burn: 0, moved: 0, acted: false, rest: 0, holds: null, tell: [], under: false, dazed: false, swell: 0, echo: null };
const foe = (kind: FoeKind, i: number, at: Hex): Unit => ({ ...blank, id: `${kind}${i}`, side: 'foe', kind, name: FOES[kind].name, at, hp: FOES[kind].health, max: FOES[kind].health, facing: 1, under: kind === 'mole' });

export function newFight(o: { seed: number; area: AreaKind; foes: FoeKind[]; health?: Partial<Record<HeroKind, number>>; maxHealth?: number; bonus?: number }): Fight {
  const rng = seeded(o.seed);
  const look = AREAS[o.area];
  const tiles = new Map<string, Tile>();
  const heroStart: Hex[] = [{ q: 0, r: 3 }, { q: -2, r: 4 }, { q: 2, r: 2 }];
  const foeStart: Hex[] = [{ q: 0, r: -3 }, { q: 2, r: -4 }, { q: -2, r: -2 }, { q: 3, r: -2 }, { q: -3, r: 0 }, { q: 1, r: -2 }];
  const keep = new Set([...heroStart, ...foeStart, ORIGIN].map(hexKey));
  // Hexes blocked at random can wall off part of the board, so draw again until every open hex joins up.
  for (let tries = 0; tries < 40; tries++) {
    for (const h of hexesInRange(ORIGIN, FIGHT.radius)) {
      const k = hexKey(h);
      const x = rng();
      let tile: Tile = 'floor';
      if (!keep.has(k) && x < look.rockShare) tile = 'rock';
      else if (!keep.has(k) && x < look.rockShare + look.waterShare) tile = 'water';
      else if (x > 1 - look.grassShare) tile = 'grass';
      tiles.set(k, tile);
    }
    const seen = new Set([hexKey(ORIGIN)]);
    const open = [ORIGIN];
    while (open.length) for (const n of neighbors(open.pop()!)) {
      const k = hexKey(n);
      if (!seen.has(k) && tiles.has(k) && tiles.get(k) !== 'rock') {
        seen.add(k);
        open.push(n);
      }
    }
    if ([...tiles].every(([k, v]) => v === 'rock' || seen.has(k))) break;
  }
  const max = o.maxHealth ?? FIGHT.heroHealth;
  const units: Unit[] = HERO_KINDS.map((kind, i) => ({ ...blank, id: kind, side: 'hero' as const, kind, name: HEROES[kind].name, at: heroStart[i], hp: o.health?.[kind] ?? max, max, facing: 4 }));
  o.foes.slice(0, FIGHT.atOnce).forEach((kind, i) => units.push(foe(kind, i, foeStart[i])));
  const f: Fight = { area: o.area, round: 1, tiles, ground: new Map(), units, waiting: o.foes.slice(FIGHT.atOnce), bonus: o.bonus ?? 0, over: null, rng };
  for (const u of units) if (u.kind === 'moth') u.tell = flight(f, u);
  return f;
}

export const alive = (f: Fight, side?: Unit['side']) => f.units.filter((u) => u.hp > 0 && (!side || u.side === side));
export const unitAt = (f: Fight, h: Hex) => alive(f).find((u) => !u.under && u.at.q === h.q && u.at.r === h.r);
const groundAt = (f: Fight, h: Hex): Ground => f.ground.get(hexKey(h)) ?? { fire: 0, gas: 0 };
const open = (f: Fight, h: Hex) => {
  const t = f.tiles.get(hexKey(h));
  return t !== undefined && t !== 'rock';
};
const free = (f: Fight, h: Hex) => open(f, h) && !unitAt(f, h);
export const heldBy = (f: Fight, id: string) => alive(f, 'foe').find((u) => u.holds === id);

export function directionTo(a: Hex, b: Hex): number {
  let best = 0;
  let score = -Infinity;
  const ax = 1.5 * (b.q - a.q);
  const ay = Math.sqrt(3) * (b.r - a.r + (b.q - a.q) / 2);
  DIRECTIONS.forEach((d, i) => {
    const s = 1.5 * d.q * ax + Math.sqrt(3) * (d.r + d.q / 2) * ay;
    if (s > score + 1e-6) {
      score = s;
      best = i;
    }
  });
  return best;
}

/** The three hexes a Latchhorn faces: a blow from there meets the shell. */
export function fromFront(u: Unit, from: Hex): boolean {
  const turn = (directionTo(u.at, from) - u.facing + 6) % 6;
  return turn === 0 || turn === 1 || turn === 5;
}

/** Every hex a unit can walk to, with the path there. Fire is walked around when it can be. */
export function reach(f: Fight, u: Unit, steps: number): Map<string, Hex[]> {
  const out = new Map<string, Hex[]>([[hexKey(u.at), []]]);
  for (const avoid of [true, false]) {
    const cost = new Map<string, Hex[]>([[hexKey(u.at), []]]);
    let edge = [u.at];
    for (let i = 0; i < steps; i++) {
      const next: Hex[] = [];
      for (const h of edge) for (const n of neighbors(h)) {
        const k = hexKey(n);
        if (cost.has(k) || !free(f, n)) continue;
        if (avoid && (groundAt(f, n).fire > 0 || groundAt(f, n).gas > 0)) continue;
        cost.set(k, [...cost.get(hexKey(h))!, n]);
        next.push(n);
      }
      edge = next;
    }
    for (const [k, path] of cost) if (!out.has(k)) out.set(k, path);
  }
  return out;
}

// ---------- What changes ----------

function setGround(f: Fight, ev: Ev[], h: Hex, fire: number, gas: number) {
  const k = hexKey(h);
  if (fire || gas) f.ground.set(k, { fire, gas });
  else f.ground.delete(k);
  ev.push({ t: 'ground', key: k, fire, gas, tile: f.tiles.get(k)! });
}

function status(ev: Ev[], u: Unit) {
  ev.push({ t: 'status', id: u.id, poison: u.poison, burn: u.burn });
}

function letGo(ev: Ev[], u: Unit) {
  if (!u.holds) return;
  u.holds = null;
  ev.push({ t: 'hold', id: u.id, target: null });
}

function hurt(f: Fight, ev: Ev[], u: Unit, n: number, how: DamageKind, from?: Hex): number {
  if (u.hp <= 0 || u.under) return 0;
  let dealt = n;
  if (u.dazed && (how === 'hit' || how === 'shot')) dealt *= 2;
  if (u.kind === 'beetle' && from && (how === 'hit' || how === 'shot') && fromFront(u, from)) {
    dealt = 1;
    ev.push({ t: 'note', id: u.id, text: 'Shell', tone: 'plain' });
  }
  u.hp = Math.max(0, u.hp - dealt);
  ev.push({ t: 'hurt', id: u.id, n: dealt, hp: u.hp, how });
  if (u.hp === 0) {
    letGo(ev, u);
    u.tell = [];
    ev.push({ t: 'tell', id: u.id, hexes: [] }, { t: 'dead', id: u.id });
    const holder = heldBy(f, u.id);
    if (holder) letGo(ev, holder);
    if (!f.over && !alive(f, 'foe').length && !f.waiting.length) f.over = 'win';
    if (!f.over && !alive(f, 'hero').length) f.over = 'lose';
  } else if (u.kind === 'toad' && (how === 'hit' || how === 'shot' || how === 'blast')) {
    u.swell = Math.min(3, u.swell + 1);
    ev.push({ t: 'swell', id: u.id, n: u.swell });
    if (u.swell === 3) {
      u.tell = hexesInRange(u.at, 2).filter((h) => open(f, h));
      ev.push({ t: 'tell', id: u.id, hexes: u.tell }, { t: 'note', id: u.id, text: 'About to burst', tone: 'bad' });
    }
  }
  return dealt;
}

function ignite(f: Fight, ev: Ev[], u: Unit) {
  if (u.hp <= 0 || u.under || u.kind === 'heron' || f.tiles.get(hexKey(u.at)) === 'water') return;
  hurt(f, ev, u, FIGHT.fireStep, 'fire');
  if (u.hp > 0) {
    u.burn = FIGHT.burnRounds;
    status(ev, u);
  }
}

/** Lights hexes. Fire that meets gas sets off all the gas joined to it. */
function light(f: Fight, ev: Ev[], hexes: Hex[]) {
  const blasts = new Set<string>();
  for (const h of hexes) {
    if (!open(f, h) || f.tiles.get(hexKey(h)) === 'water') continue;
    if (groundAt(f, h).gas > 0) {
      const line = [h];
      while (line.length) {
        const at = line.pop()!;
        const k = hexKey(at);
        if (blasts.has(k) || groundAt(f, at).gas <= 0) continue;
        blasts.add(k);
        line.push(...neighbors(at));
      }
    }
    setGround(f, ev, h, FIGHT.fireRounds, 0);
    const u = unitAt(f, h);
    if (u && !u.burn) ignite(f, ev, u);
  }
  if (!blasts.size) return;
  for (const k of blasts) {
    const h = parseHexKey(k);
    if (groundAt(f, h).gas > 0) setGround(f, ev, h, 0, 0);
    ev.push({ t: 'burst', at: h, radius: 0, how: 'blast' });
  }
  for (const k of blasts) {
    const u = unitAt(f, parseHexKey(k));
    if (u) hurt(f, ev, u, FIGHT.gasBlast, 'blast');
  }
}

function cloud(f: Fight, ev: Ev[], hexes: Hex[]) {
  const lit: Hex[] = [];
  for (const h of hexes) {
    if (!open(f, h)) continue;
    if (groundAt(f, h).fire > 0) lit.push(h);
    setGround(f, ev, h, 0, FIGHT.gasRounds);
  }
  if (lit.length) light(f, ev, lit);
}

function arrive(f: Fight, ev: Ev[], u: Unit) {
  if (u.hp <= 0) return;
  if (f.tiles.get(hexKey(u.at)) === 'water' && u.burn) {
    u.burn = 0;
    status(ev, u);
    ev.push({ t: 'note', id: u.id, text: 'Put out', tone: 'good' });
  }
  if (groundAt(f, u.at).fire > 0) ignite(f, ev, u);
}

function moveTo(f: Fight, ev: Ev[], u: Unit, to: Hex, how: 'walk' | 'fly' | 'push' | 'hop' | 'pull') {
  if (how !== 'push' && how !== 'pull') u.facing = directionTo(u.at, to);
  u.at = to;
  ev.push({ t: 'walk', id: u.id, to, how });
  arrive(f, ev, u);
}

function push(f: Fight, ev: Ev[], u: Unit, from: Hex) {
  if (u.hp <= 0 || u.under) return;
  letGo(ev, u);
  if (u.kind === 'heron' && u.tell.length) {
    u.tell = [];
    ev.push({ t: 'tell', id: u.id, hexes: [] }, { t: 'note', id: u.id, text: 'Aim spoiled', tone: 'good' });
  }
  const to = hexAdd(u.at, DIRECTIONS[directionTo(from, u.at)]);
  if (free(f, to)) {
    moveTo(f, ev, u, to, 'push');
    if (u.kind === 'toad' && u.tell.length && u.hp > 0) {
      u.tell = hexesInRange(u.at, 2).filter((h) => open(f, h));
      ev.push({ t: 'tell', id: u.id, hexes: u.tell });
    }
  } else {
    ev.push({ t: 'note', id: u.id, text: 'Slam', tone: 'good' });
    hurt(f, ev, u, FIGHT.wallSlam, 'blast');
  }
}

// ---------- Your turn ----------

export function heroMove(f: Fight, id: string, to: Hex): Ev[] {
  const u = f.units.find((x) => x.id === id)!;
  const ev: Ev[] = [];
  const path = reach(f, u, FIGHT.heroMove - u.moved).get(hexKey(to));
  if (!path || heldBy(f, id)) return ev;
  for (const step of path) {
    if (u.hp <= 0 || f.over || !free(f, step)) break;
    const dir = directionTo(u.at, step);
    moveTo(f, ev, u, step, 'walk');
    u.moved++;
    for (const h of alive(f, 'foe')) {
      if (h.kind !== 'hare') continue;
      const away = hexAdd(h.at, DIRECTIONS[(dir + 3) % 6]);
      if (free(f, away)) moveTo(f, ev, h, away, 'hop');
    }
  }
  return ev;
}

/** Where to stand to use an act on a hex: here if it reaches, else the nearest hex that does, behind a shell if possible. */
export function standFor(f: Fight, u: Unit, act: Act, target: Hex): Hex | null {
  const foe = unitAt(f, target);
  const good = (h: Hex) => hexDistance(h, target) <= act.range && hexDistance(h, target) > 0;
  const shelled = (h: Hex) => (foe?.kind === 'beetle' && !act.poison && act.fire === undefined && fromFront(foe, h) ? 1 : 0);
  if (heldBy(f, u.id)) return good(u.at) ? u.at : null;
  let best: Hex | null = null;
  let score = Infinity;
  for (const [k, path] of reach(f, u, FIGHT.heroMove - u.moved)) {
    const h = parseHexKey(k);
    if (!good(h)) continue;
    const g = groundAt(f, h);
    const s = path.length + shelled(h) * 10 + (g.fire || g.gas ? 20 : 0);
    if (s < score) {
      score = s;
      best = h;
    }
  }
  return best;
}

export function heroAct(f: Fight, id: string, act: Act, target: Hex): Ev[] {
  const u = f.units.find((x) => x.id === id)!;
  const ev: Ev[] = [];
  if (u.acted || f.over) return ev;
  if (hexDistance(u.at, target) > act.range) return ev;
  u.acted = true;
  if (act.rest) u.rest = act.rest + 1;
  if (!act.around) {
    u.facing = directionTo(u.at, target);
    ev.push({ t: 'face', id, facing: u.facing });
  }
  const victims = act.around ? alive(f, 'foe').filter((x) => !x.under && hexDistance(x.at, u.at) === 1) : [unitAt(f, target)].filter((x): x is Unit => !!x);
  if (act.id === 'club' || act.around) ev.push({ t: 'strike', id, at: target, how: act.around ? 'sweep' : 'club' });
  else ev.push({ t: 'shot', id, from: u.at, to: target, how: act.id === 'bow' ? 'arrow' : (act.id as 'firearrow' | 'dart' | 'pot') });
  if (act.id === 'pot') ev.push({ t: 'burst', at: target, radius: 1, how: 'fire' });
  for (const v of victims) {
    hurt(f, ev, v, act.damage + (act.id === 'pot' ? 0 : f.bonus), act.push ? 'hit' : 'shot', u.at);
    if (act.poison && v.hp > 0) {
      v.poison += act.poison;
      status(ev, v);
    }
    if (v.kind === 'hare' && v.hp > 0 && act.fire === undefined && !act.poison) {
      v.echo = act;
      ev.push({ t: 'note', id: v.id, text: 'Remembers', tone: 'bad' });
    }
    if (act.push) push(f, ev, v, u.at);
  }
  if (act.fire !== undefined) light(f, ev, hexesInRange(target, act.fire));
  return ev;
}

// ---------- Their turn ----------

function nearestHero(f: Fight, h: Hex): Unit | undefined {
  return alive(f, 'hero').sort((a, b) => hexDistance(a.at, h) - hexDistance(b.at, h) || a.hp - b.hp)[0];
}

/** Steps toward a hex, around fire, until within `stop` of it. */
function approach(f: Fight, ev: Ev[], u: Unit, to: Hex, steps: number, stop: number, how: 'walk' | 'hop' = 'walk') {
  for (let i = 0; i < steps && u.hp > 0 && hexDistance(u.at, to) > stop; i++) {
    // A real path, not only the straight way, so nothing gets stuck behind a rock.
    const dist = new Map<string, number>([[hexKey(to), 0]]);
    const line = [to];
    while (line.length) {
      const h = line.shift()!;
      for (const n of neighbors(h)) {
        const k = hexKey(n);
        if (dist.has(k) || !(free(f, n) || hexDistance(n, u.at) === 0) || groundAt(f, n).fire > 0) continue;
        dist.set(k, dist.get(hexKey(h))! + 1);
        line.push(n);
      }
    }
    const here = dist.get(hexKey(u.at)) ?? Infinity;
    const step = neighbors(u.at)
      .filter((n) => free(f, n) && groundAt(f, n).fire <= 0 && (dist.get(hexKey(n)) ?? Infinity) < here)
      .sort((a, b) => dist.get(hexKey(a))! - dist.get(hexKey(b))!)[0];
    if (!step) break;
    moveTo(f, ev, u, step, how);
  }
}

function face(ev: Ev[], u: Unit, to: Hex) {
  u.facing = directionTo(u.at, to);
  ev.push({ t: 'face', id: u.id, facing: u.facing });
}

function lineFrom(f: Fight, from: Hex, dir: number, n: number): Hex[] {
  const out: Hex[] = [];
  let h = from;
  for (let i = 0; i < n; i++) {
    h = hexAdd(h, DIRECTIONS[dir]);
    if (!f.tiles.has(hexKey(h))) break;
    out.push(h);
  }
  return out;
}

/** The straight line a Duskwing likes best: over the most people, ending near them. */
function flight(f: Fight, u: Unit): Hex[] {
  let best: Hex[] = [];
  let score = -1;
  for (let d = 0; d < 6; d++) {
    const line = lineFrom(f, u.at, d, 5);
    for (let n = line.length; n >= 2; n--) {
      if (!free(f, line[n - 1])) continue;
      const over = line.slice(0, n).filter((h) => unitAt(f, h)?.side === 'hero').length;
      const near = nearestHero(f, line[n - 1]);
      const s = over * 10 + (near ? 5 - hexDistance(near.at, line[n - 1]) : 0) + f.rng();
      if (s > score) {
        score = s;
        best = line.slice(0, n);
      }
    }
  }
  return best;
}

const flamesNear = (f: Fight, u: Unit) => [...f.ground].filter(([, g]) => g.fire > 0).map(([k]) => parseHexKey(k)).filter((h) => hexDistance(h, u.at) <= 5 && free(f, h));

/** One or two words for what a creature will do next, if nothing changes. */
export function intent(f: Fight, u: Unit): string {
  const near = nearestHero(f, u.at);
  const d = near ? hexDistance(near.at, u.at) : 9;
  switch (u.kind) {
    case 'beetle': return u.holds ? 'Squeeze' : d <= 3 ? 'Grab' : 'Closing in';
    case 'moth': return flamesNear(f, u).length ? 'To the fire' : 'Dust';
    case 'heron': return d === 1 ? 'Hop away' : u.tell.length ? 'Spear' : 'Taking aim';
    case 'mole': return !u.under ? 'Dig in' : u.tell.length ? 'Burst up' : 'Digging';
    case 'hare': return u.echo && d <= Math.max(u.echo.range, 3) ? 'Throw back' : d <= 3 ? 'Kick' : 'Closing in';
    case 'toad': return u.swell >= 3 ? 'Burst' : d === 1 ? 'Bite' : d <= 4 ? 'Tongue' : 'Closing in';
    default: return '';
  }
}

const brains: Record<FoeKind, (f: Fight, ev: Ev[], u: Unit) => void> = {
  beetle(f, ev, u) {
    const held = f.units.find((x) => x.id === u.holds && x.hp > 0);
    if (held) {
      ev.push({ t: 'strike', id: u.id, at: held.at, how: 'grab' });
      hurt(f, ev, held, 3, 'claw');
      return;
    }
    const prey = nearestHero(f, u.at);
    if (!prey) return;
    approach(f, ev, u, prey.at, 2, 1);
    if (u.hp <= 0) return;
    face(ev, u, prey.at);
    if (hexDistance(u.at, prey.at) === 1 && !heldBy(f, prey.id)) {
      ev.push({ t: 'strike', id: u.id, at: prey.at, how: 'grab' });
      hurt(f, ev, prey, 2, 'claw');
      if (prey.hp > 0) {
        u.holds = prey.id;
        ev.push({ t: 'hold', id: u.id, target: prey.id }, { t: 'note', id: prey.id, text: 'Held', tone: 'bad' });
      }
    }
  },
  moth(f, ev, u) {
    const fires = flamesNear(f, u);
    if (fires.length) {
      if (u.tell.length) {
        u.tell = [];
        ev.push({ t: 'tell', id: u.id, hexes: [] });
      }
      fires.sort((a, b) => hexDistance(a, u.at) - hexDistance(b, u.at));
      ev.push({ t: 'note', id: u.id, text: 'Drawn to the flame', tone: 'good' });
      moveTo(f, ev, u, fires[0], 'fly');
      return;
    }
    // It flies the line it showed, as far along as it can still land, then shows the next one.
    const line = u.tell;
    u.tell = [];
    if (line.length) ev.push({ t: 'tell', id: u.id, hexes: [] });
    let n = line.length;
    while (n > 0 && !free(f, line[n - 1])) n--;
    if (n > 0) {
      const over = line.slice(0, n);
      moveTo(f, ev, u, over[n - 1], 'fly');
      if (u.hp > 0) {
        for (const h of over) {
          const under = unitAt(f, h);
          if (under?.side === 'hero') hurt(f, ev, under, 1, 'claw');
        }
        cloud(f, ev, over.slice(0, -1));
      }
    }
    if (u.hp <= 0 || f.over) return;
    u.tell = flight(f, u);
    if (u.tell.length) ev.push({ t: 'tell', id: u.id, hexes: u.tell });
  },
  heron(f, ev, u) {
    const near = nearestHero(f, u.at);
    if (!near) return;
    if (hexDistance(u.at, near.at) === 1) {
      u.tell = [];
      ev.push({ t: 'tell', id: u.id, hexes: [] }, { t: 'note', id: u.id, text: 'Crowded', tone: 'good' });
      const spots = hexesInRange(u.at, 3).filter((h) => free(f, h));
      const gap = (h: Hex) => Math.min(...alive(f, 'hero').map((x) => hexDistance(x.at, h)));
      const spot = spots.sort((a, b) => gap(b) - gap(a))[0];
      if (spot) moveTo(f, ev, u, spot, 'fly');
      return;
    }
    if (u.tell.length) {
      ev.push({ t: 'strike', id: u.id, at: u.tell[u.tell.length - 1], how: 'spear' });
      const line = u.tell;
      u.tell = [];
      ev.push({ t: 'tell', id: u.id, hexes: [] });
      for (const h of line) {
        const v = unitAt(f, h);
        if (v && v !== u) hurt(f, ev, v, 4, 'claw');
      }
    }
    const aim = () => {
      let line: Hex[] = [];
      let hits = 0;
      for (let d = 0; d < 6; d++) {
        const l = lineFrom(f, u.at, d, 4);
        const n = l.filter((h) => unitAt(f, h)?.side === 'hero').length;
        if (n > hits) {
          hits = n;
          line = l;
        }
      }
      return line;
    };
    let line = aim();
    if (!line.length) {
      const home = u.at;
      const spots = [...reach(f, u, 2).keys()].map(parseHexKey);
      let pick: Hex | null = null;
      for (const s of spots) {
        u.at = s;
        if (aim().length && hexDistance(s, nearestHero(f, s)!.at) > 1) pick = s;
      }
      u.at = home;
      if (pick) moveTo(f, ev, u, pick, 'walk');
      else approach(f, ev, u, near.at, 2, 3);
      line = aim();
    }
    if (line.length && u.hp > 0) {
      u.tell = line;
      face(ev, u, line[0]);
      ev.push({ t: 'tell', id: u.id, hexes: line });
    }
  },
  mole(f, ev, u) {
    if (!u.under) {
      u.under = true;
      u.dazed = false;
      u.poison = Math.max(0, u.poison);
      ev.push({ t: 'under', id: u.id, under: true, dazed: false, at: u.at });
      return;
    }
    if (u.tell.length) {
      const at = u.tell[0];
      u.tell = [];
      ev.push({ t: 'tell', id: u.id, hexes: [] });
      const prey = unitAt(f, at);
      if (prey) {
        ev.push({ t: 'burst', at, radius: 0, how: 'dirt' });
        hurt(f, ev, prey, 5, 'claw');
        if (prey.hp > 0) {
          const spot = neighbors(at).filter((h) => free(f, h))[0];
          if (spot) moveTo(f, ev, prey, spot, 'push');
        }
      }
      u.at = free(f, at) ? at : (hexesInRange(at, 3).filter((h) => free(f, h)).sort((a, b) => hexDistance(a, at) - hexDistance(b, at))[0] ?? at);
      u.under = false;
      u.dazed = !prey;
      ev.push({ t: 'under', id: u.id, under: false, dazed: u.dazed, at: u.at });
      if (u.dazed) ev.push({ t: 'note', id: u.id, text: 'Dazed, takes double', tone: 'good' });
      arrive(f, ev, u);
      return;
    }
    const prey = alive(f, 'hero')
      .filter((h) => f.tiles.get(hexKey(h.at)) !== 'water')
      .sort((a, b) => a.hp - b.hp || hexDistance(a.at, u.at) - hexDistance(b.at, u.at))[0];
    if (!prey) return;
    u.at = prey.at;
    u.tell = [prey.at];
    ev.push({ t: 'under', id: u.id, under: true, dazed: false, at: prey.at }, { t: 'tell', id: u.id, hexes: u.tell });
  },
  hare(f, ev, u) {
    const prey = nearestHero(f, u.at);
    if (!prey) return;
    const act = u.echo;
    if (act && hexDistance(prey.at, u.at) <= Math.max(act.range, 3)) {
      face(ev, u, prey.at);
      ev.push({ t: 'shot', id: u.id, from: u.at, to: prey.at, how: 'echo' });
      hurt(f, ev, prey, act.damage, 'claw');
      if (act.push && prey.hp > 0 && !heldBy(f, prey.id)) push(f, ev, prey, u.at);
      u.echo = null;
      return;
    }
    approach(f, ev, u, prey.at, 2, 1, 'hop');
    if (u.hp > 0 && hexDistance(u.at, prey.at) === 1) {
      ev.push({ t: 'strike', id: u.id, at: prey.at, how: 'bite' });
      hurt(f, ev, prey, 2, 'claw');
    }
  },
  toad(f, ev, u) {
    if (u.swell >= 3) {
      u.swell = 0;
      u.tell = [];
      ev.push({ t: 'tell', id: u.id, hexes: [] }, { t: 'swell', id: u.id, n: 0 }, { t: 'burst', at: u.at, radius: 2, how: 'gas' });
      for (const v of alive(f)) if (v !== u && !v.under && hexDistance(v.at, u.at) <= 2) hurt(f, ev, v, 3, 'blast');
      cloud(f, ev, hexesInRange(u.at, 2).filter((h) => hexDistance(h, u.at) > 0));
      return;
    }
    const prey = alive(f, 'hero').filter((h) => !heldBy(f, h.id)).sort((a, b) => hexDistance(b.at, u.at) - hexDistance(a.at, u.at)).find((h) => hexDistance(h.at, u.at) <= 4 && hexDistance(h.at, u.at) > 1);
    const near = nearestHero(f, u.at);
    if (near && hexDistance(near.at, u.at) === 1) {
      face(ev, u, near.at);
      ev.push({ t: 'strike', id: u.id, at: near.at, how: 'bite' });
      hurt(f, ev, near, 2, 'claw');
    } else if (prey) {
      const spot = neighbors(u.at).filter((h) => free(f, h)).sort((a, b) => hexDistance(a, prey.at) - hexDistance(b, prey.at))[0];
      face(ev, u, prey.at);
      ev.push({ t: 'shot', id: u.id, from: u.at, to: prey.at, how: 'tongue' });
      hurt(f, ev, prey, 1, 'claw');
      if (spot && prey.hp > 0) moveTo(f, ev, prey, spot, 'pull');
    } else if (near) approach(f, ev, u, near.at, 2, 3, 'hop');
  },
};

export function endTurn(f: Fight): Ev[] {
  const ev: Ev[] = [];
  if (f.over) return ev;
  ev.push({ t: 'turn', who: 'them', round: f.round });
  for (const u of alive(f, 'foe')) {
    if (f.over) break;
    if (u.hp <= 0) continue;
    ev.push({ t: 'wind', id: u.id });
    brains[u.kind as FoeKind](f, ev, u);
  }
  // The round closes: poison, burning, clouds and fire.
  for (const u of alive(f)) {
    if (f.over || u.under) continue;
    const g = groundAt(f, u.at);
    if (g.gas > 0 && u.kind !== 'moth' && u.kind !== 'toad') u.poison += 1;
    if (g.fire > 0 && u.kind !== 'heron') u.burn = FIGHT.burnRounds;
    if (u.burn) {
      u.burn--;
      hurt(f, ev, u, FIGHT.burnDamage, 'fire');
    }
    if (u.poison && u.hp > 0 && !f.over) {
      u.poison--;
      hurt(f, ev, u, FIGHT.poisonDamage, 'poison');
    }
    status(ev, u);
  }
  if (!f.over) {
    const catches: Hex[] = [];
    for (const [k, g] of [...f.ground]) {
      const h = parseHexKey(k);
      if (g.fire > 0) {
        for (const n of neighbors(h)) if (f.tiles.get(hexKey(n)) === 'grass' && groundAt(f, n).fire <= 0 && f.rng() < FIGHT.spread) catches.push(n);
        if (g.fire === 1 && f.tiles.get(k) === 'grass') f.tiles.set(k, 'ash');
        setGround(f, ev, h, g.fire - 1, 0);
      } else setGround(f, ev, h, 0, g.gas - 1);
    }
    light(f, ev, catches);
  }
  if (!f.over) {
    while (f.waiting.length && alive(f, 'foe').length < FIGHT.atOnce) {
      const gap = (h: Hex) => Math.min(...alive(f, 'hero').map((u) => hexDistance(u.at, h)));
      const edge = hexesInRange(ORIGIN, FIGHT.radius).filter((h) => hexDistance(h, ORIGIN) === FIGHT.radius && free(f, h) && f.tiles.get(hexKey(h)) !== 'water' && groundAt(f, h).fire <= 0 && groundAt(f, h).gas <= 0);
      const spot = edge.sort((a, b) => gap(b) - gap(a))[0];
      if (!spot) break;
      const u = foe(f.waiting.shift()!, f.units.length, spot);
      f.units.push(u);
      ev.push({ t: 'arrive', id: u.id, unit: u });
      if (u.kind === 'moth') {
        u.tell = flight(f, u);
        ev.push({ t: 'tell', id: u.id, hexes: u.tell });
      }
      for (const h of alive(f, 'hero')) {
        const n = Math.min(FIGHT.breath, h.max - h.hp);
        if (n <= 0) continue;
        h.hp += n;
        ev.push({ t: 'heal', id: h.id, n, hp: h.hp });
      }
    }
  }
  f.round++;
  for (const u of alive(f, 'hero')) {
    u.moved = 0;
    u.acted = false;
    u.rest = Math.max(0, u.rest - 1);
  }
  if (!f.over) ev.push({ t: 'turn', who: 'you', round: f.round });
  return ev;
}

/** The hexes between two hexes, for a shot's path. */
export function between(a: Hex, b: Hex): Hex[] {
  const n = hexDistance(a, b);
  return Array.from({ length: n }, (_, i) => hexRound(a.q + ((b.q - a.q) * (i + 1)) / n, a.r + ((b.r - a.r) * (i + 1)) / n));
}
