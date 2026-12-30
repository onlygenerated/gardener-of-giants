import { giantHex, type Game, type Road } from './roads';
import { dist } from './land';

// What kind of giant this one is: one of four, hidden, and true whether or not you work it out. Each makes one road kinder.
// Naming it is a bet: the fewer clues you had, the bigger the prize on whichever road you take. Rules only.

export type Nature = 'lame' | 'cracked' | 'drowsy' | 'homesick';
export const NATURES: Nature[] = ['lame', 'cracked', 'drowsy', 'homesick'];
export const NATURE: Record<Nature, { name: string; line: string; clue: string; helps: Road[] }> = {
  lame: { name: 'Lame', line: 'It has a bad leg. Its legs give out twice as fast, and its leans are smaller', clue: 'Its steps are even', helps: ['siege', 'trade'] },
  cracked: { name: 'Cracked', line: 'An old break in its shell. The shell takes half as much, and blows on its back do 2x', clue: 'Its shell is whole', helps: ['siege', 'fight'] },
  drowsy: { name: 'Drowsy', line: 'It keeps stopping. More turns when it stands still', clue: 'It never stops to rest', helps: ['fight', 'siege'] },
  homesick: { name: 'Homesick', line: 'It keeps looking back. It calms sooner, 7 instead of 10', clue: 'It never looks back', helps: ['trade'] },
};
export const possible = (g: Game) => NATURES.filter((n) => !g.notNature.includes(n));
/** 1.6x with no clues, down to 1.15x when it is certain. */
export const PRIZES = [0, 1.15, 1.3, 1.45, 1.6];
export const prizeNow = (g: Game) => (g.lostBet ? 1 : PRIZES[possible(g).length]);
export const canWatch = (g: Game) => dist(g.squad, giantHex(g)) <= 2 && possible(g).length > 1;

/** Rules one out, and says how you know. */
export function clue(g: Game): string | null {
  const wrong = possible(g).filter((n) => n !== g.nature);
  if (!wrong.length) return null;
  const n = wrong[(g.seed + g.day) % wrong.length];
  g.notNature.push(n);
  return `${NATURE[n].clue}. It is not ${NATURE[n].name.toLowerCase()}.`;
}
