import { describe, expect, it } from 'vitest';
import { D, ITEMS, MARK, MOMENTS, SIDES, SILK, SQUAD, doStrike, newFight, planOf, put, ready, rollOf, satchelOf, silkLeft, strikeOf, whyNot, type AttackId, type Fight, type ItemId, type Roll, type Sign } from './rules';

const plain: Sign[] = Array(SIDES).fill('none');
const row = <T,>(...x: (T | null)[]): (T | null)[] => [...x, ...Array(SIDES - x.length).fill(null)];
const [ANA, BO, CY, DOT, ELI] = [0, 1, 2, 3, 4];
/** Bo first, so that Ana's strength is only in what tests it. */
const LINE = [BO, CY, DOT, ELI, ANA];
const stand = (...ids: (ItemId | null)[]): Fight['at'] => Array.from({ length: SIDES }, (_, i) => (i < LINE.length ? { who: LINE[i], item: ids[i] ?? null } : null));

const ALL = ITEMS.filter((x) => x.id !== SILK).map((x) => x.id);
const fight = (attacks: (AttackId | null)[], more: Partial<Fight> = {}, signs = plain, id: Roll['id'] = 'rears'): Fight => ({ ...newFight(1), satchel: ALL, roll: { id, signs, attacks: row(...attacks) }, ...more });
const harm = (ids: (ItemId | null)[], signs = plain, more: Partial<Fight> = {}, id: Roll['id'] = 'rears') => strikeOf(fight([], { at: stand(...ids), ...more }, signs, id)).harm;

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
  const hide: Sign[] = Array(SIDES).fill('hide');
  it('counts signs', () => {
    expect(harm(['ember'])).toBe(D.ember);
    expect(harm(['ember'], ['belly', ...plain.slice(1)])).toBe(D.ember * 3);
    expect(harm(['ember'], hide)).toBe(D.ember / 2);
    expect(harm(['point'], hide)).toBe(D.point);
    expect(harm(['ember', 'borer', 'ember'], hide)).toBe(D.ember / 2 + D.borer + D.ember);
  });
  it('gives each item its own rule', () => {
    expect(harm(['quill', 'point', 'ember'])).toBe(D.quill + D.point + D.ember + 2 * D.quillAdds);
    expect(harm(['bell', 'bell'])).toBe(D.bellFirst + D.bell);
    expect(harm(['pearl'], plain, { kept: 3 })).toBe(D.pearl + 3 * D.pearlEach);
    expect(harm(['wound'], plain, { squad: [3, 2, 3, 2, 3] })).toBe(3 * D.woundEach);
    expect(harm(['rot'], plain, { health: 300 })).toBe(300 / D.rotPer);
    expect(strikeOf(fight(['foot'], { at: stand('spore', 'spore') })).harm).toBe(D.sporeRisk + D.spore);
  });
  it('makes the pearl grow only while it is ready and not used', () => {
    let f = doStrike(fight([], { at: stand('point') }));
    expect(f.kept).toBe(1);
    f = doStrike({ ...f, at: stand('pearl'), roll: fight([]).roll });
    expect([f.kept, f.rest.pearl]).toEqual([0, D.restSmall]);
    for (let i = 0; i < D.restSmall; i++) f = doStrike({ ...f, roll: fight([]).roll });
    expect([f.kept, f.rest.pearl]).toEqual([0, 0]);
  });
  it('runs the other way when it swings round, still from the head', () => {
    expect(harm([null, 'amber', 'ember'], plain, {}, 'swings')).toBe(D.ember);
    expect(harm([null, 'ember', 'amber'], plain, {}, 'swings')).toBe(D.ember * 1.5);
    expect(strikeOf(fight([], { at: stand('point', 'ember', 'pearl') }, plain, 'swings')).beats.map((b) => b.side)).toEqual([0, 2, 1]);
  });
  it('goes clockwise, so the order matters', () => {
    expect(harm(['amber', 'ember'])).toBe(D.ember * 1.5);
    expect(harm(['ember', 'amber'])).toBe(D.ember);
    expect(harm(['amber', null, null, 'ember'])).toBe(D.ember * 1.5);
    expect(harm(['drum', SILK, 'teeth'])).toBe(D.teethEach * 2);
  });
  it('echoes the item before it from the echo side, but not silk', () => {
    expect(harm(['ember', 'echo'], ['none', 'belly', ...plain.slice(2)])).toBe(D.ember * 4);
    expect(harm(['echo', 'ember'])).toBe(D.ember);
    expect(harm(['amber', 'echo', 'ember'])).toBe(D.ember * 1.5);
    const f = fight(['foot', 'foot'], { at: stand(SILK, 'echo') });
    expect(planOf(f).wounds).toEqual([0, 0, 1, 0, 0]);
    expect(doStrike(f).silk).toBe(D.silk - 1);
  });
});

describe('attacks', () => {
  it('a foot takes health from its own side, and a tail stuns the sides next to it too, round the ring', () => {
    expect(planOf(fight([null, 'foot'], { at: stand() }))).toMatchObject({ wounds: [0, 0, 1, 0, 0], stuns: Array(5).fill(false) });
    const p = planOf(fight(['tail'], { at: stand() }));
    expect(p.wounds).toEqual([0, 0, 0, 0, 0]);
    expect(p.stuns).toEqual([false, true, true, false, false]);
    expect(planOf(fight([null, null, null, 'tail'], { at: stand() })).stuns).toEqual([true, false, false, false, true]);
  });
  it('silk stops the attack on its own side only, and is used up', () => {
    const f = fight(['tail', 'foot'], { at: stand(SILK) });
    expect(planOf(f)).toMatchObject({ wounds: [0, 0, 1, 0, 0], stuns: Array(5).fill(false) });
    expect(doStrike(f).silk).toBe(D.silk - 1);
  });
  it('an attack on an empty side costs another building, but a tail beside it does not', () => {
    const at = stand();
    expect(doStrike(fight([null, null, null, null, null, 'foot'], { at })).buildings).toBe(D.buildings - 2);
    expect(doStrike(fight(['tail'], { at })).buildings).toBe(D.buildings - 1);
  });
  it('spores make the item used there rest longer, even after a drum', () => {
    const f = doStrike(fight(['spores', null, 'spores'], { at: stand('point', 'drum', 'ember') }));
    expect([f.rest.point, f.rest.drum, f.rest.ember]).toEqual([D.restSmall + D.spores, D.restSmall, D.spores]);
    expect(f.squad).toEqual(SQUAD.map((x) => x.health));
  });
  it('a veil keeps its holder and both sides from harm and stuns, and a thread heals before the attacks', () => {
    const f = fight(['foot', null, 'foot', 'tail'], { at: stand(null, 'veil') });
    expect(planOf(f)).toMatchObject({ wounds: [0, 0, 0, 0, 0], stuns: [true, false, false, false, true] });
    const hurt = fight([null, 'foot'], { at: stand('thread', 'thread'), squad: [3, 2, 1, 3, 3] });
    expect(doStrike(hurt).squad).toEqual([3, 3, 1, 3, 3]);
    expect(doStrike({ ...hurt, squad: [3, 4, 3, 3, 3] }).squad).toEqual([3, 4, 2, 3, 3]);
  });
  it('a stunned person cannot be moved or swapped for one turn, but can use an item', () => {
    let f = doStrike(fight(['tail'], { at: stand() }));
    expect(f.stunned[BO]).toBe(true);
    expect(put(f, { who: BO }, 5)).toBe(f);
    expect(put(f, { who: ELI }, 0)).toBe(f);
    expect(whyNot(f, { who: ELI }, 0)).toContain('Bo is stunned');
    expect(put(f, { item: 'point' }, 0).at[0]).toEqual({ who: BO, item: 'point' });
    f = doStrike({ ...f, roll: fight([]).roll });
    expect(put(f, { who: BO }, 5).at[5]!.who).toBe(BO);
  });
  it('someone without health is out, and leaves their side empty', () => {
    const squad = [3, 1, 3, 3, 3];
    const f = doStrike(fight(['foot'], { at: stand('point'), squad }));
    expect([f.at[0], f.squad[BO]]).toEqual([null, 0]);
    expect(doStrike(fight(['foot', 'foot', 'foot', 'foot', 'foot'], { at: stand(), squad: [1, 1, 1, 1, 1] })).over).toBe('lost');
  });
});

describe('strengths', () => {
  const one = (who: number, item: ItemId): Fight['at'] => row({ who, item });
  it('Ana does more harm with big items, and Bo has more health', () => {
    expect(strikeOf(fight([], { at: one(ANA, 'ember') })).harm).toBe(D.ember * D.ana);
    expect(strikeOf(fight([], { at: one(ANA, 'point') })).harm).toBe(D.point);
    expect(newFight(1).squad[BO]).toBe(4);
  });
  it('Cy gets one silk back, only from an attack that it stopped', () => {
    const go = (f: Fight, attack: AttackId | null) => doStrike({ ...f, at: one(CY, SILK), roll: fight([attack]).roll });
    const wasted = go(newFight(1), null);
    expect(wasted.silk).toBe(D.silk - 1);
    const back = go(wasted, 'foot');
    expect([back.silk, go(back, 'foot').silk]).toEqual([D.silk - 1, D.silk - 2]);
  });
  it('Dot is never stunned, and small items do not rest for Eli', () => {
    expect(doStrike(fight(['tail'], { at: one(DOT, 'point') })).stunned[DOT]).toBe(false);
    expect(doStrike(fight([], { at: one(ELI, 'point') })).rest.point).toBe(0);
    expect(doStrike(fight([], { at: one(ELI, 'ember') })).rest.ember).toBe(D.restBig);
  });
});

describe('the end', () => {
  const reins: Sign[] = ['reins', 'none', 'reins', 'belly', 'none', 'hide'];
  it('silk on both reins captures, one is not enough, and killing it comes first', () => {
    const low = { health: MARK() - 1 };
    const f = (at: Fight['at'], more = {}) => fight(['tail'], { ...low, at, ...more }, reins, 'leans');
    expect(planOf(f(stand(SILK, null, SILK)))).toMatchObject({ over: 'captured', falls: 0 });
    expect(planOf(f(stand(SILK, SILK))).over).toBeNull();
    expect(planOf(f(stand(SILK, null, SILK, 'ember'), { health: D.ember * 3 })).over).toBe('killed');
    expect(doStrike(f(stand(SILK, null, SILK)))).toMatchObject({ over: 'captured', buildings: D.buildings, silk: D.silk - 2 });
  });
  it('is lost with the last building, and a win costs none', () => {
    let f = newFight(3);
    while (!f.over) f = doStrike({ ...f, roll: fight([]).roll });
    expect(f).toMatchObject({ over: 'lost', turn: D.buildings, buildings: 0 });
    expect(doStrike(fight([], { health: 3, at: stand('point') }))).toMatchObject({ over: 'killed', health: 0, buildings: D.buildings });
  });
});

describe('the satchel', () => {
  it('has a mix of its own in each fight, and nothing else can be used', () => {
    const mixes = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const mine = satchelOf(seed);
      expect(new Set(mine).size).toBe(D.satchel);
      mixes.add(mine.join());
      const f = newFight(seed);
      const not = ALL.find((id) => !mine.includes(id))!;
      expect(ready(f)).toEqual([...mine, SILK]);
      expect(put(f, { item: not }, f.at.findIndex(Boolean))).toBe(f);
    }
    expect(mixes.size).toBeGreaterThan(20);
  });
});

describe('moving people and items', () => {
  it('starts with everyone standing on a side, not always the same', () => {
    const lines = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const who = newFight(seed).at.map((x) => x?.who ?? -1);
      expect([...who].sort()).toEqual([-1, 0, 1, 2, 3, 4]);
      lines.add(who.join());
    }
    expect(lines.size).toBeGreaterThan(20);
  });
  it('swaps people with what they hold, and never takes one off', () => {
    let f: Fight = put({ ...newFight(1), satchel: ALL, at: stand() }, { item: 'ember' }, 0);
    f = put(f, { who: BO }, 2);
    expect([f.at[0], f.at[2]]).toEqual([{ who: DOT, item: null }, { who: BO, item: 'ember' }]);
    f = put(f, { who: BO }, 5);
    expect([f.at[2], f.at[5]]).toEqual([null, { who: BO, item: 'ember' }]);
    expect(put(f, { who: BO }, null)).toBe(f);
    expect(doStrike({ ...f, roll: fight([]).roll }).at.map((x) => x?.who)).toEqual(f.at.map((x) => x?.who));
  });
  it('gives, swaps and takes back items, but not to an empty side', () => {
    let f: Fight = put(put({ ...newFight(1), satchel: ALL, at: stand() }, { item: 'ember' }, 0), { item: 'point' }, 1);
    f = put(f, { item: 'ember' }, 1);
    expect([f.at[0]!.item, f.at[1]!.item]).toEqual(['point', 'ember']);
    expect(put(f, { item: 'ember' }, 5)).toBe(f);
    expect(ready(put(f, { item: 'ember' }, null))).toContain('ember');
    expect(put({ ...f, rest: { ...f.rest, drum: 1 } }, { item: 'drum' }, 0)).toMatchObject({ at: f.at });
  });
  it('tells pieces of silk apart, and runs out of them', () => {
    let f: Fight = { ...newFight(1), at: stand(), silk: 2 };
    f = put(put(f, { item: SILK }, 0), { item: SILK }, 1);
    expect(ready(f)).not.toContain(SILK);
    expect(put(f, { item: SILK }, 2)).toBe(f);
    f = put(f, { item: SILK, from: 1 }, 3);
    expect(f.at.map((x) => x?.item ?? null)).toEqual([SILK, null, null, SILK, null, null]);
    expect(silkLeft(put(f, { item: SILK, from: 0 }, null))).toBe(1);
  });
});
