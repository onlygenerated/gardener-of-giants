import { createRng, type Rng } from '../../rng';
import { GUN_OPENS, TRUST_NEEDED, daysLeft, isHurt, speaks, strength, type Engine, type Game } from './roads';

// The three ways chapter one ends, one for each road. Each is its own small game. Rules only.

// ---------------------------------------------------------------- Fight: climb it and cut the harness

export type Move = 'stomp' | 'shake' | 'swat' | 'still';
export const MOVES: Record<Move, { name: string; line: string }> = {
  stomp: { name: 'Stomp', line: 'Hits anyone at its feet' },
  shake: { name: 'Shake', line: 'Throws climbers down one step' },
  swat: { name: 'Swat', line: 'Its rider strikes at the back and neck' },
  still: { name: 'Still', line: 'Nothing. Your chance' },
};
export const STAGES = [
  { name: 'Feet', mult: 0.5 },
  { name: 'Side', mult: 1 },
  { name: 'Back', mult: 1.5 },
  { name: 'Neck', mult: 3 },
];
export interface Climb {
  seed: number; round: number; rounds: number; stage: number; half: boolean; hearts: number; maxHearts: number;
  harness: number; maxHarness: number; grip: boolean; now: Move; next: Move; last: string; hit: number; hurt: boolean;
  strength: number; weak: boolean; prize: number; cracked: boolean; drowsy: boolean; climbs: number; /** Turns the snares will still hold it. */ snares: number; over: 'won' | 'lost' | null;
}
const MIX: Record<number, [Move, number][]> = {
  0: [['stomp', 0.45], ['still', 0.4], ['shake', 0.15]],
  1: [['shake', 0.45], ['still', 0.4], ['stomp', 0.15]],
  2: [['shake', 0.35], ['swat', 0.3], ['still', 0.35]],
  3: [['swat', 0.4], ['shake', 0.25], ['still', 0.35]],
};
function roll(rng: Rng, stage: number, drowsy = false): Move {
  if (drowsy && rng() < 0.3) return 'still';
  let r = rng();
  for (const [m, w] of MIX[stage]) if ((r -= w) < 0) return m;
  return 'still';
}
export function startClimb(g: Game): Climb {
  const rng = createRng(g.seed * 17 + g.day);
  const max = g.raided ? 460 : 640;
  const sleepy = g.nature === 'drowsy';
  const hearts = g.people.filter((p) => !isHurt(g, p)).length + 2 + (g.rein ? 2 : 0);
  const guns = g.engines.filter((e) => e !== 'snare').length;
  const snares = g.engines.length - guns;
  return {
    seed: g.seed * 17 + g.day, round: 1, rounds: 11 + Math.min(4, Math.floor(daysLeft(g) / 3)), stage: 0, half: false, hearts, maxHearts: hearts,
    harness: Math.max(60, max - guns * GUN_OPENS), maxHarness: max, grip: false, snares: Math.max(0, snares - 2), now: snares > 0 ? 'still' : roll(rng, 0, sleepy), next: snares > 1 ? 'still' : roll(rng, 1, sleepy),
    last: guns ? `Your engines fire first: ${guns * GUN_OPENS} damage.` : 'It has not noticed you yet.', hit: 0, hurt: false,
    strength: Math.max(1, strength(g)), weak: g.weakSpot || g.people.includes('hunter'), prize: g.prize, cracked: g.nature === 'cracked', drowsy: sleepy,
    climbs: g.people.includes('climber') && g.hooks ? 2 : g.people.includes('climber') || g.hooks ? 1 : 0.5, over: null,
  };
}
export const blow = (c: Climb) => Math.round(c.strength * c.prize * (c.cracked && c.stage === 2 ? 2 : 1) * STAGES[c.stage].mult * (c.weak ? 1.5 : 1) * (c.grip ? 2 : 1));
/** What the giant's move does to you, if you do this. */
export function danger(c: Climb, act: 'climb' | 'strike' | 'hold', stage = c.stage): string | null {
  if (act === 'hold') return null;
  if (c.now === 'stomp' && stage === 0) return 'Lose 2 hearts';
  if (c.now === 'shake' && stage > 0) return 'Lose 1 heart, fall 1 step';
  if (c.now === 'swat' && stage > 1) return 'Lose 2 hearts';
  return null;
}
export function climbTo(c: Climb): number {
  if (c.climbs >= 1) return Math.min(3, c.stage + c.climbs);
  return c.half ? Math.min(3, c.stage + 1) : c.stage;
}
export function climbStep(old: Climb, act: 'climb' | 'strike' | 'hold'): Climb {
  if (old.over) return old;
  const c = { ...old, hit: 0, hurt: false };
  const rng = createRng(c.seed * 131 + c.round * 7 + 3);
  if (act === 'strike') {
    c.hit = blow(c);
    c.harness = Math.max(0, c.harness - c.hit);
    c.grip = false;
    c.last = `${c.hit} damage to the harness.`;
  }
  if (act === 'climb') {
    const to = climbTo(c);
    c.half = c.climbs < 1 && !c.half;
    c.last = to > c.stage ? `Up to its ${STAGES[to].name.toLowerCase()}.` : 'Halfway up. No hooks, so it takes two tries.';
    c.stage = to;
    c.grip = false;
  }
  if (act === 'hold') {
    c.grip = true;
    c.last = 'Held on tight. The next strike hits 2x.';
  }
  if (c.harness <= 0) return { ...c, over: 'won' };
  const harm = danger(c, act);
  if (harm) {
    c.hearts -= c.now === 'shake' ? 1 : 2;
    c.hurt = true;
    c.last += ` ${MOVES[c.now].name}! ${harm}.`;
    if (c.now === 'shake') c.stage--;
    c.half = false;
  }
  c.round++;
  c.now = c.next;
  c.next = c.snares > 0 ? 'still' : roll(rng, c.stage, c.drowsy);
  if (c.snares > 0) c.snares--;
  if (c.hearts <= 0 || c.round > c.rounds) c.over = 'lost';
  return c;
}

// ---------------------------------------------------------------- Trade: walk it with a silk rein

export interface Rein {
  seed: number; step: number; steps: number; tension: number; calm: number; need: number; streak: number; strands: number; maxStrands: number;
  lame: boolean; leans: number[]; hand: number[]; swaps: number; last: string; mood: 'calm' | 'snap' | 'tense'; over: 'won' | 'lost' | null;
}
const leanOf = (rng: Rng, step: number, lame: boolean) => (rng() < 0.5 ? -1 : 1) * (1 + Math.floor(rng() * (lame ? 2 : step < 3 ? 2 : step < 7 ? 4 : 5)));
const pullOf = (rng: Rng) => (rng() < 0.5 ? -1 : 1) * (1 + Math.floor(rng() * 5));
export function startRein(g: Game): Rein {
  const seed = g.seed * 23 + g.day;
  const rng = createRng(seed);
  const strands = Math.min(6, 2 + (speaks(g) ? 1 : 0) + Math.max(0, Math.floor((g.trust - TRUST_NEEDED) / 2)) + g.engines.filter((e) => e === 'snare').length);
  return {
    seed, step: 1, steps: 10 + Math.min(3, Math.floor(daysLeft(g) / 4)), tension: 0, calm: 0, need: Math.ceil(((g.nature === 'homesick' ? 7 : 10) - (g.weakSpot ? 1 : 0)) / g.prize), lame: g.nature === 'lame', streak: 0, strands, maxStrands: strands,
    leans: [0, 1, 2].map((i) => leanOf(rng, i, g.nature === 'lame')), hand: [pullOf(rng), pullOf(rng), -2, 2], swaps: g.people.includes('peddler') ? 2 : 1,
    last: 'The silk is over its horns. It lifts its head.', mood: 'tense', over: null,
  };
}
export const LIMIT = 6;
export function reinStep(old: Rein, card: number | null): Rein {
  if (old.over) return old;
  const c: Rein = { ...old, leans: [...old.leans], hand: [...old.hand] };
  const rng = createRng(c.seed * 71 + c.step * 13 + c.swaps);
  const pull = card === null ? 0 : c.hand[card];
  c.tension += c.leans[0] + pull;
  if (card !== null) c.hand[card] = pullOf(rng);
  if (Math.abs(c.tension) > LIMIT) {
    c.strands--;
    c.tension = 0;
    c.streak = 0;
    c.mood = 'snap';
    c.last = 'A strand snapped, and the rein swung loose.';
  } else if (Math.abs(c.tension) <= 1) {
    c.streak++;
    const n = c.streak >= 3 ? 2 : 1;
    c.calm += n;
    c.mood = 'calm';
    c.last = n === 2 ? 'In step with you. 2 calm.' : 'It walks easy. 1 calm.';
  } else {
    c.streak = 0;
    c.mood = 'tense';
    c.last = 'It leans against the rein.';
  }
  c.step++;
  c.leans = [...c.leans.slice(1), leanOf(rng, c.step + 1, c.lame)];
  if (c.calm >= c.need) c.over = 'won';
  else if (c.strands <= 0 || c.step > c.steps) c.over = 'lost';
  return c;
}
export function reinSwap(old: Rein): Rein {
  if (!old.swaps || old.over) return old;
  const rng = createRng(old.seed * 911 + old.step + old.swaps * 5);
  return { ...old, swaps: old.swaps - 1, hand: old.hand.map(() => pullOf(rng)), last: 'You shift your grip. Four new pulls.' };
}

// ---------------------------------------------------------------- Siege: bring it down before it reaches camp

export type Aim = 'legs' | 'shell' | 'harness';
export type Rider = 'ride' | 'screen' | 'lean';
export const RIDER: Record<Rider, { name: string; line: string; mult: number }> = {
  ride: { name: 'Rides on', line: 'Nothing special', mult: 1 },
  screen: { name: 'Silk screen', line: 'Harness takes 0.4x', mult: 0.4 },
  lean: { name: 'Leans out', line: 'Harness takes 1.6x', mult: 1.6 },
};
const riderOf = (seed: number, turn: number): Rider => { const x = createRng(seed * 37 + turn * 11)(); return x < 0.36 ? 'screen' : x < 0.64 ? 'lean' : 'ride'; };
export interface Gun { kind: Exclude<Engine, 'snare'>; wait: number }
export interface Siege {
  far: number; guns: Gun[]; snares: number; stuck: number; kneel: number; legs: number; maxLegs: number; shell: number; maxShell: number;
  harness: number; maxHarness: number; mult: number; bolt: number; last: string; hit: number; aim: Aim | null; turn: number; /** What its rider is doing now and next. */ now: Rider; next: Rider; seed: number; drowsy: boolean; over: 'won' | 'lost' | null;
}
const HITS: Record<Gun['kind'], { base: number; reload: number } & Record<Aim, number>> = {
  ballista: { base: 14, reload: 2, legs: 1, shell: 0.6, harness: 1.3 },
  thrower: { base: 20, reload: 3, legs: 0.8, shell: 1.6, harness: 0.6 },
};
export function startSiege(g: Game): Siege {
  const harness = g.raided || g.trust >= TRUST_NEEDED ? 480 : 640;
  const seed = g.seed * 5 + g.day;
  return {
    far: 10, guns: g.engines.filter((e): e is Gun['kind'] => e !== 'snare').map((kind) => ({ kind, wait: 0 })), snares: g.engines.filter((e) => e === 'snare').length,
    stuck: 0, kneel: 0, legs: g.nature === 'lame' ? 55 : 110, maxLegs: g.nature === 'lame' ? 55 : 110, shell: g.nature === 'cracked' ? 90 : 180, maxShell: g.nature === 'cracked' ? 90 : 180, harness, maxHarness: harness,
    mult: g.prize * (g.ledge ? 1.5 : 1) * (g.people.includes('gunner') ? 1.3 : 1) * (g.weakSpot || g.people.includes('hunter') ? 1.3 : 1), bolt: g.people.includes('smith') ? 1.5 : 1,
    last: 'There it is, over the far trees.', hit: 0, aim: null, turn: 1, now: riderOf(seed, 1), next: riderOf(seed, 2), seed, drowsy: g.nature === 'drowsy', over: null,
  };
}
export const closeness = (s: Siege) => 0.6 + (10 - s.far) * 0.1;
export function volley(s: Siege, aim: Aim): number {
  const open = s.shell <= 0;
  let sum = 0;
  for (const gun of s.guns) {
    if (gun.wait > 0) continue;
    const h = HITS[gun.kind];
    sum += h.base * h[aim] * (gun.kind === 'ballista' ? s.bolt : 1);
  }
  return Math.round(sum * s.mult * closeness(s) * (s.kneel > 0 ? 1.5 : 1) * (aim === 'harness' ? (open ? 1.5 : 0.3) * RIDER[s.now].mult : 1));
}
export function siegeStep(old: Siege, act: Aim | 'wait' | 'snare'): Siege {
  if (old.over) return old;
  const s: Siege = { ...old, guns: old.guns.map((g) => ({ ...g })), hit: 0, aim: null };
  if (act === 'snare') {
    if (!s.snares) return old;
    s.snares--;
    s.stuck += 2;
    s.last = 'The snare pulls tight. It is stuck for 2 turns.';
    return s;
  }
  let fired = false;
  if (act !== 'wait') {
    s.hit = volley(s, act);
    s.aim = act;
    for (const g of s.guns) if (g.wait === 0) { g.wait = HITS[g.kind].reload; fired = true; }
    if (act === 'legs') s.legs -= s.hit;
    if (act === 'shell') s.shell = Math.max(0, s.shell - s.hit);
    if (act === 'harness') s.harness = Math.max(0, s.harness - s.hit);
    s.last = fired ? `${s.hit} damage to the ${act}.` : 'Nothing was loaded.';
    if (act === 'shell' && s.shell === 0 && old.shell > 0) s.last += ' The shell splits open.';
  } else s.last = 'You hold fire and let it come closer.';
  if (s.harness <= 0) return { ...s, over: 'won' };
  let down = false;
  if (s.legs <= 0) {
    s.kneel = 3;
    s.maxLegs = Math.round(s.maxLegs * 1.6);
    s.legs = s.maxLegs;
    s.last += ' It falls to its knees for 2 turns.';
    down = true;
  }
  if (s.kneel > 0) s.kneel--;
  else if (s.stuck > 0) s.stuck--;
  else if (!down) {
    if (s.drowsy && s.turn % 4 === 0) s.last += ' It stops to rest.';
    else s.far--;
  }
  for (const g of s.guns) if (g.wait > 0) g.wait--;
  s.turn++;
  s.now = s.next;
  s.next = riderOf(s.seed, s.turn + 1);
  if (s.far <= 0) s.over = 'lost';
  return s;
}
