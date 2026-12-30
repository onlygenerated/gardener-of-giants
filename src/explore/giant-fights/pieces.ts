import { MACHINES, P, PARTS, type MachineId, type PartId, type Way } from '../run/parts';

// Every part and machine of these fights: its kind, how near the giant it has to be, and what it does. The parts and the
// first three machines, and all their numbers, are the full run's (src/explore/run/parts.ts). Four machines are new here.

export type MachineKind = MachineId | 'ram' | 'pot' | 'gong' | 'loom';
export type PieceId = PartId | MachineKind;

/** The new machines' own numbers. */
export const M = { ram: 90, pot: 15, gong: 40, loom: 5 };

/** Works from every row. */
export const ANY = Infinity;
export interface PieceDef {
  id: PieceId;
  name: string;
  /** What it counts as for matching sets and the giant's weakness. */
  kind: Way;
  /** It stands on a hex of its own, and stays there once the fight has begun. */
  machine: boolean;
  /** It works from this many rows, counted from the giant: 1 is the front, 2 would be the first two rows. */
  rows: number;
  does: string;
}

/** Parts that only work from the front. */
const FRONT: PartId[] = ['point', 'borer', 'ember', 'wound', 'cord', 'thread', 'veil'];
/** Where the full run's words do not fit a board. */
const WORDS: Partial<Record<PartId, string>> = {
  echo: 'What went off just before it goes off again',
  pearl: `Calms ${P.pearl}, and ${P.pearlBeside} more for each silk piece beside it: in the other hand, or on the 6 hexes around`,
  amber: `What goes off next counts ${P.amber}x, up to ${P.amberMost}x`,
  quill: `Calms ${P.quill}. Every silk piece after it calms ${P.quillAdds} more`,
  bell: `Calms ${P.bellFirst}, and ${P.bell} more for everything that went off before it`,
  drum: `Every ${P.drumEvery}th piece to go off makes the rest of the strike ${P.drum}x`,
  ballista: `Hits for ${P.ballista}`,
  thrower: `Hits for ${P.thrower}, and ${P.throwerEach} more for everything that went off before it`,
  snare: `Calms ${P.snare}. The rest of the strike counts ${P.snareTimes}x`,
};
const OLD_KIND: Record<MachineId, Way> = { ballista: 'fight', thrower: 'fight', snare: 'silk' };
const isOldMachine = (id: PartId): id is MachineId => (MACHINES as PartId[]).includes(id);

export const PIECES: PieceDef[] = [
  ...PARTS.map((p): PieceDef => ({
    id: p.id, name: p.name, kind: isOldMachine(p.id) ? OLD_KIND[p.id] : p.way, machine: isOldMachine(p.id), rows: FRONT.includes(p.id) ? 1 : ANY, does: WORDS[p.id] ?? p.does,
  })),
  { id: 'ram', name: 'Ram', kind: 'fight', machine: true, rows: 1, does: `Hits for ${M.ram}` },
  { id: 'pot', name: 'Spore pot', kind: 'fight', machine: true, rows: ANY, does: `Adds ${M.pot} poison, which hurts the giant after the strike` },
  { id: 'gong', name: 'Gong', kind: 'silk', machine: true, rows: 1, does: `Calms ${M.gong}` },
  { id: 'loom', name: 'Loom', kind: 'silk', machine: true, rows: ANY, does: `Every silk piece touching it that calms does ${M.loom} more` },
];
const byId = new Map(PIECES.map((p) => [p.id, p]));
export const pieceDef = (id: PieceId): PieceDef => byId.get(id)!;
export const MACHINE_KINDS = PIECES.filter((p) => p.machine).map((p) => p.id as MachineKind);

export const KIND_NAME: Record<Way, string> = { fight: 'Fight', silk: 'Silk', machine: 'Machine' };
/** Its kind, in a word or two. The crank is a part that only helps machines. */
export const kindOf = (id: PieceId) => (pieceDef(id).machine ? `${KIND_NAME[pieceDef(id).kind]} machine` : pieceDef(id).kind === 'machine' ? 'Helps machines' : KIND_NAME[pieceDef(id).kind]);
export const rowsText = (rows: number) => (rows === 1 ? 'Front only' : rows === ANY ? 'Any hex' : `First ${rows} rows`);
export const rangeOf = (id: PieceId) => rowsText(pieceDef(id).rows);
/** A bare hand scratches, and only from the front. */
export const reaches = (id: PieceId | null, depth: number) => depth < (id ? pieceDef(id).rows : 1);

/** What a weakness covers. A weakness to machines is one to all of them, whatever their kind. */
export const isWeakTo = (id: PieceId, weak: Way | null) => !!weak && (pieceDef(id).kind === weak || (weak === 'machine' && pieceDef(id).machine));
export const WEAK_WORDS: Record<Way, string> = { fight: 'Fight parts and fight machines do', silk: 'Silk parts and silk machines do', machine: 'Every machine does' };
