import { describe, expect, it } from 'vitest';
import { bury, leaveCamp, newCamp, recruit, returnHome, setArmor, setGoal, toggleGoing, type CampState } from '../src/camp/camp';
import { chamberAt, chamberById, fightId, groundAt, type CorpseState, type Inside } from '../src/corpse/corpse';
import { ensureDungeon, leaderTurn, playOthers, playTurn } from '../src/corpse/dungeon';
import { MOSSBACK, MOSSBACK_MAP } from '../src/corpse/mossback';
import { hexEquals, hexKey } from '../src/hex/hex';
import { getAway, reachFight, winNow } from './mossbackWalk';
import { WORLD } from '../src/overworld/map';
import { findPath, newOverworld, stepTo, withHeroes } from '../src/overworld/world';
import {
  SAVE_KEY,
  buryFallen,
  decode,
  encode,
  fightSeed,
  freshSnapshot,
  loadGame,
  memoryStore,
  saveGame,
  clearGame,
  type Snapshot,
} from '../src/save/save';

/** The saved game as a fresh page load would find it. */
function reload(snap: Snapshot): Snapshot | null {
  const store = memoryStore();
  saveGame(store, snap);
  return loadGame(store);
}

function fullCamp(): CampState {
  return toggleGoing(toggleGoing(recruit(recruit(newCamp(), 'brewer'), 'spotter'), 'brewer'), 'spotter');
}

/** The squad leaves camp, as App.leave does, and the game is saved. */
function leave(snap: Snapshot): Snapshot {
  const out = leaveCamp(snap.camp);
  return { ...snap, camp: out.camp, world: withHeroes(snap.world, out.heroes, out.leader), out: true };
}

describe('reading a save', () => {
  it('starts a new game when there is no save', () => {
    expect(loadGame(memoryStore())).toBeNull();
  });

  it('reads a save from before milestone 19, keeping where the squad stood and dropping fog, beasts and the waiting fight', () => {
    const snap = leave({ ...freshSnapshot(), camp: fullCamp() });
    const where = findPath(WORLD.camp, WORLD.hill)![2];
    const old = JSON.parse(encode(snap));
    old.world.at = where;
    old.world.explored = ['1,5', '0,0'];
    old.world.defeated = ['boar-camp'];
    old.world.trail = [old.world.at, { q: 0, r: 0 }];
    old.fights = 2;
    old.fight = { enc: 'deer-edge', seed: 134 };
    const back = decode(JSON.stringify(old))!;
    expect(back).not.toBeNull();
    expect(back.out).toBe(true);
    expect(back.world).toEqual({ ...snap.world, at: where });
    expect(back).not.toHaveProperty('fight');
    // The fight count still seeds the Mossback, so a game keeps the corpse it had.
    expect(back.fights).toBe(2);
  });

  it('keeps the hex the squad stood on, and puts a squad that cannot stand where it was back at camp', () => {
    const snap = leave(freshSnapshot());
    expect(reload({ ...snap, world: stepTo(snap.world, WORLD.hill) })!.world.at).toEqual(WORLD.hill);
    const bad = JSON.parse(encode(snap));
    bad.world.at = { q: 40, r: 40 };
    expect(decode(JSON.stringify(bad))!.world.at).toEqual(WORLD.camp);
    const boulder = WORLD.board.cells.find((c) => c.terrain === 'stone')!.hex;
    bad.world.at = boulder;
    expect(decode(JSON.stringify(bad))!.world.at).toEqual(WORLD.camp);
    bad.world.at = 'camp';
    expect(decode(JSON.stringify(bad))!.world.at).toEqual(WORLD.camp);
  });

  it('gives back what was written', () => {
    const snap = freshSnapshot();
    expect(reload(snap)).toEqual(snap);
  });

  it('ignores a save it cannot read instead of breaking', () => {
    expect(decode('not json')).toBeNull();
    expect(decode('{}')).toBeNull();
    expect(decode('null')).toBeNull();
    expect(decode(JSON.stringify({ ...freshSnapshot(), version: 99 }))).toBeNull();
    expect(decode(JSON.stringify({ ...freshSnapshot(), camp: { roster: ['dragon'] } }))).toBeNull();
    expect(decode(encode(freshSnapshot()).slice(0, 40))).toBeNull();
  });

  it('uses one slot under one key and can be erased for a restart', () => {
    const store = memoryStore();
    saveGame(store, freshSnapshot());
    expect(store.read()).not.toBeNull();
    clearGame(store);
    expect(loadGame(store)).toBeNull();
    expect(SAVE_KEY).toContain('gardener-of-giants-claude');
  });
});

describe('saving at camp', () => {
  it('keeps every change made there', () => {
    let snap = freshSnapshot();
    snap = { ...snap, camp: setGoal(recruit(snap.camp, 'brewer'), 'emberSpear') };
    snap = { ...snap, camp: setArmor(snap.camp, 'hunter', 'paddedHide') };
    const back = reload(snap)!;
    expect(back.out).toBe(false);
    expect(back.camp.roster).toEqual(['hunter', 'brewer']);
    expect(back.camp.goal).toBe('emberSpear');
    expect(back.camp.loadouts.hunter?.armor).toBe('paddedHide');
  });

  it('puts you back at camp with the squad healed and the stockpile as it was', () => {
    const back = reload(freshSnapshot())!;
    expect(back.camp.resources).toEqual(newCamp().resources);
    expect(back.world.squad.every((m) => m.hp === m.maxHp)).toBe(true);
  });

  it('saves the squad home after a trip, with fallen heroes gone', () => {
    const c0 = fullCamp();
    const sent = leave({ ...freshSnapshot(), camp: c0 });
    const home = returnHome(sent.camp, [{ kind: 'hunter' }, { kind: 'brewer', stock: { bomb: 1, salve: 0 } }]);
    const back = reload({ ...sent, camp: home, out: false })!;
    expect(back.out).toBe(false);
    expect(back.camp.roster).toEqual(c0.going.filter((h) => h !== 'spotter'));
  });
});

describe('saving on the overland', () => {
  it('saves when the squad leaves camp, and a reload finds the squad out on the map at camp', () => {
    const snap = leave({ ...freshSnapshot(), camp: fullCamp() });
    const back = reload(snap)!;
    expect(back.out).toBe(true);
    expect(back.world.squad.map((m) => m.kind)).toEqual(snap.world.squad.map((m) => m.kind));
    expect(back.world.at).toEqual(WORLD.camp);
  });

  it('keeps the flasks drawn from the stockpile when the squad left', () => {
    const c = fullCamp();
    const snap = leave({ ...freshSnapshot(), camp: c });
    const back = reload(snap)!;
    expect(back.camp.resources).toEqual(snap.camp.resources);
    expect(back.world.squad.find((m) => m.kind === 'brewer')?.gear?.stock).toEqual({ bomb: c.kit.bombs, salve: c.kit.salves });
  });

  it('keeps wounds carried out of the Mossback', () => {
    const snap = leave(freshSnapshot());
    const hurt = { ...snap, world: { ...stepTo(snap.world, WORLD.hill), squad: snap.world.squad.map((m) => ({ ...m, hp: 3 })) } };
    const back = reload(hurt)!;
    expect(back.world.squad[0].hp).toBe(3);
    expect(back.world.at).toEqual(WORLD.hill);
  });

  it('counts fights so each one gets its own seed', () => {
    expect(new Set([1, 2, 3, 4].map(fightSeed)).size).toBe(4);
  });
});

describe('deaths are saved at once', () => {
  function outThree(): Snapshot {
    return leave({ ...freshSnapshot(), camp: setArmor(fullCamp(), 'brewer', 'paddedHide') });
  }

  it('takes a fallen hero out of the roster and the squad', () => {
    const snap = outThree();
    expect(snap.camp.going).toEqual(['hunter', 'brewer', 'spotter']);
    const back = reload(buryFallen(snap, ['brewer']))!;
    expect(back.camp.roster).toEqual(['hunter', 'spotter']);
    expect(back.world.squad.map((m) => m.kind)).toEqual(['hunter', 'spotter']);
    expect(back.out).toBe(true);
  });

  it('cannot be undone by reloading and the dead hero keeps nothing', () => {
    const buried = reload(buryFallen(outThree(), ['brewer']))!;
    expect(buried.camp.loadouts.brewer?.armor).toBeNull();
    expect(buried.camp.going).not.toContain('brewer');
    const twice = reload(buryFallen(buried, ['brewer']))!;
    expect(twice.camp.roster).toEqual(buried.camp.roster);
  });

  it('hands the lead to the next hero when the leader falls', () => {
    const snap = outThree();
    const back = reload(buryFallen({ ...snap, world: { ...snap.world, leader: 'hunter' } }, ['hunter']))!;
    expect(back.world.leader).toBe(back.world.squad[0].kind);
    expect(back.camp.leader).toBe(back.camp.going[0]);
  });

  it('puts the squad back at camp when everyone who went out has fallen', () => {
    const c = fullCamp();
    const snap = leave({ ...freshSnapshot(), camp: { ...c, going: ['hunter', 'brewer'], leader: 'hunter' } });
    const back = reload(buryFallen(snap, ['hunter', 'brewer']))!;
    expect(back.out).toBe(false);
    // The Spotter waited at camp, so the game goes on with them.
    expect(back.camp.roster).toEqual(['spotter']);
    expect(back.camp.going).toEqual(['spotter']);
    expect(back.camp.leader).toBe('spotter');
  });

  it('is game over on reload when nobody is left anywhere', () => {
    const snap = leave(freshSnapshot());
    const back = reload(buryFallen(snap, ['hunter']))!;
    expect(back.out).toBe(false);
    expect(back.camp.roster).toEqual([]);
  });

  it('lets a lone survivor carry on and come home', () => {
    const snap = leave({ ...freshSnapshot(), camp: fullCamp() });
    const buried = buryFallen(snap, ['hunter', 'spotter']);
    const home = returnHome(buried.camp, buried.world.squad.map((m) => ({ kind: m.kind, stock: m.gear?.stock })));
    expect(home.roster).toEqual(['brewer']);
    expect(home.going).toEqual(['brewer']);
  });

  it('lets bury ignore heroes who are not on the roster', () => {
    const c = newCamp();
    expect(bury(c, ['brewer'])).toBe(c);
  });
});

describe('a game over restart', () => {
  it('starts again from one Hunter once the save is cleared', () => {
    const store = memoryStore();
    saveGame(store, buryFallen(leave(freshSnapshot()), ['hunter']));
    expect(loadGame(store)!.camp.roster).toEqual([]);
    clearGame(store);
    expect(loadGame(store) ?? freshSnapshot()).toEqual(freshSnapshot());
  });
});

describe('a full outing and a reload at every save point', () => {
  it('lands where the rules say each time', () => {
    const store = memoryStore();
    let snap = freshSnapshot();
    saveGame(store, snap);
    expect(loadGame(store)!.out).toBe(false); // at camp

    snap = leave(snap);
    saveGame(store, snap);
    expect(loadGame(store)).toMatchObject({ out: true, world: { at: WORLD.camp } }); // out on the map

    snap = { ...snap, world: stepTo(snap.world, WORLD.hill) };
    saveGame(store, snap);
    expect(loadGame(store)).toMatchObject({ out: true, world: { at: WORLD.hill } }); // on the hill

    const home = returnHome(snap.camp, snap.world.squad.map((m) => ({ kind: m.kind })));
    saveGame(store, { ...snap, camp: home, out: false });
    expect(loadGame(store)).toMatchObject({ out: false }); // home again
  });
});

describe('a new world matches a loaded one', () => {
  it('has the same shape, so nothing is lost on the way through JSON', () => {
    const snap = freshSnapshot();
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
    expect(newOverworld(['hunter'])).toEqual(snap.world);
  });
});

describe('the open dungeon in a save (milestone 16)', () => {
  /** The game as it stands with the squad inside, saved at a checkpoint. */
  const insideSnap = (i: Inside): Snapshot => ({ ...freshSnapshot(), camp: fullCamp(), world: i.world, out: true, inside: true, corpse: i.corpse, fights: 1 });

  it('saves every hero and creature as a fight begins, and a reload carries on exactly from there', () => {
    const i = reachFight('b');
    const back = reload(insideSnap(i))!;
    expect(back.corpse!.dungeon).toEqual(i.corpse.dungeon);
    const again: Inside = ensureDungeon({ world: back.world, corpse: back.corpse! });
    expect(again.corpse.dungeon).toEqual(i.corpse.dungeon);
    // The next turns play the same from the reload as from where it was saved.
    const play = (x: Inside) => (leaderTurn(x) ? playTurn(x, { type: 'wait' }) : playOthers(x)).inside.corpse.dungeon;
    expect(play(again)).toEqual(play(i));
  });

  it('keeps a death in the middle of a fight, and carries on with whoever is left', () => {
    const i = reachFight('b', ['hunter', 'brewer', 'spotter']);
    const back = reload(buryFallen(insideSnap(i), ['brewer']))!;
    expect(back.world.squad.map((m) => m.kind)).toEqual(['hunter', 'spotter']);
    const again = ensureDungeon({ world: back.world, corpse: back.corpse! });
    const heroes = again.corpse.dungeon!.units.filter((u) => u.side === 'hero' && u.alive);
    expect(heroes.map((u) => u.id).sort()).toEqual(['hunter', 'spotter']);
    expect(again.corpse.dungeon!.awake).toEqual(['b']);
    expect(heroes.find((u) => u.id === 'hunter')!.hex).toEqual(back.corpse!.at);
  });

  it('after getting away, saves the creatures back at home and still waiting, and drops any old waiting fight', () => {
    const out = getAway(reachFight('b', ['hunter']), 'c');
    expect(out.events.some((e) => e.kind === 'left')).toBe(true);
    const raw = JSON.parse(encode(insideSnap(out.inside)));
    raw.fight = { enc: fightId('b'), seed: 1 };
    const back = decode(JSON.stringify(raw))!;
    expect(back).not.toHaveProperty('fight');
    expect(chamberAt(back.corpse!.at)?.id).toBe('c');
    expect(back.corpse!.cleared).not.toContain('b');
    expect(back.corpse!.dungeon!.awake).toEqual([]);
    expect(back.corpse!.dungeon!.units.some((u) => u.id === 'b:mossBoar' && u.alive)).toBe(true);
  });

  it('drops the dungeon once the squad is out, so the next trip in starts it fresh', () => {
    const i = reachFight('b');
    const back = reload({ ...insideSnap(i), inside: false })!;
    expect(back.corpse!.dungeon).toBeUndefined();
  });
});

describe('saved chamber state on the reshaped Mossback (milestone 14)', () => {
  const insideSnap = (i: Inside): Snapshot => ({ ...freshSnapshot(), camp: fullCamp(), world: i.world, out: true, inside: true, corpse: i.corpse, fights: 1 });

  it('marks a corpse with the drawing of the map it was saved on, and keeps it through a reload', () => {
    const i = reachFight('d');
    expect(i.corpse.shape).toBe(MOSSBACK.shape);
    const back = reload(insideSnap(i))!;
    expect(back.corpse).toEqual(i.corpse);
  });

  it('keeps cleared chambers, the heart hollow\'s settled pollen and the lifted fog across a reload', () => {
    const i = reachFight('j');
    const ch = chamberById('j')!;
    const won = winNow(i).inside;
    const back = reload(insideSnap(won))!;
    expect(back.corpse!.cleared).toEqual(['b', 'd', 'f', 'j']);
    const cloud = MOSSBACK_MAP.board.cells.find((c) => c.terrain === 'pollen')!.hex;
    expect(groundAt(back.corpse!, cloud)).toBe('heartFloor');
    // The fog lifts by sight only (step F1): whatever was seen of the heart hollow stays seen.
    expect(ch.hexes.some((h) => back.corpse!.explored.includes(hexKey(h)))).toBe(true);
    expect(back.corpse!.explored).toEqual(won.corpse.explored);
  });

  it('moves a squad saved inside the old, smaller map to the mouth of this one, keeping what it cleared and carried', () => {
    // A save from milestone 13: no shape, hexes from the 13 by 25 map, and a fight waiting in the log slope.
    const i = reachFight('d');
    const old: CorpseState = { ...i.corpse, at: { q: 2, r: -3 }, trail: [{ q: 2, r: -3 }, { q: 2, r: -2 }], explored: ['2,-3', '2,-2', '9,9'], slots: { hunter: ['c-resin'] }, pack: ['g-bone'] };
    delete old.shape;
    const raw = JSON.parse(encode(insideSnap({ ...i, corpse: old })));
    raw.fight = { enc: fightId('d'), seed: 5 };
    const back = decode(JSON.stringify(raw))!;
    const c = back.corpse!;
    expect(c.shape).toBe(MOSSBACK.shape);
    expect(hexEquals(c.at, MOSSBACK_MAP.mouth)).toBe(true);
    expect(c.trail).toEqual([MOSSBACK_MAP.mouth]);
    expect(c.chamber).toBe('a');
    expect(c.cleared).toEqual(old.cleared);
    expect(c.entered).toEqual(old.entered);
    expect(c.taken).toEqual(old.taken);
    expect(c.slots).toEqual({ hunter: ['c-resin'] });
    expect(c.pack).toEqual(['g-bone']);
    // The fog is lifted over the chambers it had walked into, and nowhere else.
    for (const id of old.entered) for (const h of chamberById(id)!.hexes) expect(c.explored).toContain(hexKey(h));
    for (const h of chamberById('k')!.hexes) expect(c.explored).not.toContain(hexKey(h));
    // The fight that was waiting is dropped: the squad no longer stands where it began. Walking back in starts it.
    expect(back.inside).toBe(true);
    expect(back).not.toHaveProperty('fight');
    // Out on the overworld an old corpse is reshaped too, and nothing else changes.
    const outside = decode(JSON.stringify({ ...raw, inside: false, fight: null }))!;
    expect(outside.corpse!.shape).toBe(MOSSBACK.shape);
    expect(outside.corpse!.cleared).toEqual(old.cleared);
  });
});
