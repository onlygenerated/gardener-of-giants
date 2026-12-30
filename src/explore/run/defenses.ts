import type { Cost } from '../../econ/data';

// What an outpost can build against the living giant. Unlike a machine, nobody has to be there: a defense works by itself
// every day the giant is in reach of its outpost, until the giant walks over it. The rules are in giant.ts. No drawing here.

export type DefenseId = 'stakes' | 'jaws' | 'horn' | 'lines' | 'comb';
export interface DefenseDef {
  id: DefenseId;
  name: string;
  /** What it is, in a few words. */
  note: string;
  cost: Cost;
  /** Days of work, less with Engineers. */
  days: number;
  /** Each day the giant is in reach. */
  harm?: number;
  calm?: number;
  silk?: number;
}

/** One for each thing camp may have plenty of late in a run, a strong one of each kind for iron and for silk, and one that brings silk in. */
export const DEFENSES: DefenseDef[] = [
  { id: 'stakes', name: 'Stake field', note: 'Sharp trunks, set where it steps', cost: { wood: 16, stone: 4 }, days: 2, harm: 300 },
  { id: 'jaws', name: 'Iron jaws', note: 'They close on its feet', cost: { iron: 8, wood: 6 }, days: 3, harm: 500 },
  { id: 'horn', name: 'Heartwood horn', note: 'A low note that it stops to hear', cost: { heartwood: 10 }, days: 2, calm: 260 },
  { id: 'lines', name: 'Silk lines', note: 'They lead it gently aside', cost: { silk: 5, fiber: 6 }, days: 3, calm: 440 },
  { id: 'comb', name: 'Silk comb', note: 'Gathers what the giant sheds', cost: { wood: 8, fiber: 6 }, days: 1, silk: 3 },
];
export const defenseDef = (id: DefenseId): DefenseDef => DEFENSES.find((d) => d.id === id)!;
/** How many fit at one outpost, next to its machines. */
export const DEFENSE_ROOM = 2;

export interface Defense {
  id: DefenseId;
  /** The outpost's hex. */
  at: number;
  /** Days of work left. */
  left: number;
}
