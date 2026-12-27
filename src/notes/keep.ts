import { readNote, type Note } from './note';

// Where notes are kept, apart from the saved game. In the game itself that is a small database in the browser. A PR
// preview runs in a sealed frame with no storage of its own, so there the page around it keeps them (tools/preview-notes.js).
// That page also saves files, which the frame may not do. With neither, notes last until the page closes.

export interface Keeper {
  /** Notes outlast a reload. */
  lasting: boolean;
  /** Files can be saved. */
  files: boolean;
  all(): Promise<Note[]>;
  put(n: Note): Promise<void>;
  drop(id: string): Promise<void>;
  save(name: string, text: string): Promise<void>;
}

const readAll = (list: unknown): Note[] => (Array.isArray(list) ? list.map(readNote).filter((n) => n !== null) : []);

// ---- in the browser ----

export const DB = { name: 'gardener-of-giants-notes', store: 'notes' };

const done = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });

async function browserKeeper(): Promise<Keeper> {
  const open = indexedDB.open(DB.name, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(DB.store, { keyPath: 'id' });
  const db = await done(open);
  /** One change, finished only once it is really stored. */
  const change = (make: (s: IDBObjectStore) => void) =>
    new Promise<void>((ok, no) => {
      const t = db.transaction(DB.store, 'readwrite');
      t.oncomplete = () => ok();
      t.onabort = t.onerror = () => no(t.error);
      make(t.objectStore(DB.store));
    });
  return {
    lasting: true,
    files: true,
    all: async () => readAll(await done(db.transaction(DB.store).objectStore(DB.store).getAll())),
    put: (n) => change((s) => s.put(n)),
    drop: (id) => change((s) => s.delete(id)),
    save: async (name, text) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    },
  };
}

// ---- in a preview ----

const HELLO_MS = 1500;
const ANSWER_MS = 10_000;

let asked = 0;
/** Asks the page around the preview for something, and waits for its answer. */
const ask = (what: string, extra: Record<string, unknown> = {}, wait = ANSWER_MS) =>
  new Promise<unknown>((ok, no) => {
    const ref = ++asked;
    const stop = () => {
      window.removeEventListener('message', hear);
      window.clearTimeout(timer);
    };
    const hear = (e: MessageEvent) => {
      if (e.source !== window.parent || e.data?.gardenerNotes !== 'answer' || e.data.ref !== ref) return;
      stop();
      if (e.data.error) no(new Error(String(e.data.error)));
      else ok(e.data.value);
    };
    const timer = window.setTimeout(() => (stop(), no(new Error('The page around the preview did not answer.'))), wait);
    window.addEventListener('message', hear);
    // Only a page from the preview's own site may hear this.
    window.parent.postMessage({ gardenerNotes: 'ask', ref, what, ...extra }, location.origin);
  });

/** In the sealed frame of a PR preview, where there is no storage. */
export const inPreview = () => window.origin === 'null' && window.parent !== window;

const SAVE_ID = 'saved-game';
/**
 * The saved game of a PR preview, kept by the page around it beside the preview's notes. It has no time on it, so nothing
 * that lists notes takes it for one (readNote). Null when that page does not answer.
 */
export async function previewSave(): Promise<{ text: string | null; write(text: string): void; erase(): void } | null> {
  try {
    await ask('hello', {}, HELLO_MS);
    const all = (await ask('all')) as { id?: unknown; text?: unknown }[];
    const had = all.find((x) => x.id === SAVE_ID)?.text;
    // Nothing to do when one fails: the game still plays, it just is not kept.
    const tell = (what: string, extra: Record<string, unknown>) => void ask(what, extra).catch(() => {});
    return { text: typeof had === 'string' ? had : null, write: (text) => tell('put', { note: { id: SAVE_ID, text } }), erase: () => tell('drop', { id: SAVE_ID }) };
  } catch {
    return null;
  }
}

async function previewKeeper(): Promise<Keeper> {
  await ask('hello', {}, HELLO_MS);
  return {
    lasting: true,
    files: true,
    all: async () => readAll(await ask('all')),
    put: async (note) => void (await ask('put', { note })),
    drop: async (id) => void (await ask('drop', { id })),
    save: async (name, text) => void (await ask('save', { name, text })),
  };
}

// ---- neither ----

export function memoryKeeper(): Keeper {
  const kept = new Map<string, Note>();
  return {
    lasting: false,
    files: false,
    all: async () => [...kept.values()],
    put: async (n) => void kept.set(n.id, n),
    drop: async (id) => void kept.delete(id),
    save: async () => {
      throw new Error('This page cannot save files.');
    },
  };
}

export async function openKeeper(): Promise<Keeper> {
  try {
    return await (inPreview() ? previewKeeper() : browserKeeper());
  } catch {
    return memoryKeeper();
  }
}
