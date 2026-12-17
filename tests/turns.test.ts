import { describe, expect, it } from 'vitest';
import type { TerrainId } from '../src/board/terrain';
import { fightOf, homeOf, huntingIds } from '../src/corpse/dungeon';
import { planFoes } from '../src/fight/ai';
import { autoPlanHeroes } from '../src/fight/autoplay';
import { legalMoves } from '../src/fight/plan';
import { resolveRound } from '../src/fight/resolve';
import { ACTIONS, FIGHT, LIVING, SPEEDS, TURNS, type KindId } from '../src/fight/rules';
import { boardFrom, makeUnit, unitById, type FightState } from '../src/fight/state';
import { newArena } from '../src/fight/testFight';
import { actorOf, autoTurn, foeChoice, heroChoice, notStarted, startTurns, stopTurns, takeTurn, turnCost, turnOrder, type TurnChoice } from '../src/fight/turns';
import { hexKey, hexesInRange, type Hex } from '../src/hex/hex';
import { battleOf, reachFight } from './mossbackWalk';

// The turn-order battle system: Sightline's tick clock as an alternative to simultaneous rounds.

function field(units: [string, KindId, Hex][], terrain: [Hex, TerrainId][] = []): FightState {
  return startTurns({
    board: boardFrom(hexesInRange({ q: 0, r: 0 }, 4), Object.fromEntries(terrain.map(([h, t]) => [hexKey(h), t]))),
    units: units.map(([id, kind, at]) => makeUnit(id, kind, at)),
    round: 1,
    phase: 'plan',
    rng: 1,
    explored: [],
    fog: false,
  });
}

const at = (q: number, r: number): Hex => ({ q, r });
const get = (s: FightState, id: string) => unitById(s, id)!;
const clock = (s: FightState, id: string) => s.turns!.clocks[id];
/** Plays a turn as a hero would choose it, failing the test if the choice is not legal. */
function hero(s: FightState, wish: TurnChoice): FightState {
  const c = heroChoice(s, wish);
  if (!('choice' in c)) throw new Error(c.why);
  return takeTurn(s, c.choice).state;
}

describe('whose turn it is', () => {
  it('starts every clock at 0, clears the lanes, and lets heroes go first, in list order', () => {
    const s = startTurns(newArena({ heroes: ['hunter', 'brewer'], foes: ['boar'] }, 1));
    expect(Object.values(s.turns!.clocks).every((c) => c === 0)).toBe(true);
    expect(s.units.every((u) => !u.plan.length)).toBe(true);
    expect(turnOrder(s, 3).map((o) => o.id)).toEqual(['hunter', 'brewer', 'boar']);
    expect(actorOf(s)!.id).toBe('hunter');
  });

  it('puts what the action cost on the acting unit, and the lowest clock acts next', () => {
    let s = field([['h', 'hunter', at(0, 3)], ['b', 'brewer', at(1, 3)], ['f', 'boar', at(0, -3)]]);
    const before = JSON.stringify(s);
    const r = takeTurn(s, { type: 'aimed', target: 'f' });
    expect(JSON.stringify(s)).toBe(before);
    s = r.state;
    // An aimed shot is slow, a step normal (step F3).
    expect(r.cost).toBe(SPEEDS.slow);
    expect(clock(s, 'h')).toBe(40);
    expect(actorOf(s)!.id).toBe('b');
    s = hero(s, { type: 'step', by: at(0, -1) });
    expect(clock(s, 'b')).toBe(SPEEDS.normal);
    // The boar has not acted yet: its clock is still 0, lower than both heroes.
    expect(actorOf(s)!.id).toBe('f');
  });

  it('lets a hero act twice before a creature that did something slow', () => {
    let s = field([['h', 'hunter', at(0, 3)], ['f', 'deer', at(0, -1)]]);
    s = hero(s, { type: 'quick', target: 'f' });
    s = takeTurn(s, { type: 'dash', by: at(0, 2) }).state;
    expect(clock(s, 'f')).toBe(SPEEDS.slow);
    expect(actorOf(s)!.id).toBe('h');
    s = hero(s, { type: 'quick', target: 'f' });
    // A tie goes to the hero.
    expect(clock(s, 'h')).toBe(40);
    expect(actorOf(s)!.id).toBe('h');
    s = hero(s, { type: 'quick', target: 'f' });
    expect(actorOf(s)!.id).toBe('f');
  });

  it('never gives a turn to a unit with no actions, such as a feeding root', () => {
    const s = startTurns(newArena({ heroes: ['hunter'], foes: ['orchid'], board: 'heart' }, 1));
    expect(turnOrder(s, 10).some((o) => o.id.startsWith('feedRoot'))).toBe(false);
  });

  it('guesses the order further ahead from what each unit has spent, and knows a wind-up strikes next', () => {
    let s = field([['h', 'hunter', at(0, 3)], ['f', 'mossBoar', at(0, 1)]]);
    s = hero(s, { type: 'quick', target: 'f' });
    s = takeTurn(s, { type: 'pawGround', target: 'h' }).state;
    const order = turnOrder(s, 4);
    expect(order[0]).toEqual({ id: 'h', at: 20, strike: false });
    // The wind-up strikes at 40, but a hero acting on the same tick goes first.
    expect(order[1]).toEqual({ id: 'h', at: 40, strike: false });
    expect(order[2]).toEqual({ id: 'f', at: TURNS.windupTicks, strike: true });
  });
});

describe('what a turn does', () => {
  it('makes a move into roots slow', () => {
    let s = field([['h', 'hunter', at(0, 3)], ['f', 'boar', at(0, -3)]], [[at(0, 2), 'roots']]);
    s = hero(s, { type: 'step', by: at(0, -1) });
    expect(clock(s, 'h')).toBe(SPEEDS.slow);
  });

  it('does not let a hero step onto an ally, since nobody else is moving', () => {
    const s = field([['h', 'hunter', at(0, 3)], ['b', 'brewer', at(0, 2)], ['f', 'boar', at(0, -3)]]);
    expect(legalMoves(s, get(s, 'h'), 'step').some((m) => m.to.q === 0 && m.to.r === 2)).toBe(false);
    expect('why' in heroChoice(s, { type: 'step', by: at(0, -1) })).toBe(true);
  });

  it('turns down a shot that is out of range, and shoots the nearest foe when none is chosen', () => {
    const s = field([['h', 'hunter', at(0, 4)], ['f', 'boar', at(0, -4)]]);
    expect(heroChoice(s, { type: 'quick', target: 'f' })).toEqual({ why: 'Out of range (8 > 4)' });
    const near = field([['h', 'hunter', at(0, 3)], ['f', 'boar', at(0, 0)]]);
    expect(heroChoice(near, { type: 'quick' })).toEqual({ choice: { type: 'quick', target: 'f' } });
  });

  it('lands a wind-up when its clock comes up again, so a hero who acts in between can step clear', () => {
    let s = field([['h', 'hunter', at(0, 2)], ['f', 'mossBoar', at(0, 0)]]);
    s = hero(s, { type: 'quick', target: 'f' });
    const wound = takeTurn(s, { type: 'pawGround', target: 'h' });
    expect(wound.cost).toBe(TURNS.windupTicks);
    s = wound.state;
    expect(get(s, 'f').pending!.hexes.some((h) => h.q === 0 && h.r === 2)).toBe(true);
    // The Hunter (clock 20) acts before the trample (clock 40) and steps off the line, then acts again on the tie.
    expect(actorOf(s)!.id).toBe('h');
    s = hero(s, { type: 'step', by: at(1, 0) });
    expect(actorOf(s)!.id).toBe('h');
    s = takeTurn(s, { type: 'wait' }).state;
    expect(actorOf(s)!.id).toBe('f');
    const strike = takeTurn(s, { type: 'gore', target: 'h' });
    expect(strike.choice).toBe('trample');
    expect(get(strike.state, 'h').hp).toBe(12);
    expect(get(strike.state, 'f').pending).toBeNull();
  });

  it('a wind-up hits a hero who stays on the marked hexes', () => {
    let s = field([['h', 'hunter', at(0, 2)], ['f', 'mossBoar', at(0, 0)]]);
    s = hero(s, { type: 'aimed', target: 'f' });
    s = takeTurn(s, { type: 'pawGround', target: 'h' }).state;
    // The Hunter's clock is 40 and so is the strike's: the Hunter gets a turn to see it, and stays put.
    expect(actorOf(s)!.id).toBe('h');
    s = takeTurn(s, { type: 'wait' }).state;
    expect(actorOf(s)!.id).toBe('f');
    const r = takeTurn(s, { type: 'wait' });
    expect(get(r.state, 'h').hp).toBe(12 - ACTIONS.trample.damage!);
  });

  it('keeps the Hunter\'s mark on for its time on the clock, then takes it off', () => {
    let s = field([['h', 'hunter', at(0, 3)], ['b', 'spotter', at(1, 3)], ['f', 'orchid', at(0, -2)]]);
    s = hero(s, { type: 'mark', target: 'f' });
    expect(get(s, 'f').marked).toBe(true);
    s = hero(s, { type: 'javelin', target: 'f' });
    expect(get(s, 'f').hp).toBe(26 - ACTIONS.javelin.damage! - ACTIONS.mark.bonus!);
    // Waiting past the mark's time wears it off.
    for (let n = 0; n < 20 && clock(s, actorOf(s)!.id) < TURNS.markTicks; n++) s = takeTurn(s, { type: 'wait' }).state;
    s = takeTurn(s, { type: 'wait' }).state;
    expect(get(s, 'f').marked).toBe(false);
  });

  it('hurts whoever stands in spores each time a round of clock time passes, and counts the rounds', () => {
    let s = field([['h', 'hunter', at(0, 3)], ['f', 'boar', at(0, -3)]], [[at(0, 3), 'spores']]);
    expect(s.round).toBe(1);
    for (let n = 0; n < 30 && s.round === 1; n++) s = takeTurn(s, { type: 'wait' }).state;
    expect(s.round).toBe(2);
    expect(get(s, 'h').hp).toBe(12 - LIVING.sporeDamage);
  });

  it('calls the fight a draw after the last round, as rounds do', () => {
    let s = field([['h', 'hunter', at(0, 3)], ['f', 'boar', at(0, -3)]]);
    for (let n = 0; n < 1000 && s.phase === 'plan'; n++) s = takeTurn(s, { type: 'wait' }).state;
    expect(s.phase).toBe('draw');
    expect(s.round).toBe(FIGHT.maxRounds);
  });

  it('pulls the squad out when a hero on the edge retreats', () => {
    let s = field([['h', 'hunter', at(0, 4)], ['f', 'boar', at(0, -3)]]);
    s = hero(s, { type: 'retreat' });
    expect(s.phase).toBe('retreated');
    const inner = field([['h', 'hunter', at(0, 0)], ['f', 'boar', at(0, -3)]]);
    expect('why' in heroChoice(inner, { type: 'retreat' })).toBe(true);
  });

  it('ends the fight the moment the last foe falls', () => {
    let s = field([['h', 'hunter', at(0, 3)], ['f', 'puffcap', at(0, 0)]]);
    get(s, 'f').hp = 2;
    s = hero(s, { type: 'quick', target: 'f' });
    expect(s.phase).toBe('won');
    expect(actorOf(s)).toBeUndefined();
  });
});

describe('the creatures', () => {
  it('close in one action at a time', () => {
    const s = field([['h', 'hunter', at(0, 3)], ['f', 'boar', at(0, -3)]]);
    const t = takeTurn(s, { type: 'wait' }).state;
    const c = foeChoice(t);
    expect(ACTIONS[c.type as keyof typeof ACTIONS].effect).toBe('move');
  });

  it('rest after a wind-up lands before they wind up again', () => {
    let s = field([['h', 'hunter', at(0, 2)], ['f', 'orchid', at(0, -2)]]);
    s = takeTurn(s, { type: 'wait' }).state;
    s = takeTurn(s, { type: 'drawBack', target: 'h' }).state;
    s = takeTurn(s, { type: 'wait' }).state;
    for (let n = 0; n < 6 && actorOf(s)!.id !== 'f'; n++) s = takeTurn(s, { type: 'wait' }).state;
    s = takeTurn(s, { type: 'wait' }).state; // the lash lands
    for (let n = 0; n < 6 && actorOf(s)!.id !== 'f'; n++) s = takeTurn(s, { type: 'wait' }).state;
    expect(foeChoice(s).type).not.toBe('drawBack');
  });
});

describe('switching at the start', () => {
  it('can switch either way before anyone acts, and not after', () => {
    const rounds = newArena({ heroes: ['hunter'], foes: ['boar'] }, 1);
    expect(notStarted(rounds)).toBe(true);
    const turns = startTurns(rounds);
    expect(notStarted(turns)).toBe(true);
    const back = stopTurns(turns, planFoes);
    expect(back.turns).toBeUndefined();
    expect(back.units.find((u) => u.side === 'foe')!.plan.length).toBeGreaterThan(0);
    expect(notStarted(takeTurn(turns, { type: 'wait' }).state)).toBe(false);
    expect(notStarted(resolveRound(rounds).state)).toBe(false);
  });

  it('costs a wind-up at least its minimum on the clock', () => {
    expect(turnCost({ type: 'crouch', target: 'x' })).toBe(TURNS.windupTicks);
    expect(turnCost({ type: 'wait' })).toBe(SPEEDS.quick);
  });
});

describe('automatic fights in turn order', () => {
  function play(s: FightState, opts: Parameters<typeof autoPlanHeroes>[1]): FightState {
    for (let n = 0; n < 2000 && s.phase === 'plan'; n++) s = autoTurn(s, opts).state;
    return s;
  }
  /** A Mossback fight as it starts in place, the squad having walked up to the chamber. */
  function corpseFight(chamber: string, seed: number): FightState {
    const i = reachFight(chamber, ['hunter', 'brewer']);
    return battleOf(i, chamber, seed);
  }

  it('is the only system inside the Mossback: the open dungeon runs on one clock, and a chamber\'s creatures wake no sooner than the leader', () => {
    for (const chamber of ['b', 'd', 'f', 'j']) {
      const i = reachFight(chamber, ['hunter', 'brewer']);
      const s = fightOf(i.corpse);
      expect(s.turns, chamber).toBeDefined();
      expect(s.open).toBe(true);
      const t = s.turns!;
      // Since step F1 only the creatures that noticed the squad hunt; none of them acts before the leader.
      const hunting = huntingIds(i.corpse.dungeon!);
      expect(hunting.some((id) => homeOf(id) === chamber), chamber).toBe(true);
      for (const u of s.units) if (hunting.includes(u.id)) expect(t.clocks[u.id], u.id).toBeGreaterThanOrEqual(t.clocks.hunter);
      expect(s.units.every((u) => !u.plan.length)).toBe(true);
    }
  });

  it('plays the Mossback fights to a finish in place and wins nearly all of them', () => {
    for (const chamber of ['b', 'd', 'f', 'j']) {
      let won = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const s = play(corpseFight(chamber, seed), { stance: 'aggressive' });
        expect(s.phase).not.toBe('plan');
        if (s.phase === 'won') won++;
      }
      expect(won, chamber).toBeGreaterThanOrEqual(27);
    }
  });
});
