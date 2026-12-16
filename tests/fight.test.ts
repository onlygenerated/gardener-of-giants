import { describe, expect, it } from 'vitest';
import { withTerrain } from '../src/board/board';
import { TERRAIN, type TerrainId } from '../src/board/terrain';
import { chamberAt, chamberById, startChamberFight } from '../src/corpse/corpse';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { hexDistance, hexKey, hexesInRange, type Hex } from '../src/hex/hex';
import { autoPlanHeroes } from '../src/fight/autoplay';
import { addAction, clearPlan, ghostOf, legalMoves, undo, whyNot } from '../src/fight/plan';
import { resolveRound } from '../src/fight/resolve';
import { FIGHT, type KindId } from '../src/fight/rules';
import { castShot, angleBetween, lineOfSight, squadVision, updateExplored, visibleFrom } from '../src/fight/sight';
import { boardFrom, cloneFight, makeUnit, unitById, type FightState } from '../src/fight/state';
import { takeTurn } from '../src/fight/turns';
import { reachFight } from './mossbackWalk';
import { newTestFight } from '../src/fight/testFight';

/** A round open board of radius 4 with the given terrain and units, foes with empty plans. */
function arena(units: [string, KindId, Hex][], terrain: Record<string, TerrainId> = {}): FightState {
  return {
    board: boardFrom(hexesInRange({ q: 0, r: 0 }, 4), terrain),
    units: units.map(([id, kind, at]) => makeUnit(id, kind, at)),
    round: 1,
    phase: 'plan',
    rng: 1,
    explored: [],
  };
}

const get = (s: FightState, id: string) => unitById(s, id)!;
const step = (q: number, r: number) => ({ type: 'step' as const, by: { q, r } });

describe('sight lines and fog', () => {
  it('boulders block sight, pools and ferns do not', () => {
    const s = arena([], { [hexKey({ q: 0, r: 0 })]: 'stone', [hexKey({ q: 0, r: 1 })]: 'pool', [hexKey({ q: 1, r: 1 })]: 'fern' });
    expect(lineOfSight(s.board, { q: -2, r: 0 }, { q: 2, r: 0 })).toBe(false);
    expect(lineOfSight(s.board, { q: 0, r: -1 }, { q: 0, r: 3 })).toBe(false);
    expect(lineOfSight(s.board, { q: -1, r: 1 }, { q: 2, r: 1 })).toBe(true);
    // You can see the boulder itself.
    expect(lineOfSight(s.board, { q: -2, r: 0 }, { q: 0, r: 0 })).toBe(true);
  });

  it('sight is the same both ways', () => {
    const terrain: Record<string, TerrainId> = { [hexKey({ q: 1, r: 0 })]: 'stone', [hexKey({ q: -2, r: 1 })]: 'stone', [hexKey({ q: 0, r: -2 })]: 'pool' };
    const s = arena([], terrain);
    const hexes = s.board.cells.map((c) => c.hex);
    for (let i = 0; i < hexes.length; i += 3)
      for (let j = 0; j < hexes.length; j += 5)
        expect(lineOfSight(s.board, hexes[i], hexes[j])).toBe(lineOfSight(s.board, hexes[j], hexes[i]));
  });

  it('the squad sees only within its sight range, so far foes start in fog', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 4 }],
      ['f', 'deer', { q: 0, r: -2 }],
    ]);
    updateExplored(s);
    const seen = squadVision(s);
    expect(seen.has(hexKey(get(s, 'a').hex))).toBe(true);
    expect(seen.has(hexKey(get(s, 'f').hex))).toBe(false);
    expect(whyNot(s, get(s, 'a'), 'quick')).toBe('No foe in sight');
    expect(s.explored.length).toBe(seen.size);
  });

  it('the Spotter sees farther than the Hunter', () => {
    const at = { q: 0, r: 4 };
    const hunter = arena([['a', 'hunter', at]]);
    const spotter = arena([['a', 'spotter', at]]);
    expect(squadVision(spotter).size).toBeGreaterThan(squadVision(hunter).size);
    expect(squadVision(spotter).has(hexKey({ q: 0, r: -1 }))).toBe(true);
    expect(squadVision(hunter).has(hexKey({ q: 0, r: -1 }))).toBe(false);
  });

  it('the open test arena has no fog: all 37 hexes are always seen', () => {
    const s = newTestFight(1);
    expect(s.board.cells).toHaveLength(37);
    expect(squadVision(s).size).toBe(37);
    expect(s.board.cells.every((c) => c.terrain === 'meadow')).toBe(true);
  });
});

describe('ghost planning', () => {
  it('a hex an ally claimed is blocked, and a hex an ally leaves is open once it has left', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 2 }],
      ['b', 'brewer', { q: 1, r: 2 }],
      ['f', 'deer', { q: 0, r: -4 }],
    ]);
    const a = get(s, 'a');
    const b = get(s, 'b');
    expect(addAction(s, b, step(0, -1))).toBe(true);
    expect(ghostOf(b)).toEqual({ q: 1, r: 1 });
    // a cannot step onto b's ghost...
    expect(addAction(s, a, step(1, -1))).toBe(false);
    // ...but can step into the hex b is leaving, since b leaves at tick 0.
    expect(addAction(s, a, step(1, 0))).toBe(true);
  });

  it('allies can swap places', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 2 }],
      ['b', 'brewer', { q: 1, r: 2 }],
      ['f', 'deer', { q: 0, r: -4 }],
    ]);
    // An ally with no plan yet is open ground, which is how a swap starts.
    expect(addAction(s, get(s, 'a'), step(1, 0))).toBe(true);
    expect(addAction(s, get(s, 'b'), step(-1, 0))).toBe(true);
    const r = resolveRound(s);
    expect(get(r.state, 'a').hex).toEqual({ q: 1, r: 2 });
    expect(get(r.state, 'b').hex).toEqual({ q: 0, r: 2 });
  });

  it('allies can step forward in a line', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 2 }],
      ['b', 'brewer', { q: 0, r: 1 }],
      ['f', 'deer', { q: 3, r: -4 }],
    ]);
    expect(addAction(s, get(s, 'b'), step(0, -1))).toBe(true);
    expect(addAction(s, get(s, 'a'), step(0, -1))).toBe(true);
    const r = resolveRound(s);
    expect(get(r.state, 'b').hex).toEqual({ q: 0, r: 0 });
    expect(get(r.state, 'a').hex).toEqual({ q: 0, r: 1 });
  });

  it('a hex is not open before the ally leaves it', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 2 }],
      ['b', 'brewer', { q: 1, r: 2 }],
      ['f', 'deer', { q: 0, r: -4 }],
    ]);
    const b = get(s, 'b');
    expect(addAction(s, b, step(0, 1))).toBe(true);
    expect(addAction(s, b, step(0, -1))).toBe(true);
    expect(addAction(s, b, step(0, -1))).toBe(true);
    // b only leaves its start hex... at tick 0, comes back at 15 and leaves again at 30. Its ghost ends at 1,1.
    expect(ghostOf(b)).toEqual({ q: 1, r: 1 });
    expect(legalMoves(s, get(s, 'a'), 'step').map((m) => m.to)).not.toContainEqual({ q: 1, r: 1 });
  });

  it('cuts an ally plan back when the hex it leaned on is no longer open', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 2 }],
      ['b', 'brewer', { q: 1, r: 2 }],
      ['f', 'deer', { q: 2, r: -1 }],
    ]);
    const a = get(s, 'a');
    const b = get(s, 'b');
    addAction(s, b, step(0, -1));
    addAction(s, a, step(1, 0));
    expect(a.plan).toHaveLength(1);
    // b changes its mind and stays: a's step into b's hex no longer fits... unless b has no plan at all.
    undo(s, b);
    expect(addAction(s, b, { type: 'quick', target: 'f' })).toBe(true);
    expect(a.plan).toHaveLength(0);
  });

  it('rejects a move through a boulder or into a pool, and an action that overflows the lane', () => {
    const s = arena(
      [
        ['a', 'hunter', { q: 0, r: 2 }],
        ['f', 'deer', { q: 0, r: -4 }],
      ],
      { [hexKey({ q: 0, r: 1 })]: 'stone', [hexKey({ q: 1, r: 2 })]: 'pool' },
    );
    const a = get(s, 'a');
    const to = legalMoves(s, a, 'step').map((m) => m.to);
    expect(to).not.toContainEqual({ q: 0, r: 1 });
    expect(to).not.toContainEqual({ q: 1, r: 2 });
    expect(legalMoves(s, a, 'dash').map((m) => m.to)).not.toContainEqual({ q: 0, r: 0 });
    for (let i = 0; i < 4; i++) addAction(s, a, step(-1, 0));
    expect(whyNot(s, a, 'step')).toBe(`Needs 15, 0 left`);
    clearPlan(s, a);
    expect(a.plan).toHaveLength(0);
  });
});

describe('simultaneous moves', () => {
  it('a hero and a foe stepping into one hex both stay, facing each other', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 1 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'a'), step(0, -1));
    get(s, 'f').plan = [step(0, 1)];
    const r = resolveRound(s);
    expect(get(r.state, 'a').hex).toEqual({ q: 0, r: 1 });
    expect(get(r.state, 'f').hex).toEqual({ q: 0, r: -1 });
    expect(r.frames[0].moves.every((m) => m.clash)).toBe(true);
  });

  it('a dash that meets a foe stops one hex short', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 3 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'a'), { type: 'dash', by: { q: 0, r: -2 } });
    get(s, 'f').plan = [{ type: 'dash', by: { q: 0, r: 2 } }];
    const r = resolveRound(s);
    expect(get(r.state, 'a').hex).toEqual({ q: 0, r: 2 });
    expect(get(r.state, 'f').hex).toEqual({ q: 0, r: 0 });
  });

  it('a hero and a foe cannot trade places', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 0 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'a'), step(0, -1));
    get(s, 'f').plan = [step(0, 1)];
    const r = resolveRound(s);
    expect(get(r.state, 'a').hex).toEqual({ q: 0, r: 0 });
    expect(get(r.state, 'f').hex).toEqual({ q: 0, r: -1 });
  });

  it('never leaves two units on one hex', () => {
    for (let seed = 1; seed <= 30; seed++) {
      let s = newTestFight(seed);
      while (s.phase === 'plan') {
        autoPlanHeroes(s);
        const r = resolveRound(s);
        for (const f of r.frames) {
          const spots = Object.values(f.after).filter((u) => u.alive).map((u) => hexKey(u.hex));
          expect(new Set(spots).size).toBe(spots.length);
        }
        s = r.state;
      }
    }
  });
});

describe('shots, cover and no friendly fire', () => {
  it('aim locks before moves, so a step on the same tick dodges', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 2 }],
      ['f', 'deer', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'a'), step(1, 0));
    get(s, 'f').plan = [{ type: 'insects', target: 'a' }];
    const r = resolveRound(s);
    expect(r.frames[0].shots[0].hit).toBeNull();
    expect(get(r.state, 'a').hp).toBe(get(s, 'a').maxHp);
  });

  it('a shot passes through an ally and hits the foe behind', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 2 }],
      ['b', 'brewer', { q: 0, r: 1 }],
      ['f', 'deer', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'a'), { type: 'quick', target: 'f' });
    const r = resolveRound(s);
    expect(r.frames[0].shots[0].hit).toBe('f');
    expect(get(r.state, 'b').hp).toBe(get(s, 'b').maxHp);
    expect(get(r.state, 'f').hp).toBe(get(s, 'f').maxHp - 2);
  });

  it('a boulder stops a shot', () => {
    const s = arena(
      [
        ['a', 'hunter', { q: 0, r: 2 }],
        ['f', 'deer', { q: 0, r: -1 }],
      ],
      { [hexKey({ q: 0, r: 0 })]: 'stone' },
    );
    const shot = castShot(s, get(s, 'a'), angleBetween({ q: 0, r: 2 }, { q: 0, r: -1 }), 5);
    expect(shot.hit).toBeNull();
    // And a hero cannot plan to shoot what nobody sees.
    expect(whyNot(s, get(s, 'a'), 'quick')).toBe('No foe in sight');
  });

  it('cover halves ranged damage, rounded up, but not from an adjacent attacker', () => {
    const s = arena(
      [
        ['a', 'hunter', { q: 0, r: 2 }],
        ['f', 'deer', { q: 0, r: -1 }],
      ],
      { [hexKey({ q: 0, r: -1 })]: 'fern' },
    );
    addAction(s, get(s, 'a'), { type: 'aimed', target: 'f' });
    const r = resolveRound(s);
    expect(r.frames[0].shots[0].cover).toBe(true);
    expect(get(r.state, 'f').hp).toBe(get(s, 'f').maxHp - 3);
  });
});

describe('wind-ups', () => {
  it('mark a line a round ahead, land at tick 0 of the next round, and a step at once dodges', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 0 }],
      ['b', 'brewer', { q: 0, r: 1 }],
      ['f', 'mossBoar', { q: 0, r: -1 }],
    ]);
    get(s, 'f').plan = [{ type: 'pawGround', target: 'a' }];
    const r1 = resolveRound(s);
    const f1 = get(r1.state, 'f');
    expect(f1.pending?.hexes).toEqual([{ q: 0, r: 0 }, { q: 0, r: 1 }, { q: 0, r: 2 }]);
    // The foe's next plan opens with the strike.
    expect(f1.plan[0].type).toBe('trample');
    const s2 = r1.state;
    // a steps out of the marked line; b stays in it.
    const out = legalMoves(s2, get(s2, 'a'), 'step').find((m) => !f1.pending!.hexes.some((h) => hexKey(h) === hexKey(m.to)))!;
    addAction(s2, get(s2, 'a'), { type: 'step', by: out.by });
    get(s2, 'f').plan = [{ type: 'trample' }];
    const r2 = resolveRound(s2);
    expect(r2.frames[0].tick).toBe(0);
    expect(r2.frames[0].strikes[0].hits.map((h) => h.id)).toEqual(['b']);
    expect(get(r2.state, 'a').hp).toBe(get(s, 'a').maxHp);
    expect(get(r2.state, 'b').hp).toBe(get(s, 'b').maxHp - 3);
    expect(get(r2.state, 'f').pending).toBeNull();
  });

  it('a strike never hurts the creature’s own side', () => {
    const s = arena([
      ['a', 'hunter', { q: 0, r: 0 }],
      ['f', 'mossBoar', { q: 0, r: -1 }],
      ['g', 'boar', { q: 1, r: -1 }],
    ]);
    get(s, 'f').pending = { strike: 'trample', hexes: [{ q: 0, r: 0 }, { q: 1, r: -1 }], damage: 5 };
    get(s, 'f').plan = [{ type: 'trample' }];
    const r = resolveRound(s);
    expect(get(r.state, 'g').hp).toBe(get(s, 'g').maxHp);
    expect(get(r.state, 'a').hp).toBe(get(s, 'a').maxHp - 5);
  });
});

describe('the test fight', () => {
  it('plays start to finish: two heroes against two creatures until one side is down', () => {
    const results: Record<string, number> = {};
    for (let seed = 1; seed <= 40; seed++) {
      let s = newTestFight(seed);
      expect(s.units.filter((u) => u.side === 'hero')).toHaveLength(2);
      expect(s.units.filter((u) => u.side === 'foe')).toHaveLength(2);
      while (s.phase === 'plan') {
        autoPlanHeroes(s);
        s = resolveRound(s).state;
        expect(s.round).toBeLessThanOrEqual(FIGHT.maxRounds);
      }
      results[s.phase] = (results[s.phase] ?? 0) + 1;
    }
    // Even this plain planner, which never dodges a shot, wins more often than not.
    expect(results.won ?? 0).toBeGreaterThan(20);
  });

  it('replays the same way from the same seed', () => {
    const play = (seed: number) => {
      let s = newTestFight(seed);
      const log: string[] = [];
      while (s.phase === 'plan') {
        autoPlanHeroes(s);
        const r = resolveRound(s);
        log.push(JSON.stringify(r.frames.map((f) => f.after)));
        s = r.state;
      }
      return log;
    };
    expect(play(7)).toEqual(play(7));
  });
});

describe('sight and cover on the reshaped Mossback (milestone 14)', () => {
  const board = MOSSBACK_MAP.board;
  const terrain = (h: Hex) => board.byKey.get(hexKey(h))?.terrain;
  const floorOf = (id: string) => chamberById(id)!.hexes.filter((h) => !TERRAIN[terrain(h)!].blocksMove);
  const fightOf = (id: string) => {
    const i = reachFight(id, ['hunter', 'brewer']);
    return startChamberFight(i.world, i.corpse, chamberById(id)!, 1);
  };
  const nextUp = (s: FightState, id: string) => {
    const t = s.turns!;
    for (const u of s.units) if (u.id !== id && t.clocks[u.id] <= t.clocks[id]) t.clocks[u.id] = t.clocks[id] + 1;
    return s;
  };

  it('walls of growth, rib and flesh block sight, so no chamber sees another except through a doorway', () => {
    for (const c of board.cells) if (['thicket', 'rib', 'flesh'].includes(c.terrain)) expect(TERRAIN[c.terrain].blocksSight, c.terrain).toBe(true);
    // From anywhere in a thicket's neighbors, the only hexes of the thicket in sight are its vine curtain.
    const next: Record<string, string[]> = { b: ['a', 'd'], d: ['b', 'e', 'f'], f: ['d', 'g'] };
    for (const [id, around] of Object.entries(next)) {
      for (const from of around.flatMap(floorOf).filter((h) => terrain(h) !== 'vines')) {
        const seen = visibleFrom(board, from, 10).filter((h) => chamberAt(h)?.id === id);
        for (const h of seen) expect(terrain(h), `${chamberById(id)!.name} seen from ${hexKey(from)}`).toBe('vines');
      }
    }
  });

  it('vines in the lynx run block a line in place until they are cut', () => {
    const s = fightOf('f');
    const vines = s.board.cells.filter((c) => c.terrain === 'vines' && chamberAt(c.hex)?.id === 'f').map((c) => c.hex);
    // Two open hexes with a vine hex right between them.
    const open = s.board.cells.filter((c) => !TERRAIN[c.terrain].blocksMove && !TERRAIN[c.terrain].blocksSight).map((c) => c.hex);
    let pair: [Hex, Hex, Hex] | undefined;
    for (const v of vines) for (const a of open) {
      const b = { q: 2 * v.q - a.q, r: 2 * v.r - a.r };
      if (hexDistance(a, v) === 1 && open.some((o) => hexKey(o) === hexKey(b))) pair ??= [a, v, b];
    }
    expect(pair, 'a vine hex between two open hexes').toBeDefined();
    const [a, v, b] = pair!;
    expect(lineOfSight(s.board, a, b)).toBe(false);
    expect(lineOfSight(withTerrain(s.board, v, 'cutVines'), a, b)).toBe(true);
  });

  it('gives cover in the fern hollow: a shot from afar at a creature in the ferns does less', () => {
    const s = fightOf('b');
    const hunter = get(s, 'hunter');
    const boar = get(s, 'mossBoar');
    const free = (h: Hex) => !s.units.some((u) => u.alive && hexKey(u.hex) === hexKey(h));
    const ferns = s.board.cells.filter((c) => c.terrain === 'fern' && free(c.hex) && hexDistance(c.hex, hunter.hex) >= 2 && lineOfSight(s.board, hunter.hex, c.hex)).map((c) => c.hex);
    const plain = s.board.cells.filter((c) => c.terrain === 'meadow' && free(c.hex) && hexDistance(c.hex, hunter.hex) >= 2 && lineOfSight(s.board, hunter.hex, c.hex)).map((c) => c.hex);
    expect(ferns.length && plain.length).toBeTruthy();
    const shotAt = (h: Hex) => {
      const t = nextUp(cloneFight(s), 'hunter');
      get(t, 'mossBoar').hex = { ...h };
      get(t, 'hunter').firstStrike = 0;
      return takeTurn(t, { type: 'aimed', target: boar.id }).frames.flatMap((f) => f.shots)[0];
    };
    const inFern = ferns.map(shotAt).find((x) => x?.hit === 'mossBoar')!;
    const inOpen = plain.map(shotAt).find((x) => x?.hit === 'mossBoar')!;
    expect(inFern.cover).toBe(true);
    expect(inOpen.cover).toBe(false);
    expect(inFern.damage).toBeLessThan(inOpen.damage);
  });
});
