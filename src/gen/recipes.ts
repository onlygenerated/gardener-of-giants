import type { TerrainId } from '../board/terrain';
import { CHAMBER_DEFS, MOSSBACK_MAP, type ChamberDef } from '../corpse/mossback';
import type { KindId } from '../fight/rules';

// Generated maps (side track G1): a room is a recipe, not a place. A recipe says how big a room is, what ground and walls
// it has, which creatures wait in it and what lies in it. The generator (generate.ts) rolls a new room from each recipe
// every time, so two runs of the fern hollow share a feel but not a layout. Every tunable number is in GEN or a recipe.

export const GEN = {
  /**
   * The board the generator lays rooms on. Rooms were twice the size of the first hand-made Mossback's (Phil, Dec 16) and
   * doubled again with Bigger maps and sight (Phil, Dec 17), so about four times the first ones and twice the redrawn
   * hand-made map. The board grew with them, from 25 by 59 to 35 by 83, with room to spare so a layout almost always fits.
   * With flat-top hexes (Dec 18) the same board is 40 columns of 72: columns sit closer together than pointy rows did.
   */
  cols: 40,
  rows: 72,
  /** The mouth room starts on the bottom row, at least this many columns in from either side. */
  mouthInset: 4,
  /** How hard a growing room prefers hexes with many room neighbors: higher gives rounder rooms. */
  roundness: 4,
  /** Chance that a hex takes the ground of a painted neighbor instead of a fresh roll, so ground comes in patches. */
  clump: 0.5,
  /** Spots tried for each doorway before the layout is thrown away. */
  doorTries: 12,
  /** Layouts tried for one seed before giving up. Each is rolled from the seed, so the result is still the same every time. */
  maxTries: 60,
  /**
   * A landmark room marked deep has its feature at least this share of the longest walk from the mouth, so the orchid
   * spot is always far in.
   */
  deep: 0.7,
  /**
   * The fairness check (side track G3): the automatic planner plays each fight room this many times, and the room passes
   * when it wins at least `fairWins` of them. A room that fails is rolled again, at most `fairRerolls` times; after that
   * the roll the planner did best in stays. Wins near 80 to 90 percent is the target.
   */
  fairPlays: 4,
  fairWins: 3,
  fairRerolls: 8,
};

/** Which way a room grows from the room it hangs off. Up is toward the hump, away from the mouth. */
export type Heading = 'up' | 'side';

/** Where a room's feature sits: on the bottom row (the way in), the middle of the room, or as far from the doorway as it gets. */
export type FeatureRule = 'mouth' | 'center' | 'far';

export interface RoomRecipe {
  /** Sites with their own chambers supply the description and fixed encounters here. */
  definition?: Omit<ChamberDef, 'id'>;
  /** A room with no local definition uses the Mossback chamber and finds for this id. */
  id: string;
  /** The room it hangs off, by id. The first recipe is the mouth and hangs off nothing; others default to the one before. */
  from?: string;
  heading: Heading;
  /** A room is a round blob; a tunnel is a single hex wide and winds. */
  shape: 'room' | 'tunnel';
  /** Hexes in the room, lowest and highest. */
  size: [number, number];
  /** The wall that grows round it. */
  wall: TerrainId;
  /** Plain ground: the feature and the hexes just inside the doorway get this. */
  floor: TerrainId;
  /** The rest of the ground, rolled by weight. Ground that blocks the way (pools) never cuts a room in two. */
  ground: Partial<Record<TerrainId, number>>;
  /** At least this much of a ground, so a creature has what it needs (moss for the lynx to lie in, vents in the vent gap). */
  atLeast?: Partial<Record<TerrainId, number>>;
  /** Ground laid close round the feature: the orchid's feeding roots and its pollen. */
  around?: { terrain: TerrainId; reach: number; count: number }[];
  /** Ground on the doorway hex into this room: most are a curtain of vines. Defaults to the room's floor. */
  door?: TerrainId;
  feature?: FeatureRule;
  /** Creatures that wait here, each kind with how many of it, lowest and highest. Glow beetles come as a swarm. */
  foes?: { kind: KindId; count: [number, number] }[];
  /** A landmark rule: deep means the room always lies far from the mouth (GEN.deep). */
  landmark?: 'deep';
}

/** The hand-made chamber a recipe takes its words from. */
export function chamberDef(id: string): ChamberDef {
  const def = CHAMBER_DEFS.find((d) => d.id === id);
  if (!def) throw new Error(`No chamber '${id}' for a recipe`);
  return def;
}

/** The finds that lie in a chamber of the hand-made map: a generated room carries the same ones. */
export function findsOf(id: string): { id: string; herb?: boolean }[] {
  return MOSSBACK_MAP.finds.filter((f) => f.chamber === id).map((f) => (f.herb ? { id: f.id, herb: true } : { id: f.id }));
}

/**
 * The Mossback as recipes: the same eleven chambers as the hand-made map, in the order the squad meets them. The four
 * fight rooms (fern hollow, log slope, lynx run and the orchid's heart hollow) keep their creatures; the heart hollow is
 * the landmark that always lies deep.
 */
export const MOSSBACK_RECIPES: RoomRecipe[] = [
  { id: 'a', heading: 'up', shape: 'room', size: [32, 48], wall: 'thicket', floor: 'meadow', ground: { meadow: 3, fern: 1, moss: 1 }, feature: 'mouth' },
  {
    id: 'b',
    heading: 'up',
    shape: 'room',
    size: [88, 120],
    wall: 'thicket',
    floor: 'meadow',
    ground: { fern: 4, meadow: 3, moss: 1 },
    door: 'vines',
    feature: 'center',
    foes: [{ kind: 'mossBoar', count: [1, 1] }],
  },
  { id: 'c', from: 'a', heading: 'side', shape: 'room', size: [36, 56], wall: 'thicket', floor: 'meadow', ground: { fern: 3, meadow: 2, pool: 1 }, door: 'vines' },
  {
    id: 'd',
    from: 'b',
    heading: 'up',
    shape: 'room',
    size: [88, 120],
    wall: 'thicket',
    floor: 'meadow',
    ground: { meadow: 3, fern: 2, roots: 2 },
    door: 'vines',
    feature: 'center',
    foes: [
      { kind: 'puffcap', count: [1, 2] },
      { kind: 'glowBeetle', count: [1, 1] },
    ],
  },
  { id: 'e', heading: 'side', shape: 'room', size: [32, 48], wall: 'thicket', floor: 'moss', ground: { moss: 1 }, door: 'vines', feature: 'center' },
  {
    id: 'f',
    from: 'd',
    heading: 'up',
    shape: 'room',
    size: [120, 160],
    wall: 'thicket',
    floor: 'meadow',
    ground: { meadow: 3, fern: 2, moss: 3, vines: 1 },
    atLeast: { moss: 32 },
    door: 'vines',
    feature: 'center',
    foes: [{ kind: 'mossLynx', count: [1, 1] }],
  },
  { id: 'g', heading: 'up', shape: 'room', size: [40, 56], wall: 'rib', floor: 'meadow', ground: { moss: 2, meadow: 2, fern: 1 }, door: 'vines', feature: 'far' },
  { id: 'h', heading: 'side', shape: 'room', size: [64, 88], wall: 'rib', floor: 'meadow', ground: { meadow: 3, spores: 2, moss: 1 }, atLeast: { spores: 16 } },
  { id: 'i', heading: 'up', shape: 'tunnel', size: [12, 18], wall: 'flesh', floor: 'vein', ground: { vein: 1 } },
  {
    id: 'j',
    heading: 'up',
    shape: 'room',
    size: [160, 208],
    wall: 'flesh',
    floor: 'heartFloor',
    ground: { heartFloor: 1 },
    around: [
      { terrain: 'roots', reach: 1, count: 3 },
      { terrain: 'pollen', reach: 3, count: 4 },
    ],
    feature: 'center',
    foes: [{ kind: 'orchid', count: [1, 1] }],
    landmark: 'deep',
  },
  { id: 'k', heading: 'up', shape: 'room', size: [40, 64], wall: 'thicket', floor: 'meadow', ground: { meadow: 2, moss: 1, fern: 1 }, feature: 'far' },
];
