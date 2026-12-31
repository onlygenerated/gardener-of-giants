import { describe, expect, it } from 'vitest';
import { D, ITEMS, MOMENTS, SIDES, doStrike, newFight, planOf, put, ready, rollOf, strikeOf, waiting, type Fight, type ItemId, type Sign } from './rules';

const plain: Sign[] = Array(SIDES).fill('none');
const row = (...ids: (ItemId | null)[]) => [...ids, ...Array(SIDES - ids.length).fill(null)] as (ItemId | null)[];
const pull = (ids: (ItemId | null)[], signs = plain) => strikeOf(ids, signs).pull;
/** A fight whose signs this turn have what `want` asks for. */
const find = (want: (signs: Sign[]) => boolean): Fight => {
  for (let seed = 1; ; seed++) if (want(rollOf(seed, 0).signs)) return newFight(seed);
};

describe('the roll', () => {
  it('never comes twice in a row, always has its own signs, and lands on other sides each time', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (let t = 0; t < 12; t++) {
        const [a, b] = [rollOf(seed, t), rollOf(seed, t + 1)];
        expect(a.id).not.toBe(b.id);
        expect([...a.signs].sort()).toEqual([...MOMENTS[a.id].signs].sort());
        expect(a.signs.filter((x, i) => x === b.signs[i]).length).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('a strike', () => {
  it('counts signs', () => {
    expect(pull(row('ember'))).toBe(-D.big);
    expect(pull(row('ember'), ['belly', ...plain.slice(1)])).toBe(-D.big * 3);
    expect(pull(row('ember'), ['hide', ...plain.slice(1)])).toBe(-D.big / 2);
    expect(pull(row('ember'), ['ear', ...plain.slice(1)])).toBe(-D.big);
    expect(pull(row('cord'), ['reins', ...plain.slice(1)])).toBe(D.big * 3);
    expect(pull(row('cord'), ['ear', ...plain.slice(1)])).toBe(D.big * 2);
    expect(pull(row('cord', 'bell'), ['none', 'reins', ...plain.slice(2)])).toBe(D.big + D.each);
  });
  it('goes clockwise, so the order matters', () => {
    expect(pull(row('amber', 'ember'))).toBe(-D.big * 1.5);
    expect(pull(row('ember', 'amber'))).toBe(-D.big);
    expect(pull(row('amber', null, null, 'ember'))).toBe(-D.big * 1.5);
    expect(pull(row('teeth', 'ember'))).toBe(-D.big);
    expect(pull(row('drum', 'veil', 'teeth'))).toBe(-D.each * 2);
  });
  it('lets followers take the way of what is before or after them, past helpers', () => {
    expect(pull(row('ember', 'veil', 'quill'))).toBe(-D.big - D.small);
    expect(pull(row('quill', 'ember'))).toBe(-D.big);
    expect(pull(row('pearl', 'veil', 'cord'))).toBe(D.small + D.big);
    expect(pull(row('cord', 'pearl'))).toBe(D.big);
    expect(pull(row('pearl', 'quill'))).toBe(0);
  });
  it('echoes the item before it from the echo side', () => {
    expect(pull(row('ember', 'echo'), ['none', 'belly', ...plain.slice(2)])).toBe(-D.big * 4);
    expect(pull(row('echo', 'ember'))).toBe(-D.big);
    expect(pull(row('amber', 'echo', 'ember'))).toBe(-D.big * 1.5);
    expect(pull(row('ember', 'quill', 'echo'))).toBe(-D.big - D.small * 2);
  });
});

describe('a turn', () => {
  it('rests small items 1 turn and big ones 2, but not the one after a drum', () => {
    let f = newFight(1);
    f = { ...f, at: row('drum', 'ember', 'point', 'cord').map((item, who) => (item ? { who, item } : null)) };
    f = doStrike(f);
    expect([f.rest.drum, f.rest.ember, f.rest.point, f.rest.cord]).toEqual([1, 0, 1, 2]);
    f = doStrike(f);
    expect([f.rest.point, f.rest.cord]).toEqual([0, 1]);
    expect(doStrike(f).rest.cord).toBe(0);
    expect(f.buildings).toBe(D.buildings - 2);
  });
  it('hits only who stands under a foot, unless there is a veil or the strike wins', () => {
    const f = find((s) => s[0] === 'foot' && s[1] !== 'foot');
    const stood = { ...f, at: row('point', 'thread').map((item, who) => (item ? { who, item } : null)) };
    expect(planOf(stood).hit).toEqual([0]);
    const after = doStrike(stood);
    expect(waiting(after)).toEqual([1, 2, 3, 4]);
    expect(waiting(doStrike(after))).toEqual([1, 2, 3, 4]);
    expect(waiting(doStrike(doStrike(after)))).toEqual([0, 1, 2, 3, 4]);
    expect(planOf({ ...stood, at: row('point', 'veil').map((item, who) => (item ? { who, item } : null)) }).hit).toEqual([]);
    expect(planOf({ ...stood, at: [stood.at[0], null, null, null, null, null], bar: 2 - D.bar })).toMatchObject({ over: 'down', hit: [] });
  });
  it('is lost with the last building, and a win costs none', () => {
    let f = newFight(3);
    while (!f.over) f = doStrike(f);
    expect(f).toMatchObject({ over: 'lost', turn: D.buildings, buildings: 0 });
    const won = doStrike({ ...newFight(3), bar: D.bar - 1, at: row('cord').map((item, who) => (item ? { who, item } : null)) });
    expect(won).toMatchObject({ over: 'control', buildings: D.buildings, bar: D.bar });
  });
});

describe('putting things down', () => {
  it('sends the next free person with an item, and swaps, moves and takes back', () => {
    let f = put(newFight(1), { item: 'ember' }, 2);
    expect(f.at[2]).toEqual({ who: 0, item: 'ember' });
    f = put(f, { item: 'cord' }, 4);
    f = put(f, { item: 'ember' }, 4);
    expect([f.at[2]!.item, f.at[4]!.item]).toEqual(['cord', 'ember']);
    f = put(f, { who: 1 }, 0);
    expect([f.at[0], f.at[4]]).toEqual([{ who: 1, item: 'ember' }, null]);
    f = put(f, { item: 'ember' }, null);
    expect(f.at[0]).toEqual({ who: 1, item: null });
    expect(ready(f)).toContain('ember');
    expect(put(f, { who: 1 }, null).at[0]).toBeNull();
  });
  it('never uses more people or items than there are', () => {
    let f = newFight(1);
    ITEMS.slice(0, 5).forEach((x, i) => (f = put(f, { item: x.id }, i)));
    expect(waiting(f)).toEqual([]);
    expect(put(f, { item: 'veil' }, 5)).toBe(f);
    expect(put({ ...f, rest: { ...f.rest, veil: 1 } }, { item: 'veil' }, 0)).toMatchObject({ at: f.at });
    expect(put(f, { item: 'veil' }, 0).at[0]!.item).toBe('veil');
  });
});
