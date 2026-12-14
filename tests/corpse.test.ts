import { describe, expect, it } from 'vitest';
import { cellAt } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { heroGear, newCamp, recruit } from '../src/camp/camp';
import {
  allEntered,
  applyChamberFight,
  applyItem,
  bank,
  chamberAt,
  chamberById,
  corpsePath,
  corpseSight,
  corpseTracks,
  enterCorpse,
  fightId,
  holderOf,
  isSeen,
  knownChambers,
  moveItem,
  newCorpse,
  pathOut,
  slotsOf,
  startChamberFight,
  stepInside,
  stow,
  touchBloom,
  walkOut,
  type CorpseState,
  type Inside,
  type StepEvent,
} from '../src/corpse/corpse';
import { MOSSBACK, MOSSBACK_MAP, ROOM_TYPES, ZONES, herbId, type Chamber } from '../src/corpse/mossback';
import { autoPlanHeroes } from '../src/fight/autoplay';
import { resolveRound } from '../src/fight/resolve';
import { FIGHT, UNIT_KINDS, type KindId } from '../src/fight/rules';
import type { FightState } from '../src/fight/state';
import { newArena } from '../src/fight/testFight';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';
import { WORLD } from '../src/overworld/map';
import { canEnterHill, newOverworld, withHeroes, type OverworldState } from '../src/overworld/world';
import { buryFallen, decode, encode, freshSnapshot, loadGame, memoryStore, saveGame, type Snapshot } from '../src/save/save';

const map = MOSSBACK_MAP;

function squad(kinds: KindId[] = ['hunter', 'brewer'], leader: KindId = kinds[0]): OverworldState {
  const camp = recruit(recruit(newCamp(), 'brewer'), 'spotter');
  return withHeroes(newOverworld(['hunter']), kinds.map((kind) => ({ kind, gear: heroGear(camp, kind) })), leader);
}

function goIn(kinds?: KindId[], leader?: KindId): Inside {
  const world = squad(kinds, leader);
  return { world, corpse: enterCorpse(world, newCorpse(5)) };
}

/**
 * Walks toward a hex the way the screen does, step by step, stopping when a fight starts. When the hex is still in
 * fog it walks to the seen hex of the same chamber nearest to it first, as a player would. Returns every event.
 */
function walk(i: Inside, to: Hex): { inside: Inside; events: StepEvent[] } {
  let goal = to;
  if (!isSeen(i.corpse, to)) {
    const ch = chamberAt(to);
    const near = (list: Hex[]) => list.filter((h) => isSeen(i.corpse, h) && corpsePath(i.corpse, h)).sort((a, b) => hexDistance(a, to) - hexDistance(b, to));
    const inChamber = near(ch?.hexes ?? []);
    const anywhere = near(map.board.cells.map((c) => c.hex));
    if (inChamber.length) goal = inChamber[0];
    else if (anywhere.length) goal = anywhere[0];
  }
  const path = corpsePath(i.corpse, goal);
  expect(path, `no path to ${hexKey(goal)}`).not.toBeNull();
  const events: StepEvent[] = [];
  for (const h of path!) {
    const r = stepInside(i, h);
    i = r.inside;
    events.push(...r.events);
    if (r.events.some((e) => e.kind === 'fight')) break;
  }
  return { inside: i, events };
}

/** A won fight: every creature down, the heroes as they started. */
function wonFight(i: Inside, ch: Chamber): FightState {
  const s = startChamberFight(i.world, ch, 1);
  for (const u of s.units) if (u.side === 'foe') u.alive = false;
  s.phase = 'won';
  return s;
}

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

describe('chambers and fights', () => {
  it('starts the waiting fight as the leader walks into a thicket, with the leader striking first', () => {
    let i = goIn();
    const hollow = chamberById('b')!;
    const r = walk(i, hollow.hexes.find((h) => isSeen(i.corpse, h))!);
    i = r.inside;
    expect(r.events.some((e) => e.kind === 'fight' && e.chamber.id === 'b')).toBe(true);
    expect(i.corpse.chamber).toBe('b');
    const fight = startChamberFight(i.world, hollow, 3);
    expect(fight.units.find((u) => u.id === 'hunter')!.firstStrike).toBe(FIGHT.leaderFirstStrike);
    expect(fight.units.find((u) => u.id === 'brewer')!.firstStrike).toBeFalsy();
  });

  it('clears a chamber when the fight is won and stows the loot', () => {
    let i = goIn();
    i = walk(i, chamberById('b')!.hexes.find((h) => isSeen(i.corpse, h))!).inside;
    const r = applyChamberFight(i, chamberById('b')!, wonFight(i, chamberById('b')!));
    expect(r.outcome).toBe('won');
    expect(r.inside.corpse.cleared).toContain('b');
    expect(slotsOf(r.inside.corpse, 'hunter')).toEqual(chamberById('b')!.fight!.loot);
    // Walking back in does not start it again.
    const back = walk(r.inside, map.mouth).inside;
    const again = walk(back, chamberById('b')!.hexes[0]);
    expect(again.events.some((e) => e.kind === 'fight')).toBe(false);
  });

  it('pulls the squad back one chamber on a retreat, and the creatures wait', () => {
    let i = goIn();
    i = walk(i, chamberById('b')!.hexes.find((h) => isSeen(i.corpse, h))!).inside;
    const f = startChamberFight(i.world, chamberById('b')!, 1);
    f.phase = 'retreated';
    const r = applyChamberFight(i, chamberById('b')!, f);
    expect(r.outcome).toBe('pulledBack');
    expect(r.inside.corpse.chamber).toBe('a');
    expect(chamberAt(r.inside.corpse.at)?.id).toBe('a');
    expect(r.inside.corpse.cleared).not.toContain('b');
  });

  it('loses a fallen hero and what they carried, and everything when the whole crew falls', () => {
    let i = goIn();
    i = { ...i, corpse: stow(i.world, stow(i.world, i.corpse, 'c-resin').corpse, 'c-sap').corpse };
    i = { ...i, corpse: moveItem(i.world, i.corpse, 'c-sap', 'brewer') };
    i = { ...i, corpse: { ...i.corpse, pack: ['g-bone'] } };
    i = walk(i, chamberById('b')!.hexes.find((h) => isSeen(i.corpse, h))!).inside;
    const f = wonFight(i, chamberById('b')!);
    f.units.find((u) => u.id === 'brewer')!.alive = false;
    const r = applyChamberFight(i, chamberById('b')!, f);
    expect(r.inside.world.squad.map((m) => m.kind)).toEqual(['hunter']);
    expect(holderOf(r.inside.corpse, 'c-sap')).toBeNull();
    expect(holderOf(r.inside.corpse, 'c-resin')).toBe('hunter');
    expect(r.inside.corpse.pack).toContain('g-bone');

    const lost = startChamberFight(i.world, chamberById('b')!, 1);
    for (const u of lost.units) if (u.side === 'hero') u.alive = false;
    lost.phase = 'lost';
    const l = applyChamberFight(i, chamberById('b')!, lost);
    expect(l.outcome).toBe('lost');
    expect(l.inside.world.squad).toEqual([]);
    expect(l.inside.corpse.pack).toEqual([]);
    expect(l.inside.corpse.slots).toEqual({});
  });

  it('plays each fight to a win with a plain planner, Hunter and Brewer at full health', () => {
    const i = goIn();
    for (const ch of map.chambers.filter((c) => c.fight)) {
      let s = startChamberFight(i.world, ch, 11);
      for (let n = 0; n < 25 && s.phase === 'plan'; n++) {
        autoPlanHeroes(s);
        s = resolveRound(s).state;
      }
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
