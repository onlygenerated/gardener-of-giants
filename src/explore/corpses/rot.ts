// A: the rot race. Rules only. Each day you place five people on a fresh kill, and each night everything rots.
import { PARTS, PART, type PartId } from './giant';
import { GOODS, GOOD_LIST, type Good, type Stock } from './goods';
import { makeRng, type Rng } from './lib';

/** Every number to tune. */
export const ROT = {
  days: 7,
  cart: 12,
  carter: 20,
  watch: 3,
  warden: 6,
  beetleEats: 3,
  walkHome: 4,
  /** Rot in points a day, out of 100. */
  weather: { 'Cold rain': 5, Mild: 9, Warm: 13, Hot: 18 },
  opened: 3,
  spread: 0.12,
  burst: 45,
  burstTo: 80,
  burstNear: 15,
  /** At this much rot, bones come loose and take one less day of work. */
  loose: 60,
} as const;
export type Weather = keyof typeof ROT.weather;

/** The rot at which a thing is worthless. `whole` things stay perfect until then. */
export const SPOIL: Partial<Record<Good, { at: number; whole?: boolean }>> = {
  heart: { at: 45, whole: true },
  pearl: { at: 40, whole: true },
  silk: { at: 60 },
  food: { at: 75 },
  hide: { at: 95 },
};

export interface Layer {
  good: Good;
  amount: number;
  work: number;
  done: number;
}
export interface PartState {
  rot: number;
  layers: Layer[];
  /** How many layers are gone, cut or rotted away. */
  open: boolean;
}
export type Trait = 'butcher' | 'skinner' | 'sawyer' | 'surgeon' | 'carter' | 'warden' | 'mosser' | 'runner';
export const TRAITS: Record<Trait, { name: string; line: string }> = {
  butcher: { name: 'Butcher', line: 'Cuts food 2x as fast' },
  skinner: { name: 'Skinner', line: 'Cuts hide 2x as fast' },
  sawyer: { name: 'Sawyer', line: 'Cuts bone 2x as fast' },
  surgeon: { name: 'Surgeon', line: 'Takes hearts, pearls and silk 2x as fast' },
  carter: { name: 'Carter', line: `Hauls ${ROT.carter} a day, not ${ROT.cart}` },
  warden: { name: 'Warden', line: `Keeps off ${ROT.warden} beetles, not ${ROT.watch}` },
  mosser: { name: 'Moss hand', line: 'Moss also halves rot in the parts next to it' },
  runner: { name: 'Runner', line: 'Hauls a full cart home on the last day' },
};
const FASTER: Partial<Record<Trait, Good[]>> = {
  butcher: ['food'],
  skinner: ['hide'],
  sawyer: ['bone'],
  surgeon: ['heart', 'pearl', 'silk'],
};
export type Job = { kind: 'cut'; part: PartId } | { kind: 'moss'; part: PartId } | { kind: 'cart' } | { kind: 'watch' };
export interface Hand {
  id: number;
  name: string;
  trait: Trait;
  job: Job | null;
}
export interface Order {
  name: string;
  need: Stock;
  points: number;
  done: boolean;
}
export interface Night {
  day: number;
  cut: { part: PartId; good: Good; got: number; full: number }[];
  hauled: Stock;
  left: number;
  beetles: number;
  kept: number;
  eaten: number;
  bitten: PartId[];
  burst: boolean;
  lost: { part: PartId; good: Good }[];
  built: string[];
}
export interface RotGame {
  seed: number;
  day: number;
  weather: Weather[];
  hands: Hand[];
  parts: Record<PartId, PartState>;
  wound: PartId;
  /** Cut but still lying at the kill. */
  pile: Stock;
  home: Stock;
  orders: Order[];
  burst: boolean;
  over: boolean;
  last: Night | null;
}

const LAYERS: Record<PartId, [Good, number, number][]> = {
  head: [['pearl', 3, 2], ['bone', 5, 3]],
  shoulders: [['quill', 5, 2], ['food', 8, 2], ['bone', 3, 2]],
  chest: [['food', 10, 2], ['heart', 1, 2], ['bone', 8, 3]],
  belly: [['food', 14, 3], ['silk', 4, 2], ['bone', 2, 2]],
  hips: [['hide', 5, 1], ['silk', 5, 2], ['bone', 5, 2]],
  armL: [['hide', 3, 1], ['food', 6, 1], ['bone', 3, 2]],
  armR: [['hide', 3, 1], ['food', 6, 1], ['bone', 3, 2]],
  legL: [['hide', 5, 1], ['food', 9, 2], ['bone', 5, 2]],
  legR: [['hide', 5, 1], ['food', 9, 2], ['bone', 5, 2]],
  tail: [['resin', 6, 2], ['food', 3, 1], ['bone', 2, 1]],
};
const ORDERS: Omit<Order, 'done'>[] = [
  { name: 'Siege bow', need: { bone: 8, silk: 4 }, points: 30 },
  { name: 'Full larder', need: { food: 36 }, points: 25 },
  { name: 'War drum', need: { heart: 1, hide: 5 }, points: 35 },
  { name: 'Hide armor for all', need: { hide: 12, quill: 3 }, points: 30 },
  { name: 'Climbing lines', need: { silk: 8 }, points: 30 },
  { name: 'Seeing lamp', need: { pearl: 3, resin: 3 }, points: 35 },
  { name: 'Spore bombs', need: { spore: 6, resin: 3 }, points: 35 },
  { name: 'Bone wall', need: { bone: 18 }, points: 35 },
];
const NAMES = ['Ansa', 'Brindle', 'Corrow', 'Dessa', 'Ferrin', 'Hale', 'Isolde', 'Juno', 'Marl', 'Odd', 'Perrin', 'Rusk', 'Sela', 'Tamsin', 'Wick'];

export function rotStart(seed: number): RotGame {
  const rng: Rng = makeRng(seed);
  const wound = rng.pick(['shoulders', 'legL', 'legR', 'armL', 'hips'] as PartId[]);
  const parts = Object.fromEntries(
    PARTS.map((p) => [
      p.id,
      { rot: p.id === wound ? 22 : rng.int(0, 6), open: false, layers: LAYERS[p.id].map(([good, amount, work]) => ({ good, amount, work, done: 0 })) },
    ]),
  ) as Record<PartId, PartState>;
  const names = rng.shuffle(NAMES);
  const traits = rng.shuffle(Object.keys(TRAITS) as Trait[]).slice(0, 5);
  const weather: Weather[] = Array.from({ length: ROT.days }, () => rng.pick(['Cold rain', 'Mild', 'Mild', 'Warm', 'Warm', 'Hot'] as Weather[]));
  return {
    seed, day: 1, weather, wound, parts,
    hands: traits.map((trait, id) => ({ id, name: names[id]!, trait, job: null })),
    pile: {}, home: {}, burst: false, over: false, last: null,
    orders: rng.shuffle(ORDERS).slice(0, 3).map((o) => ({ ...o, done: false })),
  };
}

/** The share of a good still worth taking at this much rot. */
export function fresh(good: Good, rot: number): number {
  const s = SPOIL[good];
  if (!s) return 1;
  if (rot >= s.at) return 0;
  return s.whole ? 1 : Math.min(1, 1 - (rot - 10) / (s.at - 10));
}
/** What the rest of a layer would give, cut right now. */
export const worthNow = (l: Layer, rot: number) => Math.round(l.amount * ((l.work - l.done) / l.work) * fresh(l.good, rot));
export const topOf = (p: PartState) => p.layers.findIndex((l) => l.done < l.work);
export const workLeft = (p: PartState, l: Layer) => Math.max(1, l.work - l.done - (l.good === 'bone' && p.rot >= ROT.loose ? 1 : 0));
export const speedOf = (h: Hand, good: Good) => (FASTER[h.trait]?.includes(good) ? 2 : 1);

/** Tonight's rot for one part, before beetles. Also used to show tomorrow's numbers. */
export function rotTonight(g: RotGame, id: PartId): number {
  const p = g.parts[id];
  if (g.hands.some((h) => h.job?.kind === 'moss' && h.job.part === id)) return 0;
  const around = Math.max(0, ...PARTS.filter((x) => PART[id].near.includes(x.id) || x.near.includes(id)).map((x) => g.parts[x.id].rot - p.rot));
  const cutting = p.open || g.hands.some((h) => h.job?.kind === 'cut' && h.job.part === id);
  let n: number = ROT.weather[g.weather[g.day - 1]!] + around * ROT.spread + (cutting ? ROT.opened : 0);
  const mossy = g.hands.some((h) => h.job?.kind === 'moss' && h.trait === 'mosser' && (PART[id].near.includes(h.job.part) || PART[h.job.part].near.includes(id)));
  if (mossy) n /= 2;
  return Math.round(n);
}
export function beetlesTonight(g: RotGame): number {
  const ripe = Object.values(g.parts).filter((p) => p.rot > 25 && topOf(p) >= 0).length;
  const mess = Math.floor(sum(g.pile) / 12);
  return Math.min(12, Math.floor(ripe * 0.7) + mess + Math.floor(g.day / 2));
}
export const kept = (g: RotGame) => g.hands.reduce((n, h) => n + (h.job?.kind === 'watch' ? (h.trait === 'warden' ? ROT.warden : ROT.watch) : 0), 0);
export const haul = (g: RotGame) => g.hands.reduce((n, h) => n + (h.job?.kind === 'cart' ? (h.trait === 'carter' ? ROT.carter : ROT.cart) : 0), 0);
export const sum = (s: Stock) => GOOD_LIST.reduce((n, k) => n + (s[k] ?? 0), 0);

/** What people cutting one part today will bring down. */
export function cutPlan(g: RotGame, id: PartId): { good: Good; got: number }[] {
  const p = structuredClone(g.parts[id]);
  return cutPart(p, g.hands.filter((h) => h.job?.kind === 'cut' && h.job.part === id)).map(({ good, got }) => ({ good, got }));
}
function cutPart(p: PartState, hands: Hand[]) {
  const out: { good: Good; got: number; full: number }[] = [];
  for (const h of hands) {
    let time = 1;
    while (time > 0) {
      const i = topOf(p);
      if (i < 0) break;
      const l = p.layers[i]!;
      const need = workLeft(p, l);
      const speed = speedOf(h, l.good);
      const work = Math.min(need, time * speed);
      const f = fresh(l.good, p.rot);
      const whole = SPOIL[l.good]?.whole;
      const before = l.done / l.work;
      l.done += work;
      if (work >= need) l.done = l.work;
      const after = l.done / l.work;
      const got = whole ? (after >= 1 && f > 0 ? l.amount : 0) : (Math.round(l.amount * after) - Math.round(l.amount * before)) * f;
      const full = whole ? (after >= 1 ? l.amount : 0) : Math.round(l.amount * after) - Math.round(l.amount * before);
      const same = out.find((o) => o.good === l.good);
      if (same) {
        same.got = Math.round(same.got + got);
        same.full += full;
      } else out.push({ good: l.good, got: Math.round(got), full });
      p.open = true;
      time -= work / speed;
      // Only a fast worker has time left to start on what is under it.
      if (time < 0.5) break;
    }
  }
  return out;
}

const give = (to: Stock, good: Good, n: number) => {
  to[good] = (to[good] ?? 0) + n;
};
/** The best goods go on the cart first. */
function load(from: Stock, to: Stock, room: number): Stock {
  const took: Stock = {};
  for (const g of [...GOOD_LIST].sort((a, b) => GOODS[b].value - GOODS[a].value)) {
    const n = Math.min(from[g] ?? 0, room);
    if (n <= 0) continue;
    from[g] = from[g]! - n;
    room -= n;
    give(to, g, n);
    give(took, g, n);
  }
  return took;
}

export function endDay(was: RotGame): RotGame {
  const g = structuredClone(was);
  const night: Night = { day: g.day, cut: [], hauled: {}, left: 0, beetles: 0, kept: 0, eaten: 0, bitten: [], burst: false, lost: [], built: [] };
  const rots = Object.fromEntries(PARTS.map((p) => [p.id, rotTonight(g, p.id)])) as Record<PartId, number>;

  for (const p of PARTS) {
    for (const c of cutPart(g.parts[p.id], g.hands.filter((h) => h.job?.kind === 'cut' && h.job.part === p.id))) {
      night.cut.push({ part: p.id, ...c });
      give(g.pile, c.good, c.got);
    }
  }
  night.beetles = beetlesTonight(g);
  night.kept = Math.min(night.beetles, kept(g));
  night.hauled = load(g.pile, g.home, haul(g));

  // Beetles eat cut food first, then foul the ripest parts.
  let hungry = (night.beetles - night.kept) * ROT.beetleEats;
  const ate = Math.min(g.pile.food ?? 0, hungry);
  if (ate) g.pile.food! -= ate;
  night.eaten = ate;
  hungry -= ate;
  const ripe = PARTS.filter((p) => topOf(g.parts[p.id]) >= 0).sort((a, b) => g.parts[b.id].rot - g.parts[a.id].rot);
  for (const p of ripe) {
    if (hungry <= 0) break;
    rots[p.id] += 6;
    night.bitten.push(p.id);
    hungry -= ROT.beetleEats;
  }

  for (const p of PARTS) g.parts[p.id].rot = Math.min(100, g.parts[p.id].rot + rots[p.id]);
  const belly = g.parts.belly;
  if (!g.burst && belly.rot >= ROT.burst && belly.layers[0]!.done < belly.layers[0]!.work) {
    g.burst = night.burst = true;
    belly.rot = Math.max(belly.rot, ROT.burstTo);
    for (const p of PARTS) if (PART.belly.near.includes(p.id) || p.near.includes('belly')) g.parts[p.id].rot = Math.min(100, g.parts[p.id].rot + ROT.burstNear);
    belly.layers.unshift({ good: 'spore', amount: 8, work: 1, done: 0 });
  }
  // Whatever is worthless falls away and opens what is under it.
  for (const p of PARTS) {
    const s = g.parts[p.id];
    for (let i = topOf(s); i >= 0; i = topOf(s)) {
      const l = s.layers[i]!;
      if (fresh(l.good, s.rot) > 0) break;
      l.done = l.work;
      night.lost.push({ part: p.id, good: l.good });
    }
  }
  if (g.day >= ROT.days) {
    const room = g.hands.reduce((n, h) => n + (h.trait === 'runner' ? ROT.cart : ROT.walkHome), 0);
    for (const [k, n] of Object.entries(load(g.pile, g.home, room))) give(night.hauled, k as Good, n);
    g.over = true;
  }
  night.left = sum(g.pile);
  build(g, night);
  g.last = night;
  g.day++;
  for (const h of g.hands) {
    const j = h.job;
    if (j && (j.kind === 'cut' || j.kind === 'moss') && topOf(g.parts[j.part]) < 0) h.job = null;
  }
  return g;
}
function build(g: RotGame, night: Night) {
  for (const o of g.orders) {
    if (o.done || !GOOD_LIST.every((k) => (g.home[k] ?? 0) >= (o.need[k] ?? 0))) continue;
    o.done = true;
    for (const k of GOOD_LIST) if (o.need[k]) g.home[k]! -= o.need[k]!;
    night.built.push(o.name);
  }
}
export function rotScore(g: RotGame) {
  const orders = g.orders.reduce((n, o) => n + (o.done ? o.points : 0), 0);
  const goods = GOOD_LIST.reduce((n, k) => n + (g.home[k] ?? 0) * GOODS[k].value, 0);
  return { orders, goods, total: orders + goods };
}
