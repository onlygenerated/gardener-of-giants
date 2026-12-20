import { describe, expect, it } from 'vitest';
import { chamberAt, chamberById, corpsePath, isSeen, walkable } from '../src/corpse/corpse';
import { inFight, leaderTurn, stepInside, type DungeonEvent } from '../src/corpse/dungeon';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { DEFAULT_LAB, LAB_SEEDS, labMap, labStart, labStarts, rerollSeed } from '../src/lab/lab';
import { UNIT_KINDS } from '../src/fight/rules';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';
import { walk } from './mossbackWalk';

// The room lab: a chosen squad dropped straight into the Mossback's open dungeon, with nothing saved. The first block
// plays the hand-made map (passed in on purpose); the second is G2, the lab on a generated map.

const heroesIn = (i: ReturnType<typeof labStart>) => i.corpse.dungeon!.units.filter((u) => u.side === 'hero' && u.alive).map((u) => u.kind).sort();

describe('room lab on the hand-made map', () => {
  const onHand = (setup: Parameters<typeof labStart>[0]) => labStart(setup, MOSSBACK_MAP);
  it('starts the Mossback at the mouth with the default squad, Hunter leading', () => {
    const i = onHand(DEFAULT_LAB);
    expect(i.world.squad.map((m) => m.kind)).toEqual(['hunter', 'brewer']);
    expect(i.world.leader).toBe('hunter');
    expect(hexEquals(i.corpse.at, MOSSBACK_MAP.mouth)).toBe(true);
    expect(heroesIn(i)).toEqual(['brewer', 'hunter']);
    expect(inFight(i.corpse)).toBe(false);
    expect(leaderTurn(i)).toBe(true);
  });

  it('starts with the chosen squad, leader and levels', () => {
    const i = onHand({ ...DEFAULT_LAB, heroes: ['hunter', 'brewer', 'spotter'], leader: 'spotter', level2: ['hunter'] });
    expect(heroesIn(i)).toEqual(['brewer', 'hunter', 'spotter']);
    expect(i.world.leader).toBe('spotter');
    const hunter = i.world.squad.find((m) => m.kind === 'hunter')!;
    expect(hunter.maxHp).toBe(UNIT_KINDS.hunter.hp + 2);
    expect(hunter.hp).toBe(hunter.maxHp);
    const lone = onHand({ ...DEFAULT_LAB, heroes: ['brewer'], leader: 'hunter' });
    expect(lone.world.squad.map((m) => m.kind)).toEqual(['brewer']);
    expect(lone.world.leader).toBe('brewer');
  });

  it('can start beside any fight chamber, with the way behind cleared, and the fight there still waits', () => {
    const starts = labStarts(MOSSBACK_MAP);
    expect(starts.map((s) => s.id)).toEqual(['a', 'b', 'd', 'f', 'j']);
    for (const s of starts.slice(1)) {
      const i = onHand({ ...DEFAULT_LAB, start: s.id });
      expect(i.corpse.cleared).not.toContain(s.id);
      expect(chamberAt(i.corpse.at)?.id).not.toBe(s.id);
      expect(inFight(i.corpse), s.id).toBe(false);
      // Walk in: the chamber's creatures wake.
      const target = chamberById(s.id)!;
      const r = walk(i, target.at ?? target.hexes[0]);
      expect(r.events.some((e) => e.kind === 'wake'), s.id).toBe(true);
    }
  });
});

describe('room lab on a generated map (G2)', () => {
  const sameMap = (a: ReturnType<typeof labMap>, b: ReturnType<typeof labMap>) =>
    a.chambers.length === b.chambers.length && a.chambers.every((c, i) => c.hexes.length === b.chambers[i].hexes.length && c.hexes.every((h, j) => hexEquals(h, b.chambers[i].hexes[j])));

  /** Walks from where the squad stands toward a hex, a step at a time, until a fight wakes. */
  function walkInto(i: ReturnType<typeof labStart>, to: Parameters<typeof corpsePath>[1], map: ReturnType<typeof labMap>) {
    const events: DungeonEvent[] = [];
    for (let guard = 0; guard < 150 && !hexEquals(i.corpse.at, to); guard++) {
      // Fog hides the room, so head for the seen hex nearest to it, as a player would: one of the room itself, or one at
      // the edge of the fog (flat-top maps made a plain nearest seen hex lead into dead ends).
      const room = chamberAt(to, map)?.id;
      const fogEdge = (h: Hex) => neighbors(h).some((n) => walkable(n, map) && !isSeen(i.corpse, n));
      const seen = map.board.cells.map((c) => c.hex).filter((h) => isSeen(i.corpse, h) && walkable(h, map) && (chamberAt(h, map)?.id === room || fogEdge(h)));
      const goal = seen.sort((a, b) => hexDistance(a, to) - hexDistance(b, to)).find((h) => hexEquals(h, i.corpse.at) || corpsePath(i.corpse, h, map))!;
      const path = hexEquals(goal, i.corpse.at) ? null : corpsePath(i.corpse, goal, map);
      expect(path, 'a way in').not.toBeNull();
      const r = stepInside(i, path![0], map);
      i = r.inside;
      events.push(...r.events);
      if (r.events.some((e) => e.kind === 'wake')) break;
    }
    return { inside: i, events };
  }

  it('starts from the same seed twice with the same map and the same squad places', () => {
    const a = labStart({ ...DEFAULT_LAB, seed: 321 });
    const b = labStart({ ...DEFAULT_LAB, seed: 321 });
    expect(sameMap(labMap(321), labMap(321))).toBe(true);
    expect(a.corpse.dungeon!.units.map((u) => [u.id, hexKey(u.hex)])).toEqual(b.corpse.dungeon!.units.map((u) => [u.id, hexKey(u.hex)]));
    expect(hexEquals(a.corpse.at, labMap(321).mouth)).toBe(true);
    expect(heroesIn(a)).toEqual(['brewer', 'hunter']);
  });

  it('is not the hand-made map', () => {
    expect(sameMap(labMap(DEFAULT_LAB.seed), MOSSBACK_MAP as ReturnType<typeof labMap>)).toBe(false);
  });

  it('rerolls to a different seed and a different map, the same way every time', () => {
    for (const seed of [0, 5, 321, LAB_SEEDS - 1]) {
      const next = rerollSeed(seed);
      expect(next).not.toBe(seed);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(LAB_SEEDS);
      expect(rerollSeed(seed)).toBe(next);
      expect(sameMap(labMap(seed), labMap(next)), `seed ${seed}`).toBe(false);
    }
  });

  it('offers the same recipes on every seed and starts beside each, with its fight still waiting', () => {
    const ids = labStarts(labMap(1)).map((s) => s.id);
    expect(ids).toEqual(['a', 'b', 'd', 'f', 'j']);
    for (const seed of [1, 2, 3]) {
      const map = labMap(seed);
      expect(labStarts(map).map((s) => s.id)).toEqual(ids);
      for (const s of labStarts(map).slice(1)) {
        const i = labStart({ ...DEFAULT_LAB, start: s.id, seed }, map);
        expect(walkable(i.corpse.at, map), `${s.id} on ${seed}`).toBe(true);
        expect(i.corpse.cleared, `${s.id} on ${seed}`).not.toContain(s.id);
        expect(chamberAt(i.corpse.at, map)?.id).not.toBe(s.id);
        expect(inFight(i.corpse)).toBe(false);
        const room = chamberById(s.id, map)!;
        const r = walkInto(i, room.at ?? room.hexes[0], map);
        expect(r.events.some((e) => e.kind === 'wake'), `${s.id} on ${seed}`).toBe(true);
      }
    }
  });

  it('takes one to three heroes on a generated map', () => {
    for (const heroes of [['hunter'], ['hunter', 'brewer'], ['hunter', 'brewer', 'spotter']] as const) {
      const i = labStart({ ...DEFAULT_LAB, heroes: [...heroes], seed: 77 });
      expect(heroesIn(i)).toEqual([...heroes].sort());
    }
  });
});
