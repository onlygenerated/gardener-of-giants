import { describe, expect, it } from 'vitest';
import { chamberAt, chamberById, walkable, type Inside } from '../src/corpse/corpse';
import { DUNGEON, fightOf, huntingIds, inFight, leaderTurn, playOthers, playTurn, stepInside } from '../src/corpse/dungeon';
import { decode, encode, freshSnapshot } from '../src/save/save';
import { hexDistance, hexEquals, hexKey } from '../src/hex/hex';
import { lineOfSight } from '../src/fight/sight';
import type { Unit } from '../src/fight/state';
import { goIn, heroAt, map, reachFight, winNow } from './mossbackWalk';

// Step F1 (one fight mode): each creature is asleep, wandering or hunting on its own, and companions on "follow" keep
// close to the leader and shoot any hunting creature in reach. The fog test for sight-only reveal is in corpse.test.ts.

function unit(i: Inside, id: string): Unit {
  return i.corpse.dungeon!.units.find((u) => u.id === id)!;
}

function waitTurn(i: Inside): Inside {
  const r = playTurn(i, { type: 'wait' });
  return playOthers(r.inside).inside;
}

/** Puts one unit on a hex, in the dungeon. */
function place(i: Inside, id: string, at: { q: number; r: number }): Inside {
  const d = i.corpse.dungeon!;
  const units = d.units.map((u) => (u.id === id ? { ...u, hex: { ...at } } : u));
  const lead = id === i.world.leader;
  return { ...i, corpse: { ...i.corpse, ...(lead ? { at, chamber: chamberAt(at)?.id ?? i.corpse.chamber } : {}), dungeon: { ...d, units } } };
}

describe('each creature on its own (step F1)', () => {
  it('starts with nothing hunting, and the creatures of a chamber notice the squad one by one', () => {
    const start = goIn();
    expect(huntingIds(start.corpse.dungeon!)).toEqual([]);
    expect(inFight(start.corpse)).toBe(false);
    // In the log slope the glow beetles wander and see the squad from afar; the puffcaps sleep in their log and stay asleep.
    const i = reachFight('d');
    const hunting = huntingIds(i.corpse.dungeon!);
    expect(hunting.length).toBeGreaterThan(0);
    const puffs = i.corpse.dungeon!.units.filter((u) => u.id.startsWith('d:puffcap') && u.alive);
    expect(puffs.length).toBeGreaterThan(0);
    for (const p of puffs) {
      const near = i.corpse.dungeon!.units.some((h) => h.side === 'hero' && h.alive && hexDistance(h.hex, p.hex) <= DUNGEON.noticeNear);
      if (!near) expect(hunting).not.toContain(p.id);
    }
    expect(fightOf(i.corpse).idle!.some((id) => id.startsWith('d:puffcap'))).toBe(true);
  });

  it('wakes a sleeper only up close with a clear line, not because a hero stands in its chamber', () => {
    // The Hunter alone, in the lynx run but out of the lynx's reach: it sleeps on.
    let i = goIn(['hunter']);
    const run = chamberById('f')!;
    const lynx = unit(i, 'f:mossLynx');
    const far = run.hexes.filter((h) => walkable(h) && hexDistance(h, lynx.hex) > DUNGEON.noticeNear + 1).sort((a, b) => hexDistance(b, lynx.hex) - hexDistance(a, lynx.hex))[0];
    i = place(i, 'hunter', far);
    i = waitTurn(i);
    expect(huntingIds(i.corpse.dungeon!)).not.toContain('f:mossLynx');
    // Right next to it, it notices.
    const close = run.hexes.find((h) => walkable(h) && hexDistance(h, lynx.hex) === 1 && lineOfSight(fightOf(i.corpse).board, h, lynx.hex))!;
    i = place(i, 'hunter', close);
    i = waitTurn(i);
    expect(huntingIds(i.corpse.dungeon!)).toContain('f:mossLynx');
  });

  it('wakes a creature that is hurt, and only that one', () => {
    let i = goIn(['hunter']);
    const d = i.corpse.dungeon!;
    i = { ...i, corpse: { ...i.corpse, dungeon: { ...d, units: d.units.map((u) => (u.id === 'd:glowBeetle2' ? { ...u, hp: u.hp - 1 } : u)) } } };
    i = playTurn(i, leaderTurn(i) ? { type: 'wait' } : undefined).inside;
    // The squad is far off at the mouth: only the hurt beetle hunts, not the rest of the log slope.
    expect(huntingIds(i.corpse.dungeon!)).toEqual(['d:glowBeetle2']);
    expect(i.corpse.dungeon!.awake).toEqual(['d']);
  });

  it('wakes the orchid and its feeding roots together', () => {
    let i = goIn(['hunter']);
    const d = i.corpse.dungeon!;
    const root = d.units.find((u) => u.id.startsWith('j:feedRoot'))!;
    i = { ...i, corpse: { ...i.corpse, dungeon: { ...d, units: d.units.map((u) => (u.id === root.id ? { ...u, hp: u.hp - 1 } : u)) } } };
    i = playTurn(i, leaderTurn(i) ? { type: 'wait' } : undefined).inside;
    const hunting = huntingIds(i.corpse.dungeon!);
    expect(hunting).toContain('j:orchid');
    for (const u of d.units.filter((x) => x.id.startsWith('j:'))) expect(hunting).toContain(u.id);
  });

  it('a creature that loses the squad gives up on its own, heals, and walks back to its place', () => {
    let i = reachFight('b', ['hunter']);
    const home = unit(i, 'b:mossBoar').hex;
    expect(huntingIds(i.corpse.dungeon!)).toEqual(['b:mossBoar']);
    // The boar is hurt and drawn out of its spot; the Hunter is suddenly far off, out of its sight.
    const spot = chamberById('b')!.hexes.filter((h) => walkable(h) && hexDistance(h, home) >= 3)[0];
    const away = chamberById('c')!.hexes.filter((h) => walkable(h)).sort((a, b) => hexDistance(b, home) - hexDistance(a, home))[0];
    const d = i.corpse.dungeon!;
    i = { ...i, corpse: { ...i.corpse, at: away, trail: [away], chamber: 'c', dungeon: { ...d, units: d.units.map((u) => (u.id === 'b:mossBoar' ? { ...u, hp: u.hp - 4, hex: spot } : u.id === 'hunter' ? { ...u, hex: away } : u)) } } };
    let gaveUp = false;
    for (let n = 0; n < 60 && !gaveUp; n++) {
      i = waitTurn(i);
      gaveUp = !huntingIds(i.corpse.dungeon!).includes('b:mossBoar');
    }
    expect(gaveUp).toBe(true);
    expect(unit(i, 'b:mossBoar').hp).toBe(unit(i, 'b:mossBoar').maxHp);
    // A wanderer only needs to be back in its chamber; it is.
    for (let n = 0; n < 40 && chamberAt(unit(i, 'b:mossBoar').hex)?.id !== 'b'; n++) i = waitTurn(i);
    expect(chamberAt(unit(i, 'b:mossBoar').hex)?.id).toBe('b');
  });

  it('keeps who hunts across a reload, and an older save without the list counts every creature of a fight as hunting', () => {
    const i = reachFight('d');
    const snap = { ...freshSnapshot(), world: i.world, out: true, inside: true, corpse: i.corpse, fights: 1 };
    const back = decode(encode(snap))!;
    expect(back.corpse!.dungeon!.hunting).toEqual(i.corpse.dungeon!.hunting);
    const { hunting: _drop, ...old } = i.corpse.dungeon!;
    const older = decode(encode({ ...snap, corpse: { ...i.corpse, dungeon: old } }))!;
    const all = old.units.filter((u) => u.alive && u.id.startsWith('d:')).map((u) => u.id);
    expect(huntingIds(older.corpse!.dungeon!).sort()).toEqual(all.sort());
  });
});

describe('a companion that keeps up (step F1)', () => {
  it('walks into the chamber behind the leader and shoots the creature hunting the squad', () => {
    // The fern hollow: the Hunter leads in, the Brewer follows. The Brewer must come in and shoot the boar.
    let i = reachFight('b', ['hunter', 'brewer']);
    let shots = 0;
    let farthest = 0;
    for (let n = 0; n < 200 && inFight(i.corpse) && i.world.squad.length === 2; n++) {
      const r = playTurn(i, leaderTurn(i) ? { type: 'wait' } : undefined);
      if (r.turn.by === 'brewer') shots += r.turn.frames.flatMap((f) => f.shots).filter((s) => s.target === 'b:mossBoar').length;
      i = r.inside;
      const b = heroAt(i, 'brewer');
      const h = heroAt(i, 'hunter');
      if (b && h) farthest = Math.max(farthest, hexDistance(b, h));
    }
    expect(shots).toBeGreaterThan(0);
    // It stays close to the leader the whole time rather than chasing off on its own.
    expect(farthest).toBeLessThanOrEqual(3);
  });

  it('follows the leader through a doorway into a chamber, staying right behind it', () => {
    let i = winNow(reachFight('b', ['hunter', 'brewer'])).inside;
    const hollow = chamberById('b')!;
    // The Hunter walks to the far side of the cleared hollow; the Brewer ends up next to it, inside the hollow too.
    const far = hollow.hexes.filter((h) => walkable(h)).sort((a, b) => hexDistance(b, i.corpse.at) - hexDistance(a, i.corpse.at))[0];
    for (let n = 0; n < 40 && !hexEquals(i.corpse.at, far); n++) {
      const step = hollow.hexes.concat(map.board.cells.map((c) => c.hex)).find((h) => hexDistance(h, i.corpse.at) === 1 && walkable(h) && hexDistance(h, far) < hexDistance(i.corpse.at, far));
      if (!step) break;
      i = stepInside(i, step).inside;
    }
    for (let n = 0; n < 4; n++) i = waitTurn(i);
    expect(hexDistance(heroAt(i, 'brewer')!, heroAt(i, 'hunter')!)).toBe(1);
    expect(chamberAt(heroAt(i, 'brewer')!)?.id).toBe('b');
  });

  it('swaps places when the leader walks into it', () => {
    let i = goIn(['hunter', 'brewer']);
    i = waitTurn(i);
    const lead = heroAt(i, 'hunter')!;
    const mate = heroAt(i, 'brewer')!;
    expect(hexDistance(lead, mate)).toBe(1);
    i = stepInside(i, mate).inside;
    expect(hexKey(heroAt(i, 'hunter')!)).toBe(hexKey(mate));
  });
});
