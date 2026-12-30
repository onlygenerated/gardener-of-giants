import { describe, expect, it } from 'vitest';
import { climbNext } from './bots';
import { CLIMB, foePos, holdPos, jumpTo, startClimb, strike, takeGear, tick, type Climb } from './climb';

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

/** Holds you can get to at some moment of the walk, ignoring gear. */
function reachable(s: Climb, scene: Climb['scene'], from: number): Set<number> {
  const times = [0, 1, 2, 3, 4].map((t) => ({ ...s, walked: t, time: 3.75 }));
  const reach = scene === 'leg' ? CLIMB.legReach : scene === 'heart' ? CLIMB.heartReach : CLIMB.reach;
  const got = new Set([from]);
  for (const id of got)
    for (const h of s.holds)
      if (h.scene === scene && !got.has(h.id) && times.some((t) => Math.hypot(holdPos(t, h).x - holdPos(t, s.holds[id]!).x, holdPos(t, h).y - holdPos(t, s.holds[id]!).y) < reach - 2)) got.add(h.id);
  return got;
}

describe('climbing the living giant', () => {
  it('always has a way up, across and down, and to every captive', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const s = startClimb(seed);
      const top = s.holds.find((h) => h.phase === -1)!.id;
      const chest = s.holds.find((h) => h.scene === 'chest')!.id;
      for (const [scene, from, mark] of [['leg', 0, -1], ['back', top, -2], ['chest', chest, -3]] as const) {
        const got = reachable(s, scene, from);
        expect([seed, scene, got.has(s.holds.find((h) => h.phase === mark)!.id)]).toEqual([seed, scene, true]);
        const c = foePos({ ...s, time: 3.75 }, s.foes.find((f) => f.kind === 'cocoon' && f.scene === scene)!);
        const near = [...got].some((id) => Math.hypot(holdPos({ ...s, time: 3.75 }, s.holds[id]!).x - c.x, holdPos({ ...s, time: 3.75 }, s.holds[id]!).y - c.y) < 113);
        expect([seed, scene, 'captive', near]).toEqual([seed, scene, 'captive', true]);
      }
    }
  });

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
