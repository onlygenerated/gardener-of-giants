import type { TerrainId } from '../board/terrain';
import type { ChamberFight, Corpse } from '../corpse/mossback';
import type { KindId } from '../fight/rules';
import { generateCorpse } from '../gen/generate';
import type { RoomRecipe } from '../gen/recipes';
import { hexEquals, hexKey } from '../hex/hex';
import { createRng } from '../rng';
import { ECON, type Amounts, type ResId, type SpotId } from './data';

// The small maps of ordinary places (economy sandbox, test-only): a clearing at the way in and one to four more behind
// it, laid out by the same generator as the campaign's garden (src/gen/generate.ts). Each kind of place has its own
// ground, walls and creatures. Near camp there are one or two weak ones. Farther out there are more, and stronger ones.
// Everything the place holds lies about in its clearings, to be picked up and carried out.

interface SiteDef {
  wall: TerrainId;
  /** The rest is meadow. */
  ground: Partial<Record<TerrainId, number>>;
  /** At least this much in each clearing. */
  atLeast?: Partial<Record<TerrainId, number>>;
  /** Names of the clearings, in order. */
  rooms: string[];
  /** Who may live here near camp, and who else farther out. */
  weak: KindId[];
  strong: KindId[];
  /** What there is a little more of (ECON.siteExtra). */
  find: ResId;
}

const SITES: Record<SpotId, SiteDef> = {
  garden: { wall: 'thicket', ground: { meadow: 5, fern: 2, roots: 1 }, rooms: ['Wild beds', 'Old pond', 'Far beds'], weak: ['boar', 'deer'], strong: ['mossBoar'], find: 'food' },
  orchard: { wall: 'thicket', ground: { meadow: 6, thicket: 1, fern: 1 }, rooms: ['First rows', 'Old rows', 'Windfall', 'Last rows'], weak: ['boar', 'deer'], strong: ['glowBeetle', 'mossBoar'], find: 'food' },
  stream: { wall: 'thicket', ground: { meadow: 4, pool: 3, moss: 1 }, rooms: ['Near bank', 'The bend', 'Shallows', 'Far bank'], weak: ['deer', 'vineSnake'], strong: ['boar', 'mossLynx'], atLeast: { vines: 3, moss: 4 }, find: 'food' },
  thicket: { wall: 'thicket', ground: { meadow: 3, fern: 3, thicket: 1, vines: 1 }, rooms: ['Saplings', 'Close trunks', 'Fallen trunk', 'Dark trunks'], weak: ['boar', 'vineSnake'], strong: ['mossBoar', 'mossLynx'], atLeast: { vines: 3, moss: 4 }, find: 'wood' },
  reeds: { wall: 'thicket', ground: { meadow: 3, vines: 2, pool: 1, fern: 1 }, rooms: ['Tall reeds', 'Mud bank', 'Drowned reeds', 'Last reeds'], weak: ['vineSnake', 'deer'], strong: ['glowBeetle', 'boar'], atLeast: { vines: 5 }, find: 'fiber' },
  quarry: { wall: 'stone', ground: { meadow: 5, stone: 2 }, rooms: ['Loose stone', 'The cut', 'Old face', 'Deep cut'], weak: ['boar', 'puffcap'], strong: ['glowBeetle', 'mossBoar'], find: 'stone' },
  ruins: { wall: 'stone', ground: { meadow: 4, stone: 1, roots: 1, moss: 1 }, rooms: ['Fallen gate', 'Roofless hall', 'Store room', 'Cellar steps'], weak: ['puffcap', 'boar'], strong: ['glowBeetle', 'mossLynx'], atLeast: { moss: 4 }, find: 'wood' },
};

const INTRO: Partial<Record<KindId, string>> = {
  boar: 'A boar lowers its tusks.',
  deer: 'A deer lifts its head, and its antlers hum with insects.',
  vineSnake: 'One of the vines lets go of its branch, and it has eyes.',
  puffcap: 'A mushroom gets up and walks.',
  glowBeetle: 'A swarm of glow beetles comes out of the ground.',
  mossBoar: 'A moss boar charges out of cover.',
  mossLynx: 'A patch of moss gets up. It is a lynx.',
};

export const SITE = {
  /** Hexes in the way in and in each clearing behind it, lowest and highest. */
  entry: [12, 16] as [number, number],
  room: [26, 38] as [number, number],
  /** Clearings by size, near camp and where it is dangerous. */
  rooms: [1, 2, 2],
  wildRooms: [2, 3, 4],
  /** Chance that a clearing in a dangerous place holds a second kind of creature, for each point of danger. */
  second: 0.12,
};

/** Its creatures by clearing. The kinds take turns, so a place with two clearings has two kinds. */
function foesOf(def: SiteDef, danger: number, rooms: number, rng: () => number): KindId[][] {
  const pool = danger ? [...def.strong, ...def.weak] : def.weak;
  const from = Math.floor(rng() * pool.length);
  return Array.from({ length: rooms }, (_, i) => {
    const first = pool[(from + i) % pool.length];
    return danger && rng() < danger * SITE.second ? [first, pool[(from + i + 1) % pool.length]] : [first];
  });
}

/** Clearings behind the way in. */
const roomsIn = (size: number, danger: number) => (danger ? SITE.wildRooms : SITE.rooms)[size];
/** What lies in a place on top of what it holds by its kind and size. */
export const siteExtra = (spot: SpotId, size: number, danger: number): Amounts => ({ [SITES[spot].find]: ECON.siteExtra * Math.ceil(roomsIn(size, danger) / 2) });

/** Something that can be carried out: so much of one material. `n` tells it from others in the same place. */
export const findId = (r: ResId, amount: number, n: number) => `${r}-${amount}-${n}`;
/** What such a thing is worth, or null for any other item. */
export function findWorth(item: string): Amounts | null {
  const [, r, n] = /^([a-z]+)-(\d+)-\d+$/.exec(item) ?? [];
  return r ? { [r]: Number(n) } : null;
}

/** So much of everything, split into things to pick up, none much bigger than ECON.findSize. No more than two of a material for each clearing. */
function split(all: Amounts, rooms: number): string[] {
  return (Object.entries(all) as [ResId, number][]).flatMap(([r, n]) => {
    const parts = Math.max(1, Math.min(Math.round(n / ECON.findSize), rooms * 2));
    return Array.from({ length: parts }, (_, i) => findId(r, Math.floor((n + i) / parts), i + 1));
  });
}

/** A place's own map, the same for the same seed. `fight` says how tough its creatures are, and `holds` is everything there is to carry out. */
export function siteMap(spot: SpotId, size: number, danger: number, seed: number, holds: Amounts, fight: Pick<ChamberFight, 'healthScale' | 'harder'>): Corpse {
  const def = SITES[spot];
  const rng = createRng(seed ^ 0x51f15e);
  const foes = foesOf(def, danger, roomsIn(size, danger), rng);
  const recipes: RoomRecipe[] = [
    { id: 'a', heading: 'up', shape: 'room', size: SITE.entry, wall: def.wall, floor: 'meadow', ground: { meadow: 1 }, feature: 'mouth', definition: { name: 'The way in', type: 'entry', zone: 'belly', line: '' } },
    ...foes.map((kinds, i): RoomRecipe => ({
      id: String.fromCharCode(98 + i),
      heading: i % 2 ? 'side' : 'up',
      shape: 'room',
      size: SITE.room,
      wall: def.wall,
      floor: 'meadow',
      ground: def.ground,
      atLeast: def.atLeast,
      feature: 'center',
      definition: { name: def.rooms[i], type: 'thicket', zone: 'belly', line: '', fight: { ...fight, foes: kinds, intro: INTRO[kinds[0]]!, loot: [] } },
    })),
  ];
  const map = generateCorpse(seed, recipes);
  // The clearings take turns, so every one of them has something, away from its middle.
  const rooms = map.chambers.slice(1).map((ch) => ({ ch, spots: ch.hexes.filter((h) => map.board.byKey.get(hexKey(h))?.terrain === 'meadow' && !hexEquals(h, ch.at!)) }));
  const finds = split(holds, rooms.length).map((id, n) => {
    const { ch, spots } = rooms[n % rooms.length];
    const [hex] = spots.splice(Math.floor(rng() * spots.length), 1);
    return { id, at: [0, 0] as [number, number], hex, chamber: ch.id };
  });
  return { ...map, finds };
}
