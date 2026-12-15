import { describe, expect, it } from 'vitest';
import { heroGear, newCamp, recruit } from '../src/camp/camp';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { chamberById, fightIsAuto, startChamberFight } from '../src/corpse/corpse';
import { autoPlanHeroes, healthWarning, warningKey, type Stance } from '../src/fight/autoplay';
import { hexDistance } from '../src/hex/hex';
import { isEdge } from '../src/board/board';
import { resolveRound } from '../src/fight/resolve';
import { AUTO, type KindId } from '../src/fight/rules';
import { cloneFight, living, unitById, type FightState } from '../src/fight/state';
import { newOverworld, withHeroes } from '../src/overworld/world';

// Automatic fights (milestone 9): which fights run on their own, how a stance plays them, and the health warning.

function squad(kinds: KindId[], hp: Partial<Record<KindId, number>> = {}) {
  const camp = recruit(recruit(newCamp(), 'brewer'), 'spotter');
  const w = withHeroes(newOverworld(['hunter']), kinds.map((kind) => ({ kind, gear: heroGear(camp, kind) })), kinds[0]);
  return { ...w, squad: w.squad.map((m) => ({ ...m, hp: Math.min(m.maxHp, hp[m.kind] ?? m.maxHp) })) };
}

function fightOf(chamber: string, kinds: KindId[] = ['hunter', 'brewer'], hp: Partial<Record<KindId, number>> = {}, seed = 1): FightState {
  return startChamberFight(squad(kinds, hp), chamberById(chamber)!, seed);
}

function play(s: FightState, opts: Parameters<typeof autoPlanHeroes>[1], rounds = 25): FightState {
  for (let n = 0; n < rounds && s.phase === 'plan'; n++) {
    autoPlanHeroes(s, opts);
    s = resolveRound(s).state;
  }
  return s;
}

describe('which fights run on their own', () => {
  it('keeps the first Thicket, the lynx and the boss manual, and runs a later Thicket by itself', () => {
    const thickets = MOSSBACK_MAP.chambers.filter((c) => c.type === 'thicket');
    expect(thickets.map((c) => c.name)).toEqual(['Fern hollow', 'Log slope', 'Lynx run']);
    expect(fightIsAuto(chamberById('b'))).toBe(false);
    expect(fightIsAuto(chamberById('d'))).toBe(true);
    expect(fightIsAuto(chamberById('f'))).toBe(false);
    expect(fightIsAuto(chamberById('j'))).toBe(false);
  });

  it('has no automatic fight except a Thicket that is neither the first nor the lynx', () => {
    const auto = MOSSBACK_MAP.chambers.filter((c) => fightIsAuto(c));
    expect(auto.map((c) => c.id)).toEqual(['d']);
    expect(auto.every((c) => c.type === 'thicket')).toBe(true);
    expect(fightIsAuto(undefined)).toBe(false);
    expect(fightIsAuto(chamberById('a'))).toBe(false);
  });
});

describe('a later Thicket plays itself', () => {
  const stances: Stance[] = ['aggressive', 'careful'];
  const seeds = Array.from({ length: 60 }, (_, i) => i + 1);

  for (const stance of stances) {
    it(`wins at least 90% of the time on the ${stance} stance, from full health and from half`, () => {
      for (const hp of [{}, { hunter: 6, brewer: 6 }] as Partial<Record<KindId, number>>[]) {
        let won = 0;
        for (const seed of seeds) if (play(fightOf('d', ['hunter', 'brewer'], hp, seed), { stance }).phase === 'won') won++;
        expect(won / seeds.length, `${stance} ${JSON.stringify(hp)}`).toBeGreaterThanOrEqual(0.9);
      }
    });

    it(`lets a lone survivor win it on the ${stance} stance`, () => {
      for (const kind of ['hunter', 'brewer'] as KindId[]) {
        let won = 0;
        for (const seed of seeds) if (play(fightOf('d', [kind], {}, seed), { stance }).phase === 'won') won++;
        expect(won / seeds.length, `${stance} ${kind}`).toBeGreaterThanOrEqual(0.9);
      }
    });
  }

  it('is the same fight every time for one seed', () => {
    const a = play(fightOf('d'), { stance: 'careful' });
    const b = play(fightOf('d'), { stance: 'careful' });
    expect(a.units.map((u) => u.hp)).toEqual(b.units.map((u) => u.hp));
  });

  it('plans every living hero, and clears what was planned before', () => {
    const s = fightOf('d');
    autoPlanHeroes(s);
    const first = living(s, 'hero').map((u) => u.plan.length);
    expect(first.every((n) => n > 0)).toBe(true);
    autoPlanHeroes(s);
    expect(living(s, 'hero').map((u) => u.plan.length)).toEqual(first);
  });
});

describe('stances', () => {
  it('a careful lone Hunter beats the fight that an aggressive one loses to half the time', () => {
    const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
    const wins = (stance: Stance) => seeds.filter((seed) => play(fightOf('f', ['hunter'], {}, seed), { stance }).phase === 'won').length;
    expect(wins('careful')).toBeGreaterThan(wins('aggressive'));
    expect(wins('careful') / seeds.length).toBeGreaterThanOrEqual(0.9);
  });

  it('a careful hero steps back from a foe next to it, an aggressive one stays and fights', () => {
    const make = (stance: Stance) => {
      const s = fightOf('b', ['hunter']);
      const hunter = unitById(s, 'hunter')!;
      const boar = unitById(s, 'mossBoar')!;
      boar.hex = { q: hunter.hex.q + 1, r: hunter.hex.r - 1 };
      boar.plan = [];
      const before = hexDistance(hunter.hex, boar.hex);
      autoPlanHeroes(s, { stance });
      return { before, hunter, boar, s };
    };
    const careful = make('careful');
    expect(careful.before).toBe(1);
    expect(careful.hunter.plan[0].type === 'step' || careful.hunter.plan[0].type === 'dash').toBe(true);
    const aggressive = make('aggressive');
    expect(aggressive.hunter.plan[0].type === 'step' || aggressive.hunter.plan[0].type === 'dash').toBe(false);
  });
});

describe('pulling a hero back', () => {
  it('keeps a pulled-back hero out of the fight: it only moves away and heals', () => {
    const s = fightOf('d');
    autoPlanHeroes(s, { heldBack: ['hunter'] });
    const hunter = unitById(s, 'hunter')!;
    expect(hunter.plan.every((a) => a.type === 'step' || a.type === 'dash' || a.type === 'salve')).toBe(true);
    // The rest of the squad keeps fighting.
    expect(unitById(s, 'brewer')!.plan.some((a) => a.type !== 'step' && a.type !== 'dash')).toBe(true);
  });

  it('still lets the rest of the squad win', () => {
    const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
    const won = seeds.filter((seed) => play(fightOf('d', ['hunter', 'brewer'], {}, seed), { heldBack: ['brewer'] }).phase === 'won').length;
    expect(won / seeds.length).toBeGreaterThanOrEqual(0.9);
  });

  it('a hero held back heals an ally who is only slightly hurt', () => {
    const s = fightOf('d', ['hunter', 'brewer'], { hunter: 10 });
    autoPlanHeroes(s, { heldBack: ['brewer'] });
    expect(unitById(s, 'brewer')!.plan.some((a) => a.type === 'salve' && a.target === 'hunter')).toBe(true);
  });
});

describe('retreating', () => {
  it('heads for the edge and pulls the squad out within a few rounds', () => {
    for (const chamber of ['d', 'j']) {
      const s = play(fightOf(chamber), { retreat: true }, 6);
      expect(s.phase, chamber).toBe('retreated');
      expect(s.round).toBeLessThanOrEqual(4);
    }
  });

  it('plans a hero already on the edge to retreat first', () => {
    const s = fightOf('d');
    const hunter = unitById(s, 'hunter')!;
    expect(isEdge(s.board, hunter.hex)).toBe(true);
    autoPlanHeroes(s, { retreat: true });
    expect(hunter.plan[0].type).toBe('retreat');
  });
});

describe('the health warning', () => {
  it('stays quiet while everyone is healthy', () => {
    expect(healthWarning(fightOf('d'), [])).toBeNull();
  });

  it('warns once about a hero at or below the warning share, then only if the hero falls', () => {
    const s = fightOf('d');
    const hunter = unitById(s, 'hunter')!;
    hunter.hp = Math.floor(hunter.maxHp * AUTO.warnShare);
    const w = healthWarning(s, [])!;
    expect(w).toMatchObject({ hero: 'hunter', kind: 'hurt', hp: hunter.hp });
    expect(healthWarning(s, [warningKey(w)])).toBeNull();
    hunter.hp = 0;
    hunter.alive = false;
    const down = healthWarning(s, [warningKey(w)])!;
    expect(down).toMatchObject({ hero: 'hunter', kind: 'down' });
    expect(healthWarning(s, [warningKey(w), warningKey(down)])).toBeNull();
  });

  it('does not warn about a hero just above the share, and a fallen hero is not warned as hurt as well', () => {
    const s = fightOf('d');
    const brewer = unitById(s, 'brewer')!;
    brewer.hp = Math.floor(brewer.maxHp * AUTO.warnShare) + 1;
    expect(healthWarning(s, [])).toBeNull();
    brewer.alive = false;
    expect(healthWarning(s, [])?.kind).toBe('down');
  });

  it('never looks at the foes', () => {
    const s = fightOf('d');
    for (const u of s.units) if (u.side === 'foe') u.hp = 1;
    expect(healthWarning(s, [])).toBeNull();
    expect(cloneFight(s).units.length).toBe(s.units.length);
  });
});
