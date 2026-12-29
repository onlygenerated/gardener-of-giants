import { describe, expect, it } from 'vitest';
import { GIANTS } from '../src/econ/data';
import { giantAt, newEcon, type Econ } from '../src/econ/economy';
import { HEART, enter, mapOf } from '../src/econ/inside';
import { isFirstGiant, revealDue, revealed } from '../src/econ/reveal';
import { FIRST_ORDERS, runOn, sendIn } from '../src/econ/squad';
import { revealTalk } from '../src/econ/story';
import { nearOf, worldOf } from '../src/econ/world';
import { START_PEOPLE } from './econCast';

const WORLD = worldOf(1);
const CORPSES = WORLD.places.filter((p) => p.corpse !== undefined).sort((a, b) => a.danger - b.danger);
const near = CORPSES[0];

function at(): Econ {
  const s = { ...newEcon(1), people: START_PEOPLE, explored: new Uint8Array(WORLD.open.length).fill(1) };
  return { ...s, at: near.at, prev: nearOf(near.at).find((n) => n >= 0 && WORLD.open[n] === 1)! };
}

/** The same visit with the heart's creature down. */
function felled(s: Econ): Econ {
  const { now } = s.inside!;
  return { ...s, inside: { ...s.inside!, now: { ...now, corpse: { ...now.corpse, cleared: [...now.corpse.cleared, HEART] } } } };
}

describe('the reveal of a giant', () => {
  it('is due once, when its heart falls', () => {
    const inside = enter(at());
    expect(revealDue(inside)).toBe(false);
    expect(revealDue(felled(inside))).toBe(true);
    expect(revealDue(revealed(felled(inside)))).toBe(false);
  });

  it('is not shown again to a squad that goes back to a heart already down', () => {
    const back = { ...at(), sites: { [near.id]: felled(enter(at())).inside!.now.corpse } };
    expect(revealDue(felled(enter(back)))).toBe(false);
  });

  it('stops a squad on its own that is skipping ahead', () => {
    const s = felled(sendIn(enter(at()), FIRST_ORDERS));
    const r = runOn(s, revealDue);
    expect(r.stop).toBeNull();
    expect(revealDue(r.s)).toBe(true);
    expect(r.s.inside!.acts).toBeLessThanOrEqual(1);
  });

  it('has a whole outline to show for every giant', () => {
    const s = newEcon(1);
    expect(new Set(CORPSES.map((p) => giantAt(s, p)!.id))).toEqual(new Set(GIANTS.map((g) => g.id)));
    for (const p of CORPSES) expect(mapOf(s, p).outline!.size).toBeGreaterThan(500);
  });

  it('gives the first giant the longest talk, and later ones a line or two of their own', () => {
    expect(isFirstGiant(enter(at()))).toBe(true);
    const later = GIANTS.map((g) => revealTalk(g.id, false));
    expect(new Set(later.map((l) => l[0])).size).toBe(GIANTS.length);
    for (const g of GIANTS) {
      expect(revealTalk(g.id, false).length).toBeLessThanOrEqual(2);
      expect(revealTalk(g.id, true).length).toBeGreaterThan(revealTalk(g.id, false).length);
    }
  });
});
