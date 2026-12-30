import { describe, expect, it } from 'vitest';
import { hexDistance, hexKey } from '../../hex/hex';
import * as C from './country';
import * as L from './living';

describe('the far country', () => {
  it('is the same land from the same seed, with a way to every place', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = C.newCountry(seed);
      expect(C.newCountry(seed)).toEqual(s);
      for (const p of s.spots) expect(C.wayTo(C.CAMP, p.hex, new Set(s.blocked))).not.toBeNull();
    }
  });
  it('does in a round what the buttons said', () => {
    let s = C.newCountry(3);
    const place = s.spots.find((p) => p.land === 0 && p.kind === 'orchard')!;
    s = C.enter({ ...s, squad: place.hex });
    const said = C.forecast(s, 'strike', 0);
    const next = C.act(s, 'strike', 0);
    expect(next.fight!.foes.map((f, i) => s.fight!.foes[i]!.hp - f.hp)).toEqual(said.dealt);
    const lost = C.squadOf(s).reduce((n, p) => n + p.hp, 0) - C.squadOf(next).reduce((n, p) => n + p.hp, 0);
    expect(lost).toBe(said.taken.reduce((n, t) => n + t.n, 0));
  });
  it('keeps time when raiders reach a camp with nobody in the squad', () => {
    const s = C.newCountry(4);
    s.people.forEach((p) => (p.at = 'camp'));
    s.raids.push({ id: 99, hex: C.CAMP, foe: 'lynx', pack: ['lynx'], strength: 50, to: -1, path: [C.CAMP], wait: 0 });
    let n = s;
    for (let i = 0; i < C.RULES.stepsADay; i++) n = C.wait(n);
    expect([n.day, n.step, n.raids.length]).toEqual([2, 0, 0]);
  });
  it('sends raids that take an unguarded place and break on a guarded one', () => {
    const run = (walls: number) => {
      let s = C.newCountry(4);
      const place = s.spots.find((p) => p.land === 0 && p.kind === 'orchard')!;
      Object.assign(place, { state: 'held', walls });
      const path = C.wayTo(s.spots.find((p) => p.kind === 'den')!.hex, place.hex, new Set(s.blocked))!;
      s.raids.push({ id: 99, hex: path[0]!, foe: 'boar', pack: ['boar'], strength: 5, to: place.id, path, wait: 0 });
      s.people.forEach((p) => (p.at = 'camp'));
      while (s.raids.some((r) => r.id === 99)) s = C.wait(s);
      return s.spots[place.id]!;
    };
    expect(run(0).kind).toBe('den');
    expect(run(2).state).toBe('held');
  });
  it('grows from a place raiders took, chokes what it reaches, and clears when the place is won back', () => {
    let s = C.newCountry(4);
    const nest = s.spots.find((p) => p.land === 0 && p.kind === 'thicket')!;
    Object.assign(nest, { kind: 'den', nest: true, awake: false });
    for (let i = 0; i < 5 * C.RULES.stepsADay; i++) s = C.wait(s);
    const grown = Object.keys(s.growth);
    expect(grown.length).toBeGreaterThan(1);
    const held = structuredClone(s);
    const place = held.spots.find((p) => p.kind === 'orchard')!;
    place.state = 'held';
    held.growth = {};
    const before = C.income(held).food;
    held.growth[hexKey(C.HEXES.find((h) => hexDistance(h, place.hex) === 1)!)] = nest.id;
    expect(C.income(held).food).toBeLessThan(before);
    let f = C.enter({ ...s, squad: nest.hex, raids: [] });
    f = C.finish({ ...f, fight: { ...f.fight!, over: 'won' } });
    expect(Object.values(f.growth)).not.toContain(nest.id);
  });
});

describe('the living land', () => {
  it('grows on its marks, and not where a squad guards', () => {
    const s = L.newLiving(5);
    const open = L.LAND.find((h) => L.level(s, h) === 0 && !L.siteAt(s, h) && !L.heartAt(s, h) && !s.rocks.includes(hexKey(h)) && L.temperOf(s, h) !== 'root' && hexKey(h) !== '0,0')!;
    s.marks = [hexKey(open)];
    expect(L.level(L.endDay(s), open)).toBeGreaterThan(0);
    s.squads[0]!.hex = open;
    expect(L.level(L.endDay(L.guard(s, 1)), open)).toBe(0);
  });
  it('spreads when a place is overrun, and grows more the more you hold', () => {
    const s = L.newLiving(6);
    const p = s.sites.find((x) => L.temperOf(s, x.hex) !== null)!;
    Object.assign(p, { held: true, stakes: 0 });
    s.marks = [hexKey(p.hex)];
    const next = L.endDay(s);
    expect(next.sites[p.id]!.held).toBe(false);
    expect(L.overgrown(next)).toBeGreaterThan(L.overgrown(s) + 1);
    expect(L.marksFor(s, 8)).toBeGreaterThan(L.marksFor(s, 2));
  });
});
