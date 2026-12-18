import { describe, expect, it } from 'vitest';
import { cellAt, withTerrain } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { POLLEN_WIND, bank, chamberAt, chamberById } from '../src/corpse/corpse';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { newCamp } from '../src/camp/camp';
import type { Stance } from '../src/fight/autoplay';
import { planFoes } from '../src/fight/ai';
import { driftPollen, pollenNext } from '../src/fight/resolve';
import { ACTIONS, AI, ARENA, FIGHT, LIVING, UNIT_KINDS, type KindId } from '../src/fight/rules';
import { isConcealed } from '../src/fight/sight';
import { cloneFight, living, unitById, type FightState } from '../src/fight/state';
import { actorOf, autoTurn, foeChoice, foeTurn, heroChoice, takeTurn, type TurnChoice } from '../src/fight/turns';
import { visibleFoes } from '../src/fight/plan';
import { hexDistance, hexEquals, hexKey, type Hex } from '../src/hex/hex';
import { battleOf, reachFight, winNow } from './mossbackWalk';

// Milestone 10: the moss lynx and the strangler orchid. Every test here plays on the corpse map, in turn order: the lynx's
// moss and the orchid's roots and pollen are the Mossback's own ground, with no arena. Since milestone 16 the squad walks up
// in the open dungeon until the creatures wake, and the chamber's fight is then played on its own (battleOf).

/** The chamber's fight as it starts in the open dungeon, the squad having walked up to it. */
function fightOf(chamber: string, kinds: KindId[] = ['hunter', 'brewer'], seed = 1): FightState {
  return battleOf(reachFight(chamber, kinds), chamber, seed);
}

/** Plays a fight inside the corpse to its end, in turn order, every unit by its automatic choice. */
function playTurns(s: FightState, stance: Stance = 'aggressive'): FightState {
  for (let n = 0; n < 3000 && s.phase === 'plan'; n++) s = autoTurn(s, { stance }).state;
  return s;
}

/** Makes `id` the next to act, by holding everyone else's clock back a tick. Changes `s`. */
function nextUp(s: FightState, id: string): FightState {
  const t = s.turns!;
  for (const u of s.units) if (u.id !== id && t.clocks[u.id] <= t.clocks[id]) t.clocks[u.id] = t.clocks[id] + 1;
  return s;
}

/** Open floor of the fight's board that nobody stands on. */
function freeFloor(s: FightState): Hex[] {
  return s.board.cells.filter((c) => !TERRAIN[c.terrain].blocksMove && !s.units.some((u) => u.alive && hexEquals(u.hex, c.hex))).map((c) => c.hex);
}

const strikes = (r: { frames: { strikes: { type: string; hits: { id: string; damage: number }[] }[] }[] }, type: string) => r.frames.flatMap((f) => f.strikes).find((st) => st.type === type);

const seeds = Array.from({ length: 40 }, (_, i) => i + 1);

describe('the moss lynx', () => {
  it('lies hidden in its moss in the Lynx run as the fight starts, a stalk away from the doorway', () => {
    const s = fightOf('f');
    const lynx = unitById(s, 'mossLynx')!;
    expect(chamberAt(lynx.hex)?.id).toBe('f');
    expect(cellAt(s.board, lynx.hex)!.terrain).toBe('moss');
    const heroes = living(s, 'hero').map((u) => u.hex);
    expect(isConcealed(s.board, 'mossLynx', lynx.hex, false, heroes)).toBe(true);
    expect(visibleFoes(s, unitById(s, 'hunter')!)).toEqual([]);
    expect(s.units.filter((u) => u.side === 'foe')).toHaveLength(1);
    // An ambush: close enough to crouch at once, not so close that anyone stands next to it.
    const d = hexDistance(lynx.hex, unitById(s, 'hunter')!.hex);
    expect(d).toBeGreaterThan(1);
    expect(d).toBeLessThanOrEqual(AI.mossLynx.stalkDistance);
  });

  it('is seen by a hero standing next to it, but not by one two hexes off', () => {
    const s = fightOf('f');
    const lynx = unitById(s, 'mossLynx')!.hex;
    const one = freeFloor(s).find((h) => hexDistance(h, lynx) === 1)!;
    const two = freeFloor(s).find((h) => hexDistance(h, lynx) === 2)!;
    expect(isConcealed(s.board, 'mossLynx', lynx, false, [two])).toBe(true);
    expect(isConcealed(s.board, 'mossLynx', lynx, false, [one])).toBe(false);
  });

  it('stays hidden while it holds still and is given away on a turn it moves', () => {
    const s = nextUp(fightOf('f'), 'mossLynx');
    const still = takeTurn(s, { type: 'wait' }).state;
    expect(unitById(still, 'mossLynx')!.exposed).toBeFalsy();
    const lynx = unitById(s, 'mossLynx')!.hex;
    const to = freeFloor(s).find((h) => hexDistance(h, lynx) === 1 && cellAt(s.board, h)!.terrain === 'moss') ?? freeFloor(s).find((h) => hexDistance(h, lynx) === 1)!;
    const moved = takeTurn(s, { type: 'step', by: { q: to.q - lynx.q, r: to.r - lynx.r } }).state;
    expect(hexEquals(unitById(moved, 'mossLynx')!.hex, to)).toBe(true);
    expect(unitById(moved, 'mossLynx')!.exposed).toBe(true);
  });

  it('stalks: from the far end of the run it creeps closer and holds about three hexes out, never clawing first', () => {
    const base = fightOf('f', ['hunter']);
    const hunter = unitById(base, 'hunter')!.hex;
    // The moss farthest from the squad.
    const far = freeFloor(base).filter((h) => cellAt(base.board, h)!.terrain === 'moss').sort((a, b) => hexDistance(b, hunter) - hexDistance(a, hunter))[0];
    expect(hexDistance(far, hunter)).toBeGreaterThan(AI.mossLynx.stalkDistance + 1);
    for (const seed of seeds) {
      const s = fightOf('f', ['hunter'], seed);
      const lynx = unitById(s, 'mossLynx')!;
      lynx.hex = { ...far };
      planFoes(s);
      expect(lynx.plan.some((a) => a.type === 'claw'), `seed ${seed}`).toBe(false);
      const end = lynx.plan.reduce((h, a) => (a.by ? { q: h.q + a.by.q, r: h.r + a.by.r } : h), lynx.hex);
      expect(hexDistance(end, hunter)).toBeGreaterThanOrEqual(2);
      expect(hexDistance(end, hunter)).toBeLessThan(hexDistance(far, hunter));
    }
  });

  it('crouches a turn before it pounces: the tell marks the hexes round its target, and a dash gets clear', () => {
    let crouched: FightState | null = null;
    for (const seed of seeds) {
      const s = nextUp(fightOf('f', ['hunter'], seed), 'mossLynx');
      const r = foeTurn(s);
      if (r.choice === 'crouch') {
        crouched = r.state;
        break;
      }
    }
    expect(crouched, 'the lynx crouches within a few seeds').not.toBeNull();
    const lynx = unitById(crouched!, 'mossLynx')!;
    expect(lynx.pending?.strike).toBe('pounce');
    expect(lynx.exposed).toBe(true);
    const target = unitById(crouched!, 'hunter')!;
    expect(lynx.pending!.hexes.some((h) => hexEquals(h, target.hex))).toBe(true);
    expect(lynx.pending!.hexes.length).toBeGreaterThan(3);

    // Standing still takes the pounce. A dash out of the marked hexes does not.
    const stay = nextUp(cloneFight(crouched!), 'mossLynx');
    const hit = strikes(takeTurn(stay, { type: 'wait' }), 'pounce');
    expect(hit?.hits).toEqual([{ id: 'hunter', damage: ACTIONS.pounce.damage }]);
    const dodge = nextUp(cloneFight(crouched!), 'hunter');
    const safe = freeFloor(dodge).filter((h) => hexDistance(h, target.hex) === 2 && !lynx.pending!.hexes.some((m) => hexEquals(m, h)));
    const dash = safe.map((h) => heroChoice(dodge, { type: 'dash', by: { q: h.q - target.hex.q, r: h.r - target.hex.r } })).find((c) => 'choice' in c);
    expect(dash, 'a dash out of the marked hexes').toBeDefined();
    const dodged = nextUp(takeTurn(dodge, (dash as { choice: TurnChoice }).choice).state, 'mossLynx');
    expect(strikes(takeTurn(dodged, { type: 'wait' }), 'pounce')?.hits).toEqual([]);
  });

  it('is a fight the squad wins from full health, with a scratch or two to show for it', () => {
    let won = 0;
    let lost = 0;
    for (const seed of seeds) {
      const s = playTurns(fightOf('f', ['hunter', 'brewer'], seed));
      if (s.phase === 'won') won++;
      lost += s.units.filter((u) => u.side === 'hero').reduce((n, u) => n + (u.maxHp - u.hp), 0);
    }
    expect(won / seeds.length).toBeGreaterThanOrEqual(0.9);
    expect(lost).toBeGreaterThan(0);
  });

  it('can be beaten by a lone survivor too, though it is balanced for two', () => {
    // Alone, the Hunter plays it carefully (in turn order an aggressive lone Hunter loses most lynx fights).
    const lone = seeds.filter((seed) => playTurns(fightOf('f', ['hunter'], seed), 'careful').phase === 'won').length;
    expect(lone / seeds.length).toBeGreaterThanOrEqual(0.3);
    const pair = seeds.filter((seed) => playTurns(fightOf('f', ['hunter', 'brewer'], seed)).phase === 'won').length;
    expect(pair).toBeGreaterThanOrEqual(lone);
  });

  it('stands in the Lynx run: manual, with loot and no vine snake', () => {
    const ch = chamberById('f')!;
    expect(ch.fight!.foes).toEqual(['mossLynx']);
    expect(ch.fight!.auto).toBeFalsy();
    expect(ch.fight!.loot).toEqual(['f-sinew', 'f-pelt']);
    expect(UNIT_KINDS.mossLynx.hides).toBe(true);
  });
});

describe('the strangler orchid', () => {
  const roots = (s: FightState) => s.units.filter((u) => u.kind === 'feedRoot');
  const orchidOf = (s: FightState) => unitById(s, 'orchid')!;
  const clouds = (f: FightState) => f.board.cells.filter((c) => c.terrain === 'pollen').map((c) => c.hex);

  it('is the heart hollow fight: a rooted orchid with its feeding roots on the roots drawn round the heart', () => {
    const s = fightOf('j');
    expect(s.units.filter((u) => u.side === 'foe').map((u) => u.kind)).toEqual(['orchid', 'feedRoot', 'feedRoot', 'feedRoot']);
    expect(roots(s)).toHaveLength(ARENA.rootCount);
    // In place on the corpse map: the orchid grips the heart itself, and each root lies on the map's roots next to it.
    expect(hexEquals(orchidOf(s).hex, chamberById('j')!.at!)).toBe(true);
    for (const r of roots(s)) {
      expect(hexDistance(r.hex, orchidOf(s).hex)).toBe(1);
      expect(cellAt(MOSSBACK_MAP.board, r.hex)!.terrain).toBe('roots');
    }
    for (const u of s.units.filter((x) => x.side === 'foe')) expect(chamberAt(u.hex)?.id).toBe('j');
    expect(new Set(s.units.map((u) => hexKey(u.hex))).size).toBe(s.units.length);
    expect(chamberById('j')!.fight!.auto).toBeFalsy();
    for (const r of roots(s)) expect(visibleFoes(s, unitById(s, 'hunter')!).some((v) => v.id === r.id)).toBe(true);
  });

  it('never moves, however long the fight goes', () => {
    const s = fightOf('j');
    const start = hexKey(orchidOf(s).hex);
    expect(UNIT_KINDS.orchid.actions.some((a) => ACTIONS[a].effect === 'move')).toBe(false);
    let cur = s;
    for (let n = 0; n < 60 && cur.phase === 'plan'; n++) {
      cur = autoTurn(cur).state;
      expect(hexKey(orchidOf(cur).hex)).toBe(start);
    }
  });

  it('draws a vine back a turn ahead, then lashes the hexes round its target, and rests after', () => {
    const s = nextUp(fightOf('j', ['hunter']), 'orchid');
    const hunter = unitById(s, 'hunter')!;
    // From the doorway the hunter is in lash range, out of thorn range.
    expect(hexDistance(hunter.hex, orchidOf(s).hex)).toBeLessThanOrEqual(AI.orchid.lashRange);
    expect(hexDistance(hunter.hex, orchidOf(s).hex)).toBeGreaterThan(AI.orchid.thornRange);
    const drawn = foeTurn(s);
    expect(drawn.choice).toBe('drawBack');
    const orchid = orchidOf(drawn.state);
    expect(orchid.pending?.strike).toBe('vineLash');
    expect(orchid.pending!.hexes.some((h) => hexEquals(h, hunter.hex))).toBe(true);
    // The hunter stays put and takes the lash, and the vine does not draw back again straight after.
    const lashed = takeTurn(nextUp(drawn.state, 'orchid'), { type: 'wait' });
    expect(lashed.choice).toBe('vineLash');
    expect(strikes(lashed, 'vineLash')?.hits).toEqual([{ id: 'hunter', damage: ACTIONS.vineLash.damage }]);
    const after = nextUp(lashed.state, 'orchid');
    expect(foeChoice(cloneFight(after)).type).not.toBe('drawBack');
  });

  it('feeds from its roots: heals 3 for every root that lives, and plans no feed once they are cut', () => {
    for (const alive of [3, 2, 1, 0]) {
      const s = nextUp(fightOf('j', ['hunter']), 'orchid');
      orchidOf(s).hp = 10;
      roots(s).forEach((r, i) => {
        if (i >= alive) r.alive = false;
      });
      const probe = cloneFight(s);
      planFoes(probe);
      expect(orchidOf(probe).plan.some((a) => a.type === 'feed'), `${alive} roots`).toBe(alive > 0);
      const after = takeTurn(s, { type: 'feed' }).state;
      expect(orchidOf(after).hp).toBe(10 + (ACTIONS.feed.heal ?? 0) * alive);
    }
  });

  it('wounds close only up to its full health', () => {
    const s = nextUp(fightOf('j', ['hunter']), 'orchid');
    orchidOf(s).hp = orchidOf(s).maxHp - 4;
    const after = takeTurn(s, { type: 'feed' }).state;
    expect(orchidOf(after).hp).toBe(orchidOf(after).maxHp);
  });

  it('lets the squad shoot a root down, and the roots wither when the orchid falls', () => {
    let s = nextUp(fightOf('j', ['hunter']), 'hunter');
    // A root the orchid does not stand in front of, as seen from the doorway: a shot at one behind it hits the orchid.
    const root = roots(s).find((r) => {
      const c = heroChoice(s, { type: 'aimed', target: r.id });
      return 'choice' in c && unitById(takeTurn(s, c.choice).state, r.id)!.hp < r.hp;
    })!;
    expect(root, 'a root in the hunter\'s clear sight from the doorway').toBeDefined();
    for (let n = 0; n < 4 && unitById(s, root.id)!.alive; n++) {
      s = nextUp(s, 'hunter');
      const c = heroChoice(s, { type: 'aimed', target: root.id });
      s = takeTurn(s, 'choice' in c ? c.choice : { type: 'wait' }).state;
    }
    expect(unitById(s, root.id)!.alive).toBe(false);
    expect(orchidOf(s).alive).toBe(true);

    const end = nextUp(fightOf('j', ['hunter']), 'hunter');
    orchidOf(end).hp = 1;
    const shot = heroChoice(end, { type: 'quick', target: 'orchid' });
    expect('choice' in shot).toBe(true);
    const won = takeTurn(end, (shot as { choice: TurnChoice }).choice).state;
    expect(won.phase).toBe('won');
    expect(roots(won).every((u) => !u.alive)).toBe(true);
  });

  it('lays its pollen where the map draws it, and drifts it one hex south-east a round, showing where it goes next', () => {
    const s = fightOf('j');
    const drawn = MOSSBACK_MAP.board.cells.filter((c) => c.terrain === 'pollen').map((c) => hexKey(c.hex)).sort();
    expect(clouds(s).map(hexKey).sort()).toEqual(drawn);
    expect(clouds(s)).toHaveLength(ARENA.pollenClouds);
    expect(s.wind).toEqual(POLLEN_WIND);
    for (const h of clouds(s)) expect(s.units.some((u) => hexEquals(u.hex, h))).toBe(false);
    const next = pollenNext(s);
    expect(next).toHaveLength(ARENA.pollenClouds);
    const t = cloneFight(s);
    driftPollen(t);
    expect(clouds(t).map(hexKey).sort()).toEqual(next.map(hexKey).sort());
    for (const h of clouds(s)) expect(clouds(t).some((c) => c.r === h.r && c.q === h.q + LIVING.pollenDrift)).toBe(true);
  });

  it('wraps each cloud round its own stretch of beating floor, and never loses one', () => {
    const s = fightOf('j');
    const floor = (h: Hex) => ['heartFloor', 'pollen'].includes(cellAt(s.board, h)?.terrain ?? '');
    for (const start of clouds(s)) {
      // The run of floor the cloud is on, west to east; roots and walls break it.
      let len = 1;
      for (let h = { q: start.q + 1, r: start.r }; floor(h); h = { q: h.q + 1, r: h.r }) len++;
      for (let h = { q: start.q - 1, r: start.r }; floor(h); h = { q: h.q - 1, r: h.r }) len++;
      const one = cloneFight(s);
      for (const other of clouds(s)) if (!hexEquals(other, start)) one.board = withTerrain(one.board, other, 'heartFloor');
      for (let n = 1; n <= len; n++) {
        driftPollen(one);
        expect(clouds(one)).toHaveLength(1);
        expect(chamberAt(clouds(one)[0])?.id).toBe('j');
        expect(hexEquals(clouds(one)[0], start), `after ${n} of ${len}`).toBe(n === len);
      }
    }
    // All three together, round after round: none is lost, and the orchid's own hex is never under one.
    const t = cloneFight(s);
    for (let n = 0; n < 12; n++) {
      driftPollen(t);
      expect(clouds(t).length, `round ${n}`).toBe(ARENA.pollenClouds);
      expect(clouds(t).some((h) => hexEquals(h, orchidOf(t).hex))).toBe(false);
    }
  });

  it('hurts anyone standing in pollen as the round ends', () => {
    const s = fightOf('j', ['hunter']);
    unitById(s, 'hunter')!.hex = { ...clouds(s)[0] };
    for (const u of s.units) s.turns!.clocks[u.id] = u.id === 'hunter' ? FIGHT.roundTicks - 1 : FIGHT.roundTicks;
    const r = takeTurn(s, { type: 'wait' });
    const hurt = r.frames.flatMap((f) => f.spores).find((sp) => sp.id === 'hunter');
    expect(hurt?.damage).toBe(LIVING.pollenDamage);
    expect(r.state.round).toBe(2);
  });

  it('is a boss the squad can beat: cutting the roots first ends it within a few rounds', () => {
    let won = 0;
    let tail = 0;
    for (const seed of seeds) {
      let s = fightOf('j', ['hunter', 'brewer'], seed);
      let rootsDown: number | null = null;
      for (let n = 0; n < 3000 && s.phase === 'plan'; n++) {
        s = autoTurn(s).state;
        if (rootsDown === null && roots(s).every((u) => !u.alive)) rootsDown = s.round;
      }
      if (s.phase === 'won') {
        won++;
        expect(rootsDown).not.toBeNull();
        tail = Math.max(tail, s.round - (rootsDown ?? s.round));
      }
    }
    expect(won / seeds.length).toBeGreaterThanOrEqual(0.9);
    expect(tail).toBeLessThanOrEqual(5);
  });

  it('is not beaten by shooting the orchid alone: the feeding keeps pace', () => {
    // Heroes who ignore the roots and only shoot the orchid for four rounds do not get it below half.
    let s = fightOf('j', ['hunter', 'brewer']);
    for (let n = 0; n < 400 && s.phase === 'plan' && s.round <= 4; n++) {
      const u = actorOf(s)!;
      if (u.side === 'foe') {
        s = foeTurn(s).state;
        continue;
      }
      const c = heroChoice(s, { type: 'quick', target: 'orchid' });
      s = takeTurn(s, 'choice' in c ? c.choice : { type: 'wait' }).state;
    }
    expect(s.round).toBeGreaterThan(4);
    expect(orchidOf(s).hp).toBeGreaterThan(orchidOf(s).maxHp / 2);
  });

  it('plays to an end with a lone survivor', () => {
    // Walking in from the vein tunnel, a lone Hunter cannot see the root behind the orchid and loses or runs out of time
    // (milestone 16). The rebalance in milestone 21 picks this up; here the fight must still end.
    for (const seed of seeds.slice(0, 5)) expect(playTurns(fightOf('j', ['hunter'], seed), 'careful').phase).not.toBe('plan');
  });

  it('frees a glowing cutting, which the stockpile keeps as a story item', () => {
    const r = winNow(reachFight('j'));
    const won = r.events.find((e) => e.kind === 'won');
    expect(won?.kind === 'won' && won.chamber.id).toBe('j');
    const loot = won?.kind === 'won' ? won.loot.map((l) => l.item) : [];
    expect(loot).toEqual(['j-resin', 'j-cutting']);
    const camp = bank(newCamp(), loot);
    expect(camp.artifacts).toContain('Glowing cutting');
    expect(MOSSBACK_MAP.chambers.find((c) => c.id === 'j')!.fight!.foes).toEqual(['orchid']);
  });

  it('keeps its numbers in one place', () => {
    expect(AI.orchid.lashRange).toBeGreaterThan(AI.orchid.thornRange);
    expect(UNIT_KINDS.feedRoot.partOf).toBe('orchid');
  });
});
