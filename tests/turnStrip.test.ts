import { describe, expect, it } from 'vitest';
import { leaderTurn, playOthers, playTurn, previewStrip, turnStrip, turnsBeforeLeader, whoActs } from '../src/corpse/dungeon';
import type { Inside } from '../src/corpse/corpse';
import { TURNS } from '../src/fight/rules';
import type { TurnChoice } from '../src/fight/turns';
import { goIn, reachFight } from './mossbackWalk';

// The turn strip in the Mossback (milestone 16): who acts next, and a preview of where the leader lands among everyone
// else's turns before the player confirms an action.

/** The squad in the fern hollow fight, on the leader's turn. */
function atLeaderTurn(): Inside {
  let i = reachFight('b');
  for (let n = 0; n < 20 && !leaderTurn(i); n++) i = playOthers(i).inside;
  expect(leaderTurn(i)).toBe(true);
  return i;
}

const wait: TurnChoice = { type: 'wait' };
const aimed: TurnChoice = { type: 'aimed', target: 'b:mossBoar' };

describe('the turn strip', () => {
  it('starts with whoever acts now, and shows the heroes and the creatures that are awake, never the sleeping ones', () => {
    const i = atLeaderTurn();
    const strip = turnStrip(i);
    expect(strip.length).toBe(TURNS.orderShown);
    expect(strip[0].id).toBe(whoActs(i)!.id);
    for (const e of strip) expect(['hunter', 'brewer', 'b:mossBoar']).toContain(e.id);
    // Away from any fight it shows only the squad.
    for (const e of turnStrip(goIn())) expect(['hunter', 'brewer']).toContain(e.id);
  });
});

describe('the landing preview', () => {
  it('marks the leader\'s next turn once, after the action the player is choosing', () => {
    const i = atLeaderTurn();
    const p = previewStrip(i, wait)!;
    expect(p.filter((e) => e.landing)).toHaveLength(1);
    expect(p.find((e) => e.landing)!.id).toBe('hunter');
    // The strip itself is not changed by looking.
    expect(turnStrip(i)).toEqual(turnStrip(i));
    expect(i.corpse.dungeon!.turns).toEqual(atLeaderTurn().corpse.dungeon!.turns);
  });

  it('lands a heavy action later than a light one', () => {
    const i = atLeaderTurn();
    const light = previewStrip(i, wait)!;
    const heavy = previewStrip(i, aimed)!;
    expect(heavy.find((e) => e.landing)!.at).toBeGreaterThan(light.find((e) => e.landing)!.at);
    expect(turnsBeforeLeader(heavy)).toBeGreaterThanOrEqual(turnsBeforeLeader(light));
  });

  it('shows who really acts next once the action is confirmed', () => {
    const i = atLeaderTurn();
    const p = previewStrip(i, aimed)!;
    const after = playTurn(i, aimed).inside;
    expect(whoActs(after)!.id).toBe(p[0].id);
    // The tick the leader lands on is exact: its own clock after the action. Everyone else's later turns are a guess.
    expect(after.corpse.dungeon!.turns.clocks.hunter).toBe(p.find((e) => e.landing)!.at);
    let x = after;
    let first: string | undefined;
    for (let n = 0; n < 60 && !leaderTurn(x); n++) {
      const who = whoActs(x)!.id;
      if (!first && (!who.includes(':') || who.startsWith('b:'))) first = who;
      x = playTurn(x).inside;
    }
    expect(first ?? 'hunter').toBe(p[0].id);
  });

  it('has nothing to preview when it is not the leader\'s turn', () => {
    const i = atLeaderTurn();
    const after = playTurn(i, aimed).inside;
    expect(leaderTurn(after)).toBe(false);
    expect(previewStrip(after, wait)).toBeNull();
  });
});
