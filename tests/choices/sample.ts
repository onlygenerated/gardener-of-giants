import { dayOf, type Econ } from '../../src/econ/economy';
import { playOn, playRun, type Style, type Walker } from '../../src/explore/run/bot';
import { newRun, type RunEcon } from '../../src/explore/run/giant';
import type { Way } from '../../src/explore/run/parts';
import { HABITS, walkerOf, type Care } from './player';
import { fightHere, remember, type Visit } from './visit';

/** How a whole run ended. `camp`: with the giant at camp. */
export interface Ending {
  won: boolean;
  camp: boolean;
  way?: Way;
  day: number;
  fell: number;
  kept: number;
}
export const summary = (s: RunEcon): Ending => ({ won: !!s.run.over?.won, camp: !!s.run.over?.camp, way: s.run.over?.way, day: dayOf(s), fell: s.fallen.length, kept: Object.keys(s.holdings).length });

export const runWith = (seed: number, style: Style, walker: Walker, luck: number): Ending => summary(playOn(remember(newRun(seed), { luck }), style, walker));

/** The fights are sampled with everyone exploring on to the end, for more visits to strong places. */
export const sampled = (care: Care): Style => ({ ...HABITS[care].style, awake: 'explore' });

/** One whole run with every fight in it really fought: how each visit went, for the odds, and how the run ended, to hold the odds against. */
export function realRun(seed: number, care: Care) {
  const visits: Visit[] = [];
  const goIn = (s: Econ) => {
    const r = fightHere(s);
    visits.push(r.visit);
    return r.s;
  };
  return { seed, care, visits, end: summary(playRun(seed, sampled(care), walkerOf(care, goIn))) };
}
