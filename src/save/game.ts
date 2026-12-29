import { layerKey } from '../econ/depths';
import { bank, dayOf, healthOf, newEcon, strengthOf, type Econ } from '../econ/economy';
import { haul, mapOf, placeInside } from '../econ/inside';
import { worldOf } from '../econ/world';
import { FIRST_ORDERS, type Orders } from '../econ/squad';
import { inPreview, previewSave } from '../notes/keep';
import { pack, unpack } from '../notes/note';
import { recordError } from '../notes/trail';
import { browserStore, memoryStore, type Store } from './save';

// Saving the game on the front page: one slot, autosave only, kept in the browser. The old campaign has its own file
// (save.ts) and its own slot, and neither reads or writes the other's.
//
// It is saved at every change at camp and on the map (a walk counts once the squad stops), on going into a place, at each new room and each room cleared in
// there, when someone falls, so a reload cannot undo it, on coming out, and whenever the page is hidden or closed.

export const GAME_KEY = 'gardener-of-giants/game';
/** Goes up when older saves cannot be played on, such as when the same seed no longer makes the same land. */
export const GAME_VERSION = 2;

/**
 * A save from before every layer of a mine or a great tree had a map of its own. What it knew of such a place's old map is
 * dropped: the layers that were clear stay clear and are empty, and the one to clear is as nobody has seen it. A squad in
 * there stands at the entrance again, with what it carried brought home.
 */
function fromFirst(s: Econ): Econ {
  const sites = { ...s.sites };
  const left = { ...s.left };
  const redone = worldOf(s.seed).places.filter((p) => s.depths[p.id] && (s.depths[p.id].found > 1 || s.depths[p.id].lost > 0));
  for (const p of redone) {
    delete sites[p.id];
    delete left[p.id];
    // Nothing new lies in a place that was overrun either.
    const { found, waiting } = s.depths[p.id];
    for (let layer = 1; layer <= found - (waiting ? 1 : 0); layer++) left[layerKey(p, layer)] = {};
  }
  const next: Econ = { ...s, sites, left };
  if (!next.inside) return next;
  const { inside } = next;
  if (!redone.some((p) => p.id === inside.place)) return { ...next, inside: { ...inside, level: 1 } };
  const wounds = Object.fromEntries(inside.now.world.squad.map((m) => [m.kind, Math.max(0, m.maxHp - m.hp)]));
  return { ...bank(next, haul(inside.now)), inside: null, wounds };
}

export interface SavedGame {
  s: Econ;
  /** What the squad was last told to do on its own. */
  orders: Orders;
  /** Story cards already shown (econ/story.ts). */
  told: string[];
}

export interface GameStore extends Store {
  /** The game is still there after the page closes. */
  readonly lasting: boolean;
}

/** Inside a place, what has to change for the game to be saved again. Anywhere else every change counts. */
export function savePoint(s: Econ): Econ | string {
  if (!s.inside) return s;
  const { corpse } = s.inside.now;
  return [s.seed, s.inside.place, s.inside.level, s.inside.since.turn, corpse.entered.length, corpse.cleared.length, s.people.length].join(':');
}

export const encodeGame = (g: SavedGame): string => JSON.stringify({ version: GAME_VERSION, ...(pack(g) as object) });

/** Reads a save back, or null when it is not one this build can play on. */
export function decodeGame(text: string | null): SavedGame | null {
  if (!text) return null;
  try {
    const raw = unpack(JSON.parse(text)) as Partial<SavedGame> & { version?: unknown };
    if ((raw?.version !== GAME_VERSION && raw?.version !== 1) || typeof raw.s?.seed !== 'number' || !Number.isFinite(raw.s.turn)) return null;
    const fresh = newEcon(raw.s.seed);
    // What a newer build added starts as it does in a new game.
    let s: Econ = { ...fresh, ...raw.s };
    const bytes = (a: unknown, like: Uint8Array) => a instanceof Uint8Array && a.length === like.length;
    if (!bytes(s.explored, fresh.explored) || !bytes(s.read, fresh.read) || !bytes(s.visited, fresh.visited) || !Array.isArray(s.people)) return null;
    if (raw.version === 1) s = fromFirst(s);
    // Whatever these cannot make sense of would stop the screens too.
    dayOf(s);
    strengthOf(s);
    s.people.forEach((x) => healthOf(s, x));
    if (s.inside) mapOf(s, placeInside(s));
    return { s, orders: { ...FIRST_ORDERS, ...raw.orders }, told: Array.isArray(raw.told) ? raw.told.filter((x) => typeof x === 'string') : [] };
  } catch {
    return null;
  }
}

/** Writes the save. One that cannot be written leaves the last one as it was: the game plays on, and playtest notes say why. */
export function saveGame(store: Store, g: SavedGame): void {
  try {
    store.write(encodeGame(g));
  } catch (e) {
    recordError(e);
  }
}
export const loadGame = (store: Store): SavedGame | null => decodeGame(store.read());
/** There is a save, and this build cannot play on it. The player is told, and a new game takes its place. */
export const isUnreadable = (store: Store): boolean => !!store.read() && !loadGame(store);

/** Keeps the latest save at hand, so the game goes on when a browser will not store it. */
export function gameStore(under: Store, lasting: boolean): GameStore {
  const near = memoryStore(under.read());
  return {
    lasting,
    read: near.read,
    write: (text) => (near.write(text), under.write(text)),
    erase: () => (near.erase(), under.erase()),
  };
}

/** Private windows and full disks refuse. */
function canStore(): boolean {
  try {
    const key = `${GAME_KEY}-try`;
    localStorage.setItem(key, '1');
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Where this page keeps the game: the browser, or for a PR preview the page around it. */
export async function openGameStore(): Promise<GameStore> {
  if (!inPreview()) return gameStore(browserStore(GAME_KEY), canStore());
  const kept = await previewSave();
  return kept ? gameStore({ ...kept, read: () => kept.text }, true) : gameStore(memoryStore(), false);
}
