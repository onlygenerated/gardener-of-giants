import type { SpriteId } from '../art/sprites';
import { makeBoard, type Board, type Cell } from '../board/board';
import type { TerrainId } from '../board/terrain';
import { CAMP, type Cost } from '../camp/items';
import { rectangleHexes } from '../fight/state';
import type { KindId } from '../fight/rules';
import { hexKey, type Hex } from '../hex/hex';
import type { MomentId } from '../story/story';

// The Mossback (milestone 8): one top-down hex map of a small dead giant, 11 chambers in five zones, explored
// room by room under fog. It is drawn as two text grids of the same size, so it is easy to edit: one gives
// each hex its chamber, the other its ground. Every number the corpse uses is in MOSSBACK.
//
// The body is the map. The belly is at the bottom, where the squad walks in. The flank climbs the left side,
// the ribs cross the middle, vein tunnels narrow up to the heart, and a last climb reaches the hump lookout.
//
// Milestone 14 reshaped it for fights played in place: the four fight chambers (fern hollow, log slope, lynx run and
// heart hollow) are wide rooms of 25 to 50 hexes, while the way between chambers is a single doorway hex, most of
// them a curtain of vines, and the vein tunnels and the rib ridge stay narrow. What a set-piece needs lies on the map
// itself: moss in the lynx run for the lynx to lie in, and in the heart hollow the orchid's feeding roots (roots
// ground round the heart) and its pollen clouds (pollen ground, which settles once the orchid falls).
//
// Bigger maps and sight redrew it about twice as big again, 27 by 64, with nothing more inside the rooms. The fight rooms
// are 60 to 100 hexes, a door or a short neck of tunnel joins each pair of chambers, and each fight room's creatures lie
// toward its far side, about 6 to 10 hexes in from the way in, so all three heroes are inside before anything stirs.
//
// Flat-top hexes (Dec 18) redrew it once more on a grid of 31 straight columns by 56 rows, the same size on screen with
// the same rooms, creatures and finds. Odd columns sit half a hex lower, so a column of hexes runs straight up and down:
// the vein tunnels and most necks are straight columns, and the rib ridge runs across as a gentle zigzag.

export const MOSSBACK = {
  cols: 31,
  rows: 56,
  /**
   * Which drawing of the map this is. Saves keep it, so a save made inside an older drawing (13 by 25 before milestone
   * 14, 19 by 41 before Bigger maps and sight, 27 by 64 pointy-top before flat-top hexes) is moved to the mouth of this
   * one instead of onto hexes that no longer mean the same thing.
   */
  shape: 4,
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
  '................k..............',
  '...............jkj.............',
  '.............jjjjjjj...........',
  '...........jjjjjjjjjj..........',
  '..........jjjjjjjjjjjj.........',
  '.........jjjjjjjjjjjjj.........',
  '.........jjjjjjjjjjjjj.........',
  '..........jjjjjjjjjjjj.........',
  '..........jjjjjjjjjjj..........',
  '...........jjjjjjjjjj..........',
  '............jjjjjjj............',
  '.................i.............',
  '.................i.............',
  '.................i.............',
  '................i..............',
  '................i..............',
  '................ii.............',
  '.................i.............',
  '.................i.............',
  '...............h.hhhhhhh.h.....',
  '..gggg.g.g.g..hhhhhhhhhhhhh....',
  '...gg.g.g.g.gghhhhhhhhhhhhh....',
  '......ff.f......h.hhhhh.h......',
  '.....fffffff...................',
  '....ffffffffff.................',
  '...fffffffffff.................',
  '...fffffffffff.................',
  '...fffffffffff.................',
  '....fffffffff..................',
  '.....ffffffff..................',
  '......f.d.f....................',
  '........d......................',
  '.....d.ddd.d...................',
  '...ddddddddddd.......e.........',
  '..dddddddddddddd...eeeee.......',
  '..ddddddddddddddddeeeeee.......',
  '..ddddddddddddd...eeeee........',
  '...bddddddddd.......e..........',
  '...b...........................',
  '...b.b.b.b.b...................',
  '...bbbbbbbbbbb.................',
  '..bbbbbbbbbbbb.................',
  '..bbbbbbbbbbbb.................',
  '..bbbbbbbbbbbb.......c.c.c.....',
  '....bbbbbbbbbb......cccccccc...',
  '......b.b.....b....ccccccccc...',
  '..............b...c.ccccccc....',
  '..............b...c............',
  '..............ba.ac............',
  '.............aaaaaaa...........',
  '.............aaaaaaa...........',
  '..............aaaaa............',
];

// Ground. Walls: # dense growth, R rib ridge, W glistening wall. Floors: . meadow, f fern, m moss, v vines,
// r roots, x spore vent, o sap pool, u vein tunnel floor, h beating floor, p pollen over the beating floor.
const GROUND_GRID = [
  '#############m..fm#.###########',
  '###########..mmfmmfmm##########',
  '###########....ff.m..##########',
  '############..fmm..############',
  '################.##############',
  'WWWWWWWWWWWWWWWh.hWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWhhhhhhhWWWWWWWWWWW',
  'WWWWWWWWWWWhhhrhhhhhhWWWWWWWWWW',
  'WWWWWWWWWWhhhhrhrhhhhhWWWWWWWWW',
  'WWWWWWWWWhhhhhhphhhhhhWWWWWWWWW',
  'WWWWWWWWWhhhhhhphhhhhhWWWWWWWWW',
  'WWWWWWWWWWhhhhhhhhhhhhWWWWWWWWW',
  'WWWWWWWWWWhhphhhhhhhhWWWWWWWWWW',
  'WWWWWWWWWWWhhhhhhhhhhWWWWWWWWWW',
  'WWWWWWWWWWWWhhhhhhhWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWuWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWuWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWuWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWuWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWuWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWuuWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWuWWWWWWWWWWWWW',
  'RRRRRRRRRRRRRRRRRuRRRRRRRRRRRRR',
  'RRRRRRRRRRRRRRRxR......mR.RRRRR',
  'RR....RfRmRmRR.xx..m.......RRRR',
  'RRR.fR.RmRmR..m.x.......m..RRRR',
  'RRRRRRvmRmRRRRRRxR.....R.RRRRRR',
  'R#R#Rm...vvmR#R#R#R#R#R#R#R#R#R',
  '####.vvmfmmffm#################',
  '###f.mmmmm.mmm#################',
  '###.ffm.....ff#################',
  '###.ffmm...fff#################',
  '####fff.m..vf##################',
  '#####mffm..fv##################',
  '######m#v#f####################',
  '########.######################',
  '#####.#r..#f###################',
  '###..r.ff.ff.f#######m#########',
  '##...rrf.f......###mmmmm#######',
  '##rrrrfffffr.....vmmmmmm#######',
  '##.rrrrff..f...###mmmmm########',
  '###vrrfff..r.#######m##########',
  '###.###########################',
  '###.#f#f#f#f###################',
  '###f..f.f.f.ff#################',
  '##fff.......ff#################',
  '##ff.f..f..ff.#################',
  '##fff.....f.ff#######.#.#f#####',
  '####..fm.fffm.######ffffof..###',
  '######f#.#####.####...ffof..###',
  '##############.###.#..f.f.f####',
  '##############.###.############',
  '##############v.#mv############',
  '#############m..mmf.###########',
  '#############...fff.###########',
  '##############....f############',
];

const GROUND: Record<string, TerrainId> = {
  '#': 'thicket',
  R: 'rib',
  W: 'flesh',
  '.': 'meadow',
  f: 'fern',
  m: 'moss',
  v: 'vines',
  r: 'roots',
  x: 'spores',
  o: 'pool',
  u: 'vein',
  h: 'heartFloor',
  p: 'pollen',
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
    line: 'A warm, damp clearing behind a curtain of vines, loud with birdsong. The ground is springy underfoot. Step back onto the mouth to walk out.',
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
    type: 'bloom',
    line: 'A shelf of thick moss, and in the middle a single flower the size of a shield, slowly opening and closing.',
    feature: [21, 39],
  },
  {
    id: 'f',
    name: 'Lynx run',
    zone: 'flank',
    type: 'thicket',
    line: 'Past a curtain of vines the climb opens into a wide hollow, patched with deep moss. Something keeps pace in the moss, seen only when it moves.',
    feature: [10, 28],
    enterMoment: 'moss',
    // The moss lynx (milestone 10): lying in the run's moss (on this map since milestone 14), seen only when it moves. Manual.
    fight: { foes: ['mossLynx'], intro: 'The moss that kept pace with you stops, and a moss lynx steps out of it.', loot: ['f-sinew', 'f-pelt'] },
  },
  {
    id: 'g',
    name: 'Rib ridge',
    zone: 'ribs',
    type: 'memory',
    line: 'The slope curves into a long ridge beside a second and a third, evenly spaced. The first daylight breaks through between them.',
    feature: [3, 24],
    enterMoment: 'ribs',
    card: {
      title: 'A memory node',
      text: 'A pale web of fungus clings to the ridge. When you touch it, it hums, and for a heartbeat you see small figures, thin as twigs, planting something in a much larger body. Then it is only moss again.',
    },
  },
  {
    id: 'h',
    name: 'Vent gap',
    zone: 'ribs',
    type: 'vent',
    line: 'Between two ribs the floor breathes out yellow spores. Each vent hex hurts everyone who walks through it. The narrowest crossing is at the bottom.',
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
    winMoment: 'seed',
    // The strangler orchid (milestone 10): the boss. Its feeding roots grip the roots ground round the heart and its pollen
    // lies on the floor, both drawn in GROUND_GRID (milestone 14). Manual. Beating it frees the glowing cutting.
    fight: { foes: ['orchid'], intro: 'A huge orchid grips the heart with thick roots. Pale pollen drifts over the floor, and a vine begins to draw back.', loot: ['j-resin', 'j-cutting'] },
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
  'c-sap': { name: 'Sweet sap', note: `Use it to heal the hero carrying it by ${MOSSBACK.sapHeal}. Carried out unused, it keeps as 1 amber resin.`, gives: { resin: 1 }, heal: MOSSBACK.sapHeal },
  'g-tool': { name: 'Bone tool', note: 'A small blade of polished bone, buried in the moss. Someone made it.', artifact: 'Bone tool' },
  'g-bone': { name: 'Bone shard', note: 'A chip off the ridge. It is bone, not stone.', gives: { bone: 1 } },
  'h-spores': { name: 'Spore sacs', note: 'Puffed pods from the far side of the vents.', gives: { sporeSacs: 1 } },
  'i-glow': { name: 'Glowing fungus', note: `Carried in a slot, it lights the way: the leader sees ${MOSSBACK.glowSight} hexes farther.`, artifact: 'Glowing fungus', sight: MOSSBACK.glowSight },
  'i-moss': { name: 'Vein moss', note: 'Dark, damp moss from the tunnel walls.', gives: { moss: 1 } },
  'k-moss': { name: 'Hump moss', note: 'Dry moss from the top of the hump. Burns well.', gives: { moss: 1 } },
  'b-sinew': { name: 'Boar sinew', note: 'From the moss boar.', gives: { sinew: 1 } },
  'b-bone': { name: 'Boar tusk', note: 'From the moss boar.', gives: { bone: 1 } },
  'd-spores': { name: 'Puffcap sacs', note: 'What is left of the puffcaps.', gives: { sporeSacs: 2 } },
  'f-sinew': { name: 'Lynx sinew', note: 'Long and tough.', gives: { sinew: 1 } },
  'f-pelt': { name: 'Lynx claw', note: 'Curved and pale, with moss still caught in it.', gives: { bone: 1 } },
  'j-resin': { name: 'Heart sap', note: 'Thick amber sap from the heart hollow.', gives: { resin: 3 } },
  'j-cutting': { name: 'Glowing cutting', note: 'A cutting from the orchid that keeps glowing in your hand. It does nothing yet.', artifact: 'Glowing cutting' },
  'e-seeds': { name: 'Bloom seeds', note: 'They rattle like spore sacs.', gives: { sporeSacs: 2 } },
};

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
  { id: 'g-tool', at: [2, 24] },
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
  finds: Find[];
}

export const FEATURE_SPRITE: Partial<Record<RoomType, SpriteId>> = { entry: 'mouth', bloom: 'bloom', memory: 'memory', heart: 'heart', lookout: 'lookout' };

export function buildCorpse(chambers: string[] = CHAMBER_GRID, ground: string[] = GROUND_GRID): Corpse {
  const { cols, rows } = MOSSBACK;
  const hexes = rectangleHexes(cols, rows);
  if (chambers.length !== rows || ground.length !== rows) throw new Error('Mossback grids have the wrong number of rows');
  const at = (col: number, row: number): Hex => hexes[row * cols + col];
  const cells: Cell[] = [];
  const chamberOf = new Map<string, string>();
  for (let row = 0; row < rows; row++) {
    if (chambers[row].length !== cols || ground[row].length !== cols) throw new Error(`Mossback row ${row} is not ${cols} wide`);
    for (let col = 0; col < cols; col++) {
      const h = at(col, row);
      const terrain = GROUND[ground[row][col]];
      if (!terrain) throw new Error(`Unknown ground '${ground[row][col]}' at ${col},${row}`);
      cells.push({ hex: h, terrain });
      const ch = chambers[row][col];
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
  return { board: makeBoard(cells), chambers: list, chamberOf, mouth, finds };
}

export const MOSSBACK_MAP: Corpse = buildCorpse();
