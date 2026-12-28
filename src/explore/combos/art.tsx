import { useMemo } from 'react';
import { portrait } from '../../art/portraits';
import type { KindId } from '../../fight/rules';
import type { FindId } from './camp';
import type { PartId } from './weapon';

// Little washed ink drawings on a 48 by 48 grid. Each is a list of layers: a fill and a path. "-" is ink line only.

const G = '#8fa77a', D = '#617a52', A = '#e0ab49', B = '#f7efdb', R = '#b9594a', P = '#8d7aa8', S = '#bdb3a0', W = '#8fb6bd', K = '#2b2620';
type Layer = [string, string];

const ART: Record<FindId | PartId | 'fire', Layer[]> = {
  fire: [[R, 'M24 6c2 8 12 12 12 23a12 12 0 0 1-24 0c0-7 4-9 5-15 3 2 4 5 4 7 2-4 4-9 3-15z'], [A, 'M24 22c1 4 6 6 6 11a6 6 0 0 1-12 0c0-4 4-6 6-11z'], ['-', 'M8 42l32-3M8 39l32 3']],
  moss: [[D, 'M5 36c0-9 6-12 10-11 1-8 16-9 18 0 6-1 10 4 10 11z'], [G, 'M10 36c0-5 3-7 6-6 2-5 12-5 14 0 4-1 7 2 7 6z'], ['-', 'M16 24v-7M24 19v-8M32 24v-6M16 17l-3-3M24 11l3-3M32 18l3-3M4 37h40']],
  grubs: [[A, 'M9 30a7 7 0 0 1 13-3 7 7 0 0 1 12 1 6 6 0 0 1 5 9c-3 4-24 4-28 0-2-2-3-4-2-7z'], [B, 'M13 30a3 3 0 1 0 6 0 3 3 0 1 0-6 0M25 31a3 3 0 1 0 6 0 3 3 0 1 0-6 0'], ['-', 'M22 27v12M34 29v9M11 24l-3-5M16 23v-6M12 11l3 2M24 9v4M36 12l-3 2']],
  puff: [[R, 'M7 26C8 10 40 10 41 26z'], [B, 'M19 26h10l2 15H17z'], [B, 'M15 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0M27 17a2.500 2.500 0 1 0 5 0 2.500 2.500 0 1 0-5 0'], ['-', 'M10 8l-2-3M24 7V3M38 8l2-3']],
  larva: [[B, 'M8 36c-4-8 3-14 9-10 0-9 12-12 15-4 8-1 11 7 7 13-6 6-26 7-31 1z'], [R, 'M33 21c6-1 9 5 7 10-4 1-8-3-7-10z'], ['-', 'M17 26c-1 5 0 9 2 13M26 19c-3 7-2 14 2 20M36 26v1M39 30l3 2M35 33l3 3']],
  jar: [[W, 'M13 15h22l3 6v18H10V21z'], [A, 'M14 6h20v8H14z'], [K, 'M18 26l5 2-4 3zM30 31l-5 1 3 4zM31 22l-4 1 3 2z'], ['-', 'M10 22h28']],
  echo: [[B, 'M15 9a5 5 0 0 0-6 7 5 5 0 0 0 5 5l14 14a5 5 0 1 0 8-4 5 5 0 0 0-2-3L20 14a5 5 0 0 0-5-5z'], ['-', 'M30 8c4 2 7 5 9 9M27 13c4 2 5 4 7 7M9 30c2 4 5 7 9 9M14 28c1 3 3 5 6 6']],
  gland: [[P, 'M24 8c11 6 15 14 13 23-2 11-24 11-26 0-2-9 2-17 13-23z'], [R, 'M24 20c5 3 7 7 6 11-1 5-11 5-12 0-1-4 1-8 6-11z'], ['-', 'M24 8c0-3 2-5 5-5M15 21l-2 3M34 22l1 3']],
  root: [[R, 'M20 5h8c-1 8 0 13 7 18l8 4-3 5c-7-1-10-4-12-7l1 18h-7l1-16c-3 4-7 6-13 6l-2-5c9-2 13-9 12-23z'], ['-', 'M24 9v14M33 27l6 2M15 29l-5 2']],
  spool: [[S, 'M10 7h28v6H10zM10 35h28v6H10z'], [B, 'M14 13h20c-3 7-3 15 0 22H14c3-7 3-15 0-22z'], ['-', 'M15 17l17 4M16 22l16 4M15 27l17 5M34 30c6 0 4 8 9 8']],
  moth: [[A, 'M23 22C17 8 5 8 5 14c0 7 6 11 11 11-7 2-7 13 0 13 5 0 7-6 8-11 1 5 3 11 8 11 7 0 7-11 0-13 5 0 11-4 11-11 0-6-12-6-18 8z'], [R, 'M10 15a3 3 0 1 0 6 0 3 3 0 1 0-6 0M32 15a3 3 0 1 0 6 0 3 3 0 1 0-6 0'], [K, 'M22 18h4v18h-4z'], ['-', 'M23 18l-4-9M25 18l4-9']],
  pot: [[K, 'M8 18h32c2 16-3 23-16 23S6 34 8 18z'], [R, 'M10 18c2-5 26-5 28 0-3 3-25 3-28 0z'], [B, 'M27 4a3 3 0 0 1 5 2 3 3 0 0 1 0 5l-6 7h-4l6-9a3 3 0 0 1-1-5z'], ['-', 'M8 22H4M40 22h4']],
  comb: [[A, 'M16 6l7 4v8l-7 4-7-4v-8zM32 6l7 4v8l-7 4-7-4v-8zM24 20l7 4v8l-7 4-7-4v-8zM40 20l5 3v8l-6 4-7-4v-7zM8 20l7 4v8l-7 4-4-3V23z'], [R, 'M21 27h6v3h-6z']],
  mast: [[S, 'M21 4h6l2 38H19z'], [B, 'M27 8c12 3 15 12 13 20-5-4-9-4-13-2z'], ['-', 'M10 42h28M21 14L9 36M12 28l7 2']],
  claw: [[S, 'M22 9h4v18c0 6 8 5 10-3l5 1c0 12-8 18-17 18S7 37 7 25l5-1c2 8 10 9 10 3z'], [A, 'M19 7a5 5 0 1 0 10 0 5 5 0 1 0-10 0M24 5a2 2 0 1 1-.01 0']],
  lens: [[W, 'M8 20a13 13 0 1 0 26 0 13 13 0 1 0-26 0'], [A, 'M31 29l3-3 10 11-4 4z'], ['-', 'M14 17c1-4 4-6 8-6M27 22c-1 2-2 4-4 5']],
  // Weapon parts
  point: [[B, 'M24 4c8 10 9 20 5 29H19C15 24 16 14 24 4z'], [A, 'M18 33h12v6H18z'], ['-', 'M24 10v19M20 39v6M28 39v6']],
  spore: [[P, 'M24 9a14 14 0 1 1-.01 0'], [G, 'M16 21a3 3 0 1 0 6 0 3 3 0 1 0-6 0M26 27a4 4 0 1 0 8 0 4 4 0 1 0-8 0M20 32a2 2 0 1 0 4 0 2 2 0 1 0-4 0'], ['-', 'M24 9c0-3 2-5 5-5M41 14l2-2M43 24h3M7 14l-2-2']],
  ember: [[R, 'M12 8c14-2 25 6 26 32-6-8-14-10-20-10C9 30 6 16 12 8z'], [A, 'M16 14c9 0 14 5 16 14-6-4-10-3-13-4-5-1-5-7-3-10z'], ['-', 'M8 38c1-3 4-3 4-6M15 42c1-3 3-3 3-6']],
  rot: [[D, 'M10 14c8-9 20-9 28 0 4 10-2 14-3 25H13C12 28 6 24 10 14z'], [P, 'M16 18a4 4 0 1 0 8 0 4 4 0 1 0-8 0M26 24a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0M18 30a3 3 0 1 0 6 0 3 3 0 1 0-6 0'], ['-', 'M17 39v5M24 39v7M31 39v4']],
  echoShell: [[B, 'M40 30c0 9-9 12-17 12C12 42 6 34 7 25 8 13 18 6 27 8c8 2 12 9 10 16-2 6-9 9-14 6-5-3-4-10 1-11 3-1 6 1 6 4'], ['-', 'M14 12l5 8M8 24l9 1M11 36l7-6M24 42l1-11']],
  amber: [[A, 'M24 5l15 11-4 20-11 7-11-7L9 16z'], [B, 'M24 11l8 7-8 6-8-6z'], ['-', 'M9 16l15 8 15-8M24 24v19']],
  quill: [[B, 'M8 42C10 22 20 9 41 5 40 25 28 36 12 38z'], ['-', 'M7 43C15 28 24 18 36 10M18 28l1-9M25 21l2-9M20 31l11-3M27 23l10-5']],
  cord: [[B, 'M7 24a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 24a4 4 0 1 1 8 0 4 4 0 1 1-8 0M23 24a9 9 0 1 0 18 0 9 9 0 1 0-18 0M28 24a4 4 0 1 1 8 0 4 4 0 1 1-8 0'], ['-', 'M10 12c-3-2-4-5-3-8M38 36c3 2 4 5 3 8']],
  split: [[S, 'M24 6L8 40l14-6zM24 6l16 34-14-6z'], ['-', 'M4 20l6-2M44 20l-6-2M24 34v10']],
  spring: [[R, 'M24 42S7 31 7 18a9 9 0 0 1 17-4 9 9 0 0 1 17 4c0 13-17 24-17 24z'], ['-', 'M15 18h18l-18 6h18l-15 6h12']],
  hook: [[B, 'M20 4h8v20c0 9-13 9-13 0l-6 3c-2 19 27 20 27-3V4'], [R, 'M20 4h16v6H20z']],
  puffShell: [[G, 'M8 30C8 14 40 14 40 30l-6 8H14z'], [P, 'M12 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M24 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M33 14a3 3 0 1 0 6 0 3 3 0 1 0-6 0'], ['-', 'M8 30h32M18 30v8M24 30v8M30 30v8']],
  loose: [[B, 'M7 10h9l-4 14zM17 10h9l-4 18zM27 10h9l-4 14zM12 28h9l-4 13zM25 30h9l-4 11z'], [R, 'M4 5h38v5H4z']],
  drum: [[A, 'M8 14h32v20c-6 7-26 7-32 0z'], [B, 'M8 14c0-7 32-7 32 0s-32 7-32 0z'], ['-', 'M8 20l8 17M16 18l0 20M24 19l8 19M32 18l0 20M40 20l-8 17M38 3L26 12']],
  borer: [[S, 'M15 6h18l-3 9H18zM18 17h12l-2 8h-8zM20 27h8l-4 17z'], ['-', 'M15 10l18-4M18 21l12-4M20 32l7-4']],
  ram: [[A, 'M4 16h26v16H4z'], [S, 'M30 13c14 0 14 22 0 22z'], ['-', 'M10 16v16M20 16v16M10 6v10M22 6v10M36 20v2']],
};

export function Art({ id, size = 44 }: { id: keyof typeof ART; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="combos-art">
      <ArtLayers id={id} />
    </svg>
  );
}
/** The same drawing for use inside another SVG. */
export const ArtLayers = ({ id }: { id: keyof typeof ART }) => (
  <>
    {ART[id].map(([fill, d], i) => (
      <path key={i} d={d} fill={fill === '-' ? 'none' : fill} fillRule="evenodd" stroke={K} strokeWidth="1.700" strokeLinejoin="round" strokeLinecap="round" />
    ))}
  </>
);

const faces = new Map<KindId, string>();
/** A creature's or person's portrait, as an image address. */
export function face(kind: KindId): string {
  if (!faces.has(kind)) faces.set(kind, portrait(kind, 160, true).toDataURL());
  return faces.get(kind)!;
}
export const useFace = (kind: KindId) => useMemo(() => face(kind), [kind]);
