import type { Hex } from '../hex/hex';
import { buildHexMap, type HexMap, type PlaceKey } from '../overworld/map';
import type { RegionId, SiteId } from './data';

// Placeholder overland maps for the economy sandbox, drawn as text like the campaign's own map, which they do not touch.
// Home is camp, the garden and the Mossback, lying across a wall of boulders. Region 2 is what is behind it: five fallen
// giants, nearest first. Ground letters are the ones in src/overworld/map.ts.

export type EconPlaceId = 'camp' | 'gate' | SiteId;
type Key = PlaceKey<EconPlaceId>;

const HOME = [
  'sssssssss',
  'ssmmMmmss',
  'fsmfmfmsf',
  'ff.mf.mff',
  'mf..f..fs',
  '.pp..f..m',
  '.pp....f.',
  'f.....mGm',
  '.s..f..mf',
  'm...C...s',
  '.f..m..f.',
];

const FAR = [
  'ssssssfssssss',
  'sssff.Y.ffsss',
  'ssf..f.f..fss',
  'sf.s.....s.ff',
  'ff....m..W.mf',
  'fs.U.f.m....s',
  '.ss...pp..f.m',
  'm...f.pp...f.',
  '.f....f..pKpp',
  '..R..m...f.pp',
  'sf...f..f..ms',
  'ssfm.m.m.fsss',
  'ssssmmXmmssss',
];

const HOME_KEYS: Record<string, Key> = {
  C: { id: 'camp', name: 'Camp', label: 'Camp', note: 'Stores, buildings and rest.', sprite: 'camp', ground: 'meadow' },
  G: { id: 'garden', name: 'Your garden', label: 'Garden', note: 'Food and moss.', sprite: 'garden', ground: 'moss' },
  M: { id: 'mossback', name: 'The Mossback', label: 'Mossback', note: 'The hill that closes the valley.', sprite: 'hill', ground: 'moss' },
};

const FAR_KEYS: Record<string, Key> = {
  X: { id: 'gate', name: 'The far side', label: 'To home', note: 'The way back through the Mossback.', sprite: 'mouth', ground: 'moss' },
  R: { id: 'rootstag', name: 'Rootstag', label: 'Rootstag', note: 'Heartwood and nuts.', sprite: 'deer', ground: 'fern' },
  K: { id: 'mireback', name: 'Mireback', label: 'Mireback', note: 'Peat and eels.', sprite: 'rib', ground: 'moss' },
  U: { id: 'burrowback', name: 'Burrowback', label: 'Burrowback', note: 'Shell plate.', sprite: 'glowBeetle', ground: 'meadow' },
  W: { id: 'puffwarden', name: 'Puffwarden', label: 'Puffwarden', note: 'Spore sacs.', sprite: 'puffcap', ground: 'fern' },
  Y: { id: 'skywhale', name: 'Skywhale', label: 'Skywhale', note: 'Sky oil and silk.', sprite: 'lookout', ground: 'meadow' },
};

export interface Region {
  id: RegionId;
  name: string;
  map: HexMap<EconPlaceId>;
  /** Where the way through the Mossback comes out on this map. */
  gate: Hex;
}

function region(id: RegionId, name: string, layout: string[], keys: Record<string, Key>, gate: EconPlaceId): Region {
  const map = buildHexMap(layout, layout[0].length, layout.length, keys);
  return { id, name, map, gate: map.places.find((p) => p.id === gate)!.hex };
}

export const REGIONS: Record<RegionId, Region> = {
  home: region('home', 'Home valley', HOME, HOME_KEYS, 'mossback'),
  far: region('far', 'Region 2', FAR, FAR_KEYS, 'gate'),
};

export const CAMP_HEX: Hex = REGIONS.home.map.places.find((p) => p.id === 'camp')!.hex;

/** Where a place is. */
export function whereIs(id: EconPlaceId): { region: RegionId; hex: Hex } {
  for (const r of Object.values(REGIONS)) {
    const p = r.map.places.find((x) => x.id === id);
    if (p) return { region: r.id, hex: p.hex };
  }
  throw new Error(`No place ${id}`);
}
