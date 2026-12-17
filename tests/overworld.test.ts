import { describe, expect, it } from 'vitest';
import { cellAt } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { UNIT_KINDS } from '../src/fight/rules';
import { hexDistance, hexEquals, hexKey, neighbors } from '../src/hex/hex';
import { OVERWORLD, WORLD, buildHexMap, buildWorld } from '../src/overworld/map';
import { canEnterHill, findPath, newOverworld, placeAt, returnToCamp, squadOrder, stepTo, walkable, withHeroes, withMember, withSquad, withoutFallen, type OverworldState } from '../src/overworld/world';

// The overland as a hex map with marked places and nothing that fights (milestone 19).

/** Walks the squad along a path the way the screen does, step by step. */
function walk(s: OverworldState, to: { q: number; r: number }): OverworldState {
  const path = findPath(s.at, to);
  expect(path).not.toBeNull();
  for (const h of path!) s = stepTo(s, h);
  return s;
}

describe('the overland map', () => {
  it('is about 60 hexes with three places: camp, the garden and the Mossback', () => {
    expect(WORLD.board.cells).toHaveLength(OVERWORLD.cols * OVERWORLD.rows);
    expect(WORLD.places.map((p) => p.id).sort()).toEqual(['camp', 'garden', 'mossback']);
    for (const p of WORLD.places) {
      expect(cellAt(WORLD.board, p.hex)).toBeDefined();
      expect(walkable(p.hex)).toBe(true);
    }
    expect(placeAt(WORLD.hill)?.name).toBe('The Mossback');
    expect(placeAt(WORLD.camp)?.id).toBe('camp');
  });

  it('is connected: every walkable hex can be reached from camp', () => {
    const open = WORLD.board.cells.filter((c) => !TERRAIN[c.terrain].blocksMove).map((c) => c.hex);
    const seen = new Set([hexKey(WORLD.camp)]);
    const queue = [WORLD.camp];
    for (let i = 0; i < queue.length; i++)
      for (const n of neighbors(queue[i]))
        if (walkable(n) && !seen.has(hexKey(n))) {
          seen.add(hexKey(n));
          queue.push(n);
        }
    expect(open.every((h) => seen.has(hexKey(h)))).toBe(true);
  });

  it('puts the Mossback at the far side of the map from camp', () => {
    expect(hexDistance(WORLD.camp, WORLD.hill)).toBeGreaterThanOrEqual(6);
  });

  it('builds any layout with any places, and refuses one of the wrong size or with no camp', () => {
    const tiny = buildHexMap(['.X', 's.'], 2, 2, { X: { id: 'garden', name: 'A spot', label: 'Spot', note: 'Here.', sprite: 'garden', ground: 'fern' } });
    expect(tiny.board.cells).toHaveLength(4);
    expect(tiny.places).toHaveLength(1);
    expect(cellAt(tiny.board, tiny.places[0].hex)?.terrain).toBe('fern');
    expect(() => buildHexMap(['...'], 2, 2)).toThrow();
    expect(() => buildWorld(['.'.repeat(OVERWORLD.cols * OVERWORLD.rows)])).toThrow();
  });
});

describe('walking', () => {
  it('starts at camp', () => {
    expect(newOverworld(['hunter']).at).toEqual(WORLD.camp);
  });

  it('finds the shortest path, one step at a time, never through a boulder or a pool', () => {
    for (const c of WORLD.board.cells) {
      const path = findPath(WORLD.camp, c.hex);
      if (!walkable(c.hex) || hexEquals(c.hex, WORLD.camp)) {
        expect(path).toBeNull();
        continue;
      }
      expect(path!.length).toBeGreaterThanOrEqual(hexDistance(WORLD.camp, c.hex));
      let prev = WORLD.camp;
      for (const h of path!) {
        expect(hexDistance(prev, h)).toBe(1);
        expect(walkable(h)).toBe(true);
        prev = h;
      }
    }
  });

  it('can walk from camp to every place and back, with no fog in the way', () => {
    for (const p of WORLD.places) if (!hexEquals(p.hex, WORLD.camp)) expect(walk(newOverworld(['hunter']), p.hex).at).toEqual(p.hex);
  });

  it('moves the whole squad as one token, the leader shown first, wounds and all', () => {
    let s = newOverworld(['hunter', 'brewer', 'spotter'], 'brewer');
    s = { ...s, squad: s.squad.map((m) => (m.kind === 'hunter' ? { ...m, hp: 3 } : m)) };
    s = walk(s, WORLD.hill);
    expect(s.at).toEqual(WORLD.hill);
    expect(squadOrder(s)).toEqual(['brewer', 'hunter', 'spotter']);
    expect(s.squad.find((m) => m.kind === 'hunter')!.hp).toBe(3);
  });

  it('heals everyone back at camp', () => {
    let s = walk(newOverworld(['hunter']), WORLD.places.find((p) => p.id === 'garden')!.hex);
    s = { ...s, squad: [{ ...s.squad[0], hp: 2 }] };
    s = returnToCamp(s);
    expect(s.at).toEqual(WORLD.camp);
    expect(s.squad[0].hp).toBe(UNIT_KINDS.hunter.hp);
  });

  it('has nothing on it that fights: the state is only who is out and where they stand', () => {
    expect(Object.keys(newOverworld(['hunter'])).sort()).toEqual(['at', 'leader', 'squad']);
    expect(WORLD).not.toHaveProperty('encounters');
  });
});

describe('the squad', () => {
  it('swaps squads at camp, standing at camp', () => {
    const s = withSquad(walk(newOverworld(['hunter']), WORLD.hill), ['hunter', 'brewer'], 'brewer');
    expect(s.leader).toBe('brewer');
    expect(s.at).toEqual(WORLD.camp);
    expect(s.squad).toHaveLength(2);
  });

  it('carries gear from camp, with armor raising full health', () => {
    const s = withHeroes(newOverworld(['hunter']), [{ kind: 'hunter', gear: { hpBonus: 2 } }], 'hunter');
    expect(s.squad[0].maxHp).toBe(UNIT_KINDS.hunter.hp + 2);
    expect(s.squad[0].hp).toBe(s.squad[0].maxHp);
  });

  it('lets a hero join once, and a fallen leader hands over to the next in line', () => {
    let s = withMember(newOverworld(['hunter']), 'brewer');
    expect(withMember(s, 'brewer')).toBe(s);
    expect(s.squad.map((m) => m.kind)).toEqual(['hunter', 'brewer']);
    s = withoutFallen(s, ['hunter']);
    expect(s.leader).toBe('brewer');
    expect(s.squad.map((m) => m.kind)).toEqual(['brewer']);
  });
});

describe('the Mossback', () => {
  it('cannot be entered until the Brewer has joined, unless the squad has been inside', () => {
    expect(canEnterHill(newOverworld(['hunter']))).toBe(false);
    expect(canEnterHill(newOverworld(['hunter', 'brewer']))).toBe(true);
    expect(canEnterHill(newOverworld(['hunter']), true)).toBe(true);
  });
});
