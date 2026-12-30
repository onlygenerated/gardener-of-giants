// The scripted fights behind the lab's report, one line for each version and tactic. Run by tools/giant-lab.mjs. A version can be
// named with a rule left out, such as D-plays.
import { openLab } from '../src/explore/giant-lab/lab';
import { SETUPS, SUGGEST, playOut, sizeUp } from '../src/explore/giant-lab/suggest';
import { versionOf, type VersionId } from '../src/explore/giant-lab/versions';


export interface Job { v: string; deals: number[]; modes: string[] }
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / (x.length || 1);
const med = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)] ?? 0;
export function run(job: Job) {
  const out: Record<string, unknown>[] = [];
  for (const m of job.modes) {
    const [name, flag] = m.split('/');
    const t = name === 'suggest' ? SUGGEST : SETUPS.find((x) => x.id === name)!;
    const more = flag === 'still' ? { moves: false } : flag === 'all' ? { chooses: false } : flag === 'burst' ? { every: 3 } : flag === 'lull' ? { lull: true } : flag === 'burst2' ? { every: 2 } : {};
    const r = job.deals.map((d) => {
      const [v, less] = job.v.split('-') as [VersionId, string?];
      if (!less) return playOut(v, d, t, more);
      const { power, big } = sizeUp(d);
      const rules = { ...versionOf(v).rules, [less]: undefined, ...(less === 'stages' && { size: 6 }) };
      return playOut(v, d, t, more, openLab(v, d, power, big, rules));
    });
    const w = r.filter((x) => x.won);
    out.push({ v: job.v, m, n: r.length, won: w.length, rounds: med(r.map((x) => x.rounds)), wr: med(w.map((x) => x.rounds)), q: [...r.map((x) => x.rounds)].sort((a, b) => a - b).join(''), camp: mean(r.map((x) => (x.won ? x.camp : 0))), fell: mean(r.map((x) => x.fell)), top: mean(r.map((x) => x.top)), best: mean(r.map((x) => x.best)), notes: Object.entries(r.flatMap((x) => x.notes).reduce((a, x) => ((a[x] = (a[x] ?? 0) + 1), a), {} as Record<string, number>)).sort((a, b) => b[1] - a[1]).map((x) => x.join(':')).join(' '), tops: Object.entries(r.reduce((a, x) => ((a[x.topId] = (a[x.topId] ?? 0) + 1), a), {} as Record<string, number>)).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x.join(':')).join(' ') });
  }
  return out;
}
