// C: a corpse somebody already lives in. Rules only. One squad token, one step a turn, everyone else steps after you.
// Three ways to the same prize: trade for it, slip in unseen, or fight. They run on one map and mix freely.
import { GOODS, GOOD_LIST, worth, type Good, type Stock } from './goods';
import { DIRS, add, clamp, dist, flood, key, makeRng, same, toXY, wayTo, type Hex } from './lib';

export const CAMP = {
  sight: 5,
  near: 45,
  far: 26,
  calm: 7,
  alarmAt: 100,
  lose: 9,
  breakNoise: 55,
  body: 40,
  corpse: 100,
  cageWork: 3,
  smoke: 5,
  throw: 6,
  passPrice: 16,
  cagePrice: 38,
  standPrice: 2,
  guard: 7,
  captain: 15,
  /** Guards who come running at the first alarm. */
  more: 1,
  sweep: 2,
  dart: 3,
  dartRange: 4,
} as const;

// '#' growth, '.' camp anyone may walk, ',' shut to visitors, 'm' moss (camp), 'n' moss (shut), 'D' curtain, 'L' locked gate, 'S' silk works
type Spot = readonly [col: number, row: number];
interface Layout {
  name: string;
  /** Rows 0 to 17. The grass outside is the same for all. */
  map: string[];
  /** Guard rounds: the plaza, the two back rooms and the works. */
  rounds: [Spot[], Spot[], Spot[], Spot[]];
  sergeant: Spot;
  captain: Spot;
  /** Where the captain sits on a silk day. */
  byFire: Spot;
  trader: Spot;
  cook: Spot;
  hands: [Spot[], Spot[]];
  crates: Spot[];
  /** The giant's ribs, as drawn: row, how far from the middle they start, how far they reach. */
  ribs: [row: number, from: number, reach: number][];
}
const OUTSIDE = [
  '##mm.....mm##',
  '#m.........m#',
  '#...m...m...#',
  '#...........#',
];
export const LAYOUTS: Layout[] = [
  {
    name: 'The long throat',
    map: [
      '#############',
      '####SSSSS####',
      '###SSSHSSS###',
      '###SNSSSNS###',
      '###SSSSSSS###',
      '###D##L##D###',
      '#,,,#...#,,,#',
      '#,n,#.m.#,n,#',
      '#,,,#...#,,,#',
      '#n,,D...D,,n#',
      '#,,,#m..#,,,#',
      '#####...#####',
      '###.......###',
      '##m........##',
      '##.........##',
      '##m.......m##',
      '####.....####',
      '#####...#####',
    ],
    rounds: [[[6, 6], [6, 12], [9, 13], [3, 13], [6, 12]], [[2, 6], [2, 10]], [[9, 7], [9, 10], [11, 9]], [[4, 1], [4, 4], [8, 4], [8, 1]]],
    sergeant: [11, 6], captain: [6, 3], byFire: [8, 13], trader: [3, 14], cook: [9, 15],
    hands: [[[7, 9]], [[5, 14], [5, 12]]],
    crates: [[1, 7], [3, 10], [1, 10], [11, 10]],
    ribs: [[6.4, 74, 21], [8.4, 74, 21], [10.4, 74, 21], [13, 212, 46], [15, 212, 46]],
  },
  {
    name: 'The ring of ribs',
    map: [
      '#############',
      '##,,,,,,,,,##',
      '#,,n,,,,,n,,#',
      '#,,#######,,#',
      '#,##SSSSS##,#',
      '#,#SSSHSSS#,#',
      '#,DSNSSSNSD,#',
      '#n#SSSSSSS#n#',
      '#,##SSSSS##,#',
      '#,,###L###,,#',
      '#D##.....##D#',
      '##.........##',
      '#.m.......m.#',
      '#...........#',
      '#...m...m...#',
      '##.........##',
      '####.....####',
      '#####...#####',
    ],
    rounds: [[[6, 10], [6, 14], [10, 13], [2, 13]], [[1, 8], [1, 2], [6, 1], [1, 2]], [[11, 8], [11, 2], [7, 1], [11, 2]], [[4, 5], [4, 8], [8, 8], [8, 5]]],
    sergeant: [10, 2], captain: [6, 6], byFire: [8, 13], trader: [3, 13], cook: [9, 14],
    hands: [[[3, 11]], [[8, 11], [6, 12]]],
    crates: [[2, 2], [9, 1], [2, 9], [10, 9]],
    ribs: [[4.6, 176, 20], [6.6, 180, 20], [8.6, 176, 20], [16.4, 130, 50]],
  },
  {
    name: 'The crooked spine',
    map: [
      '#############',
      '##SSSS###,,,#',
      '#SSSSSS#,,n,#',
      '#SNHSSSD,,,,#',
      '#SSSSSS#,n,,#',
      '##SSSNS##,,##',
      '###SSS###D###',
      '####L###...##',
      '##.......m..#',
      '#...........#',
      '#.m......####',
      '#......##,,,#',
      '#....m.D,,,,#',
      '##.....#,n,,#',
      '##......#,,,#',
      '###m....#####',
      '####.....####',
      '#####...#####',
    ],
    rounds: [[[4, 8], [9, 8], [5, 12], [2, 9]], [[9, 11], [10, 13]], [[10, 4], [8, 2]], [[2, 2], [5, 2], [4, 5]]],
    sergeant: [11, 2], captain: [3, 4], byFire: [6, 9], trader: [2, 11], cook: [10, 9],
    hands: [[[5, 10]], [[4, 14], [4, 11]]],
    crates: [[11, 11], [11, 13], [11, 4], [9, 1]],
    ribs: [[16.4, 130, 50]],
  },
];
export type Ground = 'wall' | 'camp' | 'shut' | 'works' | 'curtain' | 'gate' | 'cage';
export interface Tile {
  h: Hex;
  g: Ground;
  moss: boolean;
  out: boolean;
}
const hexOf = (col: number, row: number): Hex => ({ q: col, r: row - Math.floor(col / 2) });

export type Role = 'scout' | 'speaker' | 'fighter';
export const ROLES: Record<Role, { name: string; line: string; hit: number; hp: number }> = {
  scout: { name: 'Scout', line: 'Guards grow suspicious at 0.5x. Knocks out from behind. In a fight, darts foes 4 hexes away.', hit: 2, hp: 7 },
  speaker: { name: 'Speaker', line: 'Your goods count 1.5x in a trade. Can smooth things over.', hit: 1, hp: 7 },
  fighter: { name: 'Fighter', line: 'Hits for 3, and everyone else beside you for 2. Breaks gates.', hit: 3, hp: 13 },
};
export interface Mate {
  name: string;
  role: Role;
  hp: number;
}
export type Kind = 'guard' | 'captain' | 'sergeant' | 'cook' | 'trader' | 'hand';
export interface Npc {
  id: number;
  name: string;
  kind: Kind;
  h: Hex;
  face: number;
  route: Hex[];
  leg: number;
  wait: number;
  hp: number;
  max: number;
  state: 'up' | 'asleep' | 'down' | 'gone';
  /** What this guard would take to look away, or null when they can't be bought. */
  price: number | null;
  bribed: boolean;
  go: Hex | null;
  /** A body somebody has already raised a cry over. */
  found?: boolean;
}
export type Mood = 'feast' | 'edge' | 'strike' | 'debt' | 'silk';
/** What is going on in this camp. Each one makes a different way in easier. */
export const MOODS: Record<Mood, { name: string; line: string }> = {
  feast: { name: 'Feast night', line: 'Two of the guards are sleeping it off.' },
  edge: { name: 'On edge', line: 'They fear a raid: guards grow suspicious at 1.5x, but the captain would sell the Spindlings for 10 less.' },
  strike: { name: 'Unpaid hands', line: 'The silk hands have had enough. They join you without any standing, and bring 1 damage each.' },
  debt: { name: 'In debt', line: 'Every guard here can be bought.' },
  silk: { name: 'Silk day', line: 'The captain is out counting silk by the fire, and left the works to one guard.' },
};
export interface Colony {
  layout: number;
  mood: Mood;
  seed: number;
  turn: number;
  tiles: Record<string, Tile>;
  me: Hex;
  lead: number;
  team: Mate[];
  hands: number;
  goods: Stock;
  items: { pass: boolean; key: boolean; powder: number; smoke: number; stones: number; cap: boolean };
  /** Turns of smoke still in the air. */
  haze: number;
  npcs: Npc[];
  crates: Record<string, Stock>;
  cap: Hex | null;
  /** The good the trader pays double for. */
  craves: Good;
  suspicion: number;
  alarm: boolean;
  unseen: number;
  last: Hex;
  standing: number;
  gateOpen: boolean;
  cage: number;
  /** none, following you out in secret, or bought fair. */
  spin: 'none' | 'stolen' | 'bought';
  stats: { downed: number; killed: number; alarms: number; bribes: number; looted: number };
  errand: 'none' | 'asked' | 'done';
  log: string[];
  over: null | { won: boolean; how: 'trade' | 'sneak' | 'fight' | 'mixed' };
}

export function colonyStart(seed: number): Colony {
  const rng = makeRng(seed);
  const flip = rng() < 0.5;
  const lay = LAYOUTS[rng.int(0, LAYOUTS.length - 1)]!;
  const at = (col: number, row: number) => hexOf(flip ? 12 - col : col, row);
  const tiles: Colony['tiles'] = {};
  const spot = (p: Spot) => at(p[0], p[1]);
  const way = (l: Spot[]) => l.map(spot);
  [...lay.map, ...OUTSIDE].forEach((line, row) => {
    [...line].forEach((ch, col) => {
      const h = at(col, row);
      const g: Ground = ch === '#' ? 'wall' : ch === 'D' ? 'curtain' : ch === 'L' ? 'gate' : ch === 'H' ? 'cage' : ch === 'S' || ch === 'N' ? 'works' : ch === ',' || ch === 'n' ? 'shut' : 'camp';
      tiles[key(h)] = { h, g, moss: 'mnN'.includes(ch), out: row >= 18 };
    });
  });
  const names = rng.shuffle(['Vorn', 'Kett', 'Ulla', 'Brask', 'Dov', 'Sanna', 'Gorrel', 'Tace', 'Mirre']);
  const npcs: Npc[] = [];
  const put = (kind: Kind, name: string, route: Hex[], face: number, hp: number, more: Partial<Npc> = {}) =>
    npcs.push({ id: npcs.length, name, kind, h: route[0]!, face, route, leg: 0, wait: 0, hp, max: hp, state: 'up', price: null, bribed: false, go: null, ...more });
  const greedy = () => (rng() < 0.6 ? rng.int(6, 11) : null);
  put('guard', names[0]!, way(lay.rounds[0]), 3, CAMP.guard, { price: greedy() });
  put('guard', names[1]!, way(lay.rounds[1]), 3, CAMP.guard, { price: greedy() });
  put('guard', names[2]!, rng() < 0.5 ? way(lay.rounds[3]) : way(lay.rounds[3]).reverse(), 3, CAMP.guard, { price: greedy() });
  put('guard', names[3]!, way(lay.rounds[2]), 3, CAMP.guard, { price: greedy() });
  put('guard', names[4]!, [at(6, 17)], 3, CAMP.guard, { price: rng.int(5, 8) });
  put('sergeant', `Sergeant ${names[5]!}`, [spot(lay.sergeant)], 3, CAMP.guard + 2, { state: 'asleep' });
  put('captain', 'Captain Vell', [spot(lay.captain)], 3, CAMP.captain);
  put('trader', 'Oda, who trades', [spot(lay.trader)], 1, 1);
  put('cook', 'Bram, the cook', [spot(lay.cook)], 4, 1);
  put('hand', `${names[6]!}, a silk hand`, way(lay.hands[0]), 4, 1);
  put('hand', `${names[7]!}, a silk hand`, way(lay.hands[1]), 3, 1);

  const loot = rng.shuffle([{ quill: 4 }, { pearl: 2 }, { silk: 3, food: 2 }, { resin: 4 }] as Stock[]);
  const crates: Colony['crates'] = {};
  way(lay.crates).forEach((h, i) => (crates[key(h)] = loot[i]!));
  const me = at(6, 20);
  const mood = rng.pick(Object.keys(MOODS) as Mood[]);
  if (mood === 'feast') for (const i of [1, 3]) npcs[i]!.state = 'asleep';
  if (mood === 'debt') for (const n of npcs) if (n.kind === 'guard') n.price ??= rng.int(5, 9);
  if (mood === 'silk') {
    const c = npcs.find((n) => n.kind === 'captain')!;
    c.h = spot(lay.byFire);
    c.route = [c.h];
  }
  return {
    layout: LAYOUTS.indexOf(lay), mood, seed, turn: 0, tiles, me, lead: 0, hands: 0, haze: 0, npcs, crates, last: me,
    team: rng.shuffle([
      { name: 'Wren', role: 'scout', hp: ROLES.scout.hp },
      { name: 'Tobin', role: 'speaker', hp: ROLES.speaker.hp },
      { name: 'Marl', role: 'fighter', hp: ROLES.fighter.hp },
    ] as Mate[]).sort((a, b) => (a.role === 'speaker' ? -1 : b.role === 'speaker' ? 1 : 0)),
    goods: { food: 8, bone: rng.int(3, 5), hide: rng.int(3, 5), resin: rng.int(1, 3) },
    items: { pass: false, key: false, powder: 0, smoke: 0, stones: 4, cap: false },
    cap: rng.pick([at(1, 19), at(11, 19), at(3, 18), at(9, 18)]),
    craves: rng.pick(['bone', 'hide', 'quill', 'resin', 'pearl'] as Good[]),
    suspicion: 0, alarm: false, unseen: 0, standing: 0, gateOpen: false, cage: CAMP.cageWork, spin: 'none', errand: 'none',
    stats: { downed: 0, killed: 0, alarms: 0, bribes: 0, looted: 0 },
    log: ['The Red Wagon people have moved into this old giant. Somewhere inside, they keep the Spindlings.', `${MOODS[mood].name}. ${MOODS[mood].line}`].reverse(),
    over: null,
  };
}

export const tile = (g: Colony, h: Hex): Tile | undefined => g.tiles[key(h)];
export const lead = (g: Colony) => g.team[g.lead]!;
const isGuard = (n: Npc) => n.kind === 'guard' || n.kind === 'sergeant' || n.kind === 'captain';
export const up = (n: Npc) => n.state === 'up';
const body = (n: Npc) => n.state === 'down' || n.state === 'gone';
export const npcAt = (g: Colony, h: Hex) => g.npcs.find((n) => !body(n) && same(n.h, h));
export function open(g: Colony, h: Hex, who: 'me' | 'them'): boolean {
  const t = tile(g, h);
  if (!t || t.g === 'wall' || t.g === 'cage') return false;
  return t.g !== 'gate' || g.gateOpen || who === 'them';
}
const clear = (g: Colony, h: Hex) => {
  const t = tile(g, h);
  return !!t && t.g !== 'wall' && t.g !== 'curtain' && !(t.g === 'gate' && !g.gateOpen);
};
function sightLine(g: Colony, a: Hex, b: Hex): boolean {
  const n = dist(a, b);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const q = a.q + (b.q - a.q) * t + 1e-4;
    const r = a.r + (b.r - a.r) * t + 2e-4;
    let rq = Math.round(q);
    let rr = Math.round(r);
    const rs = Math.round(-q - r);
    const dq = Math.abs(rq - q);
    const dr = Math.abs(rr - r);
    if (dq > dr && dq > Math.abs(rs + q + r)) rq = -rr - rs;
    else if (dr > Math.abs(rs + q + r)) rr = -rq - rs;
    if (!clear(g, { q: rq, r: rr })) return false;
  }
  return true;
}
/** Can this guard see that hex, not counting moss or who stands there. */
export function looksAt(g: Colony, n: Npc, h: Hex): boolean {
  if (!up(n)) return false;
  const d = dist(n.h, h);
  if (d === 0) return true;
  if (d > (g.haze ? 1 : CAMP.sight)) return false;
  const a = toXY(n.h);
  const b = toXY(h);
  const f = toXY(DIRS[n.face]!);
  const cos = ((b.x - a.x) * f.x + (b.y - a.y) * f.y) / (Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(f.x, f.y));
  return cos > (d === 1 ? 0.3 : 0.55) && sightLine(g, n.h, h);
}
export const hidden = (g: Colony) => !!tile(g, g.me)?.moss;
export function seesMe(g: Colony, n: Npc): boolean {
  if (!isGuard(n) || (n.bribed && !g.alarm)) return false;
  return looksAt(g, n, g.me) && (!hidden(g) || dist(n.h, g.me) <= 1);
}
/** Is the squad somewhere, or doing something, it has no leave for? */
export function shady(g: Colony, h: Hex = g.me): boolean {
  if (g.spin === 'stolen') return true;
  const t = tile(g, h)!;
  if (t.g === 'shut' || t.g === 'curtain') return true;
  return (t.g === 'works' || t.g === 'gate') && !g.items.pass && g.spin !== 'bought';
}
export const barter = (g: Colony, s: Stock, craving = true) =>
  Math.floor(GOOD_LIST.reduce((n, k) => n + (s[k] ?? 0) * GOODS[k].value * (craving && k === g.craves ? 2 : 1), 0) * (lead(g).role === 'speaker' ? 1.5 : 1));
export const cagePrice = (g: Colony) => Math.max(16, CAMP.cagePrice - g.standing * CAMP.standPrice - (g.mood === 'edge' ? 10 : 0));
export const hitPower = (g: Colony) => ROLES[lead(g).role].hit + g.team.filter((m, i) => m.hp > 0 && i !== g.lead).length + g.hands;

const say = (g: Colony, text: string) => {
  g.log.unshift(text);
  if (g.log.length > 8) g.log.length = 8;
};
const faceTo = (a: Hex, b: Hex) => {
  const p = toXY(a);
  const q = toXY(b);
  let best = 0;
  let top = -9;
  DIRS.forEach((d, i) => {
    const v = toXY(d);
    const c = (v.x * (q.x - p.x) + v.y * (q.y - p.y)) / Math.hypot(v.x, v.y);
    if (c > top) {
      top = c;
      best = i;
    }
  });
  return best;
};
function walk(g: Colony, n: Npc, to: Hex, near = 0): boolean {
  if (dist(n.h, to) <= near) return true;
  const seen = flood(n.h, 40, (h) => same(h, to) || (open(g, h, 'them') && !same(h, g.me) && !g.npcs.some((o) => o !== n && !body(o) && !up(o) && same(o.h, h))));
  const next = wayTo(seen, to)[1];
  if (!next) return true;
  n.face = faceTo(n.h, next);
  if (same(next, g.me) || g.npcs.some((o) => o !== n && !body(o) && same(o.h, next))) {
    // Two people meeting in a passage trade places instead of blocking each other for good.
    const o = g.npcs.find((x) => x !== n && up(x) && same(x.h, next));
    if (o && !same(next, g.me) && g.turn % 2) [o.h, n.h] = [n.h, o.h];
    return false;
  }
  n.h = next;
  return same(n.h, to);
}
function raise(g: Colony, why: string) {
  if (g.alarm) return;
  g.alarm = true;
  g.unseen = 0;
  g.last = g.me;
  g.suspicion = CAMP.alarmAt;
  g.stats.alarms++;
  g.standing = 0;
  say(g, `Alarm! ${why}`);
  for (const n of g.npcs) if (n.kind === 'sergeant' && n.state === 'asleep') n.state = 'up';
  if (g.stats.alarms > 1) return;
  const beds = Object.values(g.tiles).filter((t) => t.g === 'shut' && !npcAt(g, t.h) && dist(t.h, g.me) > 4).sort((a, b) => b.h.r - a.h.r);
  for (let i = 0; i < CAMP.more && beds[i * 5]; i++) {
    const h = beds[i * 5]!.h;
    g.npcs.push({ id: g.npcs.length, name: ['Hask', 'Yorra'][i]!, kind: 'guard', h, face: 3, route: [h], leg: 0, wait: 0, hp: CAMP.guard, max: CAMP.guard, state: 'up', price: null, bribed: false, go: null });
  }
}
function hurt(g: Colony, by: Npc) {
  const m = lead(g);
  const n = by.kind === 'captain' ? 3 : 2;
  m.hp -= n;
  if (m.hp > 0) return say(g, `${by.name} hits ${m.name} for ${n}.`);
  m.hp = 0;
  say(g, `${m.name} goes down.`);
  const next = g.team.findIndex((x) => x.hp > 0);
  if (next < 0) g.over = { won: false, how: 'fight' };
  else g.lead = next;
}
function noise(g: Colony, amount: number, why: string) {
  g.suspicion = clamp(g.suspicion + amount, 0, CAMP.alarmAt);
  if (g.suspicion >= CAMP.alarmAt) raise(g, why);
}

/** Everyone else's step, then who saw what. */
function pass(g: Colony) {
  g.turn++;
  for (const n of g.npcs) {
    if (!up(n) || g.over) continue;
    if (g.alarm && isGuard(n) && !(n.bribed && !looksAt(g, n, g.me))) {
      if (dist(n.h, g.me) === 1) {
        n.face = faceTo(n.h, g.me);
        hurt(g, n);
      } else walk(g, n, g.last, seesMe(g, n) ? 1 : 0);
      if (seesMe(g, n)) g.last = g.me;
      continue;
    }
    if (g.alarm) continue;
    if (n.go) {
      if (walk(g, n, n.go, 1)) {
        n.face = faceTo(n.h, n.go);
        n.wait++;
        if (n.wait > 3) {
          n.go = null;
          n.wait = 0;
        }
      }
      continue;
    }
    if (n.route.length > 1) {
      if (n.wait > 0) {
        n.wait--;
        if (n.wait === 0) n.face = (n.face + 5) % 6;
      } else if (walk(g, n, n.route[n.leg]!)) {
        n.leg = (n.leg + 1) % n.route.length;
        n.wait = 2;
      }
    } else if (!same(n.h, n.route[0]!)) walk(g, n, n.route[0]!);
    else if (isGuard(n)) n.face = n.kind === 'captain' ? [3, 3, 3, 2, 3, 3, 3, 4][g.turn % 8]! : [3, 3, 3, 3, 4, 3, 3, 2][g.turn % 8]!;
  }
  if (g.haze) g.haze--;
  if (g.over) return;

  for (const n of g.npcs) {
    if (!up(n) || !isGuard(n) || n.bribed) continue;
    const found = g.npcs.find((b) => body(b) && !b.found && b.h.q !== 99 && dist(n.h, b.h) <= 4 && looksAt(g, n, b.h) && !(tile(g, b.h)?.moss && dist(n.h, b.h) > 1));
    if (found) {
      const dead = found.state === 'gone';
      if (dead) found.found = true;
      else {
        found.state = 'up';
        found.hp = found.max;
      }
      say(g, dead ? `${n.name} finds ${found.name}, dead.` : `${n.name} finds ${found.name} and shakes them awake.`);
      noise(g, dead ? CAMP.corpse : CAMP.body, 'They know somebody is here.');
    }
  }
  const eyes = g.npcs.filter((n) => seesMe(g, n));
  if (g.alarm) {
    g.unseen = eyes.length ? 0 : g.unseen + 1;
    if (!g.npcs.some((n) => isGuard(n) && up(n)) || g.unseen >= CAMP.lose) {
      g.alarm = false;
      g.suspicion = 50;
      say(g, 'They have lost you. For now.');
    }
    return;
  }
  if (shady(g) && eyes.length) {
    const worst = Math.max(...eyes.map((n) => (dist(n.h, g.me) <= 2 ? CAMP.near : CAMP.far)));
    const k = (lead(g).role === 'scout' ? 0.5 : 1) * (g.mood === 'edge' ? 1.5 : 1);
    g.suspicion += Math.round(worst * k);
    say(g, `${eyes[0]!.name}: "You there! What are you doing?"`);
    if (g.suspicion >= CAMP.alarmAt) raise(g, `${eyes[0]!.name} has seen enough.`);
  } else g.suspicion = Math.max(0, g.suspicion - CAMP.calm);
}
const act = (was: Colony, f: (g: Colony) => boolean | void): Colony => {
  if (was.over) return was;
  const g = structuredClone(was);
  if (f(g) !== false) pass(g);
  return g;
};
const free = (was: Colony, f: (g: Colony) => void): Colony => {
  const g = structuredClone(was);
  f(g);
  return g;
};

export const wait = (g: Colony) => act(g, () => {});
export const swap = (g: Colony, i: number) => free(g, (x) => {
  if (x.team[i]!.hp > 0) x.lead = i;
});
export function wayFor(g: Colony, to: Hex): Hex[] {
  const seen = flood(g.me, 60, (h) => open(g, h, 'me') && !npcAt(g, h));
  if (seen.has(key(to))) return wayTo(seen, to).slice(1);
  // Something you can't stand on, like a person or the cage: walk up to it.
  const beside = DIRS.map((d) => add(to, d)).filter((h) => seen.has(key(h))).sort((a, b) => seen.get(key(a))!.d - seen.get(key(b))!.d)[0];
  return beside ? wayTo(seen, beside).slice(1) : [];
}
export const step = (was: Colony, to: Hex) =>
  act(was, (g) => {
    if (dist(g.me, to) !== 1 || !open(g, to, 'me') || npcAt(g, to)) return false;
    g.me = to;
    if (g.cap && same(g.cap, to)) {
      g.cap = null;
      g.items.cap = true;
      say(g, 'You pick a glowing cap.');
    }
    const c = g.crates[key(to)];
    if (c) {
      for (const k of GOOD_LIST) if (c[k]) g.goods[k] = (g.goods[k] ?? 0) + c[k]!;
      g.stats.looted += worth(c);
      delete g.crates[key(to)];
      say(g, `You empty a crate: ${GOOD_LIST.filter((k) => c[k]).map((k) => `${c[k]} ${GOODS[k].name.toLowerCase()}`).join(', ')}.`);
    }
    if (g.spin !== 'none' && tile(g, to)!.out) {
      const s = g.stats;
      const how = g.spin === 'bought' ? 'trade' : s.alarms || s.killed ? (g.items.pass || s.bribes ? 'mixed' : 'fight') : s.bribes || g.items.pass ? 'mixed' : 'sneak';
      g.over = { won: true, how };
    }
  });

/** From behind or while they sleep, and before any alarm. */
export function canKnock(g: Colony, n: Npc): string | null {
  if (g.alarm) return 'They are on their guard';
  if (lead(g).role === 'speaker') return 'Needs the scout or the fighter in front';
  if (n.kind === 'captain') return 'The captain is too wary';
  if (n.state === 'up' && looksAt(g, n, g.me)) return 'Only from behind';
  return null;
}
export const knock = (was: Colony, id: number) =>
  act(was, (g) => {
    const n = g.npcs[id]!;
    n.state = 'down';
    g.stats.downed++;
    say(g, `${lead(g).name} puts ${n.name} to sleep without a sound.`);
    if (n.kind === 'sergeant') takeKey(g);
    // Anybody watching sees it happen.
    if (g.npcs.some((o) => seesMe(g, o))) raise(g, `${g.npcs.find((o) => seesMe(g, o))!.name} saw it.`);
  });
function takeKey(g: Colony) {
  if (g.items.key) return;
  g.items.key = true;
  say(g, 'You have the key to the silk works.');
}
export const steal = (was: Colony) => act(was, takeKey);
function wound(g: Colony, n: Npc, d: number) {
  n.hp -= d;
  if (n.hp > 0) return say(g, `${lead(g).name} hits ${n.name} for ${d}.`);
  n.state = 'gone';
  g.stats.killed++;
  say(g, `${n.name} falls.`);
  if (n.kind === 'sergeant') takeKey(g);
}
/** Why a foe can't be hit from here, or null. The scout can throw darts once the alarm is up. */
export const inReach = (g: Colony, n: Npc) =>
  dist(n.h, g.me) === 1 || (g.alarm && lead(g).role === 'scout' && dist(n.h, g.me) <= CAMP.dartRange && sightLine(g, g.me, n.h));
export const hit = (was: Colony, id: number) =>
  act(was, (g) => {
    const n = g.npcs[id]!;
    const surprise = !g.alarm && !(up(n) && looksAt(g, n, g.me));
    if (dist(n.h, g.me) > 1) wound(g, n, CAMP.dart);
    else {
      wound(g, n, hitPower(g) * (surprise ? 2 : 1));
      if (lead(g).role === 'fighter' && g.alarm) for (const o of g.npcs) if (o.id !== id && isGuard(o) && up(o) && dist(o.h, g.me) === 1) wound(g, o, CAMP.sweep);
    }
    if (!g.alarm && (n.hp > 0 || g.npcs.some((o) => isGuard(o) && up(o) && dist(o.h, g.me) <= 5 && sightLine(g, o.h, g.me)))) raise(g, 'The fight is heard all through the ribs.');
  });
/** The speaker's way out of a lost fight: half your goods, and they throw you out of the front. */
export const giveUp = (was: Colony) =>
  free(was, (g) => {
    for (const k of GOOD_LIST) if (g.goods[k]) g.goods[k] = Math.floor(g.goods[k]! / 2);
    g.alarm = false;
    g.suspicion = 40;
    g.me = Object.values(g.tiles).filter((t) => t.out && !t.moss && t.g !== 'wall').sort((a, b) => toXY(b.h).y - toXY(a.h).y)[2]!.h;
    for (const n of g.npcs) n.go = null;
    say(g, `${lead(g).name} throws down the bags. They take half of everything and march you outside.`);
  });
const pay = (g: Colony, s: Stock) => {
  for (const k of GOOD_LIST) if (s[k]) g.goods[k] = (g.goods[k] ?? 0) - s[k]!;
};
export type Ware = 'pass' | 'powder' | 'smoke' | 'cage' | 'bribe';
export const WARES: Record<Ware, { name: string; line: string }> = {
  pass: { name: 'Works pass', line: 'Opens the gate, and nobody minds you in the silk works.' },
  powder: { name: 'Sleep powder', line: 'For the stew. Puts two guards to sleep.' },
  smoke: { name: 'Smoke pot', line: `For ${CAMP.smoke} turns nobody sees past the next hex.` },
  cage: { name: 'The Spindlings', line: 'Yours, fair and square.' },
  bribe: { name: 'A blind eye', line: 'This guard no longer sees you, unless the alarm is up.' },
};
export function priceOf(g: Colony, w: Ware, n?: Npc): number {
  const off = Math.min(4, Math.floor(g.standing / 2));
  return w === 'pass' ? CAMP.passPrice - off : w === 'powder' ? 7 : w === 'smoke' ? 6 : w === 'cage' ? cagePrice(g) : (n?.price ?? 99);
}
export const buy = (was: Colony, w: Ware, offer: Stock, id?: number) =>
  act(was, (g) => {
    // Paying over the price is remembered.
    const extra = barter(g, offer, w !== 'bribe') - priceOf(g, w, id === undefined ? undefined : g.npcs[id]);
    if (extra < 0) return false;
    pay(g, offer);
    g.standing = Math.min(10, g.standing + 1 + Math.floor(extra / 4));
    if (w === 'pass') g.items.pass = g.gateOpen = true;
    if (w === 'powder') g.items.powder++;
    if (w === 'smoke') g.items.smoke++;
    if (w === 'cage') {
      g.spin = 'bought';
      say(g, '"Take them, then. They never sang for us anyway." The Spindlings follow you.');
      return;
    }
    if (w === 'bribe') {
      g.npcs[id!]!.bribed = true;
      g.stats.bribes++;
      say(g, `${g.npcs[id!]!.name} finds something interesting on the ceiling.`);
      return;
    }
    say(g, `You have it: ${WARES[w].name.toLowerCase()}.`);
  });
export const smooth = (was: Colony) =>
  act(was, (g) => {
    pay(g, { food: 2 });
    g.suspicion = 0;
    say(g, `${lead(g).name}: "Wrong turn, friend. Share a bite?" They laugh it off.`);
  });
export const errand = (was: Colony) =>
  free(was, (g) => {
    if (g.errand === 'none') {
      g.errand = 'asked';
      say(g, 'Bram wants a glowing cap from the moss outside.');
    } else if (g.items.cap) {
      g.items.cap = false;
      g.errand = 'done';
      g.standing = Math.min(10, g.standing + 4);
      g.items.powder++;
      say(g, 'Bram is delighted, and slips you a twist of sleep powder.');
    }
  });
export const drug = (was: Colony) =>
  act(was, (g) => {
    g.items.powder--;
    const near = g.npcs.filter((n) => n.kind === 'guard' && up(n)).sort((a, b) => dist(b.h, g.me) - dist(a.h, g.me));
    for (const n of near.slice(0, 2)) n.state = 'asleep';
    say(g, `The stew goes round. ${near.slice(0, 2).map((n) => n.name).join(' and ')} nod off.`);
  });
export const wantsOut = (g: Colony) => g.mood === 'strike' || g.standing >= 3;
export const recruit = (was: Colony, id: number) =>
  act(was, (g) => {
    g.npcs[id]!.state = 'gone';
    g.npcs[id]!.h = { q: 99, r: 99 };
    g.hands++;
    for (const m of g.team) if (m.hp > 0) m.hp += 1;
    say(g, 'They throw down their apron and join you. You hit for 1 more, and everyone gains 1 health.');
  });
export const breakGate = (was: Colony) =>
  act(was, (g) => {
    g.gateOpen = true;
    say(g, `${lead(g).name} puts a shoulder through the gate.`);
    noise(g, CAMP.breakNoise, 'Everybody heard that.');
  });
export const unlock = (was: Colony) =>
  act(was, (g) => {
    g.gateOpen = true;
    say(g, 'The gate swings open.');
  });
export const workCage = (was: Colony) =>
  act(was, (g) => {
    g.cage--;
    // A pass lets you look, not cut.
    const eye = g.npcs.find((n) => seesMe(g, n));
    if (eye && !shady(g)) noise(g, CAMP.near + CAMP.calm, `${eye.name}: "Hands off that cage!"`);
    if (g.cage > 0) return say(g, 'You cut at the cage.');
    g.spin = 'stolen';
    say(g, 'The cage gives. The Spindlings pour out and follow you. Get back outside!');
  });
export const throwStone = (was: Colony, to: Hex) =>
  act(was, (g) => {
    g.items.stones--;
    let n = 0;
    for (const o of g.npcs) if (isGuard(o) && up(o) && dist(o.h, to) <= 5 && !g.alarm) {
      o.go = to;
      o.wait = 0;
      n++;
    }
    say(g, n ? `A stone clatters. ${n === 1 ? 'One guard goes' : `${n} guards go`} to look.` : 'A stone clatters. Nobody hears it.');
  });
export const lightSmoke = (was: Colony) =>
  act(was, (g) => {
    g.items.smoke--;
    g.haze = CAMP.smoke + 1;
    say(g, 'Grey smoke rolls between the ribs.');
  });
export const eat = (was: Colony) =>
  act(was, (g) => {
    pay(g, { food: 2 });
    const m = lead(g);
    m.hp = Math.min(ROLES[m.role].hp + g.hands, m.hp + 3);
    say(g, `${m.name} eats, and gains health.`);
  });
