import { describe, expect, it } from 'vitest';
import { ATTACKS, D, ITEMS, MARK, MOMENTS, SIDES, SILK, doStrike, newFight, planOf, put, ready, rollOf, silkLeft, strikeOf, waiting, type AttackId, type Fight, type ItemId, type Roll, type Sign } from './rules';

const plain: Sign[] = Array(SIDES).fill('none');
const row = <T,>(...x: (T | null)[]): (T | null)[] => [...x, ...Array(SIDES - x.length).fill(null)];
const harm = (ids: (ItemId | null)[], signs = plain) => strikeOf(row(...ids), signs).harm;
const stand = (...ids: (ItemId | null)[]) => row(...ids).map((item, who) => (item ? { who, item } : null));
const fight = (attacks: (AttackId | null)[], more: Partial<Fight> = {}, signs = plain, id: Roll['id'] = 'rears'): Fight => ({ ...newFight(1), roll: { id, signs, attacks: row(...attacks) }, ...more });

describe('the roll', () => {
  it('never comes twice in a row, has its own signs and attacks, and moves its bellies', () => {
    for (let seed = 1; seed <= 60; seed++) {
      let a = rollOf(seed, 0, false);
      for (let t = 1; t < 12; t++) {
        const b = rollOf(seed, t, t > 6, a);
        expect(b.id).not.toBe(a.id);
        expect([...b.signs].sort()).toEqual([...MOMENTS[b.id].signs].sort());
        expect(b.attacks.filter(Boolean).sort()).toEqual([...MOMENTS[b.id].attacks].sort());
        expect(b.signs.some((x, i) => x === 'belly' && a.signs[i] === 'belly')).toBe(false);
        a = b;
      }
    }
  });
  it('has the rider lean out only below the mark, about 1 turn in 3 or 4', () => {
    let out = 0;
    for (let seed = 1; seed <= 200; seed++) {
      let [a, b] = [rollOf(seed, 0, false), rollOf(seed, 0, true)];
      for (let t = 1; t <= 10; t++) {
        a = rollOf(seed, t, false, a);
        b = rollOf(seed, t, true, b);
        expect(a.id).not.toBe('leans');
        if (b.id === 'leans') out++;
      }
    }
    expect(out / 2000).toBeGreaterThan(0.2);
    expect(out / 2000).toBeLessThan(0.36);
  });
});

describe('harm', () => {
  it('counts signs', () => {
    expect(harm(['ember'])).toBe(D.big);
    expect(harm(['ember'], ['belly', ...plain.slice(1)])).toBe(D.big * 3);
    expect(harm(['ember'], ['hide', ...plain.slice(1)])).toBe(D.big / 2);
    expect(harm(['point', 'quill', 'pearl', SILK])).toBe(D.small * 3);
  });
  it('goes clockwise, so the order matters', () => {
    expect(harm(['amber', 'ember'])).toBe(D.big * 1.5);
    expect(harm(['ember', 'amber'])).toBe(D.big);
    expect(harm(['amber', null, null, 'ember'])).toBe(D.big * 1.5);
    expect(harm(['drum', SILK, 'teeth'])).toBe(D.each * 2);
  });
  it('echoes the item before it from the echo side, but not silk', () => {
    expect(harm(['ember', 'echo'], ['none', 'belly', ...plain.slice(2)])).toBe(D.big * 4);
    expect(harm(['echo', 'ember'])).toBe(D.big);
    expect(harm(['amber', 'echo', 'ember'])).toBe(D.big * 1.5);
    const f = fight(['foot', 'foot'], { at: stand(SILK, 'echo') });
    expect(planOf(f).hit).toEqual([1]);
    expect(doStrike(f).silk).toBe(D.silk - 1);
  });
});

describe('attacks', () => {
  it('a foot hits its own side, a tail the sides next to it too, round the ring', () => {
    expect(planOf(fight([null, 'foot'], { at: stand('ember', 'point', 'quill') })).hit).toEqual([1]);
    expect(planOf(fight([null, 'tail'], { at: stand('ember', 'point', 'quill', 'pearl') })).hit).toEqual([0, 1, 2]);
    expect(planOf(fight(['tail'], { at: [...stand('ember').slice(0, 5), { who: 4, item: 'point' }] })).hit).toEqual([0, 4]);
  });
  it('silk stops the attack on its own side only, and is used up', () => {
    const f = fight([null, 'tail', 'foot'], { at: stand('ember', SILK, 'quill') });
    expect(planOf(f).hit).toEqual([2]);
    const after = doStrike(f);
    expect([after.silk, silkLeft(after)]).toEqual([D.silk - 1, D.silk - 1]);
    expect(waiting(after)).toEqual([0, 1, 3, 4]);
    let g = after;
    for (let t = 0; t < D.hurt; t++) g = doStrike({ ...g, roll: fight([]).roll });
    expect(waiting(g)).toEqual([0, 1, 2, 3, 4]);
  });
  it('spores make the item used there rest longer, even after a drum', () => {
    const f = doStrike(fight(['spores', null, 'spores', 'spores'], { at: stand('point', 'drum', 'ember', 'teeth') }));
    expect(ATTACKS.spores.hits).toBe(false);
    expect([f.rest.point, f.rest.drum, f.rest.ember, f.rest.teeth]).toEqual([D.restSmall + D.spores, D.restSmall, D.spores, D.restBig + D.spores]);
    expect(f.hurt).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('the end', () => {
  const reins: Sign[] = ['reins', 'none', 'reins', 'belly', 'none', 'hide'];
  it('silk on both reins captures, one is not enough, and killing it comes first', () => {
    const low = { health: MARK() - 1 };
    const f = (at: Fight['at'], more = {}) => fight(['tail'], { ...low, at, ...more }, reins, 'leans');
    expect(planOf(f(stand(SILK, null, SILK)))).toMatchObject({ over: 'captured', hit: [] });
    expect(planOf(f(stand(SILK, SILK))).over).toBeNull();
    expect(planOf(f(stand(SILK, null, SILK, 'ember'), { health: D.big * 3 })).over).toBe('killed');
    expect(doStrike(f(stand(SILK, null, SILK)))).toMatchObject({ over: 'captured', buildings: D.buildings, silk: D.silk - 2 });
  });
  it('is lost with the last building, and a win costs none', () => {
    let f = newFight(3);
    while (!f.over) f = doStrike(f);
    expect(f).toMatchObject({ over: 'lost', turn: D.buildings, buildings: 0 });
    expect(doStrike(fight([], { health: 3, at: stand('point') }))).toMatchObject({ over: 'killed', health: 0, buildings: D.buildings });
  });
});

describe('putting things down', () => {
  it('sends the next free person with an item, and swaps, moves and takes back', () => {
    let f = put(newFight(1), { item: 'ember' }, 2);
    expect(f.at[2]).toEqual({ who: 0, item: 'ember' });
    f = put(put(f, { item: 'point' }, 4), { item: 'ember' }, 4);
    expect([f.at[2]!.item, f.at[4]!.item]).toEqual(['point', 'ember']);
    f = put(f, { who: 1 }, 0);
    expect([f.at[0], f.at[4]]).toEqual([{ who: 1, item: 'ember' }, null]);
    f = put(f, { item: 'ember' }, null);
    expect(f.at[0]).toEqual({ who: 1, item: null });
    expect(ready(f)).toContain('ember');
  });
  it('never uses more people or items than there are', () => {
    let f = newFight(1);
    ITEMS.slice(0, 5).forEach((x, i) => (f = put(f, { item: x.id }, i)));
    expect(put(f, { item: 'drum' }, 5)).toBe(f);
    expect(put({ ...f, rest: { ...f.rest, drum: 1 } }, { item: 'drum' }, 0)).toMatchObject({ at: f.at });
  });
  it('tells pieces of silk apart, and runs out of them', () => {
    let f: Fight = { ...newFight(1), silk: 2 };
    f = put(put(f, { item: SILK }, 0), { item: SILK }, 1);
    expect(ready(f)).not.toContain(SILK);
    expect(put(f, { item: SILK }, 2)).toBe(f);
    f = put(f, { item: SILK, from: 1 }, 3);
    expect(f.at.map((x) => x?.item ?? null)).toEqual([SILK, null, null, SILK, null, null]);
    expect(silkLeft(put(f, { item: SILK, from: 0 }, null))).toBe(1);
  });
});
