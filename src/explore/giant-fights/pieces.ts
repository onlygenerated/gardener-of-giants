import { ANY, MACHINES, PARTS, WAY_NAME, isMachine, partDef, type MachineId, type PartDef, type PartId, type Way } from '../run/parts';

// What the boards ask about a part or machine: its kind, how near the giant it has to be, and whether a weakness covers
// it. The pieces and all their numbers are the full run's (src/explore/run/parts.ts).

export type MachineKind = MachineId;
export type PieceId = PartId;
export type PieceDef = PartDef;
export const PIECES = PARTS;
export const pieceDef = partDef;
export const MACHINE_KINDS = MACHINES;

/** Its kind, in a word or two. The crank is a part that only helps machines. */
export const kindOf = (id: PieceId) => (isMachine(id) ? `${WAY_NAME[pieceDef(id).kind]} machine` : pieceDef(id).kind === 'machine' ? 'Helps machines' : WAY_NAME[pieceDef(id).kind]);
export const rowsText = (rows: number) => (rows === 1 ? 'Front only' : rows === ANY ? 'Any hex' : `First ${rows} rows`);
export const rangeOf = (id: PieceId) => rowsText(pieceDef(id).rows);
/** A bare hand scratches, and only from the front. */
export const reaches = (id: PieceId | null, depth: number) => depth < (id ? pieceDef(id).rows : 1);

/** What a weakness covers. A weakness to machines is one to all of them, whatever their kind. */
export const isWeakTo = (id: PieceId, weak: Way | null) => !!weak && (pieceDef(id).kind === weak || (weak === 'machine' && isMachine(id)));
