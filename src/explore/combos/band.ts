import { createRng } from '../../rng';
import type { KindId } from '../../fight/rules';
import type { Later } from './camp';
import { DIRECTIONS } from '../../hex/hex';

// Approach C: people whose strength comes from who stands beside them. You move a few of them each turn, then everyone acts.
// No drawing here, so it can be tested.

export type WhoId = 'hunter' | 'mason' | 'spotter' | 'brewer' | 'piper' | 'weaver' | 'drover' | 'mapmaker' | 'potter' | 'lostGardener' | 'fisher' | 'carver' | 'forager' | 'tanner' | 'silkPicker';

export interface WhoDef {
  id: WhoId;
  name: string;
  hit: number;
  reach: number;
  hp: number;
  does: string;
  later: Later;
  laterText: string;
}

export const PEOPLE: WhoDef[] = [
  { id: 'hunter', name: 'Hunter', hit: 4, reach: 3, hp: 10, does: 'A strong shot.', later: 'helps', laterText: 'Can fight from outside a stomp.' },
  { id: 'mason', name: 'Mason', hit: 3, reach: 1, hp: 18, does: 'Takes the blows meant for anyone beside them.', later: 'costs', laterText: 'Cannot stop a stomp, and draws you together.' },
  { id: 'spotter', name: 'Spotter', hit: 2, reach: 4, hp: 8, does: 'Everyone beside them reaches 1 farther.', later: 'helps', laterText: 'Reach lets you stand apart.' },
  { id: 'brewer', name: 'Brewer', hit: 2, reach: 2, hp: 10, does: 'Everyone beside them mends 3 each turn.', later: 'helps', laterText: 'Mending counts for more now.' },
  { id: 'piper', name: 'Piper', hit: 0, reach: 1, hp: 8, does: 'Everyone beside them acts one more time.', later: 'helps', laterText: 'Works with only one or two beside them.' },
  { id: 'weaver', name: 'Weaver', hit: 2, reach: 2, hp: 9, does: 'Is friends with everyone at once.', later: 'costs', laterText: 'If the weaver falls, everyone grieves.' },
  { id: 'drover', name: 'Drover', hit: 4, reach: 2, hp: 12, does: 'Counts 8x with nobody beside them.', later: 'helps', laterText: 'At home on a big, empty map.' },
  { id: 'mapmaker', name: 'Mapmaker', hit: 2, reach: 2, hp: 9, does: 'You move 1 more person each turn.', later: 'helps', laterText: 'Scattering in time is everything.' },
  { id: 'potter', name: 'Potter', hit: 1, reach: 2, hp: 9, does: 'Hits 1 harder for good after each turn with 3 or more beside them.', later: 'fades', laterText: 'Hard to keep 3 beside them.' },
  { id: 'lostGardener', name: 'Gardener', hit: 1, reach: 2, hp: 9, does: 'Whoever is beside them when a fight ends hits 2 harder for good.', later: 'helps', laterText: 'What they taught stays.' },
  { id: 'fisher', name: 'Fisher', hit: 2, reach: 2, hp: 10, does: 'Hits everything within reach.', later: 'fades', laterText: 'Only one or two big targets.' },
  { id: 'carver', name: 'Carver', hit: 2, reach: 2, hp: 9, does: 'Everyone in an unbroken straight row of 3 or more with them counts 4x.', later: 'helps', laterText: 'A row is easier to pull out of a stomp than a crowd.' },
  { id: 'forager', name: 'Forager', hit: 2, reach: 3, hp: 9, does: 'Everyone with nobody beside them counts 5x.', later: 'helps', laterText: 'Standing apart is what giants teach you.' },
  { id: 'tanner', name: 'Tanner', hit: 3, reach: 1, hp: 16, does: 'Counts 3x for each creature beside them.', later: 'fades', laterText: 'Only one or two creatures to stand beside.' },
  { id: 'silkPicker', name: 'Runner', hit: 2, reach: 2, hp: 9, does: 'Moving them is free.', later: 'helps', laterText: 'Always out from under the foot.' },
];
export const whoDef = (id: WhoId) => PEOPLE.find((p) => p.id === id)!;

export const COLS = 5;
export const ROWS = 6;
export const FIELD: string[] = [];
for (let c = 0; c < COLS; c++) for (let row = 0; row < ROWS; row++) FIELD.push(`${c},${row - Math.floor(c / 2)}`);
const field = new Set(FIELD);
const at = (c: number, row: number) => `${c},${row - Math.floor(c / 2)}`;
const rowOf = (cell: string) => {
  const [q, r] = cell.split(',').map(Number) as [number, number];
  return r + Math.floor(q / 2);
};
export const near = (cell: string) => {
  const [q, r] = cell.split(',').map(Number) as [number, number];
  return DIRECTIONS.map((d) => `${q + d.q},${r + d.r}`).filter((k) => field.has(k));
};
export const apart = (a: string, b: string) => {
  const [q, r] = a.split(',').map(Number) as [number, number];
  const [x, y] = b.split(',').map(Number) as [number, number];
  return (Math.abs(q - x) + Math.abs(r - y) + Math.abs(q + r - x - y)) / 2;
};

export interface Person {
  id: WhoId;
  cell: string;
  hp: number;
  /** Added to their hit for good. */
  more: number;
  /** Misses the next turn, for a friend who fell. */
  grief?: boolean;
}
export interface Foe {
  uid: number;
  name: string;
  kind: KindId;
  cell: string;
  hp: number;
  max: number;
  hit: number;
  /** Keeps its distance and spits. */
  spits?: boolean;
  giant?: boolean;
  still?: boolean;
}

export const BAND = {
  fights: 6,
  moves: 3,
  step: 2,
  friendAfter: 3,
  triangle: [2, 1.25],
  friend: [2, 1.5],
  around: 3,
  alone: 8,
  waves: [
    { n: 3, hp: 14, hit: 2, spit: 0 },
    { n: 5, hp: 45, hit: 2, spit: 1 },
    { n: 6, hp: 160, hit: 3, spit: 2 },
    { n: 6, hp: 800, hit: 3, spit: 2 },
    { n: 7, hp: 2200, hit: 3, spit: 3 },
    { n: 6, hp: 4500, hit: 3, spit: 2 },
  ],
  mind: { hp: 36000, hit: 6 },
  stomp: 6,
  /** In chapter one the ground bursts under your thickest spot every second turn, from this fight on. */
  burst: 3,
  burstFrom: 4,
  /** Turns until the giants reach your camp, in chapter two. */
  clock: 14,
  giants: [[450], [420, 420], [650, 650]],
};

export interface BandRun {
  seed: number;
  chapter: 1 | 2;
  fight: number;
  turn: number;
  people: Person[];
  foes: Foe[];
  /** Turns side by side, by pair. */
  time: Record<string, number>;
  moves: number;
  /** Hexes a giant is about to stomp. */
  stomps: string[];
  offer: WhoId[] | null;
  best: number;
  bestTimes: number;
  turns: number;
  /** What your own chapter one choices have cost you in chapter two, by reason. */
  toll: Record<string, number>;
  news: string;
  over: 'won' | 'lost' | null;
}

const pair = (a: WhoId, b: WhoId) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const friends = (run: BandRun, a: WhoId, b: WhoId) => a === 'weaver' || b === 'weaver' || (run.time[pair(a, b)] ?? 0) >= BAND.friendAfter;
export const up = (run: BandRun) => run.people.filter((p) => p.hp > 0);
export const mates = (run: BandRun, p: Person) => up(run).filter((o) => o.id !== p.id && apart(o.cell, p.cell) === 1);

/** Whether someone stands in an unbroken straight row of 3 or more with the carver. */
function inRow(run: BandRun, p: Person): boolean {
  const carver = up(run).find((o) => o.id === 'carver');
  if (!carver) return false;
  const taken = new Set(up(run).map((o) => o.cell));
  const [q, r] = carver.cell.split(',').map(Number) as [number, number];
  return DIRECTIONS.slice(0, 3).some((d) => {
    const row = [carver.cell];
    for (const way of [1, -1]) for (let i = way; taken.has(`${q + d.q * i},${r + d.r * i}`); i += way) row.push(`${q + d.q * i},${r + d.r * i}`);
    return row.length >= 3 && row.includes(p.cell);
  });
}

/** What someone's place is worth: each reason and what it multiplies by. */
export function worth(run: BandRun, p: Person): { times: number; why: { text: string; times: number }[] } {
  const by = run.chapter - 1;
  const why: { text: string; times: number }[] = [];
  const m = mates(run, p);
  if (m.length) why.push({ text: `${m.length} beside them`, times: 1 + 0.5 * m.length });
  let triangles = 0;
  for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) if (apart(m[i]!.cell, m[j]!.cell) === 1) triangles++;
  if (triangles) why.push({ text: triangles === 1 ? '1 triangle' : `${triangles} triangles`, times: BAND.triangle[by]! ** triangles });
  const close = m.filter((o) => friends(run, p.id, o.id)).length;
  if (close) why.push({ text: close === 1 ? '1 friend beside them' : `${close} friends beside them`, times: BAND.friend[by]! ** close });
  if (p.id === 'drover' && !m.length) why.push({ text: 'Nobody beside them', times: BAND.alone });
  if (!m.length && up(run).some((o) => o.id === 'forager')) why.push({ text: 'Alone, with the Forager', times: 5 });
  if (inRow(run, p)) why.push({ text: 'In the Carver\'s row', times: 4 });
  const foes = p.id === 'tanner' ? run.foes.filter((f) => apart(f.cell, p.cell) === 1).length : 0;
  if (foes) why.push({ text: `${foes} creatures beside them`, times: 3 ** foes });
  return { times: why.reduce((n, w) => n * w.times, 1), why };
}
export const reachOf = (run: BandRun, p: Person) => whoDef(p.id).reach + mates(run, p).filter((o) => o.id === 'spotter').length;
export const actsOf = (run: BandRun, p: Person) => (p.grief ? 0 : 1 + mates(run, p).filter((o) => o.id === 'piper').length);
const surrounded = (run: BandRun, f: Foe) => up(run).filter((p) => apart(p.cell, f.cell) === 1).length >= 3;

export interface Beat {
  who: WhoId;
  hits: { uid: number; n: number }[];
  total: number;
  count: number;
  times: number;
  foes: Record<number, number>;
}
export interface Turn {
  beats: Beat[];
  total: number;
  topTimes: number;
  foes: Foe[];
}

/** Everyone acts once, strongest last, so the total keeps climbing. */
export function act(run: BandRun): Turn {
  const foes = run.foes.map((f) => ({ ...f }));
  const beats: Beat[] = [];
  let total = 0;
  let topTimes = 1;
  const order = up(run)
    .map((p) => ({ p, w: worth(run, p).times, hit: whoDef(p.id).hit + p.more }))
    .sort((a, b) => a.w * a.hit - b.w * b.hit);
  for (const { p, w, hit } of order) {
    const acts = hit ? actsOf(run, p) : 0;
    for (let i = 0; i < acts; i++) {
      const inReach = foes.filter((f) => f.hp > 0 && apart(f.cell, p.cell) <= reachOf(run, p)).sort((a, b) => apart(a.cell, p.cell) - apart(b.cell, p.cell) || a.hp - b.hp);
      const targets = p.id === 'fisher' ? inReach : inReach.slice(0, 1);
      if (!targets.length) break;
      const hits = targets.map((f) => {
        const n = Math.round(hit * w * (surrounded(run, f) ? BAND.around : 1));
        f.hp = Math.max(0, f.hp - n);
        total += n;
        return { uid: f.uid, n };
      });
      topTimes = Math.max(topTimes, w);
      beats.push({ who: p.id, hits, total, count: beats.length + 1, times: w, foes: Object.fromEntries(foes.map((f) => [f.uid, f.hp])) });
    }
  }
  return { beats, total, topTimes, foes: foes.filter((f) => f.hp > 0) };
}

/** Each giant aims at whoever has the most people beside them. */
function aim(run: BandRun): string[] {
  const out: string[] = [];
  const list = up(run).sort((a, b) => mates(run, b).length - mates(run, a).length);
  const feet = run.chapter === 2 ? run.foes.filter((f) => f.giant).length : run.fight >= BAND.burstFrom && run.turn % 2 === 0 ? 1 : 0;
  Array.from({ length: feet }).forEach((_, i) => {
    const p = list[Math.min(i * 2, list.length - 1)];
    if (p) out.push(p.cell);
  });
  return [...new Set(out)];
}
export const stomped = (run: BandRun) => new Set(run.stomps.flatMap((c) => [c, ...near(c)]));
export const movesFor = (run: BandRun) => BAND.moves + (run.people.some((p) => p.id === 'mapmaker' && p.hp > 0) ? 1 : 0);

function begin(run: BandRun): BandRun {
  const rng = createRng(run.seed * 41 + run.fight * 13 + run.chapter);
  const spots = [...FIELD.filter((c) => rowOf(c) >= ROWS - 2), ...FIELD.filter((c) => rowOf(c) === ROWS - 3)];
  // They start scattered, so standing together takes work.
  const order = [4, 0, 7, 3, 9, 1, 6, 5, 2, 8, 10, 12, 14];
  const people = run.people.map((p, i) => ({ ...p, hp: whoDef(p.id).hp, grief: false, cell: spots[order[i]!]! }));
  const top = FIELD.filter((c) => rowOf(c) < 3);
  const draw = () => top.splice(Math.floor(rng() * top.length), 1)[0]!;
  let foes: Foe[] = [];
  if (run.chapter === 2) {
    foes = BAND.giants[run.fight - 1]!.map((hp, i) => {
      const cell = at(i ? 3 : 1, 0);
      return { uid: i + 1, name: i ? 'The Tidewalker' : 'The Shambler', kind: i ? 'deer' : 'mossBoar', cell, hp, max: hp, hit: 4, giant: true };
    });
  } else {
    const w = BAND.waves[run.fight - 1]!;
    if (run.fight === BAND.fights) {
      const cell = at(2, 0);
      top.splice(top.indexOf(cell), 1);
      foes.push({ uid: 99, name: "The living giant's mind", kind: 'orchid', cell, hp: BAND.mind.hp, max: BAND.mind.hp, hit: BAND.mind.hit, still: true });
    }
    for (let i = 0; i < w.n; i++) {
      const spits = i < w.spit;
      const kind: KindId = spits ? 'puffcap' : (['boar', 'mossLynx', 'vineSnake'] as KindId[])[Math.floor(rng() * 3)]!;
      foes.push({ uid: i + 1, name: spits ? 'Puffcap' : { boar: 'Moss-backed boar', mossLynx: 'Moss lynx', vineSnake: 'Vine snake' }[kind as 'boar']!, kind, cell: draw(), hp: w.hp, max: w.hp, hit: spits ? Math.max(1, w.hit - 1) : w.hit, spits });
    }
  }
  const next: BandRun = { ...run, people, foes, turn: 1, offer: null, stomps: [] };
  return { ...next, moves: movesFor(next), stomps: aim(next) };
}

/** Who does not live in this world. Each new game leans a different way. */
export function missing(seed: number): WhoId[] {
  const rng = createRng(seed * 23 + 7);
  const pool = PEOPLE.map((p) => p.id).filter((id) => !['hunter', 'mason', 'spotter', 'brewer'].includes(id));
  return [1, 2, 3, 4].map(() => pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
}

function offerFor(run: BandRun): WhoId[] {
  const rng = createRng(run.seed * 991 + run.fight * 7 + run.chapter);
  const gone = missing(run.seed);
  const pool = PEOPLE.map((p) => p.id).filter((id) => !gone.includes(id) && !run.people.some((p) => p.id === id));
  const out: WhoId[] = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
  return out;
}

const person = (id: WhoId, more = 0): Person => ({ id, cell: '0,5', hp: whoDef(id).hp, more });

export function newBand(seed: number): BandRun {
  return begin({ seed, chapter: 1, fight: 1, turn: 1, people: (['hunter', 'mason', 'spotter', 'brewer'] as WhoId[]).map((id) => person(id)), foes: [], time: {}, moves: 0, stomps: [], offer: null, best: 0, bestTimes: 1, turns: 0, over: null, toll: {}, news: '' });
}
export const join = (run: BandRun, id: WhoId | null): BandRun => begin({ ...run, news: '', people: id ? [...run.people, person(id)] : run.people });

/** In chapter two, leaving a friend's side takes 2 moves. */
export const costOf = (run: BandRun, p: Person, cell: string) => (p.id === 'silkPicker' ? 0 : run.chapter === 2 && mates(run, p).some((o) => friends(run, p.id, o.id) && apart(o.cell, cell) > 1) ? 2 : 1);

export function canStep(run: BandRun, id: WhoId, cell: string): boolean {
  const p = run.people.find((x) => x.id === id);
  return !!p && p.hp > 0 && field.has(cell) && run.moves >= costOf(run, p, cell) && apart(p.cell, cell) <= BAND.step && !up(run).some((o) => o.cell === cell) && !run.foes.some((f) => f.cell === cell);
}
export const step = (run: BandRun, id: WhoId, cell: string): BandRun => (canStep(run, id, cell) ? { ...run, moves: run.moves - costOf(run, run.people.find((p) => p.id === id)!, cell), toll: costOf(run, run.people.find((p) => p.id === id)!, cell) > 1 ? { ...run.toll, 'Extra moves to leave friends': (run.toll['Extra moves to leave friends'] ?? 0) + 1 } : run.toll, people: run.people.map((p) => (p.id === id ? { ...p, cell } : p)) } : run);

export function settle(run: BandRun, t: Turn): BandRun {
  const next: BandRun = { ...run, foes: t.foes.map((f) => ({ ...f })), people: run.people.map((p) => ({ ...p, grief: false })), time: { ...run.time }, best: Math.max(run.best, t.total), bestTimes: Math.max(run.bestTimes, t.topTimes), turns: run.turns + 1, turn: run.turn + 1 };
  const bits: string[] = [];
  const pay = (why: string, n: number) => n > 0 && (next.toll = { ...next.toll, [why]: (next.toll[why] ?? 0) + n });
  const standing = up(run);
  for (let i = 0; i < standing.length; i++)
    for (let j = i + 1; j < standing.length; j++)
      if (apart(standing[i]!.cell, standing[j]!.cell) === 1) {
        const k = pair(standing[i]!.id, standing[j]!.id);
        next.time[k] = (next.time[k] ?? 0) + 1;
        if (next.time[k] === BAND.friendAfter && !k.includes('weaver')) bits.push(`${whoDef(standing[i]!.id).name} and ${whoDef(standing[j]!.id).name} are friends now.`);
      }
  const of = (id: WhoId) => next.people.find((p) => p.id === id)!;
  for (const p of standing) if (p.id === 'potter' && mates(run, p).length >= 3) of('potter').more += 1;

  if (!next.foes.length) {
    const gardener = standing.find((p) => p.id === 'lostGardener');
    if (gardener) for (const m of mates(run, gardener)) of(m.id).more += 2;
    const fights = run.chapter === 1 ? BAND.fights : BAND.giants.length;
    next.news = bits.join(' ');
    next.stomps = [];
    if (run.fight === fights) return { ...next, over: 'won' };
    next.fight = run.fight + 1;
    return { ...next, offer: offerFor(next) };
  }

  const hurt = (id: WhoId, n: number) => {
    const p = of(id);
    if (p.hp <= 0) return;
    p.hp = Math.max(0, p.hp - n);
    if (p.hp > 0) return;
    bits.push(`${whoDef(id).name} is down.`);
    if (run.chapter === 2) {
      const sad = up(next).filter((o) => friends(run, o.id, id));
      for (const o of sad) o.grief = true;
      pay('Turns missed in grief', sad.length);
      if (sad.length) bits.push(`${sad.map((o) => whoDef(o.id).name).join(', ')} will miss a turn.`);
    }
  };
  // The stomp was aimed before you moved.
  if (run.stomps.length) {
    const under = stomped(run);
    const caught = up(next).filter((p) => under.has(p.cell));
    if (run.chapter === 2) pay('Times a stomp caught someone', caught.length);
    if (caught.length) bits.push(`The ${run.chapter === 2 ? 'stomp' : 'burst'} caught ${caught.length} of you.`);
    for (const p of caught) hurt(p.id, run.chapter === 2 ? BAND.stomp : BAND.burst);
  }
  for (const f of next.foes) {
    const near1 = () => up(next).sort((a, b) => apart(a.cell, f.cell) - apart(b.cell, f.cell))[0];
    let prey = near1();
    if (!prey) break;
    const range = f.spits ? 3 : 1;
    if (!f.still && apart(prey.cell, f.cell) > range) {
      const taken = new Set([...next.foes.map((o) => o.cell), ...up(next).map((p) => p.cell)]);
      const go = near(f.cell).filter((c) => !taken.has(c)).sort((a, b) => apart(a, prey!.cell) - apart(b, prey!.cell))[0];
      if (go && apart(go, prey.cell) < apart(f.cell, prey.cell)) f.cell = go;
      prey = near1()!;
    }
    if (apart(prey.cell, f.cell) <= range) {
      const guard = prey.id === 'mason' ? undefined : mates(next, prey).find((o) => o.id === 'mason');
      hurt(guard ? 'mason' : prey.id, f.hit);
    }
  }
  const brewer = up(next).find((p) => p.id === 'brewer');
  if (brewer) for (const p of [brewer, ...mates(next, brewer)]) p.hp = Math.min(whoDef(p.id).hp, p.hp + 3);
  next.news = bits.join(' ');
  if (!up(next).length || (run.chapter === 2 && run.turn >= BAND.clock)) return { ...next, over: 'lost' };
  next.moves = movesFor(next);
  next.stomps = aim(next);
  return next;
}

export function toSecond(run: BandRun): BandRun {
  const next: BandRun = { ...run, chapter: 2, fight: 1, over: null, best: 0, bestTimes: 1, turns: 0, news: '', toll: {} };
  return begin(next);
}

export function readyBand(seed: number, wild: boolean): BandRun {
  const run = newBand(seed);
  const ids: WhoId[] = wild ? ['hunter', 'mason', 'spotter', 'brewer', 'weaver', 'piper', 'potter', 'mapmaker'] : ['hunter', 'mason', 'spotter', 'brewer', 'drover', 'mapmaker', 'piper', 'lostGardener'];
  const time: Record<string, number> = {};
  if (wild) for (const a of ids) for (const b of ids) if (a < b) time[pair(a, b)] = 5;
  return toSecond({ ...run, time, people: ids.map((id) => person(id, wild ? (id === 'potter' ? 8 : 0) : 4)) });
}

/** The last fight of chapter one with friends who have already broken the game. */
export function lateBand(seed: number): BandRun {
  const ids: WhoId[] = ['hunter', 'mason', 'spotter', 'brewer', 'weaver', 'piper', 'potter', 'fisher', 'mapmaker'];
  const time: Record<string, number> = {};
  for (const a of ids) for (const b of ids) if (a < b && a !== 'mapmaker' && b !== 'mapmaker') time[pair(a, b)] = 5;
  return begin({ ...newBand(seed), fight: BAND.fights, time, people: ids.map((id) => person(id, id === 'potter' ? 8 : 0)), news: 'Old friends, scattered. Bring them together and watch the numbers.' });
}
