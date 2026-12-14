// The art folder. Placeholder sprites are SVG path data in a unit box from -1 to 1, drawn in ink
// and scaled to the hex. Each one has a distinct shape so it reads at phone size without color.
// A later art pass swaps these for real drawings without touching the board code.

export interface Sprite {
  /** Path data in unit coordinates, centered on 0,0. */
  d: string;
  /** Draw as a filled shape instead of an ink stroke. */
  fill?: boolean;
}

export const sprites = {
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
  // Units. Each has its own silhouette so it reads at phone size without color.
  // Hunter: a drawn bow with an arrow.
  hunter: { d: 'M-0.3 -0.6 Q0.45 0 -0.3 0.6 M-0.3 -0.6 L-0.3 0.6 M-0.6 0 L0.55 0 M0.35 -0.15 L0.55 0 L0.35 0.15' },
  // Brewer: a round-bellied flask.
  brewer: {
    d: 'M-0.18 -0.62 L0.18 -0.62 M-0.1 -0.62 L-0.1 -0.22 L-0.45 0.42 Q-0.5 0.6 -0.3 0.6 L0.3 0.6 Q0.5 0.6 0.45 0.42 L0.1 -0.22 L0.1 -0.62 M-0.3 0.2 L0.3 0.2',
  },
  // Thornback: a humped back with thorns.
  thornback: { d: 'M-0.65 0.35 Q-0.6 -0.35 0 -0.4 Q0.6 -0.35 0.65 0.35 Z M-0.35 -0.3 L-0.45 -0.62 M0 -0.4 L0 -0.72 M0.35 -0.3 L0.45 -0.62' },
  // Spitter: a bulb on a stalk, mouth open.
  spitter: { d: 'M0 0.65 L0 0.2 M-0.42 -0.12 a0.42 0.34 0 1 0 0.84 0 a0.42 0.34 0 1 0 -0.84 0 M-0.18 -0.12 L0.18 -0.12' },
} satisfies Record<string, Sprite>;

export type SpriteId = keyof typeof sprites;
