import { describe, expect, it } from 'vitest';
import { cellAt } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { newCamp, recruit } from '../src/camp/camp';
import {
  allEntered,
  applyItem,
  bank,
  chamberAt,
  chamberById,
  corpseBoard,
  corpsePath,
  corpseSight,
  corpseTracks,
  enterCorpse,
  groundAt,
  holderOf,
  isSeen,
  knownChambers,
  moveItem,
  pathOut,
  slotsOf,
  stow,
  touchBloom,
  walkOut,
  walkable,
  type CorpseState,
  type Inside,
} from '../src/corpse/corpse';
import { awakeFoes, dungeonVision, ensureDungeon, fightOf, homeOf, inFight, leaderTurn, playOthers, playTurn, stepChoiceTo, stepInside, turnStrip, type DungeonEvent } from '../src/corpse/dungeon';
import { MOSSBACK, ROOM_TYPES, ZONES, herbId } from '../src/corpse/mossback';
import { ARENA, FIGHT, UNIT_KINDS } from '../src/fight/rules';
import { newArena } from '../src/fight/testFight';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';
import { WORLD } from '../src/overworld/map';
import { canEnterHill } from '../src/overworld/world';
import { buryFallen, decode, encode, freshSnapshot, loadGame, memoryStore, saveGame, type Snapshot } from '../src/save/save';
import { fightOut, goIn, goalToward, heroAt, map, reachFight, squad, walk, winNow } from './mossbackWalk';

// The squad, the walk and a won fight are shared with the other tests that need a squad inside (tests/mossbackWalk.ts).
/** Walkable hexes reachable from the mouth, fog ignored. */
function reachable(): Set<string> {
  const seen = new Set([hexKey(map.mouth)]);
  const queue = [map.mouth];
  for (let i = 0; i < queue.length; i++)
    for (const n of neighbors(queue[i])) {
      const c = cellAt(map.board, n);
      if (c && !TERRAIN[c.terrain].blocksMove && !seen.has(hexKey(n))) {
        seen.add(hexKey(n));
        queue.push(n);
      }
    }
  return seen;
}

describe('the Mossback map', () => {
  it('has about 10 chambers in the five zones, with every MVP room type', () => {
    expect(map.chambers.length).toBeGreaterThanOrEqual(8);
    expect(map.chambers.length).toBeLessThanOrEqual(12);
    expect(new Set(map.chambers.map((c) => c.zone))).toEqual(new Set(Object.keys(ZONES)));
    for (const t of ['grove', 'thicket', 'bloom', 'vent', 'memory', 'heart'] as const) expect(map.chambers.some((c) => c.type === t), ROOM_TYPES[t]).toBe(true);
  });

  it('holds 4 or 5 fights including the heart', () => {
    const fights = map.chambers.filter((c) => c.fight);
    expect(fights.length).toBeGreaterThanOrEqual(4);
    expect(fights.length).toBeLessThanOrEqual(5);
    expect(fights.some((c) => c.type === 'heart')).toBe(true);
  });

  it('lets the squad walk to every chamber, every find and every feature from the mouth', () => {
    const r = reachable();
    for (const ch of map.chambers) {
      expect(ch.hexes.length, ch.name).toBeGreaterThan(0);
      expect(ch.hexes.some((h) => r.has(hexKey(h))), ch.name).toBe(true);
      if (ch.at) {
        expect(r.has(hexKey(ch.at)), `${ch.name} feature`).toBe(true);
        expect(chamberAt(ch.at)?.id, `${ch.name} feature`).toBe(ch.id);
      }
    }
    for (const f of map.finds) {
      expect(r.has(hexKey(f.hex)), f.id).toBe(true);
      expect(f.chamber, f.id).not.toBe('');
    }
  });

  it('gets deeper as it goes: plain jungle at the belly, ribs, veins and a beating floor further in', () => {
    const ground = (id: string) => new Set(chamberById(id)!.hexes.map((h) => cellAt(map.board, h)!.terrain));
    expect([...ground('a')].every((t) => ['meadow', 'fern', 'moss', 'vines'].includes(t))).toBe(true);
    expect(map.board.cells.some((c) => c.terrain === 'rib')).toBe(true);
    expect(ground('i').has('vein')).toBe(true);
    expect(ground('j').has('heartFloor')).toBe(true);
  });

  it('cannot reach the hump lookout without passing the heart hollow', () => {
    // Walls the heart off: with its hexes blocked, nothing past it can be reached.
    const heart = new Set(chamberById('j')!.hexes.map(hexKey));
    const seen = new Set([hexKey(map.mouth)]);
    const queue = [map.mouth];
    for (let i = 0; i < queue.length; i++)
      for (const n of neighbors(queue[i])) {
        const c = cellAt(map.board, n);
        if (c && !TERRAIN[c.terrain].blocksMove && !heart.has(hexKey(n)) && !seen.has(hexKey(n))) {
          seen.add(hexKey(n));
          queue.push(n);
        }
      }
    expect(chamberById('k')!.hexes.some((h) => seen.has(hexKey(h)))).toBe(false);
  });
});

describe('the reshaped Mossback (milestone 14)', () => {
  const open = (id: string) => chamberById(id)!.hexes.filter((h) => walkable(h));
  /** Open hexes of a chamber whose six neighbors all belong to it: room to move round in. */
  const interior = (id: string) => {
    const own = new Set(chamberById(id)!.hexes.map(hexKey));
    return open(id).filter((h) => neighbors(h).every((n) => own.has(hexKey(n)))).length;
  };
  const fights = ['b', 'd', 'f', 'j'];

  it('keeps the chamber count, zones and room types, on a bigger map', () => {
    expect(map.chambers.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k']);
    expect(map.chambers.filter((c) => c.fight).map((c) => c.id)).toEqual(fights);
    expect(Object.fromEntries(map.chambers.map((c) => [c.id, c.zone]))).toEqual({ a: 'belly', b: 'belly', c: 'belly', d: 'flank', e: 'flank', f: 'flank', g: 'ribs', h: 'ribs', i: 'heart', j: 'heart', k: 'hump' });
    expect(map.board.cells.length).toBe(MOSSBACK.cols * MOSSBACK.rows);
  });

  it('makes the fern hollow, log slope, lynx run and heart hollow wide rooms', () => {
    for (const id of fights) {
      expect(open(id).length, chamberById(id)!.name).toBeGreaterThanOrEqual(25);
      expect(interior(id), chamberById(id)!.name).toBeGreaterThanOrEqual(5);
    }
    expect(open('j').length).toBeGreaterThan(Math.max(...['b', 'd', 'f'].map((id) => open(id).length)));
  });

  it('keeps the vein tunnels and the rib ridge narrow', () => {
    // The rib ridge got a longer neck when the map doubled (Bigger maps and sight); it is still narrow.
    for (const [id, most] of [['i', 12], ['g', 16]] as const) {
      expect(open(id).length, chamberById(id)!.name).toBeLessThanOrEqual(most);
      expect(interior(id), chamberById(id)!.name).toBeLessThanOrEqual(2);
    }
    // The vein tunnels are one hex wide: no tunnel hex has more than two tunnel hexes next to it.
    const tunnels = new Set(open('i').map(hexKey));
    for (const h of open('i')) expect(neighbors(h).filter((n) => tunnels.has(hexKey(n))).length).toBeLessThanOrEqual(2);
  });

  it('joins chambers by doorways one hex wide', () => {
    const touching = (a: string, b: string) => open(a).filter((h) => neighbors(h).some((n) => map.chamberOf.get(hexKey(n)) === b && walkable(n))).length;
    const pairs = new Set<string>();
    for (const ch of map.chambers) for (const h of open(ch.id)) for (const n of neighbors(h)) {
      const o = map.chamberOf.get(hexKey(n));
      if (o && o !== ch.id && walkable(n)) pairs.add([ch.id, o].sort().join(''));
    }
    expect([...pairs].sort()).toEqual(['ab', 'ac', 'bd', 'de', 'df', 'fg', 'gh', 'hi', 'ij', 'jk']);
    for (const p of pairs) expect(Math.min(touching(p[0], p[1]), touching(p[1], p[0])), p).toBe(1);
  });

  it('keeps a thicket out of sight behind its doorway until the squad comes in', () => {
    // Walk to each fight chamber's feature, winning the fights before it, and look at the fog just before its creatures wake.
    let i = goIn();
    for (const id of ['b', 'd', 'f']) {
      const ch = chamberById(id)!;
      let woke = false;
      for (let guard = 0; guard < 80 && !woke; guard++) {
        const path = corpsePath(i.corpse, goalToward(i, ch.at!))!;
        expect(path?.length, ch.name).toBeGreaterThan(0);
        const r = stepInside(i, path[0]);
        woke = r.events.some((e) => e.kind === 'wake' && e.chamber.id === id);
        // Until the leader steps through the doorway, the creatures' corner stays in fog (since step F1 a sleeper may
        // notice the squad only later, so the doorway is what counts).
        if (!r.inside.corpse.entered.includes(id)) expect(isSeen(r.inside.corpse, ch.at!), ch.name).toBe(false);
        i = r.inside;
      }
      expect(woke, ch.name).toBe(true);
      i = winNow(i).inside;
    }
  });

  it('puts the lynx in moss and the orchid\'s roots and pollen on the map itself', () => {
    const ground = (id: string) => chamberById(id)!.hexes.map((h) => cellAt(map.board, h)!.terrain);
    expect(ground('f').filter((t) => t === 'moss').length).toBeGreaterThanOrEqual(6);
    expect(cellAt(map.board, chamberById('f')!.at!)!.terrain).toBe('moss');
    expect(ground('j').filter((t) => t === 'roots').length).toBe(ARENA.rootCount);
    expect(ground('j').filter((t) => t === 'pollen').length).toBe(ARENA.pollenClouds);
    for (const h of chamberById('j')!.hexes.filter((x) => cellAt(map.board, x)!.terrain === 'roots')) expect(hexDistance(h, chamberById('j')!.at!)).toBe(1);
    // Pollen lies nowhere else.
    expect(map.board.cells.filter((c) => c.terrain === 'pollen').every((c) => chamberAt(c.hex)?.id === 'j')).toBe(true);
  });

  it('settles the pollen once the heart hollow is cleared, so walking it does not hurt', () => {
    const cloud = map.board.cells.find((c) => c.terrain === 'pollen')!.hex;
    const i = goIn();
    expect(groundAt(i.corpse, cloud)).toBe('pollen');
    const cleared = { ...i.corpse, cleared: ['j'] };
    expect(groundAt(cleared, cloud)).toBe('heartFloor');
    expect(cellAt(corpseBoard(cleared), cloud)!.terrain).toBe('heartFloor');
    expect(cellAt(corpseBoard(i.corpse), cloud)!.terrain).toBe('pollen');
    const next = neighbors(cloud).find((n) => chamberAt(n)?.id === 'j' && cellAt(map.board, n)!.terrain === 'heartFloor')!;
    const standing = ensureDungeon({ ...i, corpse: { ...cleared, at: next, trail: [next], chamber: 'j', entered: ['a', 'j'], explored: map.board.cells.map((c) => hexKey(c.hex)), dungeon: undefined } });
    const r = stepInside(standing, cloud);
    expect(hexEquals(r.inside.corpse.at, cloud)).toBe(true);
    expect(r.events.some((e) => e.kind === 'vent')).toBe(false);
    expect(r.inside.world.squad.every((m) => m.hp === m.maxHp)).toBe(true);
  });
});

describe('fog', () => {
  it('shows only the entry chamber at first, and the vine curtain at its edge', () => {
    const { corpse } = goIn();
    expect(chamberById('a')!.hexes.every((h) => isSeen(corpse, h))).toBe(true);
    for (const ch of map.chambers.filter((c) => c.id !== 'a')) {
      const seen = ch.hexes.filter((h) => isSeen(corpse, h));
      expect(seen.every((h) => cellAt(map.board, h)!.terrain === 'vines'), ch.name).toBe(true);
    }
  });

  it('lifts the fog only by sight when the leader walks into a chamber, and what was seen stays lifted (step F1)', () => {
    let i = goIn();
    const grove = chamberById('c')!;
    const before = new Set(i.corpse.explored);
    i = walk(i, grove.hexes.find((h) => isSeen(i.corpse, h))!).inside;
    expect(i.corpse.entered).toContain('c');
    // Every hex newly seen is one some hero saw on the way: the chamber is not revealed whole.
    const seenOnWay = new Set<string>();
    let j = goIn();
    for (let guard = 0; guard < 40 && !hexEquals(j.corpse.at, i.corpse.at); guard++) {
      for (const k of dungeonVision(j)) seenOnWay.add(k);
      const path = corpsePath(j.corpse, i.corpse.at)!;
      j = stepInside(j, path[0]).inside;
    }
    for (const k of dungeonVision(j)) seenOnWay.add(k);
    for (const k of i.corpse.explored) if (!before.has(k)) expect(seenOnWay.has(k), k).toBe(true);
    const seen = grove.hexes.filter((h) => isSeen(i.corpse, h)).map(hexKey);
    i = walk(i, map.mouth).inside;
    for (const k of seen) expect(i.corpse.explored).toContain(k);
  });

  it('sees farther with a Spotter leading, or a glowing fungus in a slot', () => {
    const hunter = goIn(['hunter', 'brewer']);
    const spotter = goIn(['spotter', 'brewer'], 'spotter');
    expect(corpseSight(spotter.world, spotter.corpse)).toBeGreaterThan(corpseSight(hunter.world, hunter.corpse));
    const lit = stow(hunter.world, hunter.corpse, 'i-glow').corpse;
    expect(corpseSight(hunter.world, lit)).toBe(UNIT_KINDS.hunter.sight + MOSSBACK.glowSight);
    // In the pack it does nothing.
    expect(corpseSight(hunter.world, { ...hunter.corpse, pack: ['i-glow'] })).toBe(UNIT_KINDS.hunter.sight);
  });

  it('only walks over hexes it has seen', () => {
    const i = goIn();
    expect(corpsePath(i.corpse, chamberById('k')!.hexes[0])).toBeNull();
  });
});

describe('the open dungeon (milestone 16)', () => {
  const hollow = () => chamberById('b')!;
  const inB = (h: Hex) => chamberAt(h)?.id === 'b';
  const unit = (i: Inside, id: string) => i.corpse.dungeon!.units.find((u) => u.id === id)!;
  /** The leader waits a turn and everyone else plays until it is the leader's turn again. */
  const waitTurn = (i: Inside) => {
    const r = playTurn(i, { type: 'wait' });
    const o = playOthers(r.inside);
    return { inside: o.inside, events: [...r.events, ...o.events] };
  };

  it('puts every hero and every creature on one clock, and moves it only when the leader acts', () => {
    const i = goIn();
    const d = i.corpse.dungeon!;
    expect(d.units.filter((u) => u.side === 'hero').map((u) => u.id).sort()).toEqual(['brewer', 'hunter']);
    for (const ch of map.chambers.filter((c) => c.fight)) {
      const group = d.units.filter((u) => homeOf(u.id) === ch.id);
      for (const k of ch.fight!.foes) expect(group.some((u) => u.kind === k), `${ch.name} ${k}`).toBe(true);
      for (const u of group) expect(chamberAt(u.hex)?.id, u.id).toBe(ch.id);
    }
    expect(d.awake).toEqual([]);
    // It is the leader's turn, and nobody else moves until the leader does.
    expect(leaderTurn(i)).toBe(true);
    expect(playOthers(i).inside).toBe(i);
    expect(() => playTurn(i)).toThrow();
    const before = fightOf(i.corpse).turns!.clocks.hunter;
    const next = waitTurn(i).inside;
    expect(leaderTurn(next)).toBe(true);
    expect(fightOf(next.corpse).turns!.clocks.hunter).toBeGreaterThan(before);
  });

  it('keeps the companions close behind the leader as it walks', () => {
    let i = goIn(['hunter', 'brewer', 'spotter']);
    const grove = chamberById('c')!;
    const path: Hex[] = [];
    for (let guard = 0; guard < 40 && i.corpse.chamber !== 'c'; guard++) {
      const goal = grove.hexes.find((h) => isSeen(i.corpse, h) && walkable(h))!;
      const step = corpsePath(i.corpse, goal)![0];
      i = stepInside(i, step).inside;
      path.push(i.corpse.at);
    }
    for (let n = 0; n < 6; n++) i = stepInside(i, corpsePath(i.corpse, grove.at ?? grove.hexes[grove.hexes.length - 1]!)?.[0] ?? i.corpse.at).inside;
    expect(i.corpse.chamber).toBe('c');
    const lead = heroAt(i, 'hunter')!;
    expect(hexDistance(heroAt(i, 'brewer')!, lead)).toBeLessThanOrEqual(2);
    expect(hexDistance(heroAt(i, 'spotter')!, lead)).toBeLessThanOrEqual(3);
  });

  it('lets the leader swap places with a companion in the way', () => {
    const i = goIn();
    const lead = heroAt(i, 'hunter')!;
    const mate = heroAt(i, 'brewer')!;
    expect(hexDistance(lead, mate)).toBe(1);
    const choice = stepChoiceTo(i, mate);
    expect(choice).not.toBeNull();
    const r = playTurn(i, choice!);
    expect(hexEquals(heroAt(r.inside, 'hunter')!, mate)).toBe(true);
    expect(hexEquals(heroAt(r.inside, 'brewer')!, lead)).toBe(true);
  });

  it('lets the moss boar wander its hollow while the squad is away, and the lynx lie still', () => {
    let i = goIn();
    const start = unit(i, 'b:mossBoar').hex;
    const lynx = unit(i, 'f:mossLynx').hex;
    expect(fightOf(i.corpse).idle).toContain('f:mossLynx');
    expect(fightOf(i.corpse).idle).not.toContain('b:mossBoar');
    let moved = false;
    for (let n = 0; n < 30; n++) {
      const r = waitTurn(i);
      expect(r.events.some((e) => e.kind === 'wake')).toBe(false);
      i = r.inside;
      expect(inB(unit(i, 'b:mossBoar').hex)).toBe(true);
      if (!hexEquals(unit(i, 'b:mossBoar').hex, start)) moved = true;
    }
    expect(moved).toBe(true);
    expect(hexEquals(unit(i, 'f:mossLynx').hex, lynx)).toBe(true);
  });

  it('wakes a thicket\'s creatures as the squad comes in, and the leader acts before them and strikes first', () => {
    const i = reachFight('b');
    const d = i.corpse.dungeon!;
    expect(d.awake).toEqual(['b']);
    expect(inFight(i.corpse)).toBe(true);
    const t = fightOf(i.corpse).turns!;
    for (const u of awakeFoes(i.corpse)) expect(t.clocks[u.id]).toBeGreaterThanOrEqual(t.clocks.hunter);
    expect(unit(i, 'hunter').firstStrike).toBe(FIGHT.leaderFirstStrike);
    expect(unit(i, 'brewer').firstStrike).toBeFalsy();
    // The fight is on the corpse map itself: its board is the corpse's ground. Since step F1 the fog lifts only by sight.
    for (const c of fightOf(i.corpse).board.cells) expect(cellAt(map.board, c.hex)?.terrain, hexKey(c.hex)).toBe(c.terrain);
    expect(d.hunting).toEqual(['b:mossBoar']);
    // The creatures of the other chambers sleep on, and the strip shows only the heroes and the boar.
    expect(awakeFoes(i.corpse).map((u) => u.id)).toEqual(['b:mossBoar']);
    expect(new Set(turnStrip(i).map((e) => e.id))).toEqual(new Set(['hunter', 'brewer', 'b:mossBoar']));
  });

  it('clears a chamber when its last creature falls, stows the loot, and leaves the squad where it stood', () => {
    const i = reachFight('b');
    const at = i.corpse.at;
    const r = winNow(i);
    const won = r.events.find((e) => e.kind === 'won');
    expect(won && won.kind === 'won' && won.chamber.id).toBe('b');
    expect(r.inside.corpse.cleared).toContain('b');
    expect(r.inside.corpse.dungeon!.awake).toEqual([]);
    expect(slotsOf(r.inside.corpse, 'hunter')).toEqual(hollow().fight!.loot);
    expect(hexEquals(r.inside.corpse.at, at)).toBe(true);
    // Walking back in does not start it again.
    const out = walk(r.inside, map.mouth).inside;
    const again = walk(out, hollow().at!);
    expect(again.events.some((e) => e.kind === 'wake')).toBe(false);
  });

  it('lets the squad get away: once the creatures lose track of it they go home and heal', () => {
    let i = reachFight('b', ['hunter']);
    // The boar is hurt, and the Hunter is suddenly far off in the grove, out of its sight.
    const far = chamberById('c')!.hexes.filter((h) => walkable(h)).sort((a, b) => hexDistance(b, hollow().at!) - hexDistance(a, hollow().at!))[0];
    const d = i.corpse.dungeon!;
    const units = d.units.map((u) => (u.id === 'b:mossBoar' ? { ...u, hp: u.hp - 3 } : u.id === 'hunter' ? { ...u, hex: far } : u));
    i = { ...i, corpse: { ...i.corpse, at: far, trail: [far], chamber: 'c', explored: map.board.cells.map((c) => hexKey(c.hex)), dungeon: { ...d, units } } };
    i = playOthers(i).inside;
    let left: DungeonEvent | undefined;
    for (let n = 0; n < 60 && !left; n++) {
      const r = waitTurn(i);
      i = r.inside;
      left = r.events.find((e) => e.kind === 'left');
    }
    expect(left && left.kind === 'left' && left.chamber.id).toBe('b');
    expect(i.corpse.dungeon!.awake).toEqual([]);
    expect(i.corpse.dungeon!.hunting).toEqual([]);
    expect(i.corpse.cleared).not.toContain('b');
    const boar = unit(i, 'b:mossBoar');
    expect(boar.hp).toBe(boar.maxHp);
    // Since step F1 it walks back to its hollow rather than appearing there.
    for (let n = 0; n < 40 && !inB(unit(i, 'b:mossBoar').hex); n++) i = waitTurn(i).inside;
    expect(inB(unit(i, 'b:mossBoar').hex)).toBe(true);
    // Coming back wakes it again.
    const back = walk(i, hollow().at!);
    expect(back.events.some((e) => e.kind === 'wake' && e.chamber.id === 'b')).toBe(true);
  });

  it('loses a fallen hero for good with what they carried, passes the lead on, and loses everything when all fall', () => {
    let i = reachFight('b');
    i = { ...i, corpse: { ...i.corpse, slots: { hunter: ['c-resin'], brewer: ['c-sap'] }, pack: ['g-bone'] } };
    const kill = (x: Inside, ids: string[]): Inside => {
      const d = x.corpse.dungeon!;
      return { ...x, corpse: { ...x.corpse, dungeon: { ...d, units: d.units.map((u) => (ids.includes(u.id) ? { ...u, alive: false, hp: 0 } : u)) } } };
    };
    // A companion falls: gone from the squad and the dungeon, with its finds.
    const a = kill(i, ['brewer']);
    const r = playTurn(a, leaderTurn(a) ? { type: 'wait' } : undefined);
    expect(r.events.some((e) => e.kind === 'fell' && e.heroes.includes('brewer'))).toBe(true);
    expect(r.inside.world.squad.map((m) => m.kind)).toEqual(['hunter']);
    expect(holderOf(r.inside.corpse, 'c-sap')).toBeNull();
    expect(holderOf(r.inside.corpse, 'c-resin')).toBe('hunter');
    expect(r.inside.corpse.pack).toContain('g-bone');
    // The leader falls: the lead passes to who is left.
    const b = kill(i, ['hunter']);
    const rb = playTurn(b, undefined);
    expect(rb.inside.world.squad.map((m) => m.kind)).toEqual(['brewer']);
    expect(rb.inside.world.leader).toBe('brewer');
    // Everyone falls.
    const c = kill(i, ['hunter', 'brewer']);
    const rc = playTurn(c, undefined);
    const lost = rc.events.find((e) => e.kind === 'lost');
    expect(lost && lost.kind === 'lost' && lost.reports.map((x) => x.chamber.id)).toEqual(['b']);
    expect(rc.inside.world.squad).toEqual([]);
    expect(rc.inside.corpse.pack).toEqual([]);
    expect(rc.inside.corpse.slots).toEqual({});
  });

  it('plays each fight to a win in place, Hunter and Brewer at full health, by the automatic planner', () => {
    for (const ch of map.chambers.filter((c) => c.fight)) {
      const r = fightOut(reachFight(ch.id));
      expect(r.events.some((e) => e.kind === 'won' && e.chamber.id === ch.id), ch.name).toBe(true);
      expect(r.inside.world.squad.length, ch.name).toBeGreaterThan(0);
    }
  });
});

describe('finds, slots and the run pack', () => {
  it('fills the leader first, then the others, then the pack', () => {
    let { world, corpse } = goIn();
    const items = ['c-resin', 'c-sap', 'g-tool', 'g-bone', 'h-spores', 'i-moss', 'k-moss'];
    const where = items.map((id) => {
      const r = stow(world, corpse, id);
      corpse = r.corpse;
      return r.to;
    });
    expect(where).toEqual(['hunter', 'hunter', 'hunter', 'brewer', 'brewer', 'brewer', 'pack']);
    expect(slotsOf(corpse, 'hunter').length).toBe(MOSSBACK.itemSlots);
  });

  it('moves finds between heroes and the pack, never past three slots', () => {
    const { world } = goIn();
    let corpse: CorpseState = { ...goIn().corpse, slots: { hunter: ['c-resin', 'c-sap', 'g-tool'] }, pack: ['g-bone'] };
    expect(moveItem(world, corpse, 'g-bone', 'hunter')).toBe(corpse);
    corpse = moveItem(world, corpse, 'g-bone', 'brewer');
    expect(slotsOf(corpse, 'brewer')).toEqual(['g-bone']);
    corpse = moveItem(world, corpse, 'c-sap', 'pack');
    expect(corpse.pack).toEqual(['c-sap']);
  });

  it('uses sweet sap only from a slot, healing the hero who carries it', () => {
    let i = goIn();
    i = { world: { ...i.world, squad: i.world.squad.map((m) => ({ ...m, hp: 3 })) }, corpse: { ...i.corpse, slots: { brewer: ['c-sap'] } } };
    const used = applyItem(i, 'c-sap');
    expect(used.world.squad.find((m) => m.kind === 'brewer')!.hp).toBe(3 + MOSSBACK.sapHeal);
    expect(used.world.squad.find((m) => m.kind === 'hunter')!.hp).toBe(3);
    expect(slotsOf(used.corpse, 'brewer')).toEqual([]);
    const inPack = { ...i, corpse: { ...i.corpse, slots: {}, pack: ['c-sap'] } };
    expect(applyItem(inPack, 'c-sap')).toBe(inPack);
  });

  it('picks a find up by walking onto it, and a Brewer leader finds extra herbs in a Grove', () => {
    const resin = map.finds.find((f) => f.id === 'c-resin')!;
    // Walks until it stands on the resin (since step F1 the fog lifts by sight only, so it may take a few walks).
    const twice = (i: Inside) => {
      const events: DungeonEvent[] = [];
      for (let n = 0; n < 6 && !hexEquals(i.corpse.at, resin.hex); n++) {
        const r = walk(i, resin.hex);
        i = r.inside;
        events.push(...r.events);
      }
      return { inside: i, events };
    };
    const found = (r: { events: DungeonEvent[] }) => r.events.filter((e) => e.kind === 'find').map((e) => e.kind === 'find' && e.item).filter((x) => x !== 'c-sap');
    const hunter = twice(goIn());
    expect(found(hunter)).toEqual(['c-resin']);
    const brewer = twice(goIn(['hunter', 'brewer'], 'brewer'));
    expect(found(brewer)).toEqual(['c-resin', herbId('c-resin')]);
    expect(slotsOf(brewer.inside.corpse, 'brewer').filter((x) => x !== 'c-sap')).toEqual(['c-resin', herbId('c-resin')]);
  });

  it('banks resources and story items in the stockpile on the way out', () => {
    const camp = newCamp();
    const next = bank(camp, ['c-resin', herbId('c-resin'), 'g-tool', 'b-sinew']);
    expect(next.resources.resin).toBe(camp.resources.resin + 3);
    expect(next.resources.sinew).toBe(camp.resources.sinew + 1);
    expect(next.artifacts).toEqual(['Bone tool']);
  });
});

describe('hazards, blooms and leader perks', () => {
  it('stings everyone in a spore vent, never below 1, and walks round vents when it can', () => {
    const vent = map.board.cells.find((c) => c.terrain === 'spores')!.hex;
    let i = goIn();
    const by = neighbors(vent).find((n) => chamberAt(n)?.id === 'h' && cellAt(map.board, n)!.terrain !== 'spores')!;
    i = ensureDungeon({ world: { ...i.world, squad: i.world.squad.map((m) => ({ ...m, hp: 1 })) }, corpse: { ...i.corpse, explored: map.board.cells.map((c) => hexKey(c.hex)), cleared: ['b', 'd', 'f', 'j'], at: by, trail: [by], chamber: 'h', dungeon: undefined } });
    const r = stepInside(i, vent);
    expect(hexEquals(r.inside.corpse.at, vent)).toBe(true);
    expect(r.events.some((e) => e.kind === 'vent')).toBe(true);
    expect(r.inside.world.squad.every((m) => m.hp === 1)).toBe(true);
    // From the rib ridge to the vein tunnels, the path crosses as few vents as it can: one.
    const from = chamberById('g')!.hexes[0];
    const to = chamberById('i')!.hexes[chamberById('i')!.hexes.length - 1];
    const path = corpsePath({ ...i.corpse, at: from }, to)!;
    expect(path.filter((h) => cellAt(map.board, h)!.terrain === 'spores').length).toBe(1);
  });

  it('gives the same bloom outcome for the same run, once', () => {
    const i = goIn();
    const a = touchBloom(i, 'e');
    const b = touchBloom(goIn(), 'e');
    expect(a.outcome.id).toBe(b.outcome.id);
    expect(a.inside.corpse.done).toContain('e');
    const again = touchBloom(a.inside, 'e');
    expect(again.inside).toBe(a.inside);
  });

  it('shows a Hunter leader tracks of creatures just past the fog, and nobody else', () => {
    // Since the map doubled the boar lies too far in to read from the mouth: walk toward it until its tracks show.
    const boar = chamberById('b')!.at!;
    let hunter = goIn(['hunter', 'brewer'], 'hunter');
    let read = false;
    for (let guard = 0; guard < 40 && !read && !isSeen(hunter.corpse, boar); guard++) {
      const tracks = corpseTracks(hunter.world, hunter.corpse);
      for (const h of tracks) expect(isSeen(hunter.corpse, h)).toBe(false);
      read = tracks.some((h) => hexEquals(h, boar));
      hunter = stepInside(hunter, corpsePath(hunter.corpse, goalToward(hunter, boar))![0]).inside;
    }
    expect(read).toBe(true);
    const brewer = goIn(['hunter', 'brewer'], 'brewer');
    expect(corpseTracks(brewer.world, brewer.corpse)).toEqual([]);
  });
});

describe('a whole run', () => {
  it('explores every chamber, sees every card, and walks out with the finds', () => {
    let i = goIn();
    const cards: string[] = [];
    const moments: string[] = [];
    const won: string[] = [];
    // Visit each chamber's feature (or its first hex) in map order, winning each fight as it comes.
    for (const ch of map.chambers) {
      const target = ch.at ?? ch.hexes[0];
      for (let guard = 0; guard < 10 && !hexEquals(i.corpse.at, target); guard++) {
        const r = walk(i, target);
        i = r.inside;
        for (const e of r.events) {
          if (e.kind === 'card') cards.push(e.chamber.id);
          if (e.kind === 'moment') moments.push(e.moment);
          if (e.kind === 'won') won.push(...e.moments);
        }
        if (inFight(i.corpse)) {
          const w = winNow(i);
          i = w.inside;
          for (const e of w.events) if (e.kind === 'won') won.push(...e.moments);
        }
      }
      expect(hexEquals(i.corpse.at, target), ch.name).toBe(true);
    }
    // And every find.
    for (const f of map.finds) if (!i.corpse.taken.includes(f.id)) i = walk(i, f.hex).inside;
    expect(allEntered(i.corpse)).toBe(true);
    expect(knownChambers(i.corpse).length).toBe(map.chambers.length);
    expect(cards.sort()).toEqual(['g']);
    // Every story pause comes once: four on the way in, and the seed after the boss.
    expect(moments.sort()).toEqual(['heartbeat', 'hump', 'moss', 'ribs']);
    expect(won).toEqual(['seed']);
    expect(i.corpse.taken.length).toBe(map.finds.length);

    const path = pathOut(i.corpse)!;
    expect(path.length).toBeGreaterThan(0);
    for (const h of path) i = stepInside(i, h).inside;
    const camp = newCamp();
    const out = walkOut(i.world, i.corpse, camp, WORLD.hill);
    expect(hexEquals(out.world.at, WORLD.hill)).toBe(true);
    expect(out.corpse.slots).toEqual({});
    expect(out.corpse.pack).toEqual([]);
    expect(out.camp.resources.resin).toBeGreaterThan(camp.resources.resin);
    expect(out.camp.artifacts).toContain('Bone tool');
    // Coming back in keeps the cleared chambers and the fog, and starts at the mouth with nothing.
    const again = enterCorpse(out.world, out.corpse);
    expect(again.cleared).toEqual(i.corpse.cleared);
    expect(hexEquals(again.at, map.mouth)).toBe(true);
  });

  it('lets a squad that has been inside go back in without the Brewer', () => {
    const lone = squad(['hunter']);
    expect(canEnterHill(lone)).toBe(false);
    expect(canEnterHill(lone, true)).toBe(true);
  });
});

describe('saving inside', () => {
  function insideSnap(): Snapshot {
    const i = goIn();
    return { ...freshSnapshot(), camp: recruit(newCamp(), 'brewer'), world: i.world, out: true, inside: true, corpse: i.corpse };
  }
  const reload = (s: Snapshot) => {
    const store = memoryStore();
    saveGame(store, s);
    return loadGame(store);
  };

  it('puts the squad back where it was inside, with what it carries', () => {
    const snap = insideSnap();
    const withLoot = { ...snap, corpse: stow(snap.world, snap.corpse!, 'c-resin').corpse };
    const back = reload(withLoot)!;
    expect(back.inside).toBe(true);
    expect(back.corpse).toEqual(withLoot.corpse);
  });

  it('keeps a fight under way in the dungeon, with every creature where it stood', () => {
    const i = reachFight('b');
    const snap = { ...insideSnap(), world: i.world, corpse: i.corpse };
    const back = reload(snap)!;
    expect(back.corpse!.dungeon).toEqual(i.corpse.dungeon);
    expect(back.corpse!.dungeon!.awake).toEqual(['b']);
    expect(back).not.toHaveProperty('fight');
  });

  it('saves a death inside at once, with the fallen hero\'s finds gone', () => {
    const snap = insideSnap();
    const corpse = { ...snap.corpse!, slots: { hunter: ['c-resin'], brewer: ['c-sap'] } };
    const after = reload(buryFallen({ ...snap, corpse }, ['brewer']))!;
    expect(after.world.squad.map((m) => m.kind)).toEqual(['hunter']);
    expect(after.corpse!.slots).toEqual({ hunter: ['c-resin'] });
    expect(after.inside).toBe(true);
  });

  it('puts a crew that fell inside back at camp with nothing carried', () => {
    const snap = { ...insideSnap(), corpse: { ...insideSnap().corpse!, pack: ['g-bone'] } };
    const after = reload(buryFallen(snap, ['hunter', 'brewer']))!;
    expect(after.out).toBe(false);
    expect(after.inside).toBe(false);
    expect(after.corpse!.pack).toEqual([]);
  });

  it('still reads a save from before the Mossback existed', () => {
    const old = JSON.parse(encode(freshSnapshot()));
    delete old.inside;
    delete old.corpse;
    const back = decode(JSON.stringify(old))!;
    expect(back.inside).toBe(false);
    expect(back.corpse).toBeNull();
  });
});

describe('the leader strikes first', () => {
  it('adds the bonus to the leader\'s first hit only', () => {
    const s = newArena({ heroes: ['hunter'], foes: ['deer'], leader: 'hunter' }, 1);
    expect(s.units.find((u) => u.id === 'hunter')!.firstStrike).toBe(FIGHT.leaderFirstStrike);
    const plain = newArena({ heroes: ['hunter'], foes: ['deer'] }, 1);
    expect(plain.units.find((u) => u.id === 'hunter')!.firstStrike).toBeFalsy();
  });
});
