// Plays many fights of ?try=giant-die with scripted players and prints how they did.
//   node tools/giant-die.mjs [fights] [bar=200]
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
const p = await server.ssrLoadModule('/src/explore/giant-die/players.ts');
const fights = Number(process.argv[2]) || 1000;
// Any numbers of D to try instead, such as bar=200.
const { D } = await server.ssrLoadModule('/src/explore/giant-die/rules.ts');
for (const x of process.argv.slice(3)) D[x.split('=')[0]] = Number(x.split('=')[1]);
const players = {
  'Plans and saves': p.planner, 'Plans, saves nothing': p.spender, 'Matches signs only': p.matcher, 'Repeats its best five': p.repeater, 'Waits for its best five': p.waiter,
  'Same five, same sides': p.copier,
  'Plans, only harm': p.only(-1, p.planner), 'Plans, only soothing': p.only(1, p.planner),
};
for (const [name, player] of Object.entries(players)) {
  const all = Array.from({ length: fights }, (_, i) => p.playOut(i + 1, player));
  const won = all.filter((x) => x.won);
  const turns = won.map((x) => x.turns).sort((a, b) => a - b);
  const at = (q) => turns[Math.floor(turns.length * q)] ?? '-';
  const mean = (f, of = all) => (of.reduce((n, x) => n + f(x), 0) / (of.length || 1)).toFixed(1);
  console.log(`${name.padEnd(24)} won ${((won.length / fights) * 100).toFixed(1).padStart(5)}%  turns ${at(0.1)}/${at(0.5)}/${at(0.9)}  buildings left ${mean((x) => x.left)}  hits ${mean((x) => x.hits)}  biggest strike ${mean((x) => Math.max(...x.pulls))}  brought down ${((all.filter((x) => x.over === 'down').length / (won.length || 1)) * 100).toFixed(0)}%`);
  if (name === 'Plans and saves') {
    const uses = {};
    for (const x of all) for (const [id, n] of Object.entries(x.uses)) uses[id] = (uses[id] ?? 0) + n / fights;
    console.log('   uses a fight:', Object.entries(uses).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${n.toFixed(1)}`).join(', '));
  }
}
await server.close();
