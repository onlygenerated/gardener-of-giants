import { describe, expect, it } from 'vitest';
import { cellAt } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { newCamp, recruit } from '../src/camp/camp';
import {
  allEntered,
  applyChamberFight,
  applyItem,
  bank,
  beginChamberFight,
  chamberAt,
  chamberById,
  corpseBoard,
  corpsePath,
  corpseSight,
  corpseTokens,
  corpseTracks,
  enterCorpse,
  fightId,
  groundAt,
  holderOf,
  isSeen,
  knownChambers,
  moveItem,
  pathOut,
  slotsOf,
  startChamberFight,
  stepInside,
  stow,
  touchBloom,
  walkOut,
  walkable,
  type CorpseState,
  type Inside,
} from '../src/corpse/corpse';
import { MOSSBACK, ROOM_TYPES, ZONES, herbId } from '../src/corpse/mossback';
import { ARENA, FIGHT, UNIT_KINDS } from '../src/fight/rules';
import { canRetreatFrom, unitById } from '../src/fight/state';
import { autoTurn, heroChoice, notStarted } from '../src/fight/turns';
import { newArena } from '../src/fight/testFight';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';
import { WORLD } from '../src/overworld/map';
import { canEnterHill } from '../src/overworld/world';
import { buryFallen, decode, encode, freshSnapshot, loadGame, memoryStore, saveGame, type Snapshot } from '../src/save/save';
import { goIn, map, reachFight, squad, walk, wonFight } from './mossbackWalk';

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
    for (const id of ['i', 'g']) {
      expect(open(id).length, chamberById(id)!.name).toBeLessThanOrEqual(12);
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

  it('keeps a thicket out of sight behind its doorway until the squad steps in', () => {
    // Walk to each fight chamber's feature, winning the fights before it, and look at the fog the step before walking in.
    let i = goIn();
    for (const id of ['b', 'd', 'f']) {
      const ch = chamberById(id)!;
      for (let guard = 0; guard < 8 && i.corpse.chamber !== id; guard++) {
        const r = walk(i, ch.at!);
        if (r.events.some((e) => e.kind === 'fight')) break;
        i = r.inside;
      }
      // One step short of the chamber: its creatures' corner is still in fog.
      const path = corpsePath(i.corpse, ch.hexes.find((h) => isSeen(i.corpse, h) && walkable(h))!)!;
      let before = i;
      for (const h of path) {
        if (chamberAt(h)?.id === id) break;
        before = stepInside(before, h).inside;
      }
      expect(isSeen(before.corpse, ch.at!), ch.name).toBe(false);
      const r = walk(before, ch.at!);
      expect(r.events.some((e) => e.kind === 'fight'), ch.name).toBe(true);
      expect(ch.hexes.every((h) => isSeen(r.inside.corpse, h)), ch.name).toBe(true);
      i = applyChamberFight(r.inside, ch, wonFight(r.inside, ch)).inside;
    }
  });

  it('gives every fight chamber a doorway out on the side the squad came in by', () => {
    for (const id of fights) {
      const i = reachFight(id);
      const s = startChamberFight(i.world, i.corpse, chamberById(id)!, 1);
      expect(s.exits!.length, id).toBeGreaterThan(0);
      for (const h of s.exits!) {
        expect(chamberAt(h)?.id, id).not.toBe(id);
        expect(walkable(h)).toBe(true);
        expect(i.corpse.entered).toContain(chamberAt(h)!.id);
      }
      // The doorway the squad walked through is one of them: the hex it stood on just before stepping in.
      const came = i.corpse.trail.find((h) => chamberAt(h)?.id !== id)!;
      expect(s.exits!.some((h) => hexEquals(h, came)), id).toBe(true);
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
    const standing: Inside = { ...i, corpse: { ...cleared, at: next, trail: [next], chamber: 'j', entered: ['a', 'j'], explored: map.board.cells.map((c) => hexKey(c.hex)) } };
    const r = stepInside(standing, cloud);
    expect(r.events.some((e) => e.kind === 'vent')).toBe(false);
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

  it('reveals a whole chamber when the leader walks into it, and stays lifted', () => {
    let i = goIn();
    const grove = chamberById('c')!;
    i = walk(i, grove.hexes.find((h) => isSeen(i.corpse, h))!).inside;
    expect(grove.hexes.every((h) => isSeen(i.corpse, h))).toBe(true);
    i = walk(i, map.mouth).inside;
    expect(grove.hexes.every((h) => isSeen(i.corpse, h))).toBe(true);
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

describe('chambers and fights, in place (milestone 13)', () => {
  const hollow = () => chamberById('b')!;
  const inB = (h: Hex) => chamberAt(h)?.id === 'b';

  it('starts the waiting fight as the leader walks into a thicket, on the corpse map, in turn order', () => {
    const i = reachFight('b');
    expect(i.corpse.chamber).toBe('b');
    const r = beginChamberFight(i, hollow(), 3);
    const fight = r.fight;
    expect(fight.turns).toBeDefined();
    expect(notStarted(fight)).toBe(true);
    // Heroes stand where they stood on the map: the leader on its hex, the follower on the trail behind it.
    const tokens = corpseTokens(i.world, i.corpse);
    for (const t of tokens) expect(hexKey(fight.units.find((u) => u.id === t.kind)!.hex), t.kind).toBe(hexKey(t.hex));
    expect(hexEquals(fight.units.find((u) => u.id === 'hunter')!.hex, i.corpse.at)).toBe(true);
    // The creature waits in the chamber, the board is the corpse's own hexes and ground, and the leader strikes first.
    const boar = fight.units.find((u) => u.id === 'mossBoar')!;
    expect(inB(boar.hex)).toBe(true);
    for (const c of fight.board.cells) expect(cellAt(map.board, c.hex)?.terrain, hexKey(c.hex)).toBe(c.terrain);
    expect(fight.units.find((u) => u.id === 'hunter')!.firstStrike).toBe(FIGHT.leaderFirstStrike);
    expect(fight.units.find((u) => u.id === 'brewer')!.firstStrike).toBeFalsy();
  });

  it('fights on the chamber plus its doorway hexes, with the fog over them lifted', () => {
    const i = reachFight('b');
    const r = beginChamberFight(i, hollow(), 3);
    const floor = r.fight.board.cells.filter((c) => !TERRAIN[c.terrain].blocksMove).map((c) => c.hex);
    // Every hex of the chamber is in the fight, and everything else that can be stood on is a doorway out.
    for (const h of hollow().hexes) expect(floor.some((f) => hexEquals(f, h))).toBe(true);
    const outside = floor.filter((h) => !inB(h));
    expect(outside.map(hexKey).sort()).toEqual(r.fight.exits!.map(hexKey).sort());
    expect(r.fight.exits!.length).toBeGreaterThan(0);
    for (const h of r.fight.exits!) expect(hollow().hexes.some((b) => hexDistance(b, h) === 1) || corpseTokens(i.world, i.corpse).some((t) => hexEquals(t.hex, h))).toBe(true);
    // Fog: nothing in the fight area is hidden, on the fight's board or on the map.
    expect(r.fight.fog).toBe(false);
    for (const h of floor) expect(isSeen(r.inside.corpse, h), hexKey(h)).toBe(true);
  });

  it('leaves the creatures in neighboring chambers where they are', () => {
    const i = reachFight('b');
    const fight = startChamberFight(i.world, i.corpse, hollow(), 1);
    // The log slope next door holds a fight: none of its floor is in this one, and none of its creatures join.
    expect(fight.board.cells.some((c) => chamberAt(c.hex)?.id === 'd' && !TERRAIN[c.terrain].blocksMove)).toBe(false);
    expect(fight.units.filter((u) => u.side === 'foe').map((u) => u.kind)).toEqual(['mossBoar']);
    // Once the log slope's fight begins, the cleared fern hollow next to it is a way out.
    const d = reachFight('d');
    const slope = startChamberFight(d.world, d.corpse, chamberById('d')!, 1);
    expect(slope.exits!.some((h) => chamberAt(h)?.id === 'b')).toBe(true);
    expect(slope.units.filter((u) => u.side === 'foe').every((u) => chamberAt(u.hex)?.id === 'd')).toBe(true);
  });

  it('is the same fight again for the same squad, corpse and seed, so a reload starts it as it began', () => {
    const i = reachFight('j', ['hunter', 'brewer', 'spotter']);
    const ch = chamberById('j')!;
    const r = beginChamberFight(i, ch, 9);
    expect(startChamberFight(r.inside.world, r.inside.corpse, ch, 9)).toEqual(r.fight);
  });

  it('clears a chamber when the fight is won, stows the loot, and leaves the squad where it stood', () => {
    let i = reachFight('b');
    const f = wonFight(i, hollow());
    const hunter = f.units.find((u) => u.id === 'hunter')!;
    const spot = hollow().hexes.find((h) => !f.units.some((u) => hexEquals(u.hex, h)))!;
    hunter.hex = spot;
    const r = applyChamberFight(i, hollow(), f);
    expect(r.outcome).toBe('won');
    expect(r.inside.corpse.cleared).toContain('b');
    expect(slotsOf(r.inside.corpse, 'hunter')).toEqual(hollow().fight!.loot);
    expect(hexEquals(r.inside.corpse.at, spot)).toBe(true);
    expect(r.inside.corpse.chamber).toBe('b');
    const tokens = corpseTokens(r.inside.world, r.inside.corpse);
    expect(hexKey(tokens.find((t) => t.kind === 'brewer')!.hex)).toBe(hexKey(f.units.find((u) => u.id === 'brewer')!.hex));
    // Walking back in does not start it again.
    i = walk(r.inside, map.mouth).inside;
    const again = walk(i, hollow().hexes[0]);
    expect(again.events.some((e) => e.kind === 'fight')).toBe(false);
  });

  it('retreats only from a doorway, and walking out of the chamber is the retreat', () => {
    const i = reachFight('b', ['hunter']);
    let s = startChamberFight(i.world, i.corpse, hollow(), 1);
    // The Hunter stands in the chamber: no way out from there.
    expect(inB(unitById(s, 'hunter')!.hex)).toBe(true);
    expect(canRetreatFrom(s, unitById(s, 'hunter')!.hex)).toBe(false);
    expect(heroChoice(s, { type: 'retreat' })).toEqual({ why: 'Not in a doorway' });
    // Told to retreat, the squad heads for a doorway and leaves by it.
    for (let n = 0; n < 200 && s.phase === 'plan'; n++) s = autoTurn(s, { retreat: true }).state;
    expect(s.phase).toBe('retreated');
    expect(s.exits!.some((h) => hexEquals(h, unitById(s, 'hunter')!.hex))).toBe(true);
    const r = applyChamberFight(i, hollow(), s);
    expect(r.outcome).toBe('left');
    expect(inB(r.inside.corpse.at)).toBe(false);
    expect(r.inside.corpse.chamber).toBe('a');
    expect(r.inside.corpse.cleared).not.toContain('b');
    // The creature waits: walking back in starts the fight again.
    const back = walk(r.inside, hollow().at!);
    expect(back.events.some((e) => e.kind === 'fight' && e.chamber.id === 'b')).toBe(true);
  });

  it('walks everyone out of the chamber with the hero who left, and out after a draw too', () => {
    const i = reachFight('b', ['hunter', 'brewer', 'spotter']);
    const f = startChamberFight(i.world, i.corpse, hollow(), 1);
    // The Brewer left by a doorway while the others were still in the chamber.
    const door = f.exits![0];
    const inside = hollow().hexes.filter((h) => !f.units.some((u) => hexEquals(u.hex, h)));
    unitById(f, 'brewer')!.hex = door;
    unitById(f, 'hunter')!.hex = inside[0];
    unitById(f, 'spotter')!.hex = inside[1];
    f.phase = 'retreated';
    const r = applyChamberFight(i, hollow(), f);
    expect(hexEquals(r.inside.corpse.at, door)).toBe(true);
    const tokens = corpseTokens(r.inside.world, r.inside.corpse);
    for (const t of tokens) expect(inB(t.hex), t.kind).toBe(false);
    expect(new Set(tokens.map((t) => hexKey(t.hex))).size).toBe(tokens.length);

    const drawn = startChamberFight(i.world, i.corpse, hollow(), 1);
    drawn.phase = 'draw';
    const d = applyChamberFight(i, hollow(), drawn);
    expect(d.outcome).toBe('left');
    expect(inB(d.inside.corpse.at)).toBe(false);
    expect(d.inside.corpse.cleared).not.toContain('b');
  });

  it('loses a fallen hero and what they carried, and everything when the whole crew falls', () => {
    let i = reachFight('b');
    i = { ...i, corpse: { ...i.corpse, slots: { hunter: ['c-resin'], brewer: ['c-sap'] }, pack: ['g-bone'] } };
    const f = wonFight(i, hollow());
    f.units.find((u) => u.id === 'brewer')!.alive = false;
    const r = applyChamberFight(i, hollow(), f);
    expect(r.inside.world.squad.map((m) => m.kind)).toEqual(['hunter']);
    expect(holderOf(r.inside.corpse, 'c-sap')).toBeNull();
    expect(holderOf(r.inside.corpse, 'c-resin')).toBe('hunter');
    expect(r.inside.corpse.pack).toContain('g-bone');

    const lost = startChamberFight(i.world, i.corpse, hollow(), 1);
    for (const u of lost.units) if (u.side === 'hero') u.alive = false;
    lost.phase = 'lost';
    const l = applyChamberFight(i, hollow(), lost);
    expect(l.outcome).toBe('lost');
    expect(l.inside.world.squad).toEqual([]);
    expect(l.inside.corpse.pack).toEqual([]);
    expect(l.inside.corpse.slots).toEqual({});
  });

  it('plays each fight to a win in place, Hunter and Brewer at full health, by the automatic turn planner', () => {
    for (const ch of map.chambers.filter((c) => c.fight)) {
      const i = reachFight(ch.id);
      let s = startChamberFight(i.world, i.corpse, ch, 11);
      for (let n = 0; n < 2000 && s.phase === 'plan'; n++) s = autoTurn(s).state;
      expect(s.phase, ch.name).toBe('won');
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
    const twice = (i: Inside) => {
      const first = walk(i, resin.hex);
      const second = walk(first.inside, resin.hex);
      return { inside: second.inside, events: [...first.events, ...second.events] };
    };
    const hunter = twice(goIn());
    expect(hunter.events.filter((e) => e.kind === 'find').map((e) => e.kind === 'find' && e.item)).toEqual(['c-resin']);
    const brewer = twice(goIn(['hunter', 'brewer'], 'brewer'));
    expect(brewer.events.filter((e) => e.kind === 'find').map((e) => e.kind === 'find' && e.item)).toEqual(['c-resin', herbId('c-resin')]);
    expect(slotsOf(brewer.inside.corpse, 'brewer')).toEqual(['c-resin', herbId('c-resin')]);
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
    i = { ...i, world: { ...i.world, squad: i.world.squad.map((m) => ({ ...m, hp: 1 })) }, corpse: { ...i.corpse, explored: map.board.cells.map((c) => hexKey(c.hex)), cleared: ['b', 'd', 'f', 'j'], at: neighbors(vent).find((n) => chamberAt(n)?.id === 'h' && cellAt(map.board, n)!.terrain !== 'spores')!, chamber: 'h' } };
    const r = stepInside(i, vent);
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
    const hunter = goIn(['hunter', 'brewer'], 'hunter');
    const tracks = corpseTracks(hunter.world, hunter.corpse);
    expect(tracks.some((h) => hexEquals(h, chamberById('b')!.at!))).toBe(true);
    for (const h of tracks) expect(isSeen(hunter.corpse, h)).toBe(false);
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
      for (let guard = 0; guard < 5 && !hexEquals(i.corpse.at, target); guard++) {
        const r = walk(i, target);
        i = r.inside;
        for (const e of r.events) {
          if (e.kind === 'card') cards.push(e.chamber.id);
          if (e.kind === 'moment') moments.push(e.moment);
          if (e.kind === 'fight') {
            const r = applyChamberFight(i, e.chamber, wonFight(i, e.chamber));
            i = r.inside;
            won.push(...r.moments);
          }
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

  it('keeps a chamber fight waiting, and drops it once that chamber is cleared', () => {
    const snap = { ...insideSnap(), fight: { enc: fightId('b'), seed: 42 } };
    expect(reload(snap)!.fight).toEqual({ enc: fightId('b'), seed: 42 });
    const cleared = { ...snap, corpse: { ...snap.corpse!, cleared: ['b'] } };
    expect(reload(cleared)!.fight).toBeNull();
    // An overworld beast is not waiting while the squad is inside.
    expect(reload({ ...snap, fight: { enc: WORLD.encounters[0].id, seed: 1 } })!.fight).toBeNull();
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
