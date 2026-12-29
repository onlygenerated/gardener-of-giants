import { playRun, type Style } from '../../src/explore/run/bot';
import { clear, turn, walkTo } from '../econBot';
import { CHOICES, tryChoice, type Tried } from './choices';
import fought from './fought.json';
import { WAYS } from '../../src/explore/run/parts';
import { drawHere, oddsBy } from './odds';
import { HABITS, walkerOf, type Care } from './player';
import { realRun, runWith, sampled, summary, type Ending } from './sample';
import { judge, worthOf, type Verdict } from './verdict';

// What tools/choices.mjs can hand to its workers, and what it does with the answers.

type Spread = <J, A>(name: string, jobs: J[]) => Promise<A[]>;
type Save = (file: string, text: string) => Promise<void>;

/** The maps the odds are fought on are not the ones they are used on. */
const SAMPLE = { from: 1001, maps: 100 };
const CARES: Care[] = ['careful', 'careless'];
const MAPS = 100;
/** The earlier comparison: these maps, and these ways to play the giant. */
const EARLIER = 60;
const PLANS: Record<string, Style> = { 'mix, from outposts': { early: true }, 'mix, at camp': { early: false }, 'mix, camp prepares': { early: true, awake: 'prepare' }, 'mostly Bone carvers': { early: true, spare: 'fight' }, 'mostly Silk weavers': { early: true, spare: 'silk' }, 'mostly Engineers': { early: true, spare: 'machine' } };
/** before: the first script, sure to win. sure: the new players, sure to win. risk: the new players with the odds. */
const LUCK = [1, 2, 3];

export const real = ({ seed, care }: { seed: number; care: Care }) => realRun(seed, care);
export const choice = (j: { seed: number; care: Care; id: string }) => tryChoice(j.seed, j.care, j.id);
export const drawn = (j: { seed: number; care: Care; luck: number }) => runWith(j.seed, sampled(j.care), walkerOf(j.care, drawHere), j.luck);
export function plain(j: { seed: number; plan: string; how: string; care: Care; luck: number }): Ending {
  const style = PLANS[j.plan];
  if (j.how === 'before') return summary(playRun(j.seed, style, { turn: (s) => turn(s), walkTo }));
  return runWith(j.seed, { ...HABITS[j.care].style, awake: 'explore', ...style }, walkerOf(j.care, j.how === 'sure' ? clear : drawHere), j.luck);
}

const pct = (n: number) => `${Math.round(n * 100)}%`.padStart(4);
const mean = (all: number[]) => all.reduce((n, x) => n + x, 0) / Math.max(1, all.length);
const wins = (all: Ending[]) => mean(all.map((e) => Number(e.won)));
const oneLine = (all: Ending[]) => `won ${pct(wins(all))}, all dead before the giant came ${pct(mean(all.map((e) => Number(!e.won && !e.camp))))}, ${mean(all.map((e) => e.fell)).toFixed(1)} fell, ${mean(all.map((e) => e.day)).toFixed(0)} days`;

export async function main(args: string[], spread: Spread, save: Save) {
  const seeds = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i);
  if (args[0] === 'odds') {
    const runs = await spread<unknown, ReturnType<typeof realRun>>('real', CARES.flatMap((care) => seeds(Number(args[1] ?? SAMPLE.maps), SAMPLE.from).map((seed) => ({ seed, care }))));
    const visits = runs.flatMap((r) => r.visits);
    await save('tests/choices/odds.json', `[\n${visits.map((v) => JSON.stringify(v)).join(',\n')}\n]\n`);
    await save('tests/choices/fought.json', `[\n${runs.map((r) => JSON.stringify({ seed: r.seed, care: r.care, ...r.end })).join(',\n')}\n]\n`);
    console.log(`${visits.length} visits in ${runs.length} runs.`);
    return;
  }
  const maps = Number(args[0] ?? MAPS);

  console.log('\nTHE ODDS, from visits that were really fought');
  for (const line of oddsBy()) console.log(line);

  console.log('\nTHE ODDS AGAINST THE FIGHTS: whole runs on the maps the fights came from');
  const again = await spread<unknown, Ending>('drawn', LUCK.flatMap((luck) => fought.map(({ seed, care }) => ({ seed, care, luck }))));
  for (const care of CARES) {
    console.log(`  ${care}, fought:    ${oneLine((fought as (Ending & { care: Care })[]).filter((f) => f.care === care))}`);
    console.log(`  ${care}, by odds:   ${oneLine(again.filter((_, i) => fought[i % fought.length].care === care))}`);
  }

  const few = Math.min(maps, EARLIER);
  console.log(`\nWIN RATES on ${few} maps: the first script | new players that always win places | the same with the odds. All explore to the end, but for the plan that prepares once it wakes`);
  const kinds = [{ how: 'before', care: 'careful' as Care }, ...['sure', 'risk'].flatMap((how) => CARES.map((care) => ({ how, care })))];
  const jobs = Object.keys(PLANS).flatMap((plan) => kinds.flatMap((k) => (k.how === 'risk' ? LUCK : [0]).flatMap((luck) => seeds(few).map((seed) => ({ seed, plan, ...k, luck })))));
  const ends = await spread<unknown, Ending>('plain', jobs);
  for (const plan of Object.keys(PLANS)) {
    const of = (how: string, care: Care) => ends.filter((_, i) => jobs[i].plan === plan && jobs[i].how === how && jobs[i].care === care);
    console.log(`  ${plan.padEnd(20)} ${pct(wins(of('before', 'careful')))} | careful ${pct(wins(of('sure', 'careful')))} careless ${pct(wins(of('sure', 'careless')))} | careful ${pct(wins(of('risk', 'careful')))} careless ${pct(wins(of('risk', 'careless')))}`);
  }
  for (const k of kinds) console.log(`  mix, from outposts, ${k.how} ${k.how === 'before' ? '' : k.care}: ${oneLine(ends.filter((_, i) => jobs[i].plan === 'mix, from outposts' && jobs[i].how === k.how && jobs[i].care === k.care))}`);

  console.log(`\nTHE FIVE CHOICES on ${maps} maps`);
  const all = CHOICES.flatMap(({ id }) => CARES.flatMap((care) => seeds(maps).map((seed) => ({ id, care, seed }))));
  const tried = await spread<unknown, Tried>('choice', all);
  for (const c of CHOICES) {
    console.log(`\n${c.name}`);
    for (const care of CARES) {
      const mine = tried.filter((t) => t.choice === c.id && t.care === care);
      show(care, judge(c.id, mine));
      if (c.id === 'role') roles(c.options.map((o) => o.name), mine);
      if (c.id === 'where' || c.id === 'role') more(c.options.map((o) => o.name), mine);
    }
  }
}

function show(care: Care, v: Verdict) {
  console.log(`  ${care}: ${v.label.toUpperCase()}. Best over all: ${v.best}, ahead by ${v.ahead.toFixed(3)} of the next (give or take ${(2 * v.aheadUnsure).toFixed(3)}) and ${v.drop.toFixed(3)} of the worst (${(2 * v.dropUnsure).toFixed(3)}). It matters on ${pct(v.matters).trim()} of ${v.maps} maps (never came up on ${v.lost}). Picking by map adds ${v.byMap.toFixed(3)} (give or take ${(2 * v.byMapUnsure).toFixed(3)}).`);
  for (const o of v.options) console.log(`    ${o.name.padEnd(10)} won ${pct(o.wins)}, ${o.fell.toFixed(2)} fell, ${o.kept.toFixed(1)} places kept, best or as good on ${pct(o.best)} of maps`);
  for (const t of v.tips.slice(0, 3)) console.log(`    tipped by "${t.fact}" (adds ${t.adds.toFixed(3)}): ${t.groups.map((g) => `${g.is} (${g.maps} maps): ${g.pick} [${g.wins.map((x) => pct(x).trim()).join(' ')}]`).join('; ')}`);
}

/** How many people camp had to spare, and how often each option did better than every other. */
function roles(names: string[], mine: Tried[]) {
  const tried = mine.filter((t) => t.ends);
  const counts = tried.map((t) => mean(t.ends!.flat().map((e) => e.spare))).sort((a, b) => a - b);
  console.log(`    people in roles at the end: middle ${counts[Math.floor(counts.length / 2)].toFixed(1)}, from ${counts[0].toFixed(1)} to ${counts.at(-1)!.toFixed(1)}`);
  const worths = tried.map((t) => t.ends!.map((ends) => mean(ends.map(worthOf))));
  console.log(`    strictly best on: ${names.map((n, o) => `${n} ${pct(mean(worths.map((w) => Number(w.every((x, i) => i === o || w[o] > x))))).trim()}`).join(', ')}`);
}

/** What stands behind the choices about the giant itself: whether an outpost ever got to try it, and what a win came from. */
function more(names: string[], mine: Tried[]) {
  names.forEach((name, o) => {
    const ends = mine.flatMap((t) => t.ends?.[o] ?? []);
    const tried = ends.filter((e) => e.tries);
    const won = ends.filter((e) => e.won);
    console.log(`    ${name.padEnd(10)} tried it from an outpost in ${pct(tried.length / ends.length).trim()} of runs, ${mean(tried.map((e) => e.tries)).toFixed(1)} times, for ${pct(mean(tried.map((e) => e.took))).trim()} of a bar. Wins: ${pct(mean(won.map((e) => Number(!e.camp)))).trim()} at an outpost, mostly by ${WAYS.map((w) => `${w} ${pct(mean(won.map((e) => Number(e.way === w)))).trim()}`).join(', ')}`);
  });
}
