import { describe, expect, it } from 'vitest';
import { last, playInside } from './bots';
import { foresee, play, start } from './inside';
import { ROOMS } from './rooms';

describe('inside the living giant', () => {
  it('has well formed rooms', () => {
    for (const room of ROOMS) {
      expect(room.grid.length).toBe(10);
      for (const row of room.grid) expect(row.length).toBe(9);
      for (const strip of Object.values(room.strips)) {
        expect(strip.length).toBe(12);
        expect(strip.slice(0, 2) + strip.slice(10)).toBe('####');
      }
    }
  });

  it('throws everyone exactly where the preview says', () => {
    let s = start(5);
    while (s.toStep > 1) s = last(s, { do: 'end' });
    expect(s.toStep).toBe(1);
    const seen = foresee(s).state;
    const step = play(s, { do: 'end' }).filter((x) => x.ev.type === 'step' || x.ev.type === 'slide').at(-1)!.state;
    for (const u of step.units.filter((x) => x.health > 0)) {
      const p = seen.units.find((x) => x.id === u.id)!;
      expect([u.id, u.c, u.r]).toEqual([p.id, p.c, p.r]);
    }
  });

  it('can be won', () => {
    const runs = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => playInside(seed));
    console.log(runs.map((s) => `${s.phase} room ${s.room} turn ${s.turn} steps ${s.steps} lost ${s.lost.length} ${s.why}`).join('\n'));
    expect(runs.some((s) => s.phase === 'won')).toBe(true);
  }, 60000);
});

describe('the driver', () => {
  it('cannot lean the giant toward a rein that is cut', () => {
    for (let seed = 1; seed < 20; seed++) {
      const s = start(seed, ['warden', 'hunter'], 3);
      s.grid[1] = '.'; // the left rein
      s.leans = [0, 0];
      let at = s;
      for (let i = 0; i < 6 && at.phase === 'play'; i++) at = last(at, { do: 'end' });
      for (const d of at.leans) expect([2, 3]).not.toContain(d);
    }
  });
});
