import { GUEST_KINDS, type GuestKind } from '../fight/rules';

// The art folder. Placeholder sprites are SVG path data in a unit box from -1 to 1, drawn in ink
// and scaled to the hex. Each one has a distinct shape so it reads at phone size without color.
// A later art pass swaps these for real drawings without touching the board code.

export interface Sprite {
  /** Path data in unit coordinates, centered on 0,0. */
  d: string;
  /** Draw as a filled shape instead of an ink stroke. */
  fill?: boolean;
}

/** Everyone from the sandbox's camp: a head and shoulders under a hood. */
const guest: Sprite = { d: 'M-0.55 0.6 Q-0.5 0.05 0 0.02 Q0.5 0.05 0.55 0.6 Z M-0.28 -0.3 a0.28 0.28 0 1 0 0.56 0 a0.28 0.28 0 1 0 -0.56 0' };

export const sprites = {
  ...(Object.fromEntries(GUEST_KINDS.map((id) => [id, guest])) as Record<GuestKind, Sprite>),
  // Three grass ticks.
  meadow: { d: 'M-0.45 0.3 L-0.55 -0.05 M-0.05 0.3 L0 -0.2 M0.4 0.3 L0.5 -0.05' },
  // A fern frond: a curved stem with leaflets.
  fern: {
    d: 'M0 0.5 Q0.05 0 -0.1 -0.5 M0.02 0.25 L0.35 0.05 M0.02 0.25 L-0.3 0.08 M0 -0.05 L0.3 -0.25 M0 -0.05 L-0.3 -0.22',
  },
  // Clumped moss dots.
  moss: {
    d: 'M-0.3 0.1 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 a0.1 0.1 0 1 0 -0.2 0 M0.05 -0.15 m-0.12 0 a0.12 0.12 0 1 0 0.24 0 a0.12 0.12 0 1 0 -0.24 0 M0.3 0.2 m-0.09 0 a0.09 0.09 0 1 0 0.18 0 a0.09 0.09 0 1 0 -0.18 0',
    fill: true,
  },
  // A rounded boulder with a crack.
  stone: { d: 'M-0.5 0.3 Q-0.55 -0.3 0 -0.4 Q0.55 -0.35 0.5 0.3 Z M0 -0.4 L0.08 -0.1 L-0.05 0.1' },
  // Two ripple lines.
  pool: { d: 'M-0.5 -0.1 Q-0.25 -0.3 0 -0.1 T0.5 -0.1 M-0.5 0.2 Q-0.25 0 0 0.2 T0.5 0.2' },
  // Roots: three knotted roots twisting across the hex.
  roots: { d: 'M-0.6 0.35 Q-0.2 0.05 -0.35 -0.3 Q-0.45 -0.5 -0.2 -0.6 M-0.1 0.5 Q0.05 0.1 0.3 0.15 Q0.55 0.2 0.6 -0.1 M0.1 -0.55 Q0.15 -0.2 0.35 -0.3' },
  // Spores: a few puffs of drifting dots.
  spores: {
    d: 'M-0.4 0.2 m-0.08 0 a0.08 0.08 0 1 0 0.16 0 a0.08 0.08 0 1 0 -0.16 0 M-0.05 0.4 m-0.07 0 a0.07 0.07 0 1 0 0.14 0 a0.07 0.07 0 1 0 -0.14 0 M0.35 0.25 m-0.09 0 a0.09 0.09 0 1 0 0.18 0 a0.09 0.09 0 1 0 -0.18 0 M-0.2 -0.2 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 a0.1 0.1 0 1 0 -0.2 0 M0.2 -0.1 m-0.07 0 a0.07 0.07 0 1 0 0.14 0 a0.07 0.07 0 1 0 -0.14 0 M0.05 -0.5 m-0.08 0 a0.08 0.08 0 1 0 0.16 0 a0.08 0.08 0 1 0 -0.16 0',
    fill: true,
  },
  // Vines: strands hanging from the top edge with a leaf each.
  vines: { d: 'M-0.45 -0.65 Q-0.3 -0.2 -0.45 0.3 Q-0.5 0.55 -0.3 0.62 M-0.05 -0.7 Q0.1 -0.25 -0.05 0.2 Q-0.1 0.5 0.1 0.6 M0.4 -0.65 Q0.25 -0.2 0.4 0.3 Q0.45 0.5 0.28 0.62 M-0.45 0.05 L-0.68 -0.05 M0.4 0.05 L0.62 -0.08' },
  // Pollen: a drifting cloud of dots trailing wisps to the right.
  pollen: {
    d: 'M-0.45 -0.15 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 a0.1 0.1 0 1 0 -0.2 0 M-0.1 0.2 m-0.09 0 a0.09 0.09 0 1 0 0.18 0 a0.09 0.09 0 1 0 -0.18 0 M0.25 -0.2 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 a0.1 0.1 0 1 0 -0.2 0 M0.45 0.25 m-0.07 0 a0.07 0.07 0 1 0 0.14 0 a0.07 0.07 0 1 0 -0.14 0 M-0.7 0.45 Q-0.4 0.3 -0.2 0.45 M0 -0.5 Q0.3 -0.65 0.55 -0.45',
    fill: true,
  },
  // Cut vines: short stubs and a fallen strand.
  cutVines: { d: 'M-0.45 -0.65 L-0.45 -0.4 M-0.05 -0.7 L-0.05 -0.45 M0.4 -0.65 L0.4 -0.4 M-0.5 0.4 Q-0.1 0.2 0.2 0.45 Q0.4 0.55 0.55 0.35' },
  // Inside a corpse (milestone 8). Dense growth: three crowded trunks.
  thicket: { d: 'M-0.45 0.6 L-0.45 -0.55 M0 0.6 L0 -0.65 M0.45 0.6 L0.45 -0.55 M-0.65 -0.25 L0.65 -0.25 M-0.6 0.2 L0.6 0.2' },
  // Rib ridge: two long curved bones.
  rib: { d: 'M-0.7 0.35 Q0 -0.55 0.7 0.35 M-0.6 0.62 Q0 -0.15 0.6 0.62' },
  // Glistening wall: folds.
  flesh: { d: 'M-0.6 -0.4 Q-0.3 -0.6 0 -0.4 T0.6 -0.4 M-0.6 0 Q-0.3 -0.2 0 0 T0.6 0 M-0.6 0.4 Q-0.3 0.2 0 0.4 T0.6 0.4' },
  // Vein tunnel floor: a branching vessel.
  vein: { d: 'M-0.6 0.45 Q-0.1 0.2 0 -0.1 Q0.1 -0.4 0.55 -0.5 M0 -0.1 Q0.3 0.05 0.5 0.35' },
  // Beating floor: a pulse line.
  heartFloor: { d: 'M-0.65 0.1 L-0.3 0.1 L-0.18 -0.35 L0 0.45 L0.15 -0.15 L0.25 0.1 L0.65 0.1' },
  // The way to another level of a mine or a great tree: steps.
  stairs: { d: 'M-0.6 0.55 L-0.6 0.2 L-0.2 0.2 L-0.2 -0.15 L0.2 -0.15 L0.2 -0.5 L0.6 -0.5 L0.6 0.55 Z' },
  // Corpse map features. The way out: an arch.
  mouth: { d: 'M-0.6 0.6 L-0.6 0 Q-0.6 -0.6 0 -0.6 Q0.6 -0.6 0.6 0 L0.6 0.6 M-0.3 0.6 L-0.3 0.05 Q-0.3 -0.3 0 -0.3 Q0.3 -0.3 0.3 0.05 L0.3 0.6' },
  // A find: a tied bundle.
  find: { d: 'M-0.45 -0.05 Q-0.5 0.55 0 0.55 Q0.5 0.55 0.45 -0.05 Z M-0.45 -0.05 L0.45 -0.05 M-0.15 -0.05 L-0.3 -0.45 M0.15 -0.05 L0.3 -0.45 M-0.3 -0.45 L0.3 -0.45' },
  // A bloom: five petals round a center.
  bloom: {
    d: 'M0 -0.12 Q-0.25 -0.6 0 -0.68 Q0.25 -0.6 0 -0.12 M0.12 -0.03 Q0.55 -0.3 0.65 -0.05 Q0.6 0.2 0.12 -0.03 M0.08 0.1 Q0.4 0.5 0.2 0.62 Q-0.05 0.6 0.08 0.1 M-0.08 0.1 Q-0.4 0.5 -0.2 0.62 Q0.05 0.6 -0.08 0.1 M-0.12 -0.03 Q-0.55 -0.3 -0.65 -0.05 Q-0.6 0.2 -0.12 -0.03',
  },
  // A memory node: a web of threads round a knot.
  memory: { d: 'M0 0 m-0.12 0 a0.12 0.12 0 1 0 0.24 0 a0.12 0.12 0 1 0 -0.24 0 M0 -0.12 L0 -0.65 M0.1 0.07 L0.55 0.35 M-0.1 0.07 L-0.55 0.35 M0.12 0 L0.6 -0.3 M-0.12 0 L-0.6 -0.3 M0 0.12 L0 0.65' },
  // The heart: a rounded heart with a root wrapped round it.
  heart: { d: 'M0 0.6 Q-0.7 0.05 -0.45 -0.4 Q-0.2 -0.65 0 -0.3 Q0.2 -0.65 0.45 -0.4 Q0.7 0.05 0 0.6 Z M-0.55 0 Q0 0.25 0.55 -0.1' },
  // The lookout: a peak with a flag.
  lookout: { d: 'M-0.7 0.55 L0 -0.25 L0.7 0.55 Z M0 -0.25 L0 -0.7 L0.35 -0.55 L0 -0.42' },
  // Overworld landmarks. Camp: a tent with its flap open.
  hut: { d: 'M-0.62 -0.02 L0 -0.6 L0.62 -0.02 M-0.44 -0.16 L-0.44 0.52 L0.44 0.52 L0.44 -0.16 M-0.14 0.52 L-0.14 0.14 L0.14 0.14 L0.14 0.52' },
  camp: { d: 'M-0.65 0.5 L0 -0.55 L0.65 0.5 Z M0 -0.55 L0 0.5 M-0.22 0.5 L0 0.1 L0.22 0.5 M0 -0.55 L0 -0.78' },
  // Garden: a drooping plant in a bed.
  garden: { d: 'M0 0.55 L0 -0.2 Q0.02 -0.55 0.4 -0.5 M0 0.15 Q-0.3 0.05 -0.5 0.3 M0 -0.05 Q0.28 -0.1 0.45 0.12 M-0.6 0.58 L0.6 0.58' },
  // The Mossback hill: a mound with rib arcs.
  hill: { d: 'M-0.72 0.5 Q-0.6 -0.6 0 -0.62 Q0.6 -0.6 0.72 0.5 Z M-0.4 0.28 Q0 -0.22 0.4 0.28 M-0.22 0.5 Q0 0.05 0.22 0.5' },
  // Tracks: a paw print.
  tracks: {
    d: 'M-0.25 0.4 Q0 0.65 0.25 0.4 Q0.2 0.05 0 0.05 Q-0.2 0.05 -0.25 0.4 Z M-0.5 -0.05 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 a0.1 0.1 0 1 0 -0.2 0 M-0.18 -0.35 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 a0.1 0.1 0 1 0 -0.2 0 M0.18 -0.35 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 a0.1 0.1 0 1 0 -0.2 0 M0.5 -0.05 m-0.1 0 a0.1 0.1 0 1 0 0.2 0 a0.1 0.1 0 1 0 -0.2 0',
    fill: true,
  },
  // Units. Each has its own silhouette so it reads at phone size without color.
  // Hunter: a drawn bow with an arrow.
  hunter: { d: 'M-0.3 -0.6 Q0.45 0 -0.3 0.6 M-0.3 -0.6 L-0.3 0.6 M-0.6 0 L0.55 0 M0.35 -0.15 L0.55 0 L0.35 0.15' },
  // Brewer: a round-bellied flask.
  brewer: {
    d: 'M-0.18 -0.62 L0.18 -0.62 M-0.1 -0.62 L-0.1 -0.22 L-0.45 0.42 Q-0.5 0.6 -0.3 0.6 L0.3 0.6 Q0.5 0.6 0.45 0.42 L0.1 -0.22 L0.1 -0.62 M-0.3 0.2 L0.3 0.2',
  },
  // Spotter: an open eye with lashes.
  spotter: {
    d: 'M-0.7 0.05 Q0 -0.6 0.7 0.05 Q0 0.6 -0.7 0.05 Z M-0.17 0.05 a0.17 0.17 0 1 0 0.34 0 a0.17 0.17 0 1 0 -0.34 0 M-0.4 -0.38 L-0.5 -0.6 M0 -0.45 L0 -0.72 M0.4 -0.38 L0.5 -0.6',
  },
  // Moss-backed boar: a low body, a tusk and short legs.
  boar: {
    d: 'M-0.62 0.32 Q-0.66 -0.25 -0.05 -0.3 Q0.45 -0.3 0.66 0.05 L0.55 0.32 Z M0.52 0.18 Q0.72 0.14 0.74 -0.08 M-0.4 0.32 L-0.4 0.62 M0.28 0.32 L0.28 0.62',
  },
  // Moss boar: a bigger hump with three tufts of moss.
  mossBoar: {
    d: 'M-0.68 0.4 Q-0.62 -0.2 0 -0.25 Q0.62 -0.2 0.68 0.4 Z M-0.42 -0.2 Q-0.4 -0.5 -0.28 -0.22 M-0.08 -0.25 Q-0.05 -0.62 0.1 -0.25 M0.28 -0.2 Q0.32 -0.5 0.44 -0.14 M0.5 0.1 L0.78 0.18',
  },
  // Hollow deer: a stalk under branching antlers.
  deer: {
    d: 'M0 0.62 L0 -0.05 M0 -0.05 L-0.25 -0.35 L-0.48 -0.28 M-0.25 -0.35 L-0.3 -0.68 M0 -0.05 L0.25 -0.35 L0.48 -0.28 M0.25 -0.35 L0.3 -0.68 M-0.2 0.22 L0.2 0.22',
  },
  // Vine snake: an S curve with a forked tongue.
  vineSnake: {
    d: 'M-0.65 0.45 Q-0.25 0.75 -0.1 0.3 Q0.05 -0.2 0.35 -0.05 Q0.7 0.05 0.5 -0.4 M0.5 -0.4 L0.68 -0.55 M0.5 -0.4 L0.72 -0.32',
  },
  // Puffcap: a mushroom cap on a stalk, with spots.
  puffcap: {
    d: 'M-0.68 0.05 Q-0.62 -0.65 0 -0.65 Q0.62 -0.65 0.68 0.05 Z M-0.16 0.05 L-0.16 0.62 L0.16 0.62 L0.16 0.05 M-0.32 -0.32 L-0.3 -0.32 M0.2 -0.4 L0.22 -0.4 M0 -0.15 L0.02 -0.15',
  },
  // Glow beetle: an oval shell split down the middle, with feelers.
  glowBeetle: {
    d: 'M0 0.5 Q0.42 0.5 0.42 0 Q0.42 -0.42 0 -0.42 Q-0.42 -0.42 -0.42 0 Q-0.42 0.5 0 0.5 Z M0 -0.42 L0 0.5 M-0.1 -0.42 L-0.3 -0.72 M0.1 -0.42 L0.3 -0.72 M-0.55 0.1 L-0.82 0.02 M0.55 0.1 L0.82 0.02',
  },
  // Moss lynx: a crouched cat, tufted ears and a tail up behind.
  mossLynx: {
    d: 'M-0.6 0.45 Q-0.6 0 -0.25 -0.05 L-0.3 -0.5 L-0.12 -0.28 L0.05 -0.28 L0.22 -0.5 L0.2 -0.05 Q0.55 0 0.6 0.45 Z M-0.6 0.3 Q-0.85 0.2 -0.8 -0.2 M-0.08 -0.1 L-0.08 -0.05 M0.1 -0.1 L0.1 -0.05',
  },
  // Strangler orchid: a drooping bloom on a thick stalk with a curling vine.
  orchid: {
    d: 'M0 0.7 L0 -0.05 M0 0.7 Q-0.4 0.55 -0.6 0.7 M0 0.7 Q0.4 0.55 0.6 0.7 M0 -0.05 Q-0.7 -0.1 -0.65 -0.5 Q-0.3 -0.45 0 -0.05 M0 -0.05 Q0.7 -0.1 0.65 -0.5 Q0.3 -0.45 0 -0.05 M0 -0.05 Q-0.15 -0.7 0 -0.75 Q0.15 -0.7 0 -0.05 M0.05 0.3 Q0.6 0.25 0.6 -0.15 Q0.6 -0.3 0.45 -0.25',
  },
  // Feeding root: a thick root curling down into the ground, with two rootlets.
  feedRoot: {
    d: 'M-0.1 -0.65 Q0.35 -0.4 0 -0.05 Q-0.4 0.3 -0.05 0.6 M0 -0.05 L0.45 0.15 M-0.2 0.2 L-0.55 0.15',
  },
} satisfies Record<string, Sprite>;

export type SpriteId = keyof typeof sprites;
