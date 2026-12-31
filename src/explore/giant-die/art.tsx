import type { AttackId, Sign } from './rules';

// The signs, and the giant seen from above with its head at the top.

const INK = '#2b2620';
const ART: Record<Exclude<Sign, 'none'> | AttackId, [string, string][]> = {
  foot: [['#b9594a', 'M12 20c0-8 24-8 24 0 0 8 3 12 1 17-3 7-23 7-26 0-2-5 1-9 1-17z'], ['#f7efdb', 'M10 14 7 4l8 7zM19 11l1-9 5 8zM29 10l5-8 2 9zM38 14l5-8-1 11z']],
  belly: [['#e0ab49', 'M24 5c13 0 19 9 19 19s-6 19-19 19S5 34 5 24 11 5 24 5z'], ['#f7efdb', 'M24 14c7 0 10 5 10 10s-3 10-10 10-10-5-10-10 3-10 10-10z'], [INK, 'M24 21a3 3 0 1 1-.01 0']],
  tail: [['#b9594a', 'M5 40c16 2 22-6 21-15S30 6 43 5c-4 5-5 9-4 13 1 14-8 27-34 27z'], ['#f7efdb', 'M26 17 17 12l11-1zM27 27l-10-2 9-5zM21 36l-8-5 11-1z']],
  spores: [['#b9594a', 'M24 9a14 14 0 1 1-.01 0'], ['#f7efdb', 'M18 18a4 4 0 1 1-.01 0M30 20a3 3 0 1 1-.01 0M24 28a4 4 0 1 1-.01 0'], ['#b9594a', 'M7 8a3 3 0 1 1-.01 0M41 8a3 3 0 1 1-.01 0M6 38a3 3 0 1 1-.01 0M42 37a3 3 0 1 1-.01 0']],
  reins: [['-', 'M4 12c12 2 14 20 22 20s4-14-4-12-8 20 22 18M4 24c8 0 10 14 18 16'], ['#8d7aa8', 'M36 30h9v14h-9z']],
  hide: [['#617a52', 'M5 6h38v18c0 11-10 17-19 20C15 41 5 35 5 24z'], ['-', 'M5 16c5 6 9 6 13 0 4 6 8 6 12 0 4 6 8 6 13 0M8 29c4 5 7 4 10 0 4 5 8 5 12 0 3 4 6 5 10 0']],
};
const Icon = ({ id, size }: { id: keyof typeof ART; size: number }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    {ART[id].map(([fill, d], i) => (
      <path key={i} d={d} fill={fill === '-' ? 'none' : fill} stroke={fill === '-' && id === 'reins' ? '#6f5b8c' : INK} strokeWidth={id === 'reins' && fill === '-' ? 4 : 2} strokeLinejoin="round" strokeLinecap="round" />
    ))}
  </svg>
);

export const SignIcon = (x: { id: Exclude<Sign, 'none'>; size: number }) => <Icon {...x} />;
export const AttackIcon = (x: { id: AttackId; size: number }) => <Icon {...x} />;

export const GiantTop = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" stroke={INK} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
    {[[22, 38, -30], [78, 38, 30], [22, 76, 20], [78, 76, -20]].map(([x, y, r], i) => <ellipse key={i} className="gd-leg" cx={x} cy={y} rx="10" ry="14" transform={`rotate(${r} ${x} ${y})`} fill="#4b5836" />)}
    <path d="M50 26c22 0 30 16 30 33S68 92 50 92 20 76 20 59s8-33 30-33z" fill="#7f9a4c" />
    <path d="M31 48c6-8 12-2 18-6 7-4 13 2 20 6-3 5 2 11-3 17-7-3-10 5-17 4-7 1-9-6-17-3-3-7 2-12-1-18z" fill="#59683c" stroke="none" />
    {[[37, 57, 8], [62, 52, 9], [52, 77, 7]].map(([x, y, r]) => <g key={x}><circle cx={x} cy={y} r={r} fill="#4f8a4a" /><circle cx={x - 2} cy={y - 2} r={r / 2} fill="#a4c65a" stroke="none" /></g>)}
    <g className="gd-top">
      <path d="M39 18 28 14l5 11zM61 18l11-4-5 11z" fill="#8d7aa8" />
      <path d="M50 4c10 0 14 8 13 16-1 9-6 15-13 15s-12-6-13-15C36 12 40 4 50 4z" fill="#ecdcb4" />
      <path d="M42 15l6 3-5 2zM58 15l-6 3 5 2z" fill={INK} />
    </g>
    <g className="gd-rider">
      <path d="M50 34v18" stroke="#fbeecb" strokeWidth="3" />
      <circle cx="50" cy="58" r="7" fill="#d6432f" />
      <circle cx="50" cy="56" r="4" fill="#e2b58c" />
    </g>
  </svg>
);

/** Over the head of someone who is stunned, or as an outline, about to be. */
export const Stars = ({ size, soon }: { size: number; soon: boolean }) => (
  <svg width={size * 2} height={size} viewBox="0 0 48 24" aria-hidden="true" className={`gd-stars${soon ? ' is-soon' : ''}`}>
    {[[10, 14, 0.9], [24, 9, 1.1], [38, 14, 0.9]].map(([x, y, k]) => (
      <path key={x} d="M0-8 2-2.500 8-2.500 3.500 1.500 5 7 0 3.500-5 7-3.500 1.500-8-2.500-2-2.500z" transform={`translate(${x} ${y}) scale(${k})`} fill={soon ? '#fffbe9' : '#e0ab49'} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
    ))}
  </svg>
);
