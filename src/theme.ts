// The one theme file. Every color, font and board size the game draws with lives here,
// so a later art pass edits this file and the art folder and touches nothing else.
// Placeholder look: a naturalist's sketchbook, paper ground, dark ink, muted watercolor washes.

export const colors = {
  paper: '#efe6d2',
  paperDeep: '#e4d8bd',
  panel: '#f6f0e2',
  ink: '#2b2620',
  inkSoft: '#6a604f',
  inkFaint: '#a3977f',
  moss: '#8fa77a',
  mossDeep: '#617a52',
  fern: '#a9bd8c',
  amber: '#d5a24a',
  amberSoft: '#ecd29c',
  bone: '#f3ecdc',
  stone: '#bdb3a0',
  water: '#9db7b4',
  /** Living terrain washes: roots, spore patches and hanging vines. */
  root: '#c9a878',
  spore: '#d6d58f',
  vine: '#5f8a55',
  /** Dirt roads on the overland. */
  road: '#b08d5b',
  roadEdge: '#75583a',
  /** Pollen clouds over the heart hollow (milestone 10). */
  pollen: '#e6d977',
  /** Inside a corpse (milestone 8): walls of dense growth, bone ridges, flesh, and the floors deeper in. */
  thicket: '#3f4d37',
  boneDeep: '#ddd1b6',
  flesh: '#b98a7c',
  veinFloor: '#cfa79a',
  heart: '#c78f86',
  fog: '#d9cfb9',
  fogDeep: '#bfb399',
  focus: '#b5642f',
  /** Danger: wind-up marks, foe shots, damage. */
  danger: '#a8432a',
  dangerSoft: '#e7b7a3',
  /** Hero shots and aim lines. */
  aim: '#3f6b8a',
  heroToken: '#f6f0e2',
  foeToken: '#d9b48a',
} as const;

export const fonts = {
  body: 'Georgia, "Iowan Old Style", "Palatino Linotype", Palatino, serif',
  ui: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
} as const;

export const board = {
  /** Hex size (center to corner) in CSS px on phones. 27 gives flat-top hexes 54 px wide and about 47 px tall, above the 44 px tap minimum. */
  hexSizePhone: 27,
  /** Hex size on the wider desktop layout. */
  hexSizeDesktop: 32,
  /** Ink line width for hex outlines. */
  lineWidth: 1.25,
  /** Ink line width around the tapped hex. */
  selectedLineWidth: 3,
  /** A press that moves farther than this many px is a drag that scrolls the board, not a tap. */
  dragThreshold: 8,
  /** Holding a press this long shows details instead of tapping. */
  longPressMs: 450,
  /** Arrow keys scroll the board this many px per press. */
  keyPanStep: 60,
  /** Zoom limits on the canvas board (engine step 2): pinch, ctrl or cmd and the wheel, or a trackpad pinch. 1 is the hex size above. */
  zoomMin: 0.6,
  zoomMax: 2.2,
  /** How fast the wheel zooms with ctrl or cmd held, per px of wheel. */
  wheelZoom: 0.01,
} as const;

export const fight = {
  /** Unit token radius as a share of the hex size. */
  tokenScale: 0.62,
  /** Fog over hexes seen before but not now, and over hexes never seen. */
  fogOpacity: 0.55,
  fogDeepOpacity: 0.9,
  /** How long a shot line stays drawn in the replay, in ticks. */
  shotLingerTicks: 7,
  /** Unit slide time in the replay, in ms. */
  slideMs: 140,
} as const;

export const layout = {
  /** At this width and above the game switches to the desktop layout with a side panel. */
  desktopMinWidth: 900,
  /** Smallest tap target for any button, in px. */
  tapTarget: 44,
} as const;

/** Copies the theme into CSS custom properties so the stylesheet reads from this file too. */
export function applyTheme(root: HTMLElement = document.documentElement): void {
  for (const [name, value] of Object.entries(colors)) root.style.setProperty(`--c-${name}`, value);
  root.style.setProperty('--f-body', fonts.body);
  root.style.setProperty('--f-ui', fonts.ui);
  root.style.setProperty('--tap', `${layout.tapTarget}px`);
}
