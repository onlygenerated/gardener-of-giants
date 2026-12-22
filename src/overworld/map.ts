import type { SpriteId } from '../art/sprites';
import { makeBoard, type Board, type Cell } from '../board/board';
import type { TerrainId } from '../board/terrain';
import { rectangleHexes } from '../fight/state';
import type { Hex } from '../hex/hex';

// The overland (milestone 5, reworked in milestone 19): a small hex map round camp, drawn as text so it is easy to
// edit. Nothing roams it and nothing on it fights. A few hexes are places with something to do, drawn so they stand
// out from the plain ground: camp, your wilting garden and the Mossback. `buildHexMap` turns any text layout and any
// list of places into a map, so a later, bigger map (the giants' scale) can reuse it.
//
//   . meadow   f fern   m moss   s boulder   p pool
//   C camp   G the wilting garden   M the Mossback

export const OVERWORLD = {
  cols: 7,
  rows: 9,
  /** Time between steps while the squad walks, in ms. */
  stepMs: 150,
  /** A token's slide lasts this much longer than a step, so it never comes to rest between the steps of a walk. */
  slideOverlapMs: 40,
};

const LAYOUT = ['ffsMsff', 'fmfmfmf', 'ff.f.fs', 'mfff..m', 'pp...m.', '.p....f', '..m..G.', '.s....m', 'm..C...'];

export type PlaceId = 'camp' | 'garden' | 'mossback';

/** A hex with something to do. Another map (the Lab's economy sandbox) can have places of its own. */
export interface Place<Id extends string = PlaceId> {
  id: Id;
  name: string;
  /** The short name drawn on the map. */
  label: string;
  /** One line for the hint when the squad stands there or it is long pressed. */
  note: string;
  sprite: SpriteId;
  hex: Hex;
}

/** A hex map with places on it. */
export interface HexMap<Id extends string = PlaceId> {
  board: Board;
  places: Place<Id>[];
}

/** The overland: the hex map, and where camp and the Mossback are. */
export interface World extends HexMap {
  camp: Hex;
  hill: Hex;
}

const GROUND: Record<string, TerrainId> = { '.': 'meadow', f: 'fern', m: 'moss', s: 'stone', p: 'pool' };

/** What a place letter in a layout stands for, and the ground under it. */
export interface PlaceKey<Id extends string = PlaceId> extends Omit<Place<Id>, 'hex'> {
  ground: TerrainId;
}

const PLACES: Record<string, PlaceKey> = {
  C: { id: 'camp', name: 'Camp', label: 'Camp', note: 'Home. Rest here and everyone heals.', sprite: 'camp', ground: 'meadow' },
  G: { id: 'garden', name: 'Your garden', label: 'Garden', note: 'The leaves curl and brown at the edges. Something is wrong with the soil.', sprite: 'garden', ground: 'moss' },
  M: { id: 'mossback', name: 'The Mossback', label: 'Mossback', note: 'A long green hill that is oddly warm and faintly ribbed.', sprite: 'hill', ground: 'moss' },
};

/** A hex map from a text layout, `cols` wide: ground letters from GROUND, place letters from `places`. */
export function buildHexMap(layout: string[], cols: number, rows: number): HexMap;
export function buildHexMap<Id extends string>(layout: string[], cols: number, rows: number, places: Record<string, PlaceKey<Id>>): HexMap<Id>;
export function buildHexMap(layout: string[], cols: number, rows: number, places: Record<string, PlaceKey<string>> = PLACES): HexMap<string> {
  const hexes = rectangleHexes(cols, rows);
  const chars = layout.join('');
  if (chars.length !== hexes.length) throw new Error(`Map layout has ${chars.length} hexes, expected ${hexes.length}`);
  const cells: Cell[] = [];
  const found: Place<string>[] = [];
  hexes.forEach((hex, i) => {
    const ch = chars[i];
    const place = places[ch];
    cells.push({ hex, terrain: place?.ground ?? GROUND[ch] ?? 'meadow' });
    if (place) {
      const { ground: _ground, ...rest } = place;
      found.push({ ...rest, hex });
    }
  });
  return { board: makeBoard(cells), places: found };
}

export function buildWorld(layout: string[] = LAYOUT): World {
  const map = buildHexMap(layout, OVERWORLD.cols, OVERWORLD.rows);
  const at = (id: PlaceId) => {
    const p = map.places.find((x) => x.id === id);
    if (!p) throw new Error(`Overworld layout has no ${id}`);
    return p.hex;
  };
  return { ...map, camp: at('camp'), hill: at('mossback') };
}

export const WORLD: World = buildWorld();
