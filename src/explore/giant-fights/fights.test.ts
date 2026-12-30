import { describe, expect, it } from 'vitest';
import { FIGHT } from '../run/fight';
import { RUN, foeOf, holdOf, isFriends, isMachineKey, type GiantKind } from '../run/giant';
import { P, isMachine, type PartId, type Way } from '../run/parts';
import { healthNow } from '../run/rules';
import { BOARDS, isFront } from './board';
import { boardOfDeal, deal } from './deal';
import { arrange, attackAt, begin, canGrab, changeText, doBoardStrike, drop, stockOf, waiting, whyOf, hitBy, lossesOf, move, openBoard, peopleIn, planOf, slotsOf, unitsOf, placed, type AttackId, type BoardFight } from './fight';
import { ANY, M, MACHINE_KINDS, PIECES, isWeakTo, pieceDef, rangeOf, reaches, rowsText, type MachineKind } from './pieces';
import { runSlots } from './strike';

const { rings, rows } = BOARDS;

/** A fight with these parts on these hexes, against a giant with no nature and no known weakness. Hexes count from 1, as on the page. */
function setUp(board: 'rings' | 'rows', people: [number, PartId, PartId][], next: AttackId = 'roar', kind: GiantKind = 'rootstag', machines: (number | [number, MachineKind])[] = []): BoardFight {
  const set = machines.map((x): [number, MachineKind] => (typeof x === 'number' ? [x, 'ballista'] : x));
  const d = deal(3, 'last');
  const team = d.team.slice(0, people.length);
  const s = { ...d.s, people: d.s.people.slice(0, people.length), run: { ...d.s.run, kind, heard: 0, bonds: {}, hold: Object.fromEntries(team.map((id, i) => [id, [people[i][1], people[i][2]]])), machines: [] } };
  const f = openBoard(s, board, team, Object.fromEntries(set.map((x, i) => [`m${i}`, x[1]])), true);
  return { ...f, begun: true, at: { ...Object.fromEntries(team.map((id, i) => [id, people[i][0] - 1])), ...Object.fromEntries(set.map((x, i) => [`m${i}`, x[0] - 1])) }, next: { id: next, lane: 0, spots: [] } };
}
const numbers = (list: number[]) => list.map((i) => i + 1).sort((a, b) => a - b);

describe('the boards', () => {
  it('are 19 hexes in rings, and 5 lanes of 4 in rows', () => {
    expect(rings.spots).toHaveLength(19);
    expect(rows.spots).toHaveLength(20);
    const lanes = (b: typeof rings) => Array.from({ length: b.lanes }, (_, l) => b.spots.filter((x) => x.lane === l).length);
    expect(lanes(rings)).toEqual([3, 4, 5, 4, 3]);
    expect(lanes(rows)).toEqual([4, 4, 4, 4, 4]);
    expect(rings.spots.filter((_, i) => isFront(rings, i))).toHaveLength(5);
    expect(rows.spots.filter((_, i) => isFront(rows, i))).toHaveLength(5);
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
  it('leaves out what is too far back', () => {
    const front = planOf(setUp('rows', [[1, 'point', 'cord']]));
    expect([front.harm, front.calm]).toEqual([P.point, P.cord]);
    const back = planOf(setUp('rows', [[2, 'point', 'quill']]));
    expect([back.harm, back.calm, back.count]).toEqual([0, P.quill, 1]);
    // Fight parts can reach from the back too, and silk ones may not.
    const other = planOf(setUp('rows', [[4, 'teeth', 'cord']]));
    expect([other.harm, other.calm]).toEqual([P.teeth * P.teethTimes, 0]);
  });
  it('goes off by the numbers, and an echo repeats what went off just before', () => {
    // 8 and 10 are front hexes of the rings, too far apart for a set.
    expect(planOf(setUp('rings', [[10, 'echo', 'teeth'], [8, 'cord', 'point']])).harm).toBe(P.point * 2 + P.teeth * P.teethTimes);
    // The point is too far back, so the echo repeats the cord.
    expect(planOf(setUp('rows', [[2, 'quill', 'point'], [6, 'echo', 'borer']])).calm).toBe(P.quill * 2 + P.quillAdds);
  });
  it('counts all six neighbors for a pearl', () => {
    const f = setUp('rings', [[1, 'pearl', 'point'], [2, 'bell', 'point'], [5, 'bell', 'point'], [17, 'bell', 'point']]);
    expect(slotsOf(f)[0].silk).toBe(2);
    const lone = setUp('rings', [[1, 'pearl', 'point'], [8, 'cord', 'point']]);
    expect(planOf(lone).calm).toBe(P.pearl + P.cord);
  });
  it('makes a set of three touching parts of one kind, and not across a gap', () => {
    const set = setUp('rows', [[2, 'quill', 'point'], [3, 'amber', 'point'], [4, 'quill', 'point']]);
    expect(planOf(set).slots.map((x) => x.set)).toEqual([true, true, true]);
    expect(planOf(set).calm).toBe(P.quill * FIGHT.setTimes + (P.quill + P.quillAdds) * FIGHT.setTimes * P.amber);
    expect(planOf(setUp('rows', [[2, 'quill', 'point'], [3, 'amber', 'point'], [17, 'quill', 'point']])).slots.some((x) => x.set)).toBe(false);
    // Machines make one too.
    expect(planOf(setUp('rows', [[20, 'cord', 'cord']], 'roar', 'rootstag', [2, 3, 4])).harm).toBe(P.ballista * 3 * FIGHT.setTimes);
  });
  it('counts friends right beside each other', () => {
    const f = setUp('rows', [[2, 'quill', 'point'], [3, 'point', 'point']]);
    const [a, b] = peopleIn(f).sort();
    const friends = { ...f, s: { ...f.s, run: { ...f.s.run, bonds: { [`${a}|${b}`]: RUN.friendAfter } } } };
    expect(planOf(friends).calm).toBe(Math.round(P.quill * FIGHT.friend));
    expect(planOf(move(friends, b, 19)).calm).toBe(P.quill);
  });
  it('does what was shown before it', () => {
    let f = begin(arrange(boardOfDeal(deal(5, 'last'), 'B')));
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

describe('ranges', () => {
  it('mix front only and any hex in both kinds, for parts and machines', () => {
    for (const machine of [false, true]) for (const kind of ['fight', 'silk'] as Way[]) {
      expect(new Set(PIECES.filter((p) => p.machine === machine && p.kind === kind).map((p) => rangeOf(p.id)))).toEqual(new Set(['Front only', 'Any hex']));
    }
    expect(PIECES.filter((p) => p.rows === 1).map((p) => p.id).sort()).toEqual(['borer', 'cord', 'ember', 'gong', 'point', 'ram', 'thread', 'veil', 'wound']);
  });
  it('are a number of rows, and a bare hand needs the front', () => {
    expect([1, 2, ANY].map(rowsText)).toEqual(['Front only', 'First 2 rows', 'Any hex']);
    expect([reaches('point', 0), reaches('point', 1), reaches('teeth', 3), reaches(null, 0), reaches(null, 1)]).toEqual([true, false, true, true, false]);
  });
});

describe('the machines', () => {
  const withOne = (id: MachineKind, spot: number, people: [number, PartId, PartId][] = [[20, 'point', 'point']]) => planOf(setUp('rows', people, 'roar', 'rootstag', [[spot, id]]));
  it('do what they say, and the ram and gong only from the front', () => {
    expect([withOne('ram', 1).harm, withOne('ram', 2).harm]).toEqual([M.ram, 0]);
    expect([withOne('gong', 1).calm, withOne('gong', 2).calm]).toEqual([M.gong, 0]);
    expect([withOne('pot', 4).harm, withOne('pot', 4).poison]).toEqual([M.pot, Math.floor(M.pot / 2)]);
    expect(MACHINE_KINDS).toHaveLength(7);
  });
  it('have a loom help every silk piece that touches it, before or after it', () => {
    // Hex 6 touches 2 and 10. Hex 20 touches neither.
    const people: [number, PartId, PartId][] = [[2, 'quill', 'point'], [10, 'pearl', 'point'], [20, 'pearl', 'point']];
    const bare = planOf(setUp('rows', people));
    const loom = withOne('loom', 6, people);
    const calms = (p: typeof loom) => p.beats.filter((x) => x.calm).map((x) => x.calm);
    expect(calms(bare)).toHaveLength(3);
    // The loom is a silk piece itself, so it counts beside the pearl and makes a set of three.
    expect(calms(loom)).toEqual([(P.quill + M.loom) * FIGHT.setTimes, (P.pearl + P.quillAdds + P.pearlBeside + M.loom) * FIGHT.setTimes, P.pearl + P.quillAdds]);
  });
  it('count as fight or silk, in a set and beside a pearl', () => {
    const f = setUp('rows', [[2, 'quill', 'pearl']], 'roar', 'rootstag', [[3, 'snare'], [6, 'ballista']]);
    expect(planOf(f).slots.map((x) => x.set)).toEqual([true, true, true, false]);
    expect(planOf(f).slots[1].silk).toBe(2);
  });
  it('are doubled by a weakness to their kind or to machines, and only once', () => {
    expect([isWeakTo('ram', 'fight'), isWeakTo('ram', 'machine'), isWeakTo('ram', 'silk'), isWeakTo('snare', 'silk'), isWeakTo('point', 'machine'), isWeakTo('ram', null)]).toEqual([true, true, false, true, false, false]);
    const f = setUp('rows', [[20, 'point', 'point']], 'roar', 'rootstag', [[1, 'ram']]);
    for (const weak of ['fight', 'machine'] as Way[]) expect(runSlots({ ...foeOf(f.s), weak, weakTimes: 2 }, slotsOf(f), 0).harm).toBe(M.ram * 2);
  });
  it('can only be placed up to the most', () => {
    for (const stand of ['last', 'outpost'] as const) {
      let f = boardOfDeal(deal(8, stand), 'C');
      const most = stand === 'last' ? 3 : 2;
      f.machines.forEach((key, i) => (f = drop(f, { key }, { spot: i, side: 0 })));
      expect(placed(f)).toBe(most);
      // Taking one back makes room for another.
      f = drop(drop(f, { key: f.machines[0] }, 'inventory'), { key: f.machines[most] }, { spot: 9, side: 0 });
      expect(f.at[f.machines[most]]).toBe(9);
    }
  });
});

describe('the attacks', () => {
  const lane = (f: BoardFight, n: number): BoardFight => ({ ...f, next: { ...f.next, lane: n } });
  it('hit one lane, the whole front, or everyone', () => {
    const f = setUp('rows', [[1, 'point', 'cord'], [4, 'cord', 'cord'], [5, 'cord', 'cord']], 'stomp');
    expect(numbers(hitBy(f))).toEqual([1, 2, 3, 4]);
    expect(Object.values(lossesOf(f))).toEqual([6, 6, 0]);
    const sweep = { ...f, next: { id: 'sweep' as const, lane: 0, spots: [] } };
    expect(numbers(hitBy(sweep))).toEqual([1, 5, 9, 13, 17]);
    expect(Object.values(lossesOf(sweep))).toEqual([4, 0, 4]);
    expect(Object.values(lossesOf({ ...f, next: { id: 'roar', lane: 0, spots: [] } }))).toEqual([2, 2, 2]);
    expect(hitBy(lane(setUp('rings', [[1, 'cord', 'cord']], 'stomp'), 2))).toHaveLength(5);
  });
  it('miss whoever moved away, and reach farther from a giant with wide blows', () => {
    const f = setUp('rows', [[2, 'cord', 'cord']], 'stomp');
    expect(Object.values(lossesOf(move(f, peopleIn(f)[0], 12)))).toEqual([0]);
    const wide = setUp('rows', [[2, 'cord', 'cord']], 'stomp', 'puffwarden');
    expect(hitBy(wide)).toHaveLength(8);
    expect(hitBy(lane(wide, 4))).toHaveLength(8);
    expect(hitBy({ ...wide, next: { id: 'sweep', lane: 0, spots: [] } })).toHaveLength(10);
  });
  it('are softened by a veil', () => {
    expect(Object.values(lossesOf(setUp('rows', [[1, 'veil', 'cord']], 'stomp')))).toEqual([3]);
  });
  it('lob onto one hex, and half as much on every hex around it', () => {
    const f = { ...setUp('rows', [[6, 'cord', 'cord'], [7, 'cord', 'cord'], [20, 'cord', 'cord']]), next: { id: 'lob' as const, lane: 0, spots: [5] } };
    expect(numbers(hitBy(f))).toEqual([2, 3, 5, 6, 7, 10, 11]);
    expect(Object.values(lossesOf(f))).toEqual([8, 4, 0]);
    expect(Object.values(lossesOf({ ...f, camp: false }))).toEqual([6, 3, 0]);
    expect(doBoardStrike(f).said).toContain('The lob landed on hex 6 and the hexes around it:');
  });
  it('scatter over five hexes, wherever people stand', () => {
    const f = { ...setUp('rings', [[1, 'cord', 'cord'], [2, 'cord', 'cord']]), next: { id: 'scatter' as const, lane: 0, spots: [0, 4, 9, 11, 18] } };
    expect(Object.values(lossesOf(f))).toEqual([4, 0]);
    expect(Object.values(lossesOf({ ...f, camp: false }))).toEqual([3, 0]);
    expect(doBoardStrike(f).said).toContain('hit hexes 1, 5, 10, 12 and 19');
  });
  it('all come once in every five, and aim at someone', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed < 40; seed++) for (const board of ['rings', 'rows'] as const) {
      for (const from of [0, 5]) {
        const five = [0, 1, 2, 3, 4].map((n) => attackAt(seed, from + n, board, [3, 12]));
        expect(new Set(five.map((x) => x.id)).size).toBe(5);
        orders.add(five.map((x) => x.id).join());
        for (const x of five) {
          if (x.id === 'lob') expect([[3], [12]]).toContainEqual(x.spots);
          if (x.id === 'stomp') expect([3, 12].map((i) => BOARDS[board].spots[i].lane)).toContain(x.lane);
          if (x.id === 'scatter') expect([new Set(x.spots).size, x.spots.every((i) => !!BOARDS[board].spots[i])]).toEqual([5, true]);
        }
      }
      // It can be aimed before anyone is placed.
      expect(attackAt(seed, 0, board, []).id).toBe(attackAt(seed, 0, board, [3]).id);
    }
    expect(orders.size).toBeGreaterThan(20);
  });
  it('break the last machine of a giant with long arms, and no other', () => {
    const f = doBoardStrike(setUp('rows', [[1, 'cord', 'cord']], 'roar', 'titan', [3, 8]));
    expect(unitsOf(f).filter(isMachineKey)).toEqual(['m0']);
    expect(planOf(f).harm).toBe(P.ballista);
  });
});

describe('moving', () => {
  it('trades places, and holds machines still once the fight has begun', () => {
    const f = { ...setUp('rows', [[1, 'point', 'cord'], [6, 'cord', 'cord']], 'roar', 'rootstag', [4]), begun: false };
    const [a, b] = peopleIn(f);
    expect(move(f, a, 5).at).toMatchObject({ [a]: 5, [b]: 0 });
    expect(move(f, 'm0', 9).at.m0).toBe(9);
    const later = begin(f);
    expect(move(later, 'm0', 9)).toBe(later);
    expect(move(later, a, 3)).toBe(later);
    expect(move(later, a, 9).at[a]).toBe(9);
  });
});

describe('setting up', () => {
  const open = (seed = 8) => boardOfDeal(deal(seed, 'last'), 'C');
  const parts = (f: BoardFight) => stockOf(f).reduce((n, x) => n + x.n, 0);
  it('starts with an empty board and everything in the inventory', () => {
    const f = open();
    expect(f.at).toEqual({});
    expect(waiting(f, f.team)).toEqual(f.team);
    expect(waiting(f, f.machines)).toEqual(f.machines);
    expect(parts(f)).toBe(f.team.length * 2);
    expect(begin(f)).toBe(f);
  });
  it('places one piece at a time, and takes it back', () => {
    let f = open();
    const [a, b] = f.team;
    const [x, y] = stockOf(f).map((k) => k.id);
    const total = parts(f);
    f = drop(f, { key: a }, { spot: 0, side: 0 });
    // A part needs a person, and someone from the inventory an empty hex.
    expect(drop(f, { part: x }, { spot: 5, side: 0 })).toBe(f);
    expect(drop(f, { key: b }, { spot: 0, side: 0 })).toBe(f);
    f = drop(f, { part: x }, { spot: 0, side: 1 });
    expect(holdOf(f.s, a)).toEqual([null, x]);
    // The full hand gives way to the empty one.
    f = drop(f, { part: y }, { spot: 0, side: 1 });
    expect(holdOf(f.s, a)).toEqual([y, x]);
    expect(parts(f)).toBe(total - 2);
    const none = drop(f, { part: y, from: { who: a, slot: 0 } }, 'inventory');
    expect(holdOf(none.s, a)).toEqual([null, x]);
    f = drop(f, { key: a }, 'inventory');
    expect(f.at).toEqual({});
    expect(parts(f)).toBe(total);
  });
  it('trades parts between two people, and between their own hands', () => {
    let f = setUp('rows', [[1, 'point', 'cord'], [6, 'pearl', 'bell']]);
    const [a, b] = peopleIn(f);
    const part = { part: 'point' as const, from: { who: a, slot: 0 } };
    expect(drop(f, part, { spot: 5, side: 1 })).toBe(f);
    f = { ...f, begun: false };
    const traded = drop(f, part, { spot: 5, side: 1 });
    expect([holdOf(traded.s, a), holdOf(traded.s, b)]).toEqual([['bell', 'cord'], ['pearl', 'point']]);
    expect(holdOf(drop(f, part, { spot: 0, side: 1 }).s, a)).toEqual(['cord', 'point']);
  });
  it('lets only people on the board move once the fight has begun', () => {
    let f = open();
    const [a, b] = f.team;
    f = begin(drop(drop(f, { key: a }, { spot: 0, side: 0 }), { key: f.machines[0] }, { spot: 3, side: 0 }));
    expect(canGrab(f, { key: a })).toBe(true);
    expect(canGrab(f, { key: b })).toBe(false);
    expect(canGrab(f, { key: f.machines[0] })).toBe(false);
    expect(canGrab(f, { part: stockOf(f)[0].id })).toBe(false);
    expect(drop(f, { key: a }, 'inventory')).toBe(f);
  });
  it('says what a move changes for the strike, for others and for the blow', () => {
    const f = setUp('rows', [[1, 'pearl', 'point'], [10, 'quill', 'point']], 'stomp');
    const next = move(f, peopleIn(f)[1], 1);
    const lines = changeText(f, next, peopleIn(f)[1]);
    expect(lines[0]).toBe(`Strike: ${P.pearl + P.quill} → ${P.pearl + P.pearlBeside + P.quill} calm.`);
    expect(lines[1]).toContain(`+${P.pearlBeside} calm`);
    expect(lines[2]).toBe('Stomp: your team loses 6 → 12 health.');
    expect(whyOf(next, peopleIn(next)[0])).toEqual(['Bog pearl has 1 silk piece beside it.']);
    expect(changeText(f, f)).toEqual([]);
  });
  it('can be finished by Suggest, which leaves what was placed', () => {
    for (const way of ['B', 'C'] as const) for (const stand of ['last', 'outpost'] as const) {
      let f = boardOfDeal(deal(8, stand), way);
      const [a] = f.team;
      const { id } = stockOf(f)[0];
      f = drop(drop(f, { key: a }, { spot: 9, side: 0 }), { part: id }, { spot: 9, side: 0 });
      const full = arrange(f);
      expect(full.at[a]).toBe(9);
      expect(holdOf(full.s, a)[0]).toBe(id);
      expect(Object.keys(full.at).filter((k) => !isMachineKey(k)).sort()).toEqual([...f.team].sort());
      expect(placed(full)).toBe(full.room);
      expect(parts(full)).toBe(0);
      expect(new Set(Object.values(full.at)).size).toBe(Object.keys(full.at).length);
      // Nothing is made or lost on the way.
      expect(Object.values(full.s.run.hold).flat().sort()).toEqual(stockOf(boardOfDeal(deal(8, stand), way)).flatMap((x) => Array(x.n).fill(x.id)).sort());
    }
  });
});

describe('the same fight', () => {
  it('has the same giant, people, parts and machines on both boards', () => {
    for (const stand of ['last', 'outpost'] as const) for (let seed = 1; seed < 40; seed++) {
      const d = deal(seed, stand);
      expect(deal(seed, stand)).toEqual(d);
      expect(stand === 'last' ? [5, 6] : [3]).toContain(d.team.length);
      // Enough machines to choose from, all different, with some of each kind.
      const ids = Object.values(d.machines);
      expect([ids.length, new Set(ids).size]).toEqual(stand === 'last' ? [5, 5] : [3, 3]);
      expect(new Set(ids.map((id) => pieceDef(id).kind))).toEqual(new Set(['fight', 'silk']));
      const [x, y] = [boardOfDeal(d, 'B'), boardOfDeal(d, 'C')];
      // The first attack is the same, though it falls on other hexes.
      expect({ ...x, board: 0, next: x.next.id }).toEqual({ ...y, board: 0, next: y.next.id });
      expect(x.s.run.health).toBe(RUN.health);
      expect(stockOf(x).every((p) => !isMachine(p.id))).toBe(true);
      expect(d.team.some((k) => d.team.some((o) => o !== k && isFriends(d.s, k, o)))).toBe(true);
    }
  });
  it('can be played to its end on both boards', () => {
    for (const stand of ['last', 'outpost'] as const) for (const way of ['B', 'C'] as const) {
      let f = boardOfDeal(deal(8, stand), way);
      expect(doBoardStrike(f)).toBe(f);
      f = begin(arrange(f));
      while (!f.over) f = doBoardStrike(f);
      expect(f.made).toBeLessThanOrEqual(5);
    }
  });
  it('is won by harm or by calm', () => {
    const f = setUp('rows', [[1, 'point', 'cord']]);
    expect(doBoardStrike({ ...f, s: { ...f.s, run: { ...f.s.run, health: 5 } } }).over).toEqual({ won: true, how: 'down' });
    expect(doBoardStrike({ ...f, s: { ...f.s, run: { ...f.s.run, calm: RUN.need - 1 } } }).over).toEqual({ won: true, how: 'steered' });
  });
});
