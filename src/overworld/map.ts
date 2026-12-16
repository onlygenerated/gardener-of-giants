import type { SpriteId } from '../art/sprites';
import { makeBoard, type Board, type Cell } from '../board/board';
import type { TerrainId } from '../board/terrain';
import { rectangleHexes } from '../fight/state';
import type { KindId } from '../fight/rules';
import type { Hex } from '../hex/hex';
import type { RoomModifier } from './room';

// The overworld map (milestone 5): 7 hexes wide and 9 tall, 63 hexes, drawn as text so it is easy to edit.
// Camp sits at the south edge and the Mossback hill at the north, with the wilting garden to one side and a
// forest edge across the middle. Beasts wait at set spots on the way.
//
//   . meadow   f fern   m moss   s boulder   p pool
//   C camp   G the wilting garden   E the forest edge   H the Mossback hill
//   b a moss-backed boar on meadow   d a hollow deer in ferns   B a second boar, on moss near the hill
// A beast's battle room is dressed in the ground of its own hex (milestone 15).

export const OVERWORLD = {
  cols: 7,
  rows: 9,
  /** Added to the squad's sight range when lifting fog. Zero: the squad sees as far as its farthest-sighted hero does in a fight. */
  sightBonus: 0,
  /** A Hunter in the squad shows tracks for beasts this many hexes beyond the fog edge. */
  trackReach: 2,
  /** The boar by camp and the deer at the forest edge are young and have fewer hit points than grown ones. Tuned so a lone Hunter who stands and shoots wins. */
  youngBoarHp: 7,
  youngDeerHp: 6,
  /** Time between steps while the squad walks, in ms. */
  stepMs: 170,
};

const LAYOUT = ['ffsHsff', 'fmfBfmf', 'ff.d.fs', 'mfEf..m', 'pp...m.', '.p.b..f', '..m..G.', '.s....m', 'm..C...'];

export type PoiId = 'camp' | 'garden' | 'forestEdge' | 'hill';

export interface Poi {
  id: PoiId;
  name: string;
  hex: Hex;
  /** One line for the details view and the hint line. */
  note: string;
  sprite: SpriteId;
}

/** A set spot where a beast waits. Walking into it starts a fight in a battle room built from its tile (milestone 15). */
export interface Encounter {
  id: string;
  hex: Hex;
  foes: KindId[];
  /** Hit points for a beast weaker than its kind, so a lone Hunter's first fights are close to a sure win. */
  foeHp?: Partial<Record<KindId, number>>;
  /** The battle room's modifier, when the beast always fights in the same weather. Rolled from the fight's seed when missing. */
  modifier?: RoomModifier;
  /** The battle room's size, as a hexagon radius. ROOM.radius when missing. */
  roomRadius?: number;
}

export interface World {
  board: Board;
  camp: Hex;
  hill: Hex;
  pois: Poi[];
  encounters: Encounter[];
}

const GROUND: Record<string, TerrainId> = { '.': 'meadow', f: 'fern', m: 'moss', s: 'stone', p: 'pool', C: 'meadow', G: 'moss', E: 'fern', H: 'moss', b: 'meadow', d: 'fern', B: 'moss' };

const POI_INFO: Record<string, Omit<Poi, 'hex'>> = {
  C: { id: 'camp', name: 'Camp', note: 'Home. Rest here and everyone heals.', sprite: 'camp' },
  G: { id: 'garden', name: 'Your garden', note: 'The leaves curl and brown at the edges. Something is wrong with the soil.', sprite: 'garden' },
  E: { id: 'forestEdge', name: 'Forest edge', note: 'Past this the jungle thickens. The ground feels warm.', sprite: 'forestEdge' },
  H: { id: 'hill', name: 'The Mossback hill', note: 'A long green hill that is oddly warm and faintly ribbed.', sprite: 'hill' },
};

const BEASTS: Record<string, Omit<Encounter, 'hex'>> = {
  // The first fight of the game always has mud, which slows the boar's charge: a lone Hunter's first fight stays close to a sure win.
  b: { id: 'boar-camp', foes: ['boar'], foeHp: { boar: OVERWORLD.youngBoarHp }, modifier: 'mud' },
  d: { id: 'deer-edge', foes: ['deer'], foeHp: { deer: OVERWORLD.youngDeerHp } },
  B: { id: 'boar-hill', foes: ['boar'] },
};

export function buildWorld(layout: string[] = LAYOUT): World {
  const hexes = rectangleHexes(OVERWORLD.cols, OVERWORLD.rows);
  const chars = layout.join('');
  if (chars.length !== hexes.length) throw new Error(`Overworld layout has ${chars.length} hexes, expected ${hexes.length}`);
  const cells: Cell[] = [];
  const pois: Poi[] = [];
  const encounters: Encounter[] = [];
  hexes.forEach((hex, i) => {
    const ch = chars[i];
    cells.push({ hex, terrain: GROUND[ch] ?? 'meadow' });
    if (POI_INFO[ch]) pois.push({ ...POI_INFO[ch], hex });
    if (BEASTS[ch]) encounters.push({ ...BEASTS[ch], hex });
  });
  const camp = pois.find((p) => p.id === 'camp')!.hex;
  const hill = pois.find((p) => p.id === 'hill')!.hex;
  return { board: makeBoard(cells), camp, hill, pois, encounters };
}

export const WORLD: World = buildWorld();
