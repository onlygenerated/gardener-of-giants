import { describe, expect, it } from 'vitest';
import { cellAt } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { autoPlanHeroes } from '../src/fight/autoplay';
import { addAction, legalMoves } from '../src/fight/plan';
import { resolveRound } from '../src/fight/resolve';
import { LIVING } from '../src/fight/rules';
import { squadVision, unitSpotted } from '../src/fight/sight';
import { canRetreatFrom, unitById, type FightState } from '../src/fight/state';
import { autoTurn, startTurns } from '../src/fight/turns';
import { hexDistance, hexKey, hexesInRange, neighbors } from '../src/hex/hex';
import { WORLD } from '../src/overworld/map';
import { ROOM, ROOM_MODIFIERS, newRoomFight, roomFor, roomSlots, type RoomModifier } from '../src/overworld/room';
import { encounterRoom, newOverworld, startEncounter } from '../src/overworld/world';

// Overland battle rooms (milestone 15): a beast's fight is built from its tile's terrain and one modifier.

const boar = { heroes: ['hunter' as const, 'brewer' as const], foes: ['boar' as const] };
const terrains = (s: FightState) => s.board.cells.map((c) => c.terrain);

function playRounds(s: FightState): FightState {
  for (let i = 0; i < 25 && s.phase === 'plan'; i++) {
    autoPlanHeroes(s);
    s = resolveRound(s).state;
  }
  return s;
}

describe('building a room', () => {
  it('is the same room for the same seed, so a fight started again from a save is the same', () => {
    for (const seed of [1, 2, 3, 40]) {
      const a = newRoomFight(boar, roomFor('moss', seed), seed);
      const b = newRoomFight(boar, roomFor('moss', seed), seed);
      expect(a.board.cells).toEqual(b.board.cells);
      expect(a.units).toEqual(b.units);
    }
  });

  it('rolls every modifier in the starting set, one per room', () => {
    const rolled = new Set(Array.from({ length: 30 }, (_, i) => roomFor('meadow', i + 1).modifier));
    expect([...rolled].sort()).toEqual([...ROOM.modifiers].sort());
    expect(Object.keys(ROOM_MODIFIERS).sort()).toEqual([...ROOM.modifiers].sort());
  });

  it('takes the room size from the setting, and a beast can ask for its own', () => {
    expect(newRoomFight(boar, roomFor('meadow', 1), 1).board.cells).toHaveLength(37);
    const big = newRoomFight(boar, roomFor('meadow', 1, { radius: 4 }), 1);
    expect(big.board.cells).toHaveLength(61);
    expect(roomSlots(4, 2).heroes.every((h) => h.r === 4)).toBe(true);
    expect(roomSlots(4, 1).foes[0].r).toBe(-3);
  });

  it('dresses the room in the ground of the beast tile', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const mud = (tile: 'meadow' | 'fern' | 'moss') => terrains(newRoomFight(boar, roomFor(tile, seed, { modifier: 'mud' }), seed));
      expect(mud('fern').filter((t) => t === 'fern').length).toBeGreaterThan(mud('meadow').filter((t) => t === 'fern').length);
      expect(mud('moss')).toContain('moss');
      expect(mud('meadow')).not.toContain('moss');
    }
  });

  it('puts heroes on the south edge and the beast across the north, never boxed in by a boulder, with every open hex reachable', () => {
    for (let seed = 1; seed <= 40; seed++)
      for (const tile of ['meadow', 'fern', 'moss'] as const) {
        const s = newRoomFight(boar, roomFor(tile, seed), seed);
        const heroes = s.units.filter((u) => u.side === 'hero');
        const foe = s.units.find((u) => u.side === 'foe')!;
        for (const h of heroes) expect(h.hex.r).toBeGreaterThan(0);
        expect(foe.hex.r).toBeLessThan(0);
        for (const u of s.units) for (const h of hexesInRange(u.hex, 1)) expect(cellAt(s.board, h)?.terrain).not.toBe('stone');
        const open = s.board.cells.filter((c) => !TERRAIN[c.terrain].blocksMove);
        const seen = new Set([hexKey(heroes[0].hex)]);
        const queue = [heroes[0].hex];
        for (let i = 0; i < queue.length; i++)
          for (const n of neighbors(queue[i])) {
            const c = cellAt(s.board, n);
            if (c && !TERRAIN[c.terrain].blocksMove && !seen.has(hexKey(n))) {
              seen.add(hexKey(n));
              queue.push(n);
            }
          }
        expect(seen.size).toBe(open.length);
      }
  });

  it('retreats from the rim, as on the old open field', () => {
    const s = newRoomFight(boar, roomFor('meadow', 1), 1);
    expect(canRetreatFrom(s, unitById(s, 'brewer')!.hex)).toBe(true);
    expect(canRetreatFrom(s, { q: 0, r: 0 })).toBe(false);
  });
});

describe('the modifiers', () => {
  const room = (modifier: RoomModifier, seed = 1) => newRoomFight(boar, roomFor('meadow', seed, { modifier }), seed);

  it('fog: nobody on the squad sees farther than the fog allows, so the beast starts unseen', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = room('fog', seed);
      expect(s.fog).toBe(true);
      expect(s.sightCap).toBe(ROOM.fogSight);
      const heroes = s.units.filter((u) => u.side === 'hero');
      for (const k of squadVision(s)) {
        const [q, r] = k.split(',').map(Number);
        expect(Math.min(...heroes.map((h) => hexDistance(h.hex, { q, r })))).toBeLessThanOrEqual(ROOM.fogSight);
      }
      expect(unitSpotted(s, s.units.find((u) => u.side === 'foe')!)).toBe(false);
      // Without fog the field is open and the beast is seen.
      const clear = room('grass', seed);
      expect(clear.fog).toBe(false);
      expect(unitSpotted(clear, clear.units.find((u) => u.side === 'foe')!)).toBe(true);
    }
  });

  it('mud: patches across the middle rows, and stepping in costs extra ticks', () => {
    const s = room('mud');
    const mud = s.board.cells.filter((c) => c.terrain === 'mud');
    expect(mud.length).toBeGreaterThan(2);
    for (const c of mud) expect(Math.abs(c.hex.r)).toBeLessThanOrEqual(2);
    expect(TERRAIN.mud.drag).toBe(LIVING.mudDrag);
    // A hero who walks into mud pays for it.
    const hero = s.units.find((u) => u.side === 'hero')!;
    const other = s.units.filter((u) => u !== hero).map((u) => hexKey(u.hex));
    const ok = (h: { q: number; r: number }) => {
      const c = cellAt(s.board, h);
      return !!c && c.terrain !== 'mud' && !TERRAIN[c.terrain].blocksMove && !other.includes(hexKey(h));
    };
    const edge = mud.flatMap((c) => neighbors(c.hex)).find(ok)!;
    expect(edge).toBeDefined();
    hero.hex = { ...edge };
    const into = legalMoves(s, hero, 'step').find((m) => cellAt(s.board, m.to)?.terrain === 'mud');
    expect(into).toBeDefined();
    expect(into!.drag).toBe(LIVING.mudDrag);
  });

  it('high grass: patches that give cover from shots fired from afar', () => {
    const s = room('grass');
    expect(terrains(s)).toContain('grass');
    expect(TERRAIN.grass.cover).toBe(true);
    expect(TERRAIN.grass.blocksMove).toBe(false);
    expect(TERRAIN.grass.blocksSight).toBe(false);
  });
});

describe('fights from the map', () => {
  it('builds the beast fight from its tile and the seed; the first boar always fights in mud', () => {
    const camp = WORLD.encounters.find((e) => e.id === 'boar-camp')!;
    const deer = WORLD.encounters.find((e) => e.id === 'deer-edge')!;
    const hill = WORLD.encounters.find((e) => e.id === 'boar-hill')!;
    for (let seed = 1; seed <= 10; seed++) expect(encounterRoom(camp, seed).modifier).toBe('mud');
    expect(encounterRoom(deer, 1).tile).toBe('fern');
    expect(encounterRoom(hill, 1).tile).toBe('moss');
    const s = newOverworld(['hunter', 'brewer']);
    expect(startEncounter(s, deer, 5).board.cells).toEqual(startEncounter(s, deer, 5).board.cells);
  });

  it('plays in either battle system: rounds or turn order', () => {
    const hill = WORLD.encounters.find((e) => e.id === 'boar-hill')!;
    const squad = newOverworld(['hunter', 'brewer']);
    let wonRounds = 0;
    let wonTurns = 0;
    for (let seed = 1; seed <= 10; seed++) {
      if (playRounds(startEncounter(squad, hill, seed)).phase === 'won') wonRounds++;
      let t = startTurns(startEncounter(squad, hill, seed));
      for (let i = 0; i < 600 && t.phase === 'plan'; i++) t = autoTurn(t).state;
      if (t.phase === 'won') wonTurns++;
    }
    expect(wonRounds).toBeGreaterThanOrEqual(9);
    expect(wonTurns).toBeGreaterThanOrEqual(9);
  });

  it('a Hunter can shoot through high grass, at half damage from afar', () => {
    const s = newRoomFight({ heroes: ['hunter'], foes: ['boar'] }, roomFor('meadow', 1, { modifier: 'grass' }), 1);
    const foe = s.units.find((u) => u.side === 'foe')!;
    const grass = s.board.cells.find((c) => c.terrain === 'grass' && hexDistance(c.hex, unitById(s, 'hunter')!.hex) > 1)!;
    foe.hex = { ...grass.hex };
    foe.plan = [];
    addAction(s, unitById(s, 'hunter')!, { type: 'quick', target: foe.id });
    const { frames } = resolveRound(s);
    const shot = frames.flatMap((f) => f.shots).find((x) => x.by === 'hunter');
    expect(shot?.hit).toBeTruthy();
    expect(shot!.cover).toBe(true);
  });
});
