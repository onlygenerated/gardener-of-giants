import { describe, expect, it } from 'vitest';
import { climbNext } from './bots';
import { CLIMB, jumpTo, startClimb, strike, takeGear, tick, type Climb } from './climb';

/** `slow` is the pause between jumps, in seconds. */
function climb(seed: number, slow: number): Climb {
  const s = startClimb(seed);
  let pause = 0;
  const trail: number[] = [];
  while (s.phase === 'play' && s.time < 400) {
    if (s.offer.length) takeGear(s, s.offer[seed % 3]!);
    tick(s, 1 / 60);
    s.fx = [];
    pause -= 1 / 60;
    const next = climbNext(s, trail);
    s.brace = next.do === 'brace';
    if (pause > 0) continue;
    if (next.do === 'strike') strike(s, next.id);
    if (next.do === 'jump' && jumpTo(s, next.id)) {
      trail.push(next.id);
      pause = CLIMB.jump + slow;
    }
  }
  return s;
}

describe('climbing the living giant', () => {
  it('can be climbed to the heart and won, at a brisk and at a calm pace', () => {
    const say: string[] = [];
    let won = 0;
    for (const slow of [0.3, 0.7])
      for (let seed = 1; seed <= 8; seed++) {
        const s = climb(seed, slow);
        if (s.phase === 'won') won++;
        say.push(`${slow} ${s.phase} ${s.scene} ${Math.round(s.time)}s falls ${s.falls} health ${s.health} lost ${s.lost.length} at ${s.at} ${s.why}`);
      }
    console.log(say.join('\n'));
    expect(won).toBeGreaterThan(4);
  }, 60000);
});
