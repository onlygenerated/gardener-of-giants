import { describe, expect, it } from 'vitest';
import { cellAt } from '../src/board/board';
import { TERRAIN, type TerrainId } from '../src/board/terrain';
import { foePlaces, walkable } from '../src/corpse/corpse';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { UNIT_KINDS, type KindId } from '../src/fight/rules';
import { hexDistance, hexKey, neighbors } from '../src/hex/hex';
import { checkRecipes, drawGrids, generateCorpse, walkFrom, type GenMap } from '../src/gen/generate';
import { GEN, MOSSBACK_RECIPES, type RoomRecipe } from '../src/gen/recipes';

// Side track G1: the generator turns a seed and room recipes into a corpse map shaped like MOSSBACK_MAP.

const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 3);
const maps = SEEDS.map((s) => generateCorpse(s));
const recipe = (id: string) => MOSSBACK_RECIPES.find((r) => r.id === id)!;
const groundOf = (map: GenMap, key: string) => map.board.byKey.get(key)!.terrain;
const heart = (map: GenMap) => map.chambers.find((c) => c.fight?.foes.includes('orchid'))!;

describe('generated maps: seeds', () => {
  it('gives the same map for the same seed', () => {
    for (const s of [1, 42, 2026]) {
      const a = generateCorpse(s);
      const b = generateCorpse(s);
      expect(drawGrids(b)).toEqual(drawGrids(a));
      expect(b.chambers.map((c) => [c.id, c.feature, c.fight?.foes])).toEqual(a.chambers.map((c) => [c.id, c.feature, c.fight?.foes]));
      expect(b.finds.map((f) => [f.id, f.at])).toEqual(a.finds.map((f) => [f.id, f.at]));
      expect(b.mouth).toEqual(a.mouth);
    }
  });

  it('gives different maps for different seeds', () => {
    const drawn = new Set(maps.map((m) => drawGrids(m).ground.join('\n')));
    expect(drawn.size).toBe(maps.length);
  });

  it('fits every seed in a few tries', () => {
    for (const m of maps) expect(m.tries).toBeLessThanOrEqual(GEN.maxTries / 4);
  });
});

describe('generated maps: shape', () => {
  it('is shaped like the hand-made Mossback: the same chambers, finds and a mouth on the bottom row', () => {
    for (const m of maps) {
      expect(m.board.cells.length).toBe(GEN.cols * GEN.rows);
      expect(m.chambers.map((c) => c.id)).toEqual(MOSSBACK_MAP.chambers.map((c) => c.id));
      expect(m.chambers.map((c) => [c.name, c.type, c.zone])).toEqual(MOSSBACK_MAP.chambers.map((c) => [c.name, c.type, c.zone]));
      expect(m.finds.map((f) => f.id).sort()).toEqual(MOSSBACK_MAP.finds.map((f) => f.id).sort());
      const entry = m.chambers.find((c) => c.type === 'entry')!;
      expect(m.mouth).toEqual(entry.at);
      expect(entry.feature![1]).toBe(GEN.rows - 1);
      for (const c of m.chambers) {
        for (const h of c.hexes) expect(m.chamberOf.get(hexKey(h))).toBe(c.id);
        if (c.at) expect(walkable(c.at, m)).toBe(true);
        expect(!!c.at).toBe(!!recipe(c.id).feature);
      }
      for (const f of m.finds) {
        expect(f.chamber).toBe(MOSSBACK_MAP.finds.find((x) => x.id === f.id)!.chamber);
        expect(m.chamberOf.get(hexKey(f.hex))).toBe(f.chamber);
        expect(walkable(f.hex, m)).toBe(true);
      }
    }
  });

  it('makes rooms about twice the size of the hand-made ones', () => {
    // G1 made rooms twice the first hand-made ones. Bigger maps and sight doubled both again (Phil, Dec 17), so they stay
    // about twice the redrawn hand-made map.
    const handMade = MOSSBACK_MAP.chambers.reduce((n, c) => n + c.hexes.length, 0);
    const average = maps.reduce((n, m) => n + m.chambers.reduce((k, c) => k + c.hexes.length, 0), 0) / maps.length;
    expect(average / handMade).toBeGreaterThan(1.6);
    expect(average / handMade).toBeLessThan(2.3);
  });
});

describe('generated maps: connections', () => {
  it('connects the mouth to the orchid spot, every feature, every find and every open hex', () => {
    for (const m of maps) {
      const reach = walkFrom(m.mouth, m.board);
      expect(reach.has(hexKey(heart(m).at!))).toBe(true);
      for (const c of m.chambers) if (c.at) expect(reach.has(hexKey(c.at))).toBe(true);
      for (const f of m.finds) expect(reach.has(hexKey(f.hex))).toBe(true);
      const open = m.board.cells.filter((c) => !TERRAIN[c.terrain].blocksMove);
      expect(reach.size).toBe(open.length);
    }
  });

  it('keeps doorways one hex wide: rooms never touch, and each doorway is a lone hex between two rooms', () => {
    for (const m of maps) {
      const doors = new Set(m.doors.map(hexKey));
      expect(m.doors.length).toBe(m.chambers.length - 1);
      for (const cell of m.board.cells) {
        const k = hexKey(cell.hex);
        const room = m.chamberOf.get(k);
        if (room) {
          // A room hex touches only its own room, walls and doorways.
          for (const n of neighbors(cell.hex)) {
            const other = m.chamberOf.get(hexKey(n));
            if (other) expect(other).toBe(room);
          }
        } else if (!TERRAIN[cell.terrain].blocksMove) {
          // Open ground outside the rooms is a doorway: it touches exactly two rooms and no other doorway.
          expect(doors.has(k)).toBe(true);
        }
      }
      for (const d of m.doors) {
        const rooms = new Set(neighbors(d).map((n) => m.chamberOf.get(hexKey(n))).filter(Boolean));
        expect(rooms.size).toBe(2);
        expect(neighbors(d).some((n) => doors.has(hexKey(n)))).toBe(false);
        expect(walkable(d, m)).toBe(true);
      }
    }
  });

  it('keeps a tunnel one hex wide', () => {
    for (const m of maps) {
      const tunnel = m.chambers.find((c) => recipe(c.id).shape === 'tunnel')!;
      const mine = new Set(tunnel.hexes.map(hexKey));
      for (const h of tunnel.hexes) expect(neighbors(h).filter((n) => mine.has(hexKey(n))).length).toBeLessThanOrEqual(2);
    }
  });
});

describe('generated maps: recipes hold', () => {
  it("keeps each room's size, ground and walls to its recipe", () => {
    for (const m of maps) {
      for (const c of m.chambers) {
        const r = recipe(c.id);
        expect(c.hexes.length).toBeGreaterThanOrEqual(r.size[0]);
        expect(c.hexes.length).toBeLessThanOrEqual(r.size[1]);
        const allowed = new Set<TerrainId>([r.floor, ...(Object.keys(r.ground) as TerrainId[]), ...(Object.keys(r.atLeast ?? {}) as TerrainId[]), ...(r.around ?? []).map((a) => a.terrain)]);
        const ground = c.hexes.map((h) => groundOf(m, hexKey(h)));
        for (const t of ground) expect(allowed.has(t)).toBe(true);
        for (const [t, n] of Object.entries(r.atLeast ?? {})) expect(ground.filter((g) => g === t).length).toBeGreaterThanOrEqual(n!);
        for (const a of r.around ?? []) expect(c.hexes.filter((h) => hexDistance(h, c.at!) <= a.reach && groundOf(m, hexKey(h)) === a.terrain).length).toBeGreaterThanOrEqual(a.count);
        // The walls right round a room are its own wall, or another room's where two rooms come close.
        const walls = new Set(MOSSBACK_RECIPES.map((x) => x.wall));
        for (const h of c.hexes) for (const n of neighbors(h)) {
          const cell = cellAt(m.board, n);
          if (cell && !m.chamberOf.has(hexKey(n)) && !m.doors.some((d) => hexKey(d) === hexKey(n))) expect(walls.has(cell.terrain)).toBe(true);
        }
      }
    }
  });

  it('rolls creatures inside each recipe\'s limits', () => {
    for (const m of maps) {
      for (const c of m.chambers) {
        const r = recipe(c.id);
        if (!r.foes) {
          expect(c.fight).toBeUndefined();
          continue;
        }
        const foes = c.fight!.foes;
        for (const f of r.foes) {
          const n = foes.filter((k) => k === f.kind).length;
          expect(n).toBeGreaterThanOrEqual(f.count[0]);
          expect(n).toBeLessThanOrEqual(f.count[1]);
        }
        for (const k of foes) expect(r.foes.some((f) => f.kind === k)).toBe(true);
      }
    }
  });

  it('gives each creature the ground it needs: the lynx lies in moss and the feeding roots grip roots', () => {
    for (const m of maps) {
      for (const c of m.chambers.filter((x) => x.fight)) {
        const roster: { kind: KindId }[] = c.fight!.foes.flatMap((k) => (k === 'orchid' ? [{ kind: k }, { kind: 'feedRoot' as KindId }, { kind: 'feedRoot' as KindId }, { kind: 'feedRoot' as KindId }] : [{ kind: k }]));
        const places = foePlaces(c, roster, [], undefined, m);
        roster.forEach((r, i) => {
          const t = cellAt(m.board, places[i])!.terrain;
          expect(m.chamberOf.get(hexKey(places[i]))).toBe(c.id);
          if (UNIT_KINDS[r.kind].hides) expect(TERRAIN[t].hides).toBe(true);
          if (UNIT_KINDS[r.kind].partOf) expect(t).toBe('roots');
        });
      }
    }
  });
});

describe('generated maps: the orchid spot', () => {
  it('always lies deep', () => {
    for (const m of maps) {
      const walk = walkFrom(m.mouth, m.board);
      const longest = Math.max(...walk.values());
      expect(walk.get(hexKey(heart(m).at!))!).toBeGreaterThanOrEqual(GEN.deep * longest);
      const deepest = Math.max(...Object.entries(m.depth).filter(([id]) => id !== 'k').map(([, d]) => d));
      expect(m.depth[heart(m).id]).toBe(deepest);
    }
  });

  it('moves between seeds', () => {
    const spots = new Set(maps.map((m) => hexKey(heart(m).at!)));
    expect(spots.size).toBeGreaterThanOrEqual(maps.length * 0.75);
  });
});

describe('generated maps: recipe lists', () => {
  it('lays out a short list of recipes too', () => {
    const short: RoomRecipe[] = [recipe('a'), { ...recipe('b'), from: 'a' }, { ...recipe('j'), from: 'b' }];
    for (const s of [1, 2, 3]) {
      const m = generateCorpse(s, short);
      expect(m.chambers.map((c) => c.id)).toEqual(['a', 'b', 'j']);
      expect(walkFrom(m.mouth, m.board).has(hexKey(heart(m).at!))).toBe(true);
    }
  });

  it('turns down a list it cannot lay out', () => {
    expect(() => checkRecipes([recipe('b')])).toThrow(/mouth/);
    expect(() => checkRecipes([recipe('a'), { ...recipe('d'), from: 'b' }])).toThrow(/hangs off/);
    expect(() => checkRecipes([recipe('a'), recipe('a')])).toThrow(/twice/);
    expect(() => checkRecipes([recipe('a'), { ...recipe('b'), feature: undefined }])).toThrow(/feature/);
  });
});
