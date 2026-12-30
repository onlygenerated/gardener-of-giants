import { GUESTS, comer, starters } from '../../econ/people';
import { ECON } from '../../econ/data';
import { hexDistance } from '../../hex/hex';
import { worldOf } from '../../econ/world';
import { createRng } from '../../rng';
import { RUN, newRun, type RunEcon } from '../run/giant';
import { isMachine, offered, type PartId } from '../run/parts';
import { ROOM, openBoard, type BoardFight } from './fight';
import { MACHINE_KINDS, pieceDef, type MachineKind } from './pieces';

// Deals a fight from a number: the giant, the people, the parts and the machines. The same number and stand give
// the same fight on every board.

export type Stand = 'last' | 'outpost';
export type Way2 = 'B' | 'C';
export const WAYS2: { id: Way2; name: string }[] = [
  { id: 'B', name: 'Rings' },
  { id: 'C', name: 'Rows' },
];

export interface Deal {
  s: RunEcon;
  team: string[];
  /** The machines to choose from, by key. */
  machines: Record<string, MachineKind>;
  stand: Stand;
}

export function deal(seed: number, stand: Stand): Deal {
  const camp = stand === 'last';
  const rng = createRng(seed * 733 + (camp ? 1 : 2));
  const pick = (n: number) => Math.floor(rng() * n);
  const mix = <T>(from: T[]) => {
    const all = [...from];
    return from.map(() => all.splice(pick(all.length), 1)[0]);
  };
  const first = newRun(seed);
  const size = camp ? 5 + pick(2) : RUN.team.outpost;
  const people = [...starters(seed), ...mix(GUESTS).map((x) => comer(seed, x.id))].slice(0, size).map((x) => ({ ...x, job: camp ? ('free' as const) : ('trip' as const) }));
  const team = people.map((x) => x.id);

  const kinds = offered(seed);
  // One of each kind for sure, then any others, no two the same.
  const mixed = mix(MACHINE_KINDS);
  const sure = (['fight', 'silk'] as const).map((k) => mixed.find((id) => pieceDef(id).kind === k)!);
  const ids = mix([...sure, ...mixed.filter((id) => !sure.includes(id))].slice(0, ROOM[stand].of));

  // One of each kind the map has, then more of any: two for each person. The player deals them out.
  const carried = kinds.filter((id) => !isMachine(id));
  const parts: PartId[] = mix(carried).slice(0, size * 2);
  if (parts.some((id) => id === 'rot' || id === 'ember') && !parts.includes('spore')) parts[parts.findIndex((id) => id === 'rot' || id === 'ember')] = 'spore';
  while (parts.length < size * 2) parts.push(carried[pick(carried.length)]);
  const owned: RunEcon['run']['parts'] = {};
  for (const id of parts) owned[id] = (owned[id] ?? 0) + 1;

  const pals = mix(team);
  const bonds = Object.fromEntries((camp ? [[0, 1], [2, 3]] : [[0, 1]]).map(([a, b]) => [[pals[a], pals[b]].sort().join('|'), RUN.friendAfter]));

  const world = worldOf(seed);
  const turn = 30 * ECON.turnsPerDay;
  // The giant stands a few hexes from the outpost.
  const giant = world.camp;
  const { layout } = world.board;
  const base = camp ? giant : world.places.map((p) => p.at).concat(Array.from({ length: layout.hexes.length }, (_, i) => i)).find((i) => {
    const d = hexDistance(layout.hexes[i], layout.hexes[giant]);
    return d >= 3 && d <= RUN.reach;
  })!;
  const s: RunEcon = {
    ...first, people, lead: team[0], turn, at: base, prev: base, outposts: camp ? [] : [base], wounds: {},
    run: { ...first.run, named: 0, woke: turn, day: 31, path: Array(400).fill(giant), arrived: camp, hold: {}, bonds, parts: owned, line: team, machines: [], heard: 1 },
  };
  return { s, team, machines: Object.fromEntries(ids.map((id, i) => [`m${i}`, id])), stand };
}

export const boardOfDeal = (d: Deal, way: Way2): BoardFight => openBoard(d.s, way === 'B' ? 'rings' : 'rows', d.team, d.machines, d.stand === 'last');
