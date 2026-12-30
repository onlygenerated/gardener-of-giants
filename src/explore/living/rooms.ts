// The rooms inside the walking giant. A run goes through one of each depth. Rows are read top to bottom, odd columns sit half a hex lower.
// . floor   # wall   o rib to hold   ~ bile   O drop   N nerve   R rein   + moss   X way on   S start   | sliding column
// m mite   c clinger   h gall hog   g guard   b gallstone   C a Spindling in a cocoon   D the driver   ? a creature picked from the room's pool

export const COLS = 9;
export const ROWS = 10;

export interface Room {
  /** 0 to 3. Each depth picks one of its rooms. */
  depth: number;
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
    depth: 0,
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
      'SS..|~~Co',
    ],
    strips: { 4: '###..###.###' },
    pool: 'mmc',
    leans: [[2], [0]],
  },
  {
    depth: 0,
    name: 'The knee',
    line: 'The joint grinds sideways with each step. Hit the blue nerve and the giant stands still for longer.',
    grid: [
      'XX#..|..+',
      '..#..|.#.',
      '.....|.#C',
      '.o##.|...',
      '..#?.|.~.',
      '..#..|.~~',
      'm.#.o|...',
      '.....|.N#',
      '.~~..|..S',
      'o.~..|oSS',
    ],
    strips: { 5: '##.###..####' },
    pool: 'mmc',
    leans: [[2], [0]],
  },
  {
    depth: 1,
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
      'oC...o.SS',
    ],
    strips: {},
    pool: 'mch',
    leans: [[2, 3], [0, 5]],
  },
  {
    depth: 1,
    name: 'The gut',
    line: 'The floor falls away in the middle. Let the giant do the pushing.',
    grid: [
      '..o.X.o..',
      'Cm..X...h',
      '.##...##.',
      '...OOO...',
      'b..#O#..b',
      '~..?.?..~',
      '~~.....~~',
      '.o.OO..o.',
      '+..#N..#.',
      '#..SSS..#',
    ],
    strips: {},
    pool: 'mc',
    leans: [[2, 3], [0, 5]],
  },
  {
    depth: 1,
    name: 'The lung',
    line: 'It breathes with each step, and throws you up and down instead of sideways.',
    grid: [
      'X.o.#....',
      'X...#.m.o',
      '.##...##.',
      '..~..o..C',
      'o.~.#..?.',
      '....#....',
      '.#?...#.~',
      '.#o.~.#.~',
      '.....b..S',
      'o.#+..oSS',
    ],
    strips: {},
    pool: 'mmch',
    leans: [[1, 2], [4, 5]],
  },
  {
    depth: 2,
    name: 'The marrow',
    line: 'A narrow way up through bone. The side chamber behind the wall has moss and a captive.',
    grid: [
      '#XX.|..o.',
      '.g..|.##.',
      '.##.|.#C.',
      'o#..|....',
      '...b|.?.o',
      '.?..|.##.',
      '##.o|..#.',
      '....|N.b.',
      'oS..|~~.+',
      'SS#.|~~.o',
    ],
    strips: { 4: '###..#..####' },
    pool: 'mhg',
    leans: [[2, 1], [0, 4]],
  },
  {
    depth: 2,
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
      'SS|..?|Co',
    ],
    strips: { 2: '###..###.###', 6: '##.####..###' },
    pool: 'mcg',
    leans: [[2, 3], [0, 5]],
  },
  {
    depth: 2,
    name: 'The windpipe',
    line: 'The colonizers have a camp in here. The walls still move.',
    grid: [
      '#.o|XXX|C',
      'b..|...|.',
      '..?|...|g',
      '#..|.#.|.',
      '..#|O#O|o',
      '...|...|.',
      'o..|g.?|.',
      '.~~|.N.|#',
      '.~S|...|+',
      'oSS|..b|.',
    ],
    strips: { 3: '##..##.#..##', 7: '##.##..##.##' },
    pool: 'mcg',
    leans: [[2, 3], [0, 5]],
  },
  {
    depth: 3,
    name: 'The reins',
    line: 'The driver leans it wherever hurts you most. Each rein you cut takes away one way to lean.',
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
