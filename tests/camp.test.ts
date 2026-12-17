import { describe, expect, it } from 'vitest';
import {
  armorOptions,
  bombsAffordable,
  canAfford,
  heroGear,
  isGameOver,
  leaveCamp,
  loadoutOf,
  missing,
  newCamp,
  recruit,
  returnHome,
  setArmor,
  setGoal,
  setKit,
  setLeader,
  setWeapon,
  clearWeapon,
  readLoadout,
  toggleGoing,
  weaponOptions,
  type CampState,
} from '../src/camp/camp';
import { ARMORS, CAMP, WEAPONS, fitsHand, kitWith, weaponById } from '../src/camp/items';
import { addAction, stockLeft, whyNot } from '../src/fight/plan';
import { resolveRound } from '../src/fight/resolve';
import { ACTIONS, UNIT_KINDS } from '../src/fight/rules';
import { unitById, type FightState } from '../src/fight/state';
import { newArena } from '../src/fight/testFight';
import { newOverworld, withHeroes, type OverworldState } from '../src/overworld/world';
import { enterCorpse, newCorpse } from '../src/corpse/corpse';
import { openDungeon } from '../src/corpse/dungeon';

/** Camp with all three heroes, as the test recruit buttons make it. */
function fullCamp(): CampState {
  let c = newCamp();
  c = recruit(c, 'brewer');
  c = recruit(c, 'spotter');
  return c;
}

/** Sends the camp's squad out and returns the overworld with them at camp, plus camp as it is after leaving. */
/** A test fight against a boar with the squad as it left camp: its wounds and camp's gear. */
function fightFor(world: OverworldState, seed = 5): FightState {
  const heroHp = Object.fromEntries(world.squad.map((m) => [m.kind, m.hp]));
  const gear = Object.fromEntries(world.squad.flatMap((m) => (m.gear ? [[m.kind, m.gear]] : [])));
  return newArena({ heroes: world.squad.map((m) => m.kind), foes: ['boar'], heroHp, gear, leader: world.leader }, seed);
}

function goOut(c: CampState) {
  const out = leaveCamp(c);
  return { camp: out.camp, world: withHeroes(newOverworld(['hunter']), out.heroes, out.leader) };
}

describe('a new camp', () => {
  it('opens with only the Hunter, a stockpile and a plain loadout', () => {
    const c = newCamp();
    expect(c.roster).toEqual(['hunter']);
    expect(c.going).toEqual(['hunter']);
    expect(c.leader).toBe('hunter');
    expect(c.artifacts).toEqual([]);
    for (const r of Object.values(c.resources)) expect(r).toBeGreaterThan(0);
    expect(loadoutOf(c, 'hunter')).toEqual({ melee: 'boneSpear', ranged: 'huntingBow', armor: null });
    expect(isGameOver(c)).toBe(false);
  });

  it('keeps every weapon on a single hero kind and every kit playable', () => {
    for (const w of WEAPONS) {
      expect(['hunter', 'brewer', 'spotter']).toContain(w.hero);
      expect(w.actions.length).toBeGreaterThan(0);
      for (const a of w.actions) expect(ACTIONS[a].effect).toBe('shot');
      // A melee weapon gives only melee blows, a ranged one only shots, and a two-handed one may give both.
      if (w.hand === 'melee') for (const a of w.actions) expect(ACTIONS[a].melee).toBe(true);
      if (w.hand === 'ranged') for (const a of w.actions) expect(ACTIONS[a].melee).toBeFalsy();
    }
    for (const h of ['hunter', 'brewer', 'spotter'] as const) {
      expect(WEAPONS.filter((w) => w.hero === h && fitsHand(w, 'melee')).length).toBeGreaterThanOrEqual(2);
      expect(WEAPONS.filter((w) => w.hero === h && fitsHand(w, 'ranged')).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('puts a ranged weapon\'s shots where the old shots were, the melee blow after, and leaves the rest of the kit alone', () => {
    expect(kitWith('hunter', weaponById('huntingKnife'), weaponById('shortBow'))).toEqual(['step', 'dash', 'snap', 'steady', 'knife', 'mark', 'cut', 'retreat']);
    expect(kitWith('hunter', null, weaponById('huntingBow'))).toEqual([...UNIT_KINDS.hunter.actions, 'hit']);
    expect(kitWith('spotter', null, null)).toEqual(['step', 'dash', 'cut', 'retreat', 'hit']);
    const ember = weaponById('emberSpear');
    expect(kitWith('hunter', ember, ember)).toEqual(['step', 'dash', 'emberJab', 'emberThrow', 'mark', 'cut', 'retreat']);
  });

  it('gives each starting hero a melee weapon and a ranged weapon, or one that needs both hands', () => {
    const c = newCamp();
    for (const h of ['hunter', 'brewer', 'spotter'] as const) {
      const lo = loadoutOf(c, h);
      expect(lo.melee).not.toBeNull();
      expect(lo.ranged).not.toBeNull();
      if (lo.melee === lo.ranged) expect(weaponById(lo.melee!).hand).toBe('two');
      expect(c.gear).toContain(lo.melee);
      expect(c.gear).toContain(lo.ranged);
    }
    // The Bone spear reaches two hexes.
    expect(ACTIONS.spearThrust).toMatchObject({ melee: true, range: 2 });
  });

  it('reads a loadout from before two weapon slots', () => {
    expect(readLoadout('hunter', { weapon: 'shortBow', armor: 'barkPlate' })).toEqual({ melee: 'boneSpear', ranged: 'shortBow', armor: 'barkPlate' });
    expect(readLoadout('spotter', { weapon: 'heavyJavelins', armor: null })).toEqual({ melee: 'heavyJavelins', ranged: 'heavyJavelins', armor: null });
    expect(readLoadout('brewer', { weapon: 'blowgun', armor: null })).toEqual({ melee: null, ranged: 'blowgun', armor: null });
  });
});

describe('choosing gear', () => {
  it('swaps a hero\'s weapon in its own hand, and only to one of its own', () => {
    let c = newCamp();
    c = setWeapon(c, 'hunter', 'shortBow');
    expect(loadoutOf(c, 'hunter')).toMatchObject({ melee: 'boneSpear', ranged: 'shortBow' });
    c = setWeapon(c, 'hunter', 'huntingKnife');
    expect(loadoutOf(c, 'hunter')).toMatchObject({ melee: 'huntingKnife', ranged: 'shortBow' });
    expect(setWeapon(c, 'hunter', 'blowgun')).toBe(c);
    expect(weaponOptions(c, 'hunter', 'ranged').map((w) => w.id)).toEqual(['huntingBow', 'shortBow']);
    expect(weaponOptions(c, 'hunter', 'melee').map((w) => w.id)).toEqual(['boneSpear', 'huntingKnife']);
  });

  it('fills both hands with a two-handed weapon, and a one-handed weapon frees the other hand', () => {
    let c = newCamp();
    expect(loadoutOf(c, 'brewer')).toMatchObject({ melee: 'gnarledStaff', ranged: 'gnarledStaff' });
    c = setWeapon(c, 'brewer', 'blowgun');
    expect(loadoutOf(c, 'brewer')).toMatchObject({ melee: null, ranged: 'blowgun' });
    c = setWeapon(c, 'brewer', 'herbSickle');
    expect(loadoutOf(c, 'brewer')).toMatchObject({ melee: 'herbSickle', ranged: 'blowgun' });
    c = setWeapon(c, 'brewer', 'gnarledStaff');
    expect(loadoutOf(c, 'brewer')).toMatchObject({ melee: 'gnarledStaff', ranged: 'gnarledStaff' });
    c = clearWeapon(c, 'brewer', 'ranged');
    expect(loadoutOf(c, 'brewer')).toMatchObject({ melee: null, ranged: null });
    expect(heroGear(c, 'brewer').kit).toContain('hit');
  });

  it('lets one piece of armor be worn by one hero: putting it on takes it from the other', () => {
    let c = fullCamp();
    c = setArmor(c, 'hunter', 'barkPlate');
    expect(armorOptions(c, 'brewer').map((a) => a.id)).toEqual(['paddedHide']);
    c = setArmor(c, 'brewer', 'barkPlate');
    expect(loadoutOf(c, 'brewer').armor).toBe('barkPlate');
    expect(loadoutOf(c, 'hunter').armor).toBeNull();
    c = setArmor(c, 'brewer', null);
    expect(armorOptions(c, 'hunter').map((a) => a.id)).toEqual(ARMORS.map((a) => a.id));
  });
});

describe('loadouts show up in the next fight', () => {
  it('a weapon changes the shots the hero can plan', () => {
    const c = setWeapon(newCamp(), 'hunter', 'shortBow');
    const { world } = goOut(c);
    const s = fightFor(world);
    const hunter = unitById(s, 'hunter')!;
    expect(hunter.kit).toContain('snap');
    expect(hunter.kit).not.toContain('quick');
    expect(whyNot(s, hunter, 'quick')).toBe('Not in this kit');
    expect(whyNot(s, hunter, 'snap', 'boar')).not.toBe('Not in this kit');
  });

  it('padded hide adds hit points and bark plate takes damage off every hit', () => {
    let c = fullCamp();
    c = setArmor(c, 'hunter', 'paddedHide');
    c = setArmor(c, 'brewer', 'barkPlate');
    c = toggleGoing(toggleGoing(c, 'brewer'), 'spotter');
    const { world } = goOut(c);
    expect(world.squad.find((m) => m.kind === 'hunter')!.maxHp).toBe(UNIT_KINDS.hunter.hp + 2);
    const s = fightFor(world);
    const hunter = unitById(s, 'hunter')!;
    const brewer = unitById(s, 'brewer')!;
    expect(hunter.maxHp).toBe(14);
    expect(hunter.hp).toBe(14);
    expect(brewer.maxHp).toBe(10);
    expect(brewer.armor).toBe(1);
    // A plain 2 damage gore does 1 to the armored Brewer.
    const boar = unitById(s, 'boar')!;
    boar.hex = { q: brewer.hex.q, r: brewer.hex.r - 1 };
    addAction(s, boar, { type: 'gore', target: 'brewer' });
    const after = resolveRound(s).state;
    expect(unitById(after, 'brewer')!.hp).toBe(brewer.hp - 1);
  });

  it('the Brewer\'s kit sets how many bombs and salves the fight has', () => {
    let c = fullCamp();
    c = setKit(c, { bombs: 3, salves: 1 });
    c = toggleGoing(c, 'brewer');
    const { world } = goOut(c);
    const s = fightFor(world);
    const brewer = unitById(s, 'brewer')!;
    expect(stockLeft(brewer, 'bomb')).toBe(3);
    expect(stockLeft(brewer, 'salve')).toBe(1);
  });

  it('wounded heroes keep their gear and their flasks on the way into the Mossback', () => {
    let c = fullCamp();
    c = setKit(c, { bombs: 2, salves: 2 });
    c = setWeapon(c, 'hunter', 'shortBow');
    c = setArmor(c, 'hunter', 'barkPlate');
    c = toggleGoing(c, 'brewer');
    const { world } = goOut(c);
    const hunter = world.squad.find((m) => m.kind === 'hunter')!;
    expect(hunter.maxHp).toBe(10);
    expect(hunter.gear?.kit).toContain('snap');
    expect(world.squad.find((m) => m.kind === 'brewer')!.gear?.stock).toEqual({ bomb: 2, salve: 2 });
    // A wound and a bomb thrown inside are carried by the squad into the next fight.
    const hurt = {
      ...world,
      squad: world.squad.map((m) => (m.kind === 'hunter' ? { ...m, hp: 4 } : { ...m, gear: { ...m.gear!, stock: { bomb: 1, salve: 2 } } })),
    };
    const d = openDungeon(hurt, enterCorpse(hurt, newCorpse(7)));
    const units = d.units;
    expect(units.find((u) => u.id === 'hunter')!.hp).toBe(4);
    expect(units.find((u) => u.id === 'hunter')!.armor).toBe(1);
    expect(stockLeft(units.find((u) => u.id === 'brewer')!, 'bomb')).toBe(1);
  });
});

describe('the Brewer\'s kit and the stockpile', () => {
  it('cannot ask for more flasks than the Brewer carries or the stockpile makes', () => {
    let c = newCamp();
    c = setKit(c, { bombs: 9, salves: 9 });
    expect(c.kit.bombs + c.kit.salves).toBeLessThanOrEqual(CAMP.flaskCap);
    expect(c.kit.bombs).toBeLessThanOrEqual(bombsAffordable(c));
    const poor = { ...newCamp(), resources: { ...newCamp().resources, sporeSacs: 1, resin: 0 } };
    expect(setKit(poor, { bombs: 3, salves: 3 }).kit).toEqual({ bombs: 1, salves: 0 });
  });

  it('draws flasks from the stockpile when the squad leaves and returns the unused ones', () => {
    let c = fullCamp();
    c = setKit(c, { bombs: 2, salves: 2 });
    c = toggleGoing(c, 'brewer');
    const before = { ...c.resources };
    const out = leaveCamp(c);
    expect(out.camp.resources.sporeSacs).toBe(before.sporeSacs - 2);
    expect(out.camp.resources.resin).toBe(before.resin - 2);
    expect(out.heroes.find((h) => h.kind === 'brewer')!.gear.stock).toEqual({ bomb: 2, salve: 2 });
    // One bomb thrown, the rest come home.
    const home = returnHome(out.camp, [
      { kind: 'hunter' },
      { kind: 'brewer', stock: { bomb: 1, salve: 2 } },
    ]);
    expect(home.resources.sporeSacs).toBe(before.sporeSacs - 1);
    expect(home.resources.resin).toBe(before.resin);
  });

  it('leaves the stockpile alone when the Brewer stays home', () => {
    const c = fullCamp();
    const out = leaveCamp(c);
    expect(out.camp.resources).toEqual(c.resources);
    expect(out.heroes.map((h) => h.kind)).toEqual(['hunter']);
  });

  it('says what a cost still needs', () => {
    const c = newCamp();
    expect(canAfford(c, CAMP.emberSpear.recipe)).toBe(false);
    expect(missing(c, CAMP.emberSpear.recipe)).toEqual({ sinew: 1 });
    expect(canAfford(c, CAMP.hut.cost)).toBe(false);
    const rich = { ...c, resources: { ...c.resources, resin: 20, sinew: 5 } };
    expect(canAfford(rich, CAMP.hut.cost)).toBe(true);
    expect(canAfford(rich, CAMP.emberSpear.recipe)).toBe(true);
    expect(missing(rich, CAMP.hut.cost)).toEqual({});
  });

  it('pins and unpins the crafting goal', () => {
    let c = setGoal(newCamp(), 'emberSpear');
    expect(c.goal).toBe('emberSpear');
    c = setGoal(c, null);
    expect(c.goal).toBeNull();
  });
});

describe('who goes and who leads', () => {
  it('always sends at least one hero and keeps the leader among those going', () => {
    let c = fullCamp();
    c = toggleGoing(c, 'brewer');
    c = setLeader(c, 'brewer');
    expect(c.leader).toBe('brewer');
    c = toggleGoing(c, 'brewer');
    expect(c.going).toEqual(['hunter']);
    expect(c.leader).toBe('hunter');
    expect(toggleGoing(c, 'hunter')).toBe(c);
    expect(setLeader(c, 'spotter')).toBe(c);
  });

  it('removes a hero who did not come back for good, and their armor returns to the stockpile', () => {
    let c = fullCamp();
    c = setArmor(c, 'brewer', 'barkPlate');
    c = toggleGoing(c, 'brewer');
    const out = leaveCamp(c);
    const home = returnHome(out.camp, [{ kind: 'hunter' }]);
    expect(home.roster).toEqual(['hunter', 'spotter']);
    expect(loadoutOf(home, 'brewer').armor).toBeNull();
    expect(armorOptions(home, 'hunter').map((a) => a.id)).toContain('barkPlate');
  });

  it('keeps heroes who waited at camp, and ends the game when nobody is left', () => {
    const lone = leaveCamp(fullCamp());
    const home = returnHome(lone.camp, []);
    expect(home.roster).toEqual(['brewer', 'spotter']);
    expect(home.going.length).toBeGreaterThan(0);
    expect(isGameOver(home)).toBe(false);
    const solo = returnHome(leaveCamp(newCamp()).camp, []);
    expect(solo.roster).toEqual([]);
    expect(isGameOver(solo)).toBe(true);
  });
});

describe('gear numbers stay sane', () => {
  it('derives the same fight from a default loadout as from the kind alone, plus the melee weapon', () => {
    const c = newCamp();
    const g = heroGear(c, 'hunter');
    expect(g.kit).toEqual(['step', 'dash', 'quick', 'aimed', 'spearThrust', 'mark', 'cut', 'retreat']);
    expect(g.armor).toBe(0);
    expect(g.hpBonus).toBe(0);
    const plain = newArena({ heroes: ['hunter'], foes: ['boar'] }, 3);
    const geared = newArena({ heroes: ['hunter'], foes: ['boar'], gear: { hunter: g } }, 3);
    expect(unitById(geared, 'hunter')!.kit.filter((a) => a !== 'spearThrust')).toEqual(unitById(plain, 'hunter')!.kit);
    expect(unitById(geared, 'hunter')!.maxHp).toBe(unitById(plain, 'hunter')!.maxHp);
  });
});
