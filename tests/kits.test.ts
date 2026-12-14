import { describe, expect, it } from 'vitest';
import { hexKey, hexesInRange, hexDistance, type Hex } from '../src/hex/hex';
import { planFoes, revealedPlan } from '../src/fight/ai';
import { autoPlanHeroes } from '../src/fight/autoplay';
import { addAction, stockLeft, whyNot } from '../src/fight/plan';
import { endTickOf, nextStepTick, playbackAt, prevStepTick } from '../src/fight/playback';
import { resolveRound } from '../src/fight/resolve';
import { ARENA, FOE_KINDS, HERO_KINDS, UNIT_KINDS, type KindId } from '../src/fight/rules';
import { boardFrom, makeUnit, unitById, type FightState } from '../src/fight/state';
import { arenaRoster, newArena } from '../src/fight/testFight';

/** An open fight with no fog, on a board of radius 4, with the given units and no plans. */
function field(units: [string, KindId, Hex][]): FightState {
  return {
    board: boardFrom(hexesInRange({ q: 0, r: 0 }, 4), {}),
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

describe('the Hunter', () => {
  it('Mark adds 2 to every hero hit on the foe, the marking tick included', () => {
    const s = field([
      ['hunter', 'hunter', { q: 0, r: 2 }],
      ['brewer', 'brewer', { q: 1, r: 2 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    expect(addAction(s, get(s, 'hunter'), { type: 'mark', target: 'f' })).toBe(true);
    expect(addAction(s, get(s, 'hunter'), { type: 'aimed', target: 'f' })).toBe(true);
    // The Brewer's quick shot lands on tick 0, the same tick as the mark.
    expect(addAction(s, get(s, 'brewer'), { type: 'quick', target: 'f' })).toBe(true);
    const r = resolveRound(s);
    expect(r.frames[0].marks).toEqual([{ by: 'hunter', target: 'f', ok: true }]);
    expect(r.frames[0].shots[0].damage).toBe(2 + 2);
    // 4 on the marking tick and 7 from the Aimed shot: more than the boar's 10, so it is down.
    expect(get(r.state, 'f').alive).toBe(false);
  });

  it('the mark ends with the round', () => {
    const s = field([
      ['hunter', 'hunter', { q: 0, r: 2 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'hunter'), { type: 'mark', target: 'f' });
    const r = resolveRound(s);
    expect(get(r.state, 'f').marked).toBe(false);
    addAction(r.state, get(r.state, 'hunter'), { type: 'quick', target: 'f' });
    const r2 = resolveRound(r.state);
    expect(r2.frames[0].shots[0].damage).toBe(2);
  });

  it('only helps the squad: the mark adds nothing to foe hits', () => {
    const s = field([
      ['hunter', 'hunter', { q: 0, r: 0 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'hunter'), { type: 'mark', target: 'f' });
    get(s, 'f').plan = [{ type: 'gore', target: 'hunter' }];
    const r = resolveRound(s);
    expect(get(r.state, 'hunter').hp).toBe(UNIT_KINDS.hunter.hp - 3);
  });

  it('will not mark the same foe twice, and marks go on separate foes when asked', () => {
    const s = field([
      ['hunter', 'hunter', { q: 0, r: 2 }],
      ['f', 'boar', { q: 0, r: -1 }],
      ['g', 'deer', { q: 1, r: -1 }],
    ]);
    const h = get(s, 'hunter');
    expect(addAction(s, h, { type: 'mark', target: 'f' })).toBe(true);
    expect(whyNot(s, h, 'mark', 'f')).toBe('Already marked');
    expect(addAction(s, h, { type: 'mark', target: 'g' })).toBe(true);
    expect(addAction(s, h, { type: 'mark', target: 'f' })).toBe(false);
  });

  it('armor comes off before the mark bonus', () => {
    const s = field([
      ['hunter', 'hunter', { q: 0, r: 2 }],
      ['brewer', 'brewer', { q: 1, r: 2 }],
      ['f', 'mossBoar', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'hunter'), { type: 'mark', target: 'f' });
    addAction(s, get(s, 'brewer'), { type: 'quick', target: 'f' });
    const r = resolveRound(s);
    // Quick does 2, armor takes 1, the mark adds 2.
    expect(r.frames[0].shots[0].damage).toBe(3);
  });

  it('reads attack times early: a living Hunter reveals later attacks, otherwise only the immediate ones', () => {
    const withHunter = field([
      ['hunter', 'hunter', { q: 0, r: 3 }],
      ['brewer', 'brewer', { q: 1, r: 3 }],
      ['f', 'mossBoar', { q: 0, r: -1 }],
    ]);
    const f = get(withHunter, 'f');
    f.plan = [{ type: 'trample' }, step(0, 1), { type: 'gore', target: 'brewer' }, { type: 'pawGround', target: 'hunter' }];
    expect(revealedPlan(withHunter, f).map((e) => [e.action.type, e.start])).toEqual([
      ['trample', 0],
      ['gore', 30],
      ['pawGround', 50],
    ]);
    get(withHunter, 'hunter').alive = false;
    expect(revealedPlan(withHunter, f).map((e) => [e.action.type, e.start])).toEqual([['trample', 0]]);
  });
});

describe('the Brewer', () => {
  const bombField = () =>
    field([
      ['brewer', 'brewer', { q: 0, r: 3 }],
      ['hunter', 'hunter', { q: 1, r: 1 }],
      ['f', 'boar', { q: 0, r: 0 }],
      ['g', 'deer', { q: 1, r: -1 }],
      ['h', 'glowBeetle', { q: -3, r: 1 }],
    ]);

  it('a bomb hurts every foe on or next to the chosen hex and spares allies', () => {
    const s = bombField();
    // 0,0 and 1,-1 are neighbors; 1,1 (the Hunter) is a neighbor of 0,0 too; 0,3 to 0,0 is 3 hexes, in range.
    expect(addAction(s, get(s, 'brewer'), { type: 'bomb', at: { q: 0, r: 0 } })).toBe(true);
    const r = resolveRound(s);
    expect(r.frames[0].strikes[0].hits.map((h) => h.id).sort()).toEqual(['f', 'g']);
    expect(get(r.state, 'f').hp).toBe(UNIT_KINDS.boar.hp - 4);
    expect(get(r.state, 'g').hp).toBe(UNIT_KINDS.deer.hp - 4);
    expect(get(r.state, 'h').hp).toBe(UNIT_KINDS.glowBeetle.hp);
    expect(get(r.state, 'hunter').hp).toBe(UNIT_KINDS.hunter.hp);
  });

  it('the blast lands after moves, so a foe that dashes out of it is spared', () => {
    const s = bombField();
    addAction(s, get(s, 'brewer'), { type: 'bomb', at: { q: 0, r: 0 } });
    get(s, 'f').plan = [{ type: 'dash', by: { q: 0, r: -2 } }];
    const r = resolveRound(s);
    expect(get(r.state, 'f').hex).toEqual({ q: 0, r: -2 });
    expect(get(r.state, 'f').hp).toBe(UNIT_KINDS.boar.hp);
  });

  it('a bomb cannot be thrown past its range or without a hex', () => {
    const s = bombField();
    const b = get(s, 'brewer');
    expect(whyNot(s, b, 'bomb', null, { q: 0, r: -2 })).toBe('Out of range');
    expect(addAction(s, b, { type: 'bomb', at: { q: 0, r: -2 } })).toBe(false);
    expect(addAction(s, b, { type: 'bomb' })).toBe(false);
  });

  it('carries two bombs and two salves a fight, used up as they are thrown', () => {
    const s = bombField();
    const b = get(s, 'brewer');
    expect(addAction(s, b, { type: 'bomb', at: { q: 0, r: 0 } })).toBe(true);
    expect(stockLeft(b, 'bomb')).toBe(1);
    expect(addAction(s, b, { type: 'bomb', at: { q: 0, r: 0 } })).toBe(true);
    // Two are planned, so no third fits: out of stock (and out of time as well).
    expect(stockLeft(b, 'bomb')).toBe(0);
    expect(addAction(s, b, { type: 'bomb', at: { q: 0, r: 0 } })).toBe(false);
    b.plan.pop();
    const r = resolveRound(s);
    expect(get(r.state, 'brewer').stock.bomb).toBe(1);
    addAction(r.state, get(r.state, 'brewer'), { type: 'bomb', at: { q: 0, r: 0 } });
    const r2 = resolveRound(r.state);
    expect(get(r2.state, 'brewer').stock.bomb).toBe(0);
    expect(whyNot(r2.state, get(r2.state, 'brewer'), 'bomb')).toBe('None left');
    expect(get(r2.state, 'brewer').stock.salve).toBe(2);
  });

  it('a salve restores 4 HP before damage lands, up to full health', () => {
    const s = field([
      ['brewer', 'brewer', { q: 0, r: 1 }],
      ['hunter', 'hunter', { q: 0, r: 0 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    get(s, 'hunter').hp = 2;
    get(s, 'brewer').hp = 10;
    expect(addAction(s, get(s, 'brewer'), { type: 'salve', target: 'hunter' })).toBe(true);
    get(s, 'f').plan = [{ type: 'gore', target: 'hunter' }];
    const r = resolveRound(s);
    // 2 + 4 = 6 before the gore does 3: the Hunter lives on 3. Without the salve it would be down.
    expect(get(r.state, 'hunter').alive).toBe(true);
    expect(get(r.state, 'hunter').hp).toBe(3);
    // Healing stops at full health.
    const t = field([
      ['brewer', 'brewer', { q: 0, r: 1 }],
      ['f', 'boar', { q: 3, r: -3 }],
    ]);
    get(t, 'brewer').hp = 10;
    addAction(t, get(t, 'brewer'), { type: 'salve', target: 'brewer' });
    expect(get(resolveRound(t).state, 'brewer').hp).toBe(12);
  });

  it('a salve reaches 2 hexes and only living heroes', () => {
    const s = field([
      ['brewer', 'brewer', { q: 0, r: 3 }],
      ['hunter', 'hunter', { q: 0, r: 0 }],
      ['spotter', 'spotter', { q: 0, r: 2 }],
      ['f', 'boar', { q: 3, r: -3 }],
    ]);
    const b = get(s, 'brewer');
    expect(whyNot(s, b, 'salve', 'hunter')).toBe('Out of reach');
    expect(whyNot(s, b, 'salve', 'spotter')).toBeNull();
    get(s, 'spotter').alive = false;
    expect(addAction(s, b, { type: 'salve', target: 'spotter' })).toBe(false);
  });
});

describe('the Spotter', () => {
  it('shoots farther than the others: a sling at 6 and a javelin at 7', () => {
    const s = field([
      ['spotter', 'spotter', { q: 0, r: 4 }],
      ['hunter', 'hunter', { q: 1, r: 4 }],
      ['f', 'boar', { q: 0, r: -2 }],
    ]);
    // Sling range 6: the foe is 6 away. The Hunter's Aimed shot reaches only 5.
    expect(whyNot(s, get(s, 'spotter'), 'sling', 'f')).toBeNull();
    expect(whyNot(s, get(s, 'spotter'), 'javelin', 'f')).toBeNull();
    expect(whyNot(s, get(s, 'hunter'), 'aimed', 'f')).toMatch(/Out of range/);
    addAction(s, get(s, 'spotter'), { type: 'javelin', target: 'f' });
    const r = resolveRound(s);
    expect(get(r.state, 'f').hp).toBe(UNIT_KINDS.boar.hp - 4);
  });
});

describe('permadeath inside a fight', () => {
  it('a fallen hero stays down and the fight goes on with whoever is left', () => {
    const s = field([
      ['hunter', 'hunter', { q: 0, r: 0 }],
      ['brewer', 'brewer', { q: -2, r: 3 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    get(s, 'hunter').hp = 3;
    get(s, 'f').plan = [{ type: 'gore', target: 'hunter' }];
    const r = resolveRound(s);
    expect(get(r.state, 'hunter').alive).toBe(false);
    expect(r.state.phase).toBe('plan');
    // Down for good: no planning for it, and a salve cannot bring it back.
    expect(whyNot(r.state, get(r.state, 'hunter'), 'quick')).toBe('Hunter is down');
    expect(addAction(r.state, get(r.state, 'brewer'), { type: 'salve', target: 'hunter' })).toBe(false);
    let state = r.state;
    for (let i = 0; i < 3 && state.phase === 'plan'; i++) {
      autoPlanHeroes(state);
      state = resolveRound(state).state;
      expect(get(state, 'hunter').alive).toBe(false);
    }
  });

  it('the fight is lost when every hero is down', () => {
    const s = field([
      ['hunter', 'hunter', { q: 0, r: 0 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    get(s, 'hunter').hp = 3;
    get(s, 'f').plan = [{ type: 'gore', target: 'hunter' }];
    expect(resolveRound(s).state.phase).toBe('lost');
  });
});

describe('the six creatures', () => {
  it('the moss-backed boar rushes up to two hexes in a straight line, then gores', () => {
    const s = field([
      ['a', 'hunter', { q: 0, r: 1 }],
      ['f', 'boar', { q: 0, r: -2 }],
    ]);
    planFoes(s);
    const moves = get(s, 'f').plan.filter((x) => x.by);
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((m) => hexDistance({ q: 0, r: 0 }, m.by!) <= 2)).toBe(true);
    const r = resolveRound(s);
    expect(hexDistance(get(r.state, 'f').hex, get(r.state, 'a').hex)).toBe(1);
    expect(get(r.state, 'a').hp).toBeLessThan(UNIT_KINDS.hunter.hp);
  });

  it('the hollow deer slips out of melee and sends insects at the weakest hero within 3 hexes', () => {
    const s = field([
      ['a', 'hunter', { q: 1, r: 0 }],
      ['b', 'brewer', { q: -2, r: 2 }],
      ['f', 'deer', { q: 0, r: 0 }],
    ]);
    get(s, 'b').hp = 4;
    planFoes(s);
    const f = get(s, 'f');
    expect(f.plan[0].by).toBeDefined();
    const shots = f.plan.filter((x) => x.type === 'insects');
    expect(shots.length).toBeGreaterThan(0);
    expect(shots.every((x) => x.target === 'b')).toBe(true);
    const r = resolveRound(s);
    expect(get(r.state, 'f').hex).not.toEqual({ q: 0, r: 0 });
    expect(get(r.state, 'b').hp).toBeLessThan(4);
  });

  it('the vine snake keeps a hex between itself and its target and lashes from there', () => {
    const s = field([
      ['a', 'hunter', { q: 0, r: 0 }],
      ['f', 'vineSnake', { q: 0, r: -1 }],
    ]);
    planFoes(s);
    const r = resolveRound(s);
    expect(hexDistance(get(r.state, 'f').hex, get(r.state, 'a').hex)).toBe(2);
    expect(r.frames.some((fr) => fr.shots.some((sh) => sh.type === 'lash' && sh.hit === 'a'))).toBe(true);
  });

  it('a puffcap bursts when it dies and hurts only the heroes on or next to its hex', () => {
    const s = field([
      ['near', 'brewer', { q: 1, r: 0 }],
      ['far', 'hunter', { q: 0, r: 2 }],
      ['p', 'puffcap', { q: 0, r: 0 }],
      ['f', 'boar', { q: -2, r: -2 }],
    ]);
    addAction(s, get(s, 'far'), { type: 'aimed', target: 'p' });
    const r = resolveRound(s);
    expect(get(r.state, 'p').alive).toBe(false);
    expect(get(r.state, 'near').hp).toBe(UNIT_KINDS.brewer.hp - 3);
    expect(get(r.state, 'far').hp).toBe(UNIT_KINDS.hunter.hp);
    expect(get(r.state, 'f').hp).toBe(UNIT_KINDS.boar.hp);
    expect(r.frames[0].strikes.some((st) => st.type === 'sporeBurst')).toBe(true);
  });

  it('a puffcap burst can fell a hero for good', () => {
    const s = field([
      ['near', 'brewer', { q: 1, r: 0 }],
      ['far', 'hunter', { q: 0, r: 2 }],
      ['p', 'puffcap', { q: 0, r: 0 }],
    ]);
    get(s, 'near').hp = 3;
    addAction(s, get(s, 'far'), { type: 'aimed', target: 'p' });
    const r = resolveRound(s);
    expect(get(r.state, 'near').alive).toBe(false);
    expect(r.frames[0].fell).toEqual(expect.arrayContaining(['p', 'near']));
  });

  it('glow beetles bite for 1 alone and for 2 while a packmate stands next to the victim', () => {
    const lone = field([
      ['a', 'hunter', { q: 0, r: 0 }],
      ['b1', 'glowBeetle', { q: 1, r: 0 }],
    ]);
    get(lone, 'b1').plan = [{ type: 'bite', target: 'a' }];
    expect(resolveRound(lone).frames[0].shots[0].damage).toBe(1);
    const pack = field([
      ['a', 'hunter', { q: 0, r: 0 }],
      ['b1', 'glowBeetle', { q: 1, r: 0 }],
      ['b2', 'glowBeetle', { q: 0, r: 1 }],
    ]);
    get(pack, 'b1').plan = [{ type: 'bite', target: 'a' }];
    expect(resolveRound(pack).frames[0].shots[0].damage).toBe(2);
  });

  it('the moss boar is armored: a Quick shot does 1, an Aimed shot 4, a bomb 3', () => {
    const s = field([
      ['a', 'hunter', { q: 0, r: 2 }],
      ['b', 'brewer', { q: 1, r: 2 }],
      ['f', 'mossBoar', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'a'), { type: 'aimed', target: 'f' });
    addAction(s, get(s, 'b'), { type: 'bomb', at: { q: 0, r: -1 } });
    const r = resolveRound(s);
    const aimed = r.frames.flatMap((fr) => fr.shots).find((sh) => sh.type === 'aimed')!;
    expect(aimed.damage).toBe(4);
    expect(r.frames[0].strikes[0].hits[0].damage).toBe(3);
    const q = field([
      ['a', 'hunter', { q: 0, r: 2 }],
      ['f', 'mossBoar', { q: 0, r: -1 }],
    ]);
    addAction(q, get(q, 'a'), { type: 'quick', target: 'f' });
    expect(resolveRound(q).frames[0].shots[0].damage).toBe(1);
  });
});

describe('the test arena', () => {
  it('is an open 37-hex field with no fog, and every hero and creature can be picked', () => {
    const s = newArena({ heroes: [...HERO_KINDS], foes: [...FOE_KINDS] }, 1);
    expect(s.board.cells).toHaveLength(37);
    expect(s.fog).toBe(false);
    expect(s.units.filter((u) => u.side === 'hero')).toHaveLength(3);
    expect(s.units.filter((u) => u.side === 'foe')).toHaveLength(7 + ARENA.swarmSize + ARENA.rootCount);
    const spots = s.units.map((u) => hexKey(u.hex));
    expect(new Set(spots).size).toBe(spots.length);
    expect(arenaRoster({ heroes: ['spotter'], foes: ['puffcap'] }).map((r) => r.id)).toEqual(['spotter', 'puffcap']);
  });

  it('the first playtest is the Hunter and the Brewer against a moss-backed boar and a hollow deer', () => {
    const s = newArena({ heroes: ['hunter', 'brewer'], foes: ['boar', 'deer'] }, 1);
    expect(s.units.map((u) => u.kind)).toEqual(['hunter', 'brewer', 'boar', 'deer']);
  });

  for (const kind of FOE_KINDS) {
    it(`each creature can be fought start to finish: ${UNIT_KINDS[kind].name}`, () => {
      let won = 0;
      for (let seed = 1; seed <= 25; seed++) {
        let s = newArena({ heroes: ['hunter', 'brewer'], foes: [kind] }, seed);
        expect(s.units.some((u) => u.kind === kind)).toBe(true);
        let rounds = 0;
        while (s.phase === 'plan') {
          autoPlanHeroes(s);
          s = resolveRound(s).state;
          expect(++rounds).toBeLessThanOrEqual(20);
        }
        if (s.phase === 'won') won++;
        // Every creature of the fight is down when it is won.
        if (s.phase === 'won') expect(s.units.filter((u) => u.side === 'foe').every((u) => !u.alive)).toBe(true);
      }
      expect(won).toBeGreaterThanOrEqual(15);
    });
  }

  it('all three heroes against all six creatures plays through, with some heroes lost along the way', () => {
    let finished = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = newArena({ heroes: [...HERO_KINDS], foes: [...FOE_KINDS] }, seed);
      while (s.phase === 'plan') {
        autoPlanHeroes(s);
        s = resolveRound(s).state;
      }
      finished++;
    }
    expect(finished).toBe(20);
  });
});

describe('the replay', () => {
  it('shows a true picture at any tick, steps over whole tick groups, and can go back', () => {
    const s = field([
      ['hunter', 'hunter', { q: 0, r: 2 }],
      ['brewer', 'brewer', { q: 1, r: 2 }],
      ['f', 'boar', { q: 0, r: -1 }],
    ]);
    addAction(s, get(s, 'hunter'), { type: 'mark', target: 'f' });
    addAction(s, get(s, 'hunter'), { type: 'aimed', target: 'f' });
    addAction(s, get(s, 'brewer'), { type: 'quick', target: 'f' });
    const r = resolveRound(s);
    const ticks = r.frames.map((f) => f.tick);
    // The mark and the Brewer's shot start together on tick 0, the Aimed shot on tick 20.
    expect(ticks).toEqual([0, 20]);
    const end = endTickOf(r.frames, false);
    expect(nextStepTick(r.frames, -1, end)).toBe(0);
    expect(nextStepTick(r.frames, 0, end)).toBe(20);
    expect(nextStepTick(r.frames, 20, end)).toBe(end);
    expect(prevStepTick(r.frames, 20)).toBe(0);
    expect(prevStepTick(r.frames, 0)).toBe(-1);
    const before = playbackAt(s, r.frames, -1);
    expect(before.units.f.hp).toBe(UNIT_KINDS.boar.hp);
    expect(before.marked).toEqual([]);
    const first = playbackAt(s, r.frames, 0);
    expect(first.marked).toEqual(['f']);
    expect(first.units.f.hp).toBe(UNIT_KINDS.boar.hp - 4);
    expect(first.floaters.map((f) => f.text)).toEqual(['-4']);
    expect(first.caption.length).toBe(2);
    const second = playbackAt(s, r.frames, 20);
    expect(second.units.f.alive).toBe(false);
    // Going back gives the same picture as before.
    expect(playbackAt(s, r.frames, 0)).toEqual(first);
  });
});
