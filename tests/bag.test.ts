import { describe, expect, it } from 'vitest';
import { bagOf, equip, equipCosts, fightOf, inFight, leaderTurn, playOthers, type Played } from '../src/corpse/dungeon';
import { eventMessages, turnMessages } from '../src/corpse/messages';
import { SPEEDS } from '../src/fight/rules';
import type { Inside } from '../src/corpse/corpse';
import { chamberById } from '../src/corpse/corpse';
import { goIn, reachFight } from './mossbackWalk';

// The bag (Dec 17): each hero carries its other weapons and can change what it holds inside a corpse, free while nothing
// hunts the squad and for the leader's turn while something does. And the message log's lines and floating text.

function kitOf(i: Inside, id: string) {
  return i.corpse.dungeon!.units.find((u) => u.id === id)!.kit;
}

describe('the bag', () => {
  it('carries each hero\'s spare weapons from camp', () => {
    const i = goIn(['hunter', 'brewer', 'spotter']);
    expect(bagOf(i, 'hunter')).toEqual({ melee: 'boneSpear', ranged: 'huntingBow', spares: ['shortBow', 'huntingKnife'] });
    expect(bagOf(i, 'brewer')).toEqual({ melee: 'gnarledStaff', ranged: 'gnarledStaff', spares: ['herbSickle', 'blowgun'] });
    expect(bagOf(i, 'spotter').spares).toEqual(['heavyJavelins']);
  });

  it('changes a weapon for free while nothing hunts the squad, and the old one goes in the bag', () => {
    const i = goIn(['hunter']);
    expect(equipCosts(i)).toBe(false);
    const r = equip(i, 'hunter', 'huntingKnife');
    if ('why' in r) throw new Error(r.why);
    expect(r.played).toBeUndefined();
    expect(bagOf(r.inside, 'hunter')).toEqual({ melee: 'huntingKnife', ranged: 'huntingBow', spares: ['shortBow', 'boneSpear'] });
    expect(kitOf(r.inside, 'hunter')).toContain('knife');
    expect(kitOf(r.inside, 'hunter')).not.toContain('spearThrust');
    // The clock did not move.
    expect(r.inside.corpse.dungeon!.turns).toEqual(i.corpse.dungeon!.turns);
  });

  it('frees both hands for a two-handed weapon and back', () => {
    let i = goIn(['brewer']);
    let r = equip(i, 'brewer', 'blowgun');
    if ('why' in r) throw new Error(r.why);
    i = r.inside;
    expect(bagOf(i, 'brewer')).toMatchObject({ melee: null, ranged: 'blowgun' });
    expect(kitOf(i, 'brewer')).toContain('hit');
    r = equip(i, 'brewer', 'herbSickle');
    if ('why' in r) throw new Error(r.why);
    expect(bagOf(r.inside, 'brewer')).toEqual({ melee: 'herbSickle', ranged: 'blowgun', spares: ['gnarledStaff'] });
    r = equip(r.inside, 'brewer', 'gnarledStaff');
    if ('why' in r) throw new Error(r.why);
    expect(bagOf(r.inside, 'brewer')).toMatchObject({ melee: 'gnarledStaff', ranged: 'gnarledStaff' });
    expect(bagOf(r.inside, 'brewer').spares.sort()).toEqual(['blowgun', 'herbSickle']);
  });

  it('refuses a weapon that is not in the bag', () => {
    const i = goIn(['hunter']);
    expect(equip(i, 'hunter', 'blowgun')).toEqual({ why: 'That weapon is not in the bag.' });
  });

  it('takes the leader\'s turn, as long as a normal action, while something hunts the squad', () => {
    let i = reachFight('b', ['hunter']);
    expect(inFight(i.corpse)).toBe(true);
    if (!leaderTurn(i)) i = playOthers(i).inside;
    expect(leaderTurn(i)).toBe(true);
    expect(equipCosts(i)).toBe(true);
    const before = i.corpse.dungeon!.turns.clocks.hunter;
    const r = equip(i, 'hunter', 'huntingKnife');
    if ('why' in r) throw new Error(r.why);
    expect(r.played).toBeDefined();
    expect(r.inside.corpse.dungeon!.turns.clocks.hunter).toBe(before + SPEEDS.normal);
    expect(bagOf(r.inside, 'hunter').melee).toBe('huntingKnife');
    // Not on someone else's turn.
    const other = playOthers(r.inside).inside;
    if (!leaderTurn(other)) expect(equip(other, 'hunter', 'boneSpear')).toMatchObject({ why: expect.any(String) });
  });
});

describe('the message log', () => {
  it('floats a kill and logs every hit', () => {
    let i = reachFight('b', ['hunter']);
    if (!leaderTurn(i)) i = playOthers(i).inside;
    const before = fightOf(i.corpse);
    const boar = before.units.find((u) => u.id === 'b:mossBoar')!;
    // A turn where the boar falls to a hit, made by hand from a frame.
    const frame = { tick: 1, moves: [], shots: [{ by: 'hunter', type: 'aimed' as const, target: boar.id, hit: boar.id, damage: 5, cover: false }], strikes: [], windups: [], marks: [], heals: [], cuts: [], retreats: [], spores: [], burns: [], lit: [], fell: [boar.id], after: {} };
    const played = { inside: i, events: [], turn: { by: 'hunter', at: 1, choice: 'aimed', frames: [frame] } } as unknown as Played;
    const msgs = turnMessages(before, played);
    expect(msgs.some((m) => m.text.includes('hits the Moss boar for 5'))).toBe(true);
    const kill = msgs.find((m) => m.float);
    expect(kill).toMatchObject({ tone: 'good', float: 'Moss boar slain' });
    expect(msgs.filter((m) => m.text === 'The Moss boar falls.').length).toBe(1);
  });

  it('floats a hero down and a wind-up as warnings', () => {
    const i = reachFight('b', ['hunter']);
    const before = fightOf(i.corpse);
    const frame = { tick: 1, moves: [], shots: [], strikes: [], windups: [{ by: 'b:mossBoar', type: 'pawGround' as const, target: 'hunter', hexes: [] }], marks: [], heals: [], cuts: [], retreats: [], spores: [], burns: [], lit: [], fell: ['hunter'], after: {} };
    const played = { inside: i, events: [], turn: { by: 'b:mossBoar', at: 1, choice: 'pawGround', frames: [frame] } } as unknown as Played;
    const msgs = turnMessages(before, played);
    expect(msgs.find((m) => m.tone === 'warn')?.float).toBe('The Moss boar winds up a Trample!');
    expect(msgs.find((m) => m.tone === 'bad')?.float).toBe('The Hunter is down!');
  });

  it('floats finds and victories without room names', () => {
    const ch = chamberById('b')!;
    const msgs = eventMessages([
      { kind: 'find', item: 'c-resin', to: 'hunter' },
      { kind: 'won', chamber: ch, loot: [], moments: [], report: fightOf(goIn().corpse) },
    ] as never);
    expect(msgs[0].float).toMatch(/^Found /);
    expect(msgs[1].float).toBe('Fight won');
    expect(msgs[1].text).not.toContain(ch.name);
  });

  it('says what finds and drops are worth where that is given', () => {
    const msgs = eventMessages([
      { kind: 'find', item: 'food-3-1', to: 'hunter' },
      { kind: 'won', chamber: chamberById('b')!, loot: [{ item: 'food-2-2', to: 'pack' }], moments: [], report: fightOf(goIn().corpse) },
    ] as never, (id) => `+${id.split('-')[1]} Food`);
    expect(msgs.map((m) => m.float)).toEqual(['+3 Food', 'Fight won: +2 Food']);
    expect(msgs[0].text).toContain('Something to eat');
  });
});
