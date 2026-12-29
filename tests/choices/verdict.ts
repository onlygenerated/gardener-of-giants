import { CHOICES, type End, type Tried } from './choices';

// Says of a choice whether it is one: Real, One right answer, or No difference.

export const RULES = {
  /** What an end is worth: a win is 1, less for each who fell since the choice, more for each place kept. A lost camp is 0. */
  fell: 0.05,
  kept: 0.005,
  /** Options this close on a map are as good as each other. */
  close: 0.15,
  /** "Nearly always", and "hardly ever". */
  nearly: 0.8,
  hardly: 0.2,
  /** Averages this close over all maps are the same. */
  same: 0.03,
};
export const worthOf = (e: End) => (e.won ? 1 - RULES.fell * e.fell + RULES.kept * e.kept : 0);

const mean = (all: number[]) => all.reduce((n, x) => n + x, 0) / Math.max(1, all.length);
/** How unsure the average of these is. */
const unsure = (all: number[]) => Math.sqrt(mean(all.map((x) => (x - mean(all)) ** 2)) / Math.max(1, all.length - 1));
const bestOf = (all: number[]) => all.indexOf(Math.max(...all));

export type Label = 'Real' | 'One right answer' | 'No difference';
export interface Verdict {
  label: Label;
  maps: number;
  /** Maps where the choice never came up. */
  lost: number;
  options: { name: string; wins: number; fell: number; kept: number; worth: number; /** Share of maps where it is the best or as good. */ best: number }[];
  /** The option that is best over all maps. */
  best: string;
  /** Share of maps where it matters what is picked. */
  matters: number;
  /** What picking by map adds to always taking the best one, and how unsure that is. Picked on half of the luck, and counted on the other half, so luck alone adds nothing. */
  byMap: number;
  byMapUnsure: number;
  /** How far the best is ahead of the next, and how unsure that is. */
  ahead: number;
  aheadUnsure: number;
  /** How far the best is ahead of the worst, and how unsure that is. */
  drop: number;
  dropUnsure: number;
  /** What tips it, the strongest first: with this known, which option is best. Only when picking by map adds something. */
  tips: { fact: string; adds: number; groups: { is: string; maps: number; pick: string; wins: number[] }[] }[];
}

export function judge(id: string, all: Tried[]): Verdict {
  const { options } = CHOICES.find((c) => c.id === id)!;
  const tried = all.filter((t) => t.ends);
  // By map, then by option: over all its luck, and over the even and the odd half.
  const value = (t: Tried, pick: (i: number) => boolean = () => true) => t.ends!.map((ends) => mean(ends.filter((_, i) => pick(i)).map(worthOf)));
  const whole = tried.map((t) => value(t));
  const halves = [0, 1].map((h) => tried.map((t) => value(t, (i) => i % 2 === h)));
  const average = (rows: number[][]) => options.map((_, o) => mean(rows.map((r) => r[o])));
  const worth = average(whole);
  const best = bestOf(worth);
  const next = bestOf(worth.map((x, o) => (o === best ? -1 : x)));
  const near = (row: number[], o: number) => row[o] >= Math.max(...row) - RULES.close;
  const gains = tried.map((_, m) => mean([0, 1].map((h) => halves[1 - h][m][bestOf(halves[h][m])] - halves[1 - h][m][bestOf(average(halves[h]))])));
  const aheads = whole.map((r) => r[best] - r[next]);
  const least = worth.indexOf(Math.min(...worth));
  const drop = whole.map((r) => r[best] - r[least]);
  const v: Omit<Verdict, 'label' | 'tips'> = {
    maps: tried.length,
    lost: all.length - tried.length,
    options: options.map(({ name }, o) => {
      const ends = tried.flatMap((t) => t.ends![o]);
      return { name, wins: mean(ends.map((e) => Number(e.won))), fell: mean(ends.map((e) => e.fell)), kept: mean(ends.map((e) => e.kept)), worth: worth[o], best: mean(whole.map((r) => Number(near(r, o)))) };
    }),
    best: options[best].name,
    matters: mean(whole.map((r) => Number(Math.max(...r) - Math.min(...r) >= RULES.close))),
    byMap: mean(gains),
    byMapUnsure: unsure(gains),
    ahead: mean(aheads),
    aheadUnsure: unsure(aheads),
    drop: mean(drop),
    dropUnsure: unsure(drop),
  };
  const clearly = v.ahead >= RULES.same && v.ahead > 2 * v.aheadUnsure;
  /** Luck alone does not explain why the best is better than the worst. */
  const differs = v.drop >= RULES.same && v.drop > 2 * v.dropUnsure;
  const label: Label =
    v.matters < RULES.hardly ? 'No difference'
    : v.options[best].best >= RULES.nearly ? (differs ? 'One right answer' : 'No difference')
    : v.byMap >= RULES.same && v.byMap > 2 * v.byMapUnsure ? 'Real'
    : clearly ? 'One right answer'
    : 'No difference';
  return { ...v, label, tips: label === 'Real' || v.byMap > 2 * v.byMapUnsure ? tipsOf(tried, whole, options.map((o) => o.name)) : [] };
}

/** For each fact: picks by it on half of the maps, and counts what that adds on the other half. */
function tipsOf(tried: Tried[], whole: number[][], names: string[]): Verdict['tips'] {
  const maps = tried.map((_, m) => m);
  const pickOn = (some: number[]) => bestOf(names.map((_, o) => mean(some.map((m) => whole[m][o]))));
  return Object.keys(tried[0].facts).map((fact) => {
    const values = tried.map((t) => t.facts[fact]);
    const numbers = values.filter((x): x is number => typeof x === 'number').sort((a, b) => a - b);
    const middle = numbers[Math.floor(numbers.length / 2)];
    const group = (m: number) => (typeof values[m] === 'string' ? (values[m] as string) : (values[m] as number) >= middle ? `${middle} or more` : `under ${middle}`);
    const adds = mean([0, 1].flatMap((h) => {
      const [learn, count] = [maps.filter((m) => m % 2 === h), maps.filter((m) => m % 2 !== h)];
      const always = pickOn(learn);
      return count.map((m) => {
        const like = learn.filter((x) => group(x) === group(m));
        return whole[m][like.length >= 5 ? pickOn(like) : always] - whole[m][always];
      });
    }));
    const groups = [...new Set(maps.map(group))].sort().map((is) => {
      const some = maps.filter((m) => group(m) === is);
      return { is, maps: some.length, pick: names[pickOn(some)], wins: names.map((_, o) => mean(some.flatMap((m) => tried[m].ends![o].map((e) => Number(e.won))))) };
    });
    return { fact, adds, groups };
  }).sort((a, b) => b.adds - a.adds);
}
