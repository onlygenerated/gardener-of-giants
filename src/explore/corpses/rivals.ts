// B: the same kill, shared with two other crews. Rules only. Turn by turn on hexes, everything is certain: no dice.
import { partAt, type PartId } from './giant';
import { GOODS, type Good } from './goods';
import { DIRS, add, dist, flood, key, makeRng, same, toXY, wayTo, type Hex, type Rng } from './lib';

/** Bigger hexes than elsewhere, so the whole body fits on a phone. */
export const SIZE = 38;
export const at = (h: Hex) => toXY(h, SIZE);

export const RIVAL = { turns: 14, pack: 4, heartLoad: 4, heartMove: 2, cover: 3, truce: 3, blameCost: 3 } as const;

export type Kind = 'ox' | 'runner' | 'cutter' | 'hook' | 'packer' | 'red' | 'redOx' | 'reed' | 'choir' | 'moth';
export const KINDS: Record<Kind, { name: string; line: string; move: number; pack: number; cut: number; ox?: boolean; hook?: boolean; steal?: boolean; calm?: boolean }> = {
  ox: { name: 'Ox', line: 'Can shove a guarded rival. The heart does not slow them.', move: 3, pack: 4, cut: 1, ox: true },
  runner: { name: 'Runner', line: 'Moves 5 hexes.', move: 5, pack: 3, cut: 1 },
  cutter: { name: 'Cutter', line: 'Cuts 2x as much.', move: 3, pack: 4, cut: 2 },
  hook: { name: 'Hook', line: 'Pulls rivals down from 2 hexes away.', move: 3, pack: 4, cut: 1, hook: true },
  packer: { name: 'Packer', line: 'Carries 7.', move: 3, pack: 7, cut: 1 },
  red: { name: 'Red Wagon hand', line: 'Slow and steady.', move: 3, pack: 4, cut: 1 },
  redOx: { name: 'Red Wagon brute', line: 'Can shove a guarded rival.', move: 3, pack: 4, cut: 1, ox: true },
  reed: { name: 'Reed cousin', line: 'Quick. Steals the best thing from whoever they shove.', move: 4, pack: 3, cut: 1, steal: true },
  choir: { name: 'Bone Choir cutter', line: 'Cuts 2x as much, never shoves, carries 2, and only an Ox can shove them.', move: 2, pack: 2, cut: 2, calm: true },
  moth: { name: 'Moth runner', line: 'Very quick, but carries only 1.', move: 6, pack: 1, cut: 1 },
};
export interface Crew {
  name: string;
  line: string;
  color: string;
  kinds: Kind[];
  people: string[];
  truce: number;
}
const YOU: Crew = { name: 'You', line: '', color: '#e0a53a', kinds: [], people: [], truce: 0 };
/** Two of these turn up at each kill. */
const RIVALS: Crew[] = [
  { name: 'Red Wagon', line: 'Steady, with a brute who shoves anyone', color: '#c2452f', kinds: ['redOx', 'red', 'red'], people: ['Vorn', 'Kett', 'Ulla', 'Brask'], truce: 6 },
  { name: 'Reed Cousins', line: 'Quick thieves', color: '#3f93a0', kinds: ['reed', 'reed', 'reed'], people: ['Pim', 'Lark', 'Swee', 'Tolly'], truce: 4 },
  { name: 'Bone Choir', line: 'They cut 2x as fast, never shove, and are too heavy for most to shove', color: '#d8cfb0', kinds: ['choir', 'choir', 'choir'], people: ['Hum', 'Alto', 'Drone', 'Psalm'], truce: 3 },
  { name: 'Moth Riders', line: 'They move 6 but carry only 1', color: '#a765a0', kinds: ['moth', 'moth', 'moth'], people: ['Ashwing', 'Flit', 'Dusk', 'Lumen'], truce: 4 },
];

export interface Cell {
  h: Hex;
  part: PartId;
  good: Good | null;
  left: number;
  /** The turn after which this hex is rotten. Bone and quill have none. */
  until: number | null;
  /** Ribs over the heart still to cut away. */
  cover: number;
  bloat: boolean;
}
export interface Unit {
  id: number;
  crew: number;
  name: string;
  kind: Kind;
  h: Hex;
  pack: Good[];
  moved: boolean;
  acted: boolean;
  /** Turns of being dazed still to come. A dazed person moves 1 and does nothing else. */
  dazed: number;
}
export interface Rivals {
  crews: Crew[];
  seed: number;
  turn: number;
  cells: Record<string, Cell>;
  field: Record<string, true>;
  drops: Record<string, Good[]>;
  units: Unit[];
  carts: Hex[];
  points: number[];
  goods: Record<Good, number>[];
  /** Crews at peace with you, and crews told to go after the other one, in turns left. */
  truce: number[];
  blame: number[];
  talked: boolean;
  wound: PartId;
  log: string[];
  over: boolean;
}
export interface Say {
  h: Hex;
  text: string;
  good?: Good;
  bad?: boolean;
}

const NEVER: Good[] = ['bone', 'quill', 'resin'];
const FILL: Record<PartId, [Good, number][]> = {
  head: [['pearl', 1], ['bone', 2]],
  shoulders: [['quill', 2], ['food', 4], ['quill', 1]],
  chest: [['bone', 2], ['food', 4], ['bone', 3]],
  belly: [['food', 4], ['silk', 2], ['food', 5]],
  hips: [['silk', 2], ['hide', 4]],
  armL: [['hide', 3], ['bone', 1]],
  armR: [['hide', 3], ['bone', 1]],
  legL: [['bone', 3], ['food', 4], ['quill', 1]],
  legR: [['hide', 3], ['food', 4], ['bone', 2]],
  tail: [['resin', 3], ['bone', 2]],
};

export function rivalsStart(seed: number): Rivals {
  const rng: Rng = makeRng(seed);
  const cells: Rivals['cells'] = {};
  const field: Rivals['field'] = {};
  const count: Partial<Record<PartId, number>> = {};
  const wound = rng.pick(['legR', 'armL', 'shoulders', 'hips', 'head'] as PartId[]);
  const heart: Hex = { q: 0, r: -1 };
  const bloat: Hex = { q: 0, r: 1 };
  for (let q = -4; q <= 4; q++) {
    for (let r = -10; r <= 10; r++) {
      const h = { q, r };
      const p = at(h);
      if (Math.abs(p.y) > 372) continue;
      field[key(h)] = true;
      const part = partAt(p.x, p.y, 4);
      if (!part) continue;
      const n = (count[part] = (count[part] ?? rng.int(0, 1)) + 1);
      const list = FILL[part];
      const [good, left] = list[n % list.length]!;
      cells[key(h)] = { h, part, good, left, until: null, cover: 0, bloat: false };
    }
  }
  cells[key(heart)] = { ...cells[key(heart)]!, good: 'heart', left: 1, cover: RIVAL.cover };
  cells[key(bloat)] = { ...cells[key(bloat)]!, good: null, left: 0, bloat: true };
  // Rot creeps out from the wound, a little unevenly.
  const from = Object.values(cells).filter((c) => c.part === wound);
  for (const c of Object.values(cells)) {
    if (!c.good || NEVER.includes(c.good)) continue;
    const d = Math.min(...from.map((f) => dist(f.h, c.h)));
    c.until = c.good === 'heart' ? RIVAL.turns : 4 + Math.round(d * 1.7) + rng.int(0, 2);
  }
  const corner = (x: number, y: number) =>
    Object.keys(field).map(unkey).filter((h) => !cells[key(h)]).sort((a, b) => far(a, x, y) - far(b, x, y))[0]!;
  const carts = [corner(-190, 345), corner(-190, -330), corner(215, 40)];
  const crews = [YOU, ...rng.shuffle(RIVALS).slice(0, 2)];
  const names = [rng.shuffle(['Ansa', 'Brindle', 'Dessa', 'Ferrin', 'Hale', 'Marl', 'Sela']), ...crews.slice(1).map((c) => rng.shuffle(c.people))];
  const kinds: Kind[][] = [rng.shuffle(['ox', 'runner', 'cutter', 'hook', 'packer'] as Kind[]).slice(0, 3), ...crews.slice(1).map((c) => c.kinds)];
  const units: Unit[] = [];
  carts.forEach((c, crew) => {
    const free = Object.keys(field).map(unkey).filter((h) => !same(h, c) && !units.some((u) => same(u.h, h))).sort((a, b) => dist(a, c) - dist(b, c));
    for (let i = 0; i < 3; i++) units.push({ id: units.length, crew, name: names[crew]![i]!, kind: kinds[crew]![i]!, h: free[i]!, pack: [], moved: false, acted: false, dazed: 0 });
  });
  const none = () => Object.fromEntries(Object.keys(GOODS).map((k) => [k, 0])) as Record<Good, number>;
  return { seed, crews, turn: 1, cells, field, drops: {}, units, carts, points: [0, 0, 0], goods: [none(), none(), none()], truce: [0, 0, 0], blame: [0, 0, 0], talked: false, wound, log: [], over: false };
}
const unkey = (k: string): Hex => {
  const [q, r] = k.split(',').map(Number);
  return { q: q!, r: r! };
};
const far = (h: Hex, x: number, y: number) => Math.hypot(at(h).x - x, at(h).y - y);

export const load = (u: Unit) => u.pack.reduce((n, g) => n + (g === 'heart' ? RIVAL.heartLoad : 1), 0);
export const room = (u: Unit) => KINDS[u.kind].pack - load(u);
export const packWorth = (u: Unit) => u.pack.reduce((n, g) => n + GOODS[g].value, 0);
export const reach = (u: Unit) => (u.dazed ? 1 : u.pack.includes('heart') && !KINDS[u.kind].ox ? RIVAL.heartMove : KINDS[u.kind].move);
export const unitAt = (g: Rivals, h: Hex) => g.units.find((u) => same(u.h, h));
export const cellAt = (g: Rivals, h: Hex): Cell | undefined => g.cells[key(h)];
const cartHex = (g: Rivals, h: Hex) => g.carts.some((c) => same(c, h));

/** Where someone can walk: past their own crew, never through a rival, and never onto a cart. */
export function steps(g: Rivals, u: Unit, max = reach(u)) {
  const seen = flood(u.h, max, (h) => !!g.field[key(h)] && !cartHex(g, h) && !g.units.some((o) => o.crew !== u.crew && same(o.h, h)));
  for (const s of seen.values()) if (s.d > 0 && g.units.some((o) => o.id !== u.id && same(o.h, s.h))) s.d = 99;
  return seen;
}
export const guarded = (g: Rivals, u: Unit) => g.units.some((o) => o.crew === u.crew && o.id !== u.id && !o.dazed && dist(o.h, u.h) === 1);
/** Why a shove is not possible, or null when it is. Distance is not checked here. */
export function shoveStop(g: Rivals, u: Unit, foe: Unit): string | null {
  if (u.crew === 0 && g.truce[foe.crew]) return `You are at peace with the ${g.crews[foe.crew]!.name}`;
  if (KINDS[foe.kind].calm && !KINDS[u.kind].ox) return `${foe.name} is too heavy to shove`;
  if (guarded(g, foe) && !KINDS[u.kind].ox) return `${foe.name} has a mate beside them`;
  return null;
}
export const shoveRange = (u: Unit) => (KINDS[u.kind].hook ? 2 : 1);
export const canCut = (g: Rivals, u: Unit, c: Cell | undefined) =>
  !!c && !!c.good && c.left > 0 && (c.cover > 0 || (c.good === 'heart' || room(u) >= 1)) && !rotten(g, c);
export const rotten = (g: Rivals, c: Cell) => c.until !== null && g.turn > c.until;

const copy = (g: Rivals): Rivals => structuredClone(g);
const pickUp = (g: Rivals, u: Unit, say: Say[]) => {
  const d = g.drops[key(u.h)];
  if (!d) return;
  d.sort((a, b) => GOODS[b].value - GOODS[a].value);
  const rest: Good[] = [];
  for (const x of d) {
    if (room(u) >= (x === 'heart' ? RIVAL.heartLoad : 1)) {
      u.pack.push(x);
      say.push({ h: u.h, text: '+1', good: x });
    } else rest.push(x);
  }
  if (rest.length) g.drops[key(u.h)] = rest;
  else delete g.drops[key(u.h)];
};
const unload = (g: Rivals, u: Unit, say: Say[]) => {
  if (!u.pack.length || dist(u.h, g.carts[u.crew]!) > 1) return;
  const w = packWorth(u);
  for (const x of u.pack) g.goods[u.crew]![x]++;
  u.pack = [];
  g.points[u.crew]! += w;
  say.push({ h: g.carts[u.crew]!, text: `+${w}` });
};
const drop = (g: Rivals, u: Unit) => {
  if (u.pack.length) g.drops[key(u.h)] = [...(g.drops[key(u.h)] ?? []), ...u.pack];
  u.pack = [];
};

export type Move = { go: Hex; act: { kind: 'cut'; h: Hex } | { kind: 'shove'; id: number } | { kind: 'burst'; h: Hex } | null };

/** One person walks, then does at most one thing. The single way anybody acts, yours or theirs. */
export function play(was: Rivals, id: number, m: Move): { g: Rivals; say: Say[]; path: Hex[] } {
  const g = copy(was);
  const u = g.units[id]!;
  const say: Say[] = [];
  let path = [u.h];
  if (!same(m.go, u.h) && !u.moved) {
    const seen = steps(g, u);
    const goal = seen.get(key(m.go));
    if (goal && goal.d < 99) {
      path = wayTo(seen, m.go);
      u.h = m.go;
      u.moved = true;
      pickUp(g, u, say);
      unload(g, u, say);
    }
  }
  if (m.act && !u.acted && !u.dazed) {
    if (m.act.kind === 'cut') {
      const c = cellAt(g, m.act.h);
      if (c && canCut(g, u, c) && dist(u.h, c.h) <= 1) {
        u.acted = true;
        if (c.cover > 0) {
          c.cover = Math.max(0, c.cover - KINDS[u.kind].cut);
          say.push({ h: c.h, text: c.cover ? `Ribs ${c.cover}` : 'The heart is bare!' });
        } else {
          const small = GOODS[c.good!].value === 1;
          const n = Math.min(c.left, (small ? 2 : 1) * (c.good === 'heart' ? 1 : KINDS[u.kind].cut), c.good === 'heart' ? 1 : room(u));
          // The heart fills both arms: whatever else they had is put down.
          if (c.good === 'heart') drop(g, u);
          for (let i = 0; i < n; i++) u.pack.push(c.good!);
          c.left -= n;
          say.push({ h: c.h, text: `+${n}`, good: c.good! });
          if (c.good === 'heart') g.log.unshift(`${u.name} has the heart!`);
          unload(g, u, say);
        }
      }
    } else if (m.act.kind === 'shove') {
      const f = g.units[m.act.id]!;
      if (dist(u.h, f.h) <= shoveRange(u) && f.crew !== u.crew && !shoveStop(g, u, f)) {
        u.acted = true;
        if (KINDS[u.kind].steal && f.pack.length) {
          const best = [...f.pack].filter((x) => x !== 'heart').sort((a, b) => GOODS[b].value - GOODS[a].value)[0];
          if (best && room(u) >= 1) {
            f.pack.splice(f.pack.indexOf(best), 1);
            u.pack.push(best);
            say.push({ h: u.h, text: 'Stolen', good: best });
          }
        }
        drop(g, f);
        // Pushed straight away from the shove, if there is room.
        const push = DIRS.map((d) => add(f.h, d))
          .filter((h) => g.field[key(h)] && !cartHex(g, h) && !unitAt(g, h) && dist(h, u.h) > dist(f.h, u.h))
          .sort((a, b) => far(b, at(u.h).x, at(u.h).y) - far(a, at(u.h).x, at(u.h).y))[0];
        say.push({ h: f.h, text: 'Shoved', bad: f.crew === 0 });
        if (push) f.h = push;
        f.dazed = 1;
        g.log.unshift(`${u.name} shoved ${f.name}.`);
        pickUp(g, u, say);
      }
    } else {
      const c = cellAt(g, m.act.h);
      if (c?.bloat && dist(u.h, c.h) <= 2) {
        u.acted = true;
        burst(g, c, say);
      }
    }
  }
  if (g.log.length > 6) g.log.length = 6;
  return { g, say, path };
}
function burst(g: Rivals, c: Cell, say: Say[]) {
  c.bloat = false;
  c.good = 'spore';
  c.left = 3;
  c.until = null;
  say.push({ h: c.h, text: 'Burst!', bad: true });
  for (const f of g.units) {
    if (dist(f.h, c.h) > 1) continue;
    drop(g, f);
    f.dazed = 1;
    say.push({ h: f.h, text: 'Dazed', bad: true });
  }
  g.log.unshift('The belly burst. Everyone next to it dropped their loads.');
}

/** What a rival would do right now. The screen shows it as a hint, and their turn plays it. */
export function think(g: Rivals, id: number): Move {
  const u = g.units[id]!;
  const seen = steps(g, u);
  const cart = g.carts[u.crew]!;
  const cartWay = flood(cart, 40, (h) => !!g.field[key(h)] && !cartHex(g, h));
  const home = (h: Hex) => Math.max(0, (cartWay.get(key(h))?.d ?? 30) - 1);
  const spots = [...seen.values()].filter((s) => s.d < 99).map((s) => s.h);
  const left = RIVAL.turns - g.turn;
  const goHome = (): Move => ({ go: spots.sort((a, b) => home(a) - home(b))[0]!, act: null });
  if (u.dazed) return goHome();
  const enemies = g.units.filter((o) => o.crew !== u.crew && !(o.crew === 0 && g.truce[u.crew]));
  let best: { s: number; m: Move } = { s: 0, m: goHome() };
  const offer = (s: number, m: Move) => {
    if (s > best.s) best = { s, m };
  };
  const bare = Object.values(g.cells).some((c) => c.good === 'heart' && c.left > 0 && !c.cover && spots.some((h) => dist(h, c.h) <= 1));
  const needHome = !bare && packWorth(u) > 0 && (room(u) <= 0 || home(u.h) / reach(u) >= left);
  const carrying = u.pack.includes('heart');
  // Shoves: worth what gets dropped, and a lot more for a heart.
  for (const f of enemies) {
    const v = packWorth(f);
    if (v < 3 || f.dazed || KINDS[u.kind].calm) continue;
    const range = shoveRange(u);
    for (const h of spots) {
      if (dist(h, f.h) > range) continue;
      const moved = { ...g, units: g.units.map((o) => (o.id === u.id ? { ...o, h } : o)) };
      if (shoveStop(moved, u, f)) continue;
      const angry = g.blame[u.crew] ? (f.crew === 0 ? 0.3 : 2.5) : 1;
      offer((v * (f.pack.includes('heart') ? 1.6 : 0.9) * angry) / (carrying ? 4 : 1) - home(h) * 0.02, { go: h, act: { kind: 'shove', id: f.id } });
    }
  }
  const pop = Object.values(g.cells).find((c) => c.bloat);
  if (pop) {
    const hit = g.units.filter((o) => dist(o.h, pop.h) <= 1);
    const gain = hit.reduce((n, o) => n + (o.crew === u.crew ? -4 - packWorth(o) : 2 + packWorth(o)), 0);
    const h = spots.find((x) => dist(x, pop.h) === 2);
    if (h && gain > 6) offer(gain, { go: h, act: { kind: 'burst', h: pop.h } });
  }
  if (carrying || needHome) {
    offer(carrying ? 14 : 7, goHome());
    // On the way, a full person can still cut ribs or nothing.
    return best.m;
  }
  if (packWorth(u) > 2 && spots.some((h) => home(h) === 0)) offer(2 + packWorth(u) * 0.35, goHome());
  // Walk beside a mate who has the heart.
  const mate = g.units.find((o) => o.crew === u.crew && o.id !== u.id && o.pack.includes('heart'));
  if (mate) {
    const h = spots.filter((x) => dist(x, mate.h) === 1).sort((a, b) => home(a) - home(b))[0];
    if (h) offer(8, { go: h, act: null });
  }
  for (const [k, d] of Object.entries(g.drops)) {
    const h = unkey(k);
    const v = d.reduce((n, x) => n + GOODS[x].value, 0);
    if (spots.some((x) => same(x, h))) offer(v + 1, { go: h, act: null });
  }
  const far2 = steps(g, { ...u, moved: false }, 14);
  for (const c of Object.values(g.cells)) {
    if (!canCut(g, u, c)) continue;
    const small = GOODS[c.good!].value === 1;
    const v = c.cover ? (c.cover === 1 ? 3 : 2.6) + (g.turn > 2 ? 4.5 : 1) : c.good === 'heart' ? 15 : GOODS[c.good!].value * Math.min(c.left, small ? 2 : 1);
    const near = spots.filter((h) => dist(h, c.h) <= 1).sort((a, b) => dist(a, c.h) - dist(b, c.h) || home(a) - home(b))[0];
    const mates = g.units.filter((o) => o.crew === u.crew && o.id !== u.id && dist(o.h, c.h) <= 1).length;
    if (near) offer(v - home(near) * 0.09 - mates * 0.3 + (same(near, c.h) ? 0.1 : 0), { go: near, act: { kind: 'cut', h: c.h } });
    else {
      const way = far2.get(key(c.h));
      if (!way || way.d >= 99) continue;
      const turns = Math.ceil(way.d / reach(u));
      const path = wayTo(far2, c.h).filter((h) => spots.some((s) => same(s, h)));
      const go = path[path.length - 1];
      if (go) offer((v - home(c.h) * 0.09) / (turns + 0.35), { go, act: null });
    }
  }
  return best.m;
}

/** The end of everyone's turn: daze wears off, rot creeps on. */
export function nextTurn(was: Rivals): { g: Rivals; say: Say[] } {
  const g = copy(was);
  const say: Say[] = [];
  g.turn++;
  for (const c of Object.values(g.cells)) {
    if (c.good && c.left && c.until !== null && g.turn > c.until && c.good !== 'heart') {
      say.push({ h: c.h, text: 'Rotten', bad: true });
      c.left = 0;
    }
  }
  const pop = Object.values(g.cells).find((c) => c.bloat);
  if (pop && g.turn === 9) burst(g, pop, say);
  for (const u of g.units) {
    u.moved = u.acted = false;
  }
  g.truce = g.truce.map((n) => Math.max(0, n - 1));
  g.blame = g.blame.map((n) => Math.max(0, n - 1));
  g.talked = false;
  if (g.turn > RIVAL.turns) g.over = true;
  return { g, say };
}
/** A daze lasts through the crew's own next turn, so it is lifted when that turn ends. */
export function wake(was: Rivals, crew: number): Rivals {
  const g = copy(was);
  for (const u of g.units) if (u.crew === crew) u.dazed = Math.max(0, u.dazed - 1);
  return g;
}
export function talk(was: Rivals, crew: number, what: 'truce' | 'blame'): Rivals {
  const g = copy(was);
  g.points[0]! -= what === 'truce' ? g.crews[crew]!.truce : RIVAL.blameCost;
  g[what][crew] = RIVAL.truce + 1;
  g.talked = true;
  g.log.unshift(what === 'truce' ? `The ${g.crews[crew]!.name} leave you alone for ${RIVAL.truce} turns.` : `The ${g.crews[crew]!.name} go after the others.`);
  return g;
}
