// Scripted players fight the giant fight lab's versions, on all cores.
//   node tools/giant-lab.mjs                                   every version with every tactic, 40 teams from team 201 (about a minute and a half)
//   node tools/giant-lab.mjs A1,D suggest,suggest/still 20 1   chosen versions and tactics, how many teams, and the first team
// Tactics are in src/explore/giant-lab/suggest.ts. After a slash: still never moves, burst2 saves up every other round, lull calms first.
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const here = fileURLToPath(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));

if (process.argv[2] === 'worker') {
  const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  const { run } = await server.ssrLoadModule('/tests/giantLabRuns.ts');
  process.on('message', ({ i, job }) => process.send({ i, answer: run(job) }));
  process.send({ ready: true });
} else {
  const [versions = 'A1,A2,A3,B1,B2,B3,C1,C2,C3,D', tactics = 'suggest,suggest/still,fight,silk,machines,hands,mixed,safe,random', many = '40', first = '201'] = process.argv.slice(2);
  const deals = Array.from({ length: Number(many) }, (_, i) => i + Number(first));
  const jobs = versions.split(',').flatMap((v) => tactics.split(',').map((m) => ({ v, deals, modes: [m] })));
  const out = [];
  let [next, done] = [0, 0];
  const share = (x) => `${Math.round(100 * x)}%`;
  for (let w = 0; w < Math.min(availableParallelism(), jobs.length); w++) {
    const child = fork(here, ['worker'], { cwd: root });
    const give = () => (next < jobs.length ? child.send({ i: next, job: jobs[next++] }) : child.kill());
    child.on('message', (m) => {
      if (m.answer) {
        out[m.i] = m.answer;
        if (++done === jobs.length) for (const r of out.flat()) console.log(`${r.v.padEnd(5)}${r.m.padEnd(16)} won ${share(r.won / r.n).padStart(4)}  rounds ${r.rounds} (wins ${r.wr})  camp ${r.camp.toFixed(1)}  fell ${r.fell.toFixed(1)}  top piece ${share(r.top)}  best strike ${share(r.best)}  ${r.tops}  ${r.notes}`);
      }
      give();
    });
  }
}
