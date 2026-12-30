import { describe, expect, it } from 'vitest';
import { hexEquals, hexKey } from '../src/hex/hex';
import { inFight, leaderTurn, leaderUnit, playOthers, playTurn, stanceOf } from '../src/corpse/dungeon';
import { SPOTS } from '../src/econ/data';
import { clearNow, findLayer, hasLeft, isCleared, needsClearing, newEcon, overrun, type Econ } from '../src/econ/economy';
import { enter, goOn, hasWon, haul, isWon, leave, mapOf } from '../src/econ/inside';
import { FIRST_ORDERS, SQUAD, answer, answersTo, canSend, drive, handBack, runOn, sendIn, takeOver, type Answer, type Orders } from '../src/econ/squad';
import { clearedLayers, hidesMore, isSettled, depthOf, startsOpen } from '../src/econ/depths';
import { WEAPONS } from '../src/econ/gear';
import type { Person } from '../src/econ/people';
import { worldOf, type Place } from '../src/econ/world';
import { at } from './econAt';
import { START_PEOPLE } from './econCast';

const ORDERS: Orders[] = (['careful', 'aggressive'] as const).flatMap((fight) => (['all', 'goal'] as const).flatMap((take) => (['hurt', 'never'] as const).map((leave) => ({ fight, take, leave }))));
const near = (seed: number, spot: Place['spot']) => worldOf(seed).places.filter((p) => p.spot === spot).sort((a, b) => a.danger - b.danger || a.far - b.far)[0];
const giants = (seed: number) => worldOf(seed).places.filter((p) => p.corpse !== undefined).sort((a, b) => a.danger - b.danger);
const start = (seed: number, p: Place, orders: Orders, over: Partial<Econ> = {}) => sendIn(enter(at(seed, p, over)), orders);

/** Lets the test runner breathe between long walks. */
const breathe = () => new Promise((r) => setTimeout(r, 0));

/** Through a place to its end, with the same answer at every stop that offers it. */
function through(s: Econ, say: Answer = 'on') {
  const asked: string[] = [];
  for (;;) {
    let steps = 0;
    const r = runOn(s, () => ++steps > 20_000);
    if (r.stop !== 'ask') return { s: r.s, end: r.stop, asked };
    asked.push(r.s.inside!.auto!.ask!.why);
    if (asked.at(-1) === 'stuck') return { s: r.s, end: 'stuck', asked };
    const can = answersTo(r.s);
    s = answer(r.s, can.includes(say) ? say : 'on');
  }
}
/** Turn by turn until something is so on the leader's turn. */
function until(s: Econ, map: ReturnType<typeof mapOf>, ok: (s: Econ) => boolean): Econ {
  for (let n = 0; n < 4000; n++) {
    if (leaderTurn(s.inside!.now, map) && ok(s)) return s;
    const r = runOn(s, () => true);
    s = r.stop === 'ask' ? answer(r.s, 'on') : r.s;
    if (!s.inside || r.stop === 'out') break;
  }
  throw new Error('It never came to that');
}

describe('a squad on its own', () => {
  it('finishes or leaves every kind of ordinary place, near and far, whatever its orders', async () => {
    for (const [i, spot] of SPOTS.entries()) for (const [k, orders] of ORDERS.entries()) {
      await breathe();
      const all = worldOf(1 + ((i + k) % 5)).places.filter((p) => p.spot === spot.id);
      for (const p of [all.at((i + (k >> 1)) % 2 ? -1 : 0)!]) {
        const r = through(start(1 + ((i + k) % 5), p, orders), k % 2 ? 'on' : 'rest');
        expect(['out', 'lost'], `${spot.id} ${p.id} ${JSON.stringify(orders)}`).toContain(r.end);
        expect(r.asked.length).toBeLessThanOrEqual(SQUAD.stops);
        if (r.end === 'out') expect(hexEquals(r.s.inside!.now.corpse.at, mapOf(r.s, p).mouth)).toBe(true);
      }
    }
  }, 60_000);

  it.each([1, 2])('finishes or leaves a giant, whatever its orders (map %i)', async (seed) => {
    // Half of the orders on each map.
    for (const [k, orders] of ORDERS.entries()) {
      if (k % 2 !== seed % 2) continue;
      await breathe();
      const all = giants(seed);
      const r = through(start(seed, all[orders.take === 'all' ? 0 : k % all.length], orders), (['on', 'rest', 'look'] as const)[k % 3]);
      expect(['out', 'lost'], `giant ${seed} ${JSON.stringify(orders)}`).toContain(r.end);
      expect(r.asked.length).toBeLessThanOrEqual(SQUAD.stops);
    }
  }, 120_000);

  it('goes back into a won giant for what the creatures still alive there would leave', () => {
    const p = giants(1)[0];
    const won = leave(through(start(1, p, { ...FIRST_ORDERS, take: 'goal' }, { people: START_PEOPLE.map((x) => ({ ...x, job: 'trip' as const })) })).s);
    const map = mapOf(won, p);
    const alive = (s: Econ) => map.chambers.filter((ch) => ch.fight?.loot.length && !s.sites[p.id].cleared.includes(ch.id));
    expect(isCleared(won, p)).toBe(true);
    expect(alive(won).length).toBeGreaterThan(0);
    const back = through(sendIn(enter(won), { ...FIRST_ORDERS, take: 'all' }));
    expect(back.end).toBe('out');
    expect(alive(leave(back.s))).toEqual([]);
  }, 60_000);

  it('takes everything out of a place near camp, or only wins it', () => {
    const p = near(1, 'garden');
    const all = through(start(1, p, FIRST_ORDERS)).s;
    const map = mapOf(all, p);
    expect(all.inside!.now.corpse.taken.length).toBe(map.finds.length);
    const goal = through(start(1, p, { ...FIRST_ORDERS, take: 'goal' })).s;
    for (const s of [all, goal]) expect([isWon(s), isCleared(leave(s), p)]).toEqual([true, true]);
    expect(goal.inside!.acts).toBeLessThan(all.inside!.acts);
    // What is left can be fetched later, by a squad that knows the place is safe.
    const out = leave(goal);
    if (Object.keys(out.left[p.id]).length) {
      const again = through(sendIn(enter({ ...out, at: p.at }), FIRST_ORDERS));
      expect(again.end).toBe('out');
      expect(Object.keys(haul(again.s.inside!.now)).length).toBeGreaterThan(0);
    }
  });

  it('knows only what it has seen', () => {
    const p = giants(1)[0];
    let s = start(1, p, FIRST_ORDERS);
    const map = mapOf(s, p);
    let looked = 0;
    for (let n = 0; n < 700 && s.inside; n++) {
      const { now } = s.inside;
      if (leaderTurn(now, map) && !s.inside.auto!.ask) {
        const d = drive(s);
        if (d.do === 'turn' && n % 5 === 0) {
          // The same squad where nobody lives that it has not met: it does the same.
          const seen = d.s.inside!.auto!.known;
          const dungeon = now.corpse.dungeon!;
          const empty = { ...now, corpse: { ...now.corpse, dungeon: { ...dungeon, units: dungeon.units.filter((u) => u.side === 'hero' || !u.alive || seen[u.id] || dungeon.hunting?.includes(u.id)) } } };
          // Whether it gets anywhere is counted from the health all creatures lost, so those left out come off that count too.
          const { auto } = s.inside;
          const health = (x: typeof now) => x.corpse.dungeon!.units.reduce((sum, u) => sum + (u.side === 'foe' && u.alive ? u.hp : 0), 0);
          const low = auto!.out ? auto!.low : auto!.low - (health(now) - health(empty));
          const other = drive({ ...s, inside: { ...s.inside, now: empty, auto: { ...auto!, low } } });
          expect(other.do === 'turn' && other.choice).toEqual(d.choice);
          looked++;
        }
        if (d.do === 'turn' && d.choice.type === 'step') {
          const { hex } = leaderUnit(d.s.inside!.now)!;
          const { q, r } = (d.choice as { by: { q: number; r: number } }).by;
          expect(now.corpse.explored).toContain(hexKey({ q: hex.q + q, r: hex.r + r }));
        }
      }
      const r = runOn(s, () => true);
      if (r.stop === 'out' || r.stop === 'lost') break;
      s = r.stop === 'ask' ? answer(r.s, 'on') : r.s;
    }
    expect(looked).toBeGreaterThan(20);
  }, 60_000);

  it('can be taken over in the middle of a fight, played by hand, and handed back', () => {
    const p = near(1, 'garden');
    const s0 = start(1, p, { ...FIRST_ORDERS, fight: 'aggressive' });
    const map = mapOf(s0, p);
    let s = takeOver(until(s0, map, (x) => inFight(x.inside!.now.corpse)));
    expect(s.inside!.auto!.on).toBe(false);
    expect(runOn(s).s).toBe(s);
    expect(s.inside!.now.world.squad.every((m) => stanceOf(s.inside!.now.corpse.dungeon, m.kind) === 'follow')).toBe(true);
    const { acts } = s.inside!;
    s = goOn(s, playTurn(s.inside!.now, { type: 'wait' }, map).inside);
    s = goOn(s, playOthers(s.inside!.now, map).inside);
    expect(s.inside!.acts).toBe(acts + 1);
    const r = through(handBack(s));
    expect([r.end, isWon(r.s)]).toEqual(['out', true]);
  });

  it('rests on the day clock and heals a little', () => {
    const p = near(1, 'garden');
    const s = start(1, p, FIRST_ORDERS, { wounds: { first: 9 } });
    const r = runOn(s);
    expect([r.stop, r.s.inside!.auto!.ask!.why, r.s.inside!.auto!.ask!.who]).toEqual(['ask', 'hurt', ['first']]);
    expect(answersTo(r.s)).toEqual(['on', 'rest', 'leave']);
    const hp = (x: Econ) => x.inside!.now.world.squad.find((m) => m.kind === 'first')!.hp;
    const done = until(answer(r.s, 'rest'), mapOf(s, p), (x) => x.inside!.auto!.rest === 0);
    expect(done.turn - r.s.turn).toBe(SQUAD.restTurns);
    expect(hp(done) - hp(r.s)).toBe(SQUAD.restHeals);
    expect(done.inside!.now.corpse.dungeon!.units.find((u) => u.id === 'first')!.hp).toBe(hp(done));
  });

  it('comes out when told to', () => {
    const s = runOn(start(1, near(1, 'garden'), FIRST_ORDERS, { wounds: { first: 9 } })).s;
    const r = runOn(answer(s, 'leave'));
    expect([r.stop, isWon(r.s)]).toEqual(['out', false]);
  });

  it('does the same whether it is watched or skipped', () => {
    const s = start(2, near(2, 'thicket'), FIRST_ORDERS);
    let watched = s;
    let stop = null;
    while (!stop) ({ s: watched, stop } = runOn(watched, () => true));
    const skipped = runOn(s);
    expect([stop, watched.turn, watched.inside!.now.corpse]).toEqual([skipped.stop, skipped.s.turn, skipped.s.inside!.now.corpse]);
  });

  it('clears a mine\'s new layers down to the boss, and wins back an overrun one', () => {
    const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((n) => worldOf(n).places.some((p) => p.spot === 'quarry' && p.size === 1 && !p.danger && hidesMore(newEcon(n), p)))!;
    const p = worldOf(seed).places.find((x) => x.spot === 'quarry' && x.size === 1 && !x.danger && hidesMore(newEcon(seed), x))!;
    let s = clearNow(at(seed, p, { people: START_PEOPLE.map((x) => ({ ...x, job: 'trip' as const })), weapons: [...newEcon(seed).weapons, 'stoneSpear', 'longBow', 'boundStaff', 'ironSpear', 'crossbow'] }));
    const { prev } = at(seed, p);
    for (const change of [overrun, findLayer, findLayer]) {
      s = { ...change(s, p), at: p.at, prev, wounds: {} };
      expect([needsClearing(s, p), canSend(s, p)]).toEqual([true, true]);
      const r = through(sendIn(enter(s), FIRST_ORDERS));
      // It went through every level down to the one to clear, and out by the entrance again.
      expect([r.end, hasWon(r.s), r.s.inside!.level]).toEqual(['out', true, 1]);
      expect(Object.keys(leave(r.s).sites)).toHaveLength(depthOf(s, p).found);
      // Only the bottom has a boss, and it is asked about before anything else there.
      expect(r.asked.includes('boss')).toBe(depthOf(s, p).found === 3);
      s = leave(r.s);
      expect(needsClearing(s, p)).toBe(false);
    }
    expect(isSettled(s, p)).toBe(true);
  });

  it.each(['all', 'goal'] as const)('goes through both levels of a place that starts with two, in one visit (%s)', (take) => {
    const { seed, p } = Array.from({ length: 60 }, (_, i) => i + 1).flatMap((n) => worldOf(n).places.filter((x) => startsOpen(newEcon(n), x)).map((x) => ({ seed: n, p: x }))).sort((a, b) => a.p.danger - b.p.danger)[0];
    // Strong enough to come through any of them.
    const hero = (x: Person): Person => ({ ...x, job: 'trip', attributes: { strength: 10, agility: 10, knack: 10, wits: 10 }, skills: ['hardy'] });
    const s = start(seed, p, { fight: 'careful', take, leave: 'never' }, { people: START_PEOPLE.map(hero), weapons: WEAPONS.map((w) => w.id), armors: { boneMail: 3 }, armor: Object.fromEntries(START_PEOPLE.map((x) => [x.id, 'boneMail'])) });
    const r = through(s);
    expect([r.end, r.s.inside!.level, r.s.fallen]).toEqual(['out', 1, []]);
    const home = leave(r.s);
    expect([clearedLayers(home, p), needsClearing(home, p), home.log.filter((l) => l.kind === 'layer')]).toEqual([2, false, []]);
    if (take === 'goal') {
      // What it left on both levels can be fetched on another visit.
      const again = through(sendIn(enter({ ...home, at: p.at }), { ...FIRST_ORDERS, leave: 'never' }));
      expect([again.end, hasWon(again.s)]).toEqual(['out', false]);
      expect(hasLeft(leave(again.s), p)).toBe(false);
    }
  }, 60_000);

  it('tells of the level below when it clears only the first', () => {
    const { seed, p } = Array.from({ length: 60 }, (_, i) => i + 1).flatMap((n) => worldOf(n).places.filter((x) => startsOpen(newEcon(n), x)).map((x) => ({ seed: n, p: x })))[0];
    const one = clearNow(at(seed, p));
    expect([needsClearing(one, p), one.log.at(-1)!.kind]).toEqual([true, 'layer']);
  });
});
