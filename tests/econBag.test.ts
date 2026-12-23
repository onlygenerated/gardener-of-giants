import { describe, expect, it } from 'vitest';
import { withTerrain } from '../src/board/board';
import { barTargets, playTurn } from '../src/corpse/dungeon';
import { ECON } from '../src/econ/data';
import { atBase, bagRoom, homeField, inBag, makeGood, newEcon, packGood, route, step, type Econ } from '../src/econ/economy';
import { enter, goOn, mapOf } from '../src/econ/inside';
import { GOODS, START_PEOPLE, type Person } from '../src/econ/people';
import { nearOf, worldOf } from '../src/econ/world';
import { vinesFrom } from '../src/fight/resolve';
import { ACTIONS, BURN, SLOWED, SPEEDS, UNIT_KINDS, type ActionId, type KindId } from '../src/fight/rules';
import { terrainAt, unitById, type FightState } from '../src/fight/state';
import { newArena } from '../src/fight/testFight';
import { startTurns, takeTurn } from '../src/fight/turns';
import type { Hex } from '../src/hex/hex';

// What the squad's bag holds and what the forge's flail does (economy sandbox): salves heal, burr bombs slow, torches burn.

/** The Brewer at the middle of a bare board, with these foes. */
function fight(foes: { kind: KindId; at: Hex }[], kit: ActionId[], vines: Hex[] = []): FightState {
  const s = startTurns(newArena({ heroes: ['brewer'], foes: foes.map((f) => f.kind) }));
  let board = s.board;
  for (const c of s.board.cells) board = withTerrain(board, c.hex, 'meadow');
  for (const h of vines) board = withTerrain(board, h, 'vines');
  const units = s.units.filter((u) => u.side === 'hero' || foes.some((f) => f.kind === u.kind)).map((u) => {
    if (u.side === 'hero') return { ...u, hex: { q: 0, r: 0 }, kit, stock: { burrBomb: 1, torch: 1, salve: 1 }, firstStrike: 0 };
    return { ...u, hex: foes.find((f) => f.kind === u.kind)!.at, hp: 30, maxHp: 30, armor: 0 };
  });
  return { ...s, board, units };
}
const E2 = { q: 2, r: 0 };

describe('the bag in a fight', () => {
  it('slows whoever a burr bomb hits: a turn takes twice as long, for three rounds', () => {
    const s = fight([{ kind: 'boar', at: E2 }], ['burrBomb']);
    const { state, frames } = takeTurn(s, { type: 'burrBomb', at: E2 });
    const boar = unitById(state, 'boar')!;
    expect(boar.hp).toBe(30 - ACTIONS.burrBomb.damage!);
    expect(boar.slowed).toBe(ACTIONS.burrBomb.slows);
    expect(frames[0].slowed).toEqual(['boar']);
    expect(unitById(state, 'brewer')!.stock.burrBomb).toBe(0);
    const gore = { type: 'gore', target: 'brewer' } as const;
    expect(takeTurn(state, gore).cost).toBe(SPEEDS.normal * SLOWED);
    expect(takeTurn({ ...state, units: state.units.map((u) => ({ ...u, slowed: 0 })) }, gore).cost).toBe(SPEEDS.normal);
    let on = state;
    for (let n = 0; n < 60 && unitById(on, 'boar')!.slowed; n++) on = takeTurn(on, { type: 'wait' }).state;
    expect(on.round).toBe(1 + ACTIONS.burrBomb.slows!);
  });

  it('burns a whole curtain of vines away, and what stands in it', () => {
    const curtain = [E2, { q: 2, r: 1 }, { q: 3, r: 0 }];
    const apart = { q: -2, r: 0 };
    const s = fight([{ kind: 'boar', at: { q: 3, r: 0 } }, { kind: 'deer', at: { q: 1, r: 0 } }], ['torch'], [...curtain, apart]);
    expect(vinesFrom(s.board, E2)).toHaveLength(3);
    const { state, frames } = takeTurn(s, { type: 'torch', at: E2 });
    for (const h of curtain) expect(terrainAt(state.board, h)!.id).toBe('cutVines');
    expect(terrainAt(state.board, apart)!.id).toBe('vines');
    expect(frames[0].cuts.every((c) => c.burnt)).toBe(true);
    // The boar was in the vines. The deer stood next to them.
    expect(unitById(state, 'boar')!.burning).toBe(BURN.rounds);
    expect(unitById(state, 'deer')).toMatchObject({ hp: 30 });
    expect(unitById(state, 'deer')!.burning ?? 0).toBe(0);
  });

  it('lights a creature in the open only when it is moss or fungus', () => {
    for (const kind of ['deer', 'puffcap'] as KindId[]) {
      const { state } = takeTurn(fight([{ kind, at: E2 }], ['torch']), { type: 'torch', at: E2 });
      expect(!!unitById(state, kind)!.burning, kind).toBe(!!UNIT_KINDS[kind].flammable);
    }
  });

  it('splashes the foes next to the one a flail hits', () => {
    const s = fight([{ kind: 'boar', at: { q: 1, r: 0 } }, { kind: 'deer', at: E2 }, { kind: 'puffcap', at: { q: 4, r: 0 } }], ['flailBlow']);
    const { state } = takeTurn(s, { type: 'flailBlow', target: 'boar' });
    expect(['boar', 'deer', 'puffcap'].map((id) => 30 - unitById(state, id)!.hp)).toEqual([ACTIONS.flailBlow.damage, ACTIONS.flailBlow.splash, 0]);
  });
});

describe('the bag on a trip', () => {
  const trio = START_PEOPLE.map((x): Person => ({ ...x, job: 'trip' }));
  const w = worldOf(1);
  const giant = w.places.filter((p) => p.corpse !== undefined).sort((a, b) => a.danger - b.danger)[0];
  const home: Econ = { ...newEcon(1), people: trio, explored: new Uint8Array(w.open.length).fill(1), goods: { salve: 3, bomb: 2, torch: 2 } };

  it('is packed from what camp has, and holds only so many', () => {
    expect(inBag(home)).toEqual({ salve: 0, bomb: 0, torch: 0 });
    const s = packGood(packGood(home, 'salve', 9), 'bomb', 9);
    expect(inBag(s)).toEqual({ salve: 3, bomb: 1, torch: 0 });
    expect(bagRoom({ ...s, growth: { brewer: { xp: 0, level: 2, path: 'salvemaker' } } })).toBe(ECON.bag + 1);
    // What is made goes in while there is room.
    const stores = { ...home.stores, moss: 9 };
    expect(inBag(makeGood({ ...home, stores }, 'salve')).salve).toBe(1);
    expect(inBag(makeGood({ ...s, stores }, 'salve')).salve).toBe(3);
  });

  it('stays as it was packed on the road, and fills up again at a base', () => {
    const s = packGood(home, 'salve', 2);
    const out = step(s, route(s, giant.at)!.path[0]);
    expect(atBase(out)).toBe(false);
    expect(inBag({ ...out, goods: { ...out.goods, salve: 9 }, bag: { salve: 4, bomb: 0, torch: 0 } }).salve).toBe(2);
    expect(inBag({ ...out, at: w.camp, goods: { ...out.goods, salve: 1 } }).salve).toBe(1);
  });

  it('is for anyone in the squad, and what one of them uses is gone for all and from camp\'s count', () => {
    const carry = { salve: 2, bomb: 1, torch: 1 };
    const prev = nearOf(giant.at).find((n) => n >= 0 && w.open[n] === 1 && homeField(home).dist[n] >= 0 && n !== giant.beyond)!;
    const s = enter({ ...home, at: giant.at, prev, pack: 20, carry, wounds: { hunter: 6 } });
    const map = mapOf(s, giant);
    const units = s.inside!.now.corpse.dungeon!.units.filter((u) => u.side === 'hero');
    expect(units).toHaveLength(3);
    for (const u of units) for (const g of GOODS) expect([u.kit.includes(g.use), u.stock[g.use]]).toEqual([true, carry[g.id]]);
    const t = barTargets(s.inside!.now, 'flask', map);
    if ('why' in t) throw new Error(t.why);
    const after = goOn(s, playTurn(s.inside!.now, t.options[0].choice, map).inside);
    const used = 2 - after.carry.salve;
    expect(used).toBeGreaterThan(0);
    expect(after.goods.salve).toBe(3 - used);
    for (const u of after.inside!.now.corpse.dungeon!.units.filter((x) => x.side === 'hero')) expect(u.stock.salve).toBe(2 - used);
    for (const m of after.inside!.now.world.squad) expect(m.gear!.stock!.salve).toBe(2 - used);
  });
});
