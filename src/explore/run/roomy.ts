import type { Tune } from '../../econ/economy';

// A run's own numbers for filling camp with people, so there are some to spare when the giant comes, and iron near camp. The game keeps its
// own (ECON and BUILDINGS in src/econ/data.ts).

export const ROOMY: Tune = {
  /** By the guest hut's level. */
  beds: [3, 6, 9, 12],
  /** Days an empty bed waits for someone. */
  guestEvery: 1,
  visitEvery: 3,
  visitEveryTrader: 2,
  sureMine: true,
  /** About a quarter cheaper than the game's, with no silk until the last level. */
  hut: [
    { cost: { wood: 9, fiber: 6, stone: 4 }, gives: 'Beds for 6.' },
    { cost: { wood: 15, fiber: 12, stone: 9 }, gives: 'Beds for 9.' },
    { cost: { wood: 24, fiber: 21, stone: 15, silk: 6 }, gives: 'Beds for 12.' },
  ],
};
