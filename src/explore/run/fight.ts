import type { NatureId } from './giant';
import { P, isMachine, partDef, type MachineId, type PartId, type Way } from './parts';

// One strike of the row against the living giant: the parts go off from left to right and set each other off. Plain rules,
// the same for the same row, so the screen can say what a row will do before it is used.

/** Someone with their two parts, or a machine that stands here. */
export type Block = { who: string; parts: (PartId | null)[]; /** Their parts count this much, for friends right beside them. */ bond: number } | { machine: MachineId };

export interface Foe {
  health: number;
  most: number;
  calm: number;
  /** What the calm bar takes while the giant is whole. */
  need: number;
  poison: number;
  nature: NatureId | null;
  /** The kind of part it is weak to, once the Trader has learned it. */
  weak: Way | null;
  /** How many times over that kind counts. */
  weakTimes?: number;
}

export interface Beat {
  /** Which block and which of its parts went off. Block -1: the poison at the end. */
  block: number;
  slot: number;
  harm: number;
  calm: number;
  poison: number;
  /** So far in this strike. */
  count: number;
  harmed: number;
  calmed: number;
  /** What everything counts now. */
  times: number;
}

export interface Strike {
  beats: Beat[];
  /** What it takes of the giant, at most FIGHT.most of a bar. The beats have all of it. */
  harm: number;
  calm: number;
  over: boolean;
  poison: number;
  count: number;
  /** What each way did, in shares of the giant's bars. */
  by: Record<Way, number>;
  /** The giant's next blow does this much of itself. */
  blow: number;
  /** The hands in a matching set (setsIn). */
  set: boolean[][];
}

export const FIGHT = {
  /** Someone without a part uses their own weapon, which barely scratches it. */
  scratch: 1,
  friend: 1.25,
  weak: 2,
  /** What each person in the role that suits the giant adds to that. */
  helper: 0.75,
  /** Hide, for the giant that has it: taken off every hit. */
  hide: 2,
  mostParts: 200,
  /** The most one strike can take off its health, or add to its calm, as a share of the whole bar. */
  most: 0.4,
  /** A matching set: this many parts of one way side by side, and what each of them then counts. */
  set: 3,
  setTimes: 2,
};

/** Which hands in the row are in a matching set, by block and then slot. An empty hand breaks a set. */
export function setsIn(row: Block[]): boolean[][] {
  const out = row.map((b) => ('machine' in b ? [false] : b.parts.map(() => false)));
  const hands = row.flatMap((b, block) => ('machine' in b ? [{ id: b.machine as PartId | null, block, slot: 0 }] : b.parts.map((id, slot) => ({ id, block, slot }))));
  const ways = hands.map((x) => (x.id ? partDef(x.id).way : null));
  for (let from = 0, to = 0; from < hands.length; from = to) {
    for (to = from + 1; to < hands.length && ways[to] === ways[from]; ) to++;
    if (ways[from] && to - from >= FIGHT.set) for (const x of hands.slice(from, to)) out[x.block][x.slot] = true;
  }
  return out;
}

/** The calm it takes now. The weaker the giant, the less: down to half. */
export const needNow = (f: Pick<Foe, 'health' | 'most' | 'need'>, health = f.health) => Math.ceil(f.need * (0.5 + (0.5 * Math.max(0, health)) / f.most));
export const isBeaten = (f: Foe): 'down' | 'steered' | null => (f.health <= 0 ? 'down' : f.calm >= needNow(f) ? 'steered' : null);

/** A hand or a machine, with everything where it stands does for it. */
export interface Slot {
  id: PartId | null;
  block: number;
  slot: number;
  bond: number;
  /** In a matching set. */
  set: boolean;
  /** Silk parts right beside it. */
  silk: number;
}

export function strike(foe: Foe, row: Block[], lost: number): Strike {
  const set = setsIn(row);
  const slots = row.flatMap((b, block): Slot[] => ('machine' in b ? [{ id: b.machine, block, slot: 0, bond: 1, set: set[block][0], silk: 0 }] : b.parts.map((id, slot) => ({ id, block, slot, bond: b.bond, set: set[block][slot], silk: 0 }))));
  const isSilk = (x?: Slot) => !!x?.id && partDef(x.id).way === 'silk';
  slots.forEach((x, i) => (x.silk = [slots[i - 1], slots[i + 1]].filter(isSilk).length));
  return { ...runSlots(foe, slots, lost), set };
}

/** The strike itself: the slots go off one after another, in the order they are given. */
export function runSlots(foe: Foe, slots: Slot[], lost: number): Omit<Strike, 'set'> {
  const beats: Beat[] = [];
  const by: Record<Way, number> = { fight: 0, silk: 0, machine: 0 };
  const hide = foe.nature === 'hide' ? FIGHT.hide : 0;
  // One drum is enough: a second one adds nothing but its place in the count.
  const drums = slots.some((x) => x.id === 'drum');
  let [harmed, calmed, count, times, lens, sharper, softer, cranks, blow] = [0, 0, 0, 1, 1, 0, 0, 0, 1];
  let poison = foe.poison;

  const goOff = (at: number, lit: Slot) => {
    const { id, bond } = slots[at];
    if (count >= FIGHT.mostParts) return;
    if (id === 'echo') {
      if (at > 0) goOff(at - 1, lit);
      return;
    }
    count++;
    if (drums && count % P.drumEvery === 0) times *= P.drum;
    const way = id ? partDef(id).way : 'fight';
    const x = bond * times * (id && foe.weak === way ? (foe.weakTimes ?? FIGHT.weak) : 1) * (id === 'amber' ? 1 : lens) * (slots[at].set ? FIGHT.setTimes : 1);
    if (id === 'amber') lens = Math.min(P.amberMost, lens * P.amber);
    else lens = 1;
    let harm = 0;
    let calm = 0;
    const hit = (n: number) => (harm += Math.max(0, n + sharper - hide) * x);
    const soothe = (n: number) => (calm += (n + softer) * x);
    const before = count - 1;
    if (id === null) harm = FIGHT.scratch;
    else if (id === 'point') hit(P.point);
    else if (id === 'teeth') for (let i = 0; i < P.teethTimes; i++) hit(P.teeth);
    else if (id === 'borer') {
      hit(P.borer);
      sharper += P.borerAdds;
    } else if (id === 'spore') poison += P.spore * x;
    else if (id === 'rot') poison *= P.rot;
    else if (id === 'ember') harm = P.ember * poison * x;
    else if (id === 'wound') hit(P.wound * lost);
    else if (id === 'cord') soothe(P.cord);
    else if (id === 'bell') soothe(P.bellFirst + P.bell * before);
    else if (id === 'pearl') soothe(P.pearl + P.pearlBeside * slots[at].silk);
    else if (id === 'thread') soothe(P.thread * harmed);
    else if (id === 'veil') {
      soothe(P.veil);
      blow *= P.veilBlow;
    } else if (id === 'quill') {
      soothe(P.quill);
      softer += P.quillAdds;
    } else if (id === 'crank') cranks++;
    else if (id === 'ballista') hit(P.ballista);
    else if (id === 'thrower') hit(P.thrower + P.throwerEach * before);
    else if (id === 'snare') {
      soothe(P.snare);
      times *= P.snareTimes;
    }
    harm = Math.round(harm);
    calm = Math.round(calm);
    poison = Math.round(poison);
    harmed += harm;
    calmed += calm;
    by[way] += harm / foe.most + calm / foe.need;
    beats.push({ block: lit.block, slot: lit.slot, harm, calm, poison, count, harmed, calmed, times });
    if (id && isMachine(id)) for (; cranks > 0; ) {
      cranks--;
      goOff(at, lit);
    }
  };
  slots.forEach((x, i) => goOff(i, x));
  if (poison) {
    const harm = Math.round(poison * (foe.weak === 'fight' ? (foe.weakTimes ?? FIGHT.weak) : 1));
    harmed += harm;
    by.fight += harm / foe.most;
    // Half of it wears off after every strike.
    poison = Math.floor(poison / 2);
    beats.push({ block: -1, slot: 0, harm, calm: 0, poison, count, harmed, calmed, times });
  }
  // A row can go far past what a giant feels at once.
  const harm = Math.min(harmed, Math.round(foe.most * FIGHT.most));
  const calm = Math.min(calmed, Math.round(foe.need * FIGHT.most));
  return { beats, harm, calm, over: harm < harmed || calm < calmed, poison, count, by, blow };
}

/** The giant after a strike. */
export const struck = (f: Foe, s: Strike): Foe => ({ ...f, health: Math.max(0, f.health - s.harm), calm: f.calm + s.calm, poison: s.poison });
