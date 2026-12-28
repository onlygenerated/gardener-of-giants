import { useMemo } from 'react';
import { CampArt, GROUND, Giant, Growth, PlaceArt, SquadToken, type SpotKind } from './art';
import { useValley } from './valleys';
import { ALL, HEIGHT, SIZE, WIDTH, spot, type Land } from './land';

export interface Mark {
  id: number;
  hex: number;
  kind: SpotKind;
  label: string;
  /** Paying camp every day. */
  held?: boolean;
  spent?: boolean;
  lost?: boolean;
  tag?: string;
}

const corners = Array.from({ length: 6 }, (_, i) => {
  const a = (i * Math.PI) / 3;
  return `${(SIZE * Math.cos(a)).toFixed(1)},${(SIZE * Math.sin(a)).toFixed(1)}`;
}).join(' ');
const move = (h: number) => {
  const p = spot(h);
  return `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
};

interface Props {
  land: Land;
  seen: (h: number) => boolean;
  marks: Mark[];
  squad: number;
  crew: number;
  giant: number;
  picked: number | null;
  onPick(hex: number): void;
  route: number[];
  pops: { id: number; hex: number; text: string; bad?: boolean; burst?: boolean }[];
  /** Hexes drawn with a ring, such as the reach of old bones. */
  ring?: (h: number) => boolean;
}

export function Valley({ land, seen, marks, squad, crew, giant, picked, onPick, route, pops, ring }: Props) {
  const look = useValley();
  const taken = new Set(marks.map((m) => m.hex).concat(land.camp));
  const seenKey = ALL.map((h) => (seen(h) ? 1 : 0)).join('');
  const ground = useMemo(
    () => (
      <>
        {ALL.map((h) => {
          const p = spot(h);
          const known = seenKey[h] === '1';
          const g = land.ground[h];
          const [a, b] = look.tint[g] ?? GROUND[g];
          return (
            <g key={h} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`} onClick={() => onPick(h)}>
              <polygon points={corners} fill={known ? ((h * 7) % 3 ? a : b) : look.fog[(h * 5) % 3]} stroke={known ? '#6a604f66' : '#6a604f2e'} strokeWidth="1" />
              {known ? <Growth ground={g} n={h} quiet={taken.has(h)} /> : (h * 5) % 4 === 0 && <path d="M-9 2 q4 -5 8 -1 q5 -4 9 1" stroke="#6a604f55" strokeWidth="1.3" fill="none" />}
            </g>
          );
        })}
      </>
    ),
    // The rest follows from these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [land, seenKey, onPick, look],
  );
  const trail = land.path.slice(0, giant + 1);
  const ahead = land.path.slice(giant, giant + 5);
  const line = (hs: number[]) => hs.map((h) => `${spot(h).x},${spot(h).y}`).join(' ');
  return (
    <svg className="paths-map" viewBox={`-2 -2 ${WIDTH + 4} ${HEIGHT + 4}`} role="img" aria-label="The valley">
      {ground}
      {ring && ALL.filter(ring).map((h) => <polygon key={h} points={corners} transform={`translate(${spot(h).x} ${spot(h).y})`} fill="#f3ecdc44" stroke="#f3ecdc" strokeWidth="2" pointerEvents="none" />)}
      <g pointerEvents="none" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {trail.map((h, i) => i < giant && <g key={i} transform={`translate(${spot(h).x} ${spot(h).y})`} fill="#5b463566"><ellipse cx="-9" cy="5" rx="6.5" ry="5" /><ellipse cx="9" cy="-4" rx="6.5" ry="5" /></g>)}
        {ahead.length > 1 && <polyline points={line(ahead)} stroke="#a8432a" strokeWidth="3" strokeDasharray="1 8" />}
        {marks.filter((m) => m.held).map((m) => <line key={m.id} x1={spot(m.hex).x} y1={spot(m.hex).y} x2={spot(land.camp).x} y2={spot(land.camp).y} stroke="#8a6844" strokeWidth="2.4" strokeDasharray="5 5" opacity="0.55" />)}
        {route.length > 0 && <polyline points={line([squad, ...route])} stroke="#2b2620" strokeWidth="3.4" strokeDasharray="2 7" />}
      </g>
      <g transform={`translate(${spot(land.camp).x} ${spot(land.camp).y})`} onClick={() => onPick(land.camp)}><polygon points={corners} fill="#e9d9ae" stroke="#2b2620" strokeWidth="2" /><g transform="translate(0 -1)"><CampArt /></g><text className="paths-label" y="22">Camp</text></g>
      {marks.map((m) => {
        const p = spot(m.hex);
        if (!seen(m.hex)) return null;
        return (
          <g key={m.id} transform={`translate(${p.x} ${p.y})`} className={`paths-mark${m.lost ? ' is-lost' : ''}${m.spent ? ' is-spent' : ''}`} onClick={() => onPick(m.hex)}>
            <polygon points={corners} fill={m.held ? '#cfe0a6' : '#f3ecdc'} fillOpacity={m.lost ? 0.25 : 0.72} stroke={m.held ? '#4c6b3f' : '#2b2620'} strokeWidth={m.held ? 2.6 : 1.4} />
            {m.lost ? <path d="M-10 6 L-2 -4 L4 3 L11 -6 M-12 9 H12" stroke="#5b4635" strokeWidth="2.4" fill="none" /> : <g transform="translate(0 -4) scale(.92)"><PlaceArt kind={m.kind} /></g>}
            <text className="paths-label" y="21">{m.lost ? 'Trampled' : m.label}</text>
            {m.tag && !m.lost && <g transform="translate(15 -17)"><circle r="7.5" fill="#fff8ea" stroke="#a8432a" strokeWidth="1.5" /><text className="paths-tag" y="3.4">{m.tag}</text></g>}
          </g>
        );
      })}
      <Air kind={look.air} />
      {picked !== null && <polygon points={corners} transform={`translate(${spot(picked).x} ${spot(picked).y})`} fill="none" stroke="#b5642f" strokeWidth="4" pointerEvents="none" />}
      <g className="paths-token" style={{ transform: move(squad) }} pointerEvents="none"><g transform="translate(0 -3)"><SquadToken n={crew} /></g></g>
      <g className="paths-token paths-token-giant" style={{ transform: move(land.path[giant]) }} pointerEvents="none"><g transform="translate(-39 -48) scale(.3)"><Giant /></g></g>
      {pops.map((p, i) => {
        const { x, y } = spot(p.hex);
        if (p.burst) return <g key={p.id} transform={`translate(${x} ${y})`} pointerEvents="none"><g className="paths-clash"><path d="M0 -30 L7 -12 L25 -19 L15 -3 L30 8 L11 9 L9 28 L-3 13 L-20 24 L-14 7 L-31 1 L-14 -6 L-19 -23 L-5 -13Z" fill="#f2c14e" stroke="#a8432a" strokeWidth="2.4" /><path d="M-11 11 L11 -11 M-11 -11 L11 11" stroke="#2b2620" strokeWidth="3.4" strokeLinecap="round" /></g></g>;
        // Several at once climb one after another.
        let nth = 0;
        for (let k = i - 1; k >= 0 && pops[k].hex === p.hex; k--) if (!pops[k].burst) nth++;
        return <text key={p.id} className={`paths-pop${p.bad ? ' is-bad' : ''}`} style={{ animationDelay: `${(nth % 3) * 0.45}s` }} x={Math.max(64, Math.min(WIDTH - 64, x))} y={y - 10 - (nth % 3) * 15}>{p.text}</text>;
      })}
    </svg>
  );
}

/** What drifts over the whole valley. */
function Air({ kind }: { kind: 'mist' | 'rain' | 'dust' | 'wind' | 'silk' }) {
  const n = { mist: 6, rain: 34, dust: 26, wind: 7, silk: 12 }[kind];
  return (
    <g className={`paths-air is-${kind}`} pointerEvents="none">
      {Array.from({ length: n }, (_, i) => {
        const x = (i * 137) % WIDTH;
        const y = (i * 211) % HEIGHT;
        const style = { animationDelay: `${-(i * 0.73) % 9}s` };
        if (kind === 'mist') return <ellipse key={i} style={style} cx={x} cy={y} rx="120" ry="26" fill="#f2f6ec" opacity=".3" />;
        if (kind === 'rain') return <path key={i} style={style} d={`M${x} ${y} l-5 17`} stroke="#eaf4f6" strokeWidth="1.3" opacity=".6" />;
        if (kind === 'dust') return <circle key={i} style={style} cx={x} cy={y} r={1 + (i % 3) * 0.7} fill="#8c3f2a" opacity=".5" />;
        if (kind === 'wind') return <path key={i} style={style} d={`M${x} ${y} q30 -9 56 0 q14 6 6 13 q-8 3 -8 -5`} stroke="#fff" strokeWidth="1.7" fill="none" opacity=".6" strokeLinecap="round" />;
        return <path key={i} style={style} d={`M${x} ${y} q12 -10 24 0 q12 9 26 -2`} stroke="#fffdf4" strokeWidth="1.5" fill="none" opacity=".9" strokeLinecap="round" />;
      })}
    </g>
  );
}
