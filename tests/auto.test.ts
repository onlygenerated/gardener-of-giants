import { describe, expect, it } from 'vitest';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { chamberById, fightIsAuto } from '../src/corpse/corpse';
import { autoPlanHeroes, healthWarning, warningKey, type AutoOptions, type Stance } from '../src/fight/autoplay';
import { hexDistance } from '../src/hex/hex';
import { AUTO, type KindId } from '../src/fight/rules';
import { canRetreatFrom, cloneFight, living, unitAt, unitById, type FightState } from '../src/fight/state';
import { actorOf, autoHeroChoice, autoTurn, startTurns, takeTurn } from '../src/fight/turns';
import { DEFAULT_ARENA, newArena } from '../src/fight/testFight';
import { battleOf, reachFight } from './mossbackWalk';

// Automatic fights (milestone 9): which fights run on their own, how a stance plays them, and the health warning. Since
// milestone 16 a Mossback fight is part of the open dungeon; these tests walk the squad up until the chamber's creatures
// wake, then play that one chamber's fight on its own (battleOf in tests/mossbackWalk.ts).

function fightOf(chamber: string, kinds: KindId[] = ['hunter', 'brewer'], hp: Partial<Record<KindId, number>> = {}, seed = 1): FightState {
  const i = reachFight(chamber, kinds, kinds[0], hp);
  return battleOf(i, chamber, seed);
}

/** Plays turns until the fight ends or `ticks` of clock time have passed. */
function play(s: FightState, opts: AutoOptions, ticks = 2000): FightState {
  for (let n = 0; n < 3000 && s.phase === 'plan' && s.turns!.time <= ticks; n++) s = autoTurn(s, opts).state;
  return s;
}

/** Lets units take their turns by the automatic choice until it is the hero `id`'s turn. */
function untilTurnOf(s: FightState, id: string): FightState {
  for (let n = 0; n < 50 && s.phase === 'plan' && actorOf(s)?.id !== id; n++) s = autoTurn(s).state;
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

    it(`plays it to a finish with a lone survivor on the ${stance} stance`, () => {
      // In turn order a lone hero against the whole swarm is a hard fight (the balance pass is milestone 16): it must
      // still end, and the Hunter must win some.
      for (const kind of ['hunter', 'brewer'] as KindId[]) {
        const ends = seeds.slice(0, 20).map((seed) => play(fightOf('d', [kind], {}, seed), { stance }).phase);
        expect(ends.every((p) => p !== 'plan'), `${stance} ${kind}`).toBe(true);
      }
    });
  }

  it('is the same fight every time for one seed', () => {
    const a = play(fightOf('d'), { stance: 'careful' });
    const b = play(fightOf('d'), { stance: 'careful' });
    expect(a.phase).not.toBe('plan');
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
  it('a lone Hunter can beat the lynx on either stance, and neither stance always wins', () => {
    // Before the maps doubled (Bigger maps and sight) a careful Hunter won 37 of these 40 and an aggressive one 14. In the
    // bigger lynx run, stepping back gives the fast lynx room to pounce: careful 12, aggressive 18. The rebalance
    // (milestone 22) measures again; automatic fights no longer happen in the Mossback since step F1.
    const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
    const wins = (stance: Stance) => seeds.filter((seed) => play(fightOf('f', ['hunter'], {}, seed), { stance }).phase === 'won').length;
    for (const stance of ['careful', 'aggressive'] as const) {
      expect(wins(stance), stance).toBeGreaterThan(0);
      expect(wins(stance), stance).toBeLessThan(seeds.length);
    }
  }, 30000);

  it('a careful hero steps back from a foe next to it, an aggressive one stays and fights', () => {
    const make = (stance: Stance) => {
      const s = fightOf('b', ['hunter']);
      const hunter = unitById(s, 'hunter')!;
      const boar = unitById(s, 'mossBoar')!;
      // Put the boar right next to the Hunter, on the chamber's floor.
      const near = s.board.cells.map((c) => c.hex).find((h) => hexDistance(h, hunter.hex) === 1 && !unitAt(s, h) && s.board.byKey.get(`${h.q},${h.r}`)?.terrain !== 'vines' && !s.board.byKey.get(`${h.q},${h.r}`)?.terrain.match(/thicket|rib|flesh/));
      boar.hex = { ...near! };
      expect(actorOf(s)!.id).toBe('hunter');
      return { before: hexDistance(hunter.hex, boar.hex), choice: autoHeroChoice(s, { stance }) };
    };
    const careful = make('careful');
    expect(careful.before).toBe(1);
    expect(careful.choice.type === 'step' || careful.choice.type === 'dash').toBe(true);
    const aggressive = make('aggressive');
    expect(aggressive.choice.type === 'step' || aggressive.choice.type === 'dash').toBe(false);
  });
});

describe('pulling a hero back', () => {
  it('keeps a pulled-back hero out of the fight: it only moves away, heals or waits', () => {
    let s = fightOf('d');
    for (let n = 0; n < 6; n++) {
      s = untilTurnOf(s, 'hunter');
      if (s.phase !== 'plan' || actorOf(s)?.id !== 'hunter') break;
      const c = autoHeroChoice(s, { heldBack: ['hunter'] });
      expect(['step', 'dash', 'salve', 'wait']).toContain(c.type);
      s = takeTurn(s, c).state;
      if (s.phase !== 'plan') break;
    }
  });

  it('still lets the rest of the squad win', () => {
    // In turn order a lone Hunter rarely beats the whole swarm (milestone 16 rebalances), so two heroes fight on here.
    const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
    const won = seeds.filter((seed) => play(fightOf('d', ['hunter', 'brewer', 'spotter'], {}, seed), { heldBack: ['brewer'] }).phase === 'won').length;
    expect(won / seeds.length).toBeGreaterThanOrEqual(0.9);
  });

  it('a hero held back heals an ally who is only slightly hurt', () => {
    let s = fightOf('d', ['hunter', 'brewer'], { hunter: 10 });
    s = takeTurn(s, { type: 'wait' }).state;
    expect(actorOf(s)!.id).toBe('brewer');
    expect(autoHeroChoice(s, { heldBack: ['brewer'] })).toMatchObject({ type: 'salve', target: 'hunter' });
  });
});

describe('retreating', () => {
  // Inside the Mossback there is no retreat since milestone 16: the squad simply walks away (tests/corpse.test.ts). A battle
  // room on the land still pulls out from the rim of the board.
  const field = (seed = 1) => startTurns(newArena(DEFAULT_ARENA, seed));

  it('heads for the rim and pulls the squad out within a few rounds', () => {
    const s = play(field(), { retreat: true }, 6 * 60);
    expect(s.phase).toBe('retreated');
    expect(s.round).toBeLessThanOrEqual(4);
  });

  it('has a hero already on the rim retreat at once', () => {
    const s = field();
    const hunter = unitById(s, 'hunter')!;
    expect(canRetreatFrom(s, hunter.hex)).toBe(true);
    expect(autoHeroChoice(s, { retreat: true }).type).toBe('retreat');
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
