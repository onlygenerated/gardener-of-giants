// Runs the scripted players of the full run over many maps, on all cores (tests/choices).
//   npm run choices              the five choices, and the plain runs next to them (about 12 minutes on 4 cores)
//   npm run choices -- 20        the same on 20 maps
//   npm run choices -- odds      fights a sample of runs for real and writes tests/choices/odds.json (about half an hour)
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const here = fileURLToPath(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));

async function load() {
  const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  return { server, jobs: await server.ssrLoadModule('/tests/choices/jobs.ts') };
}

/** Does every job, each in whichever worker is free, and gives the answers back in the order of the jobs. */
function spread(name, jobs) {
  const out = [];
  let [next, done] = [0, 0];
  return new Promise((resolve, reject) => {
    if (!jobs.length) resolve(out);
    for (let w = 0; w < Math.min(availableParallelism(), jobs.length); w++) {
      const child = fork(here, ['worker'], { cwd: root });
      const give = () => (next < jobs.length ? child.send({ name, i: next, job: jobs[next++] }) : child.kill());
      child.on('message', (m) => {
        if (m.ready) return give();
        if (m.error) return reject(new Error(m.error));
        out[m.i] = m.answer;
        done++;
        if (process.stderr.isTTY || done % 50 === 0) process.stderr.write(`${done} of ${jobs.length}\n`);
        if (done === jobs.length) resolve(out);
        give();
      });
    }
  });
}

if (process.argv[2] === 'worker') {
  const { jobs } = await load();
  process.on('message', ({ name, i, job }) => {
    try {
      process.send({ i, answer: jobs[name](job) });
    } catch (e) {
      process.send({ error: String(e?.stack ?? e) });
    }
  });
  process.send({ ready: true });
} else {
  const { server, jobs } = await load();
  await jobs.main(process.argv.slice(2), spread, (file, text) => import('node:fs').then((fs) => fs.writeFileSync(new URL(`../${file}`, import.meta.url), text)));
  await server.close();
}
