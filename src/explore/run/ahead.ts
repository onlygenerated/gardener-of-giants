import { playOn } from './bot';
import { daysToCamp, inSight, type RunEcon } from './giant';

// The careful scripted player that also measures the win rates (npm run choices), with visits to places drawn from ones
// that were really fought. It is big, so this file is only loaded when someone fast-forwards.
import { drawHere } from '../../../tests/choices/odds';
import { HABITS, walkerOf } from '../../../tests/choices/player';
import { remember } from '../../../tests/choices/visit';

/** Days to camp that should be left, so that there is still something to do about the giant. */
const LEFT = 3;
/** Times it plays on with other luck, when a run is lost on the way or the giant shows too late. */
const TRIES = 12;

/** Plays this game on until the giant stands on explored ground. Null when camp does not live to see it. */
export function playAhead(s: RunEcon): RunEcon | null {
  let best: RunEcon | null = null;
  for (let luck = 1; luck <= TRIES; luck++) {
    const n = playOn(remember(s, { luck, visits: 0, tried: {} }), HABITS.careful.style, walkerOf('careful', drawHere), inSight);
    if (!inSight(n)) continue;
    if (!best || daysToCamp(n) > daysToCamp(best)) best = n;
    if (daysToCamp(n) >= LEFT) break;
  }
  if (!best) return null;
  const { memory: _, ...rest } = best as RunEcon & { memory?: unknown };
  // What happened on the way is in the Journal. Nothing of it is still to be told or asked.
  const geared = rest.people.filter((x) => x.job === 'trip').map((x) => x.id);
  return { ...rest, unread: [], jobless: [], run: { ...rest.run, news: [], geared, askOrder: false } };
}
