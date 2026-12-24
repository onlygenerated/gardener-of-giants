import { makeBoard } from '../src/board/board';
import { describe, expect, it } from 'vitest';
import { chamberAt, chamberById, walkable, type Inside } from '../src/corpse/corpse';
import { DUNGEON, dungeonVision, fightOf, huntingIds, playOthers, playTurn, wakeRange } from '../src/corpse/dungeon';
import { TRAITS, UNIT_KINDS } from '../src/fight/rules';
import { angleBetween, blockDistance, castShot, center, lightFrom, lineOfSight, sightOf } from '../src/fight/sight';
import { boardFrom, makeUnit, type FightState, type Unit } from '../src/fight/state';
import { hexKey, hexDistance, hexEquals, hexesInRange, type Hex } from '../src/hex/hex';
import { goIn, heroAt, map, reachFight } from './mossbackWalk';

// Bigger maps and sight (docs/mvp-prd.md): the map is about twice as big, the squad sees a few hexes as it walks, and a
// creature that is not hunting stirs only inside its short wake range or at the noise of a fight. Most important: all
// three heroes can get into a room before a fight starts.

function unit(i: Inside, id: string): Unit {
  return i.corpse.dungeon!.units.find((u) => u.id === id)!;
}

function waitTurn(i: Inside): Inside {
  return playOthers(playTurn(i, { type: 'wait' }).inside).inside;
}

/** Puts units on hexes, in the dungeon. The leader's place is the corpse's too. */
function place(i: Inside, at: Record<string, { q: number; r: number }>): Inside {
  const d = i.corpse.dungeon!;
  const units = d.units.map((u) => (at[u.id] ? { ...u, hex: { ...at[u.id] } } : u));
  const lead = at[i.world.leader];
  return { ...i, corpse: { ...i.corpse, ...(lead ? { at: lead, chamber: chamberAt(lead)?.id ?? i.corpse.chamber } : {}), dungeon: { ...d, units } } };
}

/** Open hexes of a chamber at exactly `n` hexes from `from`, with a clear line to it. */
function ring(i: Inside, chamber: string, from: { q: number; r: number }, n: number) {
  const board = fightOf(i.corpse).board;
  return chamberById(chamber)!.hexes.filter((h) => walkable(h) && hexDistance(h, from) === n && lineOfSight(board, h, from) && !i.corpse.dungeon!.units.some((u) => u.alive && hexEquals(u.hex, h)));
}

describe('bigger maps', () => {
  it('makes the rooms about twice as big as before (milestone 14 drew fight rooms of 25 to 50 hexes)', () => {
    const open = (id: string) => chamberById(id)!.hexes.filter((h) => walkable(h)).length;
    for (const id of ['b', 'd', 'f']) expect(open(id), chamberById(id)!.name).toBeGreaterThanOrEqual(50);
    expect(open('j')).toBeGreaterThanOrEqual(90);
    const total = map.chambers.reduce((n, c) => n + c.hexes.length, 0);
    expect(total).toBeGreaterThanOrEqual(450);
  });

  it('keeps each fight room\'s creatures well in from the way in, so the squad can step inside first', () => {
    // The way in is the doorway hex the squad comes through from the mouth's side: the room's hex nearest the mouth by walking.
    for (const [id, from] of [['b', 'a'], ['d', 'b'], ['f', 'd'], ['j', 'i']]) {
      const ch = chamberById(id)!;
      const door = ch.hexes.filter((h) => chamberById(from)!.hexes.some((x) => hexDistance(x, h) === 1))[0] ?? chamberById(from)!.hexes.find((h) => ch.hexes.some((x) => hexDistance(x, h) === 1))!;
      expect(hexDistance(door, ch.at!), ch.name).toBeGreaterThanOrEqual(DUNGEON.wakeRoaming + DUNGEON.roamReach + 1);
    }
  });
});

describe('sight and wake ranges', () => {
  it('gives the leader room to enter each fight area with the squad nearby', () => {
    for (const id of ['b', 'd', 'f', 'j']) {
      const i = reachFight(id, ['hunter', 'brewer', 'spotter']);
      const leader = heroAt(i, 'hunter')!;
      expect(chamberAt(leader)?.id).toBe(id);
      for (const kind of ['brewer', 'spotter'] as const) {
        expect(hexDistance(leader, heroAt(i, kind)!), `${id} ${kind}`).toBeLessThanOrEqual(6);
      }
    }
  });

  it('gives every creature a wake range shorter than any hero\'s sight', () => {
    const heroSight = Math.min(...(['hunter', 'brewer', 'spotter'] as const).map((k) => UNIT_KINDS[k].sight));
    for (const k of ['mossBoar', 'glowBeetle', 'puffcap', 'mossLynx', 'orchid'] as const) {
      expect(wakeRange(k), k).toBeLessThan(heroSight);
      expect(wakeRange(k), k).toBeLessThanOrEqual(UNIT_KINDS[k].sight);
    }
    expect(wakeRange('mossBoar')).toBe(DUNGEON.wakeRoaming);
    expect(wakeRange('orchid')).toBe(DUNGEON.wake);
  });

  it('lets the squad see a sleeping creature from outside its wake range, and wakes it only inside', () => {
    let i = goIn(['hunter']);
    const orchid = unit(i, 'j:orchid');
    const roots = i.corpse.dungeon!.units.filter((u) => u.kind === 'feedRoot');
    const outside = ring(i, 'j', orchid.hex, DUNGEON.wake + 1).find((hex) =>
      roots.every((root) => hexDistance(root.hex, hex) > wakeRange(root.kind)),
    )!;
    i = place(i, { hunter: outside });
    expect(dungeonVision(i).has(`${orchid.hex.q},${orchid.hex.r}`)).toBe(true);
    i = waitTurn(i);
    expect(huntingIds(i.corpse.dungeon!)).not.toContain('j:orchid');
    i = place(i, { hunter: ring(i, 'j', orchid.hex, DUNGEON.wake)[0] });
    i = waitTurn(i);
    expect(huntingIds(i.corpse.dungeon!)).toContain('j:orchid');
  });

  it('wakes a wandering creature a little farther off than a sleeper', () => {
    let i = goIn(['hunter']);
    const boar = unit(i, 'b:mossBoar');
    i = place(i, { hunter: ring(i, 'b', boar.hex, DUNGEON.wakeRoaming + 1)[0] });
    // The boar wanders, so look before it can step: play only the leader's turn.
    i = playTurn(i, { type: 'wait' }).inside;
    expect(huntingIds(i.corpse.dungeon!)).not.toContain('b:mossBoar');
    i = goIn(['hunter']);
    i = place(i, { hunter: ring(i, 'b', boar.hex, DUNGEON.wakeRoaming)[0] });
    i = playTurn(i, { type: 'wait' }).inside;
    expect(huntingIds(i.corpse.dungeon!)).toContain('b:mossBoar');
  });

  it('keeps a wandering creature near its place', () => {
    let i = goIn();
    const start = unit(i, 'b:mossBoar').hex;
    for (let n = 0; n < 60; n++) {
      i = waitTurn(i);
      expect(hexDistance(unit(i, 'b:mossBoar').hex, start)).toBeLessThanOrEqual(DUNGEON.roamReach);
    }
  });

  it('wakes creatures near a fight by its noise, seen or not', () => {
    // The Hunter shoots a glow beetle from outside every creature's wake range: the others hear it.
    let i = goIn(['hunter']);
    const first = unit(i, 'd:glowBeetle1');
    // A wanderer may take a step first, so every creature starts at least two hexes outside its wake range.
    const spots = ring(i, 'd', first.hex, 5).filter((h) => i.corpse.dungeon!.units.every((u) => u.side === 'hero' || hexDistance(u.hex, h) > DUNGEON.wakeRoaming + 1));
    expect(spots.length).toBeGreaterThan(0);
    i = place(i, { hunter: spots[0] });
    i = playTurn(i, { type: 'wait' }).inside;
    expect(huntingIds(i.corpse.dungeon!)).toEqual([]);
    i = playOthers(i).inside;
    const r = playTurn(i, { type: 'aimed', target: first.id } as never);
    expect(r.turn.by).toBe('hunter');
    const hunting = huntingIds(r.inside.corpse.dungeon!);
    const near = r.inside.corpse.dungeon!.units.filter((u) => u.alive && u.id.startsWith('d:') && (hexDistance(u.hex, spots[0]) <= DUNGEON.noise || hexDistance(u.hex, first.hex) <= DUNGEON.noise));
    expect(near.length).toBeGreaterThan(1);
    for (const u of near) expect(hunting, u.id).toContain(u.id);
  });
});

describe('traits (hooks, not given to any hero yet)', () => {
  it('Keen Eye stretches a hero\'s sight', () => {
    expect(sightOf({ kind: 'hunter' })).toBe(UNIT_KINDS.hunter.sight);
    expect(sightOf({ kind: 'hunter', traits: ['keenEye'] })).toBe(UNIT_KINDS.hunter.sight + TRAITS.keenEyeSight);
    // In the open middle of the heart hollow, where walls do not cut the view short.
    let i = goIn(['hunter', 'brewer']);
    const orchid = unit(i, 'j:orchid');
    const [a, b] = ring(i, 'j', orchid.hex, 3);
    i = place(i, { hunter: a, brewer: b });
    const plain = dungeonVision(i);
    const d = i.corpse.dungeon!;
    i = { ...i, corpse: { ...i.corpse, dungeon: { ...d, units: d.units.map((u) => (u.id === 'brewer' ? { ...u, traits: ['keenEye' as const] } : u)) } } };
    expect(dungeonVision(i)).toEqual(plain);
  });

  it('Light Step walks right up to a sleeper without waking it', () => {
    let i = goIn(['hunter']);
    const orchid = unit(i, 'j:orchid');
    const d = i.corpse.dungeon!;
    i = { ...i, corpse: { ...i.corpse, dungeon: { ...d, units: d.units.map((u) => (u.id === 'hunter' ? { ...u, traits: ['lightStep' as const] } : u)) } } };
    i = place(i, { hunter: ring(i, 'j', orchid.hex, 1)[0] });
    i = waitTurn(i);
    expect(huntingIds(i.corpse.dungeon!)).not.toContain('j:orchid');
  });
});

it('lights the eighth clear hex and stops at the first wall in the opposite direction', () => {
  const hex = (q: number) => ({ q, r: 0 });
  const board = makeBoard(Array.from({ length: 21 }, (_, i) => ({
    hex: hex(i - 10), terrain: i === 7 ? 'thicket' : 'meadow',
  })));
  expect(new Set(lightFrom(board, hex(0)))).toEqual(
    new Set(Array.from({ length: 12 }, (_, i) => hexKey(hex(i - 3)))),
  );
});

describe('grazing shots', () => {
  const stones: Hex[] = [{ q: 1, r: 0 }, { q: -2, r: 1 }, { q: 0, r: -2 }, { q: -1, r: 3 }, { q: 2, r: -3 }];
  const board = boardFrom(hexesInRange({ q: 0, r: 0 }, 4), Object.fromEntries(stones.map((h) => [hexKey(h), 'stone' as const])));
  const open = board.cells.map((c) => c.hex).filter((h) => !stones.some((x) => hexEquals(x, h)));

  // `from` shoots at `to`, with nobody else on the board.
  const hits = (shooter: 'hunter' | 'deer', from: Hex, to: Hex): boolean => {
    const units = [makeUnit('a', shooter, from), makeUnit('b', shooter === 'hunter' ? 'deer' : 'hunter', to)];
    const s: FightState = { board, units, round: 1, phase: 'plan', rng: 1, explored: [] };
    return castShot(s, units[0], angleBetween(from, to), 8).hit?.unit.id === 'b';
  };

  it('a shot hits exactly what can be seen, both ways, for heroes and creatures', () => {
    let grazes = 0;
    for (const a of open)
      for (const b of open) {
        if (a === b) continue;
        const seen = lineOfSight(board, a, b);
        expect(hits('hunter', a, b), `${hexKey(a)} to ${hexKey(b)}`).toBe(seen);
        expect(hits('deer', a, b), `${hexKey(a)} to ${hexKey(b)}`).toBe(seen);
        // Grazing: seen past a corner, though the exact center line runs into the stone.
        const dist = Math.hypot(center(b).x - center(a).x, center(b).y - center(a).y);
        if (seen && blockDistance(board, a, angleBetween(a, b), dist, { x: 0, y: 0 }, b) <= dist) grazes++;
      }
    expect(grazes).toBeGreaterThan(0);
  });
});
