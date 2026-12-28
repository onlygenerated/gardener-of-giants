import { describe, expect, it } from 'vitest';
import { CLIMB, holdPos, inRange, jumpTo, me, nextJolt, options, startClimb, strike, tick, type Climb, type Hold } from './climb';

/** A steady player: braces for shocks, leaves a hold that is aimed at, hits what is near, and otherwise climbs. `slow` is the pause between jumps. */
function climb(seed: number, slow: number): Climb {
  const s = startClimb(seed);
  let pause = 0;
  const trail: number[] = [];
  while (s.phase === 'play' && s.time < 400) {
    tick(s, 1 / 60);
    s.fx = [];
    pause -= 1 / 60;
    const here = s.holds[s.at]!;
    const j = nextJolt(s);
    const aimed = s.aims.some((a) => a.hold === s.at && a.left < 1);
    s.brace = !aimed && here.kind !== 'bark' && j.left < 0.35 && (here.kind !== 'ledge' || s.scene === 'back');
    if (s.brace || pause > 0 || s.jump || s.fall) continue;
    if (here.kind === 'ledge' && s.grip < 90 && !aimed) continue;
    const foe = inRange(s).find((f) => f.kind !== 'mite');
    if (foe && s.spear <= 0 && !aimed) {
      strike(s, foe.id);
      continue;
    }
    if (foe && !aimed && here.kind !== 'bark') continue;
    const p = me(s);
    const knot = s.foes.find((f) => f.scene === 'heart' && f.health > 0 && f.kind === 'knot') ?? s.foes.find((f) => f.kind === 'driver')!;
    const worth = (h: Hold) => {
      const q = holdPos(s, h);
      const again = trail.slice(-5).includes(h.id) ? 90 : 0;
      const kind = h.kind === 'ledge' ? 20 : h.kind === 'gill' ? -25 : 0;
      if (s.scene === 'leg') return p.y - q.y + kind - again;
      if (s.scene === 'back') return p.x - q.x + kind - again;
      const k = knot.hold >= 0 ? holdPos(s, s.holds[knot.hold]!) : knot;
      return -Math.hypot(q.x - k.x, q.y - k.y) + kind - again * 2;
    };
    const next = options(s).sort((a, b) => worth(b) - worth(a))[0];
    if (next && jumpTo(s, next.id)) {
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
