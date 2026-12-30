// Two simple players, used by the tests and by hand checks in the browser. The sandbox itself does not load them.
import { dist, heroes, play, reach, start, targets, tile, type Order, type State } from './inside';
import { holdPos, inRange, me, nextJolt, options, type Climb, type Hold } from './climb';

export const last = (s: State, o: Order) => play(s, o).at(-1)?.state ?? s;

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
        const open = [tile(s, c, r, 0), tile(s, c, r, 2)].some((t) => !['#', 'O', 'N', 'C'].includes(t));
        if (!open) continue;
        out.set(`${c},${r}`, at.n + 1);
        q.push({ c, r, n: at.n + 1 });
      }
  return out;
}

function worth(s: State): number {
  if (s.phase === 'won') return 1e6;
  if (s.phase === 'over') return -1e6;
  let v = (s.room + (s.offer.length ? 1 : 0)) * 1000 + s.freed * 30 - s.steps * 12 + s.toStep * 4;
  const f = far(s);
  for (const h of heroes(s)) v += h.health <= 0 ? -150 : h.health * 12 + (h.out ? 60 : -(f.get(`${h.c},${h.r}`) ?? 20) * 9);
  for (const u of s.units) if (!u.hero && u.kind !== 'stone') v -= Math.max(0, u.health) * (u.kind === 'driver' ? 40 : 4);
  v -= s.grid.filter((t) => t === 'R').length * 150;
  return v;
}

/** The best next order: tries each hero's moves and hits, and scores the board after the turn ends. */
export function bestOrders(s: State): Order[] {
  if (s.offer.length) return [{ do: 'take', way: s.turn % s.offer.length }];
  for (const h of heroes(s)) {
    if (h.out || h.health <= 0 || h.moved || h.acted) continue;
    let best: Order[] = [];
    let score = -Infinity;
    for (const spot of reach(s, h).values()) {
      const go: Order[] = spot.n ? [{ do: 'move', id: h.id, c: spot.c, r: spot.r }] : [];
      const at = go.length ? last(s, go[0]!) : s;
      const me = at.units.find((u) => u.id === h.id);
      const plans: Order[][] = [go];
      if (me && !at.offer.length && at.phase === 'play') {
        plans.push([...go, { do: 'brace', id: h.id }]);
        for (const x of targets(at, me)) plans.push([...go, { do: 'hit', id: h.id, c: x.c, r: x.r }]);
      }
      for (const plan of plans) {
        const o = plan.length > go.length ? last(at, plan.at(-1)!) : at;
        const v = o.phase === 'play' && !o.offer.length ? worth(last(o, { do: 'end' })) : worth(o);
        if (v > score) [score, best] = [v, plan];
      }
    }
    if (best.length) return best;
  }
  return [{ do: 'end' }];
}

export function playInside(seed: number, crew?: Parameters<typeof start>[1], room = 0): State {
  let s = start(seed, crew, room);
  while (s.phase === 'play' && s.turn < 80) for (const o of bestOrders(s)) s = last(s, o);
  return s;
}

/** What a steady climber does now: brace for shocks, leave a hold that is aimed at, hit what is near, and otherwise climb. */
export function climbNext(s: Climb, trail: number[]): { do: 'brace' | 'wait' } | { do: 'strike' | 'jump'; id: number } {
  const here = s.holds[s.at]!;
  const aimed = s.aims.some((a) => a.hold === s.at && a.left < 1);
  if (!aimed && here.kind !== 'bark' && nextJolt(s).left < 0.35 && (here.kind !== 'ledge' || s.scene === 'back')) return { do: 'brace' };
  if (s.jump || s.fall || (here.kind === 'ledge' && s.grip < 90 && !aimed)) return { do: 'wait' };
  const foe = inRange(s).find((f) => f.kind !== 'mite');
  if (foe && !aimed && s.spear <= 0) return { do: 'strike', id: foe.id };
  if (foe && !aimed && here.kind !== 'bark') return { do: 'wait' };
  const p = me(s);
  if (s.scene === 'chest') {
    // The shortest way down, crossing when the walls are close.
    const all = s.holds.filter((h) => h.scene === 'chest');
    const far = new Map([[all.find((h) => h.phase === -3)!.id, 0]]);
    for (const [id, n] of far) for (const h of all) if (!far.has(h.id) && Math.hypot((h.x - s.holds[id]!.x) * 0.53, h.y - s.holds[id]!.y) < 100) far.set(h.id, n + 1);
    const next = options(s).filter((h) => (far.get(h.id) ?? 99) < (far.get(s.at) ?? 99)).sort((a, b) => far.get(a.id)! - far.get(b.id)!)[0];
    return next ? { do: 'jump', id: next.id } : { do: 'wait' };
  }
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
  return next ? { do: 'jump', id: next.id } : { do: 'wait' };
}
