import type { ReactNode } from 'react';
import type { Ground } from './land';
import type { Good, PersonId, PlaceKind } from './roads';

// Everything drawn in this sandbox: ink outlines over flat washes, no picture files.

const INK = '#2b2620';
const P = (d: string, fill: string, w = 1.4, stroke = INK) => <path d={d} fill={fill} stroke={stroke} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />;

export const GROUND: Record<Ground, [string, string]> = {
  meadow: ['#dfe0ae', '#c9d08f'],
  wood: ['#9fb783', '#7f9d68'],
  reeds: ['#c9cf98', '#a8b878'],
  rock: ['#cfc5b0', '#b5a98f'],
  water: ['#a5c6c4', '#83aeb0'],
  moor: ['#d3b9a6', '#bf9f8c'],
};

const tree = (x: number, y: number, s: number, k: number, dark = '#54754a', light = '#8cae67') => (
  <g key={k} transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-1 0 L-1 -6 L1 -6 L1 0Z" fill="#6d5136" />
    <path d="M-7 -5 Q-9 -12 -3 -13 Q0 -19 4 -13 Q9 -11 7 -5 Q0 -3 -7 -5Z" fill={dark} stroke={INK} strokeWidth="0.9" />
    <path d="M-4 -8 Q-5 -12 -1 -12 Q1 -15 3 -12 Q1 -9 -4 -8Z" fill={light} />
  </g>
);

/** Small things growing on a hex. `n` varies them. */
export function Growth({ ground, n, quiet }: { ground: Ground; n: number; quiet: boolean }): ReactNode {
  const j = (k: number) => ((n * 37 + k * 53) % 11) - 5;
  if (quiet) return null;
  switch (ground) {
    case 'wood':
      return <>{tree(-11 + j(1) * 0.4, -3, 0.85, 1)}{tree(9 + j(2) * 0.4, 1, 1, 2, '#4a6b45')}{tree(-3 + j(3) * 0.5, 14, 1.05, 3)}</>;
    case 'meadow':
      return (
        <g stroke="#7f8f52" strokeWidth="1.1" fill="none" strokeLinecap="round">
          <path d={`M${-12 + j(1)} 6 q1 -5 0 -7 M${-9 + j(1)} 6 q0 -4 2 -6 M${8 + j(2)} -5 q0 -4 -2 -6 M${10 + j(2)} -5 q1 -4 2 -5`} />
          {n % 3 === 0 && <><circle cx={j(4)} cy="12" r="1.7" fill="#d58f5a" stroke="none" /><circle cx={6 + j(4)} cy="9" r="1.4" fill="#f3ecdc" stroke="none" /></>}
        </g>
      );
    case 'reeds':
      return (
        <g stroke="#5f7444" strokeWidth="1.3" fill="none" strokeLinecap="round">
          {[-13, -8, -3, 5, 10, 14].map((x, i) => <path key={x} d={`M${x} ${10 + (i % 3) * 2} q${j(i) * 0.4} -9 ${j(i) * 0.5} -${15 + (i % 2) * 5}`} />)}
          <path d="M-8 -6 v-4 M10 -9 v-4" stroke="#7a4f30" strokeWidth="3" />
        </g>
      );
    case 'rock':
      return <>{P(`M-15 9 L-12 -4 L-4 -8 L2 0 L1 9Z`, '#aea38e', 1)}{P(`M1 11 L5 -1 L11 -3 L16 5 L15 11Z`, '#9b907c', 1)}<path d="M-12 -4 L-7 1 L-4 -8" fill="none" stroke="#f3ecdc" strokeWidth="1" /></>;
    case 'water':
      return (
        <g className="paths-ripple" stroke="#f3f6ec" strokeWidth="1.4" fill="none" strokeLinecap="round">
          <path d={`M${-14 + j(1) * 0.5} -5 q4 -3 8 0 q4 3 8 0`} /><path d={`M${-6 + j(2) * 0.5} 7 q4 -3 8 0 q4 3 8 0`} />
        </g>
      );
    case 'moor':
      return (
        <g stroke="#7d5a4b" strokeWidth="1.1" fill="#a06f7a">
          <path d={`M${-10 + j(1) * 0.5} 8 q-1 -8 -4 -11 M${-10 + j(1) * 0.5} 8 q2 -6 5 -8`} fill="none" />
          <circle cx={-14 + j(1) * 0.5} cy="-4" r="2.2" stroke="none" /><circle cx={-5 + j(1) * 0.5} cy="-1" r="1.8" stroke="none" />
          <path d={`M${10 + j(2) * 0.5} 0 q0 -5 2 -8`} fill="none" /><circle cx={12 + j(2) * 0.5} cy="-9" r="2" stroke="none" />
        </g>
      );
  }
}

export type SpotKind = PlaceKind | 'grove' | 'bones' | 'standing';

/** A place's picture, drawn around 0,0 about 40 across. */
export function PlaceArt({ kind }: { kind: SpotKind }): ReactNode {
  switch (kind) {
    case 'orchard':
      return <>{tree(-8, 6, 1.15, 1)}{tree(8, 8, 1.3, 2, '#5d8049', '#a3c273')}{[[-11, -4], [-5, -7], [4, -6], [10, -3], [8, -9], [13, 0]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2" fill="#d2653a" stroke={INK} strokeWidth="0.7" />)}</>;
    case 'thicket':
      return <>{[-13, -7, 0, 7, 13].map((x, i) => <g key={x}>{P(`M${x - 1.5} 9 L${x - 1} -8 L${x + 1.5} -8 L${x + 2} 9Z`, '#8a6844', 0.9)}{P(`M${x - 6} -4 Q${x} ${-21 - (i % 2) * 4} ${x + 6} -4 Q${x} -1 ${x - 6} -4Z`, i % 2 ? '#3f6241' : '#567b4c', 1)}</g>)}<path d="M-17 9 q4 -6 8 0 q4 -6 8 0 q4 -6 8 0 q4 -6 8 0" fill="none" stroke="#6b3e33" strokeWidth="1.6" /></>;
    case 'quarry':
      return <>{P('M-18 9 L-15 -9 L-2 -12 L15 -8 L18 9Z', '#a99d88', 1.3)}{P('M-10 9 L-8 0 L5 -2 L12 9Z', '#6e6455', 1)}{P('M-16 11 L-14 5 L-7 5 L-6 11Z', '#d9cfb9', 1)}{P('M5 12 L7 6 L14 7 L15 12Z', '#c8bca4', 1)}<path d="M-14 -4 L-4 -6 M2 -7 L14 -3" stroke={INK} strokeWidth="0.8" /></>;
    case 'vein':
      return <>{P('M-17 10 L-9 -13 L4 -15 L17 10Z', '#8f8577', 1.3)}<path d="M-6 9 L-3 0 L-7 -6 L1 -13 M-3 0 L6 5 L10 10" fill="none" stroke="#b34a25" strokeWidth="3.4" strokeLinecap="round" /><path d="M-6 9 L-3 0 L-7 -6 L1 -13" fill="none" stroke="#eba063" strokeWidth="1.1" /></>;
    case 'den':
      return <>{P('M-18 10 Q-17 -13 0 -14 Q17 -13 18 10Z', '#7c6a52', 1.4)}{P('M-10 10 Q-10 -6 0 -6 Q10 -6 10 10Z', '#231d19', 1)}<circle cx="-4" cy="2" r="1.7" fill="#f2c14e" /><circle cx="4" cy="2" r="1.7" fill="#f2c14e" />{P('M-10 10 L-8 5 L-6 10 L-3 6 L-1 10', '#f3ecdc', 0.8)}</>;
    case 'corpse':
      return <>{P('M-20 10 Q-18 -6 -6 -10 Q10 -14 20 10Z', '#7f9467', 1.4)}{[-10, -3, 4, 11].map((x, i) => <path key={x} d={`M${x} 10 Q${x - 7} -${10 + (i % 3)} ${x + 3} -${17 - i}`} fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />)}{[-10, -3, 4, 11].map((x, i) => <path key={-x - 50} d={`M${x} 10 Q${x - 7} -${10 + (i % 3)} ${x + 3} -${17 - i}`} fill="none" stroke="#f3ecdc" strokeWidth="2.8" strokeLinecap="round" />)}</>;
    case 'bones':
      return <>{P('M-16 8 Q-14 -8 0 -9 Q12 -8 12 2 L17 5 L11 9 L-2 8Z', '#f3ecdc', 1.4)}<circle cx="2" cy="0" r="3" fill={INK} /><path d="M12 -5 Q18 -10 15 -16 M-8 -7 Q-16 -11 -14 -17" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" /><path d="M12 -5 Q18 -10 15 -16 M-8 -7 Q-16 -11 -14 -17" fill="none" stroke="#e4d8bd" strokeWidth="2" strokeLinecap="round" /></>;
    case 'standing':
      return <>{P('M-9 11 L-11 -10 Q-7 -20 3 -19 Q10 -16 9 -4 L11 11Z', '#b7b3a4', 1.5)}{P('M-19 11 L-17 2 L-11 1 L-10 11Z', '#9b9789', 1)}<path d="M-4 -11 L4 -12 M0 -12 L0 3 M-5 -4 L5 -5 M-4 4 Q0 0 4 4" stroke="#a8432a" strokeWidth="1.9" fill="none" strokeLinecap="round" /></>;
    case 'ruins':
      return <>{P('M-17 10 L-17 -8 L-12 -8 L-12 -12 L-7 -12 L-7 10Z', '#c4b79d', 1.2)}{P('M6 10 L6 -14 L11 -14 L11 -6 L17 -6 L17 10Z', '#b3a68c', 1.2)}<path d="M-9 -11 Q0 2 8 -13 M-9 -6 Q0 8 8 -7 M-4 -5 L-3 3 M3 -5 L2 3" fill="none" stroke="#fffdf4" strokeWidth="1.4" /></>;
    case 'traders':
      return <>{P('M-19 10 L-8 -11 L3 10Z', '#eef0ea', 1.4)}{P('M-11 10 L-8 1 L-5 10Z', '#56526a', 0.8)}{P('M-1 10 L9 -7 L19 10Z', '#d9dde0', 1.4)}<path d="M-8 -11 v-6 l6 2 l-6 2" fill="#8d7bb0" stroke={INK} strokeWidth="0.9" /><path className="paths-smoke" d="M12 -9 q-4 -5 0 -9 q4 -4 0 -8" fill="none" stroke="#8f8a9b" strokeWidth="2" strokeLinecap="round" /></>;
    case 'wreck':
      return <>{P('M-16 8 L10 -8 L13 -4 L-12 12Z', '#8a6844', 1.2)}<path d="M0 -16 Q14 -10 15 6" fill="none" stroke={INK} strokeWidth="4" /><path d="M0 -16 Q14 -10 15 6" fill="none" stroke="#b18a5b" strokeWidth="2" /><circle cx="-9" cy="9" r="6" fill="#a98358" stroke={INK} strokeWidth="1.3" /><path d="M-9 3 V15 M-15 9 H-3" stroke={INK} strokeWidth="1" /><path d="M-14 -2 q4 -6 8 -2" stroke="#617a52" strokeWidth="2.5" fill="none" /></>;
    case 'hooks':
      return <>{P('M-12 10 Q-14 -1 -5 -2 Q5 -1 3 10Z', '#a9814f', 1.3)}<path d="M-8 -2 Q-6 -12 4 -10 Q12 -8 12 0 Q12 7 6 6 M12 0 L17 -4" fill="none" stroke={INK} strokeWidth="3.6" strokeLinecap="round" /><path d="M-8 -2 Q-6 -12 4 -10 Q12 -8 12 0 Q12 7 6 6 M12 0 L17 -4" fill="none" stroke="#c9ccc7" strokeWidth="1.5" strokeLinecap="round" /></>;
    case 'ledge':
      return <>{P('M-18 11 L-14 -6 L-6 -13 L16 -13 L10 -6 L13 11Z', '#b9a98c', 1.4)}<path d="M-14 -6 L10 -6 M-4 -5 L-7 10 M4 -5 L5 10" stroke={INK} strokeWidth="0.9" />{P('M2 -13 V-23 L10 -20 L2 -17', '#d5a24a', 1)}</>;
    case 'traveler':
      return <>{P('M-13 10 L-8 6 L-1 9 L-4 12Z', '#8a6844', 1)}<path className="paths-flame" d="M-7 7 Q-12 0 -6 -6 Q-5 -1 -2 -2 Q0 4 -4 7Z" fill="#e0813a" stroke={INK} strokeWidth="0.9" />{P('M3 11 Q4 -4 9 -5 Q14 -4 15 11Z', '#6f7f9a', 1.3)}<circle cx="9" cy="-8" r="4.5" fill="#d3a27c" stroke={INK} strokeWidth="1.2" /></>;
    case 'grove':
      return <>{tree(-6, 8, 1.4, 1, '#7b6a38', '#c79a45')}{tree(9, 9, 1.1, 2, '#6a5f36', '#b98a3b')}<path d="M-6 6 q-1 3 0 5" stroke="#e8942b" strokeWidth="3.5" strokeLinecap="round" /><circle cx="9" cy="8" r="2.4" fill="#e8942b" stroke={INK} strokeWidth="0.7" /></>;
  }
}

export function CampArt() {
  return (
    <>
      {P('M-20 12 L-9 -10 L2 12Z', '#d8b483', 1.5)}{P('M-12 12 L-9 2 L-6 12Z', '#5b4633', 0.8)}{P('M3 12 L12 -5 L21 12Z', '#c99d6a', 1.5)}
      <path className="paths-flame" d="M0 12 Q-4 6 1 1 Q2 5 4 4 Q6 9 3 12Z" fill="#e0813a" stroke={INK} strokeWidth="0.9" />
      {P('M-9 -10 V-20 L1 -17 L-9 -14', '#a8432a', 1)}
    </>
  );
}

export function SquadToken({ n }: { n: number }) {
  return (
    <>
      <ellipse cx="0" cy="9" rx="14" ry="4.5" fill="#2b262055" />
      {[['#a8432a', -7], ['#3f6b8a', 7], ['#617a52', 0]].slice(0, Math.max(1, Math.min(3, n))).map(([c, x]) => (
        <g key={c} transform={`translate(${n === 1 ? 0 : x} ${c === '#617a52' ? 2 : 0})`}>
          {P('M-5 8 Q-5 -4 0 -5 Q5 -4 5 8Z', String(c), 1.3)}
          <circle cx="0" cy="-8" r="4.2" fill="#e2bd98" stroke={INK} strokeWidth="1.3" />
          <path d="M-4.6 -9 Q0 -16 4.6 -9Z" fill={String(c)} stroke={INK} strokeWidth="1" />
        </g>
      ))}
    </>
  );
}

/** The living giant, facing left. Its box is 0 0 260 190. Parts light up when aimed at. */
export function Giant({ walking = true, rider = true, silk = true, crack = false, kneel = false, calm = false, glow }: { walking?: boolean; rider?: boolean; silk?: boolean; crack?: boolean; kneel?: boolean; calm?: boolean; glow?: 'legs' | 'shell' | 'harness' }) {
  const leg = (x: number, back: boolean, i: number) => (
    <g key={i} className={`paths-leg paths-leg-${i % 2}`} style={{ transformOrigin: `${x + 12}px 112px` }}>
      {P(`M${x} 104 Q${x - 4} 140 ${x - 1} 172 Q${x + 12} 180 ${x + 27} 172 Q${x + 24} 138 ${x + 27} 104Z`, back ? '#6d6350' : glow === 'legs' ? '#d08a5f' : '#8d8068', 2)}
      {!back && <path d={`M${x + 3} 124 q10 4 20 0 M${x + 2} 142 q10 4 20 0 M${x + 5} 173 v-6 M${x + 12} 175 v-6 M${x + 19} 173 v-6`} stroke={INK} strokeWidth="1.2" fill="none" />}
      {!back && P(`M${x - 2} 116 Q${x + 4} 126 ${x + 9} 117 Q${x + 14} 130 ${x + 20} 117 Q${x + 25} 124 ${x + 28} 114 L${x + 26} 104 L${x} 104Z`, '#7f9a62', 1.2)}
    </g>
  );
  return (
    <g className={`paths-giant${walking ? ' is-walking' : ''}${kneel ? ' is-kneeling' : ''}`}>
      <ellipse cx="135" cy="176" rx="108" ry="9" fill="#2b262038" />
      {leg(88, true, 1)}{leg(182, true, 2)}
      <g className="paths-bulk">
        {/* neck and head */}
        <g className="paths-neck">
          {P('M74 70 Q48 62 30 74 Q8 78 6 94 Q6 106 22 108 Q36 112 48 108 Q62 118 84 116Z', '#9a8b70', 2.2)}
          <path d="M8 98 Q20 102 34 98" fill="none" stroke={INK} strokeWidth="1.6" />
          <path d="M36 74 Q40 52 24 42 M44 70 Q54 52 46 36" fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round" />
          <path d="M36 74 Q40 52 24 42 M44 70 Q54 52 46 36" fill="none" stroke="#e8dcc0" strokeWidth="5.4" strokeLinecap="round" />
          <circle cx="25" cy="86" r="5" fill={calm ? '#7fc4a0' : '#e6b23f'} stroke={INK} strokeWidth="1.6" />
          <circle cx="24" cy="86" r="1.9" fill={INK} />
          <path d={calm ? 'M19 81 q6 3 12 0' : 'M18 79 L31 82'} stroke={INK} strokeWidth="2.4" fill="none" />
          {P('M52 109 Q56 124 61 112 Q66 128 72 114 Q77 124 82 115 L80 106 L54 103Z', '#7f9a62', 1.2)}
        </g>
        {/* the shell and its garden */}
        {P('M54 112 Q52 46 128 32 Q214 28 238 98 Q242 112 226 120 Q140 134 62 122Z', glow === 'shell' ? '#c98f62' : '#776b53', 2.6)}
        <path d="M80 118 Q82 70 118 38 M126 122 Q126 74 142 34 M176 122 Q178 74 172 38 M66 86 Q140 70 232 84" fill="none" stroke={INK} strokeWidth="1.6" opacity="0.75" />
        {P('M62 78 Q74 44 128 32 Q196 28 222 66 Q206 76 196 66 Q184 82 168 68 Q152 82 138 66 Q122 80 108 66 Q92 84 80 70 Q72 82 62 78Z', '#7f9a62', 1.8)}
        <path d="M84 56 Q104 40 128 38" stroke="#b6ca86" strokeWidth="4" fill="none" strokeLinecap="round" />
        {crack && <path d="M120 122 L128 104 L120 94 L136 80 L130 68 M136 80 L152 88 L160 104" fill="none" stroke="#2b1410" strokeWidth="4" strokeLinejoin="round" />}
        {crack && <path d="M120 122 L128 104 L120 94 L136 80 L130 68" fill="none" stroke="#e0813a" strokeWidth="1.5" />}
        {tree(98, 50, 1.6, 1)}{tree(124, 38, 2.2, 2, '#4a6b45')}{tree(152, 36, 1.7, 3)}{tree(178, 42, 2.1, 4, '#4f7550')}{tree(204, 56, 1.4, 5)}
        <path d="M100 120 q-3 14 1 20 M146 124 q4 12 0 22 M196 120 q-3 12 2 18" stroke="#617a52" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        {P('M232 98 Q254 104 252 122 Q246 114 230 114Z', '#9a8b70', 1.8)}
        {silk && (
          <g className={glow === 'harness' ? 'paths-silk is-lit' : 'paths-silk'} fill="none" stroke="#fffdf0" strokeWidth={glow === 'harness' ? 3 : 1.9}>
            <path d="M28 46 Q56 54 82 44 M46 40 Q64 46 82 44 M30 100 Q58 84 82 44 M48 107 Q70 90 82 44 M82 44 Q140 62 226 92" />
          </g>
        )}
        {rider && (
          <g className="paths-rider">
            {P('M74 48 Q74 28 82 26 Q91 28 91 48Z', '#e9ebe6', 1.6)}<circle cx="82" cy="22" r="5.6" fill="#c7a184" stroke={INK} strokeWidth="1.5" />{P('M75 21 Q82 9 90 21 Q82 17 75 21Z', '#8d7bb0', 1.3)}
          </g>
        )}
      </g>
      {leg(66, false, 3)}{leg(196, false, 4)}
    </g>
  );
}

const LOOK: Record<PersonId, [cloth: string, skin: string, hair: string]> = {
  hunter: ['#617a52', '#c98f68', '#3a2a20'], climber: ['#b5642f', '#e2b48e', '#7a3f22'], brawler: ['#7d4335', '#a8714d', '#2b2620'],
  picker: ['#d9d2c0', '#d6a884', '#c9c5bd'], peddler: ['#8a6da0', '#8c5c40', '#2b2620'], runaway: ['#b9c4cf', '#e6c3a4', '#c39a4e'],
  carpenter: ['#a9814f', '#b67d57', '#5b3a26'], smith: ['#55504a', '#7e5138', '#1f1a17'], gunner: ['#3f6b8a', '#dbab87', '#a14b2a'],
  lookout: ['#d5a24a', '#94633f', '#33241b'], gardener: ['#8fa77a', '#e9c7a6', '#8a8175'],
};
const GEAR: Record<PersonId, ReactNode> = {
  hunter: P('M36 10 Q48 24 36 40 M36 10 L36 40', 'none', 1.8),
  climber: <path d="M34 40 V20 Q34 12 41 13 Q46 15 43 21" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />,
  brawler: P('M35 30 L41 9 Q47 8 46 14 L40 32Z', '#8a6844', 1.4),
  picker: <path d="M33 40 q6 -4 3 -10 q-3 -6 4 -10 q6 -4 2 -11" fill="none" stroke="#8d86a6" strokeWidth="2" />,
  peddler: P('M32 30 Q30 42 39 42 Q48 42 45 30 Q38 26 32 30Z', '#d5a24a', 1.4),
  runaway: P('M33 38 L39 16 L45 38Z', '#eef0ea', 1.3),
  carpenter: <>{P('M37 40 V20 H40 V40Z', '#8a6844', 1.1)}{P('M32 12 H45 V20 H32Z', '#9fa5a2', 1.3)}</>,
  smith: <>{P('M37 40 V18 H40 V40Z', '#8a6844', 1.1)}{P('M30 11 H47 L45 19 H32Z', '#6c6f70', 1.3)}</>,
  gunner: P('M31 26 L47 18 L45 24 L33 31Z', '#b18a5b', 1.3),
  lookout: P('M31 22 L45 14 L47 20 L33 27Z', '#c08a3a', 1.3),
  gardener: <>{P('M39 40 V24', 'none', 2)}{P('M39 28 Q30 24 32 15 Q40 17 39 28 Q46 26 46 18 Q40 18 39 28Z', '#7fa05a', 1.2)}</>,
};

/** Give a size and a place to draw one inside another picture. */
export function Face({ who, hurt, in: put }: { who: PersonId; hurt?: boolean; in?: { x: number; y: number; size: number } }) {
  const [cloth, skin, hair] = LOOK[who];
  const hood = who === 'picker' || who === 'runaway' || who === 'climber';
  return (
    <svg className={put ? undefined : `paths-face${hurt ? ' is-hurt' : ''}`} viewBox="0 0 50 48" aria-hidden="true" {...(put ? { x: put.x, y: put.y, width: put.size, height: put.size } : {})}>
      <rect x="1" y="1" width="48" height="46" rx="9" fill="#efe0bd" />
      {P('M4 47 Q5 32 20 31 Q35 32 37 47Z', cloth, 1.6)}
      {hood && P('M8 28 Q6 7 20 6 Q34 7 32 28 Q26 34 20 33 Q13 34 8 28Z', cloth, 1.6)}
      {P('M11 20 Q11 10 20 10 Q29 10 29 20 Q28 31 20 32 Q12 31 11 20Z', skin, 1.5)}
      {!hood && P('M10 20 Q8 7 20 6 Q32 7 30 20 Q27 13 20 14 Q13 13 10 20Z', hair, 1.4)}
      {hood && <path d="M12 17 Q16 11 20 12 Q25 11 28 17 Q20 13 12 17Z" fill={hair} />}
      <circle cx="16.5" cy="21" r="1.4" fill={INK} /><circle cx="24" cy="21" r="1.4" fill={INK} />
      <path d="M17 26.5 q3 2 6 0" fill="none" stroke={INK} strokeWidth="1.3" strokeLinecap="round" />
      {who === 'brawler' && P('M12 24 Q20 23 28 24 Q27 34 20 35 Q13 34 12 24Z', hair, 1.2)}
      {(who === 'smith' || who === 'gunner') && <path d="M12 17 H29" stroke={who === 'smith' ? '#a8432a' : '#d5a24a'} strokeWidth="3.4" />}
      {(who === 'gardener' || who === 'peddler') && P('M4 13 Q20 7 36 13 Q29 4 20 3 Q11 4 4 13Z', who === 'gardener' ? '#e0c27a' : '#5e4a74', 1.4)}
      {GEAR[who]}
      {hurt && <path d="M11 13 L29 9 L30 13 L11 17Z" fill="#fff8ea" stroke="#a8432a" strokeWidth="1" />}
    </svg>
  );
}

export function Icon({ of }: { of: Good | 'resin' | 'strength' | 'trust' | 'day' | 'trophy' | 'people' | 'danger' | 'law' | 'giant' }) {
  const art: Record<string, ReactNode> = {
    food: <>{P('M12 8 Q4 5 4 13 Q5 21 12 20 Q19 21 20 13 Q20 5 12 8Z', '#d2653a')}{P('M12 8 Q12 4 16 3 Q16 7 12 8Z', '#7f9a62', 1.1)}</>,
    wood: <>{P('M3 9 L17 5 L20 9 L20 14 L6 19 L3 14Z', '#a9814f')}<ellipse cx="4.8" cy="13.5" rx="2.6" ry="4.6" fill="#e6c795" stroke={INK} strokeWidth="1.3" /></>,
    stone: P('M3 18 L6 8 L13 4 L20 9 L21 18Z', '#b9ae9a'),
    iron: P('M3 17 L6 9 H17 L21 17Z', '#8d9296'),
    silk: <>{P('M7 4 H17 V7 H15 V17 H17 V20 H7 V17 H9 V7 H7Z', '#a9814f', 1.2)}{P('M8 8 H16 V16 H8Z', '#fffdf4', 1.2)}<path d="M8 10.5 H16 M8 13.5 H16" stroke="#a7a08e" /></>,
    resin: P('M12 3 Q19 12 18 16 Q16 21 12 21 Q8 21 6 16 Q5 12 12 3Z', '#e8942b'),
    strength: <>{P('M5 19 L16 5 L20 4 L19 8 L8 21Z', '#c9ccc7')}{P('M4 14 L11 21', 'none', 2.4)}</>,
    trust: P('M3 12 L8 8 L12 10 L16 8 L21 12 L14 18 L10 18Z', '#d3a27c'),
    day: <><circle cx="12" cy="12" r="5" fill="#e6b23f" stroke={INK} strokeWidth="1.4" /><path d="M12 2 V4.5 M12 19.5 V22 M2 12 H4.5 M19.5 12 H22 M5 5 L6.7 6.7 M17.3 17.3 L19 19 M5 19 L6.7 17.3 M17.3 6.7 L19 5" stroke={INK} strokeWidth="1.6" strokeLinecap="round" /></>,
    trophy: P('M5 5 Q4 14 11 20 Q14 12 19 4 Q14 7 12 10 Q9 6 5 5Z', '#f3ecdc'),
    people: <><circle cx="12" cy="7.5" r="4" fill="#d3a27c" stroke={INK} strokeWidth="1.4" />{P('M4 21 Q4 13 12 13 Q20 13 20 21Z', '#3f6b8a')}</>,
    danger: <>{P('M12 3 L22 20 H2Z', '#e7b7a3')}<path d="M12 9 V14 M12 17 V17.4" stroke="#a8432a" strokeWidth="2.4" strokeLinecap="round" /></>,
    law: <>{P('M4 4 H17 Q20 4 20 7 V20 H7 Q4 20 4 17Z', '#ecd29c')}<path d="M8 9 H16 M8 13 H16 M8 16.5 H13" stroke={INK} strokeWidth="1.3" /></>,
    giant: <>{P('M4 17 Q3 6 13 6 Q21 7 21 17Z', '#7f9a62')}{P('M6 17 V21 H9 V17 M16 17 V21 H19 V17', '#8d8068')}{P('M5 11 Q1 11 1 14 Q3 16 6 15Z', '#9a8b70', 1.2)}</>,
  };
  return <svg className="paths-icon" viewBox="0 0 24 24" aria-hidden="true">{art[of]}</svg>;
}

export function EngineArt({ kind, loaded = true }: { kind: 'ballista' | 'thrower' | 'snare'; loaded?: boolean }) {
  const wheel = (x: number) => <g key={x}><circle cx={x} cy="40" r="7" fill="#a98358" stroke={INK} strokeWidth="1.6" /><path d={`M${x} 33 V47 M${x - 7} 40 H${x + 7}`} stroke={INK} strokeWidth="1.1" /></g>;
  return (
    <svg className={`paths-engine${loaded ? ' is-loaded' : ''}`} viewBox="0 0 64 50" aria-hidden="true">
      {kind === 'ballista' && <>{P('M10 36 L54 22 L56 28 L14 42Z', '#8a6844', 1.6)}{P('M34 8 Q50 14 48 40', 'none', 6)}{P('M34 8 Q50 14 48 40', 'none', 3, '#c79a60')}<path d={loaded ? 'M34 8 L20 32 L48 40' : 'M34 8 L48 40'} fill="none" stroke="#fffdf4" strokeWidth="1.6" />{loaded && P('M18 33 L58 19 L57 14 L63 18 L59 24 L58 20', '#8d9296', 1.6)}{wheel(16)}{wheel(44)}</>}
      {kind === 'thrower' && <>{P('M12 38 L30 12 L34 14 L48 38 L43 38 L32 19 L18 38Z', '#8a6844', 1.6)}<g className="paths-arm" style={{ transform: loaded ? 'none' : 'rotate(-75deg)', transformOrigin: '32px 16px' }}>{P('M54 6 L10 30 L8 26 L52 2Z', '#c79a60', 1.5)}{loaded && P('M4 24 L10 20 L16 25 L12 33 L5 32Z', '#b9ae9a', 1.5)}</g>{wheel(16)}{wheel(46)}</>}
      {kind === 'snare' && <><ellipse cx="32" cy="36" rx="25" ry="9" fill="none" stroke={INK} strokeWidth="5" strokeDasharray={loaded ? undefined : '8 7'} /><ellipse cx="32" cy="36" rx="25" ry="9" fill="none" stroke="#fffdf4" strokeWidth="2.6" strokeDasharray={loaded ? undefined : '8 7'} />{P('M8 36 L4 18 L10 18 L12 34Z', '#8a6844', 1.5)}{P('M56 36 L54 18 L60 18 L60 34Z', '#8a6844', 1.5)}</>}
    </svg>
  );
}
