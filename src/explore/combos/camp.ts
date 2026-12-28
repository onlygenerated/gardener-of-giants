import { createRng } from '../../rng';
import { DIRECTIONS } from '../../hex/hex';

// Approach A: finds that feed each other. Each find sits on a hex in camp and has a yield. At dawn the fire sparks what is
// beside it, and finds spark, grow and multiply each other from there. No drawing here, so it can be tested.

export type Later = 'fades' | 'costs' | 'helps';
export type FindId = 'moss' | 'grubs' | 'puff' | 'larva' | 'jar' | 'echo' | 'gland' | 'root' | 'spool' | 'moth' | 'pot' | 'comb' | 'hermit' | 'heap' | 'shard' | 'mast' | 'claw' | 'lens';

export interface FindDef {
  id: FindId;
  name: string;
  base: number;
  does: string;
  later: Later;
  laterText: string;
  /** Only turns up in chapter two. */
  second?: true;
}

export const FINDS: FindDef[] = [
  { id: 'moss', name: 'Moss bed', base: 4, does: 'Every find beside it grows 2.', later: 'helps', laterText: 'Its roots hold: nothing beside it is shaken loose.' },
  { id: 'grubs', name: 'Glow grubs', base: 3, does: 'Grows 2 for each different kind of find beside it.', later: 'fades', laterText: 'Growth stops counting at 500.' },
  { id: 'puff', name: 'Puffcap', base: 1, does: 'Bursts, and sparks every find beside it.', later: 'costs', laterText: 'Loud: the giant shakes 1 more find loose.' },
  { id: 'larva', name: 'Doubling larva', base: 2, does: 'Doubles its own yield when another find sparks it. The fire alone does not.', later: 'costs', laterText: 'Hungry: eats the weakest find beside it after each volley.' },
  { id: 'jar', name: 'Fly jar', base: 4, does: 'Takes 1 from each find beside it and grows 4 for each.', later: 'fades', laterText: 'Growth stops counting at 500.' },
  { id: 'echo', name: 'Echo bone', base: 0, does: 'Adds the yields of every find beside it.', later: 'helps', laterText: 'Still adds every neighbor, and has no limit of its own.' },
  { id: 'gland', name: 'Bitter gland', base: 0, does: "Multiplies today's total by 1.5x.", later: 'fades', laterText: 'Only 1.2x against something that big.' },
  { id: 'root', name: 'Vein root', base: 3, does: 'Sparks the strongest find beside it.', later: 'helps', laterText: 'Works just as well.' },
  { id: 'spool', name: 'Pale silk spool', base: 2, does: 'Adds 3 more for every spark so far today.', later: 'costs', laterText: 'Pale silk steers for the other side: what it adds, the giant heals.' },
  { id: 'moth', name: 'Ember moth', base: 3, does: 'Lights the fire again, once a day.', later: 'costs', laterText: 'Loud: the giant shakes 1 more find loose.' },
  { id: 'pot', name: 'Marrow pot', base: 0, does: 'Whatever finds beside it add counts 2x. Two pots, 4x.', later: 'fades', laterText: 'Only 1.5x.' },
  { id: 'comb', name: "Queen's comb", base: 0, does: 'Finds beside it can spark 2 more times a day.', later: 'fades', laterText: 'Only 1 more spark.' },
  { id: 'hermit', name: 'Hermit shell', base: 3, does: 'Doubles its yield each time it sparks with nothing beside it but the fire.', later: 'fades', laterText: 'Growth stops counting at 500.' },
  { id: 'heap', name: 'Rot heap', base: 3, does: 'Takes 3x the yield of any find you throw out.', later: 'helps', laterText: 'Also feeds on whatever a giant shakes loose.' },
  { id: 'shard', name: 'Singing shard', base: 3, does: 'Adds its yield once for every shard in camp, then every shard grows 1 for each shard.', later: 'fades', laterText: 'Each shard still stops at 500.' },
  { id: 'mast', name: 'Siege mast', base: 300, does: 'Adds 300 more for each empty hex beside it.', later: 'helps', laterText: 'Made for this.', second: true },
  { id: 'claw', name: 'Anchor claw', base: 200, does: 'One less find is shaken loose after each volley.', later: 'helps', laterText: 'Made for this.', second: true },
  { id: 'lens', name: 'Far lens', base: 100, does: 'Finds beside it count up to 2,000 instead of 500.', later: 'helps', laterText: 'Made for this.', second: true },
];
export const findDef = (id: FindId) => FINDS.find((f) => f.id === id)!;

export interface Find {
  uid: number;
  id: FindId;
  y: number;
}
export type Cells = Record<string, Find>;

export const RADIUS = 2;
export const CELLS: string[] = [];
for (let q = -RADIUS; q <= RADIUS; q++) for (let r = -RADIUS; r <= RADIUS; r++) if (Math.abs(q + r) <= RADIUS) CELLS.push(`${q},${r}`);
export const FIRE = '0,0';
const cellSet = new Set(CELLS);
export const beside = (cell: string): string[] => {
  const [q, r] = cell.split(',').map(Number) as [number, number];
  return DIRECTIONS.map((d) => `${q + d.q},${r + d.r}`).filter((k) => cellSet.has(k));
};

export const CAMP = {
  days: 10,
  /** Days that give two finds. */
  richDays: 4,
  /** What a day has to add up to, by day. The last is the living giant. */
  goals: { 3: 100, 6: 800, 10: 8000 } as Record<number, number>,
  sparks: 3,
  sparks2: 2,
  cap: 500,
  lensCap: 2000,
  volleys: 8,
  giants: [
    { name: 'The Shambler', hp: 5000 },
    { name: 'The Tidewalker', hp: 9000 },
    { name: 'The Crowned Ridge', hp: 14000 },
  ],
  most: 500,
};

export interface Pulse {
  cell: string;
  from: string;
  add: number;
  total: number;
  sparks: number;
  /** Yields after this spark, by cell. */
  y: Record<string, number>;
  times?: number;
}

export interface Dawn {
  pulses: Pulse[];
  total: number;
  /** What pale silk gave the giant (chapter two). */
  healed: number;
  cells: Cells;
}

/** One dawn: the fire sparks its neighbors, clockwise from the top right, and everything follows from that. */
export function dawn(cells: Cells, second = false): Dawn {
  const now: Cells = Object.fromEntries(Object.entries(cells).map(([k, f]) => [k, { ...f }]));
  const count: Record<string, number> = {};
  const pulses: Pulse[] = [];
  let total = 0;
  let healed = 0;
  let relit = 0;
  const near = (k: string) => beside(k).filter((n) => now[n]);
  const has = (k: string, id: FindId) => near(k).filter((n) => now[n]!.id === id).length;
  const queue: { cell: string; from: string }[] = beside(FIRE).map((cell) => ({ cell, from: FIRE }));
  const worth = (k: string) => (second ? Math.min(now[k]!.y, has(k, 'lens') ? CAMP.lensCap : CAMP.cap) : now[k]!.y);

  while (queue.length && pulses.length < CAMP.most) {
    const { cell, from } = queue.shift()!;
    const f = now[cell];
    if (!f) continue;
    const limit = (second ? CAMP.sparks2 : CAMP.sparks) + (second ? 1 : 2) * has(cell, 'comb');
    if ((count[cell] ?? 0) >= limit) continue;
    count[cell] = (count[cell] ?? 0) + 1;
    const times = (second ? 1.5 : 2) ** has(cell, 'pot');
    const sides = near(cell);
    let add = 0;
    let by: number | undefined;
    if (f.id === 'larva' && from !== FIRE) f.y *= 2;
    if (f.id === 'hermit' && !sides.length) f.y *= 2;
    if (f.id === 'grubs') f.y += 2 * new Set(sides.map((n) => now[n]!.id)).size;
    if (f.id === 'jar')
      for (const n of sides)
        if (now[n]!.y > 1) {
          now[n]!.y -= 1;
          f.y += 4;
        }
    if (f.id === 'moss') for (const n of sides) if (!['echo', 'gland', 'pot', 'comb'].includes(now[n]!.id)) now[n]!.y += 2;

    if (f.id === 'echo') add = sides.reduce((n, k) => n + worth(k), 0) * times;
    else if (f.id === 'shard') {
      const all = Object.values(now).filter((x) => x.id === 'shard');
      add = worth(cell) * all.length * times;
      for (const x of all) x.y += all.length;
    } else if (f.id === 'gland') {
      by = second ? 1.2 : 1.5;
      add = total * (by - 1);
    } else if (f.id === 'spool') add = (worth(cell) + 3 * pulses.length) * times;
    else if (f.id === 'mast') add = (worth(cell) + 300 * (beside(cell).filter((n) => n !== FIRE).length - sides.length)) * times;
    else if (f.id !== 'pot' && f.id !== 'comb') add = worth(cell) * times;
    add = Math.round(add);
    if (second && f.id === 'spool') healed += add;
    else total += add;

    if (f.id === 'puff') for (const n of sides) queue.push({ cell: n, from: cell });
    if (f.id === 'root' && sides.length) queue.push({ cell: sides.reduce((a, b) => (now[b]!.y > now[a]!.y ? b : a)), from: cell });
    if (f.id === 'moth' && !relit) {
      relit = 1;
      for (const n of beside(FIRE)) queue.push({ cell: n, from: FIRE });
    }
    pulses.push({ cell, from, add, total, sparks: pulses.length + 1, times: by, y: Object.fromEntries(Object.entries(now).map(([k, x]) => [k, x.y])) });
  }
  return { pulses, total, healed, cells: now };
}

export interface CampRun {
  seed: number;
  chapter: 1 | 2;
  /** The day in chapter one, the volley in chapter two. */
  day: number;
  cells: Cells;
  next: number;
  offer: FindId[] | null;
  /** Picked and not placed yet. */
  hand: FindId | null;
  looks: number;
  /** Finds still to pick today after this one. The first days give two. */
  extra: number;
  best: number;
  days: number[];
  giant: number;
  giantHp: number;
  /** What your own chapter one choices have cost you in chapter two, by reason. */
  toll: Record<string, number>;
  news: string;
  over: 'won' | 'lost' | null;
}

/** What this world does not have. Each new game leans a different way. */
export function missing(seed: number): FindId[] {
  const rng = createRng(seed * 17 + 3);
  const pool = FINDS.filter((f) => !f.second && !['moss', 'grubs'].includes(f.id)).map((f) => f.id);
  return [1, 2, 3, 4].map(() => pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
}

function offerFor(run: CampRun, salt = 0): FindId[] {
  const rng = createRng(run.seed * 7919 + run.chapter * 977 + run.day * 101 + salt * 13);
  const gone = missing(run.seed);
  const pool = FINDS.filter((f) => !gone.includes(f.id) && (f.second ? run.chapter === 2 : run.chapter === 1 || f.later !== 'costs')).map((f) => f.id);
  // Shards want company, so owning one makes more turn up.
  if (Object.values(run.cells).some((f) => f.id === 'shard')) pool.push('shard', 'shard', 'shard');
  const out: FindId[] = [];
  if (run.chapter === 2) out.push((['mast', 'claw', 'lens'] as FindId[])[Math.floor(rng() * 3)]!);
  while (out.length < 3) {
    const id = pool[Math.floor(rng() * pool.length)]!;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export function newCamp(seed: number): CampRun {
  const run: CampRun = {
    seed, chapter: 1, day: 1, next: 3, offer: null, hand: null, looks: 2, extra: 1, best: 0, days: [], giant: 0, giantHp: 0, over: null, toll: {},
    cells: { '0,-1': { uid: 1, id: 'moss', y: 4 }, '1,-1': { uid: 2, id: 'grubs', y: 3 } },
    news: '',
  };
  return { ...run, offer: offerFor(run) };
}

export const lookAgain = (run: CampRun): CampRun => (run.looks > 0 && run.offer ? { ...run, looks: run.looks - 1, offer: offerFor(run, 3 - run.looks) } : run);
export const pick = (run: CampRun, id: FindId): CampRun => ({ ...run, offer: null, hand: id });

export function place(run: CampRun, cell: string): CampRun {
  if (!run.hand || cell === FIRE || run.cells[cell]) return run;
  const next: CampRun = { ...run, hand: null, next: run.next + 1, extra: Math.max(0, run.extra - 1), cells: { ...run.cells, [cell]: { uid: run.next, id: run.hand, y: findDef(run.hand).base } } };
  return run.extra ? { ...next, offer: offerFor(next, 50) } : next;
}

export function swap(run: CampRun, a: string, b: string): CampRun {
  if (a === b || a === FIRE || b === FIRE) return run;
  const cells = { ...run.cells };
  const [x, y] = [cells[a], cells[b]];
  delete cells[a];
  delete cells[b];
  if (x) cells[b] = x;
  if (y) cells[a] = y;
  return { ...run, cells };
}

/** A rot heap takes what leaves camp. The strongest heap gets it. */
function feedHeap(cells: Cells, gone: Find) {
  const k = Object.keys(cells).filter((c) => cells[c]!.id === 'heap').sort((a, b) => cells[b]!.y - cells[a]!.y)[0];
  if (k) cells[k] = { ...cells[k]!, y: cells[k]!.y + 3 * gone.y };
}

export const drop = (run: CampRun, cell: string): CampRun => {
  const cells = { ...run.cells };
  const gone = cells[cell];
  delete cells[cell];
  if (gone) feedHeap(cells, gone);
  return { ...run, cells };
};

export const goalOf = (run: CampRun) => {
  const day = Object.keys(CAMP.goals).map(Number).find((d) => d >= run.day) ?? CAMP.days;
  return { day, goal: CAMP.goals[day]! };
};

const loudOf = (cells: Cells) => Object.values(cells).filter((f) => f.id === 'puff' || f.id === 'moth').length;
/** How many finds the giant shakes loose after a volley. */
export const shakenBy = (cells: Cells) => Math.max(0, 1 + loudOf(cells) - Object.values(cells).filter((f) => f.id === 'claw').length);

/** After the dawn has played: the day's test, or the giant's answer, and the next offer. */
export function settle(run: CampRun, d: Dawn): CampRun {
  const next: CampRun = { ...run, cells: d.cells, best: Math.max(run.best, d.total), days: [...run.days, d.total] };
  if (run.chapter === 1) {
    const goal = CAMP.goals[run.day];
    next.news = '';
    if (goal !== undefined) {
      if (d.total >= goal) next.news = run.day === CAMP.days ? '' : 'You held off the overrun.';
      else if (run.day < CAMP.days) {
        const edge = Object.keys(d.cells).sort((a, b) => d.cells[a]!.y - d.cells[b]!.y)[0];
        if (edge) {
          next.news = `The overrun took your ${findDef(d.cells[edge]!.id).name}.`;
          next.cells = { ...d.cells };
          delete next.cells[edge];
        }
      }
    }
    if (run.day === CAMP.days) return { ...next, over: d.total >= CAMP.goals[CAMP.days]! ? 'won' : 'lost' };
    next.day = run.day + 1;
    next.extra = next.day <= CAMP.richDays ? 1 : 0;
    return { ...next, offer: offerFor(next) };
  }

  const giant = CAMP.giants[run.giant]!;
  const hp = Math.min(giant.hp, run.giantHp + d.healed) - d.total;
  const bits: string[] = [];
  const pay = (why: string, n: number) => n > 0 && (next.toll = { ...next.toll, [why]: (next.toll[why] ?? 0) + n });
  pay('Health pale silk gave the giants', d.healed);
  if (d.healed) bits.push('Pale silk healed the giant.');
  if (hp <= 0) {
    if (run.giant === CAMP.giants.length - 1) return { ...next, giantHp: 0, news: '', over: 'won' };
    next.giant = run.giant + 1;
    next.giantHp = CAMP.giants[next.giant]!.hp;
    bits.push(`${giant.name} is down.`);
  } else next.giantHp = hp;
  const cells = { ...d.cells };
  const lose = (k: string, how: string) => {
    bits.push(`${findDef(cells[k]!.id).name} ${how}.`);
    const gone = cells[k]!;
    delete cells[k];
    feedHeap(cells, gone);
  };
  for (const k of Object.keys(cells))
    if (cells[k]?.id === 'larva') {
      const prey = beside(k).filter((n) => cells[n] && cells[n]!.id !== 'larva').sort((a, b) => cells[a]!.y - cells[b]!.y)[0];
      if (prey) {
        lose(prey, 'eaten');
        pay('Finds eaten by larvae', 1);
      }
    }
  const rng = createRng(run.seed * 31 + run.day * 7 + 5);
  for (let n = shakenBy(d.cells); n > 0; n--) {
    const loose = Object.keys(cells).filter((k) => !beside(k).some((x) => cells[x]?.id === 'moss'));
    if (!loose.length) break;
    lose(loose[Math.floor(rng() * loose.length)]!, 'shaken loose');
    if (n > 1) pay('Extra finds shaken loose by noise', 1);
  }
  next.cells = cells;
  next.news = bits.join(' ');
  if (run.day >= CAMP.volleys) return { ...next, over: 'lost' };
  next.day = run.day + 1;
  return { ...next, offer: offerFor(next) };
}

export const toSecond = (run: CampRun): CampRun => {
  const next: CampRun = { ...run, chapter: 2, day: 1, extra: 0, over: null, hand: null, looks: 2, giant: 0, giantHp: CAMP.giants[0]!.hp, best: 0, days: [], toll: {}, news: 'Rearrange, then fire the first volley.' };
  return { ...next, offer: offerFor(next) };
};

/** Ready-made camps, so chapter two can be tried without playing chapter one. */
export function readyCamp(seed: number, wild: boolean): CampRun {
  const list: [string, FindId, number][] = wild
    ? [['0,-1', 'puff', 1], ['1,-1', 'larva', 90000], ['1,0', 'puff', 1], ['0,1', 'larva', 40000], ['-1,1', 'moth', 9], ['-1,0', 'spool', 8], ['1,-2', 'gland', 0], ['2,-2', 'pot', 0], ['2,-1', 'comb', 0], ['1,1', 'pot', 0], ['0,2', 'grubs', 60], ['0,-2', 'gland', 0]]
    : [['0,-1', 'moss', 160], ['1,-1', 'echo', 0], ['1,0', 'root', 170], ['0,1', 'moss', 160], ['-1,1', 'echo', 0], ['-1,0', 'root', 170], ['1,-2', 'grubs', 360], ['2,-2', 'gland', 0], ['2,-1', 'grubs', 340], ['1,1', 'jar', 300], ['0,2', 'gland', 0], ['-1,2', 'pot', 0]];
  const run = newCamp(seed);
  return toSecond({ ...run, next: 50, cells: Object.fromEntries(list.map(([k, id, y], i) => [k, { uid: i + 1, id, y }])) });
}

/** Day 9 of chapter one with a camp that has already broken the game. */
export function lateCamp(seed: number): CampRun {
  const run: CampRun = { ...newCamp(seed), day: 9, extra: 0, next: 50, news: 'Two days left. Pick a find, move things about and see how high it goes.' };
  const list: [string, FindId, number][] = [['2,0', 'pot', 0], ['0,1', 'root', 12], ['2,-2', 'gland', 0], ['0,-1', 'grubs', 60], ['1,-2', 'spool', 8], ['-1,0', 'moth', 9], ['2,-1', 'larva', 64], ['1,1', 'larva', 32], ['1,0', 'puff', 1], ['1,-1', 'puff', 1]];
  const next = { ...run, cells: Object.fromEntries(list.map(([k, id, y], i) => [k, { uid: i + 1, id, y }])) };
  return { ...next, offer: offerFor(next) };
}
