import { pieceDef } from '../giant-fights/pieces';
import { P as GAME, isMachine, type PartId } from '../run/parts';
import type { FoeState, Lab, Slot } from './lab';
import { LAB, MOODS, MORE_P, PLAY, STAGES, TRICK } from './versions';

// One strike in the lab. The pieces and their numbers are the game's (src/explore/run/parts.ts). Two things differ from the
// game: there is no limit to a strike, and bonuses add up instead of multiplying each other.

export const P = { ...GAME, ...MORE_P };

export interface LabBeat {
  /** Whose piece, or '' for the poison at the end. */
  key: string;
  i: number;
  id: PartId | 'poison';
  harm: number;
  calm: number;
  count: number;
  harmed: number;
  calmed: number;
  /** Plates this one hit cracked. */
  cracks: number;
  /** The giant after it, for the screen only. */
  foe?: FoeState;
}
export interface Hit {
  beats: LabBeat[];
  harm: number;
  calm: number;
  /** The giant once all of it has landed. */
  foe: FoeState;
  /** What a veil leaves of its attack. */
  blow: number;
  tricks: TrickId[];
  /** What the tricks make of the whole strike. */
  trickTimes: number;
  biggest: number;
}

export type TrickId = 'fightSet' | 'silkSet' | 'friends' | 'lens' | 'again' | 'poison' | 'machines' | 'bigHit' | 'bigCalm' | 'both' | 'front' | 'back';
export const TRICKS: Record<TrickId, { name: string; does: string }> = {
  fightSet: { name: 'Fight set', does: '3 or more touching fight pieces' },
  silkSet: { name: 'Silk set', does: '3 or more touching silk pieces' },
  friends: { name: 'Friends', does: 'Two friends side by side' },
  lens: { name: 'Lens', does: 'An amber lens on another piece' },
  again: { name: 'Again', does: 'An echo shell or a winding crank repeats a piece' },
  poison: { name: 'Poison', does: 'Poison hurts it at the end' },
  machines: { name: 'Engines', does: '2 or more machines go off' },
  bigHit: { name: 'Big hit', does: 'One piece does half of all the harm, 50 or more' },
  bigCalm: { name: 'Deep calm', does: 'One piece does half of all the calm, 50 or more' },
  both: { name: 'Both at once', does: 'Harm and calm, neither more than 2x the other' },
  front: { name: 'All in front', does: '4 or more people on front hexes' },
  back: { name: 'From afar', does: 'Nobody on a front hex' },
};
export type Known = 'fresh' | 'known' | 'stale';
/** Whether the giant remembers a trick: used last round, a while ago, or not lately. */
export const knownOf = (f: Lab, t: TrickId): Known => (f.tricks[t] === f.round - 1 ? 'stale' : f.tricks[t] === undefined || f.round - f.tricks[t] > TRICK.forgets ? 'fresh' : 'known');
export const timesOf = (f: Lab, tricks: TrickId[]) => Math.min(TRICK.most, Math.max(TRICK.least, tricks.reduce((n, t) => n + { fresh: TRICK.fresh, known: 0, stale: TRICK.stale }[knownOf(f, t)], 1)));

export function runStrike(f: Lab, slots: Slot[], record = false): Hit {
  if (!f.set.rules.tricks) return once(f, slots, 1, record);
  const plain = once(f, slots, 1, false);
  const times = timesOf(f, plain.tricks);
  return { ...once(f, slots, times, record), tricks: plain.tricks, trickTimes: times };
}

function once(f: Lab, slots: Slot[], all: number, record: boolean): Hit {
  const { rules, giant, big } = f.set;
  const beats: LabBeat[] = [];
  const foe: FoeState = { ...f.foe };
  const hide = giant.nature === 'hide' ? LAB.hide : 0;
  const mood = rules.mood ? MOODS[f.mood] : MOODS[2];
  const drums = slots.some((x) => x.id === 'drum');
  let [harmed, calmed, count, more, lens, sharper, softer, cranks, blow, inHeart, biggest, fresh] = [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  let again = false;
  let lensed = false;

  const land = (harm: number, calm: number): number => {
    let cracks = 0;
    if (!rules.stages) {
      foe.health = Math.max(0, foe.health - harm);
      foe.calm += calm;
    } else if (foe.stage === 1) {
      cracks = Math.min(foe.plates, Math.floor(Math.max(harm, calm) / big));
      foe.plates -= cracks;
      if (!foe.plates) foe.stage = 2;
    } else if (foe.stage === 2) {
      foe.rage = Math.max(0, foe.rage - Math.round(calm + harm * STAGES.harmInRage));
      if (!foe.rage) foe.stage = 3;
    } else foe.heart = Math.max(0, foe.heart - harm - calm);
    return cracks;
  };

  const goOff = (at: number, lit: Slot) => {
    const slot = slots[at];
    const { id, silk, loom } = slot;
    if (count >= LAB.mostParts) return;
    if (id === 'echo') {
      if (at > 0) (again = true), goOff(at - 1, lit);
      return;
    }
    count++;
    if (foe.stage === 3) inHeart++;
    if (drums && count % P.drumEvery === 0) more += P.drum - 1;
    if (id !== 'amber' && lens > 1) lensed = true;
    const add = slot.more + more + (id === 'amber' ? 0 : lens - 1) + (rules.stages && foe.stage === 3 ? STAGES.heartEach * (inHeart - 1) : 0)
      + (rules.plays && f.play === 'out' && count <= PLAY.first ? PLAY.firstMore : 0) + (rules.plays && f.play === 'in' ? PLAY.eachMore * (count - 1) : 0);
    const x = (1 + add) * slot.times * all;
    lens = id === 'amber' ? Math.min(P.amberMost, lens * P.amber) : 1;
    const { size } = slot;
    let [harm, calm] = [0, 0];
    const hit = (n: number) => (harm += Math.max(0, n * size + sharper - hide) * x * mood.harm);
    const soothe = (n: number) => (calm += (n * size + softer + loom * P.loom) * x * mood.calm);
    const before = count - 1;
    switch (id) {
      case 'point': hit(P.point); break;
      case 'teeth': for (let i = 0; i < P.teethTimes; i++) hit(P.teeth); break;
      case 'borer': hit(P.borer); sharper += P.borerAdds; break;
      case 'spore': fresh += P.spore * size * x; break;
      case 'pot': fresh += P.pot * size * x; break;
      // Only what this strike added, or it would grow without end in a long fight.
      case 'rot': fresh *= P.rot; break;
      case 'ember': harm = P.ember * (foe.poison + fresh) * (1 + add) * mood.harm; break;
      case 'wound': hit(P.wound * f.lost); break;
      case 'cord': soothe(P.cord); break;
      case 'bell': soothe(P.bellFirst + P.bell * before); break;
      case 'pearl': soothe(P.pearl + P.pearlBeside * silk); break;
      // The harm it goes by already has the round's and the size's bonuses in it.
      case 'thread': calm = P.thread * harmed * (1 + add) * mood.calm; break;
      case 'veil': soothe(P.veil); blow *= P.veilBlow; break;
      case 'quill': soothe(P.quill); softer += P.quillAdds; break;
      case 'crank': cranks++; break;
      case 'ballista': hit(P.ballista); break;
      case 'ram': hit(P.ram); break;
      case 'thrower': hit(P.thrower + P.throwerEach * before); break;
      case 'snare': soothe(P.snare); more += P.snareTimes - 1; break;
      case 'gong': soothe(P.gong); break;
    }
    [harm, calm] = [Math.round(harm), Math.round(calm)];
    fresh = Math.round(fresh);
    const cracks = land(harm, calm);
    harmed += harm;
    calmed += calm;
    biggest = Math.max(biggest, harm, calm);
    beats.push({ key: lit.key, i: lit.i, id, harm, calm, count, harmed, calmed, cracks, ...(record && { foe: { ...foe } }) });
    if (isMachine(id)) for (; cranks > 0; ) {
      cranks--;
      again = true;
      goOff(at, lit);
    }
  };
  slots.forEach((x, i) => {
    goOff(i, x);
    const twice = (rules.plays && f.play === 'zigzag' && (i + 1) % PLAY.twice === 0) || f.gifts.some((g) => g.id === 'echo' && g.spot === x.spot);
    if (twice) goOff(i, x);
  });
  foe.poison += fresh;
  const poisoned = foe.poison > 0;
  if (poisoned) {
    const harm = Math.round(foe.poison * mood.harm);
    const cracks = land(harm, 0);
    harmed += harm;
    foe.poison = Math.floor(foe.poison / 2);
    beats.push({ key: '', i: 0, id: 'poison', harm, calm: 0, count, harmed, calmed, cracks, ...(record && { foe: { ...foe } }) });
  }
  const tricks: TrickId[] = [];
  if (rules.tricks) {
    const { board } = f.set;
    const people = Object.keys(f.at).filter((k) => slots.some((x) => x.key === k && !isMachine(x.id)));
    const [topHarm, topCalm] = [Math.max(0, ...beats.map((b) => b.harm)), Math.max(0, ...beats.map((b) => b.calm))];
    const is: Record<TrickId, boolean> = {
      fightSet: slots.some((x) => x.set && pieceDef(x.id).kind === 'fight'),
      silkSet: slots.some((x) => x.set && pieceDef(x.id).kind === 'silk'),
      friends: people.some((a) => people.some((b) => a < b && f.set.friends.has(`${a}|${b}`) && board.beside[f.at[a]].includes(f.at[b]))),
      lens: lensed, again, poison: poisoned,
      machines: slots.filter((x) => isMachine(x.id)).length >= 2,
      bigHit: topHarm >= 50 && topHarm * 2 >= harmed,
      bigCalm: topCalm >= 50 && topCalm * 2 >= calmed,
      both: harmed > 0 && calmed > 0 && harmed <= calmed * 2 && calmed <= harmed * 2,
      front: people.filter((k) => board.spots[f.at[k]].depth === 0).length >= 4,
      back: people.length > 0 && Object.values(f.at).every((i) => board.spots[i].depth > 0),
    };
    tricks.push(...(Object.keys(is) as TrickId[]).filter((t) => is[t]));
  }
  return { beats, harm: harmed, calm: calmed, foe, blow, tricks, trickTimes: 1, biggest };
}
