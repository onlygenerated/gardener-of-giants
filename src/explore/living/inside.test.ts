import { describe, expect, it } from 'vitest';
import { ROOMS } from './rooms';
import { dist, foresee, heroes, play, reach, start, targets, tile, type Order, type State } from './inside';

const last = (s: State, o: Order) => play(s, o).at(-1)?.state ?? s;

/** Steps to the way on, counting a sliding column as open wherever either position is open. */
function far(s: State): Map<string, number> {
  const out = new Map<string, number>();
  const goals: [number, number][] = [];
  const d = s.units.find((u) => u.kind === 'driver');
  for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) if (['X', 'R'].includes(tile(s, c, r))) goals.push([c, r]);
  if (!goals.length && d) goals.push([d.c, d.r]);
  const q = goals.map(([c, r]) => ({ c, r, n: 0 }));
  for (const g of q) out.set(`${g.c},${g.r}`, 0);
  for (let at = q.shift(); at; at = q.shift())
    for (let c = 0; c < 9; c++)
      for (let r = 0; r < 10; r++) {
        if (out.has(`${c},${r}`) || dist({ c, r }, at) !== 1) continue;
        const open = [tile(s, c, r, 0), tile(s, c, r, 2)].some((t) => !['#', 'O', 'N'].includes(t));
        if (!open) continue;
        out.set(`${c},${r}`, at.n + 1);
        q.push({ c, r, n: at.n + 1 });
      }
  return out;
}

function worth(s: State): number {
  if (s.phase === 'won') return 1e6;
  if (s.phase === 'over') return -1e6;
  let v = s.room * 1000 - s.steps * 12 + s.toStep * 4;
  const f = far(s);
  for (const h of heroes(s)) v += h.health <= 0 ? -150 : h.health * 12 + (h.out ? 60 : -(f.get(`${h.c},${h.r}`) ?? 20) * 9);
  for (const u of s.units) if (!u.hero && u.kind !== 'stone') v -= Math.max(0, u.health) * (u.kind === 'driver' ? 40 : 4);
  v -= s.grid.filter((t) => t === 'R').length * 150;
  return v;
}

/** A simple player: tries each hero's moves and hits, and keeps what looks best after the turn ends. */
export function bot(seed: number, crew?: Parameters<typeof start>[1]) {
  let s = start(seed, crew);
  while (s.phase === 'play' && s.turn < 80) {
    for (const h of heroes(s)) {
      if (h.out || h.health <= 0) continue;
      const room = s.room;
      let best = s;
      let score = -Infinity;
      for (const spot of reach(s, h).values()) {
        const at = spot.n ? last(s, { do: 'move', id: h.id, c: spot.c, r: spot.r }) : s;
        const me = at.units.find((u) => u.id === h.id);
        const options = [at];
        if (me && at.room === room && at.phase === 'play') {
          options.push(last(at, { do: 'brace', id: h.id }));
          for (const x of targets(at, me)) options.push(last(at, { do: 'hit', id: h.id, c: x.c, r: x.r }));
        }
        for (const o of options) {
          const v = o.phase === 'play' && o.room === room ? worth(last(o, { do: 'end' })) : worth(o);
          if (v > score) [score, best] = [v, o];
        }
      }
      s = best;
      if (s.room !== room || s.phase !== 'play') break;
    }
    if (s.phase === 'play') s = last(s, { do: 'end' });
  }
  return s;
}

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
    const runs = [1, 2, 3, 4, 5, 6].map((seed) => bot(seed));
    console.log(runs.map((s) => `${s.phase} room ${s.room} turn ${s.turn} steps ${s.steps} lost ${s.lost.length} ${s.why}`).join('\n'));
    expect(runs.some((s) => s.phase === 'won')).toBe(true);
  }, 60000);
});
