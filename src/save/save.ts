import { mossbackMap } from '../corpse/mossback';
import { HERO_KINDS, type KindId } from '../fight/rules';
import { CAMP, type ResourceId } from '../camp/items';
import { bury, newCamp, type CampState } from '../camp/camp';
import { PATHS, XP, type Progress } from '../camp/levels';
import { WORLD } from '../overworld/map';
import { newOverworld, walkable, withoutFallen, type OverworldState } from '../overworld/world';
import type { Hex } from '../hex/hex';
import { dropFallen, reshapeCorpse, type CorpseState } from '../corpse/corpse';
import { COMPANION_STANCES, type DungeonState } from '../corpse/dungeon';
import { ENTRY_KINDS, newStory, type StoryState } from '../story/story';

// Saving (milestone 7). One slot, autosave only, kept in the browser. This file is plain data and rules with no
// drawing, so what is saved and what a load puts back can be tested without a browser.
//
// Save points, as the PRD gives them:
// - at camp: every change there, and every time the squad gets home;
// - on the overland: when the squad leaves camp and when the garden scene ends (walking is not);
// - in a corpse (milestone 8): on walking in, on entering each chamber, when a fight starts, after each fight and
//   on walking out.
// Inside a corpse (milestone 16) the open dungeon is saved whole at each save point, so a reload carries on from the
// last one: a fight starting, a hero falling or a fight ending. A death is saved the moment it happens: the hero is
// struck from the squad and the roster at once, so reloading cannot undo it. Nothing fights on the overland since
// milestone 19, so a save never holds a fight waiting there; a save from before that drops it.

export const SAVE_KEY = 'gardener-of-giants-claude/save';
export const SAVE_VERSION = 1;

export interface Snapshot {
  version: number;
  camp: CampState;
  world: OverworldState;
  /** Is the squad out of camp? */
  out: boolean;
  /** How many overland fights had begun (before milestone 19 removed them). */
  fights: number;
  /** Is the squad inside the garden or the Mossback? Only while it is out. */
  inside: boolean;
  /** The active site as the squad left it: fog, cleared chambers, finds taken, and while inside, where it stands and what it carries. Null until first entered. */
  corpse: CorpseState | null;
  /** The story so far: which moments were shown and which creatures are in the journal. Saves from before milestone 11 have none and start it empty. */
  story: StoryState;
}

/** Where the save lives. The browser's local storage in the game; a plain object in tests. */
export interface Store {
  read(): string | null;
  write(text: string): void;
  erase(): void;
}

export function memoryStore(initial: string | null = null): Store {
  let text = initial;
  return {
    read: () => text,
    write: (t) => {
      text = t;
    },
    erase: () => {
      text = null;
    },
  };
}

/** Local storage, with every failure swallowed: private modes and full disks must not stop the game. */
export function browserStore(key: string = SAVE_KEY): Store {
  const ls = (): Storage | null => {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  };
  return {
    read: () => {
      try {
        return ls()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    write: (t) => {
      try {
        ls()?.setItem(key, t);
      } catch {
        /* nothing to do: the game still plays, it just is not kept */
      }
    },
    erase: () => {
      try {
        ls()?.removeItem(key);
      } catch {
        /* as above */
      }
    },
  };
}

/** A new game: camp with only the Hunter, nothing out on the map. */
export function freshSnapshot(): Snapshot {
  return { version: SAVE_VERSION, camp: newCamp(), world: newOverworld(['hunter']), out: false, fights: 0, inside: false, corpse: null, story: newStory() };
}

/** Seed for the nth fight of a game. */
export function fightSeed(n: number): number {
  return 100 + n * 17;
}

/**
 * Makes a snapshot consistent, so a save is always something the game can start from:
 * - nobody out means the squad is home at camp;
 * - the squad at camp always has someone going and someone leading.
 */
export function settle(snap: Snapshot): Snapshot {
  let { camp, out, inside, corpse } = snap;
  const world = snap.world;
  if (out && !world.squad.length) out = false;
  if (!out || !corpse) inside = false;
  // Nothing is carried outside the corpse: a crew that fell lost it, and a squad that walked out banked it. The open
  // dungeon only lives while the squad is inside.
  if (!inside && corpse && (corpse.pack.length || Object.keys(corpse.slots).length || corpse.dungeon)) corpse = { ...corpse, slots: {}, pack: [], dungeon: undefined };
  if (!out && !camp.going.length && camp.roster.length) {
    const going = camp.roster.slice(0, 1);
    camp = { ...camp, going, leader: going[0] };
  }
  return { ...snap, camp, world, out, inside, corpse };
}

/**
 * Heroes fell in a fight: they leave the roster and the squad now. The live game keeps showing the fight until it is
 * over; saving this with `saveGame` writes the game without them, so reloading cannot undo a death.
 */
export function buryFallen(snap: Snapshot, fallen: KindId[]): Snapshot {
  if (!fallen.length) return snap;
  const world = withoutFallen(snap.world, fallen);
  const corpse = snap.corpse && dropFallen(snap.corpse, world.squad.map((m) => m.kind));
  return { ...snap, camp: bury(snap.camp, fallen), world, corpse };
}

export function encode(snap: Snapshot): string {
  return JSON.stringify(settle(snap));
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isHex = (x: unknown): boolean => !!x && typeof x === 'object' && isNum((x as { q: unknown }).q) && isNum((x as { r: unknown }).r);
const isKind = (x: unknown): x is KindId => typeof x === 'string' && (HERO_KINDS as string[]).includes(x);
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === 'string');

/** Reads a save back. Anything that does not look like one of ours gives null and the game starts fresh. */
export function decode(text: string | null): Snapshot | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== SAVE_VERSION) return null;
  const c = r.camp as Partial<CampState> | undefined;
  const w = r.world as Partial<OverworldState> | undefined;
  if (!c || !w || typeof r.out !== 'boolean') return null;
  if (!Array.isArray(c.roster) || !c.roster.every(isKind) || !Array.isArray(c.going) || !c.going.every(isKind)) return null;
  if (!c.resources || !(Object.keys(CAMP.startResources) as ResourceId[]).every((id) => isNum((c.resources as Record<string, unknown>)[id]))) return null;
  if (!isStrings(c.gear) || !isStrings(c.artifacts) || !c.kit || !isNum(c.kit.bombs) || !isNum(c.kit.salves) || !isKind(c.leader)) return null;
  if (!Array.isArray(w.squad) || !w.squad.every((m) => m && isKind(m.kind) && isNum(m.hp) && isNum(m.maxHp))) return null;
  if (!isKind(w.leader)) return null;
  // Saves from before milestone 19 also carry the overland's fog, beaten beasts and perhaps a fight waiting there. All
  // of that is gone and is dropped. A squad standing where it can no longer stand is put back at camp.
  const at = isHex(w.at) && walkable(w.at as Hex) ? (w.at as Hex) : WORLD.camp;
  const world: OverworldState = { leader: w.leader, squad: w.squad as OverworldState['squad'], at };
  const defaults = newCamp();
  const camp: CampState = {
    ...defaults,
    ...(c as CampState),
    loadouts: { ...defaults.loadouts, ...(c.loadouts ?? {}) },
    // Weapons never leave the stockpile, so every weapon a new game starts with is there: a save from before two weapon
    // slots (Dec 17) gets the melee weapons added then.
    gear: [...new Set([...(c.gear as string[]), ...CAMP.startGear])],
    heroes: readHeroes(c.heroes),
    garden: readGarden(c.garden),
    hutBuilt: c.hutBuilt === true,
  };
  const read = readCorpse(r.corpse);
  // A corpse saved on an older drawing of the map (before milestone 14) is moved to the mouth of this one.
  const corpse = read && read.site !== 'garden' ? reshapeCorpse(read, read.shape === 4 ? mossbackMap(read.seed) : undefined) : read;
  return settle({ version: SAVE_VERSION, camp, world, out: r.out, fights: isNum(r.fights) ? r.fights : 0, inside: r.inside === true && !!corpse, corpse, story: readStory(r.story) });
}

/** Experience and paths (milestone 12). A save from before it has none: everyone is at level 1. A damaged entry is dropped. */
function readHeroes(x: unknown): CampState['heroes'] {
  const out: CampState['heroes'] = {};
  if (!x || typeof x !== 'object') return out;
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    const p = v as Partial<Progress> | null;
    if (!isKind(k) || !p || !isNum(p.xp) || !isNum(p.level)) continue;
    out[k] = { xp: Math.max(0, p.xp), level: Math.max(1, Math.min(XP.maxLevel, Math.floor(p.level))), path: typeof p.path === 'string' && PATHS[p.path]?.hero === k ? p.path : null };
  }
  return out;
}

/** The garden (milestone 12). Asleep and at level 0 when the save has none. */
function readGarden(x: unknown): CampState['garden'] {
  const g = x && typeof x === 'object' ? (x as Partial<CampState['garden']>) : {};
  return { awake: g.awake === true, level: isNum(g.level) ? Math.max(0, Math.min(CAMP.garden.maxLevel, Math.floor(g.level))) : 0 };
}

/** The story part of a save. A save from before milestone 11 has none, and a damaged one keeps only what it can read. */
function readStory(x: unknown): StoryState {
  const s = x && typeof x === 'object' ? (x as Partial<StoryState>) : {};
  const bestiary = Array.isArray(s.bestiary) ? s.bestiary.filter((k): k is KindId => typeof k === 'string' && (ENTRY_KINDS as string[]).includes(k)) : [];
  return { seen: isStrings(s.seen) ? s.seen : [], bestiary: [...new Set(bestiary)] };
}

/** The corpse part of a save, or null when it is missing or does not look right (saves from before milestone 8 have none). */
function readCorpse(x: unknown): CorpseState | null {
  if (!x || typeof x !== 'object') return null;
  const c = x as Partial<CorpseState>;
  if (!isHex(c.at) || !Array.isArray(c.trail) || !c.trail.every(isHex) || !isStrings(c.explored) || !isStrings(c.entered)) return null;
  if (!isStrings(c.cleared) || !isStrings(c.taken) || !isStrings(c.done) || !isStrings(c.pack) || typeof c.chamber !== 'string' || !isNum(c.seed)) return null;
  if (!c.slots || typeof c.slots !== 'object' || !Object.entries(c.slots).every(([k, v]) => isKind(k) && isStrings(v))) return null;
  return { ...(c as CorpseState), prev: typeof c.prev === 'string' ? c.prev : null, shape: isNum(c.shape) ? c.shape : undefined, dungeon: readDungeon(c.dungeon) };
}

/**
 * The open dungeon inside a corpse (milestone 16), or undefined when it is missing or damaged: then a fresh one is made
 * where the squad stands, with every creature not yet beaten back in its chamber.
 */
function readDungeon(x: unknown): DungeonState | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const d = x as Partial<DungeonState>;
  const unitsOk = Array.isArray(d.units) && d.units.every((u) => u && typeof u.id === 'string' && typeof u.kind === 'string' && isHex(u.hex) && isNum(u.hp) && isNum(u.maxHp) && typeof u.alive === 'boolean' && Array.isArray(u.kit));
  const t = d.turns;
  const turnsOk = !!t && typeof t === 'object' && !!t.clocks && typeof t.clocks === 'object' && isNum(t.time);
  if (!unitsOk || !turnsOk || !isNum(d.round) || !isNum(d.rng) || !isStrings(d.awake) || !d.ground || typeof d.ground !== 'object') return undefined;
  // Aims and spots (milestone 17) are dropped when damaged: the heroes just go back to their own picks.
  const aims = d.aims && typeof d.aims === 'object' && Object.values(d.aims).every((v) => typeof v === 'string') ? d.aims : undefined;
  const spots = d.spots && typeof d.spots === 'object' && Object.values(d.spots).every(isHex) ? d.spots : undefined;
  // Stances and posts (milestone 18) are dropped when damaged: the companions just follow.
  const stances = d.stances && typeof d.stances === 'object' && Object.values(d.stances).every((v) => COMPANION_STANCES.some((x) => x.id === v)) ? d.stances : undefined;
  const posts = d.posts && typeof d.posts === 'object' && Object.values(d.posts).every(isHex) ? d.posts : undefined;
  // Who hunts (step F1): when missing or damaged, every creature of a fight under way hunts, as before F1.
  const hunting = isStrings(d.hunting) ? d.hunting : undefined;
  return { ...(d as DungeonState), lastSeen: d.lastSeen && typeof d.lastSeen === 'object' ? d.lastSeen : {}, battles: d.battles && typeof d.battles === 'object' ? d.battles : {}, aims, spots, stances, posts, hunting };
}

export function saveGame(store: Store, snap: Snapshot): void {
  store.write(encode(snap));
}

/** The saved game, or null when there is none. */
export function loadGame(store: Store): Snapshot | null {
  return decode(store.read());
}

/** Throws the save away, for a restart. */
export function clearGame(store: Store): void {
  store.erase();
}
