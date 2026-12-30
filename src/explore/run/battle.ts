import { FIRST_ORDER, type BoardId } from '../giant-fights/board';
import { MACHINE, openBoard, peopleIn, type BoardFight } from '../giant-fights/fight';
import type { Person } from '../../econ/people';
import { worldOf } from '../../econ/world';
import {
  RUN, change, follow, isFriends, log, natureOf, readyAt, teamMost, teamPool, tell, together, type Fight, type RunEcon,
} from './giant';
import { WAYS, partDef } from './parts';
import { atBase, dayOf, elapse, healthNow, squadOf } from './rules';

// Facing the living giant in a run, from an outpost or at camp. The fight is the one of the boards sandbox
// (../giant-fights/fight.ts), on the rings, with the player's own people, parts and machines. Here is what a run adds: who
// and what can be brought, how the fight is kept in the game, and what it leaves behind. No drawing here.

/** The board every fight in a run is on. */
export const BOARD: BoardId = 'rings';

/** Whoever has the most health first, and friends of others first among equals. */
export const strongest = (s: RunEcon, all: Person[]): string[] => {
  const pals = new Map(all.map((x) => [x.id, all.some((y) => isFriends(s, x.id, y.id))]));
  return [...all].sort((a, b) => healthNow(s, b) - healthNow(s, a) || Number(pals.get(b.id)) - Number(pals.get(a.id))).map((x) => x.id);
};

/** An empty board at a base: the people who could stand there, every part camp has, and the machines built there. */
export function boardAt(s: RunEcon, camp = s.run.arrived, base = s.at): BoardFight {
  const kinds = Object.fromEntries(readyAt(s, base).map((m) => [`m${m.i}`, m.id]));
  const f = openBoard(change(s, { hold: {}, fight: null }), BOARD, strongest(s, teamPool(s, camp)), kinds, camp, teamMost(s, camp));
  return { ...f, order: s.run.order ?? FIRST_ORDER };
}

/** The fight as it stands, or a new one. */
export function boardOf(s: RunEcon): BoardFight {
  const { fight } = s.run;
  if (!fight) return boardAt(s);
  // Saved in the middle of a fight from before there were boards: the team sets up on one, with the strikes it had left.
  if (!('board' in fight)) {
    const old = fight as Pick<Fight, 'left' | 'lost' | 'from'>;
    const f = boardAt(s);
    return { ...f, left: old.left, made: f.left - old.left, lost: old.lost, from: old.from };
  }
  return { ...fight, s };
}
/** Puts the fight back into the game after anything the player does in it. */
export function keepBoard({ s, ...fight }: BoardFight): RunEcon {
  return change(s, { fight, order: fight.order });
}

/** Leaves the board. Before the first strike nothing has happened. After it the try is over: at camp the camp is lost. */
export function finishTry(s: RunEcon): RunEcon {
  const f = s.run.fight && boardOf(s);
  if (!f) return s;
  if (!f.made) return change(s, { fight: null, hold: {} });
  const { name } = natureOf(s);
  const day = dayOf(s);
  // A broken machine is gone for good, and the others are repaired.
  const broken = f.machines.filter((k) => (f.dents[k] ?? 0) >= MACHINE.health).map((k) => Number(k.slice(1)));
  s = change(s, {
    fight: null, hold: {}, strikes: (s.run.strikes ?? 0) + f.made, machines: s.run.machines.filter((_, i) => !broken.includes(i)),
    tries: [...s.run.tries, { day, at: s.at, camp: f.camp, harm: Math.max(0, f.from.health - s.run.health), calm: Math.max(0, s.run.calm - f.from.calm) }],
  });
  if (f.over?.won) {
    const way = WAYS.reduce((a, b) => (s.run.by[b] > s.run.by[a] ? b : a));
    return log(change(s, { over: { won: true, how: f.over.how, way, camp: f.camp, day } }), f.over.how === 'down' ? `${name} is down.` : `${name} turned away, and walks with you now.`);
  }
  if (f.camp || !s.people.length) return log(change(s, { over: { won: false, camp: f.camp, day } }), f.camp ? 'The giant walked over the camp.' : 'Nobody came back.');
  s = together(s, peopleIn(f), RUN.together.trip);
  const gone = broken.map((i) => ` The ${partDef(f.kinds[`m${i}`]).name.toLowerCase()} is gone for good.`).join('');
  s = log(change(s, { again: s.turn + RUN.againTurns }), `The team tried ${name}. ${f.said}${gone}`);
  // Nobody is left at the outpost: whoever is at camp goes on.
  if (!squadOf(s).length) {
    const { camp } = worldOf(s.seed);
    const next = s.people.find((x) => x.first) ?? s.people[0];
    s = tell({ ...s, at: camp, prev: camp, lead: next.id, people: s.people.map((x) => (x === next ? { ...x, job: 'trip' as const } : x)) }, 'Nobody came back', `${next.name} leads the squad now.`);
  }
  return follow({ ...elapse(s, RUN.tryTurns), wounds: atBase(s) ? {} : s.wounds });
}
