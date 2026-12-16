import { describe, expect, it } from 'vitest';
import { cellAt } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { autoPlanHeroes } from '../src/fight/autoplay';
import { addAction } from '../src/fight/plan';
import { resolveRound } from '../src/fight/resolve';
import { UNIT_KINDS } from '../src/fight/rules';
import type { FightState } from '../src/fight/state';
import { hexDistance, hexEquals, hexKey, neighbors } from '../src/hex/hex';
import { OVERWORLD, WORLD, buildWorld } from '../src/overworld/map';
import {
  applyFight,
  canEnterHill,
  encounterAt,
  findPath,
  isExplored,
  newOverworld,
  returnToCamp,
  partyToken,
  startEncounter,
  stepTo,
  trackHexes,
  withSquad,
  type OverworldState,
} from '../src/overworld/world';

/** Walks the leader along a path the way the screen does, step by step. */
function walk(s: OverworldState, to: { q: number; r: number }): OverworldState {
  const path = findPath(s, to);
  expect(path).not.toBeNull();
  for (const h of path!) s = stepTo(s, h);
  return s;
}

function playOut(s: FightState): FightState {
  for (let i = 0; i < 25 && s.phase === 'plan'; i++) {
    autoPlanHeroes(s);
    s = resolveRound(s).state;
  }
  return s;
}

describe('the overworld map', () => {
  it('is about 60 hexes with camp, garden, forest edge and hill', () => {
    expect(WORLD.board.cells).toHaveLength(63);
    expect(WORLD.pois.map((p) => p.id).sort()).toEqual(['camp', 'forestEdge', 'garden', 'hill']);
    for (const p of WORLD.pois) expect(cellAt(WORLD.board, p.hex)).toBeDefined();
  });

  it('puts beasts of the two outdoor kinds on open ground', () => {
    expect(WORLD.encounters.length).toBeGreaterThanOrEqual(3);
    for (const e of WORLD.encounters) {
      expect(cellAt(WORLD.board, e.hex)).toBeDefined();
      expect(TERRAIN[cellAt(WORLD.board, e.hex)!.terrain].blocksMove).toBe(false);
      for (const f of e.foes) expect(['boar', 'deer']).toContain(f);
    }
    expect(new Set(WORLD.encounters.map((e) => e.id)).size).toBe(WORLD.encounters.length);
  });

  it('rejects a layout of the wrong size', () => {
    expect(() => buildWorld(['...'])).toThrow();
  });

  it('is connected: every walkable hex can be reached from camp', () => {
    const open = WORLD.board.cells.filter((c) => !TERRAIN[c.terrain].blocksMove).map((c) => c.hex);
    const seen = new Set([hexKey(WORLD.camp)]);
    const queue = [WORLD.camp];
    for (let i = 0; i < queue.length; i++)
      for (const n of neighbors(queue[i])) {
        const c = cellAt(WORLD.board, n);
        if (c && !TERRAIN[c.terrain].blocksMove && !seen.has(hexKey(n))) {
          seen.add(hexKey(n));
          queue.push(n);
        }
      }
    expect(open.every((h) => seen.has(hexKey(h)))).toBe(true);
  });
});

describe('fog', () => {
  it('lifts by the squad sight range and stays lifted', () => {
    let s = newOverworld(['hunter']);
    expect(isExplored(s, WORLD.camp)).toBe(true);
    for (const e of s.explored) expect(hexDistance(WORLD.camp, { q: Number(e.split(',')[0]), r: Number(e.split(',')[1]) })).toBeLessThanOrEqual(UNIT_KINDS.hunter.sight);
    const before = s.explored.length;
    expect(isExplored(s, WORLD.hill)).toBe(false);
    const boar = encounterAt(s, WORLD.encounters.find((e) => e.id === 'boar-camp')!.hex)!;
    s = walk(s, { q: boar.hex.q, r: boar.hex.r + 1 });
    expect(s.explored.length).toBeGreaterThan(before);
    const kept = new Set(s.explored);
    s = returnToCamp(s);
    for (const k of kept) expect(s.explored).toContain(k);
  });

  it('reaches farther with a Spotter in the squad, whoever leads', () => {
    const alone = newOverworld(['hunter', 'brewer'], 'hunter');
    const hunterLeads = newOverworld(['hunter', 'spotter'], 'hunter');
    const spotterLeads = newOverworld(['hunter', 'spotter'], 'spotter');
    expect(hunterLeads.explored.length).toBeGreaterThan(alone.explored.length);
    expect(spotterLeads.explored.length).toBe(hunterLeads.explored.length);
  });

  it('shows tracks of beasts just past the fog when a Hunter is in the squad, whoever leads', () => {
    const h = newOverworld(['hunter']);
    const deer = WORLD.encounters.find((e) => e.id === 'deer-edge')!;
    const hill = WORLD.encounters.find((e) => e.id === 'boar-hill')!;
    expect(isExplored(h, deer.hex)).toBe(false);
    expect(trackHexes(h)).toEqual([deer.hex]);
    expect(trackHexes(h)).not.toContainEqual(hill.hex);
    expect(trackHexes(newOverworld(['hunter', 'brewer'], 'brewer'))).toEqual([deer.hex]);
    expect(trackHexes(newOverworld(['brewer']))).toEqual([]);
    // Once the deer is seen its tracks go away.
    const closer = walk(h, { q: -1, r: 1 });
    expect(isExplored(closer, deer.hex)).toBe(true);
    expect(trackHexes(closer)).toEqual([]);
  });
});

describe('walking', () => {
  it('finds the shortest path over seen ground and not into fog', () => {
    const s = newOverworld(['hunter']);
    const meadow = { q: -2, r: 3 };
    const path = findPath(s, meadow);
    expect(path).toEqual([meadow]);
    expect(findPath(s, WORLD.hill)).toBeNull();
    expect(findPath(s, s.at)).toBeNull();
  });

  it('never routes through a boulder or a pool', () => {
    const s = newOverworld(['hunter', 'spotter'], 'spotter');
    for (const c of WORLD.board.cells) {
      if (!isExplored(s, c.hex)) continue;
      const path = findPath(s, c.hex);
      if (!path) continue;
      let prev = s.at;
      for (const h of path) {
        expect(hexDistance(prev, h)).toBe(1);
        expect(TERRAIN[cellAt(WORLD.board, h)!.terrain].blocksMove).toBe(false);
        prev = h;
      }
    }
  });

  it('goes round a beast but walks into it when it is the target', () => {
    let s = newOverworld(['hunter']);
    const boar = WORLD.encounters.find((e) => e.id === 'boar-camp')!;
    expect(findPath(s, boar.hex)!.at(-1)).toEqual(boar.hex);
    const beyond = { q: boar.hex.q, r: boar.hex.r - 1 };
    const around = findPath(s, beyond);
    expect(around).not.toBeNull();
    expect(around!.some((h) => hexEquals(h, boar.hex))).toBe(false);
    // A beaten beast is just ground.
    s = { ...s, defeated: [boar.id] };
    expect(encounterAt(s, boar.hex)).toBeUndefined();
  });

  it('moves the whole squad as one token on one hex, the leader shown first', () => {
    let s = newOverworld(['hunter', 'brewer', 'spotter'], 'brewer');
    expect(partyToken(s)).toEqual({ hex: WORLD.camp, kinds: ['brewer', 'hunter', 'spotter'] });
    const a = { q: -2, r: 3 };
    const b = { q: -1, r: 2 };
    s = stepTo(stepTo(s, a), b);
    expect(partyToken(s).hex).toEqual(b);
    expect(s).not.toHaveProperty('trail');
  });
});

describe('the Mossback hill', () => {
  it('cannot be entered until the Brewer has joined', () => {
    expect(canEnterHill(newOverworld(['hunter']))).toBe(false);
    expect(canEnterHill(newOverworld(['hunter', 'brewer']))).toBe(true);
  });

  it('can be reached from camp once the beasts are beaten', () => {
    let s = newOverworld(['hunter']);
    s = { ...s, defeated: WORLD.encounters.map((e) => e.id), explored: WORLD.board.cells.map((c) => hexKey(c.hex)) };
    const path = findPath(s, WORLD.hill);
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThan(5);
  });
});

describe('fights from the map', () => {
  const boar = WORLD.encounters.find((e) => e.id === 'boar-camp')!;

  it('starts a battle-room fight with the squad as it stands, wounds included', () => {
    let s = newOverworld(['hunter', 'brewer']);
    s = { ...s, squad: s.squad.map((m) => (m.kind === 'hunter' ? { ...m, hp: 5 } : m)) };
    const f = startEncounter(s, boar, 3);
    expect(f.units.find((u) => u.id === 'hunter')!.hp).toBe(5);
    expect(f.units.find((u) => u.id === 'brewer')!.hp).toBe(UNIT_KINDS.brewer.hp);
    expect(f.units.filter((u) => u.side === 'foe').map((u) => u.kind)).toEqual(['boar']);
    // The first boar's room always has mud and no fog.
    expect(f.fog).toBe(false);
    expect(f.board.cells.some((c) => c.terrain === 'mud')).toBe(true);
  });

  it('a won fight clears the beast, carries the wounds and walks the squad into its hex', () => {
    let s = newOverworld(['hunter']);
    s = walk(s, { q: boar.hex.q, r: boar.hex.r + 1 });
    const done = playOut(startEncounter(s, boar, 1));
    expect(done.phase).toBe('won');
    const r = applyFight(s, boar, done);
    expect(r.outcome).toBe('won');
    expect(r.state.defeated).toContain(boar.id);
    expect(r.state.at).toEqual(boar.hex);
    expect(r.state.squad[0].hp).toBe(done.units.find((u) => u.id === 'hunter')!.hp);
  });

  it('the Hunter can walk out, fight a boar and walk home', () => {
    let s = newOverworld(['hunter']);
    const next = { q: boar.hex.q, r: boar.hex.r + 1 };
    s = walk(s, next);
    const done = playOut(startEncounter(s, boar, 7));
    expect(done.phase).toBe('won');
    s = applyFight(s, boar, done).state;
    s = walk(s, WORLD.camp);
    expect(hexEquals(s.at, WORLD.camp)).toBe(true);
    s = returnToCamp(s);
    expect(s.squad[0].hp).toBe(UNIT_KINDS.hunter.hp);
  });

  it('a retreat sends the squad to camp, healed, and the beast stays', () => {
    let s = newOverworld(['hunter']);
    s = walk(s, { q: boar.hex.q, r: boar.hex.r + 1 });
    const f = startEncounter(s, boar, 1);
    f.units.find((u) => u.id === 'hunter')!.hp = 4;
    f.phase = 'retreated';
    const r = applyFight(s, boar, f);
    expect(r.outcome).toBe('retreated');
    expect(r.state.at).toEqual(WORLD.camp);
    expect(r.state.defeated).toEqual([]);
    expect(r.state.squad[0].hp).toBe(UNIT_KINDS.hunter.hp);
  });

  it('a lost fight ends the run, and a fallen hero is out of the squad for good', () => {
    const s = newOverworld(['hunter', 'brewer']);
    const f = startEncounter(s, boar, 1);
    f.units.find((u) => u.id === 'hunter')!.alive = false;
    f.units.find((u) => u.id === 'hunter')!.hp = 0;
    f.phase = 'plan';
    const half = applyFight(s, boar, f);
    expect(half.outcome).toBe('draw');
    expect(half.state.squad.map((m) => m.kind)).toEqual(['brewer']);
    expect(half.state.leader).toBe('brewer');
    for (const u of f.units) if (u.side === 'hero') u.alive = false;
    f.phase = 'lost';
    const end = applyFight(s, boar, f);
    expect(end.outcome).toBe('lost');
    expect(end.state.squad).toEqual([]);
  });

  it('a called-off fight leaves the squad where it stood and the beast waiting', () => {
    let s = newOverworld(['hunter']);
    s = walk(s, { q: boar.hex.q, r: boar.hex.r + 1 });
    const f = startEncounter(s, boar, 1);
    f.phase = 'draw';
    const r = applyFight(s, boar, f);
    expect(r.state.at).toEqual(s.at);
    expect(r.state.defeated).toEqual([]);
  });

  it('a Hunter who just stands and shoots (Aimed, then Quick, every round) still beats the first two beasts', () => {
    for (const id of ['boar-camp', 'deer-edge']) {
      const e = WORLD.encounters.find((x) => x.id === id)!;
      for (const seed of [1, 2, 3]) {
        let s = startEncounter(newOverworld(['hunter']), e, seed);
        for (let i = 0; i < 6 && s.phase === 'plan'; i++) {
          const h = s.units.find((u) => u.id === 'hunter')!;
          addAction(s, h, { type: 'aimed', target: e.foes[0] });
          addAction(s, h, { type: 'quick', target: e.foes[0] });
          s = resolveRound(s).state;
        }
        expect(s.phase).toBe('won');
      }
    }
  });

  it('a straight-shooting computer planner beats every boar alone and every beast with the Brewer along', () => {
    const wins = (kinds: Parameters<typeof newOverworld>[0], e: (typeof WORLD.encounters)[number]) =>
      [1, 2, 3, 4, 5].filter((seed) => playOut(startEncounter(newOverworld(kinds), e, seed)).phase === 'won').length;
    for (const e of WORLD.encounters) {
      if (e.foes.every((f) => f === 'boar')) expect(wins(['hunter'], e)).toBeGreaterThanOrEqual(4);
      expect(wins(['hunter', 'brewer'], e)).toBeGreaterThanOrEqual(4);
    }
  });

  it('swaps squads at camp without losing fog or beaten beasts', () => {
    const base = { ...newOverworld(['hunter']), defeated: ['boar-camp'] };
    const s = withSquad(base, ['hunter', 'brewer'], 'brewer');
    expect(s.leader).toBe('brewer');
    expect(s.defeated).toEqual(['boar-camp']);
    expect(s.squad).toHaveLength(2);
    expect(OVERWORLD.cols * OVERWORLD.rows).toBe(63);
  });
});
