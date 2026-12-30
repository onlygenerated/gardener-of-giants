import { describe, expect, it } from 'vitest';
import { FIGHT } from '../run/fight';
import { RUN, doStrike, isMachineKey, type GiantKind } from '../run/giant';
import { P, isMachine, type PartId } from '../run/parts';
import { healthNow } from '../run/rules';
import { BOARDS, isFront } from './board';
import { boardOfDeal, deal, rowOf } from './deal';
import { arrange, attackAt, canGo, doBoardStrike, hitBy, lossesOf, move, openBoard, peopleIn, planOf, slotsOf, unitsOf, type AttackId, type BoardFight } from './fight';

const { rings, rows } = BOARDS;

/** A fight with these parts on these hexes, against a giant with no nature and no known weakness. Hexes count from 1, as on the page. */
function setUp(board: 'rings' | 'rows', people: [number, PartId, PartId][], next: AttackId = 'roar', kind: GiantKind = 'rootstag', machines: number[] = []): BoardFight {
  const d = deal(3, 'last');
  const team = d.team.slice(0, people.length);
  const s = { ...d.s, people: d.s.people.slice(0, people.length), run: { ...d.s.run, kind, heard: 0, bonds: {}, hold: Object.fromEntries(team.map((id, i) => [id, [people[i][1], people[i][2]]])), machines: machines.map(() => ({ id: 'ballista' as const, at: d.s.at, left: 0 })) } };
  const f = openBoard(s, board, team, machines.map((_, i) => `m${i}`), true);
  return { ...f, at: { ...Object.fromEntries(team.map((id, i) => [id, people[i][0] - 1])), ...Object.fromEntries(machines.map((x, i) => [`m${i}`, x - 1])) }, next: { id: next, lane: 0 } };
}
const numbers = (list: number[]) => list.map((i) => i + 1).sort((a, b) => a - b);

describe('the boards', () => {
  it('are 19 hexes in rings, and 6 lanes of 4 in rows', () => {
    expect(rings.spots).toHaveLength(19);
    expect(rows.spots).toHaveLength(24);
    const lanes = (b: typeof rings) => Array.from({ length: b.lanes }, (_, l) => b.spots.filter((x) => x.lane === l).length);
    expect(lanes(rings)).toEqual([3, 4, 5, 4, 3]);
    expect(lanes(rows)).toEqual([4, 4, 4, 4, 4, 4]);
    expect(rings.spots.filter((_, i) => isFront(rings, i))).toHaveLength(5);
    expect(rows.spots.filter((_, i) => isFront(rows, i))).toHaveLength(6);
  });
  it('go off from the middle outward, clockwise, or lane by lane, front to back', () => {
    expect(rings.spots[0].hex).toEqual({ q: 0, r: 0 });
    // Straight up, then clockwise.
    expect(rings.spots.slice(1, 7).map((x) => x.hex)).toEqual([{ q: 0, r: -1 }, { q: 1, r: -1 }, { q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 }, { q: -1, r: 0 }]);
    expect(rings.spots[7]).toMatchObject({ lane: 2, depth: 0 });
    expect(rows.spots.map((x) => [x.lane, x.depth]).slice(0, 5)).toEqual([[0, 0], [0, 1], [0, 2], [0, 3], [1, 0]]);
  });
  it('know every neighbor both ways, six in the middle', () => {
    expect(numbers(rings.beside[0])).toEqual([2, 3, 4, 5, 6, 7]);
    expect(rings.beside[7]).toHaveLength(3);
    for (const b of [rings, rows]) b.beside.forEach((all, i) => all.forEach((j) => expect(b.beside[j]).toContain(i)));
    // The second hex of the second lane touches two of the lane on either side.
    expect(numbers(rows.beside[5])).toEqual([2, 3, 5, 7, 10, 11]);
  });
});

describe('a strike on a board', () => {
  it('has fight parts work only from the front, and silk from anywhere', () => {
    const front = planOf(setUp('rows', [[1, 'point', 'cord']]));
    expect([front.harm, front.calm]).toEqual([P.point, P.cord]);
    const back = planOf(setUp('rows', [[2, 'point', 'cord']]));
    expect([back.harm, back.calm, back.count]).toEqual([0, P.cord, 1]);
  });
  it('goes off by the numbers, and an echo repeats what went off just before', () => {
    // 8 and 10 are front hexes of the rings, too far apart for a set.
    expect(planOf(setUp('rings', [[10, 'echo', 'teeth'], [8, 'cord', 'point']])).harm).toBe(P.point * 2 + P.teeth * P.teethTimes);
    // The point is too far back, so the echo repeats the cord.
    expect(planOf(setUp('rows', [[2, 'cord', 'point'], [5, 'echo', 'borer']])).calm).toBe(P.cord * 2);
  });
  it('counts all six neighbors for a pearl', () => {
    const f = setUp('rings', [[1, 'pearl', 'point'], [2, 'cord', 'point'], [5, 'cord', 'point'], [17, 'cord', 'point']]);
    expect(slotsOf(f)[0].silk).toBe(2);
    const lone = setUp('rings', [[1, 'pearl', 'point'], [8, 'cord', 'point']]);
    expect(planOf(lone).calm).toBe(P.pearl + P.cord);
  });
  it('makes a set of three touching parts of one kind, and not across a gap', () => {
    const set = setUp('rows', [[2, 'cord', 'point'], [3, 'cord', 'point'], [4, 'cord', 'point']]);
    expect(planOf(set).calm).toBe(P.cord * 3 * FIGHT.setTimes);
    expect(planOf(setUp('rows', [[2, 'cord', 'point'], [3, 'cord', 'point'], [21, 'cord', 'point']])).calm).toBe(P.cord * 3);
    // Machines make one too.
    expect(planOf(setUp('rows', [[24, 'cord', 'cord']], 'roar', 'rootstag', [2, 3, 4])).harm).toBe(P.ballista * 3 * FIGHT.setTimes);
  });
  it('counts friends right beside each other', () => {
    const f = setUp('rows', [[2, 'cord', 'point'], [3, 'cord', 'point']]);
    const [a, b] = peopleIn(f).sort();
    const friends = { ...f, s: { ...f.s, run: { ...f.s.run, bonds: { [`${a}|${b}`]: RUN.friendAfter } } } };
    expect(planOf(friends).calm).toBe(Math.round(P.cord * FIGHT.friend) * 2);
    expect(planOf(move(friends, a, 23)).calm).toBe(P.cord * 2);
  });
  it('does what was shown before it', () => {
    let f = arrange(boardOfDeal(deal(5, 'last'), 'B'));
    while (!f.over) {
      const plan = planOf(f);
      const losses = lossesOf(f);
      const next = doBoardStrike(f);
      expect(f.s.run.health - next.s.run.health).toBe(Math.min(plan.harm, f.s.run.health));
      expect(next.s.run.calm - f.s.run.calm).toBe(plan.calm);
      if (!next.over?.won) for (const who of f.s.people) {
        const after = next.s.people.find((x) => x.id === who.id);
        expect(after ? healthNow(next.s, after) : 0).toBe(Math.max(0, healthNow(f.s, who) - losses[who.id]));
      }
      f = next;
    }
  });
});

describe('the attacks', () => {
  const lane = (f: BoardFight, n: number): BoardFight => ({ ...f, next: { ...f.next, lane: n } });
  it('hit one lane, the whole front, or everyone', () => {
    const f = setUp('rows', [[1, 'point', 'cord'], [4, 'cord', 'cord'], [5, 'cord', 'cord']], 'stomp');
    expect(numbers(hitBy(f))).toEqual([1, 2, 3, 4]);
    expect(Object.values(lossesOf(f))).toEqual([6, 6, 0]);
    const sweep = { ...f, next: { id: 'sweep' as const, lane: 0 } };
    expect(numbers(hitBy(sweep))).toEqual([1, 5, 9, 13, 17, 21]);
    expect(Object.values(lossesOf(sweep))).toEqual([4, 0, 4]);
    expect(Object.values(lossesOf({ ...f, next: { id: 'roar', lane: 0 } }))).toEqual([2, 2, 2]);
    expect(hitBy(lane(setUp('rings', [[1, 'cord', 'cord']], 'stomp'), 2))).toHaveLength(5);
  });
  it('miss whoever moved away, and reach farther from a giant with wide blows', () => {
    const f = setUp('rows', [[2, 'cord', 'cord']], 'stomp');
    expect(Object.values(lossesOf(move(f, peopleIn(f)[0], 12)))).toEqual([0]);
    const wide = setUp('rows', [[2, 'cord', 'cord']], 'stomp', 'puffwarden');
    expect(hitBy(wide)).toHaveLength(8);
    expect(hitBy(lane(wide, 5))).toHaveLength(8);
    expect(hitBy({ ...wide, next: { id: 'sweep', lane: 0 } })).toHaveLength(12);
  });
  it('are softened by a veil', () => {
    expect(Object.values(lossesOf(setUp('rows', [[2, 'veil', 'cord']], 'stomp')))).toEqual([3]);
  });
  it('come in all three kinds in every three', () => {
    for (let seed = 1; seed < 30; seed++) for (const from of [0, 3]) expect(new Set([0, 1, 2].map((n) => attackAt(seed, from + n, [0]).id)).size).toBe(3);
  });
  it('break the last machine of a giant with long arms, and no other', () => {
    const f = doBoardStrike(setUp('rows', [[1, 'cord', 'cord']], 'roar', 'titan', [3, 8]));
    expect(unitsOf(f).filter(isMachineKey)).toEqual(['m0']);
    expect(planOf(f).harm).toBe(P.ballista);
  });
});

describe('moving', () => {
  it('trades places, and holds machines still after the first strike', () => {
    const f = setUp('rows', [[1, 'point', 'cord'], [6, 'cord', 'cord']], 'roar', 'rootstag', [4]);
    const [a, b] = peopleIn(f);
    expect(move(f, a, 5).at).toMatchObject({ [a]: 5, [b]: 0 });
    expect(move(f, 'm0', 9).at.m0).toBe(9);
    const later = doBoardStrike(f);
    expect(canGo(later, 'm0', 9)).toBe(false);
    expect(canGo(later, a, 3)).toBe(false);
    expect(canGo(later, a, 9)).toBe(true);
  });
});

describe('the same fight', () => {
  it('has the same giant, people, parts and machines in every version', () => {
    for (const stand of ['last', 'outpost'] as const) for (let seed = 1; seed < 40; seed++) {
      const d = deal(seed, stand);
      expect(deal(seed, stand)).toEqual(d);
      expect(d.team.length).toBe(stand === 'last' ? d.team.length : 3);
      if (stand === 'last') expect([5, 6]).toContain(d.team.length);
      expect(d.machines.length).toBeLessThanOrEqual(stand === 'last' ? 3 : 2);
      const row = rowOf(d);
      expect(row.run.fight!.row).toEqual([...d.machines, ...d.team]);
      expect(Object.values(row.run.hold).flat().every((id) => id && !isMachine(id))).toBe(true);
      for (const way of ['B', 'C'] as const) {
        const f = boardOfDeal(d, way);
        expect(Object.keys(f.at).sort()).toEqual([...row.run.fight!.row].sort());
        expect(new Set(Object.values(f.at)).size).toBe(Object.keys(f.at).length);
        expect(f.s.run).toMatchObject({ kind: row.run.kind, hold: row.run.hold, health: RUN.health });
        expect(f.left).toBe(row.run.fight!.left);
      }
    }
  });
  it('can be played to its end in every version', () => {
    for (const stand of ['last', 'outpost'] as const) {
      const d = deal(8, stand);
      let row = rowOf(d);
      for (let i = 0; row.run.fight; i++) {
        expect(i).toBeLessThan(6);
        row = doStrike(row);
      }
      for (const way of ['B', 'C'] as const) {
        let f = boardOfDeal(d, way);
        while (!f.over) f = doBoardStrike(f);
        expect(f.made).toBeLessThanOrEqual(5);
      }
    }
  });
  it('is won by harm or by calm', () => {
    const f = setUp('rows', [[1, 'point', 'cord']]);
    expect(doBoardStrike({ ...f, s: { ...f.s, run: { ...f.s.run, health: 5 } } }).over).toEqual({ won: true, how: 'down' });
    expect(doBoardStrike({ ...f, s: { ...f.s, run: { ...f.s.run, calm: RUN.need - 1 } } }).over).toEqual({ won: true, how: 'steered' });
  });
});
