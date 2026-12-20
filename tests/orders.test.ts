import { describe, expect, it } from 'vitest';
import type { Inside } from '../src/corpse/corpse';
import { autoLeaderChoice, clearOrders, fightOf, heroTargets, homeOf, inFight, leaderTurn, orderOf, playOthers, playTurn, sendTo, setAim, type Refused } from '../src/corpse/dungeon';
import { isMarked } from '../src/fight/ai';
import { lineOfSight } from '../src/fight/sight';
import { visibleFoes } from '../src/fight/plan';
import { unitById } from '../src/fight/state';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';
import { cellAt } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { goIn, heroAt, reachFight, winNow } from './mossbackWalk';

// Aiming and one-tap orders (milestone 17): tapping a creature sets the leader's target, a companion can be told to go for
// a creature or to a hex without being taken over, and every hero's current target can be drawn on the map.

function ok(r: Inside | Refused): Inside {
  if ('why' in r) throw new Error(r.why);
  return r;
}

/** Plays one turn: the leader's by the automatic planner (which follows its aim), anyone else's by their AI. */
function step(i: Inside, leaderWaits = false): { inside: Inside; by: string; type: string; target?: string } {
  const r = playTurn(i, leaderTurn(i) ? (leaderWaits ? { type: 'wait' } : autoLeaderChoice(i)) : undefined);
  const done = r.turn.frames[0];
  const target = done?.shots[0]?.target ?? done?.marks[0]?.target;
  return { inside: r.inside, by: r.turn.by, type: r.turn.choice, target };
}

/** The awake creatures of the Log slope that the squad sees now, nearest to the hero first. */
function seenFoes(i: Inside, hero: string) {
  const s = fightOf(i.corpse);
  const u = unitById(s, hero)!;
  return visibleFoes(s, u)
    .filter((v) => i.corpse.dungeon!.awake.includes(homeOf(v.id) ?? ''))
    .sort((a, b) => hexDistance(a.hex, u.hex) - hexDistance(b.hex, u.hex));
}

/**
 * The whole chamber hunting, as when a fight there is in full swing. Since Bigger maps and sight creatures wake one by one
 * as heroes come near or make noise, so a test about orders in a busy fight sets this up itself.
 */
function allHunt(i: Inside, chamber: string): Inside {
  const d = i.corpse.dungeon!;
  const ids = d.units.filter((u) => u.alive && homeOf(u.id) === chamber).map((u) => u.id);
  // As when they notice the squad, none acts before the leader.
  const lead = d.turns.clocks[i.world.leader] ?? 0;
  const clocks = { ...d.turns.clocks, ...Object.fromEntries(ids.map((id) => [id, Math.max(d.turns.clocks[id] ?? 0, lead)])) };
  return { ...i, corpse: { ...i.corpse, dungeon: { ...d, turns: { ...d.turns, clocks }, hunting: [...new Set([...(d.hunting ?? []), ...ids])] } } };
}

/** An open hex the squad has seen, `n` steps or so from `from`, with nobody on it. */
function freeHexNear(i: Inside, from: Hex, n: number): Hex {
  const s = fightOf(i.corpse);
  const seen = new Set([hexKey(from)]);
  let ring = [from];
  for (let d = 0; d < n; d++) {
    const next: Hex[] = [];
    for (const h of ring)
      for (const x of neighbors(h)) {
        const cell = cellAt(s.board, x);
        if (seen.has(hexKey(x)) || !cell || TERRAIN[cell.terrain].blocksMove || !i.corpse.explored.includes(hexKey(x))) continue;
        seen.add(hexKey(x));
        next.push(x);
      }
    ring = next;
  }
  const free = ring.find((h) => lineOfSight(s.board, from, h) && !s.units.some((u) => u.alive && hexEquals(u.hex, h)) && TERRAIN[cellAt(s.board, h)!.terrain].name !== 'Spore vent');
  expect(free).toBeDefined();
  return free!;
}

describe('aiming', () => {
  it('a tap on a creature sets the leader\'s target, and a second tap (null) takes it away', () => {
    const i = reachFight('d', ['hunter', 'brewer']);
    const foe = seenFoes(i, 'hunter')[0];
    const aimed = ok(setAim(i, 'hunter', foe.id));
    expect(aimed.corpse.dungeon!.aims).toEqual({ hunter: foe.id });
    expect(orderOf(aimed, 'hunter')).toEqual({ kind: 'focus', target: foe.id });
    // Nothing else changes: aiming costs no time.
    expect(aimed.corpse.dungeon!.turns).toEqual(i.corpse.dungeon!.turns);
    const cleared = ok(setAim(aimed, 'hunter', null));
    expect(cleared.corpse.dungeon!.aims).toEqual({});
    expect('why' in setAim(i, 'hunter', 'brewer')).toBe(true);
    expect('why' in setAim(i, 'hunter', 'nobody')).toBe(true);
  });

  it('the leader shoots and marks the creature it aims at, not the nearest one', () => {
    let i = allHunt(reachFight('d', ['hunter']), 'd');
    const dungeon = i.corpse.dungeon!;
    const hunter = heroAt(i, 'hunter')!;
    const targets = dungeon.units.filter((u) => u.alive && homeOf(u.id) === 'd');
    const positions = new Map(targets.map((u, index) => [u.id, freeHexNear(i, hunter, index + 2)]));
    const units = dungeon.units.map((u) => ({ ...u, hex: positions.get(u.id) ?? u.hex }));
    i = { ...i, corpse: { ...i.corpse, dungeon: { ...dungeon, units } } };
    const far = seenFoes(i, 'hunter').at(-1)!;
    expect(seenFoes(i, 'hunter').length).toBeGreaterThan(1);
    i = ok(setAim(i, 'hunter', far.id));
    let hits = 0;
    for (let n = 0; n < 200 && inFight(i.corpse); n++) {
      const aimLives = unitById(fightOf(i.corpse), far.id)?.alive;
      const r = step(i);
      if (aimLives && r.by === 'hunter' && r.target && seenFoes(i, 'hunter').some((v) => v.id === far.id)) {
        expect(r.target).toBe(far.id);
        hits++;
      }
      i = r.inside;
      if (!unitById(fightOf(i.corpse), far.id)?.alive) break;
    }
    expect(hits).toBeGreaterThan(0);
    // Once the creature falls the aim goes with it.
    if (!unitById(fightOf(i.corpse), far.id)?.alive) expect(i.corpse.dungeon!.aims?.hunter).toBeUndefined();
  });
});

describe('one-tap orders', () => {
  it('"focus this one": the companion goes for the creature it was told, and the leader does not change', () => {
    // The Hunter follows the Brewer here, so the companion's shots and marks can be checked. The Brewer only waits: its
    // bomb would end the fight before the Hunter's first turn with the whole Log slope hunting.
    let i = allHunt(reachFight('d', ['brewer', 'hunter']), 'd');
    const far = seenFoes(i, 'hunter').at(-1)!;
    i = ok(setAim(i, 'hunter', far.id));
    expect(i.world.leader).toBe('brewer');
    let shots = 0;
    for (let n = 0; n < 200 && inFight(i.corpse); n++) {
      const aimLives = unitById(fightOf(i.corpse), far.id)?.alive;
      const r = step(i, true);
      if (aimLives && r.by === 'hunter' && r.target) {
        expect(r.target).toBe(far.id);
        shots++;
        expect(r.inside.world.leader).toBe('brewer');
        break;
      }
      i = r.inside;
      if (!unitById(fightOf(i.corpse), far.id)?.alive) break;
    }
    expect(shots).toBeGreaterThan(0);
    expect(i.world.leader).toBe('brewer');
  });

  it('"go here": the companion walks to the hex and, in a fight, does not walk off it', () => {
    let i = reachFight('b', ['hunter', 'brewer']);
    const spot = freeHexNear(i, heroAt(i, 'brewer')!, 2);
    i = ok(sendTo(i, 'brewer', spot));
    expect(orderOf(i, 'brewer')).toEqual({ kind: 'spot', at: spot });
    let arrived = false;
    for (let n = 0; n < 200 && inFight(i.corpse); n++) {
      const before = heroAt(i, 'brewer');
      const r = step(i);
      i = r.inside;
      const now = heroAt(i, 'brewer');
      if (!now) break;
      if (before && hexEquals(before, spot) && !hexEquals(before, now)) {
        // Only to dodge a strike.
        expect(isMarked(fightOf(r.inside.corpse), before) || r.by !== 'brewer').toBe(true);
      }
      if (hexEquals(now, spot)) arrived = true;
    }
    expect(arrived).toBe(true);
    // The fight is over: the spot is done and the companion follows again.
    if (!inFight(i.corpse) && i.world.squad.some((m) => m.kind === 'brewer')) expect(orderOf(i, 'brewer')).toBeNull();
  });

  it('away from a fight a companion sent somewhere goes there instead of following, then follows again', () => {
    let i = goIn(['hunter', 'brewer']);
    const spot = freeHexNear(i, heroAt(i, 'hunter')!, 3);
    i = ok(sendTo(i, 'brewer', spot));
    for (let n = 0; n < 30 && orderOf(i, 'brewer'); n++) i = playOthers(playTurn(i, { type: 'wait' }).inside).inside;
    expect(heroAt(i, 'brewer')).toEqual(spot);
    expect(orderOf(i, 'brewer')).toBeNull();
  });

  it('refuses orders that cannot be followed, and the leader takes no "go here"', () => {
    const i = goIn(['hunter', 'brewer']);
    expect((sendTo(i, 'hunter', freeHexNear(i, heroAt(i, 'hunter')!, 2)) as Refused).why).toMatch(/leader/);
    expect((sendTo(i, 'brewer', heroAt(i, 'hunter')!) as Refused).why).toMatch(/stands there/);
    expect((sendTo(i, 'brewer', heroAt(i, 'brewer')!) as Refused).why).toMatch(/there already/);
    expect((sendTo(i, 'brewer', { q: 9, r: 1 }) as Refused).why).toMatch(/Fog|stand/);
  });

  it('an aim and a spot replace each other, and calling a companion back clears both', () => {
    let i = reachFight('d', ['hunter', 'brewer']);
    const foe = seenFoes(i, 'brewer')[0];
    i = ok(setAim(i, 'brewer', foe.id));
    i = ok(sendTo(i, 'brewer', freeHexNear(i, heroAt(i, 'brewer')!, 1)));
    expect(orderOf(i, 'brewer')!.kind).toBe('spot');
    expect(i.corpse.dungeon!.aims?.brewer).toBeUndefined();
    i = ok(setAim(i, 'brewer', foe.id));
    expect(orderOf(i, 'brewer')!.kind).toBe('focus');
    i = clearOrders(i, 'brewer');
    expect(orderOf(i, 'brewer')).toBeNull();
  });

  it('a companion told to go for a creature that sleeps goes for it instead of following', () => {
    let i = allHunt(reachFight('d', ['brewer', 'hunter']), 'd');
    const far = seenFoes(i, 'hunter').at(-1)!;
    // The chamber asleep again, as if the squad had only looked in.
    const d = i.corpse.dungeon!;
    i = { ...i, corpse: { ...i.corpse, dungeon: { ...d, awake: [], battles: {}, lastSeen: {} } } };
    i = ok(setAim(i, 'hunter', far.id));
    for (let n = 0; n < 10 && !(fightOf(i.corpse).turns && leaderTurn(i) === false && playTurn(i).turn.by === 'hunter'); n++) i = playTurn(i, leaderTurn(i) ? { type: 'wait' } : undefined).inside;
    const before = hexDistance(heroAt(i, 'hunter')!, far.hex);
    const r = playTurn(i);
    expect(r.turn.by).toBe('hunter');
    const hit = r.turn.frames[0].shots[0]?.target ?? r.turn.frames[0].marks[0]?.target;
    const closer = hexDistance(heroAt(r.inside, 'hunter')!, far.hex) < before;
    expect(hit === far.id || closer).toBe(true);
  });
});

describe('every hero\'s target on the map', () => {
  it('in a fight every living hero has a target, and the player\'s orders are marked as such', () => {
    let i = reachFight('d', ['hunter', 'brewer']);
    // Since flat-top hexes the Brewer is a step or two short of its range as the fight wakes: play on until it closes in.
    for (let n = 0; n < 12 && heroTargets(i).length < 2 && inFight(i.corpse); n++) i = step(i).inside;
    const t0 = heroTargets(i);
    expect(t0.map((t) => t.hero).sort()).toEqual(['brewer', 'hunter']);
    expect(t0.every((t) => !t.ordered && t.target)).toBe(true);
    const foe = seenFoes(i, 'brewer').at(-1)!;
    i = ok(setAim(i, 'brewer', foe.id));
    const t1 = heroTargets(i);
    expect(t1.find((t) => t.hero === 'brewer')).toEqual({ hero: 'brewer', target: foe.id, ordered: true });
    const spot = freeHexNear(i, heroAt(i, 'brewer')!, 1);
    i = ok(sendTo(i, 'brewer', spot));
    expect(heroTargets(i).find((t) => t.hero === 'brewer' && t.spot)).toEqual({ hero: 'brewer', spot, ordered: true });
  });

  it('away from a fight only the player\'s orders are drawn', () => {
    let i = goIn(['hunter', 'brewer']);
    expect(heroTargets(i)).toEqual([]);
    const spot = freeHexNear(i, heroAt(i, 'hunter')!, 3);
    i = ok(sendTo(i, 'brewer', spot));
    expect(heroTargets(i)).toEqual([{ hero: 'brewer', spot, ordered: true }]);
  });

  it('aims at creatures that fell are dropped on the next turn', () => {
    let i = reachFight('b', ['hunter', 'brewer']);
    i = ok(setAim(i, 'brewer', 'b:mossBoar'));
    i = ok(setAim(i, 'hunter', 'b:mossBoar'));
    i = winNow(i).inside;
    expect(i.corpse.dungeon!.aims).toEqual({});
    expect(heroTargets(i)).toEqual([]);
  });
});
