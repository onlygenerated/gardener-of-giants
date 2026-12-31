// Plays many fights of ?try=giant-die with scripted players and prints how they did.
//   node tools/giant-die.mjs [fights] [bar=200]
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
const p = await server.ssrLoadModule('/src/explore/giant-die/players.ts');
const fights = Number(process.argv[2]) || 1000;
// Any numbers of D to try instead, such as bar=200.
const { D, ITEMS } = await server.ssrLoadModule('/src/explore/giant-die/rules.ts');
for (const x of process.argv.slice(3).filter((x) => x.includes('='))) D[x.split('=')[0]] = Number(x.split('=')[1]);
const players = {
  'Kills, silk on attacks': p.killer, 'Kills, never uses silk': p.bare, 'Kills, saves no items': p.spender,
  'Kills, captures if it can': p.taker, 'Waits to capture': p.catcher(2, 2), 'Waits, uses no silk before': p.catcher(4, 2), 'Waits to the last': p.catcher(2, 0),
  'Matches signs only': p.matcher, 'Repeats its best five': p.repeater,
};
for (const [name, player] of Object.entries(players)) {
  const all = Array.from({ length: fights }, (_, i) => p.playOut(i + 1, player));
  const won = all.filter((x) => x.over !== 'lost');
  const turns = won.map((x) => x.turns).sort((a, b) => a - b);
  const at = (q) => turns[Math.floor(turns.length * q)] ?? '-';
  const part = (over) => `${((all.filter((x) => x.over === over).length / fights) * 100).toFixed(1).padStart(5)}%`;
  const mean = (f, of = all) => (of.reduce((n, x) => n + f(x), 0) / (of.length || 1)).toFixed(1);
  console.log(`${name.padEnd(27)} killed ${part('killed')}  captured ${part('captured')}  lost ${part('lost')}  turns ${at(0.1)}/${at(0.5)}/${at(0.9)}  buildings left ${mean((x) => x.left)} (when won ${mean((x) => x.left, won)})  hits ${mean((x) => x.hits)}`);
  if (process.argv.includes('uses')) console.log('   ', ITEMS.map(({ id }) => `${id} ${mean((x) => x.uses[id] ?? 0)}`).join(', '));
}
await server.close();
