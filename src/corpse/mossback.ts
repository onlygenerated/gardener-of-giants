import type { SpriteId } from '../art/sprites';
import { makeBoard, withGround, type Board, type Cell } from '../board/board';
import type { TerrainId } from '../board/terrain';
import { CAMP, type Cost } from '../camp/items';
import { rectangleHexes } from '../fight/state';
import type { KindId } from '../fight/rules';
import { hexKey, neighbors, type Hex } from '../hex/hex';
import type { MomentId } from '../story/story';
import { terrainPatches, type TerrainMix } from '../gen/terrain';
import { hornedMossback } from '../gen/horned';

// The Mossback spans the giant's body. The belly is at the bottom, the flank climbs the left side,
// the rib ridge crosses the middle, and the vein passage leads to the heart and the hump above.
// The chamber grid preserves the route and features. Seeded terrain batches give each area its character.

export const MOSSBACK = {
  cols: 31,
  rows: 56,
  /**
   * Which drawing of the map this is. Saves keep it, so a save made inside an older drawing (13 by 25 before milestone
   * 14, 19 by 41 before Bigger maps and sight, 27 by 64 pointy-top before flat-top hexes) is moved to the mouth of this
   * one instead of onto hexes that no longer mean the same thing.
   */
  shape: 5,
  /** Each hero carries this many finds. More go into the run pack, which is lost if the whole crew falls. */
  itemSlots: CAMP.itemSlots,
  /** Added to the leader's sight range while any hero carries a glowing fungus in a slot. */
  glowSight: 2,
  /** A Hunter leader reads tracks of creatures this many hexes past what it can see. */
  trackReach: 2,
  /** Each hero loses this much when the squad walks through a spore vent hex. A vent never fells anyone: it stops at 1. */
  ventDamage: 1,
  /** How much walking through a vent hex counts against a path, so the squad goes round vents when it can. */
  ventPathCost: 6,
  /** A Brewer leader finds this much more of a Grove's herb (milestone 8 leader perk). */
  herbBonus: 1,
  /** Sweet sap heals the hero carrying it by this much. */
  sapHeal: 4,
  /** Time between steps while the leader walks, in ms. Tokens and the camera glide at this pace (UI cleanup, Dec 17). */
  stepMs: 150,
  /** A token's slide lasts this much longer than a step, so it never comes to rest between the steps of a walk. */
  slideOverlapMs: 40,
};

// Chambers, one letter each. '.' is wall.
//   a belly mouth   b fern hollow   c sap seep   d log slope   e moss shelf   f lynx run
//   g rib ridge   h vent gap   i vein tunnels   j heart hollow   k hump lookout
const CHAMBER_GRID = [
  '.............kkkkk.k...........',
  '...........kkkkkkkkkk..........',
  '...........kkkkkkkkkk..........',
  '............kkkkkkk............',
  '..............kkkkk............',
  '.............jjjkjj............',
  '............jjjjjjjj...........',
  '...........jjjjjjjjjj..........',
  '..........jjjjjjjjjjjj.........',
  '.........jjjjjjjjjjjjj.........',
  '.........jjjjjjjjjjjjj.........',
  '..........jjjjjjjjjjjj.........',
  '..........jjjjjjjjjjj..........',
  '...........jjjjjjjjjj..........',
  '............jjjjjjjj...........',
  '...............iiiii...........',
  '...............iiiii...........',
  '...............iiii............',
  '...............iii.............',
  '...............iii.............',
  '...............iiii............',
  '................iiii...........',
  '................iiiii..........',
  '...............hhhhhhhhhhh.....',
  '..gggggggggggghhhhhhhhhhhhh....',
  '...ggggggggggghhhhhhhhhhhhh....',
  '.....fffffffgg..hhhhhhhhh......',
  '....fffffffff..................',
  '....ffffffffff.................',
  '...fffffffffff.................',
  '...fffffffffff.................',
  '...fffffffffff.................',
  '....fffffffff..................',
  '.....ffffffff..................',
  '......ffdfff...................',
  '......dddddd...................',
  '.....dddddddd..................',
  '...ddddddddddd.......e.........',
  '..ddddddddddddddeeeeeeee.......',
  '..ddddddddddddddddeeeeee.......',
  '..ddddddddddddd.eeeeeee........',
  '...bddddddddd.......e..........',
  '...bbbbb.......................',
  '...bbbbbbbbb...................',
  '...bbbbbbbbbbb.................',
  '..bbbbbbbbbbbb.................',
  '..bbbbbbbbbbbb.................',
  '..bbbbbbbbbbbb.......ccccc.....',
  '....bbbbbbbbbb......cccccccc...',
  '......b.b..bbbbbb.cccccccccc...',
  '............bbbbb.ccccccccc....',
  '.............bbbb.cccc.........',
  '.............bbabaccc..........',
  '.............aaaaaaa...........',
  '.............aaaaaaa...........',
  '..............aaaaa............',
];

// Wall material and fixed encounter markers. Ordinary floor terrain is seeded below.
const GROUND_GRID = [
  '#############.....#.###########',
  '###########..........##########',
  '###########..........##########',
  '############.......############',
  '##############.....############',
  'WWWWWWWWWWWWW..h.h.WWWWWWWWWWWW',
  'WWWWWWWWWWWW.hhhhhhhWWWWWWWWWWW',
  'WWWWWWWWWWWhhhrhhhhhhWWWWWWWWWW',
  'WWWWWWWWWWhhhhrhrhhhhhWWWWWWWWW',
  'WWWWWWWWWhhhhhhphhhhhhWWWWWWWWW',
  'WWWWWWWWWhhhhhhphhhhhhWWWWWWWWW',
  'WWWWWWWWWWhhhhhhhhhhhhWWWWWWWWW',
  'WWWWWWWWWWhhphhhhhhhhWWWWWWWWWW',
  'WWWWWWWWWWWhhhhhhhhhhWWWWWWWWWW',
  'WWWWWWWWWWWWhhhhhhh.WWWWWWWWWWW',
  'WWWWWWWWWWWWWWW.....WWWWWWWWWWW',
  'WWWWWWWWWWWWWWW.....WWWWWWWWWWW',
  'WWWWWWWWWWWWWWW....WWWWWWWWWWWW',
  'WWWWWWWWWWWWWWW...WWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWW...WWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWW....WWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWW....WWWWWWWWWWW',
  'RRRRRRRRRRRRRRRR.....RRRRRRRRRR',
  'RRRRRRRRRRRRRRR...........RRRRR',
  'RR.........................RRRR',
  'RRR........................RRRR',
  'RRRRR.........RR.........RRRRRR',
  'R#R#.........#R#R#R#R#R#R#R#R#R',
  '####..........#################',
  '###...........#################',
  '###...........#################',
  '###...........#################',
  '####.........##################',
  '#####........##################',
  '######......###################',
  '######......###################',
  '#####..r.....##################',
  '###..r........#######.#########',
  '##...rr.................#######',
  '##rrrr.....r............#######',
  '##.rrrr........#.......########',
  '###.rr.....r.#######.##########',
  '###.....#######################',
  '###.........###################',
  '###...........#################',
  '##............#################',
  '##............#################',
  '##............#######.....#####',
  '####..........######........###',
  '######.#.##......#..........###',
  '############.....#.........####',
  '#############....#....#########',
  '#############........##########',
  '#############.......###########',
  '#############.......###########',
  '##############.....############',
];

const GROUND: Record<string, TerrainId> = {
  '#': 'thicket',
  R: 'rib',
  W: 'flesh',
  '.': 'meadow',
  r: 'roots',
  h: 'heartFloor',
  p: 'heartFloor',
};

export type ZoneId = 'belly' | 'flank' | 'ribs' | 'heart' | 'hump';

export const ZONES: Record<ZoneId, string> = { belly: 'Belly', flank: 'Flank', ribs: 'Ribs', heart: 'Heart', hump: 'Hump' };

/** The room types the MVP has. The entry and the lookout are plain chambers with a line each. */
export type RoomType = 'entry' | 'grove' | 'thicket' | 'bloom' | 'vent' | 'memory' | 'heart' | 'lookout';

export const ROOM_TYPES: Record<RoomType, string> = {
  entry: 'Entry',
  grove: 'Grove',
  thicket: 'Thicket',
  bloom: 'Bloom',
  vent: 'Spore vent',
  memory: 'Memory node',
  heart: 'Heart hollow',
  lookout: 'Lookout',
};

/**
 * A fight that waits in a chamber and starts when the squad walks in. Since milestone 13 it plays in place on this map: the
 * creatures start round the chamber's feature hex and the squad where it stands (src/corpse/corpse.ts, startChamberFight).
 */
export interface ChamberFight {
  /** Health cap for young or weakened creatures in the opening encounters. */
  healthCap?: number;
  /** Health of its creatures against the usual, for tougher or weaker ones. Missing means 1. */
  healthScale?: number;
  /** Added to every blow of these creatures (economy sandbox). */
  harder?: number;
  foes: KindId[];
  /**
   * Runs on its own (milestone 9): the squad plays it by a stance and the player watches, steps in or takes over.
   * Small, easy skirmishes only. The first Thicket, the lynx and the boss are manual, and so is any fight that
   * introduces a new environment or mechanic.
   */
  auto?: boolean;
  /** One line shown as the fight opens. */
  intro: string;
  /** What the squad takes from the fight when it wins: item ids. */
  loot: string[];
}

export interface ChamberDef {
  id: string;
  name: string;
  zone: ZoneId;
  type: RoomType;
  /** Shown when the squad walks in. */
  line: string;
  /** Where the chamber's feature sits, as [column, row] in the grids: a bloom, a memory node, the heart, the creature that waits, the way out. */
  feature?: [number, number];
  fight?: ChamberFight;
  /** Shown once, as a card, when the squad steps onto the feature: a memory node's lore. */
  card?: { title: string; text: string };
  /** A story pause (milestone 11): the heroes talk the first time the squad walks into this chamber, before any fight there starts. */
  enterMoment?: MomentId;
  /** A story pause after the chamber's fight is won. */
  winMoment?: MomentId;
  /** A story pause the first time the squad steps onto the feature: the view from the lookout. */
  featureMoment?: MomentId;
}

export const CHAMBER_DEFS: ChamberDef[] = [
  {
    id: 'a',
    name: 'Belly mouth',
    zone: 'belly',
    type: 'entry',
    line: 'A warm, damp clearing edged by hanging leaves, loud with birdsong. The ground is springy underfoot. Step back onto the mouth to walk out.',
    feature: [16, 55],
  },
  {
    id: 'b',
    name: 'Fern hollow',
    zone: 'belly',
    type: 'thicket',
    line: 'Waist-high ferns, and something heavy moving in them.',
    feature: [2, 47],
    fight: { foes: ['mossBoar'], intro: 'A moss boar charges out of the ferns.', loot: ['b-sinew', 'b-bone'] },
  },
  {
    id: 'c',
    name: 'Sap seep',
    zone: 'belly',
    type: 'grove',
    line: 'Amber sap oozes from a crack and pools in the ferns. It smells sweet.',
  },
  {
    id: 'd',
    name: 'Log slope',
    zone: 'flank',
    type: 'thicket',
    line: 'The ground starts to climb. A rotten log lies across the roots, and something waddles inside it.',
    feature: [13, 39],
    fight: { foes: ['puffcap', 'glowBeetle'], auto: true, intro: 'Puffcaps and a swarm of glow beetles spill out of the log.', loot: ['d-spores'] },
  },
  {
    id: 'e',
    name: 'Moss shelf',
    zone: 'flank',
    type: 'grove',
    line: 'Thick mats of moss hold the damp.',
  },
  {
    id: 'f',
    name: 'Lynx run',
    zone: 'flank',
    type: 'thicket',
    line: 'The climb opens into a wide hollow, patched with deep moss. Something keeps pace in the moss, seen only when it moves.',
    feature: [10, 29],
    enterMoment: 'moss',
    // The moss lynx (milestone 10): lying in the run's moss (on this map since milestone 14), seen only when it moves. Manual.
    fight: { foes: ['mossLynx'], intro: 'The moss that kept pace with you stops, and a moss lynx steps out of it.', loot: ['f-sinew', 'f-pelt'] },
  },
  {
    id: 'g',
    name: 'Rib ridge',
    zone: 'ribs',
    type: 'grove',
    line: 'Pale ridges curve out of the earth.',
    enterMoment: 'ribs',
  },
  {
    id: 'h',
    name: 'Vent gap',
    zone: 'ribs',
    type: 'grove',
    line: 'Loose spores cling to the underside of the leaves.',
  },
  {
    id: 'i',
    name: 'Vein tunnels',
    zone: 'heart',
    type: 'grove',
    line: 'The way narrows and twists like a vein. The walls glisten, and a soft glow grows from the cracks.',
    enterMoment: 'heartbeat',
  },
  {
    id: 'j',
    name: 'Heart hollow',
    zone: 'heart',
    type: 'heart',
    line: 'A round chamber, glowing soft green. The floor beats in a slow, steady rhythm.',
    feature: [15, 7],
    fight: { foes: ['orchid'], intro: 'A vine draws back to strike. Thick roots anchor the orchid.', loot: ['j-resin', 'j-fibre'] },
  },
  {
    id: 'k',
    name: 'Hump lookout',
    zone: 'hump',
    type: 'lookout',
    line: 'A last climb out into the open air. The birdsong has faded.',
    feature: [15, 0],
    featureMoment: 'hump',
  },
];

export interface ItemDef {
  name: string;
  note: string;
  /** Resources it adds to the stockpile when the squad gets it out. */
  gives?: Cost;
  /** A story item kept in the stockpile's artifacts. */
  artifact?: string;
  /** While a hero carries it in a slot, the leader sees this much farther. */
  sight?: number;
  /** It can be used from a slot: sweet sap heals the hero carrying it. */
  heal?: number;
}

/** Every find and every piece of loot, by id. Each id is one thing, found once. */
export const ITEMS: Record<string, ItemDef> = {
  'c-resin': { name: 'Amber resin', note: 'A lump of sap, hardening. Makes salves.', gives: { resin: 2 } },
  'c-sap': { name: 'Sweet sap', note: 'It heals the hero who drinks it. Carried out unused, it keeps as resin.', gives: { resin: 1 }, heal: MOSSBACK.sapHeal },
  'e-moss': { name: 'Moss', note: 'Soft fibres ready to dry.', gives: { moss: 1 } },
  'g-bark': { name: 'Resin flakes', note: 'Brittle chips of dried sap.', gives: { resin: 1 } },
  'g-bone': { name: 'Bone shard', note: 'A chip off the ridge. It is bone, not stone.', gives: { bone: 1 } },
  'h-spores': { name: 'Spore sacs', note: 'Dry pods packed with spores.', gives: { sporeSacs: 1 } },
  'i-glow': { name: 'Glowing fungus', note: 'Carried in a slot, it helps the Hunter read tracks from farther off.', gives: { sporeSacs: 1 }, sight: MOSSBACK.glowSight },
  'i-moss': { name: 'Vein moss', note: 'Dark, damp moss from the tunnel walls.', gives: { moss: 1 } },
  'k-amber': { name: 'Sun amber', note: 'A rare knot of golden sap.', gives: { resin: 4 } },
  'k-moss': { name: 'Hump moss', note: 'Dry moss from the top of the hump. Burns well.', gives: { moss: 1 } },
  'b-sinew': { name: 'Boar sinew', note: 'From the moss boar.', gives: { sinew: 1 } },
  'b-bone': { name: 'Boar tusk', note: 'From the moss boar.', gives: { bone: 1 } },
  'd-spores': { name: 'Puffcap sacs', note: 'What is left of the puffcaps.', gives: { sporeSacs: 2 } },
  'f-sinew': { name: 'Lynx sinew', note: 'Long and tough.', gives: { sinew: 1 } },
  'f-pelt': { name: 'Lynx claw', note: 'Curved and pale, with moss still caught in it.', gives: { bone: 1 } },
  'j-resin': { name: 'Amber resin', note: 'Thick sap collected from the roots.', gives: { resin: 3 } },
  'j-fibre': { name: 'Tough fibres', note: 'Strong enough to use as sinew.', gives: { sinew: 2 } },
  'e-seeds': { name: 'Bloom seeds', note: 'They rattle like spore sacs.', gives: { sporeSacs: 2 } },
};

/**
 * What lies in the economy sandbox's places or drops from a creature there, by material. An id is the material, how much of
 * it, and a number of its own: "wood-3-1". What it is worth is read from the id (src/econ/sites.ts).
 */
const SANDBOX_ITEMS: Record<string, ItemDef> = {
  food: { name: 'Something to eat', note: 'Fruit, roots or a fish. Camp will be glad of it.' },
  wood: { name: 'Dry timber', note: 'Straight and sound.' },
  stone: { name: 'Squared stone', note: 'Someone cut this once.' },
  fiber: { name: 'Bundle of fiber', note: 'Long and tough. Good for rope.' },
  resin: { name: 'Amber resin', note: 'Thick and golden, and still a little soft.' },
  moss: { name: 'Deep moss', note: 'Damp and springy, a whole mat of it.' },
  spores: { name: 'Spore sacs', note: 'Heavy pods, tightly packed.' },
  bone: { name: 'Bone', note: 'A clean length of it, pale and light.' },
  silk: { name: 'Silk', note: 'Strands finer than hair. They do not break.' },
  quill: { name: 'Curled quill', note: 'Nobody can say what it is for.' },
  pearl: { name: 'Bog pearl', note: 'Nobody can say what it is for.' },
};
const SANDBOX_ID = /^([a-z]+)-\d+-\d+(?:-([a-z_]+))?$/;

/** A find lying in a chamber: walk onto it to pick it up. */
export interface FindDef {
  id: string;
  at: [number, number];
  /** A Grove's herb: a Brewer leader finds a little more of it. */
  herb?: boolean;
}

export const FIND_DEFS: FindDef[] = [
  { id: 'c-resin', at: [26, 49], herb: true },
  { id: 'c-sap', at: [23, 48] },
  { id: 'e-moss', at: [21, 39] },
  { id: 'g-bark', at: [2, 24] },
  { id: 'g-bone', at: [4, 25] },
  { id: 'h-spores', at: [24, 24] },
  { id: 'i-glow', at: [16, 18] },
  { id: 'i-moss', at: [17, 21], herb: true },
  { id: 'k-moss', at: [12, 1] },
];

/** The extra herb a Brewer leader finds with a Grove find. */
export function herbId(findId: string): string {
  return `${findId}+herb`;
}

/** An item by id, including a Brewer's extra herbs. */
export function itemDef(id: string): ItemDef {
  if (ITEMS[id]) return ITEMS[id];
  const [, kind = '', named] = SANDBOX_ID.exec(id) ?? [];
  const sandbox = SANDBOX_ITEMS[kind];
  // A food or a fiber goes by its own name.
  if (sandbox) return named ? { ...sandbox, name: named[0].toUpperCase() + named.slice(1).replaceAll('_', ' ') } : sandbox;
  if (id.endsWith('+herb')) {
    const base = ITEMS[id.slice(0, -'+herb'.length)];
    const res = base?.gives ? (Object.keys(base.gives)[0] as keyof Cost) : 'moss';
    return { name: `Extra ${base?.name.toLowerCase() ?? 'herbs'}`, note: 'The Brewer spotted more growing nearby.', gives: { [res]: MOSSBACK.herbBonus } };
  }
  return { name: id, note: '' };
}

/** What a bloom can do when touched. One is picked by the run's seed. */
export interface BloomOutcome {
  id: 'nectar' | 'sting' | 'seeds' | 'glow';
  title: string;
  text: string;
}

export const BLOOM_OUTCOMES: BloomOutcome[] = [
  { id: 'nectar', title: 'Sweet nectar', text: 'The flower opens and a sweet smell rolls out. Everyone feels better: each hero heals 4.' },
  { id: 'sting', title: 'Stinging pollen', text: 'The flower snaps shut and a cloud of pollen stings. Each hero loses 2, but no lower than 1.' },
  { id: 'seeds', title: 'Rattling seeds', text: 'The petals drop and a pod of seeds rolls loose. You pick them up.' },
  { id: 'glow', title: 'A glow', text: 'The petals light up, and the light runs ahead along the ground. The way ahead shows for a moment.' },
];

export const BLOOM = { nectarHeal: 4, stingDamage: 2 };

export interface Chamber extends ChamberDef {
  hexes: Hex[];
  /** The feature's hex, when there is one. */
  at?: Hex;
}

export interface Find extends FindDef {
  hex: Hex;
  chamber: string;
}

export interface Corpse {
  board: Board;
  chambers: Chamber[];
  /** Chamber id by hex key. Walls have none. */
  chamberOf: Map<string, string>;
  /** The way in and out. */
  mouth: Hex;
  /** The way on to the next level of a mine or a great tree, once there is one (src/econ/depths.ts). */
  stairs?: Hex;
  finds: Find[];
  /** Starting positions of the orchid encounter’s drifting clouds. */
  pollen?: Hex[];
  /** The neck is blocked until the heart vine dies. */
  sealed?: Board;
  /** Silhouette visible from the lookout, independent of exploration memory. */
  outline?: Set<string>;
}

export const FEATURE_SPRITE: Partial<Record<RoomType, SpriteId>> = { entry: 'mouth', bloom: 'bloom', memory: 'memory', heart: 'heart', lookout: 'lookout' };

export function buildCorpse(chambers: string[] = CHAMBER_GRID, ground: string[] = GROUND_GRID): Corpse {
  const { cols, rows } = MOSSBACK;
  const hexes = rectangleHexes(cols, rows);
  if (chambers.length !== rows || ground.length !== rows) throw new Error('Mossback grids have the wrong number of rows');
  const at = (col: number, row: number): Hex => hexes[row * cols + col];
  const cells: Cell[] = [];
  const pollen: Hex[] = [];
  const chamberOf = new Map<string, string>();
  for (let row = 0; row < rows; row++) {
    if (chambers[row].length !== cols || ground[row].length !== cols) throw new Error(`Mossback row ${row} is not ${cols} wide`);
    for (let col = 0; col < cols; col++) {
      const h = at(col, row);
      const terrain = GROUND[ground[row][col]];
      if (!terrain) throw new Error(`Unknown ground '${ground[row][col]}' at ${col},${row}`);
      const ch = chambers[row][col];
      cells.push({ hex: h, terrain });
      if (ground[row][col] === 'p') pollen.push(h);
      if (ch !== '.') chamberOf.set(hexKey(h), ch);
    }
  }
  const list: Chamber[] = CHAMBER_DEFS.map((d) => ({
    ...d,
    hexes: hexes.filter((h) => chamberOf.get(hexKey(h)) === d.id),
    at: d.feature ? at(d.feature[0], d.feature[1]) : undefined,
  }));
  const finds: Find[] = FIND_DEFS.map((f) => {
    const hex = at(f.at[0], f.at[1]);
    return { ...f, hex, chamber: chamberOf.get(hexKey(hex)) ?? '' };
  });
  const mouth = list.find((c) => c.type === 'entry')!.at!;
  return { board: makeBoard(cells), chambers: list, chamberOf, mouth, finds, pollen };
}

const REGION_TERRAIN: Readonly<Record<string, TerrainMix>> = {
  a: { moss: 0.12 },
  b: { roots: 0.12, moss: 0.18 },
  c: { roots: 0.12, moss: 0.28 },
  d: { roots: 0.27, moss: 0.12 },
  e: { moss: 0.42 },
  f: { moss: 0.28 },
  g: { roots: 0.14, moss: 0.20 },
  h: { roots: 0.18, moss: 0.26 },
  i: { moss: 0.12 },
  k: { moss: 0.18 },
};

const MOSSBACK_LAYOUT = buildCorpse();

function paintMossback(seed: number): Corpse {
  const map = MOSSBACK_LAYOUT;
  const changes: [Hex, TerrainId][] = [];
  for (const [index, chamber] of map.chambers.entries()) {
    const interior = chamber.hexes.filter((hex) =>
      neighbors(hex).every((neighbor) => {
        const owner = map.chamberOf.get(hexKey(neighbor));
        return !owner || owner === chamber.id;
      }),
    );
    const patches = terrainPatches(seed ^ Math.imul(index + 1, 0x9e3779b1), interior, REGION_TERRAIN[chamber.id] ?? {});
    for (const hex of chamber.hexes) {
      const key = hexKey(hex);
      let terrain = patches.get(key) ?? 'meadow';
      if (chamber.id === 'f' && chamber.at && key === hexKey(chamber.at)) terrain = 'moss';
      if (chamber.id === 'j') terrain = map.board.byKey.get(key)?.terrain === 'roots' ? 'roots' : 'heartFloor';
      changes.push([hex, terrain]);
    }
  }
  return { ...map, board: withGround(map.board, changes) };
}

export const MOSSBACK_MAP: Corpse = paintMossback(0);

export function mossbackMap(seed: number): Corpse {
  return hornedMossback(seed, CHAMBER_DEFS);
}
