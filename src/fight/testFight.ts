import type { TerrainId } from '../board/terrain';
import { hexEquals, hexKey, hexesInRange, type Hex } from '../hex/hex';
import { planFoes } from './ai';
import { ARENA, FIGHT, FOE_KINDS, GUEST_KINDS, HERO_KINDS, UNIT_KINDS, type KindId } from './rules';
import { updateExplored } from './sight';
import { boardFrom, makeUnit, type FightState, type HeroGear, type Unit } from './state';

// The test arena (milestone 3): an open hexagon of meadow, 37 hexes at radius 3, no rocks and no fog. Pick any
// heroes and any of the six creatures, then fight. Heroes start along the lower left edge (the south edge before flat-top
// hexes turned the drawing), creatures five hexes off along the upper right.

/** The two test fields: open meadow (milestone 3), and a field laid out with roots, spore patches and vines (milestone 4). */
export type ArenaBoard = 'open' | 'living' | 'moss' | 'heart';

export interface ArenaConfig {
  heroes: KindId[];
  foes: KindId[];
  /** Open meadow when missing. */
  board?: ArenaBoard;
  /** Hit points a hero starts the fight with, for a squad carrying wounds. Full health when missing. */
  heroHp?: Partial<Record<KindId, number>>;
  /** Hit points a creature starts with, kept for beasts that are weaker than their kind (a young boar). Its kind's full health when missing. */
  foeHp?: Partial<Record<KindId, number>>;
  /** What camp gave each hero for this fight: weapon, armor and flasks. The kind's own kit when missing. */
  gear?: Partial<Record<KindId, HeroGear>>;
  /** The squad's leader, who strikes first: its first hit of the fight does more (milestone 8). */
  leader?: KindId;
  /** Where each creature starts, in lane order, in place of the usual slots. A hiding creature can start in the vines this way. */
  foeAt?: Hex[];
}

/**
 * The living-terrain field, same 37 hexes. Heroes start on the south edge and foes in the north, as on the open field.
 * Roots slow the left way up, a spore patch fills the middle, and a vine thicket hides the second creature slot on the right:
 * put a vine snake there and it starts out of sight.
 */
export const LIVING_FIELD: Record<string, TerrainId> = Object.fromEntries([
  ...([[-3, 1], [-2, 1], [-1, 1], [-1, 0]] as const).map((h) => [hexKey({ q: h[0], r: h[1] }), 'roots' as const]),
  ...([[0, 0], [1, 0], [0, -1]] as const).map((h) => [hexKey({ q: h[0], r: h[1] }), 'spores' as const]),
  ...([[2, -2], [3, -2], [2, -1], [1, -1]] as const).map((h) => [hexKey({ q: h[0], r: h[1] }), 'vines' as const]),
]);

/**
 * The moss field (milestone 10), same 37 hexes: patches of moss for the lynx to lie in, a fern brake for cover and two
 * boulders. Heroes start on the south edge and the lynx starts hidden in the moss in the north.
 */
export const MOSS_FIELD: Record<string, TerrainId> = Object.fromEntries([
  ...([[1, -2], [2, -2], [0, -1], [1, -1], [-2, -1], [-3, 1], [-2, 0], [2, 0], [3, -1]] as const).map((h) => [hexKey({ q: h[0], r: h[1] }), 'moss' as const]),
  ...([[-1, 1], [0, 1], [1, 1]] as const).map((h) => [hexKey({ q: h[0], r: h[1] }), 'fern' as const]),
  ...([[-1, -1], [2, 1]] as const).map((h) => [hexKey({ q: h[0], r: h[1] }), 'stone' as const]),
]);

/** Where the lynx starts on the moss field: lying in the moss, the far side of the board from the squad. */
export const LYNX_AT: Hex[] = [{ q: 1, r: -2 }];

/**
 * The heart hollow (milestone 10), same 37 hexes: a floor that beats, three clouds of pollen and nothing else. The orchid
 * is rooted at the top and its feeding roots grip the floor round it. The pollen drifts south-east, one hex a round.
 */
export const HEART_FIELD: Record<string, TerrainId> = Object.fromEntries([
  ...hexesInRange({ q: 0, r: 0 }, ARENA.radius).map((h) => [hexKey(h), 'heartFloor' as const]),
  ...[[-2, 2], [-1, 0], [1, -1]].slice(0, ARENA.pollenClouds).map((h) => [hexKey({ q: h[0], r: h[1] }), 'pollen' as const]),
]);

/** The way the pollen drifts in the heart hollow. */
export const HEART_WIND: Hex = { q: 1, r: 0 };

/** Where the orchid and then its roots start in the heart hollow, in lane order. */
export const HEART_AT: Hex[] = [{ q: 0, r: -2 }, { q: -2, r: -1 }, { q: 2, r: -3 }, { q: 1, r: 0 }];

/** The first playtest the PRD names: the Hunter and the Brewer against a moss-backed boar and a hollow deer. */
export const DEFAULT_ARENA: ArenaConfig = { heroes: ['hunter', 'brewer'], foes: ['boar', 'deer'] };

/** Where heroes start, by how many there are. Row 3 is the lower left edge (south before flat-top hexes), row 2 the one inside it. */
const HERO_SLOTS: Record<number, Hex[]> = {
  1: [{ q: -1, r: 2 }],
  2: [{ q: -2, r: 3 }, { q: -1, r: 3 }],
  3: [{ q: -2, r: 2 }, { q: -1, r: 2 }, { q: 0, r: 2 }],
};

/** Where creatures start, middle first: the row at the north edge but one (row -2), then the edge itself (row -3), then row -1. */
const FOE_SLOTS: Hex[] = [
  { q: 1, r: -2 },
  { q: 2, r: -2 },
  { q: 0, r: -2 },
  { q: 3, r: -2 },
  { q: -1, r: -2 },
  { q: 1, r: -3 },
  { q: 2, r: -3 },
  { q: 0, r: -3 },
  { q: 3, r: -3 },
  // The orchid's roots and the beetle swarm can push a big roster past the first nine: row -1 is the overflow.
  { q: 1, r: -1 },
  { q: 2, r: -1 },
  { q: 0, r: -1 },
  { q: 3, r: -1 },
  { q: -1, r: -1 },
  { q: -2, r: -1 },
];

/** The units a config fights with, in lane order: heroes in the order of HERO_KINDS, then creatures in the order of FOE_KINDS. */
export function arenaRoster(config: ArenaConfig): { id: string; kind: KindId; name: string }[] {
  const out: { id: string; kind: KindId; name: string }[] = [];
  for (const kind of [...HERO_KINDS, ...GUEST_KINDS].filter((k) => config.heroes.includes(k))) out.push({ id: kind, kind, name: UNIT_KINDS[kind].name });
  for (const kind of FOE_KINDS.filter((k) => config.foes.includes(k))) {
    if (kind === 'glowBeetle') for (let i = 1; i <= ARENA.swarmSize; i++) out.push({ id: `${kind}${i}`, kind, name: `${UNIT_KINDS[kind].name} ${i}` });
    else if (kind === 'orchid') {
      out.push({ id: kind, kind, name: UNIT_KINDS[kind].name });
      for (let i = 1; i <= ARENA.rootCount; i++) out.push({ id: `feedRoot${i}`, kind: 'feedRoot', name: `${UNIT_KINDS.feedRoot.name} ${i}` });
    } else out.push({ id: kind, kind, name: UNIT_KINDS[kind].name });
  }
  return out;
}

/** The usual creature slots, after `first`. */
function withFirst(first: Hex[]): Hex[] {
  return [...first, ...FOE_SLOTS.filter((h) => !first.some((f) => hexEquals(f, h)))];
}

/**
 * Hands each unit what the config gives it: camp's gear, wounds carried in, the leader's first strike, and a weaker
 * creature's hit points. Used by the arena and by fights inside a corpse (milestone 13). Changes `units` in place.
 */
export function outfit(units: Unit[], config: ArenaConfig): void {
  const heroCount = units.filter((u) => u.side === 'hero').length;
  for (const u of units) {
    if (u.side === 'hero') {
      const gear = config.gear?.[u.kind];
      if (gear) {
        if (gear.kit) u.kit = [...gear.kit];
        if (gear.armor !== undefined) u.armor = gear.armor;
        if (gear.hpBonus) u.hp = u.maxHp = Math.max(1, u.maxHp + gear.hpBonus);
        if (gear.stock) u.stock = { ...gear.stock };
        if (gear.ignites) u.ignites = true;
        if (gear.shotBonus) u.shotBonus = gear.shotBonus;
        if (gear.markBonus) u.markBonus = gear.markBonus;
        if (gear.healBonus) u.healBonus = gear.healBonus;
        if (gear.slowBonus) u.slowBonus = gear.slowBonus;
        if (gear.aimBonus) u.aimBonus = gear.aimBonus;
        if (gear.weak) u.weak = gear.weak;
        if (gear.name) (u.name = gear.name, u.named = true);
      }
      if (config.leader === u.kind && heroCount > 0) u.firstStrike = FIGHT.leaderFirstStrike;
      const hp = config.heroHp?.[u.kind];
      if (hp !== undefined) u.hp = Math.max(1, Math.min(u.maxHp, hp));
    } else {
      const hp = config.foeHp?.[u.kind];
      if (hp !== undefined) u.hp = u.maxHp = Math.max(1, hp);
    }
  }
}

export function newArena(config: ArenaConfig, seed: number = 1): FightState {
  const roster = arenaRoster(config);
  const heroCount = roster.filter((r) => UNIT_KINDS[r.kind].side === 'hero').length;
  const heroSlots = HERO_SLOTS[Math.min(3, Math.max(1, heroCount))];
  let h = 0;
  let f = 0;
  // The heart hollow and the moss run have their own places for the creatures that belong there.
  const foeSlots = config.foeAt?.length ? config.foeAt : config.board === 'heart' ? withFirst(HEART_AT) : config.board === 'moss' ? withFirst(LYNX_AT) : FOE_SLOTS;
  const units: Unit[] = roster.map((r) => makeUnit(r.id, r.kind, UNIT_KINDS[r.kind].side === 'hero' ? heroSlots[h++] : foeSlots[f++ % foeSlots.length], r.name));
  outfit(units, config);
  const ground = { open: {}, living: LIVING_FIELD, moss: MOSS_FIELD, heart: HEART_FIELD }[config.board ?? 'open'];
  const s: FightState = {
    board: boardFrom(hexesInRange({ q: 0, r: 0 }, ARENA.radius), ground),
    units,
    round: 1,
    phase: 'plan',
    rng: seed >>> 0,
    explored: [],
    fog: false,
    ...(config.board === 'heart' ? { wind: { ...HEART_WIND } } : {}),
  };
  updateExplored(s);
  planFoes(s);
  return s;
}

/** The living-terrain playtest: the Hunter and the Brewer against a moss-backed boar and a vine snake hiding in the vines. */
export const LIVING_ARENA: ArenaConfig = { heroes: ['hunter', 'brewer'], foes: ['boar', 'vineSnake'], board: 'living' };

export function newTestFight(seed: number = 1): FightState {
  return newArena(DEFAULT_ARENA, seed);
}

