import { createRng } from '../../rng';
import { daysTo, dist, findSpot, makeLand, pick, shuffled, walk, type Land } from './land';

// Approach B, strange laws: the rules. Four hidden laws are dealt to each world, out of 256 mixes. Everything the player
// sees is an honest result of them, so a law can be worked out by trying things. Naming one early is a bet that pays more.
// At the end every law multiplies three volleys against a giant that plain strength could never stop. No drawing here.

export type Ware = 'food' | 'stone' | 'iron' | 'resin' | 'silk';
export const WARES: Ware[] = ['food', 'stone', 'iron', 'resin', 'silk'];
export const AMMO = ['stone', 'iron', 'resin', 'silk'] as const;
export type Ammo = (typeof AMMO)[number];
export type Group = 'land' | 'beasts' | 'folk' | 'giant';
export const GROUPS: Group[] = ['land', 'beasts', 'folk', 'giant'];
export type LawId =
  | 'third' | 'slow' | 'first' | 'blood'
  | 'fire' | 'drums' | 'night' | 'rush'
  | 'many' | 'few' | 'hungry' | 'full'
  | 'resin' | 'stone' | 'iron' | 'silk';

export const ASK: Record<Group, { title: string; how: string }> = {
  land: { title: 'How does the land give?', how: 'Gather, and see what it pays.' },
  beasts: { title: 'What beats the beasts?', how: 'Hunt a den and see what works.' },
  folk: { title: 'What makes your people strong?', how: 'Practice at camp, with few or many, hungry or full.' },
  giant: { title: 'What hurts the giant?', how: 'Get within 2 hexes and throw something, or visit old bones.' },
};
export const LAWS: Record<LawId, { name: string; line: string }> = {
  third: { name: 'Third tide', line: 'Every third day gives 8x. Other days 0.5x' },
  slow: { name: 'Slow to wake', line: 'Stay in one place: 0.5x, 2x, 4x, then 6x a day' },
  first: { name: 'First touch', line: 'The first time gives 5x. After that 0.5x' },
  blood: { name: 'Old blood', line: '4x within 2 hexes of old bones. Elsewhere 0.5x' },
  fire: { name: 'They dread fire', line: 'Torches win a den clean' },
  drums: { name: 'They follow drums', line: 'Drums win a den clean' },
  night: { name: 'They sleep like stones', line: 'Going in at night wins a den clean' },
  rush: { name: 'They freeze when charged', line: 'Charging wins a den clean' },
  many: { name: 'Many hands', line: 'Each person multiplies by 1.6x' },
  few: { name: 'Few hands', line: '1 person 30x, 2 people 7.5x, 3 people 3.3x' },
  hungry: { name: 'Hungry hearts', line: 'With 2 food or less, 5x' },
  full: { name: 'Full bellies', line: 'Every 8 food in store adds 1x' },
  resin: { name: 'Dry as tinder', line: 'Resin does 5x' },
  stone: { name: 'Brittle shell', line: 'Stone does 5x' },
  iron: { name: 'Shies from iron', line: 'Iron does 5x' },
  silk: { name: 'Tangles in silk', line: 'Silk does 5x' },
};
export const IN: Record<Group, LawId[]> = {
  land: ['third', 'slow', 'first', 'blood'],
  beasts: ['fire', 'drums', 'night', 'rush'],
  folk: ['many', 'few', 'hungry', 'full'],
  giant: ['resin', 'stone', 'iron', 'silk'],
};

export type SiteKind = 'orchard' | 'quarry' | 'vein' | 'grove' | 'ruins' | 'den' | 'traveler' | 'bones' | 'standing';
export const SITES: Record<SiteKind, { name: string; line: string; ware?: Ware }> = {
  orchard: { name: 'Orchard', line: 'Fruit trees gone wild.', ware: 'food' },
  quarry: { name: 'Quarry', line: 'Loose stone, good for throwing.', ware: 'stone' },
  vein: { name: 'Iron vein', line: 'A red streak down a split rock.', ware: 'iron' },
  grove: { name: 'Resin grove', line: 'Trees that weep amber.', ware: 'resin' },
  ruins: { name: 'Ruins', line: 'Old walls hung with old silk.', ware: 'silk' },
  den: { name: 'Den', line: 'Something breathes in there. Its horns would frighten a giant.' },
  traveler: { name: 'Traveler', line: 'They have lived here for years, and seen things.' },
  bones: { name: 'Old bones', line: 'A giant died here once. Something killed it.' },
  standing: { name: 'Standing stone', line: 'Smooth, tall and bare. It is waiting for someone who knows a law.' },
};
/** What a law carved into a standing stone becomes. */
export const CARVED: Record<Group, string> = { land: 'Every place gives 2x', beasts: 'A clean win gives 6 pairs of horns', folk: 'Your people throw 2x', giant: 'What hurts the giant does 10x' };
export const BASE = 4;
export type Way = 'fire' | 'drums' | 'night' | 'rush';
export const WAYS: Record<Way, { name: string; cost?: [Ware, number]; days: number }> = {
  rush: { name: 'Charge in', days: 0 },
  fire: { name: 'Torches', cost: ['resin', 2], days: 0 },
  drums: { name: 'Drums', cost: ['food', 2], days: 0 },
  night: { name: 'Wait for night', days: 1 },
};

export interface Site { id: number; kind: SiteKind; hex: number; visits: number; lost: boolean; /** A den is empty until this day. */ back: number }
export interface Seen { day: number; text: string; group?: Group; tone?: 'good' | 'bad' }
export interface World {
  seed: number; land: Land; sites: Site[]; truth: Record<Group, LawId>; out: LawId[]; named: Partial<Record<Group, number>>; spoiled: Group[]; /** Laws cut into standing stones, which makes them stronger. */ carved: Group[];
  day: number; giant: number; squad: number; seen: boolean[]; stock: Record<Ware, number>; crew: number; /** Days people are back from being hurt. */ hurt: number[];
  trophies: number; streak: { site: number; n: number }; log: Seen[]; pops: { id: number; hex: number; text: string; bad?: boolean }[]; popId: number;
  trip: { route: number[]; site: number; way?: Way } | null; wait: number;
  health: number; maxHealth: number; volleys: Volley[]; /** Times you let it come closer on the last day. */ nerve: number; facing: boolean; end: boolean | null;
}
export interface Volley { good: Ammo; parts: { name: string; value: string; total: number }[]; total: number }
export type Do =
  | { t: 'go'; hex: number; site: number; way?: Way } | { t: 'gather'; site: number } | { t: 'hunt'; site: number; way: Way } | { t: 'rest' } | { t: 'tick' }
  | { t: 'practice' } | { t: 'throw'; good: Ammo } | { t: 'name'; law: LawId } | { t: 'send' } | { t: 'feast' }
  | { t: 'carve'; group: Group } | { t: 'face' } | { t: 'fire'; good: Ammo } | { t: 'closer' } | { t: 'end' } | { t: 'again' } | { t: 'test' };

export const HEALTH = 12000;
export const CROWD = 8;

export function newWorld(seed: number): World {
  const rng = createRng(seed * 65537 + 11);
  const land = makeLand(seed + 500);
  const sites: Site[] = [];
  const add = (kind: SiteKind, from: number, to: number) => {
    const hex = findSpot(rng, land, [land.camp, ...sites.map((s) => s.hex)], from, to);
    sites.push({ id: sites.length, kind, hex, visits: 0, lost: false, back: 0 });
  };
  add('orchard', 1, 2); add('quarry', 1, 3); add('grove', 1, 3); add('den', 2, 3); add('traveler', 2, 3); add('bones', 2, 4);
  add('vein', 2, 4); add('ruins', 2, 4); add('den', 3, 5); add('traveler', 3, 5); add('orchard', 3, 5); add('traveler', 4, 6); add('standing', 3, 4); add('standing', 5, 7);
  // Around the bones there is one of each thing to throw, so that old blood can always be used.
  const bones = sites[5];
  for (const kind of shuffled(rng, ['quarry', 'vein', 'grove', 'ruins'] as SiteKind[])) {
    const free = land.ground.map((_, h) => h).filter((h) => dist(h, bones.hex) <= 2 && h !== land.camp && h !== land.path[0] && !sites.some((s) => s.hex === h));
    if (free.length) sites.push({ id: sites.length, kind, hex: pick(rng, free), visits: 0, lost: false, back: 0 });
  }
  const truth = Object.fromEntries(GROUPS.map((g) => [g, pick(rng, IN[g])])) as World['truth'];
  const w: World = {
    seed, land, sites, truth, out: [], named: {}, spoiled: [], carved: [], day: 1, giant: Math.max(0, land.path.length - 20), squad: land.camp, seen: land.ground.map(() => false),
    stock: { food: 10, stone: 2, iron: 2, resin: 2, silk: 2 }, crew: 3, hurt: [], trophies: 0, streak: { site: -1, n: 0 },
    log: [{ day: 1, text: 'The rules you know do not hold here.' }], pops: [], popId: 1, trip: null, wait: 0, health: HEALTH, maxHealth: HEALTH, volleys: [], nerve: 0, facing: false, end: null,
  };
  look(w);
  return w;
}

const look = (w: World) => { w.seen = w.seen.map((s, h) => s || dist(h, w.squad) <= 3 || dist(h, w.land.camp) <= 3); };
export const left = (w: World) => w.land.path.length - 1 - w.giant;
export const giantAt = (w: World) => w.land.path[w.giant];
export const able = (w: World) => w.crew - w.hurt.filter((d) => d > w.day).length;
export const open = (w: World, g: Group) => IN[g].filter((l) => !w.out.includes(l));
export const nearBones = (w: World, h: number) => w.sites.some((s) => s.kind === 'bones' && dist(s.hex, h) <= 2);

/** What gathering here on this day would pay, if this were the land's law. */
export function pays(w: World, law: LawId, site: Site, day: number): number {
  if (law === 'third') return day % 3 === 0 ? 8 : 0.5;
  if (law === 'slow') return [0.5, 2, 4, 6][Math.min(3, w.streak.site === site.id ? w.streak.n : 0)];
  if (law === 'first') return site.visits === 0 ? 5 : 0.5;
  return nearBones(w, site.hex) ? 4 : 0.5;
}
/** How hard this many people throw, if this were the law of your people. An ordinary world would give 1 each. */
export function folk(law: LawId, crew: number, food: number): number {
  if (crew <= 0) return 0.5;
  if (law === 'many') return 1.6 ** crew;
  if (law === 'few') return 30 / (crew * crew);
  if (law === 'hungry') return crew * (food <= 2 ? 5 : 1);
  return crew * (1 + food / 8);
}
/** Practice only shows whether they did better than they should, not by how much. */
export function feel(law: LawId, crew: number, food: number): 'better' | 'plain' | 'worse' {
  const r = folk(law, crew, food) / crew;
  return r > 1.08 ? 'better' : r < 0.92 ? 'worse' : 'plain';
}
export const scare = (w: World) => 1 + w.trophies * 0.5;
export const betFor = (w: World, g: Group) => (w.spoiled.includes(g) ? 1 : 1 + open(w, g).length * 0.5);
export const namedMult = (w: World) => GROUPS.reduce((n, g) => n * (w.named[g] ?? 1), 1);

/** Each step closer adds this much, and it hurts someone on the way. */
export const closeMult = (n: number) => 1 + n * 0.5;
export const CLOSEST = 3;

export function volleyOf(w: World, good: Ammo): Volley {
  const amount = Math.floor(w.stock[good]);
  const parts: Volley['parts'] = [];
  let total = amount;
  parts.push({ name: `${amount} ${good} thrown`, value: String(amount), total });
  const by = (name: string, x: number) => { total *= x; parts.push({ name, value: `${x >= 10 ? Math.round(x) : Math.round(x * 10) / 10}x`, total }); };
  by(w.truth.giant === good ? LAWS[good].name : 'Nothing special', w.truth.giant === good ? (w.carved.includes('giant') ? 10 : 5) : 1);
  by(LAWS[w.truth.folk].name, folk(w.truth.folk, able(w), w.stock.food) * (w.carved.includes('folk') ? 2 : 1));
  by(`${w.trophies} pairs of horns`, scare(w));
  if (w.nerve) by('Let it come close', closeMult(w.nerve));
  for (const g of GROUPS) if (w.named[g]) by(`Named: ${LAWS[w.truth[g]].name}`, w.named[g]!);
  return { good, parts, total: Math.round(total) };
}

const pop = (w: World, hex: number, text: string, bad?: boolean) => { w.pops = [...w.pops.slice(-7), { id: w.popId++, hex, text, bad }]; };
const say = (w: World, text: string, group?: Group, tone?: Seen['tone']) => { w.log.push({ day: w.day, text, group, tone }); };

/** Strikes out every law that would have given something else. */
function rule(w: World, g: Group, fits: (l: LawId) => boolean) {
  const gone = open(w, g).filter((l) => l !== w.truth[g] && !fits(l));
  w.out.push(...gone);
  if (gone.length) pop(w, w.squad, `${gone.length} ${gone.length === 1 ? 'law' : 'laws'} ruled out`);
}
function hint(w: World, g: Group, n: number) {
  const rng = createRng(w.seed * 13 + w.day * 7 + n);
  const wrong = shuffled(rng, open(w, g).filter((l) => l !== w.truth[g])).slice(0, n);
  w.out.push(...wrong);
  return wrong;
}

function day(w: World) {
  w.day++;
  w.stock.food = Math.max(0, w.stock.food - w.crew * 0.5);
  if (left(w) > 0) w.giant++;
  for (const s of w.sites) if (s.hex === giantAt(w) && !s.lost) {
    s.lost = true;
    if (w.seen[s.hex]) { say(w, `The giant walked over the ${SITES[s.kind].name.toLowerCase()}.`, undefined, 'bad'); pop(w, s.hex, 'Trampled', true); }
  }
  if (left(w) === 0) { w.facing = true; w.trip = null; w.wait = 0; }
}

function gather(w: World, s: Site) {
  const ware = SITES[s.kind].ware!;
  const x = pays(w, w.truth.land, s, w.day);
  rule(w, 'land', (l) => pays(w, l, s, w.day) === x);
  const n = BASE * x * (w.carved.includes('land') ? 2 : 1);
  w.stock[ware] += n;
  w.streak = { site: s.id, n: w.streak.site === s.id ? w.streak.n + 1 : 1 };
  s.visits++;
  pop(w, s.hex, `+${n} ${ware}, ${x}x`, x < 1);
  say(w, `The ${SITES[s.kind].name.toLowerCase()} gave ${x}x.`, 'land', x > 1 ? 'good' : undefined);
}
function hunt(w: World, s: Site, way: Way) {
  const c = WAYS[way].cost;
  if (c) w.stock[c[0]] = Math.max(0, w.stock[c[0]] - c[1]);
  const right = w.truth.beasts === way;
  rule(w, 'beasts', (l) => (l === way) === right);
  s.back = w.day + 3;
  s.visits++;
  if (right) {
    const n = w.carved.includes('beasts') ? 6 : 3;
    w.trophies += n;
    pop(w, s.hex, `+${n} pairs of horns`);
    say(w, `${LAWS[way].name}. ${n} pairs of horns, and nobody hurt.`, 'beasts', 'good');
  } else {
    w.trophies += 1;
    if (able(w) > 1) w.hurt.push(w.day + 4);
    pop(w, s.hex, '+1 pair of horns, 1 hurt', true);
    say(w, 'That was the wrong way in. One pair of horns, and one person hurt for 4 days.', 'beasts', 'bad');
  }
}
function arrive(w: World, s: Site, way?: Way) {
  if (s.lost) return say(w, 'Nothing left here but footprints.', undefined, 'bad');
  if (SITES[s.kind].ware) return gather(w, s);
  if (s.kind === 'den' && way) return hunt(w, s, way);
  if (s.kind === 'traveler' && !s.visits) {
    s.visits = 1;
    w.crew++;
    const g = [...GROUPS].sort((a, b) => open(w, b).length - open(w, a).length || GROUPS.indexOf(a) - GROUPS.indexOf(b))[0];
    const gone = hint(w, g, 1);
    pop(w, s.hex, '+1 person');
    say(w, gone.length ? `One more person. They know it is not "${LAWS[gone[0]].name}".` : 'One more person.', g, 'good');
  }
  if (s.kind === 'bones' && !s.visits) {
    s.visits = 1;
    const gone = hint(w, 'giant', 2);
    say(w, `The marks on the skull rule out ${gone.map((l) => `"${LAWS[l].name}"`).join(' and ') || 'nothing new'}.`, 'giant', 'good');
    pop(w, s.hex, `${gone.length} laws ruled out`);
  }
}

export function turn(old: World, a: Do): World {
  const w: World = structuredClone(old);
  const here = w.sites.find((s) => s.hex === w.squad);
  switch (a.t) {
    case 'go':
      w.trip = { route: walk(w.squad, a.hex), site: a.site, way: a.way };
      break;
    case 'tick':
      if (w.wait > 0) { w.wait--; day(w); if (w.wait === 0 && w.trip) { const t = w.trip; w.trip = null; arrive(w, w.sites[t.site], t.way); } break; }
      if (!w.trip) return old;
      for (let i = 0; i < 2 && w.trip.route.length; i++) { w.squad = w.trip.route.shift()!; look(w); }
      day(w);
      if (w.trip && !w.trip.route.length) {
        const t = w.trip;
        if (t.way && WAYS[t.way].days) { w.wait = WAYS[t.way].days; break; }
        w.trip = null;
        if (t.site >= 0) arrive(w, w.sites[t.site], t.way);
      }
      break;
    case 'gather': day(w); if (!w.facing && here) arrive(w, w.sites[here.id]); break;
    case 'hunt':
      for (let i = 0; i <= WAYS[a.way].days; i++) if (!w.facing) day(w);
      if (!w.facing && here) arrive(w, w.sites[here.id], a.way);
      break;
    case 'rest': day(w); break;
    case 'practice': {
      day(w);
      const f = feel(w.truth.folk, able(w), w.stock.food);
      rule(w, 'folk', (l) => feel(l, able(w), w.stock.food) === f);
      say(w, `Practice with ${able(w)} people and ${Math.round(w.stock.food * 10) / 10} food: ${f === 'better' ? 'far better than it should be' : f === 'worse' ? 'worse than it should be' : 'just what it should be'}.`, 'folk', f === 'better' ? 'good' : undefined);
      break;
    }
    case 'throw': {
      if (w.stock[a.good] < 2) return old;
      w.stock[a.good] -= 2;
      const hit = w.truth.giant === a.good;
      rule(w, 'giant', (l) => (l === a.good) === hit);
      pop(w, giantAt(w), hit ? '5x!' : '1x', !hit);
      day(w);
      say(w, hit ? `It screamed. ${LAWS[a.good].name}.` : `It did not notice the ${a.good}.`, 'giant', hit ? 'good' : undefined);
      break;
    }
    case 'name': {
      const g = GROUPS.find((x) => IN[x].includes(a.law))!;
      if (w.named[g] || w.spoiled.includes(g)) return old;
      if (w.truth[g] === a.law) {
        w.named[g] = betFor(w, g);
        w.out.push(...open(w, g).filter((l) => l !== a.law));
        say(w, `You named it: ${LAWS[a.law].name}. Every volley ${w.named[g]}x.`, g, 'good');
        pop(w, w.squad, `Named, ${w.named[g]}x`);
      } else {
        w.spoiled.push(g);
        w.out.push(a.law);
        day(w);
        if (!w.facing) day(w);
        say(w, `It is not "${LAWS[a.law].name}". The bet is lost, and 2 days.`, g, 'bad');
        pop(w, w.squad, 'Wrong, 2 days lost', true);
      }
      break;
    }
    case 'carve':
      if (here?.kind !== 'standing' || here.visits || here.lost || !w.named[a.group] || w.carved.includes(a.group)) return old;
      here.visits = 1;
      w.carved.push(a.group);
      pop(w, here.hex, 'Carved');
      say(w, `You cut "${LAWS[w.truth[a.group]].name}" into the stone, and felt it take. ${CARVED[a.group]}.`, a.group, 'good');
      day(w);
      break;
    case 'send': if (w.crew > 1) { w.crew--; w.hurt = w.hurt.filter((d) => d > w.day).slice(0, w.crew - 1); say(w, 'You sent one person away with food for the road.'); } break;
    case 'feast': w.stock.food = 0; say(w, 'You gave all the food away. Everyone looks at you.'); break;
    case 'face': w.facing = true; break;
    case 'fire': {
      const v = volleyOf(w, a.good);
      w.volleys.push(v);
      w.stock[a.good] = 0;
      w.health = Math.max(0, w.health - v.total);
      break;
    }
    case 'closer':
      if (w.nerve >= CLOSEST) return old;
      w.nerve++;
      if (able(w) > 1) w.hurt.push(w.day + 99);
      break;
    case 'end': w.end = w.health <= 0; break;
    case 'again': {
      // Back to just before the first volley.
      for (const v of w.volleys) w.stock[v.good] = v.parts[0].total;
      w.volleys = []; w.nerve = 0; w.hurt = w.hurt.filter((d) => d < w.day + 50); w.health = w.maxHealth; w.end = null;
      break;
    }
    case 'test':
      w.stock = { food: 30, stone: 20, iron: 20, resin: 20, silk: 20 };
      w.stock[w.truth.giant as Ammo] = 50;
      if (w.truth.folk === 'few') w.crew = 1;
      else w.crew = 6;
      if (w.truth.folk === 'hungry') w.stock.food = 0;
      w.trophies = 6;
      w.named = { land: 1.5, giant: 2 };
      w.facing = true;
      break;
  }
  return w;
}

export const VOLLEYS = 3;
export const tripTo = (w: World, h: number) => daysTo(w.squad, h);

export function afterwards(w: World): { good: string[]; bad: string[] } {
  const total = w.volleys.reduce((n, v) => n + v.total, 0);
  const over = total / w.maxHealth;
  const good = [`${w.trophies} pairs of horns, 0.1x each instead of 0.5x`];
  const bad = ['Past the valley the laws grow weak: 5x becomes 1.5x'];
  if (over >= 3) { good.push(`Hit ${Math.round(over)}x harder than you had to: giants keep away for a while`); bad.push('Everyone heard it. The colonizers are coming to see what did that'); }
  if (w.crew >= 6) good.push(`${w.crew} people`);
  if (w.crew <= 2) bad.push(`Only ${w.crew} ${w.crew === 1 ? 'person' : 'people'} to start with`);
  if (w.stock.food <= 2) bad.push('No food in store');
  if (w.stock.food >= 20) good.push('Full stores of food');
  return { good, bad };
}
