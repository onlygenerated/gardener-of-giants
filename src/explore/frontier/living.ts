import { DIRECTIONS, hexDistance, hexKey, hexesInRange, neighbors, parseHexKey, type Hex } from '../../hex/hex';
import { createRng } from '../../rng';

// Approach B, "The living land": pure rules. Every night the land grows on marked hexes, and the marks are shown a day
// ahead. The more places you hold, the more marks. A full hex bursts over its neighbors, and so does a place it takes.
// A squad that guards stops all growth around it, and then it does nothing else that day.

export const TUNE = {
  radius: 5, hearts: 3, moves: 3, squadsMost: 4, squadCost: 10, squadEats: 2, campFood: 2,
  stakesMost: 3, stakeCost: 2,
  /** Marks a night: this many, plus `perPlace` for each place held, `perHeart` for each heart burned, and 1 every `perDays` days. */
  marks: 2, perPlace: 0.5, perHeart: 1, perDays: 10,
  /** What is left on a hex that burst. */
  afterBurst: 2,
  heartCost: [8, 12, 16], fireCost: 2,
  /** The land wins at this many overgrown hexes. */
  full: 52,
};
export type Kind = 'orchard' | 'thicket' | 'resin';
export type Boon = 'axes' | 'boots' | 'stakes';
export const BOONS: { id: Boon; name: string; does: string }[] = [
  { id: 'axes', name: 'Heartwood axes', does: 'One cut takes 2 off a hex.' },
  { id: 'boots', name: 'Root boots', does: 'Every squad has 1 more move a day.' },
  { id: 'stakes', name: 'Ember stakes', does: 'Every place you hold gets 1 stake back each morning, for free.' },
];
export const PLACE = {
  orchard: { name: 'Orchard', gives: 'food', n: 3 },
  thicket: { name: 'Thicket', gives: 'wood', n: 3 },
  resin: { name: 'Resin tree', gives: 'resin', n: 2 },
} as const;

/** Each heart grows its own way, over the land nearer to it than to the others. */
export type Temper = 'thorn' | 'spore' | 'root';
export const TEMPERS: Record<Temper, { name: string; does: string }> = {
  thorn: { name: 'Thorn heart', does: 'New growth on its side comes up at 2, not 1.' },
  spore: { name: 'Spore heart', does: 'A burst on its side also lands 2 hexes away in all six directions.' },
  root: { name: 'Root heart', does: 'Growth on its side comes up under a guard. Only stakes and cutting stop it.' },
};
export interface Site { id: number; hex: Hex; kind: Kind; held: boolean; stakes: number }
export interface Squad { id: number; hex: Hex; left: number; guarding: boolean }
export interface News { id: number; text: string; tone: 'good' | 'bad' | 'plain'; hex?: Hex }
export interface Living {
  seed: number; roll: number; day: number; food: number; wood: number; resin: number;
  rocks: string[]; sites: Site[]; hearts: { hex: Hex; burned: boolean; temper: Temper }[]; growth: Record<string, number>; marks: string[];
  squads: Squad[]; boons: Boon[]; /** A heart was burned and its gift is still to choose. */ gift: boolean;
  /** The hexes that burst last night, for the drawing. */ bursts: string[];
  news: News[]; nextId: number; overruns: number; over: null | 'won' | 'lost';
}

export const HOME: Hex = { q: 0, r: 0 };
export const LAND = hexesInRange(HOME, TUNE.radius);
const ON = new Set(LAND.map(hexKey));
const near = (h: Hex) => neighbors(h).filter((n) => ON.has(hexKey(n)));

function random(s: { roll: number }): number {
  s.roll = (Math.imul(s.roll, 1664525) + 1013904223) >>> 0;
  return createRng(s.roll)();
}
function say(s: Living, text: string, tone: News['tone'] = 'plain', hex?: Hex) {
  s.news.push({ id: s.nextId++, text, tone, hex });
  if (s.news.length > 40) s.news.shift();
}

export function newLiving(seed: number): Living {
  const rng = createRng(seed + 991);
  const pick = <T,>(l: T[]) => l[Math.floor(rng() * l.length)]!;
  for (;;) {
    // One heart on each third of the rim.
    const rim = LAND.filter((h) => hexDistance(h, HOME) === TUNE.radius).sort((a, b) => angle(a) - angle(b));
    const turn = Math.floor(rng() * 10);
    const tempers = (['thorn', 'spore', 'root'] as Temper[]).map((t) => ({ t, o: rng() })).sort((a, b) => a.o - b.o).map((x) => x.t);
    const hearts = [0, 1, 2].map((i) => ({ temper: tempers[i]!, hex: rim[(turn + i * 10 + Math.floor(rng() * 5) - 2 + 30) % 30]!, burned: false }));
    const taken = new Set([HOME, ...near(HOME), ...hearts.map((h) => h.hex)].map(hexKey));
    const sites: Site[] = [];
    const put = (kind: Kind, from: number, to: number) => {
      const free = LAND.filter((h) => { const d = hexDistance(h, HOME); return d >= from && d <= to && !taken.has(hexKey(h)) && sites.every((x) => hexDistance(x.hex, h) > 1) && hearts.every((x) => hexDistance(x.hex, h) > 1); });
      if (!free.length) return;
      const hex = pick(free);
      taken.add(hexKey(hex));
      sites.push({ id: sites.length, hex, kind, held: false, stakes: 0 });
    };
    put('orchard', 2, 2); put('thicket', 2, 2); put('resin', 2, 3);
    put('orchard', 3, 4); put('thicket', 3, 4); put('resin', 3, 4); put('orchard', 3, 4); put('thicket', 3, 5); put('resin', 4, 5); put('orchard', 4, 5); put('resin', 4, 5); put('thicket', 4, 5);
    if (sites.length < 11) continue;
    const rocks: string[] = [];
    for (const h of LAND) if (!taken.has(hexKey(h)) && rng() < 0.13) rocks.push(hexKey(h));
    const shut = new Set(rocks);
    // Everything has to be in reach of camp.
    const met = new Set([hexKey(HOME)]);
    let ring = [HOME];
    while (ring.length) ring = ring.flatMap(near).filter((n) => !shut.has(hexKey(n)) && !met.has(hexKey(n)) && met.add(hexKey(n)));
    if ([...sites, ...hearts].some((x) => !met.has(hexKey(x.hex)))) continue;
    const s: Living = {
      seed, roll: seed * 7 + 3, day: 1, food: 10, wood: 4, resin: 0, rocks, sites, hearts, growth: {}, marks: [],
      squads: [{ id: 1, hex: HOME, left: TUNE.moves, guarding: false }, { id: 2, hex: HOME, left: TUNE.moves, guarding: false }],
      boons: [], gift: false, bursts: [], news: [], nextId: 1, overruns: 0, over: null,
    };
    for (const h of hearts) for (const n of near(h.hex)) if (canGrow(s, n)) s.growth[hexKey(n)] = 2;
    mark(s);
    return s;
  }
}
const angle = (h: Hex) => Math.atan2(h.r + h.q / 2, h.q * 0.866);

export const level = (s: Living, h: Hex | string) => s.growth[typeof h === 'string' ? h : hexKey(h)] ?? 0;
export const siteAt = (s: Living, h: Hex) => s.sites.find((p) => hexKey(p.hex) === hexKey(h));
export const heartAt = (s: Living, h: Hex) => s.hearts.find((p) => !p.burned && hexKey(p.hex) === hexKey(h));
/** The heart a hex answers to: the nearest one. Once that is burned, the hex grows like any other. */
export function temperOf(s: Living, h: Hex): Temper | null {
  const heart = s.hearts.reduce((a, b) => (hexDistance(b.hex, h) < hexDistance(a.hex, h) ? b : a));
  return heart.burned ? null : heart.temper;
}
const isRock = (s: Living, h: Hex) => s.rocks.includes(hexKey(h));
const canGrow = (s: Living, h: Hex) => ON.has(hexKey(h)) && !isRock(s, h) && !heartAt(s, h);
export const held = (s: Living) => s.sites.filter((p) => p.held);
export const burned = (s: Living) => s.hearts.filter((h) => h.burned).length;
export const overgrown = (s: Living) => Object.values(s.growth).filter((n) => n > 0).length;
export const movesOf = (s: Living) => TUNE.moves + (s.boons.includes('boots') ? 1 : 0);
/** How many hexes grow in a night, with so many places held. */
export function marksFor(s: Living, places = held(s).length): number {
  return Math.floor(TUNE.marks + places * TUNE.perPlace + burned(s) * TUNE.perHeart + s.day / TUNE.perDays);
}
/** No growth lands here tonight. */
export function guarded(s: Living, h: Hex): boolean {
  const deep = temperOf(s, h) === 'root';
  return s.squads.some((q) => (q.guarding && !deep ? hexDistance(q.hex, h) <= 1 : hexKey(q.hex) === hexKey(h)) && !(hexKey(q.hex) === hexKey(HOME) && !q.guarding));
}
/** Growth of 2 or more next to a place stops what it pays. */
export const choked = (s: Living, p: Site) => near(p.hex).some((n) => level(s, n) >= 2);
export function income(s: Living) {
  const out = { food: TUNE.campFood - s.squads.length * TUNE.squadEats, wood: 0, resin: 0 };
  for (const p of held(s)) if (!choked(s, p)) out[PLACE[p.kind].gives] += PLACE[p.kind].n;
  return out;
}

/** Picks tomorrow's marks: next to what already grows, and most of all toward what you hold. */
function mark(s: Living) {
  const own = held(s);
  const n = marksFor(s);
  const edge = LAND.filter((h) => canGrow(s, h) && (level(s, h) > 0 || near(h).some((x) => level(s, x) > 0 || heartAt(s, x))));
  s.marks = [];
  while (s.marks.length < n && s.marks.length < edge.length) {
    const left = edge.filter((h) => !s.marks.includes(hexKey(h)));
    const weights = left.map((h) => {
      const d = Math.min(4, ...own.map((p) => hexDistance(p.hex, h)));
      return [9, 6, 4, 2, 1][d]! * (level(s, h) === 3 ? 0.5 : 1);
    });
    let roll = random(s) * weights.reduce((a, b) => a + b, 0);
    const i = weights.findIndex((w) => (roll -= w) <= 0);
    s.marks.push(hexKey(left[Math.max(0, i)]!));
  }
}

function grow(s: Living, h: Hex, met: Set<string>) {
  const key = hexKey(h);
  if (!canGrow(s, h) || guarded(s, h)) return;
  if (key === hexKey(HOME)) {
    const food = Math.min(3, s.food);
    s.food -= food;
    if (food) say(s, `The land reached camp and ruined ${food} food.`, 'bad', h);
    return;
  }
  const p = siteAt(s, h);
  if (p?.held) {
    p.stakes--;
    if (p.stakes >= 0) return;
    p.held = false;
    p.stakes = 0;
    s.overruns++;
    s.growth[key] = 3;
    say(s, `The ${PLACE[p.kind].name.toLowerCase()} is overrun, and it spreads.`, 'bad', h);
    burst(s, h, met);
    return;
  }
  if (level(s, h) >= 3) burst(s, h, met);
  else s.growth[key] = level(s, h) + (level(s, h) === 0 && temperOf(s, h) === 'thorn' ? 2 : 1);
}
function burst(s: Living, h: Hex, met: Set<string>) {
  const key = hexKey(h);
  if (met.has(key)) return;
  met.add(key);
  s.bursts.push(key);
  for (const n of near(h)) grow(s, n, met);
  // Spent, so one night can't set off the same ground twice in a row.
  s.growth[key] = TUNE.afterBurst;
  if (temperOf(s, h) === 'spore') for (const d of DIRECTIONS) {
    // What is thrown that far never sets off another burst.
    const far = { q: h.q + d.q * 2, r: h.r + d.r * 2 };
    if (level(s, far) < 3) grow(s, far, met);
  }
}

export function endDay(s0: Living): Living {
  if (s0.over || s0.gift) return s0;
  const s = structuredClone(s0);
  s.bursts = [];
  const met = new Set<string>();
  for (const k of s.marks) grow(s, parseHexKey(k), met);
  if (s.bursts.length) say(s, `${s.bursts.length} ${s.bursts.length === 1 ? 'hex' : 'hexes'} burst in the night.`, 'plain', parseHexKey(s.bursts[0]!));
  s.day++;
  const got = income(s);
  s.food += got.food;
  s.wood += got.wood;
  s.resin += got.resin;
  let moves = movesOf(s);
  if (s.food < 0) { s.food = 0; moves--; say(s, 'Not enough food. Every squad has 1 move less today.', 'bad', HOME); }
  if (s.boons.includes('stakes')) for (const p of held(s)) p.stakes = Math.min(TUNE.stakesMost, p.stakes + 1);
  for (const q of s.squads) { q.left = moves; q.guarding = false; }
  mark(s);
  if (overgrown(s) >= TUNE.full) s.over = 'lost';
  return s;
}

// ---- what a squad does. Each gives back the same state when it can't. ----

const edit = (s0: Living, id: number, cost: number, does: (s: Living, q: Squad) => boolean): Living => {
  const old = s0.squads.find((q) => q.id === id);
  if (!old || old.left < cost || old.guarding || s0.over || s0.gift) return s0;
  const s = structuredClone(s0);
  s.bursts = [];
  const q = s.squads.find((x) => x.id === id)!;
  if (!does(s, q)) return s0;
  q.left -= cost;
  return s;
};
const free = (s: Living, h: Hex) => ON.has(hexKey(h)) && !isRock(s, h) && !heartAt(s, h) && level(s, h) === 0;
/** Every hex a squad can still walk to today, with its steps. */
export function reach(s: Living, q: Squad): Map<string, number> {
  const out = new Map<string, number>();
  if (q.guarding) return out;
  const met = new Set([hexKey(q.hex)]);
  let ring = [q.hex];
  for (let d = 1; d <= q.left; d++) {
    ring = ring.flatMap(near).filter((n) => free(s, n) && !met.has(hexKey(n)) && met.add(hexKey(n)));
    for (const h of ring) if (hexKey(h) === hexKey(HOME) || !s.squads.some((x) => hexKey(x.hex) === hexKey(h))) out.set(hexKey(h), d);
  }
  return out;
}
export function move(s: Living, id: number, to: Hex): Living {
  const q = s.squads.find((x) => x.id === id);
  const d = q && reach(s, q).get(hexKey(to));
  return d ? edit(s, id, d, (_, x) => { x.hex = to; return true; }) : s;
}
export const cut = (s0: Living, id: number, h: Hex) => edit(s0, id, 1, (s, q) => {
  const key = hexKey(h);
  if (hexDistance(q.hex, h) > 1 || !s.growth[key]) return false;
  s.growth[key] = Math.max(0, s.growth[key]! - (s.boons.includes('axes') ? 2 : 1));
  return true;
});
export const claim = (s0: Living, id: number) => edit(s0, id, 1, (s, q) => {
  const p = siteAt(s, q.hex);
  if (!p || p.held) return false;
  p.held = true;
  p.stakes = 1;
  return true;
});
export const stake = (s0: Living, id: number) => edit(s0, id, 1, (s, q) => {
  const p = siteAt(s, q.hex);
  if (!p?.held || p.stakes >= TUNE.stakesMost || s.wood < TUNE.stakeCost) return false;
  s.wood -= TUNE.stakeCost;
  p.stakes++;
  return true;
});
export const guard = (s0: Living, id: number) => edit(s0, id, 1, (_, q) => (q.guarding = true));
/** Clears every hex around the squad. */
export const fire = (s0: Living, id: number) => edit(s0, id, 1, (s, q) => {
  if (s.resin < TUNE.fireCost || !near(q.hex).some((n) => level(s, n))) return false;
  s.resin -= TUNE.fireCost;
  for (const n of near(q.hex)) delete s.growth[hexKey(n)];
  return true;
});
export const heartCost = (s: Living) => TUNE.heartCost[burned(s)] ?? 16;
export const heartBy = (s: Living, h: Hex) => near(h).map((n) => heartAt(s, n)).find(Boolean);
export const burnHeart = (s0: Living, id: number) => edit(s0, id, 1, (s, q) => {
  const heart = heartBy(s, q.hex);
  if (!heart || s.resin < heartCost(s)) return false;
  s.resin -= heartCost(s);
  heart.burned = true;
  for (const h of LAND) if (hexDistance(h, heart.hex) <= 2) delete s.growth[hexKey(h)];
  if (s.hearts.every((x) => x.burned)) s.over = 'won';
  else { s.gift = true; say(s, 'A heart is burned. The land is angrier: 1 more hex grows each night.', 'good', heart.hex); }
  return true;
});
export function choose(s0: Living, boon: Boon): Living {
  if (!s0.gift) return s0;
  const s = structuredClone(s0);
  s.gift = false;
  s.boons.push(boon);
  if (boon === 'boots') for (const q of s.squads) q.left++;
  return s;
}
/** Gives a place back to the land. It is calmer from the next marks on. */
export function letGo(s0: Living, id: number): Living {
  const s = structuredClone(s0);
  Object.assign(s.sites[id]!, { held: false, stakes: 0 });
  return s;
}
export function newSquad(s0: Living): Living {
  if (s0.food < TUNE.squadCost || s0.squads.length >= TUNE.squadsMost || s0.over || s0.gift) return s0;
  const s = structuredClone(s0);
  s.food -= TUNE.squadCost;
  s.squads.push({ id: s.squads.length + 1, hex: HOME, left: movesOf(s), guarding: false });
  return s;
}
