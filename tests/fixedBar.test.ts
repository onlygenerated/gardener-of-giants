import { describe, expect, it } from 'vitest';
import { chamberAt, chamberById, walkable, type Inside } from '../src/corpse/corpse';
import { barFlask, barShot, barSpecial, bumpChoice, fightOf, leaderTurn, nextLeader, playOthers, playTurn, setAim } from '../src/corpse/dungeon';
import { ACTIONS } from '../src/fight/rules';
import { lineOfSight } from '../src/fight/sight';
import type { Unit } from '../src/fight/state';
import { hexDistance, type Hex } from '../src/hex/hex';
import { goIn } from './mossbackWalk';

// Step F2: walking into a creature hits it, and a fixed bar holds Wait, the leader's shot, its special, a flask and Swap.

function unit(i: Inside, id: string): Unit {
  return i.corpse.dungeon!.units.find((u) => u.id === id)!;
}

function place(i: Inside, id: string, at: Hex): Inside {
  const d = i.corpse.dungeon!;
  const units = d.units.map((u) => (u.id === id ? { ...u, hex: { ...at } } : u));
  const lead = id === i.world.leader;
  return { ...i, corpse: { ...i.corpse, ...(lead ? { at, chamber: chamberAt(at)?.id ?? i.corpse.chamber } : {}), dungeon: { ...d, units } } };
}

function hurt(i: Inside, id: string, hp: number): Inside {
  const d = i.corpse.dungeon!;
  return { ...i, corpse: { ...i.corpse, dungeon: { ...d, units: d.units.map((u) => (u.id === id ? { ...u, hp } : u)) } } };
}

/** A walkable hex in the creature's chamber at `dist` from it with a clear line to it. */
function near(i: Inside, id: string, dist: number, not: Hex[] = []): Hex {
  const foe = unit(i, id);
  const board = fightOf(i.corpse).board;
  return chamberById(id.split(':')[0])!.hexes.find(
    (h) => walkable(h) && hexDistance(h, foe.hex) === dist && lineOfSight(board, h, foe.hex) && !not.some((n) => n.q === h.q && n.r === h.r),
  )!;
}

function targetOf(p: ReturnType<typeof barShot>): string | undefined {
  return 'choice' in p && 'target' in p.choice ? p.choice.target : undefined;
}

const BOAR = 'b:mossBoar';

describe('bump to melee (step F2)', () => {
  it('gives every hero a blow and no creature one', () => {
    const s = fightOf(goIn().corpse);
    for (const u of s.units) expect(u.kit.includes('hit')).toBe(u.side === 'hero');
    expect(ACTIONS.hit.range).toBe(1);
  });

  it('hits a creature the leader walks into, and only a creature next to it', () => {
    let i = goIn(['hunter']);
    const lynx = unit(i, 'f:mossLynx');
    i = place(i, 'hunter', near(i, 'f:mossLynx', 1));
    expect(leaderTurn(i)).toBe(true);
    const bump = bumpChoice(i, lynx.hex);
    expect(bump && 'choice' in bump && bump.choice).toMatchObject({ type: 'hit', target: 'f:mossLynx' });
    expect(bumpChoice(i, near(i, 'f:mossLynx', 2))).toBeNull();
    const before = unit(i, 'f:mossLynx').hp;
    const r = playTurn(i, bump && 'choice' in bump ? bump.choice : undefined);
    // The hunter's first strike adds to the blow, so only check that it lands.
    expect(unit(r.inside, 'f:mossLynx').hp).toBeLessThan(before);
  });

  it('does not bump from two hexes away', () => {
    let i = goIn(['hunter']);
    i = place(i, 'hunter', near(i, 'f:mossLynx', 2));
    expect(bumpChoice(i, unit(i, 'f:mossLynx').hex)).toBeNull();
  });
});

describe('the fixed bar (step F2)', () => {
  it('lights the shot only with a creature in sight and in range', () => {
    const start = goIn(['hunter']);
    const none = barShot(start);
    expect('why' in none && none.why).toBe('None in sight');
    const i = place(start, 'hunter', near(start, BOAR, 3));
    const shot = barShot(i);
    expect('choice' in shot && shot.choice).toMatchObject({ type: 'aimed', target: BOAR });
  });

  it('does not shoot at a creature hidden in the moss', () => {
    const start = goIn(['hunter']);
    const i = place(start, 'hunter', near(start, 'f:mossLynx', 3));
    expect(targetOf(barShot(i))).toBeUndefined();
  });

  it('shoots at the aim before a nearer creature', () => {
    let i = goIn(['hunter']);
    const far = near(i, BOAR, 3);
    i = place(i, 'hunter', far);
    // Bring another creature in closer; the aim on the boar still wins.
    const other = i.corpse.dungeon!.units.find((u) => u.side === 'foe' && u.alive && u.kind === 'mossBoar' && u.id !== BOAR) ?? i.corpse.dungeon!.units.find((u) => u.side === 'foe' && u.alive && u.kind === 'glowBeetle')!;
    i = place(i, other.id, near(i, BOAR, 1, [far]));
    expect(hexDistance(unit(i, other.id).hex, far)).toBeLessThan(3);
    expect(targetOf(barShot(i))).toBe(other.id);
    const aimed = setAim(i, 'hunter', BOAR);
    if ('why' in aimed) throw new Error(aimed.why);
    expect(targetOf(barShot(aimed))).toBe(BOAR);
  });

  it('gives the hunter a mark and the brewer a bomb thrown on the creature', () => {
    let h = goIn(['hunter']);
    h = place(h, 'hunter', near(h, BOAR, 3));
    const mark = barSpecial(h);
    expect('choice' in mark && mark.choice).toMatchObject({ type: 'mark', target: BOAR });
    let b = goIn(['brewer']);
    b = place(b, 'brewer', near(b, BOAR, 3));
    const bomb = barSpecial(b);
    expect('choice' in bomb && bomb.choice).toMatchObject({ type: 'bomb', at: unit(b, BOAR).hex });
  });

  it('uses the salve on the most hurt hero in reach, and has no flask without one', () => {
    expect(barFlask(goIn(['hunter']))).toBeNull();
    let i = goIn(['brewer', 'hunter']);
    const fine = barFlask(i);
    expect(fine && 'why' in fine && fine.why).toBe('Nobody hurt near');
    i = hurt(i, 'hunter', 3);
    // The bar is only lit on the leader's turn.
    if (!leaderTurn(i)) i = playOthers(i).inside;
    expect(leaderTurn(i)).toBe(true);
    expect(hexDistance(unit(i, 'hunter').hex, unit(i, 'brewer').hex)).toBeLessThanOrEqual(ACTIONS.salve.range!);
    const salve = barFlask(i);
    expect(salve && 'choice' in salve && salve.choice).toMatchObject({ type: 'salve', target: 'hunter' });
  });

  it('passes the lead round the squad in order', () => {
    expect(nextLeader(goIn(['hunter']))).toBeNull();
    const i = goIn(['hunter', 'brewer', 'spotter']);
    expect(nextLeader(i)).toBe('brewer');
    expect(nextLeader({ ...i, world: { ...i.world, leader: 'spotter' } })).toBe('hunter');
  });
});
