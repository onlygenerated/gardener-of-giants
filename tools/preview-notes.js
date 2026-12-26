// Runs in the page around a PR preview (assemble-previews.mjs puts it there). The preview itself is sealed off: it has no
// storage and cannot save files. This keeps its playtest notes for it, and its saved game as one more note with no time on it (src/notes/keep.ts), and
// saves its notes file, and does nothing else.
// A preview can only reach the notes made in it. The released game lists them all, so notes outlive the preview.
(() => {
  const frame = document.querySelector('iframe');
  const mine = `pr-${document.currentScript.dataset.pr}/`;
  const MOST_NOTES = 500;
  const MOST_TEXT = 5_000_000;
  const MOST_FILE = 100_000_000;

  // The same database as src/notes/keep.ts.
  const STORE = 'notes';
  const opened = new Promise((ok, no) => {
    const open = indexedDB.open('gardener-of-giants-notes', 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'id' });
    open.onsuccess = () => ok(open.result);
    open.onerror = () => no(open.error);
  });
  opened.catch(() => {});
  const run = async (mode, make) => {
    const db = await opened;
    return new Promise((ok, no) => {
      const t = db.transaction(STORE, mode);
      const r = make(t.objectStore(STORE));
      t.oncomplete = () => ok(r.result);
      t.onabort = t.onerror = () => no(t.error);
    });
  };
  const own = IDBKeyRange.bound(mine, mine + '\uffff');
  const idOf = (id) => {
    if (typeof id !== 'string' || !/^[\w-]{1,60}$/.test(id)) throw Error('Not a note id');
    return mine + id;
  };

  const DO = {
    hello: () => opened.then(() => true),
    all: async () => (await run('readonly', (s) => s.getAll(own))).map((n) => ({ ...n, id: n.id.slice(mine.length) })),
    put: async ({ note }) => {
      const id = idOf(note?.id);
      if (JSON.stringify(note).length > MOST_TEXT) throw Error('The note is too big');
      if ((await run('readonly', (s) => s.count(own))) >= MOST_NOTES) throw Error('There are too many notes');
      await run('readwrite', (s) => s.put({ ...note, id }));
    },
    drop: ({ id }) => run('readwrite', (s) => s.delete(idOf(id))),
    save: ({ name, text }) => {
      if (typeof name !== 'string' || !/^[\w-]{1,80}\.json$/.test(name)) throw Error('Not a notes file name');
      if (typeof text !== 'string' || text.length > MOST_FILE) throw Error('The file is too big');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    },
  };

  addEventListener('message', async (e) => {
    // Only the sealed frame on this page. Its origin is always "null".
    if (e.source !== frame.contentWindow || e.origin !== 'null') return;
    const { gardenerNotes, ref, what } = e.data ?? {};
    if (gardenerNotes !== 'ask' || !Object.hasOwn(DO, what)) return;
    const answer = { gardenerNotes: 'answer', ref };
    try {
      answer.value = await DO[what](e.data);
      if (what === 'put' || what === 'drop' || what === 'save') delete answer.value;
    } catch (error) {
      answer.error = String(error?.message ?? error);
    }
    // A sealed frame has no origin to name.
    frame.contentWindow.postMessage(answer, '*');
  });
})();
