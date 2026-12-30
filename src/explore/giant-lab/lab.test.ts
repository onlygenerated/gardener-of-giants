import { describe, expect, it } from 'vitest';
import { CHALLENGES, isDone } from './challenges';
import { spotsIn, sideOf, PLAYS } from './ground';
import { begin, canStep, drop, handsOf, hitsOf, isMachine, leftOf, moved, moodAfter, openLab, peopleOn, planOf, setPlay, slotsOf, strike, toggle, type Lab } from './lab';
import { SETUPS, SUGGEST, openFor, playOut, suggest } from './suggest';
import { CAMP, LAB, MOODS, POOL, STAGES, VERSIONS, sizeOf, versionOf, type VersionId } from './versions';

const ready = (v: VersionId, deal = 5) => begin(suggest(openFor(v, deal)));
/** A fight with nobody on the board and any parts to hand. */
const bare = (v: VersionId, more: Partial<Lab> = {}): Lab => ({ ...openLab(v, 5, 1000, 100), ...more });
const ids = (f: Lab) => Object.keys(f.set.people);
const strong = (f: Lab, most: number): Lab => ({ ...f, foe: { ...f.foe, health: most, most, calm: 0, need: most } });

describe('every version', () => {
  it.each(VERSIONS.map((v) => v.id))('%s plays from start to finish, and never lasts longer than camp', (v) => {
    for (const deal of [3, 6, 19]) {
      const r = playOut(v, deal, SUGGEST);
      expect(r.f.over).not.toBeNull();
      expect(r.rounds).toBeLessThanOrEqual(LAB.camp + 1);
      expect(Number.isFinite(leftOf(r.f.set.rules, r.f.foe))).toBe(true);
    }
  });
  it('has the same giant and the same people', () => {
    const all = VERSIONS.map((v) => openFor(v.id, 12));
    for (const f of all) expect([f.set.giant.kind, ids(f)]).toEqual([all[0].set.giant.kind, ids(all[0])]);
  });
  it('does not limit a strike', () => {
    const f = ready('C2');
    const { harm, calm } = planOf(f);
    const g = strike({ ...f, foe: { ...f.foe, health: 10, most: 10, need: 10 } });
    expect(Math.max(harm, calm)).toBeGreaterThan(10);
    expect(g.over?.won).toBe(true);
  });
  it('adds bonuses up: a set of a kind it is weak to does 3x', () => {
    let f = bare('C2', { gifts: [] });
    f = { ...f, set: { ...f.set, weak: 'fight', weakTimes: 2, friends: new Set(), giant: { ...f.set.giant, nature: 'breaker' }, parts: { point: 4 } } };
    const [a, b] = ids(f);
    f = { ...f, at: { [a]: 0, [b]: 1 }, hold: { [a]: ['point', null], [b]: [null, null] } };
    expect(f.set.board.spots[0].depth).toBe(0);
    expect(planOf(f).harm).toBe(24 * 2);
    f = { ...f, hold: { [a]: ['point', 'teeth'], [b]: ['teeth', null] } };
    expect(planOf(f).harm).toBe((24 + 20 + 20) * 3);
  });
  it('lets 3 people change hexes, and gives a move back when someone returns', () => {
    let f = ready('C3');
    const people = peopleOn(f);
    const free = () => f.set.board.spots.map((_, i) => i).filter((i) => !Object.values(f.at).includes(i));
    const home = f.at[people[0]];
    for (const key of people.slice(0, 3)) f = drop(f, { key }, { spot: free()[0], side: 0 });
    expect(moved(f)).toHaveLength(3);
    const last = { key: people[3] };
    const to = free().find((i) => !Object.values(f.from).includes(i))!;
    expect(drop(f, last, { spot: to, side: 0 })).toBe(f);
    f = drop(f, { key: people[0] }, { spot: home, side: 0 });
    expect(moved(f)).toHaveLength(2);
    expect(drop(f, last, { spot: to, side: 0 })).not.toBe(f);
  });
  it('flattens a building each round, and shows the next attack before it lands', () => {
    const f = strong(ready('C3'), 1e6);
    const g = strike(f);
    expect([g.camp, g.round]).toEqual([LAB.camp - 1, 2]);
    expect(Object.keys(hitsOf(g)).length).toBeGreaterThan(0);
    expect(CAMP).toHaveLength(LAB.camp);
    let h = f;
    while (!h.over) h = strike({ ...h, health: Object.fromEntries(Object.keys(h.health).map((k) => [k, 99])) });
    expect([h.over.won, h.camp]).toEqual([false, 0]);
  });
});

describe('stages', () => {
  it('cracks plates by the size of one hit, and carries on into the rage', () => {
    let f = bare('A1');
    const [a] = ids(f);
    f = { ...f, set: { ...f.set, weak: null, big: 10, giant: { ...f.set.giant, nature: 'breaker' } }, at: { [a]: 0 }, hold: { [a]: ['point', 'point'] } };
    expect(planOf(f).foe.plates).toBe(STAGES.plates - 4);
    const g = planOf({ ...f, foe: { ...f.foe, plates: 2, rage: 100 } }).foe;
    expect([g.stage, g.rage]).toEqual([2, 100 - Math.round(24 * STAGES.harmInRage)]);
  });
  it('attacks twice a round while it rages, and the heart heals part of the damage', () => {
    let f = ready('A1');
    f = strike({ ...f, foe: { ...f.foe, stage: 2, plates: 0, rage: 1e6, rageMost: 1e6 } });
    expect(f.next).toHaveLength(2);
    const h = { ...f, foe: { ...f.foe, stage: 3 as const, rage: 0, heart: 1e6, heartMost: 1e6 } };
    const hit = planOf(h);
    const did = 1e6 - hit.foe.heart;
    expect(strike(h).foe.heart).toBe(hit.foe.heart + Math.round(did * STAGES.heals));
  });
});

describe('moods and tricks', () => {
  it('harm angers, calm soothes, and harm wakes it furious', () => {
    const f = ready('A2');
    const hit = planOf(f);
    const as = (harm: number, calm: number) => ({ ...hit, harm: harm * f.foe.most, calm: calm * f.foe.need });
    expect(moodAfter(f, as(0.05, 0))).toBe(3);
    expect(moodAfter(f, as(0.2, 0))).toBe(4);
    expect(moodAfter(f, as(0, 0.2))).toBe(0);
    expect(moodAfter({ ...f, mood: 0 }, as(0.05, 0))).toBe(4);
    expect(moodAfter({ ...f, mood: 4 }, as(0.1, 0.1))).toBe(3);
    expect(Object.values(hitsOf({ ...f, mood: 0 }, MOODS[0].blow)).every((n) => n === 0)).toBe(true);
  });
  it('a trick used again the next round takes away, and a forgotten one adds', () => {
    const f = { ...ready('A3'), round: 5 };
    const { tricks } = planOf(f);
    const at = (n: number) => planOf({ ...f, tricks: Object.fromEntries(tricks.map((t) => [t, n])) }).trickTimes;
    expect(tricks.length).toBeGreaterThan(1);
    expect(at(4)).toBeLessThan(1);
    expect(at(3)).toBe(1);
    expect(at(1)).toBeGreaterThan(1);
  });
});

describe('energy and packs', () => {
  it('spends shared energy in order, saves the rest, and pays for going all in', () => {
    const f = ready('B1');
    const spent = f.energy - planOf(f).energy;
    expect(spent).toBeGreaterThan(0);
    expect(planOf(f).energy).toBeGreaterThanOrEqual(0);
    const g = strike(strong(f, 1e6));
    expect(g.energy).toBe(Math.min(POOL.most, f.energy - spent + POOL.gain));
    const times = (energy: number) => slotsOf({ ...f, off: {}, energy }).slots[0].times;
    expect(times(12)).toBe(1);
    expect(times(30)).toBe(POOL.allInTimes);
  });
  it('recharges by size, and charges what is held back', () => {
    let f = strong(ready('B2'), 1e6);
    f = { ...f, off: {} };
    const went = planOf(f).slots;
    const g = strike(f);
    for (const x of went) expect(g.wait[`${x.key}.${x.i}`]).toBe((isMachine(x.key) ? 3 : sizeOf(x.id)) - 1);
    const small = went.find((x) => !isMachine(x.key) && sizeOf(x.id) === 1 && x.key in g.at)!;
    const slot = `${small.key}.${small.i}`;
    const h = strike(toggle(g, slot));
    expect(h.held[slot]).toBe(1);
  });
  it('fits packs to their room, and needs someone beside a machine', () => {
    const f = ready('B3');
    for (const k of peopleOn(f)) expect(handsOf(f, k).reduce((n, id) => n + sizeOf(id!), 0)).toBeLessThanOrEqual(4);
    let g = bare('B3');
    const [a] = ids(g);
    const m = Object.keys(g.set.machines).find((k) => !['ram', 'gong'].includes(g.set.machines[k]))!;
    g = { ...g, at: { [m]: 9 }, stamina: { ...g.stamina, [a]: 3 } };
    expect(slotsOf(g).quiet[`${m}.0`]).toBe('worker');
    const near = slotsOf({ ...g, at: { [m]: 9, [a]: g.set.board.beside[9][0] } });
    expect(near.slots).toHaveLength(1);
    expect(near.stamina[a]).toBe(0);
  });
});

describe('moving and firing', () => {
  it('knows its face from its back', () => {
    expect([sideOf(6, 6), sideOf(7, 6), sideOf(3, 6), sideOf(0, 6), sideOf(2, 6)]).toEqual(['face', 'face', 'side', 'back', 'back']);
  });
  it('cracked hexes give way a round later, and whoever stood there lands elsewhere', () => {
    const f = strong(ready('C2'), 1e6);
    const k = peopleOn(f)[0];
    const spot = f.at[k];
    const g = strike({ ...f, cracks: [spot], health: { ...f.health, [k]: 60 } });
    expect(g.holes[spot]).toBeGreaterThan(0);
    expect(g.at[k]).not.toBe(spot);
    expect(drop(g, { key: k }, { spot, side: 0 })).toBe(g);
  });
  it('every playbook covers all hexes once, and rests after use', () => {
    for (const p of PLAYS) expect([...spotsIn(p.id, [0, 1])].sort((a, b) => a - b)).toEqual(Array.from({ length: 19 }, (_, i) => i));
    const f = setPlay(strong(ready('C3'), 1e6), 'cover');
    const g = strike(f);
    expect(setPlay(g, 'cover')).toBe(g);
    expect(g.play).not.toBe('cover');
    expect(canStep(f, [0], 0)).toBe(false);
    expect(canStep(f, [0], f.set.board.beside[0][0])).toBe(true);
  });
});

describe('challenges', () => {
  it.each(CHALLENGES.map((c) => [c.name, c] as const))('%s can be done by moving and planning, and not by standing still', (_, c) => {
    const tactics = [SUGGEST, ...SETUPS.slice(0, 6)];
    const { choose } = versionOf(c.version).rules;
    const done = tactics.some((t) => isDone(c, playOut(c.version, c.deal, t).f) || (choose && isDone(c, playOut(c.version, c.deal, t, { every: 2 }).f)));
    expect(done).toBe(true);
    for (const t of [SUGGEST, SETUPS[0], SETUPS[1]]) expect(isDone(c, playOut(c.version, c.deal, t, { moves: false }).f)).toBe(false);
  });
});
