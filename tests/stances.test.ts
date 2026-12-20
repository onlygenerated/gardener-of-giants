import { describe, expect, it } from 'vitest';
import type { Inside } from '../src/corpse/corpse';
import {
  autoLeaderChoice,
  fightOf,
  homeOf,
  huntingIds,
  inFight,
  leaderTurn,
  makeLeader,
  orderOf,
  playOthers,
  playTurn,
  sendTo,
  setAim,
  setStance,
  stanceOf,
  whoActs,
  type CompanionStance,
  type Refused,
} from '../src/corpse/dungeon';
import { AUTO } from '../src/fight/rules';
import type { Unit } from '../src/fight/state';
import { hexDistance, hexEquals, type Hex } from '../src/hex/hex';
import { decode, encode, freshSnapshot } from '../src/save/save';
import { fightOut, goIn, heroAt, reachFight, walk } from './mossbackWalk';
import { MOSSBACK_MAP } from '../src/corpse/mossback';

// Companion stances and the leader swap (milestone 18): each companion can be set to follow, guard the leader, hang back
// and shoot, or hold position, and any living hero can be made leader at any time, the old leader going back to AI.

function ok<T extends object>(r: T | Refused): T {
  if ('why' in r) throw new Error(r.why);
  return r;
}

/** A hero's unit in the dungeon. */
function unit(i: Inside, id: string): Unit | undefined {
  return i.corpse.dungeon!.units.find((u) => u.id === id && u.alive);
}

/** The hunting creatures' distance to a hex: the nearest one. */
function foeDistance(i: Inside, h: Hex): number {
  const d = i.corpse.dungeon!;
  const hunting = huntingIds(d);
  const foes = d.units.filter((u) => u.side === 'foe' && u.alive && hunting.includes(u.id));
  return Math.min(...foes.map((f) => hexDistance(f.hex, h)));
}

/** The leader waits a turn and everyone else plays theirs. */
function waitTurn(i: Inside): Inside {
  return playOthers(playTurn(i, { type: 'wait' }).inside).inside;
}

/** A hex a few chambers in from the mouth, for walks away from a fight. */
const FAR = MOSSBACK_MAP.chambers.find((c) => c.id === 'c')!.at ?? MOSSBACK_MAP.chambers.find((c) => c.id === 'c')!.hexes[0];

/**
 * Plays a fight with the leader on the automatic planner, calling `look` after every turn a hero other than the leader
 * takes, with the dungeon before and after that turn.
 */
function watchFight(i: Inside, hero: string, look: (before: Inside, after: Inside, type: string) => void): Inside {
  for (let n = 0; n < 600 && inFight(i.corpse) && i.world.squad.length; n++) {
    const before = i;
    const r = playTurn(i, leaderTurn(i) ? autoLeaderChoice(i) : undefined);
    i = r.inside;
    if (r.turn.by === hero && unit(i, hero)) look(before, i, r.turn.choice);
  }
  return i;
}

describe('companion stances', () => {
  it('a companion starts on "follow"; a stance costs no time, drops its orders and is refused for the leader', () => {
    const i = reachFight('d', ['hunter', 'brewer']);
    expect(stanceOf(i.corpse.dungeon, 'brewer')).toBe('follow');
    const foe = fightOf(i.corpse).units.find((u) => u.side === 'foe' && u.alive)!;
    const aimed = ok(setAim(i, 'brewer', foe.id));
    const guarded = ok(setStance(aimed, 'brewer', 'guard'));
    expect(stanceOf(guarded.corpse.dungeon, 'brewer')).toBe('guard');
    expect(orderOf(guarded, 'brewer')).toBeNull();
    expect(guarded.corpse.dungeon!.turns).toEqual(i.corpse.dungeon!.turns);
    expect('why' in setStance(i, 'hunter', 'hold')).toBe(true);
    expect('why' in setStance(i, 'spotter', 'hold')).toBe(true);
  });

  it('an order still comes first, and once it ends the companion goes back to its stance', () => {
    let i = goIn(['hunter', 'brewer']);
    i = ok(setStance(i, 'brewer', 'hold'));
    const post = heroAt(i, 'brewer')!;
    const spot = heroAt(i, 'hunter')!;
    i = walk(i, FAR).inside;
    // The holder stayed. Sent to where the leader stood it goes there, and once there walks back to its post.
    expect(heroAt(i, 'brewer')).toEqual(post);
    i = ok(sendTo(i, 'brewer', spot));
    for (let n = 0; n < 30 && orderOf(i, 'brewer'); n++) i = waitTurn(i);
    expect(orderOf(i, 'brewer')).toBeNull();
    for (let n = 0; n < 30 && !hexEquals(heroAt(i, 'brewer')!, post); n++) i = waitTurn(i);
    expect(heroAt(i, 'brewer')).toEqual(post);
  });

  it('"hold": away from a fight the companion stays where it was told while the leader walks off', () => {
    let i = goIn(['hunter', 'brewer']);
    i = ok(setStance(i, 'brewer', 'hold'));
    const post = heroAt(i, 'brewer')!;
    i = walk(i, FAR).inside;
    expect(hexDistance(heroAt(i, 'hunter')!, post)).toBeGreaterThanOrEqual(3);
    expect(heroAt(i, 'brewer')).toEqual(post);
    // Back on "follow" it catches up.
    i = ok(setStance(i, 'brewer', 'follow'));
    for (let n = 0; n < 30; n++) i = waitTurn(i);
    expect(hexDistance(heroAt(i, 'brewer')!, heroAt(i, 'hunter')!)).toBe(1);
  });

  it('"hold": in a fight the companion fights from its post and steps off only to dodge', () => {
    for (const id of ['b', 'd', 'f']) {
      let i = reachFight(id, ['hunter', 'brewer']);
      i = ok(setStance(i, 'brewer', 'hold'));
      const post = heroAt(i, 'brewer')!;
      let acted = 0;
      watchFight(i, 'brewer', (_, after, type) => {
        if (type !== 'wait') acted++;
        expect(hexDistance(heroAt(after, 'brewer')!, post), `${id}: the holder strayed`).toBeLessThanOrEqual(2);
      });
      expect(acted, `${id}: the holder never did anything`).toBeGreaterThan(0);
    }
  });

  it('"guard": the companion keeps next to the leader, in a fight and out of one', () => {
    let i = goIn(['hunter', 'brewer', 'spotter']);
    i = ok(setStance(i, 'spotter', 'guard'));
    i = walk(i, FAR).inside;
    // The walk ends in a one-hex tunnel at the fog's edge. Since step F3 every step is normal speed and the follower moves
    // first, so it holds the only hex next to the leader and the guard is right behind it.
    i = waitTurn(i);
    expect(hexDistance(heroAt(i, 'spotter')!, heroAt(i, 'hunter')!)).toBeLessThanOrEqual(2);
    for (const id of ['b', 'd', 'f']) {
      let x = reachFight(id, ['hunter', 'brewer']);
      x = ok(setStance(x, 'brewer', 'guard'));
      let far = 0;
      watchFight(x, 'brewer', (_, after) => {
        if (hexDistance(heroAt(after, 'brewer')!, heroAt(after, after.world.leader)!) > 2) far++;
      });
      expect(far, `${id}: the guard left the leader`).toBe(0);
    }
  });

  it('"guard": in a fight the companion shoots the creature nearest to the leader when it can', () => {
    let first = 0;
    let other = 0;
    for (const id of ['b', 'd', 'f']) {
      let i = ok(setStance(reachFight(id, ['hunter', 'brewer']), 'brewer', 'guard'));
      // No bombs, so every attack the guard makes is a shot at one creature (since step F1 fewer creatures hunt at once,
      // and the fights are over before the bombs run out).
      const d = i.corpse.dungeon!;
      i = { ...i, corpse: { ...i.corpse, dungeon: { ...d, units: d.units.map((u) => (u.id === 'brewer' ? { ...u, stock: { ...u.stock, bomb: 0 } } : u)) } } };
      for (let n = 0; n < 600 && inFight(i.corpse); n++) {
        const before = i;
        const r = playTurn(i, leaderTurn(i) ? autoLeaderChoice(i) : undefined);
        i = r.inside;
        const shot = r.turn.by === 'brewer' ? r.turn.frames[0]?.shots[0]?.target : undefined;
        if (!shot) continue;
        const lead = unit(before, before.world.leader)!;
        const near = foeDistance(before, lead.hex);
        if (hexDistance(unit(before, shot)!.hex, lead.hex) === near) first++;
        else other++;
      }
    }
    expect(first).toBeGreaterThan(0);
    expect(first).toBeGreaterThan(other);
  });

  it('"hang back": in a fight the companion never walks up closer than the careful distance to a creature', () => {
    for (const id of ['b', 'd', 'f']) {
      let i = reachFight(id, ['hunter', 'brewer']);
      i = ok(setStance(i, 'brewer', 'back'));
      watchFight(i, 'brewer', (before, after, type) => {
        if (type !== 'step' && type !== 'dash') return;
        const was = foeDistance(before, heroAt(before, 'brewer')!);
        const now = foeDistance(before, heroAt(after, 'brewer')!);
        // A step either keeps clear of the creatures or opens the distance (a dodge can do neither, but then it is marked).
        if (now <= AUTO.carefulSpace && now < was) expect(fightOf(before.corpse).units.some((u) => u.alive && u.pending)).toBe(true);
      });
    }
  });

  it('"hang back": away from a fight the companion trails a hex farther than on "follow"', () => {
    const lag = (stance: CompanionStance): number => {
      let i = goIn(['hunter', 'brewer']);
      i = ok(setStance(i, 'brewer', stance));
      i = walk(i, FAR).inside;
      for (let n = 0; n < 10; n++) i = waitTurn(i);
      return hexDistance(heroAt(i, 'brewer')!, heroAt(i, 'hunter')!);
    };
    expect(lag('follow')).toBe(1);
    expect(lag('back')).toBe(2);
  });

  it('every stance still wins the early fights with the Hunter leading', () => {
    for (const stance of ['follow', 'guard', 'back', 'hold'] as CompanionStance[]) {
      for (const id of ['b', 'd']) {
        const i = ok(setStance(reachFight(id, ['hunter', 'brewer']), 'brewer', stance));
        const r = fightOut(i);
        expect(r.events.some((e) => e.kind === 'won'), `${stance} at ${id}`).toBe(true);
      }
    }
  });
});

describe('the leader swap', () => {
  it('makes another living hero the leader at no cost in time, and the corpse follows it', () => {
    const i = goIn(['hunter', 'brewer']);
    const r = ok(makeLeader(i, 'brewer'));
    expect(r.inside.world.leader).toBe('brewer');
    expect(r.inside.corpse.at).toEqual(heroAt(i, 'brewer'));
    expect(r.inside.corpse.trail[0]).toEqual(heroAt(i, 'brewer'));
    expect(r.inside.corpse.dungeon!.turns).toEqual(i.corpse.dungeon!.turns);
    expect(r.events.some((e) => e.kind === 'mouth')).toBe(false);
    expect('why' in makeLeader(i, 'hunter')).toBe(true);
    expect('why' in makeLeader(i, 'spotter')).toBe(true);
  });

  it('the old leader goes back to AI with its own stance, and the new one waits for the player', () => {
    let i = goIn(['hunter', 'brewer']);
    i = ok(setStance(i, 'brewer', 'hold'));
    i = ok(makeLeader(i, 'brewer')).inside;
    // Out of a fight the new leader walks where it is told; the old one follows it.
    i = walk(i, FAR).inside;
    expect(hexDistance(heroAt(i, 'hunter')!, heroAt(i, 'brewer')!)).toBeLessThanOrEqual(2);
    expect(i.corpse.at).toEqual(heroAt(i, 'brewer'));
    // Leader back to the Hunter: the Brewer remembers its stance and holds where it stands.
    const there = heroAt(i, 'brewer')!;
    i = ok(makeLeader(i, 'hunter')).inside;
    expect(stanceOf(i.corpse.dungeon, 'brewer')).toBe('hold');
    i = walk(i, goIn().corpse.at).inside;
    expect(heroAt(i, 'brewer')).toEqual(there);
  });

  it('in a fight the swap carries the aims over: the old leader goes on with its target as a focus', () => {
    let i = reachFight('d', ['hunter', 'brewer']);
    const foe = fightOf(i.corpse).units.find((u) => u.side === 'foe' && u.alive && i.corpse.dungeon!.awake.includes(homeOf(u.id) ?? ''))!;
    i = ok(setAim(i, 'hunter', foe.id));
    // The Brewer had been sent to a spot (where it stands): a leader has none.
    i = { ...i, corpse: { ...i.corpse, dungeon: { ...i.corpse.dungeon!, spots: { brewer: heroAt(i, 'brewer')! } } } };
    i = ok(makeLeader(i, 'brewer')).inside;
    expect(orderOf(i, 'hunter')).toEqual({ kind: 'focus', target: foe.id });
    expect(i.corpse.dungeon!.spots?.brewer).toBeUndefined();
    // The fight plays on with the Brewer leading and the Hunter on its own, and is won.
    let hunterActed = false;
    for (let n = 0; n < 600 && inFight(i.corpse); n++) {
      const who = whoActs(i);
      const r = playTurn(i, leaderTurn(i) ? (hunterActed ? autoLeaderChoice(i) : { type: 'wait' }) : undefined);
      if (who?.id === 'hunter' && r.turn.choice !== 'wait') hunterActed = true;
      i = r.inside;
    }
    expect(hunterActed).toBe(true);
    expect(inFight(i.corpse)).toBe(false);
    expect(i.world.leader).toBe('brewer');
  });

  it('only living heroes can lead', () => {
    const i = reachFight('d', ['hunter', 'brewer']);
    const d = i.corpse.dungeon!;
    const down: Inside = { world: { ...i.world, squad: i.world.squad.filter((m) => m.kind !== 'brewer') }, corpse: { ...i.corpse, dungeon: { ...d, units: d.units.map((u) => (u.id === 'brewer' ? { ...u, alive: false, hp: 0 } : u)) } } };
    expect('why' in makeLeader(down, 'brewer')).toBe(true);
  });
});

describe('stances in a save', () => {
  it('keeps stances and posts, and drops them when damaged', () => {
    let i = goIn(['hunter', 'brewer']);
    i = ok(setStance(i, 'brewer', 'hold'));
    const snap = { ...freshSnapshot(), world: i.world, out: true, inside: true, corpse: i.corpse };
    const back = decode(encode(snap))!;
    expect(back.corpse!.dungeon!.stances).toEqual({ brewer: 'hold' });
    expect(back.corpse!.dungeon!.posts).toEqual({ brewer: heroAt(i, 'brewer') });
    const bad = { ...snap, corpse: { ...i.corpse, dungeon: { ...i.corpse.dungeon!, stances: { brewer: 'dance' as CompanionStance }, posts: { brewer: 'x' as unknown as Hex } } } };
    const damaged = decode(encode(bad))!;
    expect(damaged.corpse!.dungeon!.stances).toBeUndefined();
    expect(damaged.corpse!.dungeon!.posts).toBeUndefined();
  });
});
