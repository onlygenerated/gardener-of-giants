import { createRng } from '../../rng';

// The 24 pieces set against the living giant, and which of them a map has. People carry the parts, two each. Machines stand
// on a hex of their own, at the base where they were built. What a strike does with them is in ../giant-fights/strike.ts.
// No drawing here.

export type Way = 'fight' | 'silk' | 'machine';
export const WAYS: Way[] = ['fight', 'silk', 'machine'];
export const WAY_NAME: Record<Way, string> = { fight: 'Fight', silk: 'Silk', machine: 'Machine' };

export type PartId =
  | 'point' | 'teeth' | 'borer' | 'spore' | 'rot' | 'ember' | 'echo' | 'wound'
  | 'cord' | 'bell' | 'amber' | 'pearl' | 'thread' | 'veil' | 'drum' | 'quill'
  | 'crank' | MachineId;
export type MachineId = 'ballista' | 'thrower' | 'snare' | 'ram' | 'pot' | 'gong' | 'loom';

/** Works from every row. */
export const ANY = Infinity;
export interface PartDef {
  id: PartId;
  /** The role that makes it, and what a map leans to. */
  way: Way;
  /** What it counts as for matching sets and the giant's weakness: machines are fight or silk too. */
  kind: Way;
  /** It works from this many rows of the board, counted from the giant: 1 is the front, 2 would be the first two rows. */
  rows: number;
  name: string;
  /** What it does in a strike, in plain numbers. */
  does: string;
}

/** The parts' own numbers. `does` below is written from them. */
export const P = {
  point: 24, teeth: 5, teethTimes: 4, borer: 6, borerAdds: 4, spore: 9, rot: 2, ember: 2, wound: 2,
  cord: 9, bell: 2, bellFirst: 3, amber: 2, amberMost: 4, pearl: 4, pearlBeside: 7, thread: 0.3, veil: 4, veilBlow: 0.5, drumEvery: 4, drum: 1.5, quill: 2, quillAdds: 3,
  crank: 1, ballista: 60, thrower: 20, throwerEach: 6, snare: 20, snareTimes: 1.25, ram: 90, pot: 15, gong: 40, loom: 5,
};

export const PARTS: PartDef[] = [
  { id: 'point', way: 'fight', kind: 'fight', rows: 1, name: 'Bone point', does: `Hits for ${P.point}` },
  { id: 'teeth', way: 'fight', kind: 'fight', rows: ANY, name: 'Loose teeth', does: `Hits ${P.teethTimes} times for ${P.teeth}` },
  { id: 'borer', way: 'fight', kind: 'fight', rows: 1, name: 'Hide borer', does: `Hits for ${P.borer}. Every hit after it does ${P.borerAdds} more` },
  { id: 'spore', way: 'fight', kind: 'fight', rows: ANY, name: 'Spore sac', does: `Adds ${P.spore} poison, which hurts the giant after the strike` },
  { id: 'rot', way: 'fight', kind: 'fight', rows: ANY, name: 'Rot gland', does: `Makes its poison ${P.rot}x` },
  { id: 'ember', way: 'fight', kind: 'fight', rows: 1, name: 'Ember tooth', does: `Burns it for ${P.ember}x its poison` },
  { id: 'echo', way: 'fight', kind: 'fight', rows: ANY, name: 'Echo shell', does: 'What went off just before it goes off again' },
  { id: 'wound', way: 'fight', kind: 'fight', rows: 1, name: 'Wound drinker', does: `Hits for ${P.wound}x the health your team has lost` },
  { id: 'cord', way: 'silk', kind: 'silk', rows: 1, name: 'Pale silk cord', does: `Calms ${P.cord}` },
  { id: 'bell', way: 'silk', kind: 'silk', rows: ANY, name: 'Humming bell', does: `Calms ${P.bellFirst}, and ${P.bell} more for everything that went off before it` },
  { id: 'amber', way: 'silk', kind: 'silk', rows: ANY, name: 'Amber lens', does: `What goes off next counts ${P.amber}x, up to ${P.amberMost}x` },
  { id: 'pearl', way: 'silk', kind: 'silk', rows: ANY, name: 'Bog pearl', does: `Calms ${P.pearl}, and ${P.pearlBeside} more for each silk piece beside it: in the other hand, or on the 6 hexes around` },
  { id: 'thread', way: 'silk', kind: 'silk', rows: 1, name: 'Heart thread', does: `Calms ${P.thread}x the harm done so far this strike` },
  { id: 'veil', way: 'silk', kind: 'silk', rows: 1, name: 'Moss veil', does: `Calms ${P.veil}. The giant's next blow does ${P.veilBlow}x` },
  { id: 'drum', way: 'silk', kind: 'silk', rows: ANY, name: 'Skin drum', does: `Every ${P.drumEvery}th piece to go off makes the rest of the strike ${P.drum}x` },
  { id: 'quill', way: 'silk', kind: 'silk', rows: ANY, name: 'Curled quill', does: `Calms ${P.quill}. Every silk piece after it calms ${P.quillAdds} more` },
  { id: 'crank', way: 'machine', kind: 'machine', rows: ANY, name: 'Winding crank', does: 'The next machine goes off twice' },
  { id: 'ballista', way: 'machine', kind: 'fight', rows: ANY, name: 'Ballista', does: `Hits for ${P.ballista}` },
  { id: 'thrower', way: 'machine', kind: 'fight', rows: ANY, name: 'Stone thrower', does: `Hits for ${P.thrower}, and ${P.throwerEach} more for everything that went off before it` },
  { id: 'snare', way: 'machine', kind: 'silk', rows: ANY, name: 'Snare', does: `Calms ${P.snare}. The rest of the strike counts ${P.snareTimes}x` },
  { id: 'ram', way: 'machine', kind: 'fight', rows: 1, name: 'Ram', does: `Hits for ${P.ram}` },
  { id: 'pot', way: 'machine', kind: 'fight', rows: ANY, name: 'Spore pot', does: `Adds ${P.pot} poison, which hurts the giant after the strike` },
  { id: 'gong', way: 'machine', kind: 'silk', rows: 1, name: 'Gong', does: `Calms ${P.gong}` },
  { id: 'loom', way: 'machine', kind: 'silk', rows: ANY, name: 'Loom', does: `Every silk piece touching it that calms does ${P.loom} more` },
];
const byId = new Map(PARTS.map((p) => [p.id, p]));
export const partDef = (id: PartId): PartDef => byId.get(id)!;
/** Machines no plan is ever found for, and they take iron or heartwood. The plans of the others make them faster to build (giant.ts). */
export const INVENTED: MachineId[] = ['ram', 'pot', 'gong', 'loom'];
export const MACHINES: MachineId[] = ['ballista', 'thrower', 'snare', ...INVENTED];
export const isMachine = (id: PartId): id is MachineId => (MACHINES as PartId[]).includes(id);

/** What does something by itself, so that a map's kinds can always be used. */
const PLAIN: Record<Way, PartId[]> = { fight: ['point', 'teeth'], silk: ['cord', 'pearl'], machine: ['ballista', 'thrower'] };
/** How many kinds of each way a map has: more of the way it leans to. Eight in all. */
const SHARE: Record<Way, Record<Way, number>> = {
  fight: { fight: 5, silk: 2, machine: 1 },
  silk: { fight: 2, silk: 5, machine: 1 },
  machine: { fight: 2, silk: 2, machine: 4 },
};

/** The way a map makes easiest. The player is not told, and sees it in what turns up. */
export const leanOf = (seed: number): Way => WAYS[Math.floor(createRng(seed * 313 + 71)() * 3)];

const decks = new Map<number, PartId[]>();
/** The kinds of part this map has, in the order they first turn up. */
export function offered(seed: number): PartId[] {
  let out = decks.get(seed);
  if (out) return out;
  const rng = createRng(seed * 911 + 29);
  const draw = (from: PartId[]) => from.splice(Math.floor(rng() * from.length), 1)[0];
  const lean = leanOf(seed);
  out = [];
  for (const way of WAYS) {
    const first = draw([...PLAIN[way]]);
    const rest = PARTS.filter((p) => p.way === way && p.id !== first && !(INVENTED as PartId[]).includes(p.id)).map((p) => p.id);
    const mine = [first];
    while (mine.length < SHARE[lean][way]) {
      const id = draw(rest);
      // Neither does anything without poison.
      if ((id === 'rot' || id === 'ember') && !mine.includes('spore')) {
        if (SHARE[lean][way] - mine.length < 2) continue;
        mine.push(draw(rest.splice(rest.indexOf('spore'), 1)));
      }
      mine.push(id);
    }
    out.push(...mine);
  }
  // Something of every way early on, then the rest as it falls.
  const plain = WAYS.map((way) => out!.find((id) => PLAIN[way].includes(id) && partDef(id).way === way)!);
  const others = out.filter((id) => !plain.includes(id));
  const order: PartId[] = [];
  while (plain.length) order.push(draw(plain));
  while (others.length) order.splice(1 + Math.floor(rng() * order.length), 0, draw(others));
  decks.set(seed, order);
  return order;
}

/** The part of the nth find: each kind once first, and after that any that is carried. A plan for a machine is found once. */
export function findAt(seed: number, n: number): PartId {
  const kinds = offered(seed);
  if (n < kinds.length) return kinds[n];
  const carried = kinds.filter((id) => !isMachine(id));
  return carried[Math.floor(createRng(seed * 7 + n * 997 + 3)() * carried.length)];
}
