import { armorOf } from '../../econ/inside';
import { createRng } from '../../rng';
import { FIGHT, isBeaten, runSlots, struck, type Slot, type Strike } from '../run/fight';
import { NATURES, RUN, foeOf, hasCounter, holdOf, isFriends, isMachineKey, natureOf, type RunEcon } from '../run/giant';
import { P, WAYS, partDef, type PartId, type Way } from '../run/parts';
import { worthOfHit } from '../run/plan';
import { healthNow, leavePerson } from '../run/rules';
import { BOARDS, isFront, type Board, type BoardId } from './board';

// The living giant fought on a board of hexes. What each part does, the giant's health and both ways to win are the full
// run's own (src/explore/run/). New here: where people stand, which parts are beside each other, and the giant's attacks.

export type AttackId = 'stomp' | 'sweep' | 'roar';
export interface Attack {
  id: AttackId;
  /** Where a stomp lands. */
  lane: number;
}
/** What each attack takes from everyone it hits, before armor. The stomp is the full run's blow. */
export const ATTACKS: Record<AttackId, { name: string; outpost: number; camp: number }> = {
  stomp: { name: 'Stomp', outpost: RUN.blow.outpost, camp: RUN.blow.camp },
  sweep: { name: 'Sweep', outpost: 3, camp: 4 },
  roar: { name: 'Roar', outpost: 2, camp: 2 },
};
const ALL: AttackId[] = ['stomp', 'sweep', 'roar'];

export interface BoardFight {
  /** The people, their parts and wounds, the machines and the giant, as the full run keeps them. */
  s: RunEcon;
  board: BoardId;
  camp: boolean;
  /** The hex of each person (by id) and each machine ("m" and its number). */
  at: Record<string, number>;
  left: number;
  /** Strikes made. After the first, machines stay where they are. */
  made: number;
  next: Attack;
  lost: number;
  fell: string[];
  said: string;
  from: { health: number; calm: number };
  over: { won: boolean; how?: 'down' | 'steered' } | null;
}

export const boardIn = (f: BoardFight): Board => BOARDS[f.board];
/** Everything on the board, in the order it goes off. */
export const unitsOf = (f: BoardFight) => Object.keys(f.at).sort((a, b) => f.at[a] - f.at[b]);
export const peopleIn = (f: BoardFight) => unitsOf(f).filter((x) => !isMachineKey(x));
export const nameIn = (f: BoardFight, key: string) => (isMachineKey(key) ? partDef(partsAt(f, key)[0]!).name : f.s.people.find((x) => x.id === key)!.name);
export const partsAt = (f: BoardFight, key: string): (PartId | null)[] => (isMachineKey(key) ? [f.s.run.machines[Number(key.slice(1))].id] : holdOf(f.s, key));

/** Fight parts, and bare hands, only reach the giant from the front. */
const worksAt = (b: Board, spot: number, id: PartId | null) => isFront(b, spot) || (!!id && partDef(id).way !== 'fight');

/** The hands that go off, with what stands beside each. */
export function slotsOf(f: BoardFight): Slot[] {
  const b = boardIn(f);
  const units = unitsOf(f);
  const spots = units.map((key) => f.at[key]);
  const slots = units.flatMap((key, block): Slot[] => {
    const friends = isMachineKey(key) ? 0 : units.filter((x, i) => !isMachineKey(x) && b.beside[spots[block]].includes(spots[i]) && isFriends(f.s, key, x)).length;
    return partsAt(f, key).flatMap((id, slot) => (worksAt(b, spots[block], id) ? [{ id, block, slot, bond: FIGHT.friend ** friends, set: false, silk: 0 }] : []));
  });
  // Someone's two parts are beside each other too.
  const touch = (x: Slot, y: Slot) => x !== y && (x.block === y.block || b.beside[spots[x.block]].includes(spots[y.block]));
  const wayOf = (x: Slot): Way | null => (x.id ? partDef(x.id).way : null);
  for (const x of slots) x.silk = slots.filter((y) => wayOf(y) === 'silk' && touch(x, y)).length;
  // A matching set: three or more of one kind that hang together, each touching another.
  const seen = new Set<Slot>();
  for (const x of slots) {
    if (seen.has(x) || !x.id) continue;
    const all = [x];
    seen.add(x);
    for (const y of all) for (const z of slots) if (!seen.has(z) && wayOf(z) === wayOf(x) && touch(y, z)) (seen.add(z), all.push(z));
    if (all.length >= FIGHT.set) for (const y of all) y.set = true;
  }
  return slots;
}

export interface Plan extends Omit<Strike, 'set'> {
  units: string[];
  slots: Slot[];
}
/** What a strike does as everyone stands now. */
export function planOf(f: BoardFight): Plan {
  const slots = slotsOf(f);
  return { ...runSlots(foeOf(f.s), slots, f.lost), units: unitsOf(f), slots };
}

const isWide = (f: BoardFight) => foeOf(f.s).nature === 'wide';
/** The hexes an attack falls on. A roar is heard on all of them. */
export function hitBy(f: BoardFight, a: Attack = f.next): number[] {
  const b = boardIn(f);
  const more = isWide(f) ? 1 : 0;
  // The second lane of a wide stomp is the next one, or the one before at the right edge.
  const lanes = [a.lane, ...(more ? [a.lane + 1 < b.lanes ? a.lane + 1 : a.lane - 1] : [])];
  return b.spots.flatMap((x, i) => (a.id === 'roar' || (a.id === 'stomp' ? lanes.includes(x.lane) : x.depth <= more) ? [i] : []));
}
/** What one hit does, after a veil and the counter. */
export const hardness = (f: BoardFight, times: number) => ATTACKS[f.next.id][f.camp ? 'camp' : 'outpost'] * times * (hasCounter(f.s) ? RUN.counterBlow : 1);
/** What the next attack takes from each person where they stand. Machines feel none of them. */
export function lossesOf(f: BoardFight, times = planOf(f).blow): Record<string, number> {
  const hit = hitBy(f);
  return Object.fromEntries(peopleIn(f).map((id) => {
    const who = f.s.people.find((x) => x.id === id)!;
    return [id, hit.includes(f.at[id]) ? Math.max(1, Math.round(hardness(f, times)) - (f.next.id === 'roar' ? 0 : armorOf(f.s, who))) : 0];
  }));
}
/** The machine a giant with long arms breaks after the strike: the last to go off. */
export const breaksNext = (f: BoardFight) => (foeOf(f.s).nature === 'breaker' ? (unitsOf(f).filter(isMachineKey).at(-1) ?? null) : null);

/** Each three attacks have one of every kind, in the same order on both boards. A stomp goes for a lane someone stands in. */
export function attackAt(seed: number, n: number, lanes: number[]): Attack {
  const bag = [...ALL];
  const rng = createRng(seed * 59 + Math.floor(n / 3) * 13 + 7);
  const order = ALL.map(() => bag.splice(Math.floor(rng() * bag.length), 1)[0]);
  const mine = [...new Set(lanes)].sort((a, b) => a - b);
  return { id: order[n % 3], lane: mine[Math.floor(createRng(seed * 97 + n * 31 + 3)() * mine.length)] ?? 0 };
}
const lanesIn = (f: Pick<BoardFight, 'at' | 'board'>) => Object.entries(f.at).filter(([k]) => !isMachineKey(k)).map(([, i]) => BOARDS[f.board].spots[i].lane);

/** The team as it first stands: fight parts in front, the rest behind them, machines at the back. The player moves them from there. */
export function openBoard(s: RunEcon, board: BoardId, team: string[], machines: string[], camp: boolean): BoardFight {
  const b = BOARDS[board];
  const mid = (b.lanes - 1) / 2;
  const free = b.spots.map((x, i) => ({ ...x, i }));
  const take = (cost: (x: (typeof free)[number]) => number) => free.splice(free.indexOf(free.reduce((a, x) => (cost(x) < cost(a) ? x : a))), 1)[0].i;
  const at: Record<string, number> = {};
  const near = (depth: number) => (x: (typeof free)[number]) => (x.depth < depth ? 100 : (x.depth - depth) * 10) + Math.abs(x.lane - mid);
  const close = (id: string) => holdOf(s, id).some((p) => p && partDef(p).way === 'fight');
  for (const id of team.filter(close)) at[id] = take(near(0));
  for (const id of team.filter((x) => !close(x))) at[id] = take(near(1));
  for (const key of machines) at[key] = take((x) => -x.depth * 10 + Math.abs(x.lane - mid));
  return { s, board, camp, at, left: camp ? RUN.strikes.camp : RUN.strikes.outpost, made: 0, next: attackAt(s.seed, 0, lanesIn({ at, board })), lost: 0, fell: [], said: '', from: { health: s.run.health, calm: s.run.calm }, over: null };
}

export const canMove = (f: BoardFight, key: string) => !f.over && key in f.at && (!isMachineKey(key) || !f.made);
/** Whether someone or something can go to a hex: an empty one, or one whose holder can trade places. */
export function canGo(f: BoardFight, key: string, to: number): boolean {
  const there = unitsOf(f).find((x) => f.at[x] === to);
  return canMove(f, key) && f.at[key] !== to && !!boardIn(f).spots[to] && (!there || canMove(f, there));
}
export function move(f: BoardFight, key: string, to: number): BoardFight {
  if (!canGo(f, key, to)) return f;
  const there = unitsOf(f).find((x) => f.at[x] === to);
  return { ...f, at: { ...f.at, ...(there && { [there]: f.at[key] }), [key]: to } };
}
/** Turns someone's own two parts round. */
export const turnHands = (f: BoardFight, id: string): BoardFight => ({ ...f, s: { ...f.s, run: { ...f.s.run, hold: { ...f.s.run.hold, [id]: [...holdOf(f.s, id)].reverse() } } } });

/** Everything goes off once, and the giant does what it was seen getting ready for. */
export function doBoardStrike(f: BoardFight): BoardFight {
  if (f.over || !f.left || !peopleIn(f).length) return f;
  const hit = planOf(f);
  const after = struck(foeOf(f.s), hit as unknown as Strike);
  const by = Object.fromEntries(WAYS.map((w) => [w, f.s.run.by[w] + hit.by[w]])) as Record<Way, number>;
  let s: RunEcon = { ...f.s, run: { ...f.s.run, health: after.health, calm: after.calm, poison: after.poison, by } };
  const how = isBeaten(foeOf(s));
  if (how) return { ...f, s, made: f.made + 1, left: f.left - 1, over: { won: true, how } };
  const said: string[] = [];
  /** Who lost how much, so the same loss is told once. */
  const hurt: Record<number, string[]> = {};
  const at = { ...f.at };
  const fell: string[] = [];
  let lost = f.lost;
  for (const [id, n] of Object.entries(lossesOf(f, hit.blow))) {
    if (!n) continue;
    const who = s.people.find((x) => x.id === id)!;
    const now = healthNow(s, who);
    lost += Math.min(n, now);
    if (n < now) {
      s = { ...s, wounds: { ...s.wounds, [id]: (s.wounds[id] ?? 0) + n } };
      hurt[n] = [...(hurt[n] ?? []), who.name];
    } else {
      fell.push(id);
      delete at[id];
      said.push(`${who.name} fell.`);
    }
  }
  const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  for (const [n, names] of Object.entries(hurt)) said.push(names.length > 2 && names.length === peopleIn(f).length ? `Everyone lost ${n} health.` : `${list(names)} lost ${n} health.`);
  if (!said.length) said.push(`The ${ATTACKS[f.next.id].name.toLowerCase()} hit nobody.`);
  const broken = breaksNext(f);
  if (broken) {
    delete at[broken];
    said.push(`It broke the ${nameIn(f, broken).toLowerCase()}.`);
  }
  for (const id of fell) s = leavePerson(s, id) as RunEcon;
  const next: BoardFight = { ...f, s, at, lost, fell: [...f.fell, ...fell], said: said.join(' '), left: f.left - 1, made: f.made + 1 };
  const out = !next.left || !peopleIn(next).length;
  return { ...next, next: attackAt(s.seed, next.made, lanesIn(next)), over: out ? { won: false } : null };
}

/** A better place for everyone for the next strike, found by trying small changes. It is not the best there is. */
export function arrange(f: BoardFight, tries = 500): BoardFight {
  const rng = createRng(f.s.seed + f.made * 77 + 5);
  const foe = foeOf(f.s);
  const score = (g: BoardFight) => {
    const hit = planOf(g);
    const pain = Object.entries(lossesOf(g, hit.blow)).reduce((n, [id, x]) => n + (x >= healthNow(g.s, g.s.people.find((p) => p.id === id)!) ? 0.25 : x * 0.006), 0);
    return worthOfHit(foe, hit) - pain;
  };
  const keys = unitsOf(f).filter((k) => canMove(f, k));
  let best = f;
  let top = score(f);
  for (let n = 0; n < tries && keys.length; n++) {
    let g = best;
    // Two moves at once now and then, so it can get out of a corner.
    for (let i = rng() < 0.4 ? 2 : 1; i > 0; i--) g = move(g, keys[Math.floor(rng() * keys.length)], Math.floor(rng() * boardIn(f).spots.length));
    const now = score(g);
    if (now >= top) [best, top] = [g, now];
  }
  return best;
}

/** What a part does here, where the row's own words do not fit a board. */
export const doesHere = (id: PartId) =>
  id === 'echo' ? 'The part that went off just before it goes off again'
  : id === 'pearl' ? `Calms ${P.pearl}, and ${P.pearlBeside} more for each silk part beside it: in the other hand, or on the 6 hexes around`
  : partDef(id).does;
export const natureHere = (s: RunEcon) => (natureOf(s) === NATURES.puffwarden ? 'Wide blows: a stomp hits 2 lanes, and a sweep the front 2 hexes of every lane' : natureOf(s).does);
