import { FIRST_ORDERS, type Orders } from '../../econ/squad';
import { inPreview } from '../../notes/keep';
import { pack, unpack } from '../../notes/note';
import { browserStore } from '../../save/save';
import { newRun, type RunEcon } from './giant';

// Keeps the game on the front page between visits, in the slot it had as a sandbox, so runs from then go on. The game
// before it (src/save/game.ts) has its own, which is never touched. In a PR preview the page around
// it keeps it, beside the preview's notes (tools/preview-notes.js), as it does for the game.

const KEY = 'gardener-of-giants/try-run';
const NOTE = 'try-run';
export interface SavedRun {
  s: RunEcon;
  orders: Orders;
  told: string[];
}
export interface RunStore {
  /** The game as it was saved last. */
  first: SavedRun | null;
  lasting: boolean;
  save(g: SavedRun): void;
  erase(): void;
}

let asked = 1_000_000;
const ask = (what: string, extra: Record<string, unknown> = {}, wait = 1500) =>
  new Promise<unknown>((ok, no) => {
    const ref = ++asked;
    const stop = () => (window.removeEventListener('message', hear), window.clearTimeout(timer));
    const hear = (e: MessageEvent) => {
      if (e.source !== window.parent || e.data?.gardenerNotes !== 'answer' || e.data.ref !== ref) return;
      stop();
      if (e.data.error) no(new Error(String(e.data.error)));
      else ok(e.data.value);
    };
    const timer = window.setTimeout(() => (stop(), no(new Error('No answer'))), wait);
    window.addEventListener('message', hear);
    window.parent.postMessage({ gardenerNotes: 'ask', ref, what, ...extra }, location.origin);
  });

export function read(text: string | null | undefined): SavedRun | null {
  if (!text) return null;
  try {
    const raw = unpack(JSON.parse(text)) as Partial<SavedRun>;
    if (typeof raw?.s?.seed !== 'number' || !raw.s.run) return null;
    const fresh = newRun(raw.s.seed);
    if (!(raw.s.explored instanceof Uint8Array) || raw.s.explored.length !== fresh.explored.length) return null;
    // A run saved before people were asked about their gear does not ask those already out.
    const geared = raw.s.run.geared ?? (raw.s.people ?? []).filter((x) => x.job === 'trip').map((x) => x.id);
    return { s: { ...fresh, ...raw.s, tune: fresh.tune, run: { ...fresh.run, ...raw.s.run, geared } }, orders: { ...FIRST_ORDERS, ...raw.orders }, told: raw.told ?? [] };
  } catch {
    return null;
  }
}
export const write = (g: SavedRun): string => JSON.stringify(pack(g));

/** Going to another screen and back opens the run where it was left. */
function keeping(first: SavedRun | null, lasting: boolean, save: (g: SavedRun) => void, erase: () => void): RunStore {
  const store: RunStore = { first, lasting, save: (g) => (save(g), void (store.first = g)), erase: () => (erase(), void (store.first = null)) };
  return store;
}

export async function openStore(): Promise<RunStore> {
  if (inPreview()) {
    try {
      await ask('hello');
      const all = (await ask('all', {}, 10_000)) as { id?: unknown; text?: string }[];
      return keeping(read(all.find((x) => x.id === NOTE)?.text), true, (g) => void ask('put', { note: { id: NOTE, text: write(g) } }, 10_000).catch(() => {}), () => void ask('drop', { id: NOTE }, 10_000).catch(() => {}));
    } catch {
      return keeping(null, false, () => {}, () => {});
    }
  }
  const store = browserStore(KEY);
  return keeping(read(store.read()), true, (g) => store.write(write(g)), () => store.write(''));
}
