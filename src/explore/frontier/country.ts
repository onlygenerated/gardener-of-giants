import type { KindId } from '../../fight/rules';
import { hexDistance, hexKey, neighbors, parseHexKey, type Hex } from '../../hex/hex';
import { createRng, type Rng } from '../../rng';

// Approach A, "The far country": pure rules. Danger is set by distance alone: four stretches of land, each with its own
// creature that needs its own answer. Dens out there send raiders to what you hold, and going out is what wakes them.
// Everything that can be tuned is in RULES.

export type Part = 'tusk' | 'hide' | 'venom' | 'shell';
export type Foe = 'boar' | 'lynx' | 'snake' | 'beetle' | 'puffcap' | 'deer' | 'giant';
export type GearId = 'spears' | 'cloaks' | 'blades' | 'plates';

type Move = 'hit' | 'heavy' | 'rest';
export interface FoeDef {
  name: string; many: string; kind: KindId; hp: number; hit: number; part: Part; shell: number;
  /** What it does, round after round. */
  moves: Move[]; verbs: Record<Move, string>; note: string;
}
export const FOES: Record<Foe, FoeDef> = {
  boar: { name: 'Boar', many: 'Boars', kind: 'boar', hp: 9, hit: 3, part: 'tusk', shell: 0, moves: ['hit', 'hit', 'heavy'], verbs: { hit: 'Charges', heavy: 'Gores', rest: 'Waits' }, note: 'Hits whoever is in front.' },
  lynx: { name: 'Lynx', many: 'Lynxes', kind: 'mossLynx', hp: 14, hit: 5, part: 'hide', shell: 0, moves: ['hit', 'rest'], verbs: { hit: 'Pounces', heavy: 'Pounces', rest: 'Hides' }, note: 'Goes for the last in line, and strikes before you in the first round. Hiding halves your damage.' },
  snake: { name: 'Vine snake', many: 'Vine snakes', kind: 'vineSnake', hp: 23, hit: 5, part: 'venom', shell: 0, moves: ['hit', 'rest', 'heavy'], verbs: { hit: 'Bites', heavy: 'Lunges', rest: 'Coils' }, note: 'A bite poisons: 1 health lost each step until they rest at a place you hold.' },
  beetle: { name: 'Glow beetle', many: 'Glow beetles', kind: 'glowBeetle', hp: 34, hit: 9, part: 'shell', shell: 5, moves: ['hit', 'rest', 'heavy'], verbs: { hit: 'Rams', heavy: 'Crushes', rest: 'Closes up' }, note: 'Its shell stops 5 damage each round, and 10 when it closes up.' },
  puffcap: { name: 'Puffcap', many: 'Puffcaps', kind: 'puffcap', hp: 10, hit: 2, part: 'venom', shell: 0, moves: ['hit', 'rest'], verbs: { hit: 'Puffs', heavy: 'Puffs', rest: 'Swells' }, note: 'It bursts when it falls: 5 damage to whoever is in front. Guard when you finish it.' },
  deer: { name: 'Hollow deer', many: 'Hollow deer', kind: 'deer', hp: 24, hit: 6, part: 'hide', shell: 0, moves: ['rest', 'hit'], verbs: { hit: 'Kicks', heavy: 'Kicks', rest: 'Calls' }, note: 'When it calls, the most hurt of the others gets 12 health back.' },
  giant: { name: 'Living giant', many: 'Living giants', kind: 'orchid', hp: 160, hit: 10, part: 'shell', shell: 0, moves: ['hit', 'heavy', 'rest'], verbs: { hit: 'Swings', heavy: 'Stomps', rest: 'Draws breath' }, note: 'A stomp hits everyone. While it draws breath you do 2x damage.' },
};
/** The creature of each stretch of land, nearest first. */
export const BAND_FOE: Foe[] = ['boar', 'lynx', 'snake', 'beetle'];
/** Who else may be in a pack out there. */
const COMPANY: Foe[][] = [['boar'], ['boar', 'puffcap'], ['lynx', 'puffcap'], ['snake', 'deer', 'deer']];
/** A puffcap's burst, and a hollow deer's call. */
const BURST = 5;
export const CALL = 12;
export const BANDS = ['Home ground', 'The Fringe', 'The Dark Wood', 'The Red Country'];

export const PARTS: { id: Part; name: string }[] = [
  { id: 'tusk', name: 'Tusks' }, { id: 'hide', name: 'Hides' }, { id: 'venom', name: 'Venom' }, { id: 'shell', name: 'Shells' },
];
export const GEAR: { id: GearId; name: string; does: string; wood: number; part: Part; parts: number }[] = [
  { id: 'spears', name: 'Tusk spears', does: '+1 damage each', wood: 6, part: 'tusk', parts: 4 },
  { id: 'cloaks', name: 'Hide cloaks', does: 'Lynxes no longer strike first. Every hit on you is 1 less', wood: 8, part: 'hide', parts: 6 },
  { id: 'blades', name: 'Venom blades', does: '+1 damage each, and shells no longer stop any', wood: 14, part: 'venom', parts: 8 },
  { id: 'plates', name: 'Shell plates', does: 'Every hit on you is 2 less', wood: 18, part: 'shell', parts: 6 },
];

/** What a den past home ground leaves: one for guarding against one for going out, and you keep one. */
export type FindId = 'seeds' | 'drum' | 'kites' | 'tea' | 'banner' | 'frames';
export const FINDS: { id: FindId; name: string; does: string; helps: 'guard' | 'out' }[] = [
  { id: 'seeds', name: 'Thorn seeds', does: 'Every wall counts 2x.', helps: 'guard' },
  { id: 'drum', name: 'War drum', does: 'Every guard counts 1.5x.', helps: 'guard' },
  { id: 'kites', name: 'Warning kites', does: 'Raiders walk at 0.67x their speed.', helps: 'guard' },
  { id: 'tea', name: 'Bitter tea', does: 'The squad gets 3 health back each morning, wherever it is, and poison wears off.', helps: 'out' },
  { id: 'banner', name: 'Red banner', does: 'The squad does 1.25x damage.', helps: 'out' },
  { id: 'frames', name: 'Pack frames', does: 'A fifth person fits in the squad.', helps: 'out' },
];

export const RULES = {
  cols: 11, rows: 16, stepsADay: 4,
  /** The last step from camp that belongs to each stretch. */
  bandEnds: [3, 6, 10],
  squadMost: 4, peopleMost: 10, wallsMost: 3, wallCost: 4, wallStrength: 3, newcomer: 12, /** Each one after the fifth costs this much more. */ newcomerMore: 4,
  /** A garden at camp. */
  campFood: 3,
  /** The first day each stretch's dens wake by themselves. Entering that stretch wakes them at once. */
  wakes: [3, 9, 17, 27],
  /** Days between a den's raids, and how much sooner they come as days pass. */
  raidEvery: [8, 9, 9, 9],
  /** Strength of a raid from each stretch, plus 1 for every so many days gone by. */
  raidStrength: [4, 8, 13, 19], raidGrows: 6,
  /** From here on raids grow by 1 every 3 days on top. */
  hardFrom: 27,
  /** The day the living giant gets up and walks to camp. */
  giantWakes: 45,
  /** Its health once it is up, against finding it asleep. */
  giantAwake: 1.25,
  /** Every won fight makes the squad 1 tougher, and every so many wins a person hits 1 harder. */
  toughest: 20, winsPerMight: 5, mightMost: 6,
  heal: 3, sight: 3,
  /** The most hexes that grow over around a place raiders took. One comes up each morning. */
  growthMost: 6,
};

export interface Person { id: string; name: string; might: number; hp: number; max: number; poison: boolean; wins: number; /** 'squad', 'camp' or the number of the place they guard. */ at: 'squad' | 'camp' | number; /** The day they get there. */ from: number }
export type PlaceKind = 'orchard' | 'thicket' | 'ruin' | 'den' | 'giant';
export interface Spot { id: number; hex: Hex; kind: PlaceKind; land: number; pack: Foe[]; state: 'wild' | 'held' | 'done'; walls: number; /** A den: awake, and the day of its next raid. */ awake: boolean; next: number; seen: boolean; /** A den raiders made in a place they took. */ nest?: boolean }
export interface Raid { id: number; hex: Hex; foe: Foe; pack: Foe[]; strength: number; to: number; path: Hex[]; wait: number }
export interface Foeman { foe: Foe; hp: number; max: number; turn: number }
export interface Fight { where: { spot: number } | { raid: number }; foes: Foeman[]; round: number; line: string[]; log: string[]; /** Creatures that hit someone in the last round. */ lunged: number[]; hits: { who: string; n: number }[]; over: null | 'won' }
export interface News { id: number; text: string; tone: 'good' | 'bad' | 'plain'; hex?: Hex; /** Shown on the map as a raid, so it needs no message there. */ raid?: boolean }
export interface Country {
  seed: number; day: number; step: number; food: number; wood: number; parts: Record<Part, number>; gear: GearId[]; finds: FindId[]; /** Finds to choose between now. */ offer: FindId[];
  people: Person[]; squad: Hex; facing: number; spots: Spot[]; raids: Raid[]; seen: string[]; deepest: number;
  fight: Fight | null; news: News[]; nextId: number; over: null | 'won' | 'lost'; lost: number;
  blocked: string[]; roll: number;
  /** Overgrown hexes, and the ones that grow tomorrow, each with the taken place it comes from. */
  growth: Record<string, number>; marks: Record<string, number>;
  /** Raids that struck in the last step, for the drawing. */
  struck: { id: number; hex: Hex; taken: boolean }[];
}

const NAMES = ['Ansa', 'Bram', 'Cleo', 'Dov', 'Esme', 'Finch', 'Gale', 'Hollis', 'Ivo', 'Juna', 'Kit', 'Lark', 'Moss', 'Nell', 'Odo', 'Pia', 'Quill', 'Rue'];
export const CAMP: Hex = { q: 5, r: RULES.rows - 2 - Math.floor(5 / 2) };
export const HEXES: Hex[] = [];
for (let row = 0; row < RULES.rows; row++) for (let q = 0; q < RULES.cols; q++) HEXES.push({ q, r: row - Math.floor(q / 2) });
const ON = new Set(HEXES.map(hexKey));
export const steps = (h: Hex) => hexDistance(h, CAMP);
export function landOf(h: Hex): number {
  const d = steps(h);
  const i = RULES.bandEnds.findIndex((e) => d <= e);
  return i < 0 ? 3 : i;
}
const near = (h: Hex) => neighbors(h).filter((n) => ON.has(hexKey(n)));

/** The shortest way over open ground, both ends in it, or null. */
export function wayTo(from: Hex, to: Hex, blocked: ReadonlySet<string>): Hex[] | null {
  const back = new Map<string, Hex | null>([[hexKey(from), null]]);
  let ring = [from];
  while (ring.length && !back.has(hexKey(to))) {
    const next: Hex[] = [];
    for (const h of ring) for (const n of near(h)) if (!back.has(hexKey(n)) && !blocked.has(hexKey(n))) { back.set(hexKey(n), h); next.push(n); }
    ring = next;
  }
  if (!back.has(hexKey(to))) return null;
  const out: Hex[] = [];
  for (let h: Hex | null = to; h; h = back.get(hexKey(h)) ?? null) out.unshift(h);
  return out;
}

const PLAN: [PlaceKind, number][][] = [
  [['orchard', 2], ['thicket', 2], ['den', 1], ['ruin', 1]],
  [['orchard', 2], ['thicket', 1], ['den', 2], ['ruin', 1]],
  [['orchard', 1], ['thicket', 1], ['den', 2], ['ruin', 1]],
  [['orchard', 1], ['den', 1], ['ruin', 1]],
];
function packFor(kind: PlaceKind, land: number, rng: Rng): Foe[] {
  if (kind === 'giant') return ['giant'];
  const own = BAND_FOE[land]!;
  const n = [1, 2, 2, 2][land]! + (kind === 'den' ? 1 : 0) + (land === 0 && rng() < 0.4 ? 1 : 0);
  const pack: Foe[] = Array.from({ length: n }, () => own);
  if (land > 0 && rng() < 0.6) pack.push(COMPANY[land]![Math.floor(rng() * COMPANY[land]!.length)]!);
  return pack;
}

export function newCountry(seed: number): Country {
  const rng = createRng(seed);
  const pick = <T,>(l: T[]) => l[Math.floor(rng() * l.length)]!;
  for (;;) {
    const giantAt: Hex = { q: 5, r: 1 - Math.floor(5 / 2) };
    const spots: Spot[] = [];
    const add = (kind: PlaceKind, hex: Hex, land: number) => spots.push({ id: spots.length, hex, kind, land, pack: packFor(kind, land, rng), state: 'wild', walls: 0, awake: false, next: 0, seen: kind === 'giant' });
    PLAN.forEach((list, land) => list.forEach(([kind, n]) => {
      for (let i = 0; i < n; i++) {
        const free = HEXES.filter((h) => landOf(h) === land && steps(h) >= 2 && hexDistance(h, giantAt) > 2 && spots.every((s) => hexDistance(s.hex, h) >= (land ? 2 : 2)) && (kind !== 'den' || steps(h) >= (RULES.bandEnds[land - 1] ?? 0) + 2));
        if (free.length) add(kind, pick(free), land);
      }
    }));
    add('giant', giantAt, 3);
    const taken = new Set([...spots.map((s) => s.hex), ...near(giantAt), ...near(CAMP), CAMP].map(hexKey));
    const blocked = HEXES.filter((h) => !taken.has(hexKey(h)) && rng() < 0.17).map(hexKey);
    const shut = new Set(blocked);
    if (spots.length < 19 || spots.some((s) => !wayTo(CAMP, s.hex, shut))) continue;
    const names = [...NAMES].sort(() => rng() - 0.5);
    const people = names.slice(0, 5).map((name, i): Person => ({ id: name, name, might: [4, 3, 3, 3, 2][i]!, hp: 0, max: [14, 13, 12, 11, 10][i]!, poison: false, wins: 0, at: i < 4 ? 'squad' : 'camp', from: 1 }));
    people.forEach((p) => (p.hp = p.max));
    const s: Country = {
      seed, day: 1, step: 0, food: 12, wood: 5, parts: { tusk: 0, hide: 0, venom: 0, shell: 0 }, gear: [], finds: [], offer: [], people, squad: CAMP, facing: 1, spots, raids: [], seen: [], deepest: 0,
      fight: null, news: [], nextId: 1, over: null, lost: 0, blocked, roll: seed, growth: {}, marks: {}, struck: [],
    };
    look(s, CAMP, RULES.bandEnds[0]! + 1);
    return s;
  }
}

function dice(s: Country): number {
  const v = createRng(s.roll)();
  s.roll = (s.roll * 31 + 17) >>> 0;
  return v;
}
function say(s: Country, text: string, tone: News['tone'] = 'plain', hex?: Hex) {
  s.news.push({ id: s.nextId++, text, tone, hex });
  if (s.news.length > 60) s.news.shift();
}
function look(s: Country, from: Hex, reach: number) {
  const seen = new Set(s.seen);
  for (const h of HEXES) if (hexDistance(h, from) <= reach) seen.add(hexKey(h));
  s.seen = [...seen];
  for (const p of s.spots) if (seen.has(hexKey(p.hex))) p.seen = true;
}

export const squadOf = (s: Country) => s.people.filter((p) => p.at === 'squad');
export const guardsOf = (s: Country, id: number | 'camp') => s.people.filter((p) => p.at === id && p.from <= s.day);
export const comingTo = (s: Country, id: number | 'camp') => s.people.filter((p) => p.at === id && p.from > s.day);
export const might = (s: Country, p: Person) => p.might + (s.gear.includes('spears') ? 1 : 0) + (s.gear.includes('blades') ? 1 : 0);
export const squadMost = (s: Country) => RULES.squadMost + (s.finds.includes('frames') ? 1 : 0);
/** Steps of time a raider needs for one hex. */
const pace = (s: Country) => (s.finds.includes('kites') ? 3 : 2);
export const softer = (s: Country) => (s.gear.includes('cloaks') ? 1 : 0) + (s.gear.includes('plates') ? 2 : 0);
/** What stands against a raid here with the squad away: everyone's damage, and 3 a wall. */
export function holds(s: Country, id: number | 'camp'): number {
  const people = Math.floor(guardsOf(s, id).reduce((n, p) => n + might(s, p), 0) * (s.finds.includes('drum') ? 1.5 : 1));
  return people + (id === 'camp' ? 4 : s.spots[id]!.walls * RULES.wallStrength * (s.finds.includes('seeds') ? 2 : 1));
}
export function pays(p: Spot): { food: number; wood: number } {
  if (p.kind === 'orchard') return { food: [3, 4, 6, 8][p.land]!, wood: 0 };
  if (p.kind === 'thicket') return { food: 0, wood: [2, 3, 4, 6][p.land]! };
  return { food: 0, wood: 0 };
}
/** Growth next to a place stops what it pays. */
export const choked = (s: Country, p: Spot) => near(p.hex).some((n) => hexKey(n) in s.growth);
export function income(s: Country) {
  const held = s.spots.filter((p) => p.state === 'held' && !choked(s, p)).map(pays);
  return { food: RULES.campFood + held.reduce((n, p) => n + p.food, 0) - s.people.length, wood: held.reduce((n, p) => n + p.wood, 0) };
}
export const atCamp = (s: Country) => steps(s.squad) === 0;
export const spotAt = (s: Country, h: Hex) => s.spots.find((p) => hexKey(p.hex) === hexKey(h));
export const daysTo = (h: Hex) => Math.max(1, Math.ceil(steps(h) / RULES.stepsADay));
export const raidDays = (s: Country, r: Raid) => Math.max(1, Math.ceil(((r.path.length - 1) * pace(s) - r.wait) / RULES.stepsADay));

const copy = (s: Country) => ({ ...structuredClone(s), struck: [] });

// ---- time ----

function wake(s: Country, land: number) {
  const dens = s.spots.filter((p) => p.kind === 'den' && p.state === 'wild' && p.land === land && !p.awake);
  dens.forEach((d, i) => { d.awake = true; d.next = s.day + 2 + i * 4; });
  if (dens.length) say(s, `The dens of ${BANDS[land]} are awake. ${FOES[BAND_FOE[land]!].many} will come for what you hold.`, 'bad');
}

export const raidStrength = (land: number, day: number) => RULES.raidStrength[land]! + Math.floor(day / RULES.raidGrows) + Math.max(0, Math.floor((day - RULES.hardFrom) / 3));

function sendRaid(s: Country, den: Spot) {
  const shut = new Set(s.blocked);
  const aims = [...s.spots.filter((p) => p.state === 'held').map((p) => ({ to: p.id, hex: p.hex })), { to: -1, hex: CAMP }];
  let best: { to: number; path: Hex[] } | null = null;
  for (const a of aims) {
    const path = wayTo(den.hex, a.hex, shut);
    // Camp is the last thing they go for.
    if (path && (!best || path.length + (a.to < 0 ? 4 : 0) < best.path.length)) best = { to: a.to, path };
  }
  if (!best) return;
  const foe = den.pack.reduce((a, b) => (BAND_FOE.indexOf(b) > BAND_FOE.indexOf(a) ? b : a));
  const land = BAND_FOE.indexOf(foe);
  const strength = raidStrength(land, s.day);
  const pack: Foe[] = Array.from({ length: [2, 3, 2, 2][land]! + (s.day > 24 ? 1 : 0) }, () => foe);
  s.raids.push({ id: s.nextId++, hex: den.hex, foe, pack, strength, to: best.to, path: best.path, wait: 0 });
  say(s, `${FOES[foe].many} left their den for ${best.to < 0 ? 'camp' : `your ${nameOf(s.spots[best.to]!).toLowerCase()}`}.`, 'bad', den.hex);
  s.news.at(-1)!.raid = true;
}
export function nameOf(p: Spot): string {
  if (p.kind === 'den') return `${FOES[p.pack[0]!].name} den`;
  return { orchard: 'Orchard', thicket: 'Thicket', ruin: 'Ruins', giant: 'Living giant' }[p.kind];
}

function wound(s: Country, p: Person, n: number) {
  p.hp = Math.max(0, p.hp - n);
  if (p.hp > 0) return;
  s.people = s.people.filter((x) => x !== p);
  s.lost++;
  say(s, `${p.name} has fallen.`, 'bad');
}

function raidLands(s: Country, r: Raid) {
  s.raids = s.raids.filter((x) => x !== r);
  if (r.foe === 'giant') { s.over = 'lost'; return; }
  const id = r.to < 0 ? 'camp' : r.to;
  const place = r.to < 0 ? null : s.spots[r.to]!;
  const guards = guardsOf(s, id);
  const stood = holds(s, id);
  const name = place ? `your ${nameOf(place).toLowerCase()}` : 'camp';
  s.struck.push({ id: r.id, hex: place?.hex ?? CAMP, taken: stood < r.strength });
  if (stood >= r.strength) {
    // Walls take their share of it first.
    const hurt = Math.max(0, Math.round(r.strength * 0.7) - (place ? place.walls * 2 : 2));
    if (guards.length) for (let i = 0; i < hurt; i++) { const g = guards[i % guards.length]!; if (g.hp > 1) g.hp--; }
    s.parts[FOES[r.foe].part] += 1;
    say(s, `${FOES[r.foe].many} broke against ${name}. The guards held.`, 'good', place?.hex ?? CAMP);
    return;
  }
  if (!place) {
    const food = Math.ceil(s.food / 2);
    s.food -= food;
    guards.forEach((g) => { g.hp = Math.max(1, g.hp - 5); });
    say(s, `${FOES[r.foe].many} got into the stores: ${food} food gone.`, 'bad', CAMP);
    return;
  }
  guards.forEach((g) => { g.at = 'camp'; g.from = s.day + daysTo(place.hex); g.hp = Math.max(1, g.hp - 6); });
  comingTo(s, place.id).forEach((g) => { g.at = 'camp'; });
  // It becomes a den of theirs, close to home.
  Object.assign(place, { kind: 'den', nest: true, state: 'wild', walls: 0, pack: r.pack, awake: true, next: s.day + 5 });
  for (const other of s.raids) if (other.to === place.id) other.to = -2;
  say(s, `${name[0]!.toUpperCase()}${name.slice(1)} is overrun, and ${FOES[r.foe].many.toLowerCase()} are nesting in it.`, 'bad', place.hex);
}

/** Each place raiders took grows one hex a day, toward the nearest thing you hold. It is marked a day ahead. */
function spread(s: Country) {
  for (const [key, id] of Object.entries(s.marks)) if (hexKey(s.squad) !== key && s.spots[id]!.state === 'wild') s.growth[key] = id;
  s.marks = {};
  const own = [CAMP, ...s.spots.filter((p) => p.state === 'held').map((p) => p.hex)];
  for (const nest of s.spots) {
    if (!nest.nest || nest.state !== 'wild') continue;
    const has = Object.entries(s.growth).filter(([, id]) => id === nest.id).map(([k]) => parseHexKey(k));
    if (has.length >= RULES.growthMost) continue;
    const free = [nest.hex, ...has].flatMap(near).filter((h) => { const k = hexKey(h); return !s.blocked.includes(k) && !(k in s.growth) && !(k in s.marks) && !spotAt(s, h) && steps(h) > 0; });
    const far = (h: Hex) => Math.min(...own.map((o) => hexDistance(o, h)));
    const best = free.sort((a, b) => far(a) - far(b))[0];
    if (best) s.marks[hexKey(best)] = nest.id;
  }
}

function dawn(s: Country) {
  s.day++;
  spread(s);
  const got = income(s);
  s.wood += got.wood;
  s.food += got.food;
  if (s.food < 0) {
    s.food = 0;
    say(s, 'There is not enough food. Everyone loses 2 health.', 'bad');
    for (const p of [...s.people]) if (p.hp > 2) p.hp -= 2;
  }
  const rest = spotAt(s, s.squad)?.state === 'held' || atCamp(s);
  for (const p of s.people) if (p.at !== 'squad' || rest || s.finds.includes('tea')) { p.poison = false; p.hp = Math.min(p.max, p.hp + RULES.heal); }
  const giant = s.spots.find((p) => p.kind === 'giant')!;
  if (s.day === RULES.giantWakes - 5) say(s, 'The ground shakes. The living giant gets up in 5 days.', 'bad', giant.hex);
  if (s.day >= RULES.giantWakes && giant.state === 'wild') {
    giant.state = 'done';
    s.raids.push({ id: s.nextId++, hex: giant.hex, foe: 'giant', pack: ['giant'], strength: 99, to: -1, path: wayTo(giant.hex, CAMP, new Set(s.blocked))!, wait: 0 });
    say(s, 'The living giant is up, and it walks toward camp. Stop it before it gets there.', 'bad', giant.hex);
  }
  RULES.wakes.forEach((d, land) => { if (s.day >= d) wake(s, land); });
  for (const den of s.spots) if (den.kind === 'den' && den.state === 'wild' && den.awake && s.day >= den.next) {
    sendRaid(s, den);
    den.next = s.day + Math.max(5, RULES.raidEvery[den.land]! - Math.floor(s.day / 12));
  }
}

function trample(s: Country, h: Hex) {
  const p = spotAt(s, h);
  if (p?.state !== 'held') return;
  p.state = 'done';
  p.walls = 0;
  for (const g of s.people) if (g.at === p.id) { g.at = 'camp'; g.from = s.day + daysTo(p.hex); }
  say(s, `The giant walked over your ${nameOf(p).toLowerCase()}.`, 'bad', h);
}

/** One step of time: raiders walk, poison bites, and every fourth step is a new day. */
function pass(s: Country) {
  s.step++;
  for (const p of squadOf(s)) if (p.poison && p.hp > 1) p.hp--;
  for (const r of [...s.raids]) {
    if (r.to === -2 || (r.to >= 0 && s.spots[r.to]!.state !== 'held')) {
      // What it was after is gone, so it takes the next thing.
      const shut = new Set(s.blocked);
      const aims = [...s.spots.filter((p) => p.state === 'held').map((p) => ({ to: p.id, hex: p.hex })), { to: -1, hex: CAMP }];
      const found = aims.map((a) => ({ to: a.to, path: wayTo(r.hex, a.hex, shut)! })).filter((a) => a.path).sort((a, b) => a.path.length - b.path.length)[0];
      if (found) Object.assign(r, found);
    }
    if (r.path.length > 1 && ++r.wait >= pace(s)) { r.wait = 0; r.path = r.path.slice(1); r.hex = r.path[0]!; if (r.foe === 'giant') trample(s, r.hex); }
    if (hexKey(r.hex) === hexKey(s.squad) && squadOf(s).length) { meet(s, { raid: r.id }, r.pack); return; }
    if (r.path.length <= 1) raidLands(s, r);
  }
  if (s.step >= RULES.stepsADay) { s.step = 0; dawn(s); }
  if (!s.people.length) s.over = 'lost';
}

export function wait(s0: Country): Country {
  if (s0.fight || s0.over) return s0;
  const s = copy(s0);
  pass(s);
  return s;
}

export function walk(s0: Country, to: Hex): Country {
  if (s0.fight || s0.over || !squadOf(s0).length) return s0;
  const s = copy(s0);
  if (to.q !== s.squad.q) s.facing = to.q > s.squad.q ? 1 : -1;
  s.squad = to;
  const land = landOf(to);
  look(s, to, RULES.sight);
  if (land > s.deepest) { s.deepest = land; say(s, `${BANDS[land]}. ${FOES[BAND_FOE[land]!].many} live here.`, 'plain'); wake(s, land); }
  const raid = s.raids.find((r) => hexKey(r.hex) === hexKey(to));
  if (raid) { meet(s, { raid: raid.id }, raid.pack); return s; }
  pass(s);
  // Cutting through growth takes a second step, and clears it.
  if (hexKey(to) in s.growth) { delete s.growth[hexKey(to)]; if (!s.fight && !s.over) pass(s); }
  return s;
}

// ---- people and camp ----

/** Sends someone to guard a place, back to camp, or into the squad while it is in reach. */
export function send(s0: Country, who: string, to: Person['at']): Country {
  const s = copy(s0);
  const p = s.people.find((x) => x.id === who);
  if (!p || p.at === to) return s0;
  const fromHex = p.at === 'camp' ? CAMP : p.at === 'squad' ? s.squad : s.spots[p.at]!.hex;
  const toHex = to === 'camp' ? CAMP : to === 'squad' ? s.squad : s.spots[to]!.hex;
  if (to === 'squad' && (hexKey(fromHex) !== hexKey(toHex) || p.from > s.day || squadOf(s).length >= squadMost(s))) return s0;
  if (p.at === 'squad' && squadOf(s).length === 1 && hexKey(s.squad) !== hexKey(CAMP) && to === 'camp') return s0;
  const d = Math.ceil(hexDistance(fromHex, toHex) / RULES.stepsADay);
  p.at = to;
  p.from = s.day + d;
  return s;
}
export function build(s0: Country, id: number): Country {
  const p = s0.spots[id]!;
  if (p.state !== 'held' || p.walls >= RULES.wallsMost || s0.wood < RULES.wallCost) return s0;
  const s = copy(s0);
  s.wood -= RULES.wallCost;
  s.spots[id]!.walls++;
  return s;
}
export function keep(s0: Country, id: FindId): Country {
  if (!s0.offer.includes(id)) return s0;
  return { ...structuredClone(s0), offer: [], finds: [...s0.finds, id] };
}
export const canMake = (s: Country, g: (typeof GEAR)[number]) => !s.gear.includes(g.id) && s.wood >= g.wood && s.parts[g.part] >= g.parts;
export function make(s0: Country, id: GearId): Country {
  const g = GEAR.find((x) => x.id === id)!;
  if (!canMake(s0, g)) return s0;
  const s = copy(s0);
  s.wood -= g.wood;
  s.parts[g.part] -= g.parts;
  s.gear.push(id);
  return s;
}
function join(s: Country): Person | null {
  const name = NAMES.find((n) => !s.people.some((p) => p.id === n));
  if (!name || s.people.length >= RULES.peopleMost) return null;
  const strong = 2 + Math.floor(dice(s) * 3);
  const max = 10 + Math.floor(dice(s) * 5);
  const p: Person = { id: name, name, might: strong, hp: max, max, poison: false, wins: 0, at: 'camp', from: s.day };
  s.people.push(p);
  return p;
}
export const newcomerCost = (s: Country) => RULES.newcomer + Math.max(0, s.people.length - 5) * RULES.newcomerMore;
export function recruit(s0: Country): Country {
  if (s0.food < newcomerCost(s0) || s0.people.length >= RULES.peopleMost) return s0;
  const s = copy(s0);
  s.food -= newcomerCost(s0);
  const p = join(s);
  if (p) say(s, `${p.name} came to live at camp.`, 'good', CAMP);
  return s;
}

// ---- fights ----

function meet(s: Country, where: Fight['where'], pack: Foe[]) {
  const line = squadOf(s).sort((a, b) => b.hp - a.hp).map((p) => p.id);
  if (!line.length) return;
  const hp = (foe: Foe) => FOES[foe].hp * (foe === 'giant' && 'raid' in where ? RULES.giantAwake : 1);
  const foes = pack.map((foe, i): Foeman => ({ foe, hp: hp(foe), max: hp(foe), turn: foe === 'giant' ? 0 : i }));
  s.fight = { where, foes, round: 1, line, log: [], lunged: [], hits: [], over: null };
}
/** Goes in: the squad has to stand on the place. */
export function enter(s0: Country): Country {
  const p = spotAt(s0, s0.squad);
  if (!p || p.state !== 'wild' || s0.fight) return s0;
  const s = copy(s0);
  meet(s, { spot: p.id }, p.pack);
  return s;
}
/** The next useful thing for someone new, until they have been through it once. */
export function nextStep(s: Country): { text: string; at?: Hex; tab?: 'people' | 'make' } | null {
  const held = s.spots.filter((p) => p.state === 'held');
  const easy = (kind: PlaceKind) => s.spots.filter((p) => p.kind === kind && p.state === 'wild' && p.land === 0).sort((a, b) => a.pack.length - b.pack.length || steps(a.hex) - steps(b.hex))[0];
  const won = s.spots.some((p) => p.kind === 'orchard' && p.state === 'held');
  if (s.deepest > 0 || s.day > 12) return null;
  const spears = GEAR[0]!;
  if (canMake(s, spears)) return { text: 'You can make tusk spears for everyone.', tab: 'make' };
  const raid = s.raids.find((r) => holds(s, r.to < 0 ? 'camp' : r.to) < r.strength);
  if (raid && raid.to >= 0) return { text: `Raiders come for your ${nameOf(s.spots[raid.to]!).toLowerCase()}. Meet them, or post a guard and build a wall.`, at: s.spots[raid.to]!.hex };
  if (!won) { const p = easy('orchard'); return p ? { text: 'Win an orchard, so there is food every morning.', at: p.hex } : null; }
  if (!held.some((p) => p.kind === 'thicket')) { const p = easy('thicket'); if (p) return { text: 'Win a thicket. Wood makes walls and gear.', at: p.hex }; }
  if (!s.gear.includes('spears')) { const p = easy('den') ?? easy('orchard'); if (p) return { text: `Fight more boars for tusks: ${s.parts.tusk} of ${spears.parts} for spears.`, at: p.hex }; }
  return { text: `Go past home ground for more. ${FOES.lynx.many} live there, and their dens wake when you arrive.` };
}
export const moveOf = (f: Foeman): Move => { const m = FOES[f.foe].moves; return m[f.turn % m.length]!; };
export type Act = 'strike' | 'guard';

/** What the next round does, before anyone picks it. The fight itself uses the same sums. */
export function forecast(s: Country, act: Act, target: number) {
  const f = s.fight!;
  const line = f.line.map((id) => s.people.find((p) => p.id === id)!);
  let left = line.reduce((n, p) => n + might(s, p), 0);
  if (s.finds.includes('banner')) left = Math.floor(left * 1.25);
  if (act === 'guard') left = Math.floor(left / 2);
  const order = [target, ...f.foes.map((_, i) => i).filter((i) => i !== target)].filter((i) => f.foes[i] && f.foes[i]!.hp > 0);
  const dealt = f.foes.map(() => 0);
  const dead = new Set<number>();
  for (const i of order) {
    if (left <= 0) break;
    const foe = f.foes[i]!;
    const def = FOES[foe.foe];
    const move = moveOf(foe);
    let power = left;
    if (foe.foe === 'lynx' && move === 'rest') power = Math.floor(left / 2);
    if (foe.foe === 'giant' && move === 'rest') power = left * 2;
    const shell = s.gear.includes('blades') ? 0 : def.shell * (move === 'rest' ? 2 : 1);
    const n = Math.max(0, power - shell);
    dealt[i] = Math.min(foe.hp, n);
    if (n >= foe.hp) { dead.add(i); left = Math.floor(left * (n - foe.hp) / Math.max(1, power)); }
    else left = 0;
  }
  const taken: { who: string; n: number; poison: boolean; first: boolean }[] = [];
  const hp = new Map(line.map((p) => [p.id, p.hp]));
  f.foes.forEach((foe, i) => {
    if (foe.hp <= 0) return;
    const move = moveOf(foe);
    const first = foe.foe === 'lynx' && f.round === 1 && !s.gear.includes('cloaks');
    if (move === 'rest' || (dead.has(i) && !first)) return;
    let n = Math.round(FOES[foe.foe].hit * (move === 'heavy' ? 1.6 : 1));
    if (act === 'guard') n = Math.ceil(n / 2);
    n = Math.max(1, n - softer(s));
    const up = line.filter((p) => (hp.get(p.id) ?? 0) > 0);
    const hit = foe.foe === 'giant' && move === 'heavy' ? up : foe.foe === 'lynx' ? up.slice(-1) : up.slice(0, 1);
    for (const p of hit) { hp.set(p.id, hp.get(p.id)! - n); taken.push({ who: p.id, n, poison: foe.foe === 'snake', first }); }
  });
  // Bursts come last, on whoever is in front by then.
  for (const i of dead) if (f.foes[i]!.foe === 'puffcap') {
    const p = line.find((x) => (hp.get(x.id) ?? 0) > 0);
    const n = Math.max(1, (act === 'guard' ? Math.ceil(BURST / 2) : BURST) - softer(s));
    if (p) { hp.set(p.id, hp.get(p.id)! - n); taken.push({ who: p.id, n, poison: false, first: false }); }
  }
  return { dealt, dead, taken, falls: line.filter((p) => (hp.get(p.id) ?? 0) <= 0).map((p) => p.id) };
}

export function act(s0: Country, what: Act, target: number): Country {
  if (!s0.fight || s0.fight.over) return s0;
  const s = copy(s0);
  const f = s.fight!;
  if ((f.foes[target]?.hp ?? 0) <= 0) target = f.foes.findIndex((x) => x.hp > 0);
  const r = forecast(s, what, target);
  f.hits = [];
  r.dealt.forEach((n, i) => { f.foes[i]!.hp -= n; if (n) f.hits.push({ who: `foe${i}`, n }); });
  for (const t of r.taken) {
    const p = s.people.find((x) => x.id === t.who);
    if (!p) continue;
    f.hits.push({ who: t.who, n: t.n });
    if (t.poison) p.poison = true;
    wound(s, p, t.n);
  }
  f.line = f.line.filter((id) => s.people.some((p) => p.id === id));
  for (const x of f.foes) if (x.foe === 'deer' && x.hp > 0 && moveOf(x) === 'rest') {
    const hurt = f.foes.filter((y) => y !== x && y.hp > 0 && y.hp < y.max).sort((a, b) => b.max - b.hp - (a.max - a.hp))[0];
    if (hurt) hurt.hp = Math.min(hurt.max, hurt.hp + CALL);
  }
  f.lunged = f.foes.map((_, i) => i).filter((i) => s0.fight!.foes[i]!.hp > 0 && f.foes[i]!.hp > 0 && moveOf(f.foes[i]!) !== 'rest');
  f.foes.forEach((x) => x.turn++);
  f.round++;
  if (!f.line.length) {
    s.fight = null;
    say(s, 'The whole squad has fallen.', 'bad');
    s.squad = CAMP;
    if (!s.people.length || s.raids.some((r) => r.foe === 'giant' && r.path.length <= 1)) s.over = 'lost';
    return s;
  }
  if (f.foes.every((x) => x.hp <= 0)) f.over = 'won';
  return s;
}
/** Everyone hits half as hard on the way out, and the creatures are whole again next time. */
export function leaveFight(s0: Country): Country {
  if (!s0.fight || s0.fight.over) return s0;
  const s = copy(s0);
  for (const t of forecast(s, 'guard', -1).taken) { const p = s.people.find((x) => x.id === t.who); if (p) { if (t.poison) p.poison = true; p.hp = Math.max(1, p.hp - t.n); } }
  const f = s.fight!;
  s.fight = null;
  if ('raid' in f.where) {
    // The squad gives ground toward camp.
    const back = wayTo(s.squad, CAMP, new Set(s.blocked));
    if (back && back.length > 1) s.squad = back[1]!;
  }
  pass(s);
  return s;
}
export function toFront(s0: Country, who: string): Country {
  if (!s0.fight || s0.fight.line[0] === who) return s0;
  const s = copy(s0);
  const l = s.fight!.line;
  s.fight!.line = [who, ...l.filter((x) => x !== who)];
  return s;
}
/** What a won fight brings, before it is taken. */
export function spoils(s: Country): { parts: Partial<Record<Part, number>>; food: number; wood: number } {
  const f = s.fight!;
  const parts: Partial<Record<Part, number>> = {};
  const spot = 'spot' in f.where ? s.spots[f.where.spot]! : null;
  for (const x of f.foes) { const p = FOES[x.foe].part; parts[p] = (parts[p] ?? 0) + (spot?.kind === 'den' ? 2 : 1); }
  const ruin = spot?.kind === 'ruin' ? 4 + spot.land * 3 : 0;
  return { parts, food: ruin, wood: ruin };
}
export function finish(s0: Country): Country {
  if (!s0.fight?.over) return s0;
  const s = copy(s0);
  const f = s.fight!;
  const got = spoils(s);
  for (const [k, n] of Object.entries(got.parts)) s.parts[k as Part] += n!;
  s.food += got.food;
  s.wood += got.wood;
  s.fight = null;
  for (const p of squadOf(s)) {
    p.wins++;
    if (p.max < RULES.toughest) { p.max++; p.hp++; }
    if (p.wins % RULES.winsPerMight === 0 && p.might < RULES.mightMost) { p.might++; say(s, `${p.name} hits harder now: ${might(s, p)} damage.`, 'good'); }
  }
  if (f.foes[0]!.foe === 'giant') { s.over = 'won'; return s; }
  if ('raid' in f.where) {
    const id = f.where.raid;
    s.raids = s.raids.filter((r) => r.id !== id);
    say(s, 'The raid is beaten.', 'good');
  } else {
    const p = s.spots[f.where.spot]!;
    if (p.kind === 'orchard' || p.kind === 'thicket') { p.state = 'held'; look(s, p.hex, 3); say(s, `The ${nameOf(p).toLowerCase()} is yours. It pays every morning.`, 'good'); }
    else {
      p.state = 'done';
      for (const [k, id] of Object.entries(s.growth)) if (id === p.id) delete s.growth[k];
      for (const [k, id] of Object.entries(s.marks)) if (id === p.id) delete s.marks[k];
      if (p.kind === 'den') {
        say(s, `The ${nameOf(p).toLowerCase()} is empty now. No more raids from here.`, 'good');
        // Only the first dens have something in them, not the places raiders took later.
        if (p.land > 0 && !p.nest) for (const helps of ['guard', 'out']) {
          const left = FINDS.filter((x) => x.helps === helps && !s.finds.includes(x.id));
          if (left.length) s.offer.push(left[Math.floor(dice(s) * left.length)]!.id);
        }
      }
      else { const who = join(s); say(s, who ? `${who.name} was hiding in the ruins, and has gone to live at camp.` : 'The ruins are searched.', 'good'); }
    }
  }
  pass(s);
  return s;
}
