import type { KindId } from '../fight/rules';
import type { Store } from '../save/save';

// The balance log (milestone 12). The PRD asks for a simple local log of each fight's result and each run's length,
// viewable from a debug screen, to check the balance targets: early fights won 80 to 90% of the time, a Mossback run
// of about 15 minutes and a whole game of about 30. Plain data and rules with no drawing, so it is tested without a
// browser. It lives in its own storage key, apart from the save, so New game and Game over do not erase it: a lost
// run is the most useful thing to measure.

export const LOG_KEY = 'gardener-of-giants-claude/log';
export const LOG_VERSION = 1;
/** Most fights and runs kept. The oldest go first. */
export const LOG_LIMIT = 400;

/** The PRD's balance targets, shown beside the numbers. */
export const TARGETS = {
  earlyWinMin: 0.8,
  earlyWinMax: 0.9,
  runMinutes: 15,
  gameMinutes: 30,
};

export interface GameEntry {
  /** Wall-clock start (ms since 1970). */
  startedAt: number;
  /** Time actually played: only counted while the page is showing. */
  playMs: number;
  /** Play time when the end screen came up, if it has. */
  endedMs: number | null;
}

export type FightResult = 'won' | 'lost' | 'retreated' | 'draw';

export interface FightEntry {
  game: number;
  at: number;
  /** Where it happened: a chamber of the Mossback (or, in logs from before milestone 19, a beast on the old overland). */
  where: string;
  inside: boolean;
  foes: string[];
  squad: KindId[];
  result: FightResult;
  rounds: number;
  auto: boolean;
  /** Heroes who fell in it. */
  fallen: number;
  /** Hit points the heroes still standing had left, and the most they could have. */
  hpLeft: number;
  hpMax: number;
}

export interface RunEntry {
  game: number;
  /** Real time between walking in and walking out (or the squad being lost). */
  ms: number;
  result: 'walkedOut' | 'lost';
  chambers: number;
  /** Time actually played during the run. */
  playMs: number;
}

export interface BalanceLog {
  version: number;
  games: GameEntry[];
  fights: FightEntry[];
  runs: RunEntry[];
  /** When the squad walked in on the run under way: wall clock and the game's play time then. */
  runStart: { at: number; playMs: number; game: number } | null;
}

export function newLog(now: number): BalanceLog {
  return { version: LOG_VERSION, games: [{ startedAt: now, playMs: 0, endedMs: null }], fights: [], runs: [], runStart: null };
}

/** Index of the game being played. */
export function currentGame(log: BalanceLog): number {
  return log.games.length - 1;
}

/** A new game: its own clock, and the old fights stay. */
export function startGame(log: BalanceLog, now: number): BalanceLog {
  return { ...log, games: [...log.games, { startedAt: now, playMs: 0, endedMs: null }], runStart: null };
}

export function addPlayMs(log: BalanceLog, ms: number): BalanceLog {
  const i = currentGame(log);
  const games = log.games.map((g, k) => (k === i ? { ...g, playMs: g.playMs + ms } : g));
  return { ...log, games };
}

function trim<T>(list: T[]): T[] {
  return list.length > LOG_LIMIT ? list.slice(list.length - LOG_LIMIT) : list;
}

export function logFight(log: BalanceLog, entry: Omit<FightEntry, 'game'>): BalanceLog {
  return { ...log, fights: trim([...log.fights, { ...entry, game: currentGame(log) }]) };
}

export function startRun(log: BalanceLog, now: number): BalanceLog {
  if (log.runStart && log.runStart.game === currentGame(log)) return log;
  return { ...log, runStart: { at: now, playMs: log.games[currentGame(log)].playMs, game: currentGame(log) } };
}

/** Ends the run under way, if any. */
export function endRun(log: BalanceLog, now: number, result: RunEntry['result'], chambers: number): BalanceLog {
  const start = log.runStart;
  if (!start) return log;
  const g = log.games[currentGame(log)];
  const run: RunEntry = { game: currentGame(log), ms: Math.max(0, now - start.at), result, chambers, playMs: Math.max(0, g.playMs - start.playMs) };
  return { ...log, runs: trim([...log.runs, run]), runStart: null };
}

/** The end screen came up: the game's play time is fixed there. */
export function markEnded(log: BalanceLog): BalanceLog {
  const i = currentGame(log);
  if (log.games[i].endedMs !== null) return log;
  return { ...log, games: log.games.map((g, k) => (k === i ? { ...g, endedMs: g.playMs } : g)) };
}

// ---- what the debug screen shows ----

export interface Summary {
  fights: number;
  won: number;
  lost: number;
  retreated: number;
  draw: number;
  /** Share of fights won, or null with no fights. */
  winRate: number | null;
}

export function summarize(fights: FightEntry[]): Summary {
  const count = (r: FightResult) => fights.filter((f) => f.result === r).length;
  const won = count('won');
  return { fights: fights.length, won, lost: count('lost'), retreated: count('retreated'), draw: count('draw'), winRate: fights.length ? won / fights.length : null };
}

/** Fights from the current game, or from every game. */
export function fightsOf(log: BalanceLog, game: number | 'all'): FightEntry[] {
  return game === 'all' ? log.fights : log.fights.filter((f) => f.game === game);
}

/** "12:34" for a length in milliseconds. */
export function clock(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** A line saying how a number compares with its target, for the debug screen. */
export function againstTarget(minutes: number, target: number): string {
  if (minutes <= target * 1.15 && minutes >= target * 0.5) return 'near the target';
  return minutes > target ? 'over the target' : 'under the target';
}

// ---- storage ----

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Reads the log back. Anything that does not look like ours gives a fresh log. */
export function decodeLog(text: string | null, now: number): BalanceLog {
  if (!text) return newLog(now);
  try {
    const r = JSON.parse(text) as Partial<BalanceLog>;
    if (!r || r.version !== LOG_VERSION || !Array.isArray(r.games) || !r.games.length || !r.games.every((g) => g && isNum(g.startedAt) && isNum(g.playMs))) return newLog(now);
    const fights = Array.isArray(r.fights) ? r.fights.filter((f) => f && isNum(f.game) && typeof f.where === 'string' && typeof f.result === 'string') : [];
    const runs = Array.isArray(r.runs) ? r.runs.filter((x) => x && isNum(x.game) && isNum(x.ms)) : [];
    const games = r.games.map((g) => ({ startedAt: g.startedAt, playMs: g.playMs, endedMs: isNum(g.endedMs) ? g.endedMs : null }));
    const rs = r.runStart;
    return { version: LOG_VERSION, games, fights, runs, runStart: rs && isNum(rs.at) && isNum(rs.playMs) && isNum(rs.game) ? rs : null };
  } catch {
    return newLog(now);
  }
}

export function loadLog(store: Store, now: number): BalanceLog {
  return decodeLog(store.read(), now);
}

export function saveLog(store: Store, log: BalanceLog): void {
  store.write(JSON.stringify(log));
}
