import { describe, expect, it } from 'vitest';
import { hexOf, worldOf } from '../../econ/world';
import { hexDistance } from '../../hex/hex';
import { MACHINE, arrange, begin, canGrab, doBoardStrike, drop, partsIn, peopleIn, peopleLeft, planOf, stockOf, type BoardFight } from '../giant-fights/fight';
import { BOARD, boardAt, boardOf, finishTry, keepBoard } from './battle';
import { RUN, bondOf, follow, isFriends, newRun, spare, teamMost, together, toldNews, tryBlock, type RunEcon } from './giant';
import { giveRole } from './roles';
import { leavePerson, rest, squadOf } from './rules';
import { read, write } from './store';
import type { MachineId } from './parts';

const fed = (s: RunEcon): RunEcon => ({ ...s, stores: { ...s.stores, food: 50 } });
const day = (s: RunEcon) => {
  let next = follow(rest(fed(s), 1));
  while (next.run.news.length) next = toldNews(next);
  return next;
};
const until = (done: (s: RunEcon) => boolean, seed = 3) => {
  let s = newRun(seed);
  while (!done(s) && !s.run.over) s = day(s);
  return s;
};
const owned = { point: 4, cord: 4, teeth: 2 };
/** The giant stands at camp. */
const atCamp = (machines: MachineId[] = ['ballista', 'gong']): RunEcon => {
  const s = until((x) => x.run.arrived);
  return { ...s, run: { ...s.run, kind: 'rootstag', parts: owned, machines: machines.map((id) => ({ id, at: s.at, left: 0 })) } };
};
/** The squad stands at an outpost with the giant in reach, which stays where it is. */
const atOutpost = (machines: MachineId[] = ['ballista', 'gong']): RunEcon => {
  const s = until((x) => x.run.woke !== undefined);
  const near = worldOf(s.seed).places.find((p) => p.at !== s.run.path[0] && hexDistance(hexOf(p.at), hexOf(s.run.path[0])) > RUN.tramples && hexDistance(hexOf(p.at), hexOf(s.run.path[0])) <= RUN.reach)!.at;
  return {
    ...s, at: near, prev: near, outposts: [near], people: s.people.map((x) => ({ ...x, job: 'trip' as const })),
    run: { ...s.run, kind: 'rootstag', path: Array(4000).fill(s.run.path[0]), parts: owned, machines: machines.map((id) => ({ id, at: near, left: 0 })) },
  };
};
const ready = (s: RunEcon) => begin(arrange(boardOf(s), 60, 1));
/** Goes through the game after every change, as the screen does. */
const strike = (s: RunEcon) => follow(keepBoard(doBoardStrike(boardOf(s))));

describe.each([['an outpost', atOutpost, 3, 2], ['camp', atCamp, 5, 3]] as const)('a fight at %s', (_, open, strikes, room) => {
  it('is on the rings, with the player\'s own people, parts and machines', () => {
    const s = open();
    expect(tryBlock(s)).toBeNull();
    const f = boardOf(s);
    expect([f.board, f.left, f.room]).toEqual([BOARD, strikes, room]);
    expect(f.board).toBe('rings');
    expect([...f.team].sort()).toEqual(s.people.map((x) => x.id).sort());
    expect(Object.values(f.kinds)).toEqual(['ballista', 'gong']);
    expect(stockOf(f).every(({ id, n }) => n === s.run.parts[id])).toBe(true);
    // Somewhere else, or half built, a machine is not there.
    const other = { ...s, run: { ...s.run, machines: [{ id: 'ram' as const, at: -5, left: 0 }, { id: 'pot' as const, at: s.at, left: 2 }] } };
    expect(boardOf(other).machines).toEqual([]);
  });
  it('is kept in the game, saved in the middle, and read back', () => {
    let s = strike(keepBoard(ready(open())));
    expect(s.run.fight!.made).toBe(1);
    s = { ...s, run: { ...s.run, geared: [] } };
    const back = read(write({ s, orders: {} as never, told: [] }))!.s;
    expect(back).toEqual(s);
    expect(doBoardStrike(boardOf(back))).toEqual(doBoardStrike(boardOf(s)));
  });
  it('locks parts and machines once it starts, and takes harm and calm from the giant', () => {
    const f = ready(open());
    const [who] = peopleIn(f);
    expect(canGrab(f, { key: who })).toBe(true);
    expect(canGrab(f, { key: f.machines[0] })).toBe(false);
    expect(canGrab(f, { part: 'point', from: { who, slot: 0 } })).toBe(false);
    const { harm, calm } = planOf(f);
    const s = strike(keepBoard(f));
    expect([RUN.health - s.run.health, s.run.calm]).toEqual([harm, calm]);
  });
  it('costs nothing when it is put off before the first strike', () => {
    const s = open();
    const back = finishTry(keepBoard(ready(s)));
    expect({ ...back, run: { ...back.run, order: undefined } }).toEqual({ ...s, run: { ...s.run, order: undefined } });
  });
  it('is won by harm and by calm', () => {
    const s = open();
    const won = (run: Partial<RunEcon['run']>) => finishTry(strike(keepBoard(ready({ ...s, run: { ...s.run, ...run } }))));
    expect(won({ health: 3 }).run.over).toMatchObject({ won: true, how: 'down', camp: s.run.arrived });
    expect(won({ calm: RUN.need - 1, parts: { cord: 6 } }).run.over).toMatchObject({ won: true, how: 'steered', camp: s.run.arrived });
  });
  it('loses a broken machine for good, and repairs the others', () => {
    let s = keepBoard(ready(open()));
    const f = s.run.fight!;
    s = { ...s, run: { ...s.run, fight: { ...f, made: 1, dents: { m0: MACHINE.health, m1: 9 } } } };
    const after = finishTry(s);
    expect(after.run.machines.map((m) => m.id)).toEqual(['gong']);
    expect(boardAt(after).dents).toEqual({});
  });
});

describe('after a try at an outpost', () => {
  const tried = () => {
    const s = strike(keepBoard(ready(atOutpost())));
    return { s, after: finishTry(s) };
  };
  it('the harm stays, every part is back at camp, and the next try takes a day', () => {
    const { s, after } = tried();
    expect(after.run.health).toBeLessThanOrEqual(s.run.health + RUN.health * RUN.mends);
    expect(after.run.tries).toHaveLength(1);
    expect(after.run.fight).toBeNull();
    expect(spare(after, 'point')).toBe(owned.point);
    expect(tryBlock(after)).not.toBeNull();
  });
  it('the giant goes on with its attacks where it stopped, so five strikes see all five', () => {
    let s = atOutpost();
    const seen: string[] = [];
    for (let n = 0; n < 2; n++) {
      s = keepBoard(ready({ ...s, run: { ...s.run, again: 0, health: RUN.health, calm: 0 } }));
      for (let i = 0; i < (n ? 2 : 3); i++) {
        seen.push(s.run.fight!.next.id);
        s = { ...strike(s), wounds: {} };
      }
      s = finishTry(s);
    }
    expect(new Set(seen).size).toBe(5);
  });
  it('those who came back know each other better by 1, and keep the order they were given', () => {
    const f = ready(atOutpost());
    const s = strike(keepBoard({ ...f, order: { ...f.order, byRow: true } }));
    const [a, b] = peopleIn(boardOf(s));
    const after = finishTry(s);
    expect(bondOf(after, a, b) - bondOf(s, a, b)).toBe(RUN.together.trip);
    expect(boardAt(after).order.byRow).toBe(true);
  });
  it('the run goes on with someone at camp when nobody comes back', () => {
    const one = atOutpost();
    const s = { ...one, people: one.people.map((x, i) => ({ ...x, job: i ? ('free' as const) : ('trip' as const) })), wounds: { [one.people[0].id]: 0 } };
    let f = ready(s);
    const [who] = peopleIn(f);
    f = { ...f, at: { [who]: 9 }, next: { id: 'roar', lane: 0, spots: [] }, s: { ...f.s, wounds: { [who]: 999 } } };
    const after = finishTry(follow(keepBoard(doBoardStrike(f))));
    expect(after.people.some((x) => x.id === who)).toBe(false);
    expect(squadOf(after)).toHaveLength(1);
    expect(after.run.over).toBeNull();
  });
});

describe('the last stand', () => {
  it('is lost with the camp when the strikes run out', () => {
    let s: RunEcon = { ...atCamp(), wounds: {} };
    s = keepBoard(ready(s));
    while (!s.run.fight!.over) s = strike({ ...s, wounds: {} });
    expect(s.run.over).toBeNull();
    expect(finishTry(s).run.over).toMatchObject({ won: false, camp: true });
  });
  it('takes as many people as the camp may send, out of all of them', () => {
    const s = atCamp();
    const crowd: RunEcon = { ...s, run: { ...s.run, parts: { point: 9, cord: 9 } }, people: Array.from({ length: 9 }, (_, i) => ({ ...s.people[i % s.people.length], id: `p${i}`, name: `P${i}` })) };
    const f = boardOf(crowd);
    expect([f.team.length, f.most]).toEqual([9, teamMost(crowd, true)]);
    const full = arrange(f, 60, 1);
    expect(peopleIn(full)).toHaveLength(f.most);
    expect(peopleLeft(full)).toBe(0);
    const [out] = f.team.filter((k) => !(k in full.at));
    const empty = [...Array(19).keys()].find((i) => !Object.values(full.at).includes(i))!;
    expect(drop(full, { key: out }, { spot: empty, side: 0 })).toBe(full);
    expect(partsIn(full)).toEqual({ held: 10, most: 10 });
  });
});

describe('friends', () => {
  const rolled = () => {
    const s = until((x) => x.run.woke !== undefined);
    const [a, b, c] = s.people.map((x) => x.id);
    let t: RunEcon = { ...s, people: s.people.map((x) => ({ ...x, job: x.id === c ? ('trip' as const) : ('free' as const) })), run: { ...s.run, bonds: {} } };
    t = giveRole(giveRole(t, a, 'carver'), b, 'carver');
    return { t, a, b, c };
  };
  it('are made by half a point for each day in the same role', () => {
    const { t, a, b, c } = rolled();
    let s = day(t);
    expect([bondOf(s, a, b), bondOf(s, b, a), bondOf(s, a, c)]).toEqual([0.5, 0.5, 0]);
    for (let i = 0; i < 8; i++) s = day(s);
    expect(isFriends(s, a, b)).toBe(false);
    s = day(s);
    expect(isFriends(s, a, b)).toBe(true);
    expect(s.log.filter((l) => l.text.includes('are friends now'))).toHaveLength(1);
  });
  it('are not made by a day in two different roles', () => {
    const { t, a, b } = rolled();
    expect(bondOf(day(giveRole(t, b, 'weaver')), a, b)).toBe(0);
  });
  it('are made by clearing places together, and each deeper level counts once more', () => {
    const s = newRun(3);
    const quarry = worldOf(3).places.find((p) => p.spot === 'quarry')!;
    const [a, b] = s.people.map((x) => x.id);
    const pair = { ...s, people: s.people.map((x) => ({ ...x, job: x.id === a || x.id === b ? ('trip' as const) : ('free' as const) })) };
    const held = (found: number, base: RunEcon): RunEcon => ({ ...base, holdings: { [quarry.id]: { worked: {} } }, depths: { [quarry.id]: { found, waiting: false, focus: 'guard', explored: 0, infested: 0, lost: 0 } } });
    let t = follow(held(1, pair));
    expect(bondOf(t, a, b)).toBe(1);
    t = follow(follow(held(2, t)));
    expect(bondOf(t, a, b)).toBe(2);
    // In a run from before levels were counted, those cleared long ago say nothing about who was there.
    expect(bondOf(follow(held(2, { ...t, run: { ...t.run, levels: undefined } })), a, b)).toBe(2);
  });
  it('do 1.25x side by side in the fight', () => {
    const s = atCamp([]);
    const [a, b] = s.people.map((x) => x.id);
    const strikeOf = (x: RunEcon) => {
      let f: BoardFight = boardOf(x);
      for (const [who, spot] of [[a, 9], [b, 10]] as const) f = drop(drop(f, { key: who }, { spot, side: 0 }), { part: 'teeth' }, { spot, side: 0 });
      return planOf(f).harm;
    };
    const plain = { ...s, run: { ...s.run, bonds: {}, heard: 0 } };
    expect(strikeOf(together(plain, [a, b], RUN.friendAfter))).toBe(strikeOf(plain) * 1.25);
  });
});

describe('a run saved before the boards', () => {
  it('opens with what it had, and friendships as they were', () => {
    const s = until((x) => x.run.woke !== undefined);
    const [a, b] = s.people.map((x) => x.id);
    const { levels: _, strikes: __, order: ___, ...run } = { ...s.run, bonds: { [[a, b].sort().join('|')]: 5 }, hold: { [a]: ['point', null] } };
    const back = read(write({ s: { ...s, run } as RunEcon, orders: {} as never, told: [] }))!.s;
    expect(isFriends(back, a, b)).toBe(true);
    expect(follow(back).run.bonds).toEqual(run.bonds);
    expect(day(day(back)).run.day).toBe(s.run.day + 2);
  });
  it('sets up on the rings when it was saved in the middle of a row fight', () => {
    const s = atCamp();
    const old = { at: s.at, camp: true, left: 2, row: ['m0', s.people[0].id], watch: [0], lost: 7, fell: [], said: 'x', from: { health: 5000, calm: 10 } };
    const back = read(write({ s: { ...s, run: { ...s.run, fight: old as never } }, orders: {} as never, told: [] }))!.s;
    const f = boardOf(back);
    expect([f.board, f.left, f.made, f.lost, f.begun, f.from.health]).toEqual(['rings', 2, 3, 7, false, 5000]);
    let t = keepBoard(ready(back));
    while (!t.run.fight!.over) t = strike({ ...t, wounds: {} });
    expect(finishTry(t).run.over).not.toBeNull();
  });
});

it('someone who falls leaves their parts to camp', () => {
  const f = ready(atCamp([]));
  const [who] = peopleIn(f);
  const next = doBoardStrike({ ...f, next: { id: 'roar', lane: 0, spots: [] }, s: { ...f.s, wounds: { [who]: 999 } } });
  expect(next.s.people.some((x) => x.id === who)).toBe(false);
  expect(next.s.run.hold[who]).toBeUndefined();
  expect(leavePerson(f.s, who).fallen).toEqual(next.s.fallen);
});
