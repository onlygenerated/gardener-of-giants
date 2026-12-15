import { describe, expect, it } from 'vitest';
import { cellAt } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { bank, chamberAt, chamberById, applyChamberFight, startChamberFight } from '../src/corpse/corpse';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { newCamp } from '../src/camp/camp';
import type { Stance } from '../src/fight/autoplay';
import { addAction } from '../src/fight/plan';
import { planFoes } from '../src/fight/ai';
import { driftPollen, pollenNext, resolveRound } from '../src/fight/resolve';
import { ACTIONS, AI, ARENA, LIVING, UNIT_KINDS, type KindId } from '../src/fight/rules';
import { isConcealed } from '../src/fight/sight';
import { cloneFight, living, unitById, type FightState } from '../src/fight/state';
import { newArena } from '../src/fight/testFight';
import { autoTurn } from '../src/fight/turns';
import { visibleFoes } from '../src/fight/plan';
import { hexDistance, hexEquals, hexKey, type Hex } from '../src/hex/hex';
import { reachFight, wonFight } from './mossbackWalk';

// Milestone 10: the moss lynx and the strangler orchid.

const at = (q: number, r: number): Hex => ({ q, r });

/** The chamber's fight as it starts in place on the corpse map (milestone 13), the squad having walked up to it. */
function fightOf(chamber: string, kinds: KindId[] = ['hunter', 'brewer'], seed = 1): FightState {
  const i = reachFight(chamber, kinds);
  return startChamberFight(i.world, i.corpse, chamberById(chamber)!, seed);
}

/** Plays a fight inside the corpse to its end, in turn order, every unit by its automatic choice. */
function playTurns(s: FightState, stance: Stance = 'aggressive'): FightState {
  for (let n = 0; n < 3000 && s.phase === 'plan'; n++) s = autoTurn(s, { stance }).state;
  return s;
}


const seeds = Array.from({ length: 40 }, (_, i) => i + 1);

describe('the moss lynx', () => {
  const lynxArena = (heroes: KindId[] = ['hunter']) => newArena({ heroes, foes: ['mossLynx'], board: 'moss' }, 3);

  it('lies hidden in the undergrowth of the Lynx run as the fight starts, out of the squad sight', () => {
    const s = fightOf('f');
    const lynx = s.units.find((u) => u.kind === 'mossLynx')!;
    expect(chamberAt(lynx.hex)?.id).toBe('f');
    // Its own moss comes to the map in milestone 14; until then it lies in the vines of the run, which hide it too.
    expect(TERRAIN[cellAt(s.board, lynx.hex)!.terrain].hides).toBe(true);
    const heroes = living(s, 'hero').map((u) => u.hex);
    expect(isConcealed(s.board, 'mossLynx', lynx.hex, false, heroes)).toBe(true);
    expect(visibleFoes(s, unitById(s, 'hunter')!)).toEqual([]);
    expect(s.units.filter((u) => u.side === 'foe')).toHaveLength(1);
  });

  it('is seen by a hero standing next to it, but not by one two hexes off', () => {
    const lynx = at(1, -2);
    expect(isConcealed(lynxArena().board, 'mossLynx', lynx, false, [at(1, 0)])).toBe(true);
    expect(isConcealed(lynxArena().board, 'mossLynx', lynx, false, [at(1, -1)])).toBe(false);
  });

  it('stays hidden while it holds still and is given away on a round it moves', () => {
    const s = lynxArena();
    const lynx = unitById(s, 'mossLynx')!;
    lynx.hex = at(1, -2);
    lynx.plan = [];
    const still = resolveRound(s).state;
    expect(unitById(still, 'mossLynx')!.exposed).toBe(false);
    const moving = cloneFight(s);
    unitById(moving, 'mossLynx')!.plan = [{ type: 'step', by: at(-1, 1) }];
    const moved = resolveRound(moving).state;
    expect(unitById(moved, 'mossLynx')!.exposed).toBe(true);
    expect(cellAt(moved.board, unitById(moved, 'mossLynx')!.hex)?.terrain).toBe('moss');
  });

  it('stalks: from far off it creeps closer and holds about three hexes out, never clawing first', () => {
    for (const seed of seeds) {
      const s = newArena({ heroes: ['hunter'], foes: ['mossLynx'], board: 'moss' }, seed);
      const lynx = unitById(s, 'mossLynx')!;
      const hero = unitById(s, 'hunter')!;
      lynx.hex = at(0, -3);
      hero.hex = at(-1, 3);
      planFoes(s);
      expect(lynx.plan.some((a) => a.type === 'claw'), `seed ${seed}`).toBe(false);
      const end = lynx.plan.reduce((h, a) => (a.by ? { q: h.q + a.by.q, r: h.r + a.by.r } : h), lynx.hex);
      expect(hexDistance(end, hero.hex)).toBeGreaterThanOrEqual(2);
      expect(hexDistance(end, hero.hex)).toBeLessThan(hexDistance(lynx.hex, hero.hex));
    }
  });

  it('crouches a round before it pounces: the tell marks the hexes round its target, and a dash gets clear', () => {
    let crouched: FightState | null = null;
    for (const seed of seeds) {
      const s = newArena({ heroes: ['hunter'], foes: ['mossLynx'], board: 'moss' }, seed);
      const lynx = unitById(s, 'mossLynx')!;
      lynx.hex = at(1, 0);
      unitById(s, 'hunter')!.hex = at(0, 3);
      planFoes(s);
      if (lynx.plan.some((a) => a.type === 'crouch')) {
        crouched = s;
        break;
      }
    }
    expect(crouched, 'the lynx crouches within a few seeds').not.toBeNull();
    const next = resolveRound(crouched!).state;
    const lynx = unitById(next, 'mossLynx')!;
    expect(lynx.pending?.strike).toBe('pounce');
    expect(lynx.exposed).toBe(true);
    const target = unitById(next, 'hunter')!;
    expect(lynx.pending!.hexes.some((h) => hexEquals(h, target.hex))).toBe(true);
    expect(lynx.pending!.hexes.length).toBeGreaterThan(3);
    expect(lynx.plan[0].type).toBe('pounce');

    // Standing still takes the pounce. A dash out of the marked hexes does not.
    const stay = cloneFight(next);
    const hit = resolveRound(stay).frames.flatMap((f) => f.strikes).find((st) => st.type === 'pounce');
    expect(hit?.hits.map((h) => h.id)).toEqual(['hunter']);
    expect(hit?.hits[0].damage).toBe(ACTIONS.pounce.damage);
    const dodge = cloneFight(next);
    const hunter = unitById(dodge, 'hunter')!;
    const dashes = [at(2, 0), at(-2, 0), at(0, 2), at(0, -2), at(2, -2), at(-2, 2)];
    const safe = dashes.find((d) => !lynx.pending!.hexes.some((m) => hexEquals(m, { q: hunter.hex.q + d.q, r: hunter.hex.r + d.r })) && cellAt(dodge.board, { q: hunter.hex.q + d.q, r: hunter.hex.r + d.r }));
    expect(safe).toBeDefined();
    addAction(dodge, hunter, { type: 'dash', by: safe! });
    const dodged = resolveRound(dodge).frames.flatMap((f) => f.strikes).find((st) => st.type === 'pounce');
    expect(dodged?.hits).toEqual([]);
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
  const heart = (heroes: KindId[] = ['hunter', 'brewer'], seed = 1) => newArena({ heroes, foes: ['orchid'], board: 'heart' }, seed);
  const roots = (s: FightState) => s.units.filter((u) => u.kind === 'feedRoot');
  const orchidOf = (s: FightState) => unitById(s, 'orchid')!;

  it('is the heart hollow fight: a rooted orchid with its feeding roots as separate targets', () => {
    const s = fightOf('j');
    expect(s.units.filter((u) => u.side === 'foe').map((u) => u.kind)).toEqual(['orchid', 'feedRoot', 'feedRoot', 'feedRoot']);
    expect(roots(s)).toHaveLength(ARENA.rootCount);
    // In place on the corpse map: the orchid grips the heart itself, and its roots the floor round it.
    expect(hexEquals(orchidOf(s).hex, chamberById('j')!.at!)).toBe(true);
    for (const r of roots(s)) expect(hexDistance(r.hex, orchidOf(s).hex)).toBeLessThanOrEqual(2);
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

  it('draws a vine back a round ahead, then lashes the hexes round its target, and rests the round after', () => {
    const s = heart(['hunter']);
    const hunter = unitById(s, 'hunter')!;
    hunter.hex = at(0, 2);
    planFoes(s);
    expect(orchidOf(s).plan.map((a) => a.type)).toEqual(['drawBack']);
    const r1 = resolveRound(s);
    const orchid = orchidOf(r1.state);
    expect(orchid.pending?.strike).toBe('vineLash');
    expect(orchid.pending!.hexes.some((h) => hexEquals(h, hunter.hex))).toBe(true);
    expect(orchid.plan.map((a) => a.type)).toEqual(['vineLash']);
    // The hunter stays put and takes the lash; the orchid does not wind up again in that round.
    const r2 = resolveRound(cloneFight(r1.state));
    const lash = r2.frames.flatMap((f) => f.strikes).find((st) => st.type === 'vineLash');
    expect(lash?.hits).toEqual([{ id: 'hunter', damage: ACTIONS.vineLash.damage }]);
    expect(r2.frames.flatMap((f) => f.windups)).toEqual([]);
  });

  it('feeds from its roots: heals 3 for every root that lives, and nothing once they are cut', () => {
    for (const alive of [3, 2, 1, 0]) {
      const s = heart(['hunter']);
      unitById(s, 'hunter')!.hex = at(0, 3);
      const orchid = orchidOf(s);
      orchid.hp = 10;
      roots(s).forEach((r, i) => {
        if (i >= alive) r.alive = false;
      });
      planFoes(s);
      expect(orchid.plan.some((a) => a.type === 'feed'), `${alive} roots`).toBe(alive > 0);
      const after = resolveRound(s).state;
      expect(orchidOf(after).hp).toBe(10 + (ACTIONS.feed.heal ?? 0) * alive);
    }
  });

  it('wounds close only up to its full health', () => {
    const s = heart(['hunter']);
    orchidOf(s).hp = orchidOf(s).maxHp - 4;
    planFoes(s);
    const after = resolveRound(s).state;
    expect(orchidOf(after).hp).toBe(orchidOf(after).maxHp);
  });

  it('lets the squad shoot a root down, and the roots wither when the orchid falls', () => {
    const s = heart(['hunter']);
    const hunter = unitById(s, 'hunter')!;
    const root = roots(s)[2];
    hunter.hex = at(0, 3);
    expect(addAction(s, hunter, { type: 'aimed', target: root.id })).toBe(true);
    const r = resolveRound(s).state;
    expect(unitById(r, root.id)!.alive).toBe(false);
    expect(orchidOf(r).alive).toBe(true);

    const end = heart(['hunter']);
    orchidOf(end).hp = 1;
    unitById(end, 'hunter')!.hex = at(0, 1);
    addAction(end, unitById(end, 'hunter')!, { type: 'quick', target: 'orchid' });
    const won = resolveRound(end);
    expect(won.state.phase).toBe('won');
    expect(roots(won.state).every((u) => !u.alive)).toBe(true);
  });

  it('drifts its pollen one hex east a round, wraps at the edge, and shows where it goes next', () => {
    const s = heart();
    const clouds = (f: FightState) => f.board.cells.filter((c) => c.terrain === 'pollen').map((c) => c.hex);
    const before = clouds(s);
    expect(before).toHaveLength(ARENA.pollenClouds);
    const next = pollenNext(s);
    expect(next).toHaveLength(ARENA.pollenClouds);
    const t = cloneFight(s);
    driftPollen(t);
    expect(clouds(t).map(hexKey).sort()).toEqual(next.map(hexKey).sort());
    for (const h of before) expect(clouds(t).some((c) => c.r === h.r && c.q === h.q + LIVING.pollenDrift)).toBe(true);
    // A cloud on the east edge of its row comes back in at the west edge.
    const edge = cloneFight(s);
    const row = edge.board.cells.filter((c) => c.hex.r === 0).map((c) => c.hex.q);
    const east = Math.max(...row);
    const west = Math.min(...row);
    for (const h of before) edge.board = { ...edge.board, cells: edge.board.cells.map((c) => (hexEquals(c.hex, h) ? { ...c, terrain: 'heartFloor' as const } : c)) };
    edge.board = { ...edge.board, cells: edge.board.cells.map((c) => (hexEquals(c.hex, at(east, 0)) ? { ...c, terrain: 'pollen' as const } : c)) };
    driftPollen(edge);
    expect(clouds(edge).map(hexKey)).toEqual([hexKey(at(west, 0))]);
  });

  it('hurts anyone standing in pollen as the round ends', () => {
    const s = heart(['hunter']);
    const cloud = s.board.cells.find((c) => c.terrain === 'pollen')!.hex;
    unitById(s, 'hunter')!.hex = cloud;
    planFoes(s);
    const after = resolveRound(s);
    const hurt = after.frames.flatMap((f) => f.spores).find((sp) => sp.id === 'hunter');
    expect(hurt?.damage).toBe(LIVING.pollenDamage);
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

  it('lays its pollen on the beating floor of the heart hollow, and the clouds drift there without being lost', () => {
    const s = fightOf('j');
    const clouds = (f: FightState) => f.board.cells.filter((c) => c.terrain === 'pollen').map((c) => c.hex);
    expect(clouds(s)).toHaveLength(ARENA.pollenClouds);
    expect(s.wind).toBeDefined();
    for (const h of clouds(s)) expect(s.units.some((u) => hexEquals(u.hex, h))).toBe(false);
    const t = cloneFight(s);
    for (let n = 0; n < 12; n++) {
      driftPollen(t);
      expect(clouds(t).length, `round ${n}`).toBe(ARENA.pollenClouds);
      for (const h of clouds(t)) expect(chamberAt(h)?.id).toBe('j');
    }
  });

  it('is not beaten by shooting the orchid alone: the feeding keeps pace', () => {
    // Heroes who ignore the roots and only hit the orchid for a few rounds do not get it below half.
    const s = heart(['hunter', 'brewer']);
    let cur = s;
    for (let n = 0; n < 4 && cur.phase === 'plan'; n++) {
      for (const u of living(cur, 'hero')) {
        u.plan = [];
        addAction(cur, u, { type: 'quick', target: 'orchid' });
        addAction(cur, u, { type: 'quick', target: 'orchid' });
      }
      cur = resolveRound(cur).state;
    }
    expect(orchidOf(cur).hp).toBeGreaterThan(orchidOf(cur).maxHp / 2);
  });

  it('can be beaten by a lone survivor, slowly', () => {
    const lone = seeds.slice(0, 15).filter((seed) => playTurns(fightOf('j', ['hunter'], seed), 'careful').phase === 'won').length;
    expect(lone).toBeGreaterThan(0);
  });

  it('frees a glowing cutting, which the stockpile keeps as a story item', () => {
    const inside = reachFight('j');
    const ch = chamberById('j')!;
    const r = applyChamberFight(inside, ch, wonFight(inside, ch));
    expect(r.outcome).toBe('won');
    expect(r.loot.map((l) => l.item)).toEqual(['j-resin', 'j-cutting']);
    const camp = bank(newCamp(), r.loot.map((l) => l.item));
    expect(camp.artifacts).toContain('Glowing cutting');
    expect(MOSSBACK_MAP.chambers.find((c) => c.id === 'j')!.fight!.foes).toEqual(['orchid']);
  });

  it('keeps its numbers in one place', () => {
    expect(AI.orchid.lashRange).toBeGreaterThan(AI.orchid.thornRange);
    expect(UNIT_KINDS.feedRoot.partOf).toBe('orchid');
  });
});
