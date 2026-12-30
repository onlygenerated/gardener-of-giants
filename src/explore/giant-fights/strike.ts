import { FIGHT, needNow, type Beat, type Foe } from '../run/fight';
import { P, isMachine, partDef, type Way } from '../run/parts';
import { isWeakTo, type PieceId } from './pieces';

// One strike on a board: the pieces go off one after another and set each other off. Plain rules, the same for the same
// board, so the screen can say what a strike will do before it is made.

/** A hand or a machine, with everything where it stands does for it. */
export interface Slot {
  id: PieceId | null;
  block: number;
  slot: number;
  bond: number;
  /** In a matching set. */
  set: boolean;
  /** Silk pieces right beside it, and the calm that looms beside it add. */
  silk: number;
  loom: number;
}
export interface Hit {
  beats: Beat[];
  /** What it takes of the giant, at most FIGHT.most of a bar. */
  harm: number;
  calm: number;
  over: boolean;
  poison: number;
  /** What each way did, in shares of the giant's bars. */
  by: Record<Way, number>;
  count: number;
  /** The giant's next blow does this much of itself. */
  blow: number;
}

export function runSlots(foe: Foe, slots: Slot[], lost: number): Hit {
  const beats: Beat[] = [];
  const by: Record<Way, number> = { fight: 0, silk: 0, machine: 0 };
  const hide = foe.nature === 'hide' ? FIGHT.hide : 0;
  const weakTimes = foe.weakTimes ?? FIGHT.weak;
  const drums = slots.some((x) => x.id === 'drum');
  let [harmed, calmed, count, times, lens, sharper, softer, cranks, blow] = [0, 0, 0, 1, 1, 0, 0, 0, 1];
  let poison = foe.poison;

  const goOff = (at: number, lit: Slot) => {
    const { id, bond, set, silk, loom } = slots[at];
    if (count >= FIGHT.mostParts) return;
    if (id === 'echo') {
      if (at > 0) goOff(at - 1, lit);
      return;
    }
    count++;
    if (drums && count % P.drumEvery === 0) times *= P.drum;
    const x = bond * times * (id && isWeakTo(id, foe.weak) ? weakTimes : 1) * (id === 'amber' ? 1 : lens) * (set ? FIGHT.setTimes : 1);
    lens = id === 'amber' ? Math.min(P.amberMost, lens * P.amber) : 1;
    let harm = 0;
    let calm = 0;
    const hit = (n: number) => (harm += Math.max(0, n + sharper - hide) * x);
    const soothe = (n: number) => (calm += (n + softer + loom) * x);
    const before = count - 1;
    switch (id) {
      case null: harm = FIGHT.scratch; break;
      case 'point': hit(P.point); break;
      case 'teeth': for (let i = 0; i < P.teethTimes; i++) hit(P.teeth); break;
      case 'borer': hit(P.borer); sharper += P.borerAdds; break;
      case 'spore': poison += P.spore * x; break;
      case 'pot': poison += P.pot * x; break;
      case 'rot': poison *= P.rot; break;
      case 'ember': harm = P.ember * poison * x; break;
      case 'wound': hit(P.wound * lost); break;
      case 'cord': soothe(P.cord); break;
      case 'bell': soothe(P.bellFirst + P.bell * before); break;
      case 'pearl': soothe(P.pearl + P.pearlBeside * silk); break;
      case 'thread': soothe(P.thread * harmed); break;
      case 'veil': soothe(P.veil); blow *= P.veilBlow; break;
      case 'quill': soothe(P.quill); softer += P.quillAdds; break;
      case 'crank': cranks++; break;
      case 'ballista': hit(P.ballista); break;
      case 'ram': hit(P.ram); break;
      case 'thrower': hit(P.thrower + P.throwerEach * before); break;
      case 'snare': soothe(P.snare); times *= P.snareTimes; break;
      case 'gong': soothe(P.gong); break;
    }
    [harm, calm, poison] = [Math.round(harm), Math.round(calm), Math.round(poison)];
    harmed += harm;
    calmed += calm;
    by[id ? partDef(id).way : 'fight'] += harm / foe.most + calm / foe.need;
    beats.push({ block: lit.block, slot: lit.slot, harm, calm, poison, count, harmed, calmed, times });
    if (id && isMachine(id)) for (; cranks > 0; ) {
      cranks--;
      goOff(at, lit);
    }
  };
  slots.forEach((x, i) => goOff(i, x));
  if (poison) {
    const harm = Math.round(poison * (foe.weak === 'fight' ? weakTimes : 1));
    harmed += harm;
    by.fight += harm / foe.most;
    // Half of it wears off after every strike.
    poison = Math.floor(poison / 2);
    beats.push({ block: -1, slot: 0, harm, calm: 0, poison, count, harmed, calmed, times });
  }
  const harm = Math.min(harmed, Math.round(foe.most * FIGHT.most));
  const calm = Math.min(calmed, Math.round(foe.need * FIGHT.most));
  return { beats, harm, calm, over: harm < harmed || calm < calmed, poison, by, count, blow };
}

/** How far a strike brings the end, from 0. Both bars count, the one that is closer to done the most. */
export function worthOf(foe: Foe, hit: Hit): number {
  const harm = hit.harm / Math.max(1, foe.health);
  const calm = hit.calm / Math.max(1, needNow(foe) - foe.calm);
  // Poison that stays goes on hurting.
  return Math.max(harm, calm) + 0.4 * Math.min(harm, calm) + (0.7 * hit.poison) / Math.max(1, foe.health);
}
