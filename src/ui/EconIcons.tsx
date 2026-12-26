import type { ResId, SpotId } from '../econ/data';
import type { GoodId } from '../econ/people';

// Line icons for the economy sandbox's camp screens, on a 24 by 24 grid. A dashed icon is something not there yet.

const PATHS = {
  // Stores
  food: 'M12 21c-4 0-7-3-7-7s3-7 7-7 7 3 7 7-3 7-7 7zM12 7c0-2 1-4 3-4',
  wood: 'M4 9h13a3 3 0 0 1 0 6H4M4 9a3 3 0 0 0 0 6',
  stone: 'M4 18l2-8 6-4 6 4 2 8z',
  fiber: 'M8 3c8 2 8 6 0 9s-8 7 0 9',
  resin: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z',
  moss: 'M3 19c2-6 5-9 9-9s7 3 9 9M7 19c1-3 3-5 5-5s4 2 5 5M12 10V6',
  spores: 'M12 20a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 8V4M10 13h.5M14 15h.5M11 17h.5',
  bone: 'M8 5.5a2 2 0 1 0-2.5 2.5L16 18.5a2 2 0 1 0 2.5-2.5L8 5.5zM5.5 8a2 2 0 1 1-1-3M18.5 16a2 2 0 1 1 1 3',
  silk: 'M12 3v18M3 12h18M6 6l12 12M18 6 6 18',
  quill: 'M5 19c4-8 8-12 14-14-2 6-6 10-14 14zM5 19l7-7',
  pearl: 'M12 5a7 7 0 1 0 .01 0M9 11c.5-1.5 1.5-2.5 3-3',
  iron: 'M3 18l3-8h12l3 8zM6 10l2-4h8l2 4M9 14h6',
  heartwood: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 17c-3-2-5-3.5-5-5.5a2.5 2.5 0 0 1 5-.5 2.5 2.5 0 0 1 5 .5c0 2-2 3.5-5 5.5z',
  // Places
  garden: 'M12 20v-8M12 12c-4 0-6-2-6-6 4 0 6 2 6 6zM12 14c3 0 5-2 5-5-3 0-5 2-5 5zM5 20h14',
  orchard: 'M12 21v-6M12 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM10 10h.5M14 9h.5',
  stream: 'M3 8c3-2 5 2 9 0s5-2 9 0M3 13c3-2 5 2 9 0s5-2 9 0M3 18c3-2 5 2 9 0s5-2 9 0',
  thicket: 'M12 3l5 7h-3l4 6H6l4-6H7zM12 16v5',
  reeds: 'M7 21V8M12 21V4M17 21V9M7 8c-2-1-3-3-2-5M12 4c2-1 3-2 3-4',
  quarry: 'M4 18l2-8 6-4 6 4 2 8z',
  ruins: 'M4 20V10h4v10M10 20v-6h4v6M16 20V7h4v13M3 20h18',
  giant: 'M2 19c4-8 7-11 10-11s6 3 10 11zM9 12l1-3M13 11l1-3',
  // People and things
  person: 'M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 21c0-4 3-6.5 7-6.5s7 2.5 7 6.5',
  mask: 'M6 6h12v7c0 4-3 6-6 6s-6-2-6-6zM9 10.5h2M13 10.5h2M10 15h4M12 3v3',
  bed: 'M2 18V6M2 12h20v6M2 15h20M5 12V9h6v3',
  pack: 'M7 8h10l1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  chest: 'M4 8h16v12H4zM4 8l2-4h12l2 4M4 14h16M10 11h4',
  tools: 'M14 5l5 5-2 2-5-5zM12 9l-8 8 2 2 8-8',
  spear: 'M4 20 18 6M15 4l5 5-3 1-3-3z',
  bow: 'M6 3c8 3 8 15 0 18M6 3v18M4 12h14M15 9l3 3-3 3',
  staff: 'M6 21 16 7M16 7c-2-3 1-5 3-4s2 4-1 5',
  flail: 'M5 19 13 11M12 6c3-2 7 2 5 5l-3 2-4-4z',
  jar: 'M7 9h10v11H7zM8 5h8v4H8z',
  burr: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 9V4M12 20v-5M9 12H4M20 12h-5M10 10 6.5 6.5M17.5 17.5 14 14M10 14l-3.5 3.5M17.5 6.5 14 10',
  flame: 'M12 21c-4 0-6-3-6-6 0-4 4-6 4-10 3 2 4 4 4 6 1-1 2-2 2-4 2 2 2 5 2 8 0 3-2 6-6 6z',
  swap: 'M4 8h14l-3-3M20 16H6l3 3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  shield: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z',
  whetstone: 'M3 16l14-8 4 3-14 8zM3 16v3l4 3v-3M7 22l14-8v-3',
  claws: 'M7 4l2 16M12 4v16M17 4l-2 16',
  crossbow: 'M4 8c5-4 11-4 16 0M4 8l8 5 8-5M12 4v17M10 21h4',
  lantern: 'M8 9h8v9H8zM9 9l1-3h4l1 3M12 6V3M7 21h10M12 12v3',
  bell: 'M6 17c2-2 2-4 2-7a4 4 0 0 1 8 0c0 3 0 5 2 7zM12 6V4M11 20h2',
  sling: 'M5 4c0 7 3 11 7 11s7-4 7-11M9 15a3 3 0 0 0 6 0',
  heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  star: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.5',
  armor: 'M6 4h12l1 6c0 6-3 9-7 10-4-1-7-4-7-10z',
  hand: 'M8 13V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8c0 4-3 7-6 7-3 0-5-2-6-5l-2-4a1.5 1.5 0 0 1 2.5-1.5L8 13',
  knife: 'M5 19l9-9M14 10l5-5-1 6-4-1z',
  anvil: 'M4 20h16M6 20v-5h12v5M8 15l1-5h6l1 5M12 10V6M10 4h4',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  // Controls
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  check: 'M5 12l4 4 10-10',
  tabCamp: 'M3 20 12 4l9 16zM9.5 20 12 15l2.5 5',
  tabPeople: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M16 11a2.5 2.5 0 1 0 0-5M18 15c2 .5 3 2 3 5',
  tabJournal: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
} satisfies Record<ResId | SpotId | string, string>;

export type GlyphId = keyof typeof PATHS;
/** An icon's path, for drawing it on the canvas board. */
export const glyphPath = (id: GlyphId): string => PATHS[id];

interface Props {
  id: GlyphId;
  size?: number;
  dashed?: boolean;
  /** Read aloud. Without it the icon is only a picture beside words that say the same. */
  label?: string;
  className?: string;
}

export const Glyph = ({ id, size = 16, dashed, label, className = '' }: Props) => (
  <svg className={`econ-glyph${dashed ? ' is-dashed' : ''} ${className}`} width={size} height={size} viewBox="0 0 24 24" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
    <path d={PATHS[id]} />
  </svg>
);

/** The picture for a weapon, by the kind of thing it is. */
export const WEAPON_GLYPH: Record<string, GlyphId> = {
  boneSpear: 'spear', stoneSpear: 'spear', emberSpear: 'spear', ribLance: 'spear', huntingBow: 'bow', longBow: 'bow', gnarledStaff: 'staff', boundStaff: 'staff', antlerStaff: 'staff', sporeFlail: 'flail', sling: 'sling', huntingKnife: 'knife', ironSpear: 'spear', crossbow: 'crossbow', heartShield: 'shield', heartBow: 'bow',
};

export const GOOD_GLYPH: Record<GoodId, GlyphId> = { salve: 'jar', bomb: 'burr', torch: 'flame', strongSalve: 'jar', bigBomb: 'burr', whetstone: 'whetstone' };
