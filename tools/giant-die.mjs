// Plays many fights of ?try=giant-die with scripted players, one process for each, and prints how they did.
//   node tools/giant-die.mjs [fights] [health=300] [players=killer,simple] [items]
// Any numbers of D, WORTH or PRICE can be tried. With `items` it also says how each item did.
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const fights = Number(args.find((x) => /^\d+$/.test(x))) || 400;
const mine = args.find((x) => x.startsWith('player='))?.slice(7);
const names = {
  killer: 'Kills', still: 'Kills, never moves anyone', blind: 'Kills, ignores strengths', bare: 'Kills, never uses silk', spender: 'Kills, saves no items', simple: 'Moves, ignores the order', thrifty: 'The same, but saves items',
  taker: 'Kills, captures if it can', wait2: 'Waits, kills at 2 buildings', wait0: 'Waits to the last', matcher: 'Matches weak spots only', repeater: 'Repeats its best five',
};

if (!mine) {
  const only = args.find((x) => x.startsWith('players='))?.slice(8).split(',') ?? Object.keys(names);
  const todo = [...only];
  const out = {};
  await Promise.all(Array.from({ length: Number(args.find((x) => x.startsWith('jobs='))?.slice(5)) || availableParallelism() }, async () => {
    for (let id = todo.shift(); id; id = todo.shift())
      out[id] = await new Promise((done) => execFile(process.execPath, [fileURLToPath(import.meta.url), ...args, `player=${id}`], (e, text, err) => done(text || err || String(e))));
  }));
  for (const id of only) process.stdout.write(out[id]);
} else {
  const { createServer } = await import('vite');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  const p = await server.ssrLoadModule('/src/explore/giant-die/players.ts');
  const { D } = await server.ssrLoadModule('/src/explore/giant-die/rules.ts');
  for (const [k, v] of args.map((x) => x.split('='))) for (const at of [D, p.WORTH, p.PRICE]) if (k in at) at[k] = Number(v);
  const player = mine === 'wait2' ? p.catcher(2) : mine === 'wait0' ? p.catcher(0) : p[mine];
  const all = Array.from({ length: fights }, (_, i) => p.playOut(i + 1, player));
  const turns = all.filter((x) => x.over !== 'lost').map((x) => x.turns).sort((a, b) => a - b);
  const at = (q) => turns[Math.floor(turns.length * q)] ?? '-';
  const part = (over) => `${((all.filter((x) => x.over === over).length / fights) * 100).toFixed(1).padStart(5)}%`;
  const mean = (f) => (all.reduce((n, x) => n + f(x), 0) / fights).toFixed(1);
  console.log(`${names[mine].padEnd(28)} killed ${part('killed')}  captured ${part('captured')}  lost ${part('lost')}  turns ${at(0.1)}/${at(0.5)}/${at(0.9)}  buildings ${mean((x) => x.left)}  out ${mean((x) => x.out)}  wounds ${mean((x) => x.wounds)}  stuns ${mean((x) => x.stuns)}  moves ${mean((x) => x.moved)}  extra buildings lost ${mean((x) => x.extra)}`);
  if (args.includes('items')) {
    const won = all.filter((x) => x.over !== 'lost');
    const avg = (xs, f) => xs.reduce((n, x) => n + f(x), 0) / (xs.length || 1);
    const rows = [...all[0].satchel, ...all.flatMap((x) => x.satchel)].filter((x, i, a) => a.indexOf(x) === i).map((id) => {
      const [w, wo] = [all.filter((x) => x.satchel.includes(id)), all.filter((x) => !x.satchel.includes(id))];
      const mine = won.filter((x) => x.satchel.includes(id));
      return { id, strikes: avg(mine.flatMap((x) => x.used), (u) => u.includes(id)), last: avg(mine, (x) => x.used.at(-1).includes(id)), harm: avg(w, (x) => x.harm[id] ?? 0), gain: avg(w, (x) => x.left) - avg(wo, (x) => x.left) };
    }).sort((a, b) => b.gain - a.gain);
    for (const r of rows) console.log(`  ${r.id.padEnd(7)} in ${(r.strikes * 100).toFixed(0).padStart(3)}% of strikes, ${(r.last * 100).toFixed(0).padStart(3)}% of last strikes, ${r.harm.toFixed(0).padStart(4)} harm a fight, ${r.gain >= 0 ? '+' : ''}${r.gain.toFixed(2)} buildings with it`);
  }
  await server.close();
}
