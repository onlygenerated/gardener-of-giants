import { describe, expect, it } from 'vitest';
import { weaponById } from '../src/camp/items';
import { newCorpse, walkable } from '../src/corpse/corpse';
import { leaderTurn, playTurn } from '../src/corpse/dungeon';
import { CHAMBER_DEFS, type Corpse } from '../src/corpse/mossback';
import { ECON, GIANTS, type ResId } from '../src/econ/data';
import { giantAt, guessTurns, hasLeft, healthNow, healthOf, holdsOf, homeField, isCleared, isHungry, leftIn, isOver, newEcon, rest, settle, strengthOf, type Econ } from '../src/econ/economy';
import { WEAPONS } from '../src/econ/gear';
import { HEART, enter, foeHarder, foeHealth, gearOf, goOn, haul, foesLeft, isWon, leave, mapOf, plainName, roomsToWin, stillIn, worthOf } from '../src/econ/inside';
import { ATTRIBUTE_IDS, FIRST, GUESTS, SKILL, VISITORS, type Person } from '../src/econ/people';
import { nearOf, worldOf, type Place } from '../src/econ/world';
import { shotDamage } from '../src/fight/resolve';
import { ACTIONS, GUEST_KINDS, SPEED, SPEEDS } from '../src/fight/rules';
import type { FightState } from '../src/fight/state';
import { hexDistance, hexEquals } from '../src/hex/hex';
import { ENTRY_KINDS, entryKind } from '../src/story/story';
import { START_PEOPLE, guest, withA } from './econCast';
import { throughIt, wayTo } from './econWalk';

const WORLD = worldOf(1);
const CORPSES = WORLD.places.filter((p) => p.corpse !== undefined).sort((a, b) => a.danger - b.danger);
const near = CORPSES[0];
const trio = START_PEOPLE.map((x): Person => ({ ...x, job: 'trip' }));

/** The squad at a giant's entrance on a fully known map, having come from the side of home. */
function at(p: Place, over: Partial<Econ> = {}): Econ {
  const s = { ...newEcon(1), people: START_PEOPLE, explored: new Uint8Array(WORLD.open.length).fill(1), ...over };
  const prev = nearOf(p.at).find((n) => n >= 0 && WORLD.open[n] === 1 && homeField(s).dist[n] >= 0 && n !== p.beyond)!;
  return { ...s, at: p.at, prev };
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

  it('has one more creature, in a side room well off the way to its heart, that leaves some of its part behind', () => {
    for (const p of CORPSES) {
      const s = at(p);
      const map = mapOf(s, p);
      const quiet = map.chambers.filter((ch) => ch.fight && 'cegh'.includes(ch.id));
      expect(quiet.length, `${p.id}`).toBe(1);
      const heart = map.chambers.find((ch) => ch.id === HEART)!.at!;
      expect(Math.min(...wayTo(map.mouth, heart, map).map((h) => hexDistance(h, quiet[0].hexes[0]))), `${p.id}`).toBeGreaterThanOrEqual(ECON.extraOff - 1);
      const gives = giantAt(s, p)!.gives;
      expect(worthOf(quiet[0].fight!.loot[0])).toEqual({ [gives]: ECON.extraDrop });
      expect(stillIn(map, newCorpse(1, map))).toEqual(holdsOf(s, p));
    }
  });

  it('never tells which giant it is', () => {
    for (const p of CORPSES.slice(0, 6)) for (const ch of mapOf(at(p), p).chambers) {
      expect(ch.enterMoment ?? ch.winMoment).toBeUndefined();
      for (const g of GIANTS) expect(`${ch.name} ${ch.line} ${ch.fight?.intro}`).not.toContain(g.name);
    }
    expect(CHAMBER_DEFS.some((d) => d.enterMoment)).toBe(true);
  });

  it('takes health, armor and weapons along, and wounds', () => {
    const s = at(near, { people: [...trio, guest('mason', 'trip')], wounds: { first: 4 }, armor: { second: 'paddedHide' } });
    const { squad } = enter(s).inside!.now.world;
    expect(squad.map((m) => m.kind)).toEqual(['first', 'second', 'third', 'mason']);
    for (const x of s.people) expect(squad.find((m) => m.kind === x.id)).toMatchObject({ maxHp: healthOf(s, x), hp: healthNow(s, x) });
    expect(squad[0].hp).toBe(squad[0].maxHp - 4);
    const strong = { ...s, weapons: [...s.weapons, 'stoneSpear', 'longBow'] };
    const hardest = (x: Econ) => Math.max(...gearOf(x, trio[0]).kit!.map((a) => (ACTIONS[a].effect === 'shot' ? ACTIONS[a].damage! : 0)));
    expect(hardest(strong)).toBeGreaterThan(hardest(s));
  });

  it('gives everyone the same health but for Strength, and the same bonuses for the same attributes', () => {
    const plain = trio.map((x) => ({ ...x, skills: [] }));
    const s = at(near, { people: plain, armor: {} });
    expect(plain.map((x) => healthOf(s, x))).toEqual([11, 9, 9]);
    expect(enter(s).inside!.now.world.squad.map((m) => m.maxHp)).toEqual([11, 9, 9]);
    expect(plain.map((x) => [gearOf(s, x).shotBonus, gearOf(s, x).sightBonus])).toEqual([[0, 0], [0, 0], [0, 1]]);
    const tough = withA(plain[0], { strength: ECON.strongAt });
    expect(healthOf(s, tough)).toBe(healthOf(s, plain[0]) + 2 * ECON.strengthHealth);
    expect(gearOf(s, tough).shotBonus).toBe(1);
    // From Knack 8 a salve heals more and a burr bomb slows for longer.
    const deft = withA(plain[0], { knack: ECON.deftAt });
    expect([gearOf(s, plain[0]).healBonus, gearOf(s, plain[0]).slowBonus]).toEqual([0, 0]);
    expect([gearOf(s, deft).healBonus, gearOf(s, deft).slowBonus]).toEqual([ECON.deftHeal, ECON.deftSlow]);
  });

  it('knows a way to fight with every weapon, and everyone who can come along', () => {
    // Nothing the forge makes does less than what camp starts with at the same reach, blow for blow. A shield gives armor for it.
    const worth = (w: (typeof WEAPONS)[number], melee: boolean) => Math.max(0, ...weaponById(w.fights ?? w.id).actions.filter((a) => !!ACTIONS[a].melee === melee).map((a) => ACTIONS[a].damage! / SPEEDS[SPEED[a]]));
    for (const w of WEAPONS) {
      const def = weaponById(w.fights ?? w.id);
      expect([def.name, def.hand], w.id).toEqual([w.name, w.hand]);
      if (w.hand !== 'ranged') expect(Math.max(...def.actions.filter((a) => ACTIONS[a].melee).map((a) => ACTIONS[a].range!)), w.id).toBe(w.reach);
      for (const first of WEAPONS.filter((x) => !w.armor && !x.forge && x.id !== 'antlerStaff' && weaponById(x.fights ?? x.id).hero === def.hero && x.hand === w.hand && x.reach === w.reach && x.power < w.power)) for (const melee of [true, false]) expect(worth(w, melee), w.id).toBeGreaterThanOrEqual(worth(first, melee));
    }
    expect([...FIRST, ...GUESTS, ...VISITORS.filter((x) => x.stays)].map((x) => x.id).sort()).toEqual([...GUEST_KINDS].sort());
  });

  it('passes a turn of the day for each of the leader\'s, and everyone eats', () => {
    const s = at(near);
    const map = mapOf(s, near);
    const i = enter(s);
    const later = wait(i, 100, map);
    expect(later.turn - i.turn).toBe(100);
    expect((later.owed.eat ?? 0) - (i.owed.eat ?? 0)).toBeCloseTo(i.people.length * ECON.eats * (100 / ECON.turnsPerDay));
    // With the digging claw the same turns take less of the day.
    const quick = wait({ ...i, items: ['claw'] }, 75, map);
    const acts = (x: Econ) => x.inside!.now.corpse.dungeon!.turns.acts.first;
    expect(acts(quick)).toBeGreaterThanOrEqual(acts(later) - 1);
  });

  it('turns a squad hungry when the food runs out inside: it hits weaker and loses no health for it', () => {
    const s = at(near, { stores: { ...newEcon(1).stores, food: 1 } });
    const map = mapOf(s, near);
    // The day is nearly over, with more eaten than the one food in store.
    const inside = enter({ ...s, turn: ECON.turnsPerDay - 5, owed: { eat: 5 } });
    const weak = (x: Econ) => [...x.inside!.now.world.squad.map((m) => m.gear!.weak), ...x.inside!.now.corpse.dungeon!.units.filter((u) => u.side === 'hero').map((u) => u.weak ?? 0)];
    expect(weak(inside)).toEqual([0, 0, 0, 0]);
    const hungry = wait(inside, 10, map);
    expect(isHungry(hungry)).toBe(true);
    expect(weak(hungry)).toEqual([1, 1, 1, 1]);
    expect(hungry.inside!.now.world.squad.map((m) => m.maxHp - m.hp)).toEqual([0, 0]);
    // Each blow and shot does 1 less than it did, and never nothing.
    const fight = hungry.inside!.now.corpse.dungeon!;
    const [hero] = fight.units.filter((u) => u.side === 'hero');
    const foe = { ...fight.units.find((u) => u.side === 'foe')!, armor: 0, marked: false };
    const state = { board: map.board, units: [hero, foe] } as unknown as FightState;
    const hit = (by: typeof hero, base: number) => shotDamage(state, by, foe, base).damage;
    const whole = { ...hero, weak: 0 };
    expect(hit(hero, 6)).toBe(hit(whole, 6) - 1);
    expect(hit({ ...hero, firstStrike: 0, shotBonus: 0 }, 1)).toBe(1);
    // Coming out with food ends it.
    expect(isHungry(leave(goOn(hungry, { ...hungry.inside!.now, corpse: { ...hungry.inside!.now.corpse, pack: ['food-3-1-plums'] } })))).toBe(false);
    expect(weak(enter({ ...at(near), hungry: 1, stores: { ...s.stores, food: 0 } }))).toEqual([1, 1, 1, 1]);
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
    // Winning adds nothing to what was carried out.
    expect(won.stores).toEqual(out.stores);
  });

  it('holds what the entrance says, much of its own part and silk at the heart, and all of it can be reached', () => {
    for (const seed of [1, 2, 3]) for (const p of worldOf(seed).places.filter((x) => x.corpse !== undefined).slice(0, 8)) {
      const s = newEcon(seed);
      const map = mapOf(s, p);
      const all = holdsOf(s, p);
      const { gives, oddity } = giantAt(s, p)!;
      expect(stillIn(map, newCorpse(1, map))).toEqual(all);
      const heart = stillIn({ ...map, finds: [], chambers: map.chambers.filter((ch) => ch.id === HEART) }, newCorpse(1, map));
      if (gives !== 'silk') expect(heart[gives]).toBe(ECON.heartHolds.own);
      expect(heart.silk! * 2).toBeGreaterThan(all.silk!);
      if (oddity) expect(heart[oddity]).toBe(1);
      for (const f of map.finds) expect(wayTo(map.mouth, f.hex, map).length, f.id).toBeGreaterThan(0);
      expect(new Set(map.finds.map((f) => f.hex)).size).toBe(map.finds.length);
    }
  });

  it('can be gone back into for what was missed, once cleared, until nothing is left', () => {
    const s = enter(at(near));
    const map = mapOf(s, near);
    const won = leave(goOn(s, { ...s.inside!.now, corpse: { ...s.inside!.now.corpse, cleared: [HEART] } }));
    const [find] = map.finds;
    expect(leftIn(won, near)[Object.keys(worthOf(find.id))[0] as ResId]).toBeGreaterThan(0);
    expect(foesLeft(won, near)).toBe(true);
    const worked = { ...won, holdings: { [near.id]: { worked: { silk: 3 } } } };
    const again = enter(worked);
    expect(again.inside!.now.corpse.dungeon!.units.some((u) => u.id.startsWith(`${HEART}:`))).toBe(false);
    const { now } = again.inside!;
    const back = leave(goOn(again, { ...now, corpse: { ...now.corpse, taken: map.finds.map((f) => f.id), cleared: map.chambers.map((ch) => ch.id), pack: [find.id] } }));
    // Paid for what was carried, and not cleared a second time.
    for (const [r, n] of Object.entries(worthOf(find.id)) as [ResId, number][]) expect(back.stores[r]).toBe(worked.stores[r] + n);
    expect([back.holdings, back.items]).toEqual([worked.holdings, worked.items]);
    expect([hasLeft(back, near), foesLeft(back, near)]).toEqual([false, false]);
    expect(enter(back)).toBe(back);
  });

  it('can be gone back into from the outpost at it, which makes the squad whole', () => {
    const s = enter(at(near));
    const won = leave(goOn(s, { ...s.inside!.now, corpse: { ...s.inside!.now.corpse, cleared: [HEART] } }));
    const base = { ...won, outposts: [near.at], wounds: { first: 2 } };
    const out = leave(wait(enter(base), 40, mapOf(s, near)));
    expect(out.wounds).toEqual({});
  });

  it('loses what those who fell were carrying, and keeps the rest for later', () => {
    const s = enter(at(near));
    const [find, ...others] = mapOf(s, near).finds;
    const now = { ...s.inside!.now, corpse: { ...s.inside!.now.corpse, taken: [find.id], pack: [find.id] } };
    const lost = goOn(goOn(s, now), without(goOn(s, now), 'first', 'second'));
    expect(lost.stores).toEqual(s.stores);
    expect(others.length).toBeGreaterThan(0);
    const [r, n] = Object.entries(worthOf(find.id))[0] as [ResId, number];
    expect(leftIn(lost, near)[r] ?? 0).toBe(holdsOf(s, near)[r]! - n);
  });

  it('keeps whoever falls, for good, and the lead passes on', () => {
    const s = enter(at(near, { people: [...trio, guest('mason', 'trip')], armor: { first: 'paddedHide' } }));
    const one = goOn(s, without(s, 'first'));
    expect(one.people.map((x) => x.id)).toEqual(['second', 'third', 'mason']);
    expect([one.lead, one.fallen, one.armor]).toEqual(['second', ['first'], {}]);
    expect(one.weapons).toEqual(s.weapons);
    // The Mason does not move in again, however many beds there are.
    let after: Econ = { ...leave(goOn(s, without(s, 'mason'))), at: WORLD.camp, built: { ...s.built, hut: ECON.beds.length - 1 }, stores: { ...s.stores, food: 999 } };
    after = rest(after, 60);
    expect(after.people.length).toBeGreaterThan(3);
    expect(after.people.some((x) => x.id === 'mason')).toBe(false);
  });

  it('teaches by what each of the squad does there, and the leader Wits, once they are home', () => {
    const s = enter(at(near, { people: trio }));
    const done = throughIt(s, mapOf(s, near));
    const did = done.outing.did;
    expect(did.first!.length).toBeGreaterThan(0);
    expect(Object.values(did).flat().every((a) => ATTRIBUTE_IDS.includes(a))).toBe(true);
    const out = leave(done);
    expect(out.people.some((x) => x.training)).toBe(false);
    const days = out.outing.turns / ECON.turnsPerDay;
    expect(days).toBeGreaterThan(0);
    const back = settle({ ...out, at: WORLD.camp });
    expect(back.outing.turns).toBe(0);
    expect(back.people[0].training!.wits!.days).toBeGreaterThan(0);
    for (const x of back.people) expect(Object.values(x.training ?? {}).reduce((n, t) => n + t.days, 0)).toBeCloseTo(did[x.id] || x.id === out.lead ? days : 0);
  });

  it('has the skills people know: health, harder shots, stronger salves and the Mark', () => {
    const knows = (skill: Person['skills'][number]) => {
      const x = { ...trio[1], skills: [skill] };
      const s = at(near, { people: [x] });
      return { health: healthOf(s, x), ...gearOf(s, x) };
    };
    const none = knows('thrifty');
    expect(knows('hardy').health).toBe(none.health + SKILL.hardy);
    expect((knows('sharpshot').aimBonus ?? 0) - (none.aimBonus ?? 0)).toBe(SKILL.sharpshot);
    expect(knows('healer').healBonus! - none.healBonus!).toBe(SKILL.healer);
    expect([none.kit!.includes('mark'), knows('mark').kit!.includes('mark')]).toEqual([false, true]);
    // A sharp shot adds to shots, and nothing to blows up close.
    const s = enter(at(near, { people: [{ ...trio[0], skills: ['sharpshot'] }] }));
    const { units } = s.inside!.now.corpse.dungeon!;
    const by = units.find((u) => u.side === 'hero')!;
    expect(by.aimBonus).toBe(SKILL.sharpshot);
    expect(by.name).toBe(trio[0].name);
  });

  it('is left to someone from camp when nobody comes back, and the game ends when there is no one', () => {
    const s = enter(at(near));
    const lost = goOn(s, without(s, 'first', 'second'));
    expect(lost.inside).toBeNull();
    expect([lost.at, lost.lead, lost.people.map((x) => x.job)]).toEqual([WORLD.camp, 'third', ['trip']]);
    expect(isOver(lost)).toBe(false);
    const all = enter(at(near, { people: trio }));
    expect(isOver(goOn(all, without(all, 'first', 'second', 'third')))).toBe(true);
  });

  it('can be fought through by a squad that is ready for it', () => {
    const s = at(near, { people: trio, armor: { first: 'barkPlate', second: 'paddedHide' }, weapons: [...newEcon(1).weapons, 'stoneSpear', 'longBow'] });
    expect(strengthOf(s)).toBeGreaterThanOrEqual(near.danger);
    const done = leave(throughIt(enter(s), mapOf(s, near)));
    expect(isCleared(done, near)).toBe(true);
    expect(done.fallen).toEqual([]);
    expect(done.turn - s.turn).toBeGreaterThan(50);
    expect(done.turn - s.turn).toBeLessThan(250);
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

  it('holds what the entrance says, with something in every clearing', () => {
    for (const seed of seeds) for (const p of worldOf(seed).places.filter((x) => x.spot)) {
      const s = newEcon(seed);
      const map = mapOf(s, p);
      expect(stillIn(map, newCorpse(1, map)), `${p.spot} ${p.id}`).toEqual(holdsOf(s, p));
      for (const ch of map.chambers.slice(1)) expect(map.finds.some((f) => f.chamber === ch.id), `${p.spot} ${p.id} ${ch.id}`).toBe(true);
    }
  });

  it('pays nothing for clearing it, only for what is carried out', () => {
    const p = WORLD.places.find((x) => x.spot === 'quarry' && !x.danger)!;
    const s = at(p);
    const map = mapOf(s, p);
    const got = (how: 'straight' | 'normal' | 'all') => leave(throughIt(enter(s), map, how));
    const all = got('all');
    expect(all.stores.stone).toBe(s.stores.stone + holdsOf(s, p).stone!);
    expect([hasLeft(all, p), foesLeft(all, p)]).toEqual([false, false]);
    for (const how of ['straight', 'normal'] as const) {
      const done = got(how);
      expect(isCleared(done, p)).toBe(true);
      expect(done.stores.stone + (leftIn(done, p).stone ?? 0)).toBe(all.stores.stone);
    }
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
      const done = leave(throughIt(enter(s), mapOf(s, p), 'normal'));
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
