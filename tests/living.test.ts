import { describe, expect, it } from 'vitest';
import { isEdge } from '../src/board/board';
import { TERRAIN, type TerrainId } from '../src/board/terrain';
import { chamberAt, chamberById, startChamberFight } from '../src/corpse/corpse';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { hexDistance, hexKey, hexesInRange, type Hex } from '../src/hex/hex';
import { planFoes } from '../src/fight/ai';
import { autoPlanHeroes } from '../src/fight/autoplay';
import { addAction, cutHexes, legalMoves, schedule, timeLeft, usedTicks, visibleFoes, whyNot } from '../src/fight/plan';
import { playbackAt, endTickOf } from '../src/fight/playback';
import { resolveRound } from '../src/fight/resolve';
import { ACTIONS, FIGHT, LIVING, type KindId } from '../src/fight/rules';
import { castShot, angleBetween, isConcealed, lineOfSight, unitSpotted } from '../src/fight/sight';
import { boardFrom, makeUnit, unitById, type FightState } from '../src/fight/state';
import { LIVING_ARENA, newArena } from '../src/fight/testFight';
import { frameLines, outcomeLine } from '../src/fight/describe';
import { heroChoice, takeTurn, type TurnChoice } from '../src/fight/turns';
import { reachFight } from './mossbackWalk';

/** A fight with no fog on a hexagonal board of radius 4, with the given terrain and units. Foes have no plans. */
function field(units: [string, KindId, Hex][], terrain: [Hex, TerrainId][] = []): FightState {
  return {
    board: boardFrom(
      hexesInRange({ q: 0, r: 0 }, 4),
      Object.fromEntries(terrain.map(([h, t]) => [hexKey(h), t])),
    ),
    units: units.map(([id, kind, at]) => makeUnit(id, kind, at)),
    round: 1,
    phase: 'plan',
    rng: 1,
    explored: [],
    fog: false,
  };
}

const get = (s: FightState, id: string) => unitById(s, id)!;
const step = (q: number, r: number) => ({ type: 'step' as const, by: { q, r } });
const dash = (q: number, r: number) => ({ type: 'dash' as const, by: { q, r } });
const at = (q: number, r: number): Hex => ({ q, r });

describe('roots', () => {
  it('a move onto roots costs extra ticks, and the lane shows it', () => {
    const s = field([['a', 'hunter', at(0, 2)], ['f', 'boar', at(3, -4)]], [[at(0, 1), 'roots']]);
    const a = get(s, 'a');
    expect(addAction(s, a, step(0, -1))).toBe(true);
    expect(usedTicks(a.plan)).toBe(15 + LIVING.rootDrag);
    expect(timeLeft(a)).toBe(FIGHT.roundTicks - 15 - LIVING.rootDrag);
    // The next action starts after the drag.
    expect(addAction(s, a, { type: 'quick', target: 'f' })).toBe(false);
    expect(addAction(s, a, step(0, -1))).toBe(true);
    expect(schedule(a.plan).map((e) => [e.start, e.cost])).toEqual([[0, 25], [25, 15]]);
  });

  it('a Dash pays for every root hex it crosses', () => {
    const s = field([['a', 'hunter', at(0, 2)], ['f', 'boar', at(3, -4)]], [[at(0, 1), 'roots'], [at(0, 0), 'roots']]);
    const a = get(s, 'a');
    expect(addAction(s, a, dash(0, -2))).toBe(true);
    expect(usedTicks(a.plan)).toBe(25 + 2 * LIVING.rootDrag);
  });

  it('leaving roots is free, and plain hexes cost nothing extra', () => {
    const s = field([['a', 'hunter', at(0, 1)], ['f', 'boar', at(3, -4)]], [[at(0, 1), 'roots']]);
    const a = get(s, 'a');
    expect(addAction(s, a, step(0, -1))).toBe(true);
    expect(usedTicks(a.plan)).toBe(15);
  });

  it('a move whose roots no longer fit the clock is not offered', () => {
    const s = field([['a', 'hunter', at(0, 2)], ['f', 'boar', at(3, -4)]], [[at(0, 1), 'roots']]);
    const a = get(s, 'a');
    // 45 ticks used: 15 left, a plain step fits but a step onto roots (25) does not.
    for (const by of [step(1, 0), step(-1, 0), step(1, 0)]) expect(addAction(s, a, by)).toBe(true);
    expect(timeLeft(a)).toBe(15);
    const options = legalMoves(s, a, 'step');
    expect(options.length).toBeGreaterThan(0);
    expect(options.every((m) => m.drag === 0)).toBe(true);
    expect(options.map((m) => hexKey(m.to))).not.toContain(hexKey(at(0, 1)));
  });

  it('a move onto roots still lands on its first tick: the drag is paid after it', () => {
    const s = field([['a', 'hunter', at(0, 2)], ['f', 'boar', at(3, -4)]], [[at(0, 1), 'roots']]);
    const a = get(s, 'a');
    addAction(s, a, step(0, -1));
    const r = resolveRound(s);
    expect(r.frames[0].tick).toBe(0);
    expect(r.frames[0].moves[0].to).toEqual(at(0, 1));
  });

  it('creatures are slowed too, and plan their roots into the lane', () => {
    const s = field(
      [['a', 'hunter', at(0, 3)], ['f', 'boar', at(0, 0)]],
      [[at(0, 1), 'roots'], [at(1, 1), 'roots'], [at(-1, 1), 'roots'], [at(1, 0), 'roots'], [at(-1, 0), 'roots']],
    );
    planFoes(s);
    const f = get(s, 'f');
    const moves = f.plan.filter((p) => p.by);
    expect(moves.length).toBeGreaterThan(0);
    expect(usedTicks(f.plan)).toBeLessThanOrEqual(FIGHT.roundTicks);
    // Every move into a root hex carries its drag.
    let p = f.hex;
    for (const m of f.plan) {
      if (!m.by) continue;
      const reach = Math.max(Math.abs(m.by.q), Math.abs(m.by.r), Math.abs(m.by.q + m.by.r));
      let roots = 0;
      for (let k = 1; k <= reach; k++) {
        p = { q: p.q + m.by.q / reach, r: p.r + m.by.r / reach };
        if (s.board.byKey.get(hexKey(p))?.terrain === 'roots') roots++;
      }
      expect(m.drag ?? 0).toBe(roots * LIVING.rootDrag);
    }
  });
});

describe('spore patches', () => {
  it('a unit standing in a patch as the round ends takes the damage', () => {
    const s = field([['a', 'hunter', at(0, 3)], ['f', 'boar', at(0, -4)]], [[at(0, 2), 'spores']]);
    addAction(s, get(s, 'a'), step(0, -1));
    const r = resolveRound(s);
    const last = r.frames[r.frames.length - 1];
    expect(last.tick).toBe(FIGHT.roundTicks);
    expect(last.spores).toEqual([{ id: 'a', damage: LIVING.sporeDamage }]);
    expect(get(r.state, 'a').hp).toBe(12 - LIVING.sporeDamage);
  });

  it('passing through a patch costs nothing', () => {
    const s = field([['a', 'hunter', at(0, 3)], ['f', 'boar', at(0, -4)]], [[at(0, 2), 'spores']]);
    addAction(s, get(s, 'a'), step(0, -1));
    addAction(s, get(s, 'a'), step(0, -1));
    const r = resolveRound(s);
    expect(get(r.state, 'a').hp).toBe(12);
    expect(r.frames.every((f) => f.spores.length === 0)).toBe(true);
  });

  it('standing still in a patch hurts, creatures included, but puffcaps are unharmed', () => {
    const s = field(
      [['a', 'hunter', at(0, 3)], ['boar', 'boar', at(2, -3)], ['puff', 'puffcap', at(-2, -2)]],
      [[at(0, 3), 'spores'], [at(2, -3), 'spores'], [at(-2, -2), 'spores']],
    );
    const r = resolveRound(s);
    expect(get(r.state, 'a').hp).toBe(12 - LIVING.sporeDamage);
    expect(get(r.state, 'boar').hp).toBe(10 - LIVING.sporeDamage);
    expect(get(r.state, 'puff').hp).toBe(5);
  });

  it('can fell a unit, and the fight ends with it', () => {
    const s = field([['a', 'hunter', at(0, 3)], ['f', 'boar', at(0, -4)]], [[at(0, 3), 'spores']]);
    get(s, 'a').hp = 2;
    const r = resolveRound(s);
    expect(get(r.state, 'a').alive).toBe(false);
    expect(r.state.phase).toBe('lost');
    expect(r.frames[r.frames.length - 1].fell).toEqual(['a']);
  });

  it('a creature does not walk into a patch it would have to stand in, but may leave one', () => {
    const s = field(
      [['a', 'hunter', at(0, 3)], ['f', 'boar', at(0, 0)]],
      [[at(0, 1), 'spores'], [at(1, 0), 'spores'], [at(-1, 1), 'spores']],
    );
    planFoes(s);
    const f = get(s, 'f');
    let p = f.hex;
    for (const m of f.plan) if (m.by) p = { q: p.q + m.by.q, r: p.r + m.by.r };
    expect(s.board.byKey.get(hexKey(p))?.terrain).not.toBe('spores');
    // Already in a patch, it can still move on.
    const inside = field([['a', 'hunter', at(0, 3)], ['f', 'boar', at(0, 0)]], [[at(0, 0), 'spores'], [at(0, 1), 'spores']]);
    planFoes(inside);
    expect(get(inside, 'f').plan.some((m) => m.by)).toBe(true);
  });

  it('shows in the replay at the end of the round', () => {
    const s = field([['a', 'hunter', at(0, 3)], ['f', 'boar', at(0, -4)]], [[at(0, 3), 'spores']]);
    const r = resolveRound(s);
    const view = playbackAt(s, r.frames, endTickOf(r.frames, false));
    expect(view.floaters.map((f) => f.text)).toContain(`-${LIVING.sporeDamage}`);
    expect(view.units.a.hp).toBe(12 - LIVING.sporeDamage);
    expect(frameLines(r.frames[r.frames.length - 1], s).join(' ')).toContain('spore');
  });
});

describe('vines', () => {
  const wall = (): FightState =>
    field([['a', 'hunter', at(0, 2)], ['f', 'boar', at(0, -2)]], [[at(0, 0), 'vines']]);

  it('block sight and shots, but not moving', () => {
    const s = wall();
    expect(lineOfSight(s.board, at(0, 2), at(0, -2))).toBe(false);
    expect(unitSpotted(s, get(s, 'f'))).toBe(true);
    expect(castShot(s, get(s, 'a'), angleBetween(at(0, 2), at(0, -2)), 5).hit).toBeNull();
    expect(legalMoves(s, { ...get(s, 'a'), hex: at(0, 1) }, 'step').map((m) => hexKey(m.to))).toContain(hexKey(at(0, 0)));
  });

  it('a hero next to them can plan a Cut, and only a hero next to them', () => {
    const s = wall();
    const a = get(s, 'a');
    expect(whyNot(s, a, 'cut')).toBe('No vines in reach');
    expect(addAction(s, a, { type: 'cut', at: at(0, 0) })).toBe(false);
    a.hex = at(0, 1);
    expect(cutHexes(s, a)).toEqual([at(0, 0)]);
    expect(whyNot(s, a, 'cut')).toBeNull();
    expect(addAction(s, a, { type: 'cut', at: at(0, 0) })).toBe(true);
    // The same vines cannot be cut twice in one plan.
    expect(whyNot(s, a, 'cut')).toBe('No vines in reach');
    // A hero that plans to step next to them can cut from there.
    const b = field([['a', 'hunter', at(0, 2)], ['f', 'boar', at(0, -2)]], [[at(0, 0), 'vines']]);
    addAction(b, get(b, 'a'), step(0, -1));
    expect(cutHexes(b, get(b, 'a'))).toEqual([at(0, 0)]);
  });

  it('a Cut opens the line on its tick, so a shot that lands then goes through', () => {
    const s = field([['a', 'hunter', at(0, 1)], ['b', 'spotter', at(1, 1)], ['f', 'boar', at(0, -2)]], [[at(0, 0), 'vines']]);
    // The Spotter's line to the foe crosses the vines at hex 0,0... Its target is hidden behind them, so aim by plan order:
    // the Hunter cuts on tick 0; next round shots see through.
    expect(addAction(s, get(s, 'a'), { type: 'cut', at: at(0, 0) })).toBe(true);
    const r = resolveRound(s);
    expect(r.frames[0].cuts).toEqual([{ by: 'a', at: at(0, 0), ok: true }]);
    expect(r.state.board.byKey.get(hexKey(at(0, 0)))?.terrain).toBe('cutVines');
    expect(lineOfSight(r.state.board, at(0, 1), at(0, -2))).toBe(true);
    expect(get(r.state, 'f').alive).toBe(true);
    // The fight's own board was not touched: resolving is pure.
    expect(s.board.byKey.get(hexKey(at(0, 0)))?.terrain).toBe('vines');
  });

  it('a Cut fails when the hero is no longer next to the vines', () => {
    const s = field([['a', 'hunter', at(0, 1)], ['f', 'boar', at(3, -4)]], [[at(0, 0), 'vines']]);
    addAction(s, get(s, 'a'), { type: 'cut', at: at(0, 0) });
    // Ordinary meadow behind: step the hero away first, then the cut finds nothing in reach.
    get(s, 'a').plan = [step(0, 1), { type: 'cut', at: at(0, 0) }];
    const r = resolveRound(s);
    expect(r.frames.flatMap((f) => f.cuts)).toEqual([{ by: 'a', at: at(0, 0), ok: false }]);
    expect(r.state.board.byKey.get(hexKey(at(0, 0)))?.terrain).toBe('vines');
  });

  it('shows in the replay from the tick of the cut', () => {
    const s = wall();
    get(s, 'a').hex = at(0, 1);
    addAction(s, get(s, 'a'), step(0, 1));
    get(s, 'a').plan = [{ type: 'cut', at: at(0, 0) }];
    const r = resolveRound(s);
    expect(playbackAt(s, r.frames, -1).cuts).toEqual([]);
    expect(playbackAt(s, r.frames, 0).cuts).toEqual([at(0, 0)]);
    expect(frameLines(r.frames[0], s).join(' ')).toContain('Cut');
  });
});

describe('the vine snake in the vines', () => {
  const ambush = (): FightState =>
    field([['a', 'hunter', at(0, 3)], ['b', 'brewer', at(1, 3)], ['sn', 'vineSnake', at(0, 0)]], [[at(0, 0), 'vines']]);

  it('is hidden from heroes who are not next to it, and cannot be aimed at', () => {
    const s = ambush();
    const heroes = [at(0, 3), at(1, 3)];
    expect(isConcealed(s.board, 'vineSnake', at(0, 0), false, heroes)).toBe(true);
    expect(unitSpotted(s, get(s, 'sn'))).toBe(false);
    expect(visibleFoes(s, get(s, 'a'))).toEqual([]);
    expect(whyNot(s, get(s, 'a'), 'quick')).toBe('No foe in sight');
  });

  it('is seen once a hero stands next to it, or once it strikes', () => {
    const s = ambush();
    get(s, 'a').hex = at(0, 1);
    expect(unitSpotted(s, get(s, 'sn'))).toBe(true);
    const t = ambush();
    get(t, 'sn').exposed = true;
    expect(unitSpotted(t, get(t, 'sn'))).toBe(true);
  });

  it('is seen as soon as the vines under it are cut', () => {
    const s = field([['a', 'hunter', at(0, 1)], ['sn', 'vineSnake', at(0, -1)]], [[at(0, -1), 'vines']]);
    get(s, 'sn').hex = at(0, -1);
    get(s, 'a').hex = at(0, 3);
    expect(unitSpotted(s, get(s, 'sn'))).toBe(false);
    s.board = boardFrom(hexesInRange({ q: 0, r: 0 }, 4), { [hexKey(at(0, -1))]: 'cutVines' });
    expect(unitSpotted(s, get(s, 'sn'))).toBe(true);
  });

  it('a creature that does not hide is never concealed, whatever it stands on', () => {
    const s = field([['a', 'hunter', at(0, 3)], ['f', 'boar', at(0, 0)]], [[at(0, 0), 'vines']]);
    expect(unitSpotted(s, get(s, 'f'))).toBe(true);
  });

  it('can be shot where it stands in the vines once it is seen', () => {
    const s = ambush();
    get(s, 'a').hex = at(0, 1);
    expect(visibleFoes(s, get(s, 'a')).map((u) => u.id)).toEqual(['sn']);
    expect(addAction(s, get(s, 'a'), { type: 'aimed', target: 'sn' })).toBe(true);
    const r = resolveRound(s);
    expect(get(r.state, 'sn').hp).toBe(2);
  });

  it('is given away by its lash, stays seen for the next round, and hides again after a quiet round', () => {
    const s = ambush();
    get(s, 'sn').hex = at(0, 0);
    // Put a hero two hexes away: in lash range, not next to it.
    get(s, 'a').hex = at(0, 2);
    get(s, 'sn').plan = [{ type: 'lash', target: 'a' }];
    expect(unitSpotted(s, get(s, 'sn'))).toBe(false);
    const r = resolveRound(s);
    const sn = get(r.state, 'sn');
    expect(r.frames[0].shots[0].by).toBe('sn');
    expect(sn.exposed).toBe(true);
    expect(unitSpotted(r.state, sn)).toBe(true);
    // In the replay the lash gives it away from the tick it strikes.
    expect(playbackAt(s, r.frames, 0).exposed).toEqual(['sn']);
    expect(playbackAt(s, r.frames, -1).exposed).toEqual([]);
    // A round with no attack and the hero out of reach: it hides again.
    const quiet = { ...r.state, units: r.state.units.map((u) => (u.id === 'a' ? { ...u, hex: at(0, 4) } : { ...u, plan: [] })) };
    const r2 = resolveRound(quiet);
    expect(get(r2.state, 'sn').exposed).toBe(false);
  });

  it('settles in vines within lash range of its target', () => {
    // The hero at 0,2 is 2 hexes from the vines at 0,0, which are the only cover near.
    const s = field([['a', 'hunter', at(0, 2)], ['sn', 'vineSnake', at(2, 0)]], [[at(0, 0), 'vines'], [at(1, 0), 'vines']]);
    planFoes(s);
    const sn = get(s, 'sn');
    let p = sn.hex;
    for (const m of sn.plan) if (m.by) p = { q: p.q + m.by.q, r: p.r + m.by.r };
    expect(s.board.byKey.get(hexKey(p))?.terrain).toBe('vines');
    expect(sn.plan.some((m) => m.type === 'lash')).toBe(true);
  });
});

describe('retreat', () => {
  it('the rim of the board is the edge', () => {
    const s = field([]);
    expect(isEdge(s.board, at(0, 4))).toBe(true);
    expect(isEdge(s.board, at(4, 0))).toBe(true);
    expect(isEdge(s.board, at(0, 3))).toBe(false);
    expect(isEdge(s.board, at(9, 9))).toBe(false);
  });

  it('can only be planned from an edge hex, counting where the hero will stand', () => {
    const s = field([['a', 'hunter', at(0, 3)], ['f', 'boar', at(0, -4)]]);
    const a = get(s, 'a');
    expect(whyNot(s, a, 'retreat')).toBe('Not at the edge');
    expect(addAction(s, a, { type: 'retreat' })).toBe(false);
    expect(addAction(s, a, step(0, 1))).toBe(true);
    expect(whyNot(s, a, 'retreat')).toBeNull();
    expect(addAction(s, a, { type: 'retreat' })).toBe(true);
    expect(whyNot(s, a, 'retreat')).toBe('Already planned');
  });

  it('ends the fight with the squad pulling out, and every survivor goes home', () => {
    const s = field([['a', 'hunter', at(0, 4)], ['b', 'brewer', at(0, 1)], ['f', 'boar', at(0, -3)]]);
    expect(addAction(s, get(s, 'a'), { type: 'retreat' })).toBe(true);
    const r = resolveRound(s);
    expect(r.frames[0].retreats).toEqual([{ by: 'a', ok: true }]);
    expect(r.state.phase).toBe('retreated');
    expect(r.state.units.filter((u) => u.side === 'hero' && u.alive).map((u) => u.id)).toEqual(['a', 'b']);
    expect(outcomeLine(r.state)).toContain('pulls out');
    expect(frameLines(r.frames[0], s).join(' ')).toContain('Retreat');
  });

  it('takes effect when it starts: what follows on the clock never happens', () => {
    const s = field([['a', 'hunter', at(0, 4)], ['b', 'brewer', at(0, 1)], ['f', 'boar', at(0, -1)]]);
    addAction(s, get(s, 'a'), { type: 'retreat' });
    addAction(s, get(s, 'b'), { type: 'quick', target: 'f' });
    // The Brewer's second shot would start at tick 20, after the Hunter has already gone.
    addAction(s, get(s, 'b'), { type: 'quick', target: 'f' });
    const r = resolveRound(s);
    expect(r.state.phase).toBe('retreated');
    expect(r.frames.map((f) => f.tick)).toEqual([0]);
  });

  it('later in the lane it goes later, and what happens before it still happens', () => {
    const s = field([['a', 'hunter', at(0, 4)], ['b', 'brewer', at(0, 1)], ['f', 'boar', at(0, -1)]]);
    addAction(s, get(s, 'b'), { type: 'quick', target: 'f' });
    addAction(s, get(s, 'a'), step(0, -1));
    addAction(s, get(s, 'a'), step(0, 1));
    addAction(s, get(s, 'a'), { type: 'retreat' });
    const r = resolveRound(s);
    expect(r.frames.map((f) => f.tick)).toEqual([0, 15, 30]);
    expect(get(r.state, 'f').hp).toBe(8);
    expect(r.state.phase).toBe('retreated');
  });

  it('fails if the hero falls on the tick it tries to leave', () => {
    const s = field([['a', 'hunter', at(0, 4)], ['b', 'brewer', at(0, 1)], ['f', 'boar', at(0, 3)]]);
    get(s, 'a').hp = 2;
    addAction(s, get(s, 'a'), { type: 'retreat' });
    // The boar's gore starts on the same tick and lands for 3.
    get(s, 'f').plan = [{ type: 'gore', target: 'a' }];
    const r = resolveRound(s);
    expect(r.frames[0].retreats).toEqual([{ by: 'a', ok: false }]);
    expect(get(r.state, 'a').alive).toBe(false);
    expect(r.state.phase).toBe('plan');
  });

  it('does not stop a fight that was already won on the same tick', () => {
    const s = field([['a', 'hunter', at(0, 4)], ['b', 'brewer', at(0, 3)], ['f', 'puffcap', at(0, 2)]]);
    get(s, 'f').hp = 2;
    addAction(s, get(s, 'a'), { type: 'retreat' });
    // The Brewer's quick shot also lands on tick 0 and fells the last creature: the win stands.
    addAction(s, get(s, 'b'), { type: 'quick', target: 'f' });
    const r = resolveRound(s);
    expect(r.state.phase).toBe('won');
  });
});

describe('the living-terrain test field', () => {
  it('has roots, spore patches and vines, and the snake starts hidden', () => {
    const s = newArena(LIVING_ARENA, 1);
    const kinds = new Set(s.board.cells.map((c) => c.terrain));
    for (const t of ['roots', 'spores', 'vines'] as const) expect(kinds.has(t)).toBe(true);
    expect(s.board.cells).toHaveLength(37);
    const snake = get(s, 'vineSnake');
    expect(s.board.byKey.get(hexKey(snake.hex))?.terrain).toBe('vines');
    expect(unitSpotted(s, snake)).toBe(false);
    expect(visibleFoes(s, get(s, 'hunter')).map((u) => u.id)).toEqual(['boar']);
  });

  it('plays a whole fight start to finish with the plain planner standing in for a player', () => {
    // Each seed is one full fight on the living field; every fight must end and never get stuck.
    for (let seed = 1; seed <= 8; seed++) {
      let s = newArena(LIVING_ARENA, seed);
      for (let guard = 0; guard < 40 && s.phase === 'plan'; guard++) {
        autoPlanHeroes(s);
        s = resolveRound(s).state;
      }
      expect(['won', 'lost', 'draw']).toContain(s.phase);
    }
  });
});

describe('living terrain in the Mossback, in place (milestone 14)', () => {
  const fightOf = (id: string) => {
    const i = reachFight(id, ['hunter', 'brewer']);
    return startChamberFight(i.world, i.corpse, chamberById(id)!, 1);
  };
  /** Makes `id` the next to act, by holding everyone else's clock back a tick. Changes `s`. */
  const nextUp = (s: FightState, id: string) => {
    const t = s.turns!;
    for (const u of s.units) if (u.id !== id && t.clocks[u.id] <= t.clocks[id]) t.clocks[u.id] = t.clocks[id] + 1;
    return s;
  };
  const free = (s: FightState, h: Hex) => !!s.board.byKey.get(hexKey(h)) && !TERRAIN[s.board.byKey.get(hexKey(h))!.terrain].blocksMove && !s.units.some((u) => u.alive && u.hex.q === h.q && u.hex.r === h.r);

  it('lays living terrain on the corpse map itself, chamber by chamber', () => {
    const ground = (id: string) => chamberById(id)!.hexes.map((h) => MOSSBACK_MAP.board.byKey.get(hexKey(h))!.terrain);
    const count = (id: string, t: TerrainId) => ground(id).filter((x) => x === t).length;
    expect(count('d', 'roots')).toBeGreaterThanOrEqual(5);
    expect(count('b', 'fern')).toBeGreaterThanOrEqual(8);
    expect(count('f', 'vines')).toBeGreaterThanOrEqual(3);
    expect(count('f', 'moss')).toBeGreaterThanOrEqual(6);
    expect(count('h', 'spores')).toBeGreaterThanOrEqual(4);
    expect(count('j', 'pollen')).toBe(3);
    // A fight's board takes that ground as it is.
    for (const id of ['b', 'd', 'f', 'j']) {
      const s = fightOf(id);
      for (const c of s.board.cells) expect(c.terrain, `${id} ${hexKey(c.hex)}`).toBe(MOSSBACK_MAP.board.byKey.get(hexKey(c.hex))!.terrain);
    }
  });

  it('drags at a step onto the log slope roots, in turn order', () => {
    const s = fightOf('d');
    const hunter = get(s, 'hunter');
    // Somewhere on the slope with a root next to it.
    const roots = s.board.cells.filter((c) => c.terrain === 'roots' && free(s, c.hex)).map((c) => c.hex);
    const from = s.board.cells.map((c) => c.hex).find((h) => free(s, h) && s.board.byKey.get(hexKey(h))!.terrain !== 'roots' && roots.some((r) => hexDistance(r, h) === 1))!;
    hunter.hex = { ...from };
    nextUp(s, 'hunter');
    const root = roots.find((r) => hexDistance(r, from) === 1)!;
    const c = heroChoice(s, { type: 'step', by: { q: root.q - from.q, r: root.r - from.r } });
    expect('choice' in c).toBe(true);
    const r = takeTurn(s, (c as { choice: TurnChoice }).choice);
    expect(r.cost).toBe(ACTIONS.step.cost + LIVING.rootDrag);
    expect(get(r.state, 'hunter').hex).toEqual(root);
  });

  it('lets a hero next to the lynx run vines cut them, opening the view in place', () => {
    const s = fightOf('f');
    const hunter = get(s, 'hunter');
    const vine = s.board.cells.find((c) => c.terrain === 'vines' && free(s, c.hex) && chamberAt(c.hex)?.id === 'f')!.hex;
    const next = s.board.cells.map((c) => c.hex).find((h) => free(s, h) && hexDistance(h, vine) === 1 && s.board.byKey.get(hexKey(h))!.terrain !== 'vines')!;
    hunter.hex = { ...next };
    nextUp(s, 'hunter');
    const c = heroChoice(s, { type: 'cut', at: vine });
    expect('choice' in c).toBe(true);
    const after = takeTurn(s, (c as { choice: TurnChoice }).choice).state;
    expect(after.board.byKey.get(hexKey(vine))!.terrain).toBe('cutVines');
    expect(TERRAIN[after.board.byKey.get(hexKey(vine))!.terrain].blocksSight).toBe(false);
  });
});
