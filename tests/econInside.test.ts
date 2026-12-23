import { describe, expect, it } from 'vitest';
import { weaponById } from '../src/camp/items';
import { chamberById, walkable } from '../src/corpse/corpse';
import { autoLeaderChoice, inFight, leaderTurn, playTurn, stepInside } from '../src/corpse/dungeon';
import { CHAMBER_DEFS, type Corpse } from '../src/corpse/mossback';
import { ECON, GIANTS } from '../src/econ/data';
import { guessTurns, healthNow, healthOf, homeField, isCleared, isOver, newEcon, rest, route, step, strengthOf, type Econ } from '../src/econ/economy';
import { WEAPONS } from '../src/econ/gear';
import { HEART, enter, foeHarder, foeHealth, gearOf, goOn, haul, isWon, leave, mapOf, plainName, roomsToWin, turnsLeft } from '../src/econ/inside';
import { GUESTS, START_PEOPLE, VISITORS, type Person } from '../src/econ/people';
import { nearOf, worldOf, type Place } from '../src/econ/world';
import { ACTIONS, GUEST_KINDS, SPEED, SPEEDS } from '../src/fight/rules';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';
import { ENTRY_KINDS, entryKind } from '../src/story/story';

const WORLD = worldOf(1);
const CORPSES = WORLD.places.filter((p) => p.corpse !== undefined).sort((a, b) => a.danger - b.danger);
const near = CORPSES[0];
const guest = (id: string): Person => ({ ...GUESTS.find((g) => g.id === id)!, job: 'trip' });
const trio = START_PEOPLE.map((x): Person => ({ ...x, job: 'trip' }));

/** The squad at a giant's entrance on a fully known map, having come from the side of home. */
function at(p: Place, over: Partial<Econ> = {}): Econ {
  const s = { ...newEcon(1), explored: new Uint8Array(WORLD.open.length).fill(1), pack: 20, ...over };
  const prev = nearOf(p.at).find((n) => n >= 0 && WORLD.open[n] === 1 && homeField(s).dist[n] >= 0 && n !== p.beyond)!;
  return { ...s, at: p.at, prev };
}

/** The shortest way over open ground, fog ignored. */
function wayTo(from: Hex, to: Hex, map: Corpse): Hex[] {
  const back = new Map<string, Hex | null>([[hexKey(from), null]]);
  const queue = [from];
  for (const h of queue) {
    if (hexEquals(h, to)) break;
    for (const n of neighbors(h)) if (!back.has(hexKey(n)) && walkable(n, map)) (back.set(hexKey(n), h), queue.push(n));
  }
  const path: Hex[] = [];
  for (let h: Hex | null | undefined = to; h && !hexEquals(h, from); h = back.get(hexKey(h))) path.unshift(h);
  return path;
}

/** One turn as a plain player takes it: fights what hunts the squad, else walks on toward `to`. */
function playOn(s: Econ, to: Hex, map: Corpse): Econ {
  const i = s.inside!.now;
  if (inFight(i.corpse)) return goOn(s, playTurn(i, leaderTurn(i, map) ? autoLeaderChoice(i, map) : undefined, map).inside);
  const path = wayTo(i.corpse.at, to, map);
  const taken = i.corpse.dungeon!.units.some((u) => u.alive && u.side === 'foe' && path[0] && hexEquals(u.hex, path[0]));
  if (!path.length || taken) return goOn(s, playTurn(i, leaderTurn(i, map) ? { type: 'wait' } : undefined, map).inside);
  return goOn(s, stepInside(i, path[0], map).inside);
}

/** Through the rooms that have to be won, and out again. */
function throughIt(s: Econ, map: Corpse): Econ {
  for (const room of roomsToWin(s)) {
    for (let n = 0; n < 1500 && s.inside && !s.inside.now.corpse.cleared.includes(room); n++) {
      const { at: here, dungeon } = s.inside.now.corpse;
      const left = dungeon!.units.filter((u) => u.alive && u.id.startsWith(`${room}:`)).sort((a, b) => hexDistance(a.hex, here) - hexDistance(b.hex, here));
      s = playOn(s, left[0]?.hex ?? chamberById(room, map)!.at!, map);
    }
  }
  for (let n = 0; n < 600 && s.inside && !hexEquals(s.inside.now.corpse.at, map.mouth); n++) s = playOn(s, map.mouth, map);
  return s;
}

/** A few turns of standing about by the way in. */
function wait(s: Econ, turns: number, map: Corpse): Econ {
  const until = s.turn + turns;
  for (let n = 0; n < turns * 8 && s.turn < until; n++) {
    const i = s.inside!.now;
    s = goOn(s, playTurn(i, leaderTurn(i, map) ? { type: 'wait' } : undefined, map).inside);
  }
  return s;
}

/** The dungeon after these people fell. */
function without(s: Econ, ...ids: string[]) {
  const { world, corpse } = s.inside!.now;
  const squad = world.squad.filter((m) => !ids.includes(m.kind));
  const units = corpse.dungeon!.units.map((u) => (ids.includes(u.id) ? { ...u, hp: 0, alive: false } : u));
  return { world: { ...world, squad, leader: squad[0]?.kind ?? world.leader }, corpse: { ...corpse, dungeon: { ...corpse.dungeon!, units } } };
}

describe('inside a giant', () => {
  it('is its own map, the same one each time, with creatures as tough as it is dangerous', () => {
    const s = at(near);
    const map = mapOf(s, near);
    expect(mapOf({ ...s, turn: 500 }, near)).toBe(map);
    expect(CORPSES.slice(0, 4).map((p) => mapOf(s, p).board).every((b, i, all) => all.indexOf(b) === i)).toBe(true);
    const orchid = (p: Place) => enter(at(p)).inside!.now.corpse.dungeon!.units.find((u) => u.kind === 'orchid')!;
    const last = CORPSES.at(-1)!;
    expect(last.danger).toBeGreaterThan(near.danger);
    expect(orchid(last).maxHp).toBeGreaterThan(orchid(near).maxHp);
    expect(orchid(near).maxHp).toBe(Math.round(26 * foeHealth(near.danger)));
    expect(orchid(last).shotBonus).toBe(foeHarder(last.danger));
  });

  it('never tells which giant it is', () => {
    for (const p of CORPSES.slice(0, 6)) for (const ch of mapOf(at(p), p).chambers) {
      expect(ch.enterMoment ?? ch.winMoment).toBeUndefined();
      for (const g of GIANTS) expect(`${ch.name} ${ch.line} ${ch.fight?.intro}`).not.toContain(g.name);
    }
    expect(CHAMBER_DEFS.some((d) => d.enterMoment)).toBe(true);
  });

  it('takes health, armor, level and weapons along, and wounds', () => {
    const s = at(near, { people: [...trio, guest('mason')], wounds: { hunter: 4 }, armor: { brewer: 'paddedHide' } });
    const { squad } = enter(s).inside!.now.world;
    expect(squad.map((m) => m.kind)).toEqual(['hunter', 'brewer', 'spotter', 'mason']);
    for (const x of s.people) expect(squad.find((m) => m.kind === x.id)).toMatchObject({ maxHp: healthOf(s, x), hp: healthNow(s, x) });
    expect(squad[0].hp).toBe(squad[0].maxHp - 4);
    const strong = { ...s, weapons: [...s.weapons, 'stoneSpear', 'longBow'] };
    const hardest = (x: Econ) => Math.max(...gearOf(x, trio[0]).kit!.map((a) => (ACTIONS[a].effect === 'shot' ? ACTIONS[a].damage! : 0)));
    expect(hardest(strong)).toBeGreaterThan(hardest(s));
    const grown = { ...s, growth: { hunter: { xp: 0, level: 2, path: 'tracker' as const } } };
    expect(gearOf(grown, trio[0])).not.toEqual(gearOf(s, trio[0]));
  });

  it('knows a way to fight with every weapon, and everyone who can come along', () => {
    // Nothing the forge makes does less than what the same hero starts with at the same reach, blow for blow.
    const worth = (w: (typeof WEAPONS)[number], melee: boolean) => Math.max(0, ...weaponById(w.fights ?? w.id).actions.filter((a) => !!ACTIONS[a].melee === melee).map((a) => ACTIONS[a].damage! / SPEEDS[SPEED[a]]));
    for (const w of WEAPONS) {
      const def = weaponById(w.fights ?? w.id);
      expect([def.name, def.hand, def.hero], w.id).toEqual([w.name, w.hand, w.hero]);
      if (w.hand !== 'ranged') expect(Math.max(...def.actions.filter((a) => ACTIONS[a].melee).map((a) => ACTIONS[a].range!)), w.id).toBe(w.reach);
      for (const first of WEAPONS.filter((x) => !x.forge && x.id !== 'antlerStaff' && x.hero === w.hero && x.hand === w.hand && x.reach === w.reach && x.power < w.power)) for (const melee of [true, false]) expect(worth(w, melee), w.id).toBeGreaterThanOrEqual(worth(first, melee));
    }
    expect([...GUESTS, ...VISITORS.filter((x) => x.stays)].map((x) => x.id).sort()).toEqual([...GUEST_KINDS].sort());
  });

  it('passes a turn of the day for each of the leader\'s, and the squad eats from its pack', () => {
    const s = at(near);
    const map = mapOf(s, near);
    const i = enter(s);
    const later = wait(i, 100, map);
    expect(later.turn - i.turn).toBe(100);
    expect(later.pack).toBeCloseTo(i.pack - 2 * ECON.eats * ECON.insideEats);
    expect(turnsLeft(i) - turnsLeft(later)).toBe(100);
    // With the digging claw the same turns take less of the day.
    const quick = wait({ ...i, items: ['claw'] }, 75, map);
    const acts = (x: Econ) => x.inside!.now.corpse.dungeon!.turns.acts.hunter;
    expect(acts(quick)).toBeGreaterThanOrEqual(acts(later) - 1);
  });

  it('weakens a squad with nothing to eat, but never kills it, and it can still walk home', () => {
    const s = at(near, { pack: 0 });
    const map = mapOf(s, near);
    const hungry = wait(enter(s), 3 * ECON.starveTurns, map);
    expect(hungry.inside!.now.world.squad.map((m) => m.maxHp - m.hp)).toEqual([3, 3]);
    const long = wait(hungry, 20 * ECON.starveTurns, map);
    expect(long.inside!.now.world.squad.map((m) => m.hp)).toEqual([1, 1]);
    let home = leave(long);
    expect(home.people.map((x) => healthNow(home, x))).toEqual([1, 1, healthOf(home, home.people[2])]);
    for (let n = 0; n < 200 && home.at !== WORLD.camp; n++) home = step(home, route(home, WORLD.camp)!.path[0]);
    expect(home.at).toBe(WORLD.camp);
    expect(home.wounds).toEqual({});
  });

  it('can be left and come back to: finds are kept, and it pays only once its heart is won', () => {
    const s = enter(at(near));
    const { corpse } = s.inside!.now;
    const find = mapOf(s, near).finds.find((f) => Object.keys(haul({ ...s.inside!.now, corpse: { ...corpse, pack: [f.id] } })).length)!;
    const now = { ...s.inside!.now, corpse: { ...corpse, pack: [find.id], taken: [...corpse.taken, find.id], cleared: [...corpse.cleared, 'b'] } };
    const out = leave(goOn(s, now));
    expect(out.inside).toBeNull();
    expect(isCleared(out, near)).toBe(false);
    for (const [r, n] of Object.entries(haul(now))) expect(out.stores[r as 'moss']).toBe(s.stores[r as 'moss'] + n!);
    const again = enter(out).inside!.now.corpse;
    expect(again.cleared).toContain('b');
    expect(again.taken).toContain(find.id);
    expect(again.pack).toEqual([]);
    expect(again.dungeon!.units.some((u) => u.id.startsWith('b:'))).toBe(false);
    const won = leave(goOn(s, { ...now, corpse: { ...now.corpse, cleared: [HEART] } }));
    expect(isCleared(won, near)).toBe(true);
    expect(won.log.at(-1)!.text).toMatch(/cleared/);
  });

  it('keeps whoever falls, for good, and the lead passes on', () => {
    const s = enter(at(near, { people: [...trio, guest('mason')], armor: { hunter: 'paddedHide' } }));
    const one = goOn(s, without(s, 'hunter'));
    expect(one.people.map((x) => x.id)).toEqual(['brewer', 'spotter', 'mason']);
    expect([one.lead, one.fallen, one.armor]).toEqual(['brewer', ['hunter'], {}]);
    expect(one.weapons).toEqual(s.weapons);
    // The Mason does not move in again, however many beds there are.
    let after: Econ = { ...leave(goOn(s, without(s, 'mason'))), at: WORLD.camp, built: { ...s.built, hut: ECON.beds.length - 1 }, stores: { ...s.stores, food: 999 } };
    after = rest(after, 60);
    expect(after.people.length).toBeGreaterThan(3);
    expect(after.people.some((x) => x.id === 'mason')).toBe(false);
  });

  it('is left to someone from camp when nobody comes back, and the game ends when there is no one', () => {
    const s = enter(at(near));
    const lost = goOn(s, without(s, 'hunter', 'brewer'));
    expect(lost.inside).toBeNull();
    expect([lost.at, lost.lead, lost.people.map((x) => x.job)]).toEqual([WORLD.camp, 'spotter', ['trip']]);
    expect(isOver(lost)).toBe(false);
    const all = enter(at(near, { people: trio }));
    expect(isOver(goOn(all, without(all, 'hunter', 'brewer', 'spotter')))).toBe(true);
  });

  it('can be fought through by a squad that is ready for it', () => {
    const s = at(near, { people: trio, weapons: [...newEcon(1).weapons, 'stoneSpear', 'longBow'] });
    expect(strengthOf(s)).toBeGreaterThanOrEqual(near.danger);
    const done = leave(throughIt(enter(s), mapOf(s, near)));
    expect(isCleared(done, near)).toBe(true);
    expect(done.fallen).toEqual([]);
    expect(done.turn - s.turn).toBeGreaterThan(50);
    expect(done.turn - s.turn).toBeLessThan(250);
    expect(enter(done)).toBe(done);
  });
});

describe('inside an ordinary place', () => {
  const seeds = [1, 2, 3, 4];
  const all = seeds.flatMap((seed) => worldOf(seed).places.filter((p) => p.spot).map((p) => ({ p, map: mapOf(newEcon(seed), p) })));
  const foes = ({ map }: (typeof all)[number]) => map.chambers.flatMap((ch) => ch.fight?.foes ?? []);

  it('has one or two weak creatures near camp, and more and stronger ones farther out', () => {
    for (const x of all.filter(({ p }) => !p.danger)) {
      expect(foes(x).length, x.p.spot).toBeGreaterThanOrEqual(1);
      expect(foes(x).length, x.p.spot).toBeLessThanOrEqual(2);
      expect(foes(x).every((k) => ['boar', 'deer', 'vineSnake', 'puffcap'].includes(k))).toBe(true);
      expect(x.map.chambers.find((ch) => ch.fight)!.fight!.healthScale).toBe(ECON.weakHealth);
    }
    const mean = (wild: boolean) => {
      const some = all.filter(({ p }) => p.danger > 0 === wild && p.size === 1);
      return some.reduce((n, x) => n + foes(x).length, 0) / some.length;
    };
    expect(mean(true)).toBeGreaterThan(mean(false) + 1);
    for (const { p } of all) expect(foeHealth(p.danger)).toBeGreaterThanOrEqual(ECON.weakHealth);
  });

  it('is a map that can be walked all over, new for each place', () => {
    for (const { p, map } of all) {
      for (const ch of map.chambers) expect(wayTo(map.mouth, ch.at!, map).length > 0 || hexEquals(map.mouth, ch.at!), `${p.spot} ${p.id} ${ch.id}`).toBe(true);
      for (const f of map.finds) expect(walkable(f.hex, map)).toBe(true);
    }
    const quarries = all.filter(({ p }) => p.spot === 'quarry' && p.size === 1 && !p.danger).slice(0, 3);
    expect(new Set(quarries.map(({ map }) => map.board.terrain.join(''))).size).toBe(quarries.length);
  });

  it('shows between them and the giants every creature of the journal', () => {
    const met = new Set(all.flatMap(foes).map(entryKind));
    for (const p of CORPSES) for (const u of enter(at(p)).inside!.now.corpse.dungeon!.units) if (u.side === 'foe') met.add(entryKind(u.kind));
    expect([...met].sort()).toEqual([...ENTRY_KINDS].sort());
    // The garden has both of the first two.
    expect(all.filter(({ p }) => p.spot === 'garden').map((x) => foes(x).sort().join())).toEqual(seeds.map(() => 'boar,deer'));
  });

  it('can be fought through near camp by the first two, in about the time the advisor guesses', () => {
    for (const p of WORLD.places.filter((x) => x.spot && !x.danger).slice(0, 5)) {
      const s = at(p);
      const done = leave(throughIt(enter(s), mapOf(s, p)));
      expect(isCleared(done, p), p.spot).toBe(true);
      expect(done.fallen).toEqual([]);
      const guess = guessTurns(s, p);
      expect(done.turn - s.turn).toBeGreaterThan(guess / 2);
      expect(done.turn - s.turn).toBeLessThan(guess * 2);
    }
  });

  it('is camp\'s only when nothing is left alive in it', () => {
    const p = WORLD.places.find((x) => x.spot === 'garden')!;
    const s = enter(at(p));
    const won = (cleared: string[]) => ({ ...s, inside: { ...s.inside!, now: { ...s.inside!.now, corpse: { ...s.inside!.now.corpse, cleared } } } });
    expect(roomsToWin(s)).toEqual(['b', 'c']);
    expect([isWon(won(['b'])), isWon(won(['b', 'c']))]).toEqual([false, true]);
    const early = leave(won(['b']));
    expect(isCleared(early, p)).toBe(false);
    expect(early.log.at(-1)!.text).toContain(`walked out of the ${plainName(p)}`);
    expect(isCleared(leave(won(['b', 'c'])), p)).toBe(true);
  });
});
