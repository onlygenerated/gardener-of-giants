import { createRng } from '../../rng';
import type { KindId } from '../../fight/rules';
import { CELLS, beside, type Later } from './camp';

// Approach B: one weapon made of parts in a row. A strike runs the parts left to right, and parts set off other parts,
// poison, and the creatures beside the one you hit. No drawing here, so it can be tested.

export type PartId = 'point' | 'spore' | 'ember' | 'rot' | 'echoShell' | 'amber' | 'quill' | 'cord' | 'split' | 'spring' | 'hook' | 'puffShell' | 'loose' | 'drum' | 'wound' | 'rib' | 'light' | 'numb' | 'borer' | 'ram';

export interface PartDef {
  id: PartId;
  name: string;
  does: string;
  later: Later;
  laterText: string;
  second?: true;
  /** One is enough. */
  one?: true;
}

export const PARTS: PartDef[] = [
  { id: 'point', name: 'Bone point', does: 'Hits for 5.', later: 'fades', laterText: 'Giant hide takes 12 off every hit.' },
  { id: 'loose', name: 'Loose teeth', does: 'Hits 5 times for 1.', later: 'fades', laterText: 'Giant hide takes 12 off every hit.' },
  { id: 'spore', name: 'Spore sac', does: 'Adds 3 poison. Poison hurts after every strike.', later: 'costs', laterText: 'Its spores follow you: you lose 2 health a turn.' },
  { id: 'rot', name: 'Rot gland', does: "Doubles the target's poison.", later: 'costs', laterText: 'Its spores follow you: you lose 2 health a turn.' },
  { id: 'ember', name: 'Ember tooth', does: "Hits for 3, then the target's poison burns it and everything beside it.", later: 'helps', laterText: 'Burns straight through hide.' },
  { id: 'echoShell', name: 'Echo shell', does: 'The part to its left goes off again.', later: 'helps', laterText: 'Works just as well.' },
  { id: 'amber', name: 'Amber lens', does: 'The next part counts 2x.', later: 'helps', laterText: 'One big hit is what hide fears most.' },
  { id: 'quill', name: 'Quill rattle', does: 'Hits for 2 for every part that went off this strike.', later: 'helps', laterText: 'Grows past the hide in a long strike.' },
  { id: 'cord', name: 'Pale silk cord', does: 'Parts after it also hit one creature beside the target.', later: 'costs', laterText: 'Silk pulls both ways: the giant yanks you for 3 after each strike.' },
  { id: 'split', name: 'Splitting edge', does: 'Damage left over from a kill carries on to the next creature.', later: 'fades', laterText: 'Few things left to kill.', one: true },
  { id: 'spring', name: 'Heart spring', does: 'Every kill sets the whole weapon off again.', later: 'fades', laterText: 'Few things left to kill.' },
  { id: 'hook', name: 'Marrow hook', does: 'Every kill adds 2 to all your hits, for good.', later: 'costs', laterText: 'The giants smell the kills: they hit 3 harder for each hook.' },
  { id: 'puffShell', name: 'Puff shell', does: 'When a creature dies, its poison jumps to everything beside it.', later: 'fades', laterText: 'Few things left to kill.', one: true },
  { id: 'drum', name: 'Skin drum', does: 'Every 6th part that goes off doubles your damage for the rest of the strike.', later: 'helps', laterText: 'Still doubles, if your strike is long enough.', one: true },
  { id: 'wound', name: 'Wound drinker', does: 'Hits for the health you have lost.', later: 'helps', laterText: 'You have more health to lose, so it hits harder.' },
  { id: 'rib', name: 'Long rib', does: 'Hits every creature for 2.', later: 'fades', laterText: 'Giant hide takes 12 off every hit.' },
  { id: 'light', name: 'Light shaft', does: 'Your damage counts 1.5x for every empty slot.', later: 'helps', laterText: 'Fewer, bigger hits are what hide fears.', one: true },
  { id: 'numb', name: 'Numbing gland', does: 'The target does not hit back this turn.', later: 'helps', laterText: 'Giants hit hard, so this saves more.' },
  { id: 'borer', name: 'Hide borer', does: 'Hits for 20 and takes 4 hide off for good.', later: 'helps', laterText: 'Made for this.', second: true },
  { id: 'ram', name: 'Siege ram', does: 'Hits for 90. Only the first time each strike.', later: 'helps', laterText: 'Made for this.', second: true },
];
export const partDef = (id: PartId) => PARTS.find((p) => p.id === id)!;

export interface Foe {
  uid: number;
  name: string;
  kind: KindId;
  cell: string;
  hp: number;
  max: number;
  poison: number;
  hide: number;
  hit: number;
  /** Poison does nothing to it. */
  clean?: boolean;
  /** Does not hit back this turn. */
  numb?: boolean;
  boss?: boolean;
}

export const ARMS = {
  fights: 7,
  health: 40,
  mend: 20,
  slots: [5, 5, 6, 6, 7, 7, 8],
  mostParts: 360,
  drumEvery: 6,
  /** Fights side by side before two carriers are friends, and what each friend beside a carrier multiplies their parts by. */
  friendAfter: 2,
  friend: [1.5, 1.25],
  /** Creatures, their health and their hits, by fight. */
  waves: [
    { n: 3, hp: 8, hit: 1 },
    { n: 4, hp: 13, hit: 1 },
    { n: 5, hp: 20, hit: 1 },
    { n: 6, hp: 34, hit: 2 },
    { n: 8, hp: 65, hit: 2 },
    { n: 9, hp: 130, hit: 2 },
    { n: 10, hp: 260, hit: 2 },
  ],
  mind: { hp: 6000, hit: 5 },
  hide: 12,
  giants: [
    { name: 'The Shambler', leg: 260, body: 1100, hit: 4 },
    { name: 'The Tidewalker', leg: 420, body: 1900, hit: 5 },
    { name: 'The Crowned Ridge', leg: 600, body: 3000, hit: 6 },
  ],
};

/** Four people carry the weapon. Each holds the two parts below them: slots 1 and 5, 2 and 6, and so on. */
export type CarrierId = 'hunter' | 'mason' | 'spotter' | 'brewer';
export const CARRIERS: Record<CarrierId, string> = { hunter: 'Hunter', mason: 'Mason', spotter: 'Spotter', brewer: 'Brewer' };

export interface ArmsRun {
  seed: number;
  chapter: 1 | 2;
  fight: number;
  slots: (PartId | null)[];
  bag: PartId[];
  carriers: CarrierId[];
  /** Fights side by side, by pair. */
  time: Record<string, number>;
  foes: Foe[];
  health: number;
  most: number;
  /** What marrow hooks have added. */
  bonus: number;
  offer: PartId[] | null;
  /** Parts still to pick before this fight. */
  picks: number;
  strikes: number;
  best: number;
  bestChain: number;
  /** What your own chapter one choices have cost you in chapter two, by reason. */
  toll: Record<string, number>;
  news: string;
  over: 'won' | 'lost' | null;
}

export interface Beat {
  /** The slot that went off, or -1 when poison does its work. */
  slot: number;
  hits: { uid: number; n: number; burn?: boolean }[];
  total: number;
  count: number;
  times: number;
  foes: Record<number, { hp: number; poison: number }>;
}
export interface Strike {
  beats: Beat[];
  total: number;
  count: number;
  foes: Foe[];
  bonus: number;
}

const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const friendly = (run: ArmsRun, a: number, b: number) => (run.time[pair(run.carriers[a]!, run.carriers[b]!)] ?? 0) >= ARMS.friendAfter;
/** Friends standing right beside a carrier. */
export const friendsBeside = (run: ArmsRun, c: number) => [c - 1, c + 1].filter((o) => o >= 0 && o < 4 && friendly(run, c, o));
export const friendTimes = (run: ArmsRun, c: number) => ARMS.friend[run.chapter - 1]! ** friendsBeside(run, c).length;
/** In chapter two a giant grabs one carrier for every third strike. You see who before you strike. */
export const grabbed = (run: ArmsRun): number | null => (run.chapter === 2 && !run.offer && !run.over && run.strikes % 3 === 1 ? Math.floor(createRng(run.seed * 13 + run.strikes)() * 4) : null);
/** Carriers whose parts do nothing this strike: whoever is grabbed, and the friends who hold on to them. */
export function silent(run: ArmsRun): number[] {
  const c = grabbed(run);
  return c === null ? [] : [c, ...friendsBeside(run, c)];
}
/** Against giants, friends will not be parted. */
export function canSwap(run: ArmsRun, a: number, b: number): boolean {
  if (run.chapter === 1) return true;
  const next = swapCarriers(run, a, b);
  const pairs = (r: ArmsRun) => [0, 1, 2].filter((c) => friendly(r, c, c + 1)).map((c) => pair(r.carriers[c]!, r.carriers[c + 1]!));
  return pairs(run).every((p) => pairs(next).includes(p));
}
export function swapCarriers(run: ArmsRun, a: number, b: number): ArmsRun {
  const carriers = [...run.carriers];
  [carriers[a], carriers[b]] = [carriers[b]!, carriers[a]!];
  return { ...run, carriers };
}

const apart = (a: string, b: string) => {
  const [q, r] = a.split(',').map(Number) as [number, number];
  const [x, y] = b.split(',').map(Number) as [number, number];
  return (Math.abs(q - x) + Math.abs(r - y) + Math.abs(q + r - x - y)) / 2;
};

export function strike(run: ArmsRun, target: number): Strike {
  const foes = run.foes.map((f) => ({ ...f }));
  const second = run.chapter === 2;
  const quiet = silent(run);
  const parts = run.slots.map((p, i) => (quiet.includes(i % 4) ? null : p));
  const bond = [0, 1, 2, 3].map((c) => friendTimes(run, c));
  const has = (id: PartId) => parts.filter((p) => p === id).length;
  const live = () => foes.filter((f) => f.hp > 0);
  const nearest = (from: Foe, not: number[] = []) => live().filter((f) => !not.includes(f.uid)).sort((a, b) => apart(a.cell, from.cell) - apart(b.cell, from.cell) || a.hp - b.hp)[0];
  const beats: Beat[] = [];
  let bonus = run.bonus;
  let total = 0;
  let count = 0;
  let times = has('light') ? 1.5 ** run.slots.filter((p) => p === null).length : 1;
  let again = 0;
  let rammed = false;
  let hits: Beat['hits'] = [];

  function hurt(foe: Foe, n: number, burn = false, depth = 0) {
    if (foe.hp <= 0) return;
    const dealt = Math.max(0, Math.round(n) - (burn ? 0 : foe.hide));
    hits.push({ uid: foe.uid, n: dealt, burn });
    total += dealt;
    const left = dealt - foe.hp;
    foe.hp = Math.max(0, foe.hp - dealt);
    if (foe.hp > 0) return;
    bonus += 2 * has('hook');
    again += has('spring');
    if (has('puffShell') && foe.poison) for (const f of live()) if (apart(f.cell, foe.cell) === 1 && !f.clean) f.poison += foe.poison;
    if (has('split') && left > 0 && depth < 20) {
      const next = nearest(foe);
      if (next) hurt(next, left + next.hide, false, depth + 1);
    }
  }
  const snap = (slot: number) => {
    beats.push({ slot, hits, total, count, times, foes: Object.fromEntries(foes.map((f) => [f.uid, { hp: f.hp, poison: f.poison }])) });
    hits = [];
  };

  function swing(first: Foe): Foe {
    let foe = first;
    let lens = 1;
    let links = 0;
    const goOff = (i: number, lit = i) => {
      const id = parts[i];
      if (!id || count >= ARMS.mostParts) return;
      if (foe.hp <= 0) foe = nearest(foe) ?? foe;
      if (id === 'echoShell') {
        if (i > 0) {
          count++;
          goOff(i - 1, i);
        }
        return;
      }
      count++;
      if (has('drum') && count % ARMS.drumEvery === 0) times *= 2;
      const all = [foe, ...live().filter((f) => f !== foe && apart(f.cell, foe.cell) === 1).sort((a, b) => a.hp - b.hp).slice(0, links)];
      const x = lens * (id === 'amber' ? 1 : bond[i % 4]!);
      if (id === 'amber') lens *= 2;
      else if (!['cord', 'split', 'spring', 'hook', 'puffShell', 'drum', 'light', 'numb'].includes(id)) lens = 1;
      const hit = (n: number) => all.forEach((f) => hurt(f, (n + bonus) * x * times));
      if (id === 'point') hit(5);
      if (id === 'loose') for (let k = 0; k < 5; k++) hit(1);
      if (id === 'wound') hit(run.most - run.health);
      if (id === 'rib') live().forEach((f) => hurt(f, (2 + bonus) * x * times));
      if (id === 'numb') all.forEach((f) => (f.numb = true));
      if (id === 'quill') hit(2 * count);
      if (id === 'spore') all.forEach((f) => (f.poison += f.clean ? 0 : Math.round(3 * x)));
      if (id === 'rot') all.forEach((f) => (f.poison = Math.min(1e15, Math.round(f.poison * 2 * x))));
      if (id === 'cord') links += 1;
      if (id === 'borer') {
        hit(20);
        all.forEach((f) => (f.hide = Math.max(0, f.hide - 4)));
      }
      if (id === 'ram' && !rammed) {
        rammed = true;
        hit(90);
      }
      if (id === 'ember')
        all.forEach((f) => {
          hurt(f, (3 + bonus) * x * times, second);
          if (f.poison) for (const g of [f, ...live().filter((o) => o !== f && apart(o.cell, f.cell) === 1)]) hurt(g, f.poison * x * times, true);
        });
      snap(lit);
    };
    for (let i = 0; i < parts.length; i++) if (live().length) goOff(i);
    return foe;
  }

  let at = swing(foes.find((f) => f.uid === target)!);
  while (again > 0 && live().length && count < ARMS.mostParts) {
    again--;
    at = swing(nearest(at)!);
  }
  if (live().some((f) => f.poison)) {
    for (const f of live()) if (f.poison) hurt(f, f.poison, true);
    snap(-1);
  }
  if (second) for (const f of foes) f.poison = Math.floor(f.poison / 2);
  return { beats, total, count, foes: foes.filter((f) => f.hp > 0), bonus };
}

/** What this world does not have. Each new game leans a different way. */
export function missing(seed: number): PartId[] {
  const rng = createRng(seed * 19 + 5);
  const pool = PARTS.filter((p) => !p.second && !['point', 'spore'].includes(p.id)).map((p) => p.id);
  return [1, 2, 3, 4, 5].map(() => pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
}

function offerFor(run: ArmsRun): PartId[] {
  const rng = createRng(run.seed * 7717 + run.chapter * 503 + run.fight * 89 + run.picks * 7919);
  const own = [...run.slots, ...run.bag];
  const gone = missing(run.seed);
  const pool = PARTS.filter((p) => !gone.includes(p.id) && !(p.one && own.includes(p.id)) && (run.chapter === 2 ? p.second || p.later === 'helps' : !p.second)).map((p) => p.id);
  const out: PartId[] = run.chapter === 2 ? [run.fight % 2 ? 'borer' : 'ram'] : [];
  while (out.length < 3) {
    const id = pool[Math.floor(rng() * pool.length)]!;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

const KINDS: [KindId, string][] = [['puffcap', 'Puffcap'], ['glowBeetle', 'Glow beetle'], ['vineSnake', 'Vine snake'], ['boar', 'Moss-backed boar'], ['deer', 'Hollow deer'], ['mossLynx', 'Moss lynx'], ['mossBoar', 'Moss boar']];

/** From the third fight on, some creatures ask for a different answer. */
function traitsOf(kind: KindId, fight: number, hit: number): Pick<Foe, 'hide' | 'hit' | 'clean'> {
  const on = fight >= 3;
  return { hide: on && kind === 'glowBeetle' ? 2 * fight : 0, clean: on && kind === 'puffcap', hit: on && kind === 'mossLynx' ? hit * 2 : hit };
}

function foesFor(run: ArmsRun): Foe[] {
  if (run.chapter === 2) {
    const g = ARMS.giants[run.fight - 1]!;
    const part = (uid: number, name: string, kind: KindId, cell: string, hp: number, hit: number, boss = false): Foe => ({ uid, name, kind, cell, hp, max: hp, poison: 0, hide: ARMS.hide, hit, boss });
    return [part(1, 'Left leg', 'feedRoot', '-1,1', g.leg, g.hit), part(2, 'Right leg', 'feedRoot', '1,0', g.leg, g.hit), part(3, g.name, 'mossBoar', '0,0', g.body, g.hit, true)];
  }
  const rng = createRng(run.seed * 61 + run.fight * 17);
  const w = ARMS.waves[run.fight - 1]!;
  const last = run.fight === ARMS.fights;
  // Grow a clump outward from the middle, so most creatures stand beside others.
  const taken = ['0,0'];
  while (taken.length < w.n) {
    const open = CELLS.filter((c) => !taken.includes(c) && beside(c).some((n) => taken.includes(n)));
    taken.push(open[Math.floor(rng() * open.length)]!);
  }
  return taken.map((cell, i) => {
    if (last && i === 0) return { uid: 1, name: "The living giant's mind", kind: 'orchid', cell, hp: ARMS.mind.hp, max: ARMS.mind.hp, poison: 0, hide: 6, hit: ARMS.mind.hit, boss: true };
    const [kind, name] = KINDS[Math.floor(rng() * Math.min(KINDS.length, 2 + run.fight))]!;
    const hp = Math.round(w.hp * (0.75 + rng() * 0.5));
    return { uid: i + 1, name, kind, cell, hp, max: hp, poison: 0, ...traitsOf(kind, run.fight, w.hit) };
  });
}

export function newArms(seed: number): ArmsRun {
  const run: ArmsRun = { seed, chapter: 1, fight: 1, slots: ['point', 'spore', null, null, null], bag: [], carriers: ['hunter', 'mason', 'spotter', 'brewer'], time: {}, foes: [], health: ARMS.health, most: ARMS.health, bonus: 0, offer: null, picks: 2, strikes: 0, best: 0, bestChain: 0, news: '', over: null, toll: {} };
  return { ...run, foes: foesFor(run), offer: offerFor(run) };
}

export function take(run: ArmsRun, id: PartId | null): ArmsRun {
  const next: ArmsRun = { ...run, offer: null, slots: [...run.slots], bag: [...run.bag], news: '' };
  if (id) {
    const free = next.slots.indexOf(null);
    if (free >= 0) next.slots[free] = id;
    else next.bag.push(id);
  }
  next.picks--;
  if (next.picks > 0) return { ...next, offer: offerFor(next) };
  return next;
}

/** Places are slot numbers, and past the last slot, the bag. */
export function move(run: ArmsRun, a: number, b: number): ArmsRun {
  const all: (PartId | null)[] = [...run.slots, ...run.bag, null];
  [all[a], all[b]] = [all[b] ?? null, all[a] ?? null];
  return { ...run, slots: all.slice(0, run.slots.length), bag: all.slice(run.slots.length).filter((p): p is PartId => p !== null) };
}

/** What your own parts cost you each turn against giants. */
export function costOf(run: ArmsRun): number {
  if (run.chapter === 1) return 0;
  const own = (id: PartId) => run.slots.filter((p) => p === id).length;
  return 2 * (own('spore') + own('rot')) + 3 * own('cord');
}
export const incoming = (run: ArmsRun, foes = run.foes) => foes.reduce((n, f) => n + (f.numb ? 0 : f.hit), 0) + (run.chapter === 2 && foes.length ? 3 * run.slots.filter((p) => p === 'hook').length : 0);

export function settle(run: ArmsRun, s: Strike): ArmsRun {
  const next: ArmsRun = { ...run, foes: s.foes.map((f) => ({ ...f, numb: false })), bonus: s.bonus, strikes: run.strikes + 1, best: Math.max(run.best, s.total), bestChain: Math.max(run.bestChain, s.count) };
  const lost = incoming(run, s.foes) + costOf(run);
  next.health = Math.max(0, run.health - lost);
  if (run.chapter === 2) {
    const own = (id: PartId) => run.slots.filter((p) => p === id).length;
    const pay = (why: string, n: number) => n > 0 && (next.toll = { ...next.toll, [why]: (next.toll[why] ?? 0) + n });
    pay('Health lost to your own spores', 2 * (own('spore') + own('rot')));
    pay('Health lost to pale silk cords', 3 * own('cord'));
    if (s.foes.length) pay('Health lost to marrow hooks', 3 * own('hook'));
  }
  next.news = lost ? `You lost ${lost} health.` : '';
  if (next.health <= 0) return { ...next, over: 'lost' };
  if (run.chapter === 2) {
    const mates = silent(run).slice(1).flatMap((c) => [c, c + 4]).filter((i) => run.slots[i]).length;
    if (mates) next.toll = { ...next.toll, 'Parts lost to friends holding on': (next.toll['Parts lost to friends holding on'] ?? 0) + mates };
  }
  if (s.foes.length) return next;
  if (run.chapter === 1) {
    next.time = { ...run.time };
    for (const c of [0, 1, 2]) {
      const k = pair(run.carriers[c]!, run.carriers[c + 1]!);
      next.time[k] = (next.time[k] ?? 0) + 1;
    }
  }
  const fights = run.chapter === 1 ? ARMS.fights : ARMS.giants.length;
  if (run.fight === fights) return { ...next, over: 'won' };
  next.fight = run.fight + 1;
  next.picks = 2;
  next.health = Math.min(run.most, next.health + ARMS.mend);
  const made = [0, 1, 2].filter((c) => friendly(next, c, c + 1) && !friendly(run, c, c + 1)).map((c) => `${CARRIERS[run.carriers[c]!]} and ${CARRIERS[run.carriers[c + 1]!]} are friends now.`);
  next.news = [`Cleared. You mend ${next.health - Math.max(0, run.health - lost)} health.`, ...made].join(' ');
  if (run.chapter === 1) while (next.slots.length < ARMS.slots[next.fight - 1]!) next.slots = [...next.slots, null];
  return { ...next, foes: foesFor(next), offer: offerFor(next) };
}

export function toSecond(run: ArmsRun): ArmsRun {
  const slots = [...run.slots];
  while (slots.length < 8) slots.push(null);
  const next: ArmsRun = { ...run, chapter: 2, fight: 1, slots, foes: [], health: 60, most: 60, over: null, best: 0, bestChain: 0, strikes: 0, picks: 2, news: '', toll: {} };
  return { ...next, foes: foesFor(next), offer: offerFor(next) };
}

export function readyArms(seed: number, wild: boolean): ArmsRun {
  const run = newArms(seed);
  return toSecond({ ...run, time: wild ? { 'hunter|mason': 5, 'mason|spotter': 5, 'brewer|spotter': 5 } : {}, bonus: wild ? 8 : 4, slots: wild ? ['cord', 'spore', 'rot', 'echoShell', 'loose', 'loose', 'spring', 'hook'] : ['point', 'ember', 'amber', 'quill', 'echoShell', 'drum'], bag: wild ? ['puffShell', 'split'] : ['echoShell', 'amber', 'quill'] });
}

/** The last fight of chapter one with a weapon that has already broken the game. */
export function lateArms(seed: number): ArmsRun {
  const run: ArmsRun = { ...newArms(seed), fight: 7, time: { 'hunter|mason': 5, 'mason|spotter': 5, 'brewer|spotter': 5 }, slots: ['amber', 'echoShell', 'amber', 'echoShell', 'spring', 'drum', 'quill', null], bag: ['spore', 'hook'], picks: 1 };
  return { ...run, foes: foesFor(run), offer: offerFor(run) };
}
