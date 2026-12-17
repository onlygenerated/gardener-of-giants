import { describe, expect, it } from 'vitest';
import { ACTIONS, SPEED, SPEEDS, TURNS, UNIT_KINDS, type ActionId, type KindId } from '../src/fight/rules';
import { boardFrom, makeUnit, type FightState } from '../src/fight/state';
import { actorOf, startTurns, takeTurn, turnCost, turnSpeed, type TurnChoice } from '../src/fight/turns';
import { hexesInRange, type Hex } from '../src/hex/hex';

// Step F3: in turn order every action is quick, normal or slow; fast creatures move twice to a hero's once; and a wind-up
// always leaves every hero a turn to see it before it lands.

function field(units: [string, KindId, Hex][]): FightState {
  return startTurns({
    board: boardFrom(hexesInRange({ q: 0, r: 0 }, 4), {}),
    units: units.map(([id, kind, at]) => makeUnit(id, kind, at)),
    round: 1,
    phase: 'plan',
    rng: 1,
    explored: [],
    fog: false,
  });
}

const step = (q: number, r: number): TurnChoice => ({ type: 'step', by: { q, r } }) as TurnChoice;

describe('quick, normal and slow (step F3)', () => {
  it('gives every action one of the three speeds, and costs it that on the clock', () => {
    const tiers = new Set(Object.values(SPEEDS));
    for (const id of Object.keys(ACTIONS) as ActionId[]) {
      expect(SPEED[id], id).toBeDefined();
      if (ACTIONS[id].effect === 'windup') continue;
      expect(tiers.has(turnCost({ type: id } as TurnChoice)), id).toBe(true);
    }
    expect(turnCost({ type: 'wait' })).toBe(SPEEDS.quick);
    expect(SPEEDS.quick * 2).toBe(SPEEDS.normal);
    expect(SPEEDS.normal * 2).toBe(SPEEDS.slow);
  });

  it('makes a fast creature\'s moves one speed quicker, and nothing else about it', () => {
    const s = field([['h', 'hunter', { q: 0, r: 3 }], ['l', 'mossLynx', { q: 0, r: -3 }], ['d', 'deer', { q: 2, r: -3 }]]);
    const [h, l, d] = s.units;
    expect(UNIT_KINDS.mossLynx.fast).toBe(true);
    expect(UNIT_KINDS.hunter.fast).toBeFalsy();
    expect(turnSpeed(step(0, -1), h)).toBe('normal');
    expect(turnSpeed(step(0, 1), l)).toBe('quick');
    expect(turnSpeed({ type: 'dash', by: { q: 0, r: 2 } } as TurnChoice, l)).toBe('normal');
    expect(turnSpeed(step(0, 1), d)).toBe('normal');
    expect(turnSpeed({ type: 'claw', target: 'h' } as TurnChoice, l)).toBe('normal');
  });

  it('lets a fast creature take two steps to a hero\'s one', () => {
    let s = field([['h', 'hunter', { q: 0, r: 3 }], ['f', 'mossBoar', { q: 0, r: -3 }]]);
    s = takeTurn(s, step(0, -1)).state;
    expect(actorOf(s)!.id).toBe('f');
    s = takeTurn(s, step(0, 1)).state;
    expect(actorOf(s)!.id).toBe('f');
    s = takeTurn(s, step(0, 1)).state;
    // Both clocks at 20: the hero goes first on the tie.
    expect(actorOf(s)!.id).toBe('h');
  });

  it('leaves every hero a turn between a wind-up and its strike, whatever the hero did last', () => {
    for (const last of ['quick', 'normal', 'slow'] as const) {
      // The hero acted at 0 with an action of that speed; the boar winds up at 0 too.
      let s = field([['h', 'hunter', { q: 0, r: 2 }], ['f', 'mossBoar', { q: 0, r: 0 }]]);
      s.turns!.clocks.h = SPEEDS[last];
      s = takeTurn(s, { type: 'pawGround', target: 'h' } as TurnChoice).state;
      expect(s.turns!.clocks.f).toBe(TURNS.windupTicks);
      expect(actorOf(s)!.id, last).toBe('h');
    }
  });
});
