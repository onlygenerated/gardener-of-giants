import { hexOf, worldOf } from '../../econ/world';
import type { Hex, Point } from '../../hex/hex';
import { Figure } from './Figure';
import type { Kind } from './figures';
import { RUN, daysToCamp, defensesOf, giantHex, isAwake, pathAhead, type RunEcon } from './giant';
import { Ink } from './Mark';
import type { MachineId } from './parts';

export const MACHINE_KIND: Record<MachineId, Kind> = { ballista: 'ballista', thrower: 'mortar', snare: 'winch', ram: 'ballista', pot: 'mortar', gong: 'winch', loom: 'winch' };

/** What a run draws over the land: the giant, the way it came, the way the Ranger says it will go, what it flattened, and machines. */
export function Land({ s, at, size }: { s: RunEcon; at(h: Hex): Point; size: number }) {
  const { places } = worldOf(s.seed);
  const spot = (i: number) => at(hexOf(i));
  const line = (all: number[]) => all.map(spot).map((p) => `${p.x},${p.y}`).join(' ');
  const awake = isAwake(s);
  const ahead = awake ? pathAhead(s) : [];
  const perDay = awake ? (s.run.path.length - 2 - s.run.done) / Math.max(0.01, daysToCamp(s)) : 1;
  // Its way is drawn only over ground the squad knows: out in the dark it means nothing.
  const known: number[][] = [[]];
  for (const i of ahead.length ? [giantHex(s), ...ahead] : []) {
    if (s.explored[i]) known[known.length - 1].push(i);
    else if (known[known.length - 1].length) known.push([]);
  }
  const shown = known.filter((run) => run.length > 1);
  const end = shown.at(-1)?.at(-1);
  const daysAway = end === undefined ? 0 : Math.round((ahead.indexOf(end) + 1) / perDay);
  const bases = [...new Set(s.run.machines.map((m) => m.at))];
  const guarded = s.run.over ? [] : [...new Set(defensesOf(s).map((d) => d.at))];
  return (
    <>
      <svg className="run-land" aria-hidden="true">
        {guarded.map((base) => {
          const { q, r } = hexOf(base);
          const n = RUN.reach + 0.5;
          return <polygon key={base} points={[[n, 0], [0, n], [-n, n], [-n, 0], [0, -n], [n, -n]].map(([a, b]) => at({ q: q + a, r: r + b })).map((p) => `${p.x},${p.y}`).join(' ')} className="run-reach" strokeWidth={size * 0.09} strokeDasharray={`${size * 0.35} ${size * 0.25}`} />;
        })}
        {s.run.trampled.filter((id) => s.explored[places[id].at] && (awake || places[id].at !== s.run.lair)).map((id) => {
          const p = spot(places[id].at);
          return <path key={id} d={`M${p.x - size * 0.6} ${p.y}q${size * 0.3} ${-size * 0.3} ${size * 0.6} 0t${size * 0.6} 0M${p.x - size * 0.4} ${p.y + size * 0.3}l${size * 0.3} ${-size * 0.12}M${p.x + size * 0.1} ${p.y + size * 0.3}l${size * 0.35} ${-size * 0.1}`} className="run-flat" strokeWidth={size * 0.12} />;
        })}
        {awake && s.run.done > 0 && <polyline points={line(s.run.path.slice(0, s.run.done + 1))} className="run-trail" strokeWidth={size * 0.9} />}
        {shown.map((run) => (
          <polyline key={run[0]} points={line(run)} className="run-ahead" strokeWidth={size * 0.16} strokeDasharray={`${size * 0.05} ${size * 0.42}`} />
        ))}
        {end !== undefined && (
          <text x={spot(end).x} y={spot(end).y - size * 0.4} fontSize={size * 0.62} className="run-when">
            {Math.max(1, daysAway)} {daysAway > 1 ? 'days' : 'day'}
          </text>
        )}
      </svg>
      {bases.map((base) =>
        s.run.machines.filter((m) => m.at === base).map((m, i) => (
          <div key={`${base} ${i}`} className="run-spot" style={{ transform: `translate(${spot(base).x + size * (0.9 * i - 0.7)}px, ${spot(base).y + size * 0.75}px)` }}>
            <Figure kind={m.left > 0 ? 'site' : MACHINE_KIND[m.id]} unit={size * 0.65} still pose={{ side: 'us', built: 0.5 }} />
          </div>
        )),
      )}
      {guarded.map((base) =>
        defensesOf(s, base).map((d, i) => (
          <div key={`d${base} ${i}`} className={`run-spot run-guard${d.left ? ' is-building' : ''}`} style={{ transform: `translate(${spot(base).x + size * (0.95 * i - 0.95)}px, ${spot(base).y - size * 1.55}px)` }}>
            <Ink id={d.id} size={size * 0.9} />
          </div>
        )),
      )}
      {awake && !s.run.over && (
        <div className="run-spot is-giant" style={{ transform: `translate(${spot(giantHex(s)).x}px, ${spot(giantHex(s)).y}px)` }}>
          <div className="run-far">
            <Figure kind={s.run.kind} unit={size * 1.45} pose={{ walking: !s.run.arrived }} />
          </div>
        </div>
      )}
    </>
  );
}
