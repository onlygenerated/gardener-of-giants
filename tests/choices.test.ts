import { describe, expect, it } from 'vitest';
import { newEcon, isCleared, strengthOf } from '../src/econ/economy';
import { worldOf } from '../src/econ/world';
import { LUCKS, tryChoice, type End, type Tried } from './choices/choices';
import { drawHere, visitsLike } from './choices/odds';
import { fightHere, remember, standing } from './choices/visit';
import { judge } from './choices/verdict';
import { at } from './econAt';

const end = (won: boolean): End => ({ won, fell: 0, kept: 10, camp: false, spare: 0, tries: 0, took: 0 });
/** A choice between two options on 40 maps, by the share of its luck that each wins on a map. */
const made = (share: (map: number) => [number, number]): Tried[] =>
  Array.from({ length: 40 }, (_, seed) => ({ seed, care: 'careful', choice: 'where', facts: { side: seed % 2 ? 'odd' : 'even', noise: seed % 7 }, ends: share(seed).map((n) => Array.from({ length: LUCKS }, (_, i) => end(i / LUCKS < n))) }));

describe('the odds of a visit', () => {
  const p = worldOf(2).places.find((x) => x.spot && !x.danger)!;
  const s = at(2, p);

  it('come from visits like it, and are drawn the same way twice', () => {
    const like = visitsLike(standing(s, p));
    expect(like.length).toBeGreaterThanOrEqual(40);
    expect(new Set(like.map((v) => v.kind))).toEqual(new Set(['near']));
    expect(drawHere(s)).toEqual(drawHere(s));
  });
  it('clear a place, or cost something, as the real visit does', () => {
    expect(isCleared(drawHere(s), p)).toBe(true);
    const real = fightHere(s);
    expect([real.visit.won, isCleared(real.s, p), real.visit.over]).toEqual([true, true, strengthOf(s)]);
    // The hardest giant there is, for two people with nothing: some of the time it goes wrong.
    const giant = worldOf(2).places.filter((x) => x.corpse !== undefined).at(-1)!;
    const out = Array.from({ length: 30 }, (_, luck) => drawHere(remember(at(2, giant, { people: newEcon(2).people }), { luck })));
    expect(out.some((x) => x.fallen.length > 0)).toBe(true);
    for (const x of out) expect(x.inside).toBeNull();
  });
});

describe('the verdict on a choice', () => {
  it('is Real when the best option changes by map, and says what tips it', () => {
    const v = judge('where', made((m) => (m % 2 ? [0.9, 0.2] : [0.2, 0.9])));
    expect(v.label).toBe('Real');
    expect(v.tips[0].fact).toBe('side');
    expect(v.tips[0].groups.map((g) => g.pick)).toEqual(['camp', 'outpost']);
  });
  it('is One right answer when the same one nearly always wins', () => {
    expect(judge('where', made((m) => (m % 10 ? [0.9, 0.3] : [0.3, 0.9])))).toMatchObject({ label: 'One right answer', best: 'outpost' });
  });
  it('is No difference when it does not matter', () => {
    expect(judge('where', made(() => [0.6, 0.6])).label).toBe('No difference');
  });
});

it('tries a choice the same way twice', () => {
  const once = tryChoice(3, 'careless', 'order');
  expect(once.ends).toHaveLength(3);
  expect(tryChoice(3, 'careless', 'order')).toEqual(once);
}, 60_000);
