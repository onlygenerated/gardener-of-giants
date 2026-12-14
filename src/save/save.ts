import { HERO_KINDS, type KindId } from '../fight/rules';
import { CAMP, type ResourceId } from '../camp/items';
import { bury, newCamp, type CampState } from '../camp/camp';
import { WORLD } from '../overworld/map';
import { newOverworld, withoutFallen, type OverworldState } from '../overworld/world';

// Saving (milestone 7). One slot, autosave only, kept in the browser. This file is plain data and rules with no
// drawing, so what is saved and what a load puts back can be tested without a browser.
//
// Save points, as the PRD gives them:
// - at camp: every change there, and every time the squad gets home;
// - on the overworld: when the squad leaves camp, when a fight starts and after each fight;
// - in a corpse: on entering each chamber (the corpse map is milestone 8; it will call the same save).
// A fight is never saved halfway. The save written when it began says "this fight is waiting", so closing the tab
// in the middle puts you back at its start. A death is the one exception: the hero is struck from the squad and
// the roster at once, so reloading cannot undo it.

export const SAVE_KEY = 'gardener-of-giants-claude/save';
export const SAVE_VERSION = 1;

/** A fight that has started and not yet ended: the beast and the seed it was begun with. */
export interface PendingFight {
  enc: string;
  seed: number;
}

export interface Snapshot {
  version: number;
  camp: CampState;
  world: OverworldState;
  /** Is the squad out on the overworld? */
  out: boolean;
  /** The fight to start again when the game is loaded, if one was under way. */
  fight: PendingFight | null;
  /** How many fights have begun, so each gets its own seed. */
  fights: number;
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
  return { version: SAVE_VERSION, camp: newCamp(), world: newOverworld(['hunter']), out: false, fight: null, fights: 0 };
}

/** Seed for the nth fight of a game. */
export function fightSeed(n: number): number {
  return 100 + n * 17;
}

/**
 * Makes a snapshot consistent, so a save is always something the game can start from:
 * - nobody out (or a fight with nobody to fight it) means the squad is home at camp, with no fight waiting;
 * - the squad at camp always has someone going and someone leading;
 * - a fight that names a beast that is not there, or is already beaten, is dropped.
 */
export function settle(snap: Snapshot): Snapshot {
  let { camp, world, out, fight } = snap;
  if (out && !world.squad.length) out = false;
  if (!out) fight = null;
  if (fight) {
    const enc = WORLD.encounters.find((e) => e.id === fight!.enc);
    if (!enc || world.defeated.includes(enc.id)) fight = null;
  }
  if (!out && !camp.going.length && camp.roster.length) {
    const going = camp.roster.slice(0, 1);
    camp = { ...camp, going, leader: going[0] };
  }
  return { ...snap, camp, world, out, fight };
}

/**
 * Heroes fell in a fight: they leave the roster and the squad now. The live game keeps showing the fight until it is
 * over; saving this with `saveGame` writes the game without them, so reloading cannot undo a death.
 */
export function buryFallen(snap: Snapshot, fallen: KindId[]): Snapshot {
  if (!fallen.length) return snap;
  return { ...snap, camp: bury(snap.camp, fallen), world: withoutFallen(snap.world, fallen) };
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
  if (!isKind(w.leader) || !isHex(w.at) || !Array.isArray(w.trail) || !w.trail.every(isHex) || !isStrings(w.explored) || !isStrings(w.defeated)) return null;
  const f = r.fight as PendingFight | null | undefined;
  const fight = f && typeof f.enc === 'string' && isNum(f.seed) ? { enc: f.enc, seed: f.seed } : null;
  const defaults = newCamp();
  const camp: CampState = { ...defaults, ...(c as CampState), loadouts: { ...defaults.loadouts, ...(c.loadouts ?? {}) } };
  return settle({ version: SAVE_VERSION, camp, world: w as OverworldState, out: r.out, fight, fights: isNum(r.fights) ? r.fights : 0 });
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
