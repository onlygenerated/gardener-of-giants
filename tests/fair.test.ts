import { describe, expect, it } from 'vitest';
import { drawGrids, generateCorpse, rerollRoom } from '../src/gen/generate';
import { fairCorpse, type RoomPlayer } from '../src/gen/fair';
import { GEN } from '../src/gen/recipes';
import { DEFAULT_LAB, fairLine, labFairMap, plannerWins } from '../src/lab/lab';
import { hexKey } from '../src/hex/hex';

// Side track G3: every fight room is played by the automatic planner before the squad reaches it, and a room the planner
// loses too often is rolled again, up to a limit. Most tests hand in a made-up player, so they run fast and say exactly
// which rooms win; the last block plays the real planner.

const FIGHTS = ['b', 'd', 'f', 'j'];
const ground = (m: ReturnType<typeof generateCorpse>, id: string) => m.chambers.find((c) => c.id === id)!.hexes.map((h) => m.board.byKey.get(hexKey(h))!.terrain).join('');
const foes = (m: ReturnType<typeof generateCorpse>, id: string) => m.chambers.find((c) => c.id === id)!.fight?.foes;

describe('rolling one room again', () => {
  const base = generateCorpse(11);

  it('keeps the room in place and changes only its own ground', () => {
    const r = rerollRoom(base, 'd', 1)!;
    expect(r).not.toBeNull();
    expect(r.chambers.map((c) => c.hexes)).toEqual(base.chambers.map((c) => c.hexes));
    expect(r.finds).toEqual(base.finds);
    expect(r.doors).toEqual(base.doors);
    const mine = new Set(base.chambers.find((c) => c.id === 'd')!.hexes.map(hexKey));
    for (const cell of base.board.cells) if (!mine.has(hexKey(cell.hex))) expect(r.board.byKey.get(hexKey(cell.hex))!.terrain).toBe(cell.terrain);
    expect(drawGrids(r).ground).not.toEqual(drawGrids(base).ground);
  });

  it('gives the same roll every time, and a different one for the next roll', () => {
    expect(ground(rerollRoom(base, 'f', 2)!, 'f')).toBe(ground(rerollRoom(base, 'f', 2)!, 'f'));
    expect(ground(rerollRoom(base, 'f', 3)!, 'f')).not.toBe(ground(rerollRoom(base, 'f', 2)!, 'f'));
  });
});

describe('the fairness check', () => {
  it('plays every fight room and leaves rooms the planner wins as they were', () => {
    const seen: string[] = [];
    const f = fairCorpse(7, (_m, room) => (seen.push(room), true));
    expect([...new Set(seen)]).toEqual(FIGHTS);
    expect(f.rerolls).toBe(0);
    expect(f.rooms.every((r) => r.passed && r.rerolls === 0)).toBe(true);
    expect(drawGrids(f.map)).toEqual(drawGrids(generateCorpse(7)));
  });

  it('rolls again a room the planner cannot win, until a roll it wins', () => {
    // The log slope is lost on its first two rolls; every other room is won.
    let rolls = 0;
    let last = '';
    const player: RoomPlayer = (m, room) => {
      if (room !== 'd') return true;
      const g = ground(m, 'd');
      if (g !== last) (rolls++, (last = g));
      return rolls > 2;
    };
    const f = fairCorpse(7, player);
    const d = f.rooms.find((r) => r.id === 'd')!;
    expect(d.rerolls).toBe(2);
    expect(d.passed).toBe(true);
    expect(f.rerolls).toBe(2);
    expect(ground(f.map, 'd')).not.toBe(ground(generateCorpse(7), 'd'));
    expect(ground(f.map, 'b')).toBe(ground(generateCorpse(7), 'b'));
  });

  it('stops at the reroll limit when no roll can be won, and keeps the roll that did best', () => {
    // The heart hollow is never won, except one play on the third roll: that roll is the one kept.
    let plays = 0;
    let rolls = 0;
    let last = '';
    let third = false;
    let wonOnce = 0;
    const f = fairCorpse(7, (m, room) => {
      if (room !== 'j') return true;
      plays++;
      const g = ground(m, 'j');
      if (g !== last) (rolls++, (last = g), (third = rolls === 3));
      return third && !(wonOnce++);
    });
    const j = f.rooms.find((r) => r.id === 'j')!;
    expect(j.rerolls).toBe(GEN.fairRerolls);
    expect(j.passed).toBe(false);
    expect(j.wins).toBe(1);
    expect(ground(f.map, 'j')).not.toBe(ground(generateCorpse(7), 'j'));
    expect(plays).toBeLessThanOrEqual((GEN.fairRerolls + 1) * GEN.fairPlays);
    expect(fairLine(f)).toContain('Never passed');
  });

  it('a room needs GEN.fairWins of GEN.fairPlays to pass', () => {
    // Every other play is won: a pass at 3 of 4 needs a 75 percent planner, so a 50 percent one never passes.
    let k = 0;
    const f = fairCorpse(3, () => k++ % 2 === 0);
    expect(f.rooms.every((r) => r.wins < GEN.fairWins && !r.passed)).toBe(true);
  });

  it('is deterministic for a seed', () => {
    const player: RoomPlayer = (_m, _room, play) => play % 3 !== 0;
    const a = fairCorpse(99, player);
    const b = fairCorpse(99, player);
    expect(b.rooms).toEqual(a.rooms);
    expect(drawGrids(b.map)).toEqual(drawGrids(a.map));
    expect(FIGHTS.map((id) => foes(b.map, id))).toEqual(FIGHTS.map((id) => foes(a.map, id)));
  });
});

describe('the lab plays rooms with the real planner', () => {
  it('the planner wins a room with the default pair, the same way twice', () => {
    const map = generateCorpse(5);
    expect(plannerWins(DEFAULT_LAB, map, 'b', 1)).toBe(true);
    expect(plannerWins({ ...DEFAULT_LAB, heroes: ['hunter'] }, map, 'j', 3)).toBe(plannerWins({ ...DEFAULT_LAB, heroes: ['hunter'] }, map, 'j', 3));
  });

  it('a lab map from a seed and squad is the same every time, and the line says how many rolls it took', () => {
    const setup = { ...DEFAULT_LAB, heroes: ['hunter' as const], seed: 2 };
    const a = labFairMap(setup);
    const b = labFairMap(setup);
    expect(b.rooms).toEqual(a.rooms);
    expect(drawGrids(b.map)).toEqual(drawGrids(a.map));
    expect(fairLine(a)).toMatch(/^Planner check: 4 fight rooms, \d+ rerolls?/);
  }, 60000);
});
