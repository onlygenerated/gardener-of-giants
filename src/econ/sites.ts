import type { TerrainId } from '../board/terrain';
import type { ChamberFight, Corpse } from '../corpse/mossback';
import type { KindId } from '../fight/rules';
import { generateCorpse } from '../gen/generate';
import type { RoomRecipe } from '../gen/recipes';
import { hexDistance, hexEquals, hexKey } from '../hex/hex';
import { createRng } from '../rng';
import { DEEPEST } from './depths';
import type { Place } from './world';
import { ECON, FIBERS, FOODS, type Amounts, type ResId, type SpotId } from './data';

// The small maps of ordinary places (the game's economy): a clearing at the way in and one to four more behind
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

interface LayersDef {
  /** The second layer, and the last, which ends in the boss's room. */
  maps: Omit<SiteDef, 'weak' | 'find'>[];
  bossRoom: string;
  /** Who may be in it. */
  bosses: { foe: KindId; intro: string }[];
}

/** What the layers of a place look like (depths.ts), for each kind in DEPTHS. */
const LAYERS: Partial<Record<SpotId, LayersDef>> = {
  quarry: {
    maps: [
      { wall: 'stone', ground: { meadow: 5, stone: 1, moss: 2, roots: 1 }, atLeast: { moss: 4 }, rooms: ['First gallery', 'Old props', 'Iron face'], strong: ['puffcap', 'glowBeetle', 'mossLynx'] },
      { wall: 'stone', ground: { meadow: 5, stone: 1, moss: 2, pool: 1 }, atLeast: { moss: 4 }, rooms: ['Long drop', 'Flooded gallery', 'Red seam'], strong: ['glowBeetle', 'mossBoar', 'mossLynx'] },
    ],
    bossRoom: 'The bottom',
    bosses: [
      { foe: 'mossBoar', intro: 'The rock at the back gets up. It is the biggest moss boar anyone has seen, and all of this is its burrow.' },
      { foe: 'mossLynx', intro: 'Two eyes open far too high off the ground. The lynx down here never stopped growing.' },
    ],
  },
  thicket: {
    maps: [
      { wall: 'thicket', ground: { meadow: 5, roots: 2, moss: 2, vines: 1 }, atLeast: { vines: 3, moss: 4 }, rooms: ['Low boughs', 'Hollow trunk', 'Hanging moss'], strong: ['vineSnake', 'glowBeetle', 'mossLynx'] },
      { wall: 'thicket', ground: { meadow: 5, fern: 1, moss: 2, vines: 1 }, atLeast: { vines: 3, moss: 4 }, rooms: ['High boughs', 'Old nests', 'Bare limb'], strong: ['glowBeetle', 'deer', 'mossLynx'] },
    ],
    bossRoom: 'The crown',
    bosses: [
      { foe: 'mossLynx', intro: 'What looked like a bough swings its tail. The lynx up here has never had to come down.' },
      { foe: 'mossBoar', intro: 'The heap of moss in the crown gets up. It is a moss boar, far too big for any tree, and nobody can say how it climbed.' },
    ],
  },
};
/** Clearings are named by letter, after "a" for the way in. */
const roomId = (i: number) => String.fromCharCode(98 + i);
const layersOf = (spot: SpotId) => LAYERS[spot]!;
/** Whether a room is the last one of a place with layers, where the boss is. */
export const isBossRoom = (name: string) => Object.values(LAYERS).some((x) => x.bossRoom === name);
/** The id of that room, after the way in and the layer's other clearings. None on a layer without a boss. */
export const bossRoomId = (p: Place, layer: number) => (layer === DEEPEST ? roomId(ECON.depth.rooms[p.size]) : null);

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
function foesOf(def: Pick<SiteDef, 'weak' | 'strong'>, danger: number, rooms: number, rng: () => number): KindId[][] {
  const pool = danger === ECON.hardDanger ? def.strong : danger ? [...def.strong, ...def.weak] : def.weak;
  const from = Math.floor(rng() * pool.length);
  return Array.from({ length: rooms }, (_, i) => {
    const first = pool[(from + i) % pool.length];
    const chance = danger === ECON.hardDanger ? ECON.hardSecond : danger * SITE.second;
    return danger && rng() < chance ? [first, pool[(from + i + 1) % pool.length]] : [first];
  });
}

/** Clearings behind the way in. */
const roomsIn = (size: number, danger: number) => (danger === ECON.hardDanger ? SITE.rooms[size] + 1 : (danger ? SITE.wildRooms : SITE.rooms)[size]);
/** What lies in a place on top of what it holds by its kind and size. */
export const siteExtra = (spot: SpotId, size: number, danger: number): Amounts => ({ [SITES[spot].find]: ECON.siteExtra * Math.ceil(roomsIn(size, danger) / 2) });

const FIND = /^([a-z]+)-(\d+)-\d+(?:-([a-z_]+))?$/;
/** Something that can be carried out: so much of one material. `n` tells it from others in the same place, and `name` is what it is called. */
export const findId = (r: ResId, amount: number, n: number, name?: string) => `${r}-${amount}-${n}${name ? `-${name.toLowerCase().replaceAll(' ', '_')}` : ''}`;
/** What such a thing is worth, or null for any other item. */
export function findWorth(item: string): Amounts | null {
  const [, r, n] = FIND.exec(item) ?? [];
  return r ? { [r]: Number(n) } : null;
}
/** What a food or a fiber is called, such as "Snap peas", or null for anything else. */
export function findName(item: string): string | null {
  const name = FIND.exec(item)?.[3]?.replaceAll('_', ' ');
  return name ? name[0].toUpperCase() + name.slice(1) : null;
}

/** Food comes in at least this many pieces, so that a place's mix shows. */
const FOOD_PIECES = 4;

/** Takes one of a list at random. */
const draw = <T>(from: T[], rng: () => number): T => from.splice(Math.floor(rng() * from.length), 1)[0];

/** Names for so many pieces of a place's food, or of its fiber: one odd thing and up to three others, or any fiber. */
function namesFor(spot: SpotId, r: ResId, pieces: number, rng: () => number): (string | undefined)[] {
  if (r === 'fiber') return Array.from({ length: pieces }, () => FIBERS[Math.floor(rng() * FIBERS.length)]);
  const food = r === 'food' ? FOODS[spot] : undefined;
  if (!food) return Array.from({ length: pieces }, () => undefined);
  const left = [...food.common];
  const three = [draw(left, rng), draw(left, rng), draw(left, rng)];
  const odd = Math.floor(rng() * pieces);
  return Array.from({ length: pieces }, (_, i) => (i === odd ? food.odd : three[(i > odd ? i - 1 : i) % three.length]));
}

/**
 * So much of everything, split into things to pick up, none much bigger than ECON.findSize. No more than two of a material
 * for each clearing, but food comes in at least FOOD_PIECES. Foods and fibers have names.
 */
function split(spot: SpotId, all: Amounts, rooms: number, rng: () => number): string[] {
  return (Object.entries(all) as [ResId, number][]).flatMap(([r, n]) => {
    const even = Math.min(Math.round(n / ECON.findSize), rooms * 2);
    const parts = Math.max(1, r === 'food' ? Math.min(n, Math.max(even, FOOD_PIECES)) : even);
    const names = namesFor(spot, r, parts, rng);
    return names.map((name, i) => findId(r, Math.floor((n + i) / parts), i + 1, name));
  });
}

type Tough = Required<Pick<ChamberFight, 'healthScale' | 'harder'>>;

/**
 * A place's own map, the same for the same seed. `fight` says how tough its creatures are, and `holds` is everything that
 * lies in it. `retaken`: how dangerous it is since it was overrun, when other creatures live in the same clearings.
 */
export function siteMap(spot: SpotId, size: number, danger: number, seed: number, holds: Amounts, fight: Tough, retaken?: number): Corpse {
  const def = SITES[spot];
  const rng = createRng(seed ^ 0x51f15e);
  const first = foesOf(def, danger, roomsIn(size, danger), rng);
  const fights = (retaken === undefined ? first : foesOf(def, retaken, first.length, createRng(seed ^ 0x6b21c9))).map((foes, i) => ({ name: def.rooms[i], foes, ...fight, intro: INTRO[foes[0]]!, loot: [] }));
  return lay(spot, def, fights, seed, holds, rng);
}

/** A layer of a mine or a great tree: 2, or 3 with the boss in a room of its own. `haul` is what the boss leaves behind. */
export function layerMap(spot: SpotId, layer: number, size: number, danger: number, seed: number, holds: Amounts, fight: Tough, haul: Amounts): Corpse {
  const { maps, bossRoom, bosses } = layersOf(spot);
  const def = maps[layer - 2];
  const rng = createRng(seed ^ 0x51f15e);
  const fights: Room[] = foesOf({ ...def, weak: [] }, danger, ECON.depth.rooms[size], rng).map((foes, i) => ({ name: def.rooms[i], foes, ...fight, intro: INTRO[foes[0]]!, loot: [] }));
  if (layer > 2) {
    const { foe, intro } = bosses[Math.floor(rng() * bosses.length)];
    const loot = (Object.entries(haul) as [ResId, number][]).map(([r, n], i) => findId(r, n, 90 + i));
    fights.push({ name: bossRoom, foes: [foe], healthScale: fight.healthScale * ECON.depth.bossHealth, harder: fight.harder, intro, loot });
  }
  return lay(spot, def, fights, seed, holds, rng);
}

/** A clearing and the fight in it. */
type Room = ChamberFight & { name: string };

/** The way in and these clearings behind one another, with everything the place holds lying about in them. */
function lay(spot: SpotId, def: Pick<SiteDef, 'wall' | 'ground' | 'atLeast'>, fights: Room[], seed: number, holds: Amounts, rng: () => number): Corpse {
  const recipes: RoomRecipe[] = [
    { id: 'a', heading: 'up', shape: 'room', size: SITE.entry, wall: def.wall, floor: 'meadow', ground: { meadow: 1 }, feature: 'mouth', definition: { name: 'The way in', type: 'entry', zone: 'belly', line: '' } },
    ...fights.map(({ name, ...fight }, i): RoomRecipe => ({
      id: roomId(i),
      heading: i % 2 ? 'side' : 'up',
      shape: 'room',
      size: SITE.room,
      wall: def.wall,
      floor: 'meadow',
      ground: def.ground,
      atLeast: def.atLeast,
      feature: 'center',
      definition: { name, type: 'thicket', zone: 'belly', line: '', fight },
    })),
  ];
  const map = generateCorpse(seed, recipes);
  // The clearings take turns, so every one of them has something, away from its middle.
  const rooms = map.chambers.slice(1).map((ch) => ({ ch, spots: ch.hexes.filter((h) => map.board.byKey.get(hexKey(h))?.terrain === 'meadow' && !hexEquals(h, ch.at!)) }));
  const finds = split(spot, holds, rooms.length, createRng(seed ^ 0x7a3d19)).map((id, n) => {
    const { ch, spots } = rooms[n % rooms.length];
    const [hex] = spots.splice(Math.floor(rng() * spots.length), 1);
    return { id, at: [0, 0] as [number, number], hex, chamber: ch.id };
  });
  // The way on to the next layer, in the last clearing and as far in as it goes.
  const { ch, spots } = rooms.at(-1)!;
  const free = spots.length ? spots : ch.hexes.filter((h) => !hexEquals(h, ch.at!));
  const stairs = free.reduce((a, b) => (hexDistance(b, map.mouth) > hexDistance(a, map.mouth) ? b : a));
  return { ...map, finds, stairs };
}
