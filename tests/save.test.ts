import { describe, expect, it } from 'vitest';
import { bury, leaveCamp, newCamp, recruit, returnHome, setArmor, setGoal, toggleGoing, type CampState } from '../src/camp/camp';
import { autoPlanHeroes } from '../src/fight/autoplay';
import { resolveRound } from '../src/fight/resolve';
import type { FightState } from '../src/fight/state';
import { TERRAIN } from '../src/board/terrain';
import { applyChamberFight, beginChamberFight, chamberAt, chamberById, fightId, groundAt, startChamberFight, type CorpseState, type Inside } from '../src/corpse/corpse';
import { MOSSBACK, MOSSBACK_MAP } from '../src/corpse/mossback';
import { autoTurn } from '../src/fight/turns';
import { hexEquals, hexKey } from '../src/hex/hex';
import { reachFight, wonFight } from './mossbackWalk';
import { WORLD } from '../src/overworld/map';
import { applyFight, encounterAt, newOverworld, startEncounter, withHeroes } from '../src/overworld/world';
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
  return { ...snap, camp: out.camp, world: withHeroes(snap.world, out.heroes, out.leader), out: true, fight: null };
}

function playOut(s: FightState): FightState {
  for (let i = 0; i < 25 && s.phase === 'plan'; i++) {
    autoPlanHeroes(s);
    s = resolveRound(s).state;
  }
  return s;
}

describe('reading a save', () => {
  it('starts a new game when there is no save', () => {
    expect(loadGame(memoryStore())).toBeNull();
  });

  it('reads a save from before milestone 15, dropping the overworld trail now that the squad is one token', () => {
    const snap = leave({ ...freshSnapshot(), camp: fullCamp() });
    const old = JSON.parse(encode(snap));
    old.world.trail = [old.world.at, { q: 0, r: 0 }];
    const back = decode(JSON.stringify(old))!;
    expect(back).not.toBeNull();
    expect(back.world).not.toHaveProperty('trail');
    expect(back.world).toEqual(snap.world);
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

describe('saving on the overworld', () => {
  it('saves when the squad leaves camp, and a reload finds the squad out on the map', () => {
    const snap = leave({ ...freshSnapshot(), camp: fullCamp() });
    const back = reload(snap)!;
    expect(back.out).toBe(true);
    expect(back.fight).toBeNull();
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

  it('saves after a won fight with the beast beaten and the wounds kept', () => {
    let snap = leave(freshSnapshot());
    const enc = WORLD.encounters.find((e) => e.id === 'boar-camp')!;
    const world = snap.world;
    const end = playOut(startEncounter(world, enc, fightSeed(1)));
    expect(end.phase).toBe('won');
    const { state } = applyFight(world, enc, end);
    snap = { ...snap, world: state, fight: null };
    const back = reload(snap)!;
    expect(back.out).toBe(true);
    expect(back.world.defeated).toContain('boar-camp');
    expect(back.world.squad[0].hp).toBe(state.squad[0].hp);
    expect(back.world.at).toEqual(enc.hex);
  });
});

describe('closing the tab in a fight', () => {
  /** A squad stopped one hex short of the boar by camp, with the fight begun and saved. */
  function inFight(): { snap: Snapshot; enc: (typeof WORLD.encounters)[number] } {
    const enc = WORLD.encounters.find((e) => e.id === 'boar-camp')!;
    const out = leave({ ...freshSnapshot(), camp: fullCamp() });
    return { enc, snap: { ...out, fights: 1, fight: { enc: enc.id, seed: fightSeed(1) } } };
  }

  it('saves the fight as waiting, so a reload goes back to its start', () => {
    const { snap, enc } = inFight();
    const back = reload(snap)!;
    expect(back.out).toBe(true);
    expect(back.fight).toEqual({ enc: enc.id, seed: fightSeed(1) });
    // The fight that starts again is the same one: same seed, same squad, same wounds.
    const first = startEncounter(snap.world, enc, snap.fight!.seed);
    const again = startEncounter(back.world, enc, back.fight!.seed);
    expect(again).toEqual(first);
  });

  it('does not keep anything that happened inside the fight except deaths', () => {
    const { snap, enc } = inFight();
    // Round one is played but nothing is saved: the save still says the fight is at its start.
    const mid = startEncounter(snap.world, enc, snap.fight!.seed);
    autoPlanHeroes(mid);
    resolveRound(mid);
    const back = reload(snap)!;
    expect(back.world.squad.map((m) => m.hp)).toEqual(snap.world.squad.map((m) => m.hp));
    expect(back.world.defeated).toEqual([]);
  });

  it('counts fights so each one gets its own seed', () => {
    expect(new Set([1, 2, 3, 4].map(fightSeed)).size).toBe(4);
    const { snap } = inFight();
    expect(reload(snap)!.fights).toBe(1);
  });

  it('drops a waiting fight that names a beast that is not there or is already beaten', () => {
    const { snap } = inFight();
    expect(reload({ ...snap, fight: { enc: 'nothing', seed: 1 } })!.fight).toBeNull();
    expect(reload({ ...snap, world: { ...snap.world, defeated: ['boar-camp'] } })!.fight).toBeNull();
  });

  it('never keeps a waiting fight at camp', () => {
    const { snap } = inFight();
    expect(reload({ ...snap, out: false })!.fight).toBeNull();
  });
});

describe('deaths are saved at once', () => {
  function outThree(): Snapshot {
    const snap = leave({ ...freshSnapshot(), camp: setArmor(fullCamp(), 'brewer', 'paddedHide') });
    return { ...snap, fights: 1, fight: { enc: 'boar-camp', seed: fightSeed(1) } };
  }

  it('takes a fallen hero out of the roster, the squad and the waiting fight', () => {
    const snap = outThree();
    expect(snap.camp.going).toEqual(['hunter', 'brewer', 'spotter']);
    const back = reload(buryFallen(snap, ['brewer']))!;
    expect(back.camp.roster).toEqual(['hunter', 'spotter']);
    expect(back.world.squad.map((m) => m.kind)).toEqual(['hunter', 'spotter']);
    // The fight that starts again is fought by whoever is left.
    expect(back.out).toBe(true);
    expect(back.fight).not.toBeNull();
    const enc = encounterAt(back.world, WORLD.encounters.find((e) => e.id === 'boar-camp')!.hex)!;
    expect(startEncounter(back.world, enc, back.fight!.seed).units.filter((u) => u.side === 'hero').map((u) => u.id)).toEqual(['hunter', 'spotter']);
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

  it('puts the squad back at camp, with the fight over, when everyone who went out has fallen', () => {
    const c = fullCamp();
    const snap = leave({ ...freshSnapshot(), camp: { ...c, going: ['hunter', 'brewer'], leader: 'hunter' } });
    const back = reload(buryFallen({ ...snap, fight: { enc: 'boar-camp', seed: 1 } }, ['hunter', 'brewer']))!;
    expect(back.out).toBe(false);
    expect(back.fight).toBeNull();
    // The Spotter waited at camp, so the game goes on with them.
    expect(back.camp.roster).toEqual(['spotter']);
    expect(back.camp.going).toEqual(['spotter']);
    expect(back.camp.leader).toBe('spotter');
  });

  it('is game over on reload when nobody is left anywhere', () => {
    const snap = leave(freshSnapshot());
    const back = reload(buryFallen({ ...snap, fight: { enc: 'boar-camp', seed: 1 } }, ['hunter']))!;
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
    expect(loadGame(store)).toMatchObject({ out: true, fight: null }); // out on the map

    const enc = WORLD.encounters.find((e) => e.id === 'boar-camp')!;
    snap = { ...snap, fights: 1, fight: { enc: enc.id, seed: fightSeed(1) } };
    saveGame(store, snap);
    expect(loadGame(store)).toMatchObject({ out: true, fight: { enc: enc.id } }); // at the start of the fight

    const end = playOut(startEncounter(snap.world, enc, fightSeed(1)));
    snap = { ...snap, world: applyFight(snap.world, enc, end).state, fight: null };
    saveGame(store, snap);
    const afterFight = loadGame(store)!;
    expect(afterFight).toMatchObject({ out: true, fight: null }); // after the fight, no fight waiting
    expect(afterFight.world.defeated).toEqual(['boar-camp']);

    const home = returnHome(snap.camp, snap.world.squad.map((m) => ({ kind: m.kind })));
    saveGame(store, { ...snap, camp: home, out: false });
    expect(loadGame(store)).toMatchObject({ out: false, fight: null }); // home again
  });
});

describe('a new world matches a loaded one', () => {
  it('has the same shape, so nothing is lost on the way through JSON', () => {
    const snap = freshSnapshot();
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
    expect(newOverworld(['hunter'])).toEqual(snap.world);
  });
});

describe('fights inside the Mossback, in place (milestone 13)', () => {
  /** The game as it stands with the squad inside, saved at a checkpoint. */
  const insideSnap = (i: Inside, fight: Snapshot['fight']): Snapshot => ({ ...freshSnapshot(), camp: fullCamp(), world: i.world, out: true, inside: true, corpse: i.corpse, fight, fights: 1 });

  it('saves as the squad walks into a chamber, and a reload starts the same fight again where it stood', () => {
    const ch = chamberById('b')!;
    const r = beginChamberFight(reachFight('b'), ch, fightSeed(1));
    const back = reload(insideSnap(r.inside, { enc: fightId('b'), seed: fightSeed(1) }))!;
    expect(back.fight).toEqual({ enc: fightId('b'), seed: fightSeed(1) });
    expect(back.corpse!.at).toEqual(r.inside.corpse.at);
    // The fog over the fight area stays lifted, and the restarted fight is the one that began.
    for (const c of r.fight.board.cells) if (!TERRAIN[c.terrain].blocksMove) expect(back.corpse!.explored).toContain(hexKey(c.hex));
    expect(startChamberFight(back.world, back.corpse!, ch, back.fight!.seed)).toEqual(r.fight);
  });

  it('keeps a death in the middle of the fight, and restarts the fight with whoever is left', () => {
    const ch = chamberById('b')!;
    const r = beginChamberFight(reachFight('b', ['hunter', 'brewer', 'spotter']), ch, 7);
    const back = reload(buryFallen(insideSnap(r.inside, { enc: fightId('b'), seed: 7 }), ['brewer']))!;
    expect(back.world.squad.map((m) => m.kind)).toEqual(['hunter', 'spotter']);
    const again = startChamberFight(back.world, back.corpse!, ch, 7);
    expect(again.units.filter((u) => u.side === 'hero').map((u) => u.id)).toEqual(['hunter', 'spotter']);
    expect(again.turns).toBeDefined();
    expect(again.units.find((u) => u.id === 'hunter')!.hex).toEqual(back.corpse!.at);
  });

  it('after a retreat, saves the squad outside the chamber with the creatures still waiting', () => {
    const i = reachFight('b', ['hunter']);
    let s = startChamberFight(i.world, i.corpse, chamberById('b')!, 1);
    for (let n = 0; n < 200 && s.phase === 'plan'; n++) s = autoTurn(s, { retreat: true }).state;
    const out = applyChamberFight(i, chamberById('b')!, s);
    expect(out.outcome).toBe('left');
    const back = reload(insideSnap(out.inside, null))!;
    expect(chamberAt(back.corpse!.at)?.id).not.toBe('b');
    expect(back.corpse!.cleared).not.toContain('b');
    // A fight waiting in a chamber already cleared is dropped.
    expect(reload(insideSnap({ ...out.inside, corpse: { ...out.inside.corpse, cleared: ['b'] } }, { enc: fightId('b'), seed: 1 }))!.fight).toBeNull();
  });
});

describe('saved chamber state on the reshaped Mossback (milestone 14)', () => {
  const insideSnap = (i: Inside, fight: Snapshot['fight'] = null): Snapshot => ({ ...freshSnapshot(), camp: fullCamp(), world: i.world, out: true, inside: true, corpse: i.corpse, fight, fights: 1 });

  it('marks a corpse with the drawing of the map it was saved on, and keeps it through a reload', () => {
    const i = reachFight('d');
    expect(i.corpse.shape).toBe(MOSSBACK.shape);
    const back = reload(insideSnap(i))!;
    expect(back.corpse).toEqual(i.corpse);
  });

  it('keeps cleared chambers, the heart hollow\'s settled pollen and the lifted fog across a reload', () => {
    const i = reachFight('j');
    const ch = chamberById('j')!;
    const won = applyChamberFight(i, ch, wonFight(i, ch)).inside;
    const back = reload(insideSnap(won))!;
    expect(back.corpse!.cleared).toEqual(['b', 'd', 'f', 'j']);
    const cloud = MOSSBACK_MAP.board.cells.find((c) => c.terrain === 'pollen')!.hex;
    expect(groundAt(back.corpse!, cloud)).toBe('heartFloor');
    for (const h of ch.hexes) expect(back.corpse!.explored).toContain(hexKey(h));
  });

  it('moves a squad saved inside the old, smaller map to the mouth of this one, keeping what it cleared and carried', () => {
    // A save from milestone 13: no shape, hexes from the 13 by 25 map, and a fight waiting in the log slope.
    const i = reachFight('d');
    const old: CorpseState = { ...i.corpse, at: { q: 2, r: -3 }, trail: [{ q: 2, r: -3 }, { q: 2, r: -2 }], explored: ['2,-3', '2,-2', '9,9'], slots: { hunter: ['c-resin'] }, pack: ['g-bone'] };
    delete old.shape;
    const raw = JSON.parse(encode(insideSnap({ ...i, corpse: old }, { enc: fightId('d'), seed: 5 })));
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
    expect(back.fight).toBeNull();
    // Out on the overworld an old corpse is reshaped too, and nothing else changes.
    const outside = decode(JSON.stringify({ ...raw, inside: false, fight: null }))!;
    expect(outside.corpse!.shape).toBe(MOSSBACK.shape);
    expect(outside.corpse!.cleared).toEqual(old.cleared);
  });
});
