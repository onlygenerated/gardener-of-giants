import { describe, expect, it } from 'vitest';
import {
  addXp,
  buildHut,
  campMaxHp,
  canBuildHut,
  canCraftSpear,
  canUpgradeGarden,
  clampKit,
  craftSpear,
  flaskCap,
  gardenYield,
  harvest,
  heroGear,
  levelUp,
  newCamp,
  progressOf,
  recruit,
  setKit,
  setWeapon,
  upgradeGarden,
  wakeGarden,
  type CampState,
} from '../src/camp/camp';
import { CAMP, weaponsFor } from '../src/camp/items';
import { PATHS, XP, canLevelUp, pathFor, xpForFoes } from '../src/camp/levels';
import { MOSSBACK_MAP, itemDef } from '../src/corpse/mossback';
import { addAction } from '../src/fight/plan';
import { resolveRound } from '../src/fight/resolve';
import { BURN, UNIT_KINDS, type KindId } from '../src/fight/rules';
import { boardFrom, makeUnit, unitById, type FightState } from '../src/fight/state';
import { newArena } from '../src/fight/testFight';
import { hexesInRange, type Hex } from '../src/hex/hex';
import { MOMENTS, linesFor, newStory } from '../src/story/story';
import { decode, encode, freshSnapshot } from '../src/save/save';
import { fightsOf, newLog, startGame, logFight, startRun, endRun, addPlayMs, markEnded, summarize, decodeLog, LOG_LIMIT, clock } from '../src/log/log';
import { reportFight } from '../src/log/report';
import { chamberById } from '../src/corpse/corpse';
import { fightOut, reachFight } from './mossbackWalk';

function field(units: [string, KindId, Hex][], gear: Record<string, ReturnType<typeof heroGear>> = {}): FightState {
  const s: FightState = {
    board: boardFrom(hexesInRange({ q: 0, r: 0 }, 4), {}),
    units: units.map(([id, kind, at]) => makeUnit(id, kind, at)),
    round: 1,
    phase: 'plan',
    rng: 1,
    explored: [],
    fog: false,
  };
  for (const u of s.units) {
    const g = gear[u.id];
    if (!g) continue;
    if (g.kit) u.kit = [...g.kit];
    if (g.ignites) u.ignites = true;
    if (g.shotBonus) u.shotBonus = g.shotBonus;
    if (g.markBonus) u.markBonus = g.markBonus;
    if (g.healBonus) u.healBonus = g.healBonus;
  }
  return s;
}

const get = (s: FightState, id: string) => unitById(s, id)!;

/** A camp whose heroes have all earned level 2. */
function ripe(): CampState {
  let c = recruit(recruit(newCamp(), 'brewer'), 'spotter');
  c = addXp(c, ['hunter', 'brewer', 'spotter'], XP.level2);
  return c;
}

describe('experience and level-up paths', () => {
  it('a win pays each foe that fell, and a feeding root pays nothing', () => {
    expect(xpForFoes(['mossBoar'])).toBe(4);
    expect(xpForFoes(['puffcap', 'glowBeetle', 'glowBeetle', 'glowBeetle'])).toBe(5);
    expect(xpForFoes(['orchid', 'feedRoot', 'feedRoot', 'feedRoot'])).toBe(10);
  });

  it('only heroes on the roster earn experience', () => {
    const c = addXp(newCamp(), ['hunter', 'brewer'], 5);
    expect(progressOf(c, 'hunter').xp).toBe(5);
    expect(progressOf(c, 'brewer').xp).toBe(0);
    expect(c.heroes.brewer).toBeUndefined();
  });

  it('a level needs the experience, and takes the hero\'s one path', () => {
    let c = newCamp();
    expect(levelUp(addXp(c, ['hunter'], XP.level2 - 1), 'hunter')).toEqual(addXp(c, ['hunter'], XP.level2 - 1));
    c = addXp(c, ['hunter'], XP.level2);
    expect(canLevelUp(progressOf(c, 'hunter'))).toBe(true);
    c = levelUp(c, 'hunter');
    expect(progressOf(c, 'hunter')).toMatchObject({ level: 2, path: 'tracker' });
    expect(canLevelUp(progressOf(c, 'hunter'))).toBe(false);
    // Level 2 is the top: more experience does not offer another level.
    expect(canLevelUp(progressOf(addXp(c, ['hunter'], 99), 'hunter'))).toBe(false);
  });

  it('each hero has a path with a named bonus', () => {
    expect(['hunter', 'brewer', 'spotter'].map((h) => pathFor(h as KindId)?.name)).toEqual(['Tracker', 'Salvemaker', 'Lookout']);
  });

  it('the Tracker has 2 more hit points and the camp shows them', () => {
    const c = levelUp(ripe(), 'hunter');
    expect(heroGear(c, 'hunter').hpBonus).toBe(2);
    expect(campMaxHp(c, 'hunter')).toBe(UNIT_KINDS.hunter.hp + 2);
    const fight = newArena({ heroes: ['hunter'], foes: ['boar'], gear: { hunter: heroGear(c, 'hunter') } });
    expect(get(fight, 'hunter').maxHp).toBe(UNIT_KINDS.hunter.hp + 2);
  });

  it('a Tracker\'s mark adds 1 more than a plain one', () => {
    const c = levelUp(ripe(), 'hunter');
    const plain = field([['hunter', 'hunter', { q: 0, r: 2 }], ['f', 'boar', { q: 0, r: -1 }]]);
    const tracker = field([['hunter', 'hunter', { q: 0, r: 2 }], ['f', 'boar', { q: 0, r: -1 }]], { hunter: heroGear(c, 'hunter') });
    const dmg = (s: FightState) => {
      addAction(s, get(s, 'hunter'), { type: 'mark', target: 'f' });
      addAction(s, get(s, 'hunter'), { type: 'quick', target: 'f' });
      return resolveRound(s).frames.flatMap((f) => f.shots)[0].damage;
    };
    expect(dmg(tracker)).toBe(dmg(plain) + 1);
  });

  it('a Salvemaker\'s salve restores 2 more, and the Brewer carries one more flask', () => {
    const c = levelUp(ripe(), 'brewer');
    expect(flaskCap(c)).toBe(CAMP.flaskCap + 1);
    expect(flaskCap(ripe())).toBe(CAMP.flaskCap);
    const rich = { ...c, resources: { ...c.resources, sporeSacs: 9, resin: 9 } };
    expect(clampKit(rich, { bombs: 3, salves: 3 })).toEqual({ bombs: 3, salves: 2 });
    expect(setKit(rich, { bombs: 0, salves: 5 }).kit.salves).toBe(5);
    const heal = (cc: CampState) => {
      const s = field([['brewer', 'brewer', { q: 0, r: 2 }], ['hunter', 'hunter', { q: 1, r: 2 }]], { brewer: heroGear(cc, 'brewer') });
      get(s, 'hunter').hp = 1;
      addAction(s, get(s, 'brewer'), { type: 'salve', target: 'hunter' });
      return resolveRound(s).frames.flatMap((f) => f.heals)[0].amount;
    };
    expect(heal(ripe())).toBe(4);
    expect(heal(c)).toBe(6);
  });

  it('a Lookout sees 2 farther on the maps and every shot does 1 more', () => {
    const c = levelUp(ripe(), 'spotter');
    expect(heroGear(c, 'spotter').sightBonus).toBe(2);
    const dmg = (cc: CampState) => {
      const s = field([['spotter', 'spotter', { q: 0, r: 2 }], ['f', 'boar', { q: 0, r: -1 }]], { spotter: heroGear(cc, 'spotter') });
      addAction(s, get(s, 'spotter'), { type: 'sling', target: 'f' });
      return resolveRound(s).frames.flatMap((f) => f.shots)[0].damage;
    };
    expect(dmg(c)).toBe(dmg(ripe()) + 1);
    expect(PATHS.lookout.sight).toBe(2);
  });

  it('a normal run earns every hero who goes in level 2 before the heart', () => {
    // Overworld fights, then the Mossback's fights before the orchid.
    const overworld = xpForFoes(['boar']) + xpForFoes(['deer']) + xpForFoes(['boar']);
    const chambers = MOSSBACK_MAP.chambers.filter((c) => c.fight && c.type !== 'heart').map((c) => xpForFoes(c.fight!.foes.flatMap((f) => (f === 'glowBeetle' ? [f, f, f] : [f]))));
    const hunter = overworld + chambers.reduce((a, b) => a + b, 0);
    // The Brewer joins after the first win and so misses it.
    const brewer = hunter - xpForFoes(['boar']);
    expect(hunter).toBeGreaterThanOrEqual(XP.level2);
    expect(brewer).toBeGreaterThanOrEqual(XP.level2);
  });
});

describe('the Ember spear', () => {
  const stocked = (c: CampState): CampState => ({ ...c, resources: { ...c.resources, ...CAMP.emberSpear.recipe } });

  it('is not in the stockpile at the start, and crafting spends the recipe', () => {
    const c = newCamp();
    expect(c.gear).not.toContain('emberSpear');
    expect(weaponsFor('hunter').map((w) => w.id)).toContain('emberSpear');
    expect(canCraftSpear({ ...c, resources: { ...c.resources, sinew: 0 } })).toBe(false);
    const rich = stocked({ ...c, resources: { resin: 0, sporeSacs: 0, sinew: 0, bone: 0, moss: 0 } });
    expect(canCraftSpear(rich)).toBe(true);
    const made = craftSpear(rich);
    expect(made.gear).toContain('emberSpear');
    expect(made.resources).toEqual({ resin: 0, sporeSacs: 0, sinew: 0, bone: 0, moss: 0 });
    // Only one.
    expect(canCraftSpear(made)).toBe(false);
    expect(craftSpear(made)).toBe(made);
  });

  it('is a Hunter weapon that sets moss and fungus creatures burning for 3 rounds', () => {
    const c = setWeapon(craftSpear(stocked(newCamp())), 'hunter', 'emberSpear');
    expect(heroGear(c, 'hunter').ignites).toBe(true);
    let s = field([['hunter', 'hunter', { q: 0, r: 1 }], ['f', 'mossBoar', { q: 0, r: -1 }]], { hunter: heroGear(c, 'hunter') });
    const hp = get(s, 'f').hp;
    addAction(s, get(s, 'hunter'), { type: 'emberThrow', target: 'f' });
    let r = resolveRound(s);
    const hit = r.frames.flatMap((f) => f.shots)[0];
    expect(hit.hit).toBe('f');
    expect(r.frames.some((f) => f.lit.includes('f'))).toBe(true);
    // The hit (armor 1 off), then the fire as the round ends.
    expect(get(r.state, 'f').hp).toBe(hp - hit.damage - BURN.damage);
    expect(get(r.state, 'f').burning).toBe(BURN.rounds - 1);
    // Two more rounds of burning with nobody shooting, then it goes out.
    s = r.state;
    for (let i = 0; i < 2; i++) {
      s.units.forEach((u) => (u.plan = []));
      r = resolveRound(s);
      expect(r.frames[r.frames.length - 1].burns).toEqual([{ id: 'f', damage: BURN.damage }]);
      s = r.state;
    }
    expect(get(s, 'f').burning).toBe(0);
    const before = get(s, 'f').hp;
    s.units.forEach((u) => (u.plan = []));
    expect(get(resolveRound(s).state, 'f').hp).toBe(before);
  });

  it('does not light creatures that are neither moss nor fungus, and the bow does not light anything', () => {
    const c = setWeapon(craftSpear(stocked(newCamp())), 'hunter', 'emberSpear');
    const deer = field([['hunter', 'hunter', { q: 0, r: 1 }], ['f', 'deer', { q: 0, r: -1 }]], { hunter: heroGear(c, 'hunter') });
    addAction(deer, get(deer, 'hunter'), { type: 'emberThrow', target: 'f' });
    expect(get(resolveRound(deer).state, 'f').burning ?? 0).toBe(0);
    const bow = field([['hunter', 'hunter', { q: 0, r: 1 }], ['f', 'boar', { q: 0, r: -1 }]], { hunter: heroGear(newCamp(), 'hunter') });
    addAction(bow, get(bow, 'hunter'), { type: 'aimed', target: 'f' });
    expect(get(resolveRound(bow).state, 'f').burning ?? 0).toBe(0);
  });

  it('a fire that kills the last foe ends the fight as a win', () => {
    const c = setWeapon(craftSpear(stocked(newCamp())), 'hunter', 'emberSpear');
    const s = field([['hunter', 'hunter', { q: 0, r: 1 }], ['f', 'puffcap', { q: 0, r: -2 }]], { hunter: heroGear(c, 'hunter') });
    // The throw (5) leaves it on the fire's damage exactly, so the fire does the work.
    get(s, 'f').hp = 5 + BURN.damage;
    addAction(s, get(s, 'hunter'), { type: 'emberThrow', target: 'f' });
    const r = resolveRound(s);
    expect(get(r.state, 'f').alive).toBe(false);
    expect(r.state.phase).toBe('won');
  });
});

describe('the garden and the guest hut', () => {
  it('sleeps until the heart is cleared, then yields resin each time the squad comes home', () => {
    const c = newCamp();
    expect(gardenYield(c)).toBe(0);
    expect(harvest(c)).toEqual({ camp: c, resin: 0 });
    const g = wakeGarden(c);
    expect(g.garden).toEqual({ awake: true, level: 0 });
    expect(gardenYield(g)).toBe(CAMP.garden.yield[0]);
    const h = harvest(g);
    expect(h.resin).toBe(CAMP.garden.yield[0]);
    expect(h.camp.resources.resin).toBe(g.resources.resin + CAMP.garden.yield[0]);
  });

  it('level 1 costs the harvest and yields more', () => {
    const g = wakeGarden(newCamp());
    const poor = { ...g, resources: { ...g.resources, moss: 0 } };
    expect(canUpgradeGarden(poor)).toBe(false);
    expect(upgradeGarden(poor)).toBe(poor);
    const rich = { ...g, resources: { ...g.resources, moss: 2, bone: 2, sinew: 1 } };
    expect(canUpgradeGarden(rich)).toBe(true);
    const up = upgradeGarden(rich);
    expect(up.garden.level).toBe(1);
    expect(up.resources.moss).toBe(0);
    expect(gardenYield(up)).toBe(CAMP.garden.yield[1]);
    expect(gardenYield(up)).toBeGreaterThan(CAMP.garden.yield[0]);
    expect(canUpgradeGarden(up)).toBe(false);
  });

  it('the hut needs the garden and its resin, and building it brings the Spotter in at once', () => {
    const c = newCamp();
    const rich = { ...c, resources: { ...c.resources, resin: CAMP.hut.cost.resin! } };
    expect(canBuildHut(rich)).toBe(false);
    const ready = wakeGarden(rich);
    expect(canBuildHut(ready)).toBe(true);
    const built = buildHut(ready);
    expect(built.hutBuilt).toBe(true);
    expect(built.roster).toContain('spotter');
    expect(built.going).toContain('spotter');
    expect(built.resources.resin).toBe(0);
    expect(canBuildHut(built)).toBe(false);
    expect(buildHut(wakeGarden(c))).toEqual(wakeGarden(c));
  });

  it('a lone survivor can build the hut too', () => {
    let c = wakeGarden({ ...newCamp(), resources: { ...newCamp().resources, resin: 20 } });
    c = { ...c, roster: ['brewer'], going: ['brewer'], leader: 'brewer' };
    const built = buildHut(c);
    expect(built.roster).toEqual(['brewer', 'spotter']);
  });
});

describe('the economy of one run', () => {
  /** What a full clear of the Mossback puts in the stockpile, from the loot and finds in the data. */
  function harvestOf(): Record<string, number> {
    const total: Record<string, number> = {};
    const ids = [...MOSSBACK_MAP.finds.map((f) => f.id), ...MOSSBACK_MAP.chambers.flatMap((c) => c.fight?.loot ?? [])];
    for (const id of ids) for (const [k, n] of Object.entries(itemDef(id).gives ?? {})) total[k] = (total[k] ?? 0) + (n as number);
    return total;
  }

  it('the run pays for the first garden upgrade and the Ember spear, but not the hut', () => {
    const c = newCamp();
    const got = harvestOf();
    const have = (k: string) => (c.resources as Record<string, number>)[k] + (got[k] ?? 0);
    for (const [k, n] of Object.entries(CAMP.garden.upgradeCost)) expect(have(k)).toBeGreaterThanOrEqual(n!);
    for (const k of ['sinew', 'bone', 'moss']) {
      const need = ((CAMP.garden.upgradeCost as Record<string, number>)[k] ?? 0) + ((CAMP.emberSpear.recipe as Record<string, number>)[k] ?? 0);
      expect(have(k)).toBeGreaterThanOrEqual(need);
    }
    // Resin: the hut needs the garden's yield on top of what the run brings.
    expect(have('resin')).toBeLessThan(CAMP.hut.cost.resin!);
    expect(have('resin') + CAMP.garden.yield[0]).toBeGreaterThanOrEqual(CAMP.hut.cost.resin!);
  });

  it('the hut and then the spear take a few more returns, so resin is the late goal', () => {
    const resin = harvestOf().resin + newCamp().resources.resin;
    let returns = 0;
    let have = resin;
    const need = CAMP.hut.cost.resin! + CAMP.emberSpear.recipe.resin!;
    while (have < need) {
      have += CAMP.garden.yield[1];
      returns += 1;
    }
    expect(returns).toBeGreaterThanOrEqual(1);
    expect(returns).toBeLessThanOrEqual(3);
  });
});

describe('the Spotter arrives', () => {
  it('speaks first and always, and the others answer only if they are alive', () => {
    expect(MOMENTS.arrival.lines[0].who).toBe('spotter');
    expect(linesFor('arrival', ['hunter', 'brewer', 'spotter'])).toHaveLength(4);
    expect(linesFor('arrival', ['spotter']).map((l) => l.who)).toEqual(['spotter', 'spotter']);
    expect(linesFor('arrival', ['brewer', 'spotter']).map((l) => l.who)).toEqual(['spotter', 'brewer', 'spotter']);
  });
});

describe('saving the new parts', () => {
  it('experience, paths, the garden and the hut survive a save', () => {
    let c = levelUp(ripe(), 'hunter');
    c = buildHut(wakeGarden({ ...c, resources: { ...c.resources, resin: 20 } }));
    c = upgradeGarden({ ...c, resources: { ...c.resources, moss: 5, bone: 5, sinew: 5 } });
    const snap = { ...freshSnapshot(), camp: c };
    const back = decode(encode(snap))!;
    expect(back.camp.heroes).toEqual(c.heroes);
    expect(back.camp.garden).toEqual({ awake: true, level: 1 });
    expect(back.camp.hutBuilt).toBe(true);
    expect(progressOf(back.camp, 'hunter').path).toBe('tracker');
  });

  it('a save from before milestone 12 loads with everyone at level 1 and a sleeping garden', () => {
    const old = JSON.parse(encode(freshSnapshot()));
    delete old.camp.heroes;
    delete old.camp.garden;
    delete old.camp.hutBuilt;
    const back = decode(JSON.stringify(old))!;
    expect(progressOf(back.camp, 'hunter')).toEqual({ xp: 0, level: 1, path: null });
    expect(back.camp.garden).toEqual({ awake: false, level: 0 });
    expect(back.camp.hutBuilt).toBe(false);
    expect(back.story).toEqual(newStory());
  });

  it('a damaged path or level is dropped, not trusted', () => {
    const snap = JSON.parse(encode(freshSnapshot()));
    snap.camp.heroes = { hunter: { xp: 3, level: 9, path: 'lookout' }, brewer: { xp: 'x' } };
    snap.camp.garden = { awake: true, level: 7 };
    const back = decode(JSON.stringify(snap))!;
    expect(back.camp.heroes.hunter).toEqual({ xp: 3, level: XP.maxLevel, path: null });
    expect(back.camp.heroes.brewer).toBeUndefined();
    expect(back.camp.garden.level).toBe(CAMP.garden.maxLevel);
  });
});

describe('the balance log', () => {
  const entry = (result: 'won' | 'lost') => ({ at: 1, where: 'Fern hollow', inside: true, foes: ['Moss boar'], squad: ['hunter'] as KindId[], result, rounds: 4, auto: false, fallen: 0, hpLeft: 8, hpMax: 12 });

  it('counts fights per game and keeps them across a restart', () => {
    let log = newLog(0);
    log = logFight(logFight(log, entry('won')), entry('lost'));
    log = startGame(log, 100);
    log = logFight(log, entry('won'));
    expect(fightsOf(log, 0)).toHaveLength(2);
    expect(fightsOf(log, 1)).toHaveLength(1);
    expect(summarize(fightsOf(log, 'all'))).toMatchObject({ fights: 3, won: 2, lost: 1 });
    expect(summarize(fightsOf(log, 0)).winRate).toBe(0.5);
    expect(summarize([]).winRate).toBeNull();
  });

  it('times a run from walking in to walking out, and the whole game by play time', () => {
    let log = newLog(0);
    log = addPlayMs(log, 5000);
    log = startRun(log, 1000);
    log = addPlayMs(log, 60000);
    log = endRun(log, 91000, 'walkedOut', 11);
    expect(log.runs).toEqual([{ game: 0, ms: 90000, result: 'walkedOut', chambers: 11, playMs: 60000 }]);
    expect(endRun(log, 99999, 'lost', 1)).toBe(log);
    log = markEnded(addPlayMs(log, 1000));
    expect(log.games[0].endedMs).toBe(66000);
    expect(markEnded(addPlayMs(log, 5000)).games[0].endedMs).toBe(66000);
    expect(clock(66000)).toBe('1:06');
  });

  it('keeps only the newest entries and reads back from storage', () => {
    let log = newLog(0);
    for (let i = 0; i < LOG_LIMIT + 5; i++) log = logFight(log, entry('won'));
    expect(log.fights).toHaveLength(LOG_LIMIT);
    expect(decodeLog(JSON.stringify(log), 0)).toEqual(log);
    expect(decodeLog('nonsense', 5).games[0].startedAt).toBe(5);
    expect(decodeLog(null, 7).fights).toEqual([]);
  });

  it('logs a fight played in place inside the Mossback and pays the heroes who stood', () => {
    const ch = chamberById('d')!;
    // The open dungeon reports the fight when its last creature falls: the heroes who were in it and the chamber's creatures.
    const played = fightOut(reachFight('d', ['hunter', 'brewer']));
    const won = played.events.find((e) => e.kind === 'won' && e.chamber.id === ch.id);
    if (!won || won.kind !== 'won') throw new Error('the log slope was not won');
    const s = won.report;
    expect(s.phase).toBe('won');
    const r = reportFight({ where: ch.name, inside: true, auto: true }, s);
    expect(r.entry).toMatchObject({ where: 'Log slope', inside: true, auto: true, result: 'won', squad: ['hunter', 'brewer'] });
    expect(r.entry.rounds).toBe(s.round);
    expect(r.foes).toEqual(['puffcap', 'glowBeetle', 'glowBeetle', 'glowBeetle']);
    const before = recruit(newCamp(), 'brewer');
    const after = addXp(before, r.standing, xpForFoes(r.foes));
    for (const h of r.standing) expect(progressOf(after, h).xp - progressOf(before, h).xp).toBe(xpForFoes(r.foes));
    const log = logFight(startGame(newLog(0), 0), { ...r.entry, at: 1 });
    expect(fightsOf(log, 'all')).toHaveLength(1);
    expect(fightsOf(log, 'all')[0]).toMatchObject({ where: 'Log slope', inside: true, result: 'won' });
  });

  it('turns a finished fight into an entry with who stood and what fell', () => {
    const s = newArena({ heroes: ['hunter', 'brewer'], foes: ['glowBeetle'] });
    get(s, 'brewer').alive = false;
    get(s, 'brewer').hp = 0;
    s.units.filter((u) => u.side === 'foe').forEach((u) => ((u.alive = false), (u.hp = 0)));
    s.phase = 'won';
    s.round = 3;
    const r = reportFight({ where: 'Log slope', inside: true, auto: true }, s);
    expect(r.standing).toEqual(['hunter']);
    expect(r.foes).toEqual(['glowBeetle', 'glowBeetle', 'glowBeetle']);
    expect(xpForFoes(r.foes)).toBe(3);
    expect(r.entry).toMatchObject({ result: 'won', rounds: 3, fallen: 1, auto: true, foes: ['Glow beetle'] });
  });
});
