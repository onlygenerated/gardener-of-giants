// The four rooms inside the walking giant. Rows are read top to bottom, odd columns sit half a hex lower.
// . floor   # wall   o rib to hold   ~ bile   O drop   N nerve   R rein   + moss   X way on   S start   | sliding column
// m mite   c clinger   h gall hog   g guard   b gallstone   D the driver   ? a creature picked from the room's pool

export const COLS = 9;
export const ROWS = 10;

export interface Room {
  name: string;
  line: string;
  grid: string[];
  /** Sliding columns: 12 tiles, of which 10 show. They move two rows with each step. Open tiles only at 2 to 9. */
  strips: Record<number, string>;
  pool: string;
  /** Lean directions the giant picks from here, one left list and one right list, used in turn. */
  leans: [number[], number[]];
}

export const ROOMS: Room[] = [
  {
    name: 'The shin',
    line: 'Every step throws you sideways. Put a wall at your back, hold a rib, or brace.',
    grid: [
      '..o.|.XX#',
      '..m.|....',
      '.##.|.#c.',
      '....|.#o.',
      'o.~.|....',
      '..~.|N.?.',
      '....|.##.',
      '##..|....',
      'S.o.|~~.+',
      'SS..|~~.o',
    ],
    strips: { 4: '###..###.###' },
    pool: 'mmc',
    leans: [[2], [0]],
  },
  {
    name: 'The belly',
    line: 'Bile slops to the low side with each step. Gallstones roll, and they hit hard.',
    grid: [
      'XX..#..+.',
      '....#.b.o',
      '.~~...~~.',
      'o~~.?.~~.',
      '....O....',
      '#.?OOO..m',
      '#.......N',
      '..~~#~~..',
      'b.~~.~~.S',
      'o....o.SS',
    ],
    strips: {},
    pool: 'mch',
    leans: [[2, 3], [0, 5]],
  },
  {
    name: 'The ribs',
    line: 'Two rows of muscle slide with each step. Ride them, or wait for the gap.',
    grid: [
      '#+|.o.|XX',
      '..|...|..',
      '.?|.#.|?.',
      '..|.#.|.o',
      'o.|.h.|..',
      '..|O.O|..',
      '.#|.N.|#.',
      '..|...|..',
      'S.|b.o|..',
      'SS|..?|.o',
    ],
    strips: { 2: '###..###.###', 6: '##.####..###' },
    pool: 'mcg',
    leans: [[2, 3], [0, 5]],
  },
  {
    name: 'The reins',
    line: 'Cut the three silk reins. Then nothing ties the driver down.',
    grid: [
      '#R..D..R#',
      '.........',
      '.o..g..o.',
      '...#.#...',
      '.?..O..g.',
      '...OOO...',
      '+..#R#..b',
      '.o.....o.',
      '...~.~...',
      '#.S...S.#',
    ],
    strips: {},
    pool: 'gh',
    leans: [[2, 3, 1], [0, 5, 4]],
  },
];
