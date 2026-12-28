// Approach C, the rules: a giant walks toward your places, and crews build things in its way. Small time steps, no drawing here.
import {
  brokenParts, cell, clone, createRng, facing, fallen, groundAt, hexDistance, hexKey, makeLand, makeParts, neighbors, open, pathTo, pick, reach,
  type Hex, type Land, type PartId, type Parts, type Rng,
} from './kit';
import type { Kind } from './art';

export type Stuff = 'wood' | 'stone' | 'iron';
export type BuildId = 'ballista' | 'thrower' | 'winch' | 'pit' | 'lure' | 'wall';
export interface BuildSort {
  name: string;
  kind: Kind;
  cost: Partial<Record<Stuff, number>>;
  secs: number;
  hp: number;
  range?: number;
  min?: number;
  dmg?: number;
  every?: number;
  high?: boolean;
  note: string;
}
export const BUILDS: Record<BuildId, BuildSort> = {
  ballista: { name: 'Ballista', kind: 'ballista', cost: { wood: 6, iron: 2 }, secs: 5, hp: 24, range: 4, dmg: 5, every: 2.2, note: 'Aims at the part you choose' },
  thrower: { name: 'Stone thrower', kind: 'mortar', cost: { wood: 4, stone: 5 }, secs: 6, hp: 24, range: 6, min: 2, dmg: 8, every: 4.2, high: true, note: 'Long range, hits head and back' },
  winch: { name: 'Harpoon winch', kind: 'winch', cost: { wood: 3, iron: 4 }, secs: 5, hp: 30, range: 2, dmg: 4, every: 13, note: 'Holds a giant for 4 seconds' },
  pit: { name: 'Stake pit', kind: 'pit', cost: { wood: 4 }, secs: 4, hp: 1, dmg: 20, note: 'Once: 20 to the legs, stuck 3 seconds' },
  lure: { name: 'Lure garden', kind: 'lure', cost: { wood: 2, stone: 2 }, secs: 3, hp: 1, note: 'Draws a giant within 5 hexes, eats 6 seconds' },
  wall: { name: 'Stone wall', kind: 'wall', cost: { stone: 3 }, secs: 3, hp: 34, note: 'Giants go round, or stop to smash it' },
};
export const BUILD_IDS = Object.keys(BUILDS) as BuildId[];

export interface Built {
  id: string;
  sort: BuildId;
  at: Hex;
  hp: number;
  done: number;
  crew: string | null;
  hitIn: number;
  aim: PartId;
}
export interface Crew {
  id: string;
  at: Hex;
  stepIn: number;
  /** Seconds until a scattered crew is back. */
  away: number;
}
export interface Town {
  id: string;
  name: string;
  kind: 'orchard' | 'quarry' | 'village' | 'outpost' | 'camp';
  at: Hex;
  hp: number;
  max: number;
  gives: Stuff | null;
}
export interface Beast {
  id: string;
  kind: 'titan' | 'burrowback' | 'rootstag';
  name: string;
  side: 'foe' | 'free';
  at: Hex;
  face: number;
  parts: Parts;
  stepIn: number;
  hitIn: number;
  throwIn: number;
  held: number;
  eating: string | null;
  eatLeft: number;
  path: Hex[];
  goal: string | null;
}
export interface Raider {
  id: string;
  at: Hex;
  hp: number;
  stepIn: number;
  hitIn: number;
}
export interface Siege {
  land: Land;
  stuff: Record<Stuff, number>;
  towns: Town[];
  built: Built[];
  crews: Crew[];
  beasts: Beast[];
  raiders: Raider[];
  wave: number;
  /** Seconds of calm before the next wave. */
  calm: number;
  gates: Hex[];
  time: number;
  count: number;
  over: null | 'won' | 'lost';
  felled: number;
  freed: number;
  rng: Rng;
}
type BeastKind = Beast['kind'];
export const BEASTS: Record<BeastKind, { name: string; step: number; dmg: number; parts: Parts; note: string }> = {
  titan: { name: 'Titan', step: 2.7, dmg: 9, parts: makeParts(42, 55, 60, 50, 62), note: 'Throws rocks at your weapons' },
  burrowback: { name: 'Burrowback', step: 3.3, dmg: 9, parts: makeParts(50, 55, 60, 95, 66), note: 'Half damage from in front. Walks through walls' },
  rootstag: { name: 'Rootstag', step: 1.7, dmg: 7, parts: makeParts(34, 38, 42, 38, 46), note: 'Fast' },
};
export const WAVES: { giants: BeastKind[]; raiders: number; calm: number; tough: number }[] = [
  { giants: ['titan'], raiders: 0, calm: 30, tough: 0.75 },
  { giants: ['burrowback'], raiders: 2, calm: 24, tough: 0.85 },
  { giants: ['titan', 'rootstag'], raiders: 3, calm: 22, tough: 1.15 },
  { giants: ['burrowback', 'titan', 'rootstag'], raiders: 5, calm: 22, tough: 1.35 },
];
export type Pop =
  | { t: 'shot'; from: Hex; to: Hex; id: string; kind: 'bolt' | 'rock' | 'harpoon'; n: number; part: PartId | null }
  | { t: 'blow'; id: string; at: Hex; to: Hex }
  | { t: 'broke'; at: Hex; part: PartId }
  | { t: 'fell'; at: Hex; name: string }
  | { t: 'free'; at: Hex; name: string }
  | { t: 'lost'; at: Hex; name: string; town: boolean }
  | { t: 'step'; at: Hex }
  | { t: 'pit'; at: Hex }
  | { t: 'built'; at: Hex }
  | { t: 'gain'; at: Hex; words: string }
  | { t: 'wave'; n: number }
  | { t: 'word'; at: Hex; words: string };

const COLS = 11;
const ROWS = 11;
const same = (a: Hex, b: Hex) => a.q === b.q && a.r === b.r;

export function openSiege(seed: number): Siege {
  const rng = createRng(seed * 3 + 5);
  const left = rng() > 0.5;
  const x = (c: number) => (left ? c : COLS - 1 - c);
  const towns: Town[] = (
    [
      ['orchard', 'Orchard', cell(x(2), 4), 40, 'wood'],
      ['quarry', 'Quarry', cell(x(8), 5), 40, 'stone'],
      ['village', 'Smithy', cell(x(2), 7), 40, 'iron'],
      ['outpost', 'Outpost', cell(x(8), 8), 46, null],
      ['camp', 'Camp', cell(5, 10), 60, null],
    ] as const
  ).map(([kind, name, at, hp, gives], i) => ({ id: `t${i}`, kind, name, at, hp, max: hp, gives }));
  const gates = [cell(5, 0), cell(x(1), 0), cell(x(9), 0)];
  return {
    land: makeLand(seed, { cols: COLS, rows: ROWS, woods: 6, hills: 4, peaks: 4, water: 2, bogs: 2, mood: pick(rng, ['meadow', 'dusk', 'ember', 'marsh'] as const) }, [...towns.map((t) => t.at), ...gates]),
    stuff: { wood: 24, stone: 14, iron: 10 }, towns, built: [], beasts: [], raiders: [],
    crews: [0, 1, 2].map((i) => ({ id: `c${i}`, at: neighbors(i === 2 ? towns[3].at : towns[4].at)[i === 1 ? 5 : 3 + (i % 2)], stepIn: 0, away: 0 })),
    wave: 0, calm: WAVES[0].calm, gates, time: 0, count: 0, over: null, felled: 0, freed: 0, rng,
  };
}
const alive = (s: Siege) => s.towns.filter((t) => t.hp > 0);
export const afford = (s: Siege, b: BuildId) => (Object.entries(BUILDS[b].cost) as [Stuff, number][]).every(([k, n]) => s.stuff[k] >= n);
export function canPlace(s: Siege, b: BuildId, h: Hex): boolean {
  const g = groundAt(s.land, h);
  if (!s.land.cells.has(hexKey(h)) || g === 'peak' || g === 'water' || (b === 'pit' && g === 'bog')) return false;
  if (s.towns.some((t) => same(t.at, h)) || s.built.some((x) => same(x.at, h)) || s.raiders.some((x) => same(x.at, h))) return false;
  return !s.beasts.some((x) => x.side === 'foe' && hexDistance(x.at, h) <= 1);
}
export function place(s: Siege, b: BuildId, h: Hex, aim: PartId = 'legs'): boolean {
  if (s.over || !afford(s, b) || !canPlace(s, b, h)) return false;
  for (const [k, n] of Object.entries(BUILDS[b].cost) as [Stuff, number][]) s.stuff[k] -= n;
  s.built.push({ id: `b${++s.count}`, sort: b, at: h, hp: BUILDS[b].hp, done: 0, crew: null, hitIn: 0.6, aim: b === 'thrower' ? 'head' : aim });
  return true;
}
export function takeDown(s: Siege, id: string) {
  const b = s.built.find((x) => x.id === id);
  if (!b) return;
  for (const [k, n] of Object.entries(BUILDS[b.sort].cost) as [Stuff, number][]) s.stuff[k] += Math.floor(n * (b.done < 1 ? 1 : 0.5));
  s.built = s.built.filter((x) => x !== b);
}
/** The way a giant would walk from a hex, as things stand. */
export function routeFrom(s: Siege, from: Hex, kind: BeastKind): { path: Hex[]; goal: string } | null {
  const cost = (h: Hex) => {
    if (!open(s.land, h, true)) return Infinity;
    const g = groundAt(s.land, h);
    const b = s.built.find((x) => same(x.at, h));
    let c = g === 'plain' ? 1 : g === 'wood' ? 1.3 : g === 'hill' ? 1.6 : 2.4;
    if (b?.sort === 'wall' && b.done >= 1 && kind !== 'burrowback') c += 4;
    else if (b && b.sort !== 'pit' && b.sort !== 'lure') c += 1.5;
    if (s.beasts.some((x) => same(x.at, h))) c += 6;
    return c;
  };
  const map = reach(from, 200, cost);
  const lure = s.built.filter((b) => b.sort === 'lure' && b.done >= 1 && hexDistance(b.at, from) <= 5).sort((a, b) => hexDistance(a.at, from) - hexDistance(b.at, from))[0];
  if (lure && map.has(hexKey(lure.at))) return { path: pathTo(map, lure.at), goal: lure.id };
  const goals = alive(s).filter((t) => t.kind !== 'camp' || alive(s).length === 1);
  let best: { path: Hex[]; goal: string; cost: number } | null = null;
  for (const t of goals) {
    const m = map.get(hexKey(t.at));
    if (m && (!best || m.cost < best.cost)) best = { path: pathTo(map, t.at), goal: t.id, cost: m.cost };
  }
  return best;
}

/** From in front: head, arms, legs. From behind: back, legs, harness. On its knees, the harness is open to everyone. */
export function reachParts(b: Beast, from: Hex, high: boolean): PartId[] {
  const d = (facing(b.at, from) - b.face + 6) % 6;
  const front = d === 0 || d === 1 || d === 5;
  const list: PartId[] = high ? ['head', 'back'] : front ? ['head', 'arms', 'legs'] : ['back', 'legs'];
  if (!front || b.parts.legs.hp <= 0) list.push('harness');
  return list.filter((p) => b.parts[p].hp > 0);
}
function harm(s: Siege, b: Beast, part: PartId, n: number, out: Pop[]) {
  if (!s.beasts.includes(b) || b.parts[part].hp <= 0) return;
  b.parts[part].hp = Math.max(0, b.parts[part].hp - n);
  if (b.parts[part].hp > 0) return;
  out.push({ t: 'broke', at: b.at, part });
  if (part === 'harness' && b.side === 'foe') {
    b.side = 'free';
    b.goal = null;
    b.path = [];
    b.held = 1;
    s.freed++;
    // Its body mends a little once nobody drives it.
    for (const p of Object.values(b.parts)) p.hp = Math.max(p.hp, p.max * 0.4);
    b.parts.harness.hp = 0;
    out.push({ t: 'free', at: b.at, name: b.name });
  } else if (fallen(b.parts)) {
    s.beasts = s.beasts.filter((x) => x !== b);
    if (b.side === 'foe') {
      s.felled++;
      for (const k of ['wood', 'stone', 'iron'] as Stuff[]) s.stuff[k] += k === 'iron' ? 5 : 9;
      out.push({ t: 'gain', at: b.at, words: '+9 wood, +9 stone, +5 iron' });
    }
    out.push({ t: 'fell', at: b.at, name: b.name });
  }
}
function wreck(s: Siege, id: string, n: number, out: Pop[]) {
  const b = s.built.find((x) => x.id === id);
  if (b && (b.hp -= n) <= 0) {
    s.built = s.built.filter((x) => x !== b);
    out.push({ t: 'lost', at: b.at, name: BUILDS[b.sort].name, town: false });
  }
  const t = s.towns.find((x) => x.id === id);
  if (t && t.hp > 0 && (t.hp -= n) <= 0 && t.kind !== 'camp') out.push({ t: 'lost', at: t.at, name: t.name, town: true });
}

export function sendNow(s: Siege) {
  if (s.calm > 0) s.calm = 0.01;
}

function tougher(p: Parts, by: number): Parts {
  const q = clone(p);
  for (const k of Object.values(q)) k.hp = k.max = Math.round(k.max * by);
  return q;
}

export function siegeTick(s: Siege, dt: number): Pop[] {
  if (s.over) return [];
  const out: Pop[] = [];
  s.time += dt;
  for (const t of alive(s)) if (t.gives) s.stuff[t.gives] += dt * (t.gives === 'iron' ? 0.2 : 0.36);
  const wave = WAVES[s.wave];
  const foes = () => s.beasts.filter((b) => b.side === 'foe');
  if (s.calm > 0) {
    if ((s.calm -= dt) <= 0) {
      s.calm = 0;
      out.push({ t: 'wave', n: s.wave + 1 });
      wave.giants.forEach((kind, i) => {
        const at = s.gates[(s.wave + i) % 3];
        s.beasts.push({ id: `g${++s.count}`, kind, name: BEASTS[kind].name, side: 'foe', at, face: 1, parts: tougher(BEASTS[kind].parts, wave.tough), stepIn: 1 + i * 4, hitIn: 1, throwIn: 5, held: 0, eating: null, eatLeft: 0, path: [], goal: null });
      });
      for (let i = 0; i < wave.raiders; i++) s.raiders.push({ id: `r${++s.count}`, at: neighbors(s.gates[(s.wave + 1) % 3]).filter((h) => open(s.land, h, false))[i % 3] ?? s.gates[1], hp: 14, stepIn: 3 + i, hitIn: 0 });
    }
  } else if (!foes().length && !s.raiders.length) {
    if (s.wave + 1 >= WAVES.length) s.over = 'won';
    else s.calm = WAVES[++s.wave].calm;
  }

  // Crews walk to the nearest unfinished work.
  for (const c of s.crews) {
    if (c.away > 0) {
      if ((c.away -= dt) <= 0) c.at = neighbors(s.towns[4].at)[4];
      continue;
    }
    if (c.id === 'c2' && s.towns[3].hp <= 0) continue;
    let job = s.built.find((b) => b.crew === c.id && b.done < 1);
    if (!job) {
      job = s.built.filter((b) => b.done < 1 && !b.crew).sort((a, b) => hexDistance(a.at, c.at) - hexDistance(b.at, c.at))[0];
      // Leave it to a closer idle crew.
      if (job && s.crews.some((o) => o !== c && o.away <= 0 && !(o.id === 'c2' && s.towns[3].hp <= 0) && !s.built.some((b) => b.crew === o.id && b.done < 1) && hexDistance(o.at, job!.at) < hexDistance(c.at, job!.at))) job = undefined;
      if (job) job.crew = c.id;
    }
    if (!job) {
      // With nothing to build, mend what is near.
      const hurt = s.built.find((b) => b.done >= 1 && b.hp < BUILDS[b.sort].hp && hexDistance(b.at, c.at) <= 1);
      if (hurt) hurt.hp = Math.min(BUILDS[hurt.sort].hp, hurt.hp + dt * 2);
      continue;
    }
    if (hexDistance(c.at, job.at) <= 1) {
      job.done += dt / BUILDS[job.sort].secs;
      if (job.done >= 1) (job.done = 1), (job.crew = null), out.push({ t: 'built', at: job.at });
    } else if ((c.stepIn -= dt) <= 0) {
      const path = pathTo(reach(c.at, 60, (h) => (open(s.land, h, false) ? (foes().some((b) => hexDistance(b.at, h) <= 1) ? 6 : 1) : same(h, job!.at) ? 1 : Infinity)), job.at);
      if (path[1]) c.at = path[1];
      else (job.crew = null);
      c.stepIn = 0.42;
    }
  }

  // Weapons.
  for (const b of s.built) {
    const sort = BUILDS[b.sort];
    if (b.done < 1 || !sort.range) continue;
    if ((b.hitIn -= dt) > 0) continue;
    const near = (h: Hex) => hexDistance(h, b.at);
    const raider = b.sort !== 'winch' && s.raiders.filter((r) => near(r.at) <= Math.min(3, sort.range!) && near(r.at) >= (sort.min ?? 1)).sort((x, y) => near(x.at) - near(y.at))[0];
    const beast = foes().filter((x) => near(x.at) <= sort.range! && near(x.at) >= (sort.min ?? 1) && reachParts(x, b.at, !!sort.high).length).sort((x, y) => near(x.at) - near(y.at))[0];
    const n = sort.dmg! * (groundAt(s.land, b.at) === 'hill' ? 1.25 : 1);
    if (raider && (!beast || near(raider.at) <= near(beast.at))) {
      raider.hp -= n;
      out.push({ t: 'shot', from: b.at, to: raider.at, id: b.id, kind: sort.high ? 'rock' : 'bolt', n, part: null });
      if (raider.hp <= 0) {
        s.raiders = s.raiders.filter((r) => r !== raider);
        s.stuff.iron += 1;
        out.push({ t: 'gain', at: raider.at, words: '+1 iron' });
      }
    } else if (beast) {
      const can = reachParts(beast, b.at, !!sort.high);
      const part = can.includes(b.aim) ? b.aim : b.aim === 'harness' && can.includes('legs') ? 'legs' : can.reduce((a, c) => (beast.parts[c].hp / beast.parts[c].max < beast.parts[a].hp / beast.parts[a].max ? c : a));
      const d = (facing(beast.at, b.at) - beast.face + 6) % 6;
      const shell = beast.kind === 'burrowback' && !sort.high && (d === 0 || d === 1 || d === 5) ? 0.5 : 1;
      out.push({ t: 'shot', from: b.at, to: beast.at, id: b.id, kind: b.sort === 'winch' ? 'harpoon' : sort.high ? 'rock' : 'bolt', n: n * shell, part });
      if (b.sort === 'winch') beast.held = Math.max(beast.held, 4), out.push({ t: 'word', at: beast.at, words: 'Held' });
      harm(s, beast, part, n * shell, out);
    } else continue;
    b.hitIn = sort.every!;
  }

  for (const g of [...s.beasts]) if (s.beasts.includes(g)) walkBeast(s, g, dt, out);

  for (const r of [...s.raiders]) {
    r.stepIn -= dt;
    r.hitIn -= dt;
    const prey = [...s.built.filter((b) => b.sort !== 'pit' && b.sort !== 'lure' && b.sort !== 'wall'), ...alive(s).filter((t) => t.kind !== 'camp' || alive(s).length === 1)].sort((a, b) => hexDistance(a.at, r.at) - hexDistance(b.at, r.at))[0];
    const crew = s.crews.find((c) => c.away <= 0 && hexDistance(c.at, r.at) <= 1);
    if (r.hitIn <= 0 && crew) {
      scatter(crew, out);
      r.hitIn = 1.2;
    } else if (prey && hexDistance(prey.at, r.at) <= 1) {
      if (r.hitIn <= 0) {
        r.hitIn = 1.2;
        out.push({ t: 'blow', id: r.id, at: r.at, to: prey.at });
        wreck(s, prey.id, 2, out);
      }
    } else if (prey && r.stepIn <= 0) {
      const path = pathTo(reach(r.at, 60, (h) => (same(h, prey.at) ? 1 : !open(s.land, h, false) || s.built.some((b) => same(b.at, h) && b.sort === 'wall') || s.raiders.some((x) => same(x.at, h)) || s.beasts.some((x) => same(x.at, h)) ? Infinity : 1)), prey.at);
      if (path[1] && !same(path[1], prey.at)) r.at = path[1];
      r.stepIn = 0.75;
    }
  }
  if (s.towns[4].hp <= 0) s.over = 'lost';
  return out;
}
function scatter(c: Crew, out: Pop[]) {
  c.away = 14;
  out.push({ t: 'word', at: c.at, words: 'Crew scattered' });
}

function walkBeast(s: Siege, g: Beast, dt: number, out: Pop[]) {
  const def = BEASTS[g.kind];
  const broken = brokenParts(g.parts);
  g.hitIn -= dt;
  g.throwIn -= dt;
  if (g.held > 0) {
    g.held -= dt;
    if (g.side === 'foe') return;
  }
  if (g.side === 'free') {
    const foe = s.beasts.filter((b) => b.side === 'foe').sort((a, b) => hexDistance(a.at, g.at) - hexDistance(b.at, g.at))[0];
    if (foe && hexDistance(foe.at, g.at) <= 1) {
      if (g.hitIn <= 0) {
        g.hitIn = 2.2;
        g.face = facing(g.at, foe.at);
        out.push({ t: 'blow', id: g.id, at: g.at, to: foe.at });
        const can = reachParts(foe, g.at, false);
        if (can.length) harm(s, foe, can[Math.floor(s.rng() * can.length)], 6, out);
      }
      return;
    }
    if ((g.stepIn -= dt) > 0) return;
    // Free giants meet the next one, or wait beside your places.
    const to = foe?.at ?? alive(s)[0]?.at;
    if (!to || hexDistance(to, g.at) <= (foe ? 1 : 2)) return;
    const path = pathTo(reach(g.at, 200, (h) => (open(s.land, h, true) ? (s.towns.some((t) => same(t.at, h)) || s.built.some((b) => same(b.at, h)) ? 9 : 1) : Infinity)), to);
    if (path[1] && !s.beasts.some((b) => same(b.at, path[1])) && !s.towns.some((t) => same(t.at, path[1]))) {
      g.face = facing(g.at, path[1]);
      g.at = path[1];
    }
    g.stepIn = def.step * 0.75;
    return;
  }
  if (g.eating) {
    const lure = s.built.find((b) => b.id === g.eating);
    if (!lure || (g.eatLeft -= dt) <= 0) {
      s.built = s.built.filter((b) => b !== lure);
      g.eating = null;
    } else return;
  }
  const foeGiant = s.beasts.find((b) => b.side === 'free' && hexDistance(b.at, g.at) <= 1);
  const near = s.built.filter((b) => hexDistance(b.at, g.at) === 1 && b.sort !== 'pit' && b.sort !== 'lure');
  const route = routeFrom(s, g.at, g.kind);
  g.path = route?.path ?? [];
  g.goal = route?.goal ?? null;
  const ahead = g.path[1];
  const town = ahead && s.towns.find((t) => t.hp > 0 && same(t.at, ahead));
  const block = ahead && near.find((b) => same(b.at, ahead));
  const crew = s.crews.find((c) => c.away <= 0 && hexDistance(c.at, g.at) <= 1);
  if (crew && g.hitIn < 1) scatter(crew, out);
  // Without arms it cannot be bothered with weapons beside it, and hits for a third.
  const hands = !broken.includes('arms');
  const target = foeGiant ?? town ?? block ?? (hands ? near.find((b) => b.sort !== 'wall') : undefined);
  if (target) {
    if (g.hitIn <= 0) {
      g.hitIn = 1.8;
      g.face = facing(g.at, target.at);
      out.push({ t: 'blow', id: g.id, at: g.at, to: target.at });
      const n = hands ? def.dmg : def.dmg / 3;
      if (target === foeGiant) harm(s, foeGiant, (['legs', 'arms', 'back', 'head'] as PartId[]).find((p) => foeGiant.parts[p].hp > 0)!, n * 0.8, out);
      else wreck(s, target.id, n * (block && (block as Built).sort === 'wall' && g.kind === 'burrowback' ? 9 : 1), out);
    }
    return;
  }
  if (g.kind === 'titan' && hands && !broken.includes('head') && g.throwIn <= 0) {
    const t = s.built.filter((b) => b.done >= 1 && BUILDS[b.sort].range && hexDistance(b.at, g.at) <= 4).sort((a, b) => hexDistance(a.at, g.at) - hexDistance(b.at, g.at))[0];
    g.throwIn = 6;
    if (t) {
      out.push({ t: 'blow', id: g.id, at: g.at, to: g.at }, { t: 'shot', from: g.at, to: t.at, id: g.id, kind: 'rock', n: 8, part: null });
      wreck(s, t.id, 8, out);
      g.stepIn = Math.max(g.stepIn, 0.8);
      return;
    }
  }
  if ((g.stepIn -= dt) > 0 || !ahead) return;
  g.stepIn = def.step * (broken.includes('legs') ? 2 : 1) * (groundAt(s.land, ahead) === 'plain' ? 1 : 1.3);
  let to = ahead;
  if (broken.includes('head') && s.rng() < 0.35) {
    // Blind: it strays.
    const stray = neighbors(g.at).filter((h) => open(s.land, h, true) && !s.towns.some((t) => same(t.at, h)) && !s.built.some((b) => same(b.at, h)));
    if (stray.length) to = pick(s.rng, stray);
  }
  if (s.beasts.some((b) => same(b.at, to))) return;
  g.face = facing(g.at, to);
  g.at = to;
  out.push({ t: 'step', at: to });
  const under = s.built.find((b) => same(b.at, to) && b.done >= 1);
  if (under?.sort === 'pit') {
    s.built = s.built.filter((b) => b !== under);
    g.held = 3;
    out.push({ t: 'pit', at: to });
    harm(s, g, g.parts.legs.hp > 0 ? 'legs' : 'back', BUILDS.pit.dmg!, out);
  } else if (under?.sort === 'lure') {
    g.eating = under.id;
    g.eatLeft = 6;
    out.push({ t: 'word', at: to, words: 'Eating' });
  } else if (under) s.built = s.built.filter((b) => b !== under);
}
