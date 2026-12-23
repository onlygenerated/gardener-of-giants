import { expect, it } from 'vitest';
import { ECON } from '../src/econ/data';
import { homeField, newEcon, type Econ } from '../src/econ/economy';
import { WEAPONS } from '../src/econ/gear';
import { enter, isWon, mapOf } from '../src/econ/inside';
import { START_PEOPLE } from '../src/econ/people';
import { averageOf, dayFrom, readRuns, type Run } from '../src/econ/runs';
import { nearOf, worldOf, type Place } from '../src/econ/world';
import { throughIt } from './econWalk';

// The length of a day in the economy sandbox: about 1.5 times what a giant takes, to its heart and out again (Phil, Dec 23).
// Three giants on each of a few random maps here. For a better average: VITE_DAY_SEEDS=60 npx vitest run tests/econDay.test.ts
const SEEDS = Number(import.meta.env.VITE_DAY_SEEDS) || 3;

/** What the squad carries by the time it is ready for a giant this dangerous. */
const GEAR: [number, string[]][] = [
  [5, []],
  [6, ['stoneSpear', 'longBow']],
  [8, ['stoneSpear', 'longBow', 'sparkSpear', 'emberSpear', 'boundStaff']],
  [99, WEAPONS.map((w) => w.id)],
];

/** Turns to the heart and out for a squad that is ready for it, or null if it did not win. */
function turnsThrough(seed: number, p: Place): number | null {
  const w = worldOf(seed);
  const fresh = newEcon(seed);
  const people = p.danger <= 4 ? fresh.people : START_PEOPLE.map((x) => ({ ...x, job: 'trip' as const }));
  const gear = GEAR.find(([most]) => p.danger <= most)![1].filter((id) => WEAPONS.some((x) => x.id === id));
  const s: Econ = { ...fresh, people, weapons: [...new Set([...fresh.weapons, ...gear])], explored: new Uint8Array(w.open.length).fill(1), pack: 40 };
  const far = (n: number) => (homeField(s).dist[n] < 0 ? 999 : homeField(s).dist[n]);
  const prev = nearOf(p.at).filter((n) => n >= 0 && w.open[n] === 1 && n !== p.beyond).sort((a, b) => far(a) - far(b))[0];
  const done = throughIt(enter({ ...s, at: p.at, prev }), mapOf(s, p));
  return done.inside && isWon(done) ? done.inside.acts : null;
}

it('a day is about one and a half times the average giant', () => {
  const all: number[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const giants = worldOf(seed).places.filter((p) => p.corpse !== undefined).sort((a, b) => a.danger - b.danger || a.far - b.far);
    const others = giants.length - 1;
    for (const p of new Set([giants[0], giants[1 + (seed % others)], giants[1 + ((seed * 7 + 3) % others)]])) {
      const turns = turnsThrough(seed, p);
      if (turns !== null) all.push(turns);
    }
  }
  const mean = all.reduce((a, b) => a + b, 0) / all.length;
  if (import.meta.env.VITE_DAY_SEEDS) console.log(`${all.length} giants won, ${mean.toFixed(1)} turns on average, so a day of ${Math.round(mean * ECON.dayPerCorpse)}`);
  expect(all.length).toBeGreaterThan(SEEDS * 2);
  expect(mean * ECON.dayPerCorpse).toBeGreaterThan(ECON.turnsPerDay * 0.85);
  expect(mean * ECON.dayPerCorpse).toBeLessThan(ECON.turnsPerDay * 1.15);
}, 600_000);

it('the record of real visits adds up those to one place until it is cleared', () => {
  const run = (over: Partial<Run>): Run => ({ seed: 1, place: 4, name: 'Mossback', giant: true, turns: 100, ms: 60_000, end: 'cleared', ...over });
  const runs = [run({ end: 'left' }), run({ place: 5, end: 'lost' }), run({ turns: 80 }), run({ place: 6, turns: 160 }), run({ place: 7, giant: false, turns: 20 })];
  expect(averageOf(runs, true)).toEqual({ count: 2, turns: 170, ms: 90_000 });
  expect(averageOf(runs, false)).toMatchObject({ count: 1, turns: 20 });
  expect(dayFrom(runs)).toBe(260);
  expect([dayFrom([]), averageOf([run({ end: 'left' })], true)]).toEqual([null, null]);
  expect(readRuns(JSON.stringify(runs))).toEqual(runs);
  expect([readRuns(null), readRuns('{oops'), readRuns('[1,null]')]).toEqual([[], [], []]);
});
