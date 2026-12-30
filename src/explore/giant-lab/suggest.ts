import { createRng } from '../../rng';
import type { Piece } from '../giant-fights/fight';
import { pieceDef } from '../giant-fights/pieces';
import { WAYS, isMachine as isMachinePart, type PartId } from '../run/parts';
import { PLAYS, type PlayId } from './ground';
import { begin, blowTimes, canGrab, canStep, drop, faceAfter, handsOf, isBeaten, isMachine, leftOf, lossesOf, machinesOn, mostHealth, needNow, openLab, peopleOn, planOf, stockOf, strike, waitingMachines, waitingPeople, type Lab, type Plan } from './lab';
import { LAB, MOODS, POOL, STAGES, type VersionId } from './versions';

// Suggest, and the scripted players that test the lab. Both try many small changes to the board and keep what scores best.
// A tactic is only a different idea of what is worth doing.

export interface Tactic {
  id: string;
  name: string;
  /** What it builds its team around: how much more it wants from a piece's harm and calm. */
  likes?(id: PartId): number;
  /** Before the fight: harm or calm only counts this much. */
  harm?: number;
  calm?: number;
  /** How much it minds losing health. */
  pain?: number;
  /** What it may do between rounds. */
  moves?: boolean;
  chooses?: boolean;
  /** Puts people and parts anywhere. */
  random?: boolean;
  /** Saves up, and goes all out every nth round. */
  every?: number;
  /** Calms it to sleep first, then goes for harm. */
  lull?: boolean;
}

const TRIES = { setup: 420, round: 170 };

/** What a strike is worth now, in shares of the whole fight, and what it costs. */
function score(f: Lab, t: Tactic): number {
  const plan = planOf(f);
  const { foe } = plan;
  const { rules } = f.set;
  if (f.begun && isBeaten(rules, foe)) return 100;
  const [h, c] = [(t.harm ?? 1) * (plan.harm / f.foe.most), (t.calm ?? 1) * (plan.calm / f.foe.need)];
  let n: number;
  if (rules.stages && f.begun) {
    n = 3 * (leftOf(rules, f.foe) - leftOf(rules, foe)) + 0.1 * Math.max(h, c);
    // Near misses count a little, so the search has something to climb.
    if (f.foe.stage === 1) n += 0.04 * plan.beats.reduce((s, b) => s + Math.min(1, Math.max(b.harm, b.calm) / f.set.big), 0) / STAGES.plates;
  } else if (rules.stages) n = Math.max(h, c) + 0.5 * Math.min(h, c) + 0.03 * plan.beats.reduce((s, b) => s + Math.floor(Math.max(b.harm, b.calm) / f.set.big), 0);
  else {
    // The bar that is closer to done counts the most.
    const [left, need] = rules.endless ? [1, 1] : [Math.max(0.05, f.foe.health / f.foe.most), Math.max(0.05, 1 - f.foe.calm / needNow(f.foe))];
    const [hh, cc] = [h / left, c / need];
    n = Math.max(hh, cc) + 0.35 * Math.min(hh, cc);
  }
  n += (0.7 * plan.foe.poison) / f.foe.most;
  if (t.likes) n += plan.beats.reduce((s, b) => s + (b.id === 'poison' ? 1 : t.likes!(b.id)) * (b.harm / f.foe.most + b.calm / f.foe.need), 0);
  if (rules.mood && f.begun) {
    // Asleep is worth a lot when there is harm to follow, and furious hurts.
    n += plan.harm / f.foe.most > plan.calm / f.foe.need ? -0.03 : 0.03;
  }
  const losses = Object.entries(lossesOf(f, plan));
  const pain = losses.reduce((s, [k, x]) => s + (x >= f.health[k] ? (isMachine(k) ? 0.12 : 0.22) : (x / mostHealth(f, k)) * (isMachine(k) ? 0.03 : 0.09)), 0);
  n -= (t.pain ?? 1) * pain;
  if (rules.pool && f.begun) n += 0.007 * Math.min(plan.energy, 15);
  if (rules.stamina && f.begun) n += 0.003 * Object.values(plan.stamina).reduce((s, x) => s + x, 0);
  if (rules.turns && f.begun) {
    // Where people will stand once it has turned.
    const g = { ...f, face: faceAfter(f, plan) };
    n += 0.15 * (planOf(g).harm / f.foe.most + planOf(g).calm / f.foe.need);
  }
  if (rules.ground) n -= 0.04 * peopleOn(f).filter((k) => f.cracks.includes(f.at[k])).length;
  return n;
}

/** Puts whatever is left in the inventory anywhere it fits. */
function fill(f: Lab, rng: () => number): Lab {
  const free = () => f.set.board.spots.map((_, i) => i).filter((i) => !Object.values(f.at).includes(i));
  const any = <T,>(from: T[]) => from[Math.floor(rng() * from.length)];
  for (const key of waitingPeople(f)) f = drop(f, { key }, { spot: any(free()), side: 0 });
  while (machinesOn(f).length < LAB.machines && waitingMachines(f).length) f = drop(f, { key: any(waitingMachines(f)) }, { spot: any(free()), side: 0 });
  const packs = !!f.set.rules.stamina;
  for (let n = 0; n < 60; n++) {
    const stock = stockOf(f);
    const people = peopleOn(f).filter((k) => packs || handsOf(f, k).some((x) => !x));
    if (!stock.length || !people.length) break;
    f = drop(f, { part: any(stock).id }, { spot: f.at[any(people)], side: rng() < 0.5 ? 0 : 1 });
  }
  return f;
}

function change(f: Lab, t: Tactic, rng: () => number, keep: Set<string>): Lab {
  const any = <T,>(from: T[]) => from[Math.floor(rng() * from.length)];
  const { rules } = f.set;
  const spots = f.set.board.spots.length;
  if (!f.begun) {
    const people = peopleOn(f);
    const what = rng();
    if (what < 0.45) {
      const hands = people.flatMap((who) => handsOf(f, who).flatMap((part, slot) => (part ? [{ part, from: { who, slot } }] : [])));
      if (hands.length) {
        const p = any(hands);
        const stock = stockOf(f);
        if (stock.length && rng() < 0.4) {
          const g = drop(f, p, 'inventory');
          return fill(drop(g, { part: any(stock).id }, { spot: f.at[p.from.who], side: p.from.slot }), rng);
        }
        const to = { spot: f.at[any(people)], side: rng() < 0.5 ? 0 : 1 };
        const g = drop(f, p, to);
        if (g !== f || !rules.stamina) return g;
        // Packs are full: trade one for another.
        const o = any(hands);
        if (o.from.who === p.from.who) return f;
        const bare = drop(drop(f, p, 'inventory'), o, 'inventory');
        return fill(drop(drop(bare, { part: p.part }, { spot: f.at[o.from.who], side: 0 }), { part: o.part }, { spot: f.at[p.from.who], side: 0 }), rng);
      }
    }
    const machines = machinesOn(f).filter((k) => !keep.has(k));
    if (what < 0.57 && machines.length && waitingMachines(f).length) {
      const old = any(machines);
      return drop(drop(f, { key: old }, 'inventory'), { key: any(waitingMachines(f)) }, { spot: f.at[old], side: 0 });
    }
    return drop(f, { key: any(Object.keys(f.at).filter((k) => !keep.has(k)).concat(people.slice(0, 1))) }, { spot: Math.floor(rng() * spots), side: 0 });
  }
  const what = rng();
  if (rules.plays && what < 0.3) {
    const ready = PLAYS.filter((p) => !f.rests[p.id]);
    const play = any(ready).id;
    let path = f.path;
    if (play === 'path') {
      path = [any(Object.values(f.at))];
      for (let i = 0; i < 7; i++) {
        const near = f.set.board.beside[path.at(-1)!].filter((s) => canStep(f, path, s));
        const full = near.filter((s) => Object.values(f.at).includes(s));
        if (!near.length) break;
        path = [...path, any(full.length ? full : near)];
      }
    }
    return { ...f, play, path };
  }
  if (rules.choose && t.chooses !== false && (what < 0.55 || t.moves === false)) {
    const all = Object.keys(f.at).flatMap((k) => handsOf(f, k).flatMap((id, i) => (id ? [`${k}.${i}`] : [])));
    const k = any(all);
    let off = { ...f.off, [k]: !f.off[k] };
    // One in, another out, where they share a budget.
    if ((rules.pool || rules.stamina) && rng() < 0.5) off = { ...off, [any(all)]: true };
    return { ...f, off };
  }
  if (t.moves === false) return f;
  const people = peopleOn(f).filter((k) => canGrab(f, { key: k } as Piece));
  // Now and then someone goes back, which frees a move.
  const who = any(people);
  return drop(f, { key: who }, { spot: rng() < 0.2 ? f.from[who] : Math.floor(rng() * spots), side: 0 });
}

export const SUGGEST: Tactic = { id: 'suggest', name: 'Suggest' };

/** Suggest. Before the fight it fills the board and improves it, and leaves machines and people the player placed where they are the first time. */
export function suggest(f: Lab, t: Tactic = SUGGEST, tries = f.begun ? TRIES.round : TRIES.setup, starts = f.begun ? 1 : 2): Lab {
  if (f.over) return f;
  const isEmpty = !Object.keys(f.at).length;
  const isFull = !waitingPeople(f).length;
  const keep = new Set(isEmpty || isFull ? [] : Object.keys(f.at));
  let [best, top] = [f, -Infinity];
  for (let n = 0; n < starts; n++) {
    const rng = createRng(f.set.deal * 7919 + f.round * 77 + n * 1009 + 5);
    let now = f.begun ? f : fill(f, rng);
    if (t.random && !f.begun) return now;
    let s = score(now, t);
    for (let i = 0; i < tries; i++) {
      let g = change(now, t, rng, keep);
      if (rng() < 0.35) g = change(g, t, rng, keep);
      if (g === now) continue;
      const x = score(g, t);
      if (x >= s) [now, s] = [g, x];
    }
    if (s > top) [best, top] = [now, s];
  }
  return best;
}

/** Rounds it is judged by. */
const SIZING = 7;
const sizes = new Map<number, { power: number; big: number }>();
/** How strong a team is: what it does in a round under the shared rules, when Suggest plays it. Every version's giant is sized by it. */
export function sizeUp(deal: number): { power: number; big: number } {
  const old = sizes.get(deal);
  if (old) return old;
  const first = suggest(openLab('C2', deal, 1000, 50, { size: 5, moves: 3 }));
  const plan = planOf(first);
  const beats = plan.beats.map((x) => Math.max(x.harm, x.calm)).sort((x, y) => y - x);
  // Some teams grow during a fight, by poison or by wounds, so it goes by how they do over a few rounds against a giant that never falls.
  let f = begin(suggest(openLab('C2', deal, Math.max(plan.harm, plan.calm * 1.2), 50, { size: 6, moves: 3, endless: true })));
  let [harm, calm] = [0, 0];
  for (let i = 0; i < SIZING && !f.over; i++) {
    f = suggest(f);
    const hit = planOf(f);
    harm += hit.harm;
    calm += hit.calm * 1.2;
    f = strike(f);
  }
  const out = { power: (Math.max(harm, calm) + 0.35 * Math.min(harm, calm)) / SIZING, big: Math.max(20, Math.round((beats[3] ?? 40) / 10) * 10) };
  sizes.set(deal, out);
  return out;
}
export function openFor(version: VersionId, deal: number): Lab {
  const { power, big } = sizeUp(deal);
  return openLab(version, deal, power, big);
}

// ---- the scripted players ----

const FIGHT = (id: PartId) => (pieceDef(id).kind === 'fight' ? 1 : 0);
export const SETUPS: Tactic[] = [
  { id: 'fight', name: 'Fight pieces', likes: FIGHT, calm: 0.2 },
  { id: 'silk', name: 'Silk pieces', likes: (id) => (pieceDef(id).kind === 'silk' ? 1 : 0), harm: 0.2 },
  { id: 'machines', name: 'Machines', likes: (id) => (isMachinePart(id) ? 2 : 0) },
  { id: 'hands', name: 'No machines first', likes: (id) => (isMachinePart(id) ? -0.7 : 0.5) },
  { id: 'mixed', name: 'Harm and calm together', harm: 1.5, calm: 1.5 },
  { id: 'safe', name: 'Safety first', pain: 4 },
  { id: 'reckless', name: 'Strike only', pain: 0 },
  { id: 'random', name: 'Anything anywhere', random: true },
];
export interface Played {
  /** For each round, what the version was doing. */
  notes: string[];
  won: boolean;
  how?: string;
  rounds: number;
  camp: number;
  fell: number;
  /** Share of all it did that came from its best kind of piece. */
  top: number;
  topId: string;
  /** Share of all it did that came from the best single strike. */
  best: number;
  f: Lab;
}
export function playOut(version: VersionId, deal: number, t: Tactic, more: Partial<Tactic> = {}, open: Lab = openFor(version, deal)): Played {
  const mine = { ...t, ...more };
  let f = begin(open.begun ? open : suggest(open, mine));
  const notes: string[] = [];
  while (!f.over) {
    const every = mine.every;
    if (mine.lull) Object.assign(mine, f.mood === 0 ? { harm: 1.5, calm: 0.1 } : f.mood === 4 ? { harm: 0.3, calm: 1.5 } : { harm: 0.15, calm: 1.5 });
    let g = mine.moves === false && !f.set.rules.choose && !f.set.rules.plays ? f : suggest(f, { ...mine, random: false });
    if (every && f.round % every && f.set.rules.choose) {
      const all = Object.keys(f.at).flatMap((k) => handsOf(f, k).map((_, i) => [`${k}.${i}`, true]));
      g = suggest({ ...f, off: Object.fromEntries(all) }, { ...mine, random: false, chooses: false });
    }
    else if (every) g = suggest({ ...f, off: {} }, { ...mine, random: false });
    const r = g.set.rules;
    notes.push(r.stages ? `stage ${g.foe.stage}` : r.mood ? MOODS[g.mood].name : r.plays ? g.play : r.pool ? (g.energy - planOf(g).energy >= POOL.allIn ? 'all in' : planOf(g).energy >= 8 ? 'saves' : 'spends') : r.tricks ? `times ${planOf(g).trickTimes.toFixed(1)}` : '');
    f = strike(g);
  }
  const all = Object.entries(f.did).sort((a, b) => b[1] - a[1]);
  const sum = all.reduce((n, [, x]) => n + x, 0) || 1;
  return { won: f.over.won, how: f.over.how, rounds: f.round, camp: f.camp, fell: f.fell.length, top: (all[0]?.[1] ?? 0) / sum, topId: all[0]?.[0] ?? '', best: f.best / sum, f, notes };
}
export { WAYS, blowTimes, type Plan, type PlayId };
