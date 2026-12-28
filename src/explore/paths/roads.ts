import { createRng, type Rng } from '../../rng';
import { meetingOf, MEETINGS, whoCan } from './meetings';
import { valleyOf } from './valleys';
import { clue, possible, prizeNow, canWatch, NATURES, type Nature } from './natures';
import { exchange, startSkirmish, type Blow, type Skirmish } from './skirmish';
import { compass, daysTo, dist, findSpot, makeLand, pick, shuffled, walk, type Land } from './land';

// Approach A, three roads: the rules. Every world makes one road easy, one fair and one hard, through what lies on the map
// and who you meet, and the player has to notice which. No drawing here.

export type Good = 'food' | 'wood' | 'stone' | 'iron' | 'silk';
export const GOODS: Good[] = ['food', 'wood', 'stone', 'iron', 'silk'];
export type Road = 'fight' | 'trade' | 'siege';
export const ROADS: Road[] = ['fight', 'trade', 'siege'];
export type Stock = Partial<Record<Good, number>>;

export type PersonId =
  | 'hunter' | 'climber' | 'brawler' | 'picker' | 'peddler' | 'runaway' | 'carpenter' | 'smith' | 'gunner' | 'lookout' | 'gardener';

export const PEOPLE: Record<PersonId, { name: string; strength: number; road?: Road; gift: string }> = {
  climber: { name: 'Climber', strength: 3, road: 'fight', gift: 'Climbs a walking giant with no hooks' },
  hunter: { name: 'Hunter', strength: 4, road: 'fight', gift: 'Knows where giants hurt: blows at the giant 1.5x' },
  brawler: { name: 'Brawler', strength: 6, road: 'fight', gift: 'Very strong, eats for two' },
  picker: { name: 'Silk Picker', strength: 1, road: 'trade', gift: 'Speaks with colonizers: trust 2x. Finds 1 more silk' },
  peddler: { name: 'Peddler', strength: 2, road: 'trade', gift: 'A third deal on every visit' },
  runaway: { name: 'Runaway', strength: 2, road: 'trade', gift: 'Left the colonizers. Speaks with them, trust 2x' },
  carpenter: { name: 'Carpenter', strength: 2, road: 'siege', gift: 'Knows engines: they cost half' },
  smith: { name: 'Smith', strength: 3, road: 'siege', gift: 'Weapons add 3 strength, not 2. Ballistas hit 1.5x' },
  gunner: { name: 'Gunner', strength: 2, road: 'siege', gift: 'Every engine hits 1.3x' },
  lookout: { name: 'Lookout', strength: 2, gift: 'Sees 1 hex farther' },
  gardener: { name: 'Gardener', strength: 1, gift: 'Food places pay 2x' },
};

export type PlaceKind =
  | 'orchard' | 'thicket' | 'quarry' | 'vein' | 'den' | 'corpse' | 'ruins' | 'traders' | 'wreck' | 'hooks' | 'ledge' | 'traveler';

export const PLACES: Record<PlaceKind, { name: string; line: string; now?: Stock; daily?: Stock }> = {
  orchard: { name: 'Orchard', line: 'Fruit trees gone wild, and something nesting in them.', now: { food: 5 }, daily: { food: 1.5 } },
  thicket: { name: 'Thicket', line: 'Straight young trunks behind a wall of thorns.', now: { wood: 5 }, daily: { wood: 1.5 } },
  quarry: { name: 'Quarry', line: 'Loose stone, and burrows under it.', now: { stone: 5 }, daily: { stone: 1.5 } },
  vein: { name: 'Iron vein', line: 'A red streak down a split rock.', now: { iron: 4 }, daily: { iron: 1 } },
  den: { name: 'Den', line: 'A big one lives here. Beating it would teach us something.', now: { food: 3 } },
  corpse: { name: 'Dead giant', line: 'A hill with ribs. What killed it left silk all through it.', now: { silk: 4 } },
  ruins: { name: 'Ruins', line: 'Old walls, hung with old silk.', now: { silk: 3, stone: 2 } },
  traders: { name: 'Colonizers', line: 'Pale tents and a pen full of Spindlings, spinning.' },
  wreck: { name: 'Old engine', line: 'A bolt thrower, long rotted. The shape of it is all still there.', now: { iron: 2 } },
  hooks: { name: 'Climbers\u2019 cache', line: 'Rope and iron hooks, left by someone who meant to come back.' },
  ledge: { name: 'High ledge', line: 'You can see the whole valley from up here, and shoot down into it.' },
  traveler: { name: 'Traveler', line: 'A small fire, and one person beside it.' },
};

export interface Place {
  id: number;
  kind: PlaceKind;
  hex: number;
  danger: number;
  done: boolean;
  lost: boolean;
  person?: PersonId;
  wants?: Good[];
}

export type Work = 'weapon' | 'hooks' | 'ballista' | 'thrower' | 'snare' | 'rein' | 'signal';
export type Engine = 'ballista' | 'thrower' | 'snare';

export interface Log { day: number; text: string; tone?: 'good' | 'bad' }

export interface Game {
  seed: number;
  land: Land;
  places: Place[];
  day: number;
  giant: number;
  squad: number;
  seen: boolean[];
  stock: Record<Good, number>;
  people: PersonId[];
  /** Who is hurt, and the day they are back on their feet. */
  hurt: Partial<Record<PersonId, number>>;
  deck: PersonId[];
  /** Who can be asked to join now: two of four at the start, one of two later. */
  offer: { from: PersonId[]; take: number } | null;
  /** What happens on the way, in order, and the one waiting for an answer. */
  ahead: number[];
  meeting: number | null;
  weapons: number;
  lessons: number;
  blade: boolean;
  weakSpot: boolean;
  hooks: boolean;
  plans: boolean;
  ledge: boolean;
  engines: Engine[];
  trust: number;
  raided: boolean;
  rein: boolean;
  /** Deals left on this visit to the colonizers. */
  deals: number;
  trip: { route: number[]; place: number; act: 'go' | 'raid'; care?: boolean } | null;
  log: Log[];
  /** Things to float up over the map. */
  pops: { id: number; hex: number; text: string; bad?: boolean; burst?: boolean }[];
  popId: number;
  /** The fight going on at a place, if any. */
  skirmish: Skirmish | null;
  /** What kind of giant it is, what it has been shown not to be, and what naming it was worth. */
  nature: Nature;
  notNature: Nature[];
  prize: number;
  lostBet: boolean;
  /** A colonizer scout came to the signal fire, and the last day one did. */
  scout: boolean;
  signaled: number;
  final: Road | null;
  /** The giant is beside camp, so it has to be faced now. */
  arrived: boolean;
  end: { won: boolean; road: Road } | null;
}

export type Act =
  | { t: 'join'; who: PersonId[] }
  | { t: 'go'; place: number; act: 'go' | 'raid'; care?: boolean }
  | { t: 'walk'; hex: number }
  | { t: 'rest' }
  | { t: 'tick' }
  | { t: 'work'; work: Work }
  | { t: 'deal'; give: Good; get: 'trust' | 'silk' }
  | { t: 'blow'; blow: Blow }
  | { t: 'settle' }
  | { t: 'watch' }
  | { t: 'name'; nature: Nature }
  | { t: 'answer'; choice: number }
  | { t: 'face'; road: Road }
  | { t: 'end'; won: boolean }
  | { t: 'again' }
  | { t: 'test'; road: Road };

const has = (g: Game, p: PersonId) => g.people.includes(p);

export function newGame(seed: number): Game {
  const rng = createRng(seed * 104729 + 7);
  const land = makeLand(seed);
  const order = shuffled(rng, ROADS);
  const rank = (r: Road) => order.indexOf(r); // 0 easy, 1 fair, 2 hard
  const places: Place[] = [];
  const add = (kind: PlaceKind, from: number, to: number, danger: number, more: Partial<Place> = {}) => {
    const hex = findSpot(rng, land, [land.camp, ...places.map((p) => p.hex)], from, to);
    places.push({ id: places.length, kind, hex, danger: danger >= 5 ? Math.round(danger * 1.35) : danger, done: false, lost: false, ...more });
  };
  const all = shuffled(rng, Object.keys(PEOPLE) as PersonId[]);
  const ofRoad = (r: Road) => all.filter((p) => PEOPLE[p].road === r);
  const general = all.filter((p) => !PEOPLE[p].road);
  // The four at the start: one for each road and one other.
  const first = [ofRoad('fight')[0], ofRoad('trade')[0], ofRoad('siege')[0], general[0]];
  const rest = all.filter((p) => !first.includes(p));
  // The people out on the map lean toward the world's easy road.
  const helper = rest.find((p) => PEOPLE[p].road === order[0])!;
  const other = rest.find((p) => PEOPLE[p].road === order[1])!;
  const deck = shuffled(rng, rest.filter((p) => p !== helper && p !== other));

  add('orchard', 1, 2, 2);
  add('thicket', 1, 3, 3);
  add('quarry', 2, 3, 4);
  add('traveler', 2, 4, 0, { person: helper });
  add('traveler', 4, 6, 0, { person: other });
  add('vein', 3, 5, 6);
  add('orchard', 3, 5, 5);
  add('thicket', 4, 6, 6);
  add('den', 3, 5, 8);
  add('ruins', 4, 7, 7);
  const f = rank('fight');
  if (f < 2) add('den', 3, 6, 11);
  if (f === 0) add('hooks', 3, 5, 5);
  add('corpse', f === 0 ? 4 : 5, f === 0 ? 5 : 8, f === 0 ? 11 : 14);
  const t = rank('trade');
  const wants = () => shuffled(rng, ['food', 'wood', 'stone', 'iron'] as Good[]).slice(0, 2);
  add('traders', t === 0 ? 2 : t === 1 ? 4 : 6, t === 0 ? 4 : t === 1 ? 6 : 8, 13, { wants: wants() });
  if (t === 0) add('traders', 4, 7, 14, { wants: wants() });
  const s = rank('siege');
  if (s < 2) add('wreck', s === 0 ? 2 : 4, s === 0 ? 4 : 6, 4);
  if (s === 0) add('vein', 2, 4, 5);
  if (s < 2) add('quarry', 3, 6, 6);
  add('ledge', s === 0 ? 2 : 4, s === 0 ? 4 : 7, 6);

  // Each kind of valley has a few places of its own.
  const own: Record<string, () => void> = {
    forest: () => { add('thicket', 2, 4, 4); add('den', 3, 5, 7); },
    drowned: () => { add('orchard', 2, 4, 3); add('ruins', 2, 4, 5); },
    moor: () => { add('vein', 1, 3, 4); add('den', 2, 4, 6); },
    steps: () => { add('quarry', 2, 4, 3); add('ledge', 2, 4, 4); },
    bones: () => { add('corpse', 3, 4, 9); add('ruins', 3, 6, 5); },
  };
  own[valleyOf(seed)]();

  const g: Game = {
    seed, land, places, day: 1, giant: 0, squad: land.camp, seen: land.ground.map(() => false),
    stock: { food: 8, wood: 4, stone: 2, iron: 0, silk: 0 },
    people: [], hurt: {}, deck, offer: { from: first, take: 2 },
    ahead: [...shuffled(rng, MEETINGS.map((_, i) => i)).slice(0, 2), -1, ...shuffled(rng, MEETINGS.map((_, i) => i)).slice(2, 3)], meeting: null,
    weapons: 0, lessons: 0, blade: false, weakSpot: false, hooks: false, plans: false, ledge: false, engines: [],
    trust: t === 0 ? 1 : 0, raided: false, rein: false, deals: 0, trip: null, log: [], pops: [], popId: 1, skirmish: null,
    nature: pick(rng, NATURES), notNature: [], prize: 1, lostBet: false, scout: false, signaled: -9, final: null, arrived: false, end: null,
  };
  look(g);
  return g;
}

function look(g: Game) {
  const far = (has(g, 'lookout') ? 3 : 2) - (valleyOf(g.seed) === 'forest' ? 1 : 0);
  g.seen = g.seen.map((s, h) => s || dist(h, g.squad) <= far || dist(h, g.land.camp) <= 2);
}

export const isHurt = (g: Game, p: PersonId) => (g.hurt[p] ?? 0) > g.day;
export function strength(g: Game): number {
  const up = g.people.filter((p) => !isHurt(g, p));
  const own = up.reduce((n, p) => n + PEOPLE[p].strength + g.lessons, 0);
  const arms = g.weapons * (has(g, 'smith') ? 3 : 2) + (g.blade ? 4 : 0);
  return Math.floor((own + arms) * (g.stock.food <= 0 ? 0.5 : 1));
}
export const eaten = (g: Game) => g.people.reduce((n, p) => n + (p === 'brawler' ? 1 : 0.5), 0);
export function daily(g: Game): Record<Good, number> {
  const out: Record<Good, number> = { food: -eaten(g), wood: 0, stone: 0, iron: 0, silk: 0 };
  for (const p of g.places) if (p.done && !p.lost) for (const [k, n] of Object.entries(dailyOf(g, p))) out[k as Good] += n;
  return out;
}
export function dailyOf(g: Game, p: Place): Stock {
  const d = PLACES[p.kind].daily ?? {};
  if (d.wood && valleyOf(g.seed) === 'forest') return { wood: d.wood * 2 };
  return d.food && has(g, 'gardener') ? { food: d.food * 2 } : d;
}
export function nowOf(g: Game, p: Place): Stock {
  const n = { ...(PLACES[p.kind].now ?? {}) };
  if (p.kind === 'thicket' && valleyOf(g.seed) === 'forest') n.wood! *= 2;
  if (n.food && p.kind === 'orchard' && has(g, 'gardener')) n.food *= 2;
  if (n.silk && has(g, 'picker')) n.silk += 1;
  return n;
}
/** How a fight there is likely to go. */
/** This many times its danger, and what lives there runs. */
export const RUN_FROM = 2;
export const HURT_FROM = 0.65;
export type Odds = 'clean' | 'hurt' | 'no';
export const odds = (g: Game, danger: number): Odds =>
  danger === 0 || strength(g) >= danger ? 'clean' : strength(g) >= danger * HURT_FROM ? 'hurt' : 'no';

export const speed = (g: Game) => (valleyOf(g.seed) === 'steps' ? 3 : 2);
export const speaks = (g: Game) => has(g, 'picker') || has(g, 'runaway');
export const TRUST_NEEDED = 7;
export const DEAL = 3;

export const WORKS: Work[] = ['weapon', 'hooks', 'signal', 'rein', 'ballista', 'thrower', 'snare'];
export function costOf(g: Game, w: Work): Stock {
  const half = has(g, 'carpenter') || g.plans ? 1 : 2;
  switch (w) {
    case 'weapon': return { iron: 2 + Math.floor(g.weapons / 2), wood: 1 };
    case 'hooks': return { wood: 4, silk: 3 };
    case 'signal': return { wood: 3 };
    case 'rein': return { silk: 5 };
    case 'ballista': return { wood: 5 * half, iron: 2 * half };
    case 'thrower': return { wood: 4 * half, stone: 5 * half };
    case 'snare': return { wood: 2 * half, silk: 1 * half };
  }
}
export function blocked(g: Game, w: Work): string | null {
  if (w === 'hooks' && (g.hooks || has(g, 'climber'))) return 'You already have a way up';
  if (w === 'signal') {
    if (g.raided || !g.places.some((p) => p.kind === 'traders' && !p.lost)) return 'Nobody is left to answer it';
    if (g.scout && g.deals > 0) return 'Their scout is here, above';
    if (g.day - g.signaled < 3) return `Again on day ${g.signaled + 3}`;
    return null;
  }
  if (w === 'rein' && g.rein) return 'You have it';
  if (w === 'rein' && g.trust < TRUST_NEEDED) return `Needs trust ${TRUST_NEEDED}`;
  if (w !== 'weapon' && w !== 'hooks' && w !== 'rein' && g.engines.length >= 6) return 'No crew for more than 6';
  return null;
}
export const affords = (g: Game, c: Stock) => Object.entries(c).every(([k, n]) => g.stock[k as Good] >= n);

function pop(g: Game, hex: number, text: string, bad?: boolean) {
  g.pops = [...g.pops.slice(-7), { id: g.popId++, hex, text, bad }];
}
function gain(g: Game, s: Stock, hex: number) {
  for (const [k, n] of Object.entries(s)) g.stock[k as Good] += n;
  const text = Object.entries(s).map(([k, n]) => `+${n} ${k}`).join('  ');
  if (text) pop(g, hex, text);
}
const say = (g: Game, text: string, tone?: Log['tone']) => g.log.push({ day: g.day, text, tone });

export const giantHex = (g: Game) => g.land.path[Math.min(g.giant, g.land.path.length - 1)];
export const daysLeft = (g: Game) => g.land.path.length - 1 - g.giant;

function dayPasses(g: Game) {
  g.day++;
  if (valleyOf(g.seed) === 'bones' && g.day % 2 === 0) gain(g, { silk: 1 }, g.land.camp);
  const d = daily(g);
  for (const k of GOODS) g.stock[k] = Math.max(0, g.stock[k] + d[k]);
  if (g.stock.food === 0) say(g, 'No food. Everyone is at half strength.', 'bad');
  if (g.giant < g.land.path.length - 1) g.giant++;
  const h = giantHex(g);
  for (const p of g.places) {
    if (p.hex !== h || p.lost) continue;
    const held = p.done && PLACES[p.kind].daily;
    if (held || !p.done) {
      p.lost = true;
      if (g.seen[h] || held) {
        say(g, `The giant walked over the ${PLACES[p.kind].name.toLowerCase()}.`, 'bad');
        pop(g, h, 'Trampled', true);
      }
    }
  }
  if ((g.day === 6 || g.day === 12) && g.deck.length >= 2) g.offer = { from: g.deck.splice(0, 2), take: 1 };
  if (daysLeft(g) === 0) {
    g.arrived = true;
    g.trip = null;
  }
}

function hurtSomeone(g: Game, rng: Rng): PersonId | null {
  const up = g.people.filter((p) => !isHurt(g, p));
  if (!up.length) return null;
  const who = pick(rng, up);
  g.hurt[who] = g.day + 4;
  say(g, `The ${PEOPLE[who].name} is hurt, back in 4 days.`, 'bad');
  return who;
}

function reach(g: Game, p: Place, act: 'go' | 'raid', care = false) {
  const name = PLACES[p.kind].name;
  if (p.lost) return say(g, `The ${name.toLowerCase()} is gone, pressed flat into the mud.`, 'bad');
  if (p.kind === 'traders' && act === 'go') {
    if (g.raided) return;
    if (!p.done) {
      p.done = true;
      g.trust += 1;
      pop(g, p.hex, '+1 trust');
      say(g, 'The colonizers put down their spears and look at what you carry.');
      learn(g, 'They talk about the giant.');
    }
    g.deals = has(g, 'peddler') ? 3 : 2;
    return;
  }
  // Far weaker beasts simply run.
  if (p.danger && strength(g) < p.danger * RUN_FROM) {
    g.skirmish = startSkirmish(g, p.id, act, care);
    return;
  }
  if (p.danger) {
    g.pops = [...g.pops, { id: g.popId++, hex: p.hex, text: '', burst: true }];
    say(g, `What lived at the ${name.toLowerCase()} ran from you.`, 'good');
    if (valleyOf(g.seed) === 'moor') gain(g, { iron: 2 }, p.hex);
  }
  award(g, p);
}

const learn = (g: Game, from: string) => {
  const c = clue(g);
  if (c) say(g, `${from} ${c}`, 'good');
};

function award(g: Game, p: Place) {
  if (p.kind === 'traders') {
    g.raided = true;
    g.trust = 0;
    p.lost = true;
    gain(g, { silk: 6 }, p.hex);
    return say(g, 'You broke the pens open. The Spindlings scattered, and the threads on the giant went slack.');
  }
  p.done = true;
  gain(g, nowOf(g, p), p.hex);
  if (p.kind === 'den') {
    g.lessons++;
    pop(g, p.hex, 'Everyone +1 strength');
    say(g, 'Everyone learned from that. Each person is 1 stronger.', 'good');
  }
  if (p.kind === 'corpse') {
    g.blade = true;
    g.weakSpot = true;
    say(g, 'A blade cut from its rib, 4 strength. And now you know where a giant is soft.', 'good');
    learn(g, 'Bones tell you more.');
  }
  if (p.kind === 'hooks') { g.hooks = true; say(g, 'Hooks and rope. A way up a walking giant.', 'good'); }
  if (p.kind === 'wreck') { g.plans = true; say(g, 'You drew every joint of it. Engines now cost half.', 'good'); }
  if (p.kind === 'ledge') { g.ledge = true; say(g, 'A fine place to shoot from. Engines there hit 1.5x.', 'good'); }
  if (p.kind === 'traveler' && p.person) {
    g.people.push(p.person);
    pop(g, p.hex, `${PEOPLE[p.person].name} joins`);
    say(g, `The ${PEOPLE[p.person].name} joined you.`, 'good');
    learn(g, 'They have watched the giant.');
  }
}

export function step(old: Game, a: Act): Game {
  const g: Game = structuredClone(old);
  switch (a.t) {
    case 'join':
      if (!g.offer) return old;
      g.people.push(...a.who);
      for (const w of a.who) say(g, `The ${PEOPLE[w].name} joined you.`, 'good');
      g.offer = null;
      break;
    case 'go': {
      const p = g.places[a.place];
      g.deals = 0; g.scout = false;
      g.trip = { route: walk(g.squad, p.hex), place: a.place, act: a.act, care: a.care };
      break;
    }
    case 'walk':
      if (a.hex === g.squad) return old;
      g.deals = 0; g.scout = false;
      g.trip = { route: walk(g.squad, a.hex), place: -1, act: 'go' };
      break;
    case 'rest':
      g.deals = 0; g.scout = false;
      dayPasses(g);
      break;
    case 'tick': {
      if (!g.trip) return old;
      const trip = g.trip;
      for (let i = 0; i < speed(g) && trip.route.length; i++) {
        g.squad = trip.route.shift()!;
        if (valleyOf(g.seed) === 'drowned' && g.land.ground[g.squad] === 'water') gain(g, { food: 1 }, g.squad);
        look(g);
      }
      dayPasses(g);
      if (g.trip && !trip.route.length && trip.care && !g.arrived) dayPasses(g);
      if (g.trip && !trip.route.length) {
        g.trip = null;
        if (trip.place >= 0) reach(g, g.places[trip.place], trip.act, trip.care);
      }
      break;
    }
    case 'work': {
      const c = costOf(g, a.work);
      if (blocked(g, a.work) || !affords(g, c)) return old;
      for (const [k, n] of Object.entries(c)) g.stock[k as Good] -= n;
      if (a.work === 'weapon') g.weapons++;
      else if (a.work === 'hooks') g.hooks = true;
      else if (a.work === 'rein') g.rein = true;
      else if (a.work === 'signal') { g.scout = true; g.signaled = g.day; g.deals = 1; if (!g.trust) g.trust = 1; say(g, 'Smoke goes up. Before noon a colonizer scout stands at the edge of camp, looking at your stores.'); }
      else g.engines.push(a.work);
      break;
    }
    case 'deal': {
      if (g.deals <= 0 || g.stock[a.give] < DEAL) return old;
      g.stock[a.give] -= DEAL;
      g.deals--;
      if (a.get === 'trust') {
        const n = speaks(g) ? 2 : 1;
        g.trust += n;
        pop(g, g.squad, `+${n} trust`);
      } else gain(g, { silk: 2 + (has(g, 'picker') ? 1 : 0) }, g.squad);
      break;
    }
    case 'blow':
      exchange(g, a.blow, hurtSomeone);
      break;
    case 'settle': {
      const f = g.skirmish;
      if (!f?.over) return old;
      g.skirmish = null;
      const p = g.places[f.place];
      if (f.over === 'won') {
        say(g, `Won the fight at the ${PLACES[p.kind].name.toLowerCase()}.`, 'good');
        if (valleyOf(g.seed) === 'moor') gain(g, { iron: 2 }, p.hex);
        award(g, p);
      } else say(g, `Pulled back from the ${PLACES[p.kind].name.toLowerCase()}.`, 'bad');
      break;
    }
    case 'watch':
      if (!canWatch(g)) return old;
      learn(g, 'You lie in the grass and watch it go by.');
      dayPasses(g);
      break;
    case 'name':
      if (g.prize > 1 || g.lostBet || !possible(g).includes(a.nature)) return old;
      if (a.nature === g.nature) {
        g.prize = prizeNow(g);
        g.notNature = NATURES.filter((n) => n !== g.nature);
        pop(g, g.squad, `Named, ${g.prize}x`);
        say(g, `You were right about it. ${g.prize}x on the last day.`, 'good');
      } else {
        g.lostBet = true;
        g.notNature.push(a.nature);
        dayPasses(g);
        if (!g.arrived) dayPasses(g);
        pop(g, g.squad, 'Wrong, 2 days lost', true);
        say(g, 'You were wrong about it. Two days gone, and the bet with them.', 'bad');
      }
      break;
    case 'answer': {
      if (g.meeting === null) return old;
      const m = meetingOf(g.meeting);
      const c = m.choices[a.choice];
      if ((c.who && !whoCan(g, c)) || (c.pay && !affords(g, c.pay))) return old;
      for (const [k, n] of Object.entries(c.pay ?? {})) g.stock[k as Good] -= n;
      c.run(g);
      say(g, `${m.title}. ${c.gives.join(', ')}.`);
      pop(g, g.squad, c.gives[0]);
      g.meeting = null;
      break;
    }
    case 'face':
      g.final = a.road;
      break;
    case 'end':
      g.end = { won: a.won, road: g.final! };
      g.final = null;
      break;
    case 'again':
      g.final = g.end!.road;
      g.end = null;
      break;
    case 'test':
      // A shortcut for trying a finale: a kit about as good as an ordinary game brings.
      for (const p of a.road === 'fight' ? ['climber', 'brawler'] : a.road === 'trade' ? ['runaway', 'peddler'] : ['carpenter', 'gunner']) if (g.people.length < 6 && !has(g, p as PersonId)) g.people.push(p as PersonId);
      if (g.people.length < 5 && !has(g, 'lookout')) g.people.push('lookout');
      g.offer = null;
      g.meeting = null;
      g.skirmish = null;
      g.weapons = Math.max(g.weapons, 4);
      g.lessons = Math.max(g.lessons, 3);
      if (a.road === 'fight') g.weakSpot = true;
      if (a.road === 'trade') { g.rein = true; g.trust = Math.max(g.trust, TRUST_NEEDED + 2); }
      if (a.road === 'siege') { g.ledge = true; if (g.engines.length < 5) g.engines = ['ballista', 'ballista', 'ballista', 'thrower', 'snare']; }
      g.final = a.road;
      break;
  }
  // A meeting waits until the squad stands still and nobody else is asking for something.
  if (!g.trip && !g.skirmish && !g.offer && !g.arrived && !g.final && !g.end && g.meeting === null && g.ahead.length && g.day >= 3 + (4 - g.ahead.length) * 4 && g.deals <= 0) {
    g.meeting = g.ahead.shift()!;
  }
  return g;
}

export const canFace = (g: Game, r: Road): boolean => (r === 'fight' ? true : r === 'trade' ? g.rein : g.engines.filter((e) => e !== 'snare').length >= 2);

/** What one road lends another, so a mixed camp is a plan too. */
export function lends(g: Game, r: Road): { label: string; value: string }[] {
  const guns = g.engines.filter((e) => e !== 'snare').length;
  const snares = g.engines.length - guns;
  const out: { label: string; value: string }[] = [];
  if (g.prize > 1) out.push(r === 'trade' ? { label: 'Named its nature', value: `Calm needed, ${g.prize}x less` } : { label: 'Named its nature', value: `Damage ${g.prize}x` });
  if (r === 'fight') {
    if (guns) out.push({ label: 'Engines fire first', value: `-${guns * GUN_OPENS} harness` });
    if (snares) out.push({ label: 'Snares', value: `Still for ${snares} more turns` });
    if (g.rein) out.push({ label: 'Silk rein as a rope', value: '+2 hearts' });
  }
  if (r === 'trade') {
    if (snares) out.push({ label: 'Snares, unpicked', value: `+${snares} strands` });
    if (g.weakSpot) out.push({ label: 'Knowing where it hurts', value: '1 less calm needed' });
  }
  if (r === 'siege') {
    if (g.weakSpot || has(g, 'hunter')) out.push({ label: 'Aiming at the weak spot', value: '1.3x' });
    if (g.trust >= TRUST_NEEDED) out.push({ label: 'The colonizers loosen its harness', value: 'Weaker' });
  }
  if (g.raided && r !== 'trade') out.push({ label: 'Their pens are broken', value: 'Weaker harness' });
  return out;
}
export const GUN_OPENS = 50;

/** What each road still needs, as filled bars. */
/** Strong enough for the climb to go well. */
const STRONG = 42;
export interface Need { label: string; have: number; need: number; note?: string }
export function needs(g: Game, r: Road): Need[] {
  if (r === 'fight') return [
    { label: 'Strength', have: strength(g), need: STRONG },
    { label: 'A way up', have: g.hooks || has(g, 'climber') ? 1 : 0, need: 1 },
    { label: 'Weak spot', have: g.weakSpot || has(g, 'hunter') ? 1 : 0, need: 1 },
  ];
  if (r === 'trade') return [
    { label: 'Trust', have: g.trust, need: TRUST_NEEDED },
    { label: 'Silk rein', have: g.rein ? 1 : 0, need: 1 },
    { label: 'Speaks with them', have: speaks(g) ? 1 : 0, need: 1 },
  ];
  return [
    { label: 'Engines', have: g.engines.length, need: 5 },
    { label: 'Know-how', have: g.plans || has(g, 'carpenter') ? 1 : 0, need: 1 },
    { label: 'High ledge', have: g.ledge ? 1 : 0, need: 1 },
  ];
}

/** What the camp has heard, so that a road can be judged before its places are found. */
export function rumors(g: Game): Record<Road, string> {
  const find = (k: PlaceKind) => g.places.find((p) => p.kind === k && !p.lost);
  const way = (k: PlaceKind) => {
    const p = find(k);
    return p ? `${dist(p.hex, g.land.camp) <= 4 ? 'Not far' : 'A long way'} ${compass(g.land.camp, p.hex)}` : '';
  };
  const wreck = find('wreck');
  const ledge = find('ledge');
  return {
    fight: find('corpse') ? `${way('corpse')}: a hill shaped like a body.` : 'Nothing left to learn from the dead.',
    trade: g.raided ? 'They will never deal with you again.' : find('traders') ? `${way('traders')}: smoke from pale tents.` : 'Their tents are trampled.',
    siege: wreck ? `${way('wreck')}: a ruined bolt thrower.` : ledge ? `${way('ledge')}: a high ledge. Nobody has seen an engine here.` : 'Nobody has seen an engine here.',
  };
}
export const tripDays = (g: Game, p: Place) => daysTo(g.squad, p.hex, speed(g));

// ---------------------------------------------------------------- What the end changes for chapter two

export function chapterTwo(g: Game, road: Road): { good: string[]; bad: string[] } {
  const held = g.places.filter((p) => p.done && !p.lost && PLACES[p.kind].daily).length;
  const good: string[] = [];
  const bad: string[] = [];
  if (road === 'fight') {
    good.push('A fresh giant to harvest, right by camp');
    bad.push('Other giants smell the blood and come sooner');
  }
  if (road === 'trade') {
    good.push('A living giant walks for you');
    bad.push('The colonizers know the rein, and can pull it too');
  }
  if (road === 'siege') {
    good.push(`${g.engines.length} engines ready for the next one`);
    bad.push('The colonizers saw them, and are building their own');
  }
  if (g.raided) { good.push('Freed Spindlings may find you'); bad.push('The colonizers want you dead'); }
  if (held >= 4) good.push(`${held} places still paying`);
  else bad.push(held ? `Only ${held} ${held === 1 ? 'place' : 'places'} still paying` : 'No places still paying');
  if (g.people.length >= 6) good.push(`${g.people.length} people`);
  return { good, bad };
}
