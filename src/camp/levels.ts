import type { HeroGear } from '../fight/state';
import { UNIT_KINDS, type KindId } from '../fight/rules';

// Experience and level-up paths (milestone 12). Every number lives here, so balance is an edit and not a search.
//
// Heroes earn experience from won fights (a share for every foe that fell, for each hero still standing) and from
// finds carried out of the Mossback. At 15 experience a hero can level up at camp, which is when they choose their
// one path. Level 2 is the top level in the MVP. The path gives a visible bonus in the next fight or on the next map.

export const XP = {
  /** Experience a hero needs for level 2. */
  level2: 15,
  /** The top level in the MVP. */
  maxLevel: 2,
  /** Each find the squad carries out of the Mossback, for every hero who walks out. */
  find: 1,
  /** Each foe that falls in a won fight, for every hero still standing. A feeding root is part of the orchid and gives none. */
  foe: { boar: 2, deer: 2, mossBoar: 4, vineSnake: 3, puffcap: 2, glowBeetle: 1, mossLynx: 6, orchid: 10, feedRoot: 0 } as Record<string, number>,
};

export interface PathDef {
  id: string;
  name: string;
  hero: KindId;
  /** One line on the bonus, for the camp card. */
  bonus: string;
  /** What the path does, as numbers. */
  hp?: number;
  /** Added to every shot's damage. */
  shotBonus?: number;
  /** Added to the Hunter's Mark bonus. */
  markBonus?: number;
  /** Added to a salve's healing. */
  healBonus?: number;
  /** Flasks the Brewer can carry beyond the usual cap. */
  flasks?: number;
  /** Hexes the hero sees farther on the maps. */
  sight?: number;
}

export const PATHS: Record<string, PathDef> = {
  tracker: { id: 'tracker', name: 'Tracker', hero: 'hunter', bonus: '+2 hit points. Mark adds 1 more to every hit on the marked foe.', hp: 2, markBonus: 1 },
  salvemaker: { id: 'salvemaker', name: 'Salvemaker', hero: 'brewer', bonus: 'Salves restore 2 more. Carries 1 more flask.', healBonus: 2, flasks: 1 },
  lookout: { id: 'lookout', name: 'Lookout', hero: 'spotter', bonus: 'Sees 2 hexes farther on the maps. Every shot does 1 more.', sight: 2, shotBonus: 1 },
};

/** The one path each hero kind can take. */
export function pathFor(hero: KindId): PathDef | undefined {
  return Object.values(PATHS).find((p) => p.hero === hero);
}

export interface Progress {
  xp: number;
  level: number;
  /** Id of the chosen path, or null before level 2. */
  path: string | null;
}

export function newProgress(): Progress {
  return { xp: 0, level: 1, path: null };
}

/** Experience for the creatures that fell in a won fight. */
export function xpForFoes(foes: KindId[]): number {
  return foes.reduce((sum, f) => sum + (XP.foe[f] ?? 0), 0);
}

export function nextLevelXp(level: number): number | null {
  return level >= XP.maxLevel ? null : XP.level2;
}

/** Has this hero earned the next level and not taken it yet? */
export function canLevelUp(p: Progress): boolean {
  const need = nextLevelXp(p.level);
  return need !== null && p.xp >= need;
}

/** The kit changes a hero's path hands to a fight. Nothing for a hero without a path. */
export function pathGear(hero: KindId, path: string | null): Pick<HeroGear, 'hpBonus' | 'shotBonus' | 'markBonus' | 'healBonus' | 'sightBonus'> {
  const def = path ? PATHS[path] : undefined;
  if (!def || def.hero !== hero) return {};
  return { hpBonus: def.hp, shotBonus: def.shotBonus, markBonus: def.markBonus, healBonus: def.healBonus, sightBonus: def.sight };
}

/** What a hero's path adds to the flask cap. */
export function pathFlasks(path: string | null): number {
  return (path && PATHS[path]?.flasks) || 0;
}

export function heroTitle(hero: KindId, p: Progress): string {
  const path = p.path ? PATHS[p.path]?.name : undefined;
  return `${UNIT_KINDS[hero].name} · Level ${p.level}${path ? ` ${path}` : ''}`;
}
