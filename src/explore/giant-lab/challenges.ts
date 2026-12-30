import type { Lab } from './lab';
import type { VersionId } from './versions';

// Fights picked because one version is at its best in them. Scripted players checked each: moving and planning can do it, and
// standing still cannot (lab.test.ts).

export interface Challenge {
  id: string;
  version: VersionId;
  deal: number;
  name: string;
  /** Win by the end of this round, with at most this many fallen. */
  by: number;
  fell: number;
  why: string;
}
export const CHALLENGES: Challenge[] = [
  { id: 'hide', version: 'A1', deal: 309, name: 'Three locks, three keys', by: 7, fell: 1, why: 'Your big thrower opens the hide, but it takes something else to get through the rage.' },
  { id: 'new', version: 'A3', deal: 311, name: 'Never the same twice', by: 8, fell: 1, why: 'A team that can do almost every trick. Keep some back so there is always a fresh one.' },
  { id: 'wait', version: 'B2', deal: 304, name: 'Worth the wait', by: 7, fell: 1, why: 'Holding pieces back every other round beats using them as soon as they are ready.' },
  { id: 'behind', version: 'C1', deal: 314, name: 'Behind its back', by: 8, fell: 0, why: 'Split up, so that whoever it turns to leaves the others behind it.' },
  { id: 'ground', version: 'C2', deal: 303, name: 'Solid ground', by: 7, fell: 0, why: 'A strong gong on ground that keeps falling away.' },
  { id: 'pages', version: 'C3', deal: 308, name: 'Every page', by: 8, fell: 1, why: 'Each playbook suits another round here. Try to use all six.' },
  { id: 'all', version: 'D', deal: 306, name: 'The whole fight', by: 7, fell: 0, why: 'Hold big pieces for the hide, cover through the rage, then a long chain on the heart.' },
];
export const goalOf = (c: Challenge) => `Win by round ${c.by}${c.fell ? ` and lose at most ${c.fell} ${c.fell > 1 ? 'people' : 'person'}` : ' and lose nobody'}.`;
export const isDone = (c: Challenge, f: Lab) => !!f.over?.won && f.round <= c.by && f.fell.length <= c.fell;
