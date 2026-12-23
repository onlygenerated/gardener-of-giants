import { ECON } from './data';

// How long the player's own visits to places take, for the playtest view (economy sandbox). The length of a day came from
// a scripted squad that knows the way (tests/econDay.test.ts), so this is what to set it again from. Kept in the browser,
// so a reload does not lose it.

export interface Run {
  /** The game's seed and the place's id in it: visits to the same place add up until it is cleared. */
  seed: number;
  place: number;
  name: string;
  giant: boolean;
  /** Turns the leader took, and time on the screen in ms. */
  turns: number;
  ms: number;
  end: 'cleared' | 'left' | 'lost';
}

/** The most visits kept. */
const MOST = 200;
export const addRun = (runs: Run[], run: Run): Run[] => [...runs, run].slice(-MOST);

/** What was saved, or nothing if it cannot be read. */
export function readRuns(text: string | null): Run[] {
  try {
    const all: unknown = JSON.parse(text ?? '[]');
    return Array.isArray(all) ? all.filter((r): r is Run => typeof r?.turns === 'number' && typeof r.ms === 'number' && typeof r.end === 'string') : [];
  } catch {
    return [];
  }
}

export interface Average {
  count: number;
  turns: number;
  ms: number;
}

/** What it took on average to clear a giant or an ordinary place, all the visits to each one added up. Null before the first. */
export function averageOf(runs: Run[], giant: boolean): Average | null {
  const open = new Map<string, { turns: number; ms: number }>();
  const done: { turns: number; ms: number }[] = [];
  for (const r of runs.filter((x) => x.giant === giant)) {
    const key = `${r.seed}:${r.place}`;
    const so = open.get(key) ?? { turns: 0, ms: 0 };
    const sum = { turns: so.turns + r.turns, ms: so.ms + r.ms };
    if (r.end === 'cleared') (done.push(sum), open.delete(key));
    else open.set(key, sum);
  }
  if (!done.length) return null;
  const mean = (of: 'turns' | 'ms') => done.reduce((n, x) => n + x[of], 0) / done.length;
  return { count: done.length, turns: mean('turns'), ms: mean('ms') };
}

/** The day these runs ask for: so many times the average giant, to the nearest walk of one hex. */
export function dayFrom(runs: Run[]): number | null {
  const giants = averageOf(runs, true);
  return giants && Math.round((giants.turns * ECON.dayPerCorpse) / ECON.hexTurns) * ECON.hexTurns;
}
