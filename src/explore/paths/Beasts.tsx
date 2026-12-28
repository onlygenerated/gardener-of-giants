import type { Beast } from './skirmish';

// The five things you fight at ordinary places, facing left, in a box of 0 0 160 110.
const INK = '#2b2620';
const p = (d: string, fill: string, w = 2) => <path d={d} fill={fill} stroke={INK} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />;

export function BeastArt({ of }: { of: Beast }) {
  switch (of) {
    case 'boar':
      return <>{p('M52 78 L48 102 H60 L64 80Z M112 78 L110 102 H122 L126 78Z', '#5e4a3a')}{p('M22 66 Q20 44 46 42 Q62 24 98 28 Q138 32 142 66 Q142 88 104 88 L56 88 Q34 90 22 66Z', '#86694f', 2.4)}{p('M50 42 Q64 22 98 26 Q132 30 140 54 Q126 62 118 50 Q106 62 96 48 Q82 60 72 46 Q62 56 50 42Z', '#7f9a62')}{p('M24 60 Q8 62 8 72 Q10 82 28 80Z', '#a07c62')}{p('M22 78 Q14 72 16 58 Q24 64 30 76Z', '#f3ecdc')}{p('M50 44 L46 28 L62 38Z', '#86694f')}<circle cx="40" cy="58" r="3.4" fill="#f2c14e" stroke={INK} strokeWidth="1.4" /><path d="M34 50 L46 54" stroke={INK} strokeWidth="3" strokeLinecap="round" /><path d="M80 30 v-9 M80 21 q-6 -2 -7 -8 q8 0 7 8 M104 30 v-8" stroke="#54754a" strokeWidth="2.4" fill="#8cae67" /></>;
    case 'crawler':
      return <>{[44, 64, 84, 104].map((x) => <path key={x} d={`M${x} 78 L${x - 8} 102 M${x + 6} 78 L${x + 10} 102`} stroke={INK} strokeWidth="6" strokeLinecap="round" />)}{p('M24 82 Q26 34 78 30 Q134 32 142 82Z', '#a99d88', 2.4)}{p('M44 82 Q46 46 78 30 Q66 56 70 82Z', '#8f8577', 1.6)}{p('M96 82 Q98 52 78 30 Q120 40 122 82Z', '#c8bca4', 1.6)}<path d="M58 60 L64 48 M104 58 L98 46 M82 70 V56" stroke="#b34a25" strokeWidth="3.4" strokeLinecap="round" />{p('M30 82 Q8 84 10 68 Q16 58 32 62Z', '#6e6455')}<circle cx="19" cy="69" r="3" fill="#f2c14e" stroke={INK} strokeWidth="1.3" /><circle cx="28" cy="70" r="2.4" fill="#f2c14e" stroke={INK} strokeWidth="1.3" />{p('M10 76 L-1 70 L6 82 L0 90 L14 84Z', '#8f8577', 1.8)}</>;
    case 'cat':
      return <>{p('M134 62 Q158 54 150 28 Q146 44 128 50Z', '#4a6b45')}{p('M54 70 L42 102 H54 L68 76Z M112 68 L118 102 H130 L128 64Z', '#3f5a3d')}{p('M44 48 Q78 34 124 44 Q142 56 130 74 Q90 84 56 78 Q40 72 44 48Z', '#567b4c', 2.4)}{[62, 78, 94, 110, 124].map((x, i) => <g key={x}>{p(`M${x} 44 L${x + 4} ${20 + (i % 2) * 7} L${x + 11} 45Z`, '#b34a4a', 1.5)}</g>)}{p('M16 56 Q16 36 38 34 Q58 36 58 56 Q54 74 36 74 Q18 74 16 56Z', '#66905a', 2.4)}{p('M22 40 L18 22 L34 34Z M46 34 L56 20 L58 42Z', '#66905a')}<path d="M23 52 L32 56 M52 52 L43 56" stroke={INK} strokeWidth="3" strokeLinecap="round" /><circle cx="29" cy="58" r="2.8" fill="#f2c14e" /><circle cx="45" cy="58" r="2.8" fill="#f2c14e" />{p('M28 66 Q37 63 46 66 L42 73 L38 67 L33 73Z', '#f3ecdc', 1.3)}</>;
    case 'moth':
      return <>{p('M80 54 Q92 4 146 10 Q158 40 122 60 Q148 74 130 96 Q98 98 82 66Z', '#a06f7a', 2.2)}{p('M72 54 Q58 4 12 12 Q4 42 38 60 Q12 74 30 96 Q60 98 74 66Z', '#b9869a', 2.2)}<circle cx="42" cy="34" r="10" fill="#f2c14e" stroke={INK} strokeWidth="1.8" /><circle cx="118" cy="34" r="10" fill="#f2c14e" stroke={INK} strokeWidth="1.8" /><circle cx="42" cy="34" r="4" fill={INK} /><circle cx="118" cy="34" r="4" fill={INK} />{p('M70 40 Q77 30 84 40 L86 82 Q77 102 68 82Z', '#e4d8bd', 2.2)}<path d="M68 58 H86 M68 70 H86 M73 34 Q66 18 58 20 M81 34 Q88 18 96 20" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" />{p('M68 38 Q77 28 86 38 Q84 50 77 50 Q70 50 68 38Z', '#6e5560')}<circle cx="73" cy="40" r="2.4" fill="#fff3b0" /><circle cx="81" cy="40" r="2.4" fill="#fff3b0" /></>;
    case 'guard':
      return <>{[40, 84, 122].map((x, i) => <g key={x} transform={`translate(${x} ${i === 1 ? 6 : 0})`}>{p('M-16 96 Q-16 46 0 44 Q16 46 16 96Z', ['#e9ebe6', '#d9dde0', '#e9ebe6'][i], 2.2)}<circle cx="0" cy="34" r="10" fill={['#c7a184', '#8c5c40', '#dbab87'][i]} stroke={INK} strokeWidth="2" />{p('M-12 32 Q0 10 12 32 Q0 24 -12 32Z', '#8d7bb0')}{p('M-14 62 Q-26 70 -14 88 Q-2 76 -14 62Z', '#8d7bb0', 1.8)}<path d="M12 98 V14 M12 14 l-4 9 h8Z" stroke={INK} strokeWidth="2.6" fill="#c9ccc7" /></g>)}</>;
  }
}
