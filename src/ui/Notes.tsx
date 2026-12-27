import { Component, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { factsOf } from '../notes/brief';
import { openKeeper, type Keeper } from '../notes/keep';
import { notesFile, notesText, pack, readFile, unpack, whenOf, type Note } from '../notes/note';
import { PausedContext, Stage, StageContext, type Scene } from '../notes/scene';
import { labelOf, lastErrors, lastSteps, record, recordError } from '../notes/trail';

// Playtest notes, over every screen: a small Note button, the note itself, the list of notes, and opening a note again.
// Opening one starts the app afresh from the note's state with nowhere to save to, and puts the real game back afterwards.

declare const __COMMIT__: string;
const PREVIEW = /\/previews\/(\d+)\//.exec(location.pathname)?.[1];
const BUILD = `${PREVIEW ? `PR ${PREVIEW}, ` : ''}${__COMMIT__}`;
const STEPS = 20;
/** Screens for testing that hold their own state, which notes do not keep. */
const NOT_KEPT = ['fight', 'board'];
const SAID_MS = 3500;

// ---- the button's switch, off until a tester turns it on, and kept in the browser where there is storage ----

const SHOWN_KEY = 'gardener-of-giants/note-button';
function loadShown(): boolean {
  try {
    return localStorage.getItem(SHOWN_KEY) === 'on';
  } catch {
    return false;
  }
}
function saveShown(on: boolean): void {
  try {
    localStorage.setItem(SHOWN_KEY, on ? 'on' : 'off');
  } catch {
    // A sealed preview: the choice lasts until the page closes.
  }
}

const NotesContext = createContext({ count: 0, shown: false, setShown: (_: boolean) => {}, open: () => {} });

function ButtonSwitch() {
  const { shown, setShown } = useContext(NotesContext);
  return (
    <button type="button" className="menu-item notes-switch" aria-pressed={shown} onClick={() => setShown(!shown)}>
      Note button: {shown ? 'on' : 'off'}
    </button>
  );
}

/** The notes' lines in a menu: the list, and the switch for the button. A top bar only has room for the list, which has the switch too. */
export function NotesMenu() {
  const { count, open } = useContext(NotesContext);
  return (
    <>
      <button type="button" className="menu-item" onClick={open}>
        Notes{count ? ` (${count})` : ''}
      </button>
      <ButtonSwitch />
    </>
  );
}

/** Keeps the page alive when a screen breaks, so there is still a way to make a note of it. */
class Guard extends Component<{ onBroken(e: unknown): void; broken: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  // The broken screen's parts can still be read here: they go a moment later.
  componentDidCatch(e: unknown) {
    this.props.onBroken(e);
  }
  render() {
    return this.state.failed ? this.props.broken : this.props.children;
  }
}

/** Copies in any page, sealed frames too. */
async function copy(text: string): Promise<boolean> {
  const box = document.createElement('textarea');
  box.value = text;
  box.readOnly = true;
  box.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    // Tried another way below.
  }
  box.remove();
  if (ok) return true;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

type Draft = Omit<Note, 'text' | 'id'>;

/** Everything about this moment but the words. */
function moment(scene: Scene): Draft {
  const errors = lastErrors();
  let kept: Note['scene'] = null;
  if (!NOT_KEPT.includes(String(scene['app.screen']))) {
    try {
      kept = pack(scene) as Note['scene'];
    } catch (e) {
      errors.push(`The state could not be kept: ${(e as Error).message}`);
    }
  }
  let facts: Note['facts'] = [];
  try {
    facts = factsOf(scene);
  } catch (e) {
    // The state may be the very thing that is broken.
    errors.push(`The state could not be read: ${(e as Error).message}`);
  }
  const open = [...document.querySelectorAll('[role="dialog"]')].filter((el) => !el.closest('[data-notes]')).map(labelOf);
  return { at: Date.now(), build: BUILD, page: `${innerWidth} x ${innerHeight}`, spot: null, pin: null, open: open.filter(Boolean), facts, steps: lastSteps(STEPS), errors, scene: kept };
}

/** What lies at a point of the page, in words. */
function spotAt(stage: Stage, x: number, y: number): string | null {
  const el = document.elementsFromPoint(x, y).find((e) => !e.closest('[data-notes]'));
  if (!el) return null;
  if (el.closest('.hexboard')) {
    const at = stage.hexAt?.(x, y);
    return at ? `hex ${at.hex.q},${at.hex.r}${at.what ? `: ${at.what}` : ''}` : 'past the edge of the map';
  }
  const button = el.closest('button, summary');
  if (button) return `button "${labelOf(button)}"`;
  const near = el.closest('li, p, h1, h2, h3, label, [role="listitem"], [aria-label]');
  const words = near && labelOf(near);
  return words ? `"${words}"` : null;
}

type Mode =
  | { kind: 'spot'; draft: Draft }
  | { kind: 'write'; draft: Draft }
  | { kind: 'edit'; note: Note }
  | { kind: 'list' };
interface Replay {
  note: Note;
  /** The real game as it was left. */
  parked: Scene;
  /** Still while the player reads the note. */
  started: boolean;
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function Notes({ onStartOver, children }: { /** Throws the saved game away, for when it is what breaks the page. */ onStartOver(): void; children: ReactNode }) {
  const [run, setRun] = useState(() => ({ id: 0, stage: new Stage() }));
  const [mode, setMode] = useState<Mode | null>(null);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [broken, setBroken] = useState<Scene | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [keeper, setKeeper] = useState<Keeper | null>(null);
  const [shown, setShownNow] = useState(loadShown);
  const [said, setSaid] = useState('');
  const [sure, setSure] = useState(false);
  const { stage } = run;

  const refresh = useCallback(async (from: Keeper) => {
    const list = await from.all();
    // The newest on top.
    setNotes(list.sort((a, b) => b.at - a.at));
  }, []);
  const ready = useMemo(() => openKeeper(), []);
  useEffect(() => {
    void ready.then(async (k) => {
      await refresh(k);
      setKeeper(k);
    });
  }, [ready, refresh]);
  useEffect(() => {
    if (!said) return;
    const id = window.setTimeout(() => setSaid(''), SAID_MS);
    return () => window.clearTimeout(id);
  }, [said]);

  /** Changes what is kept and shows the list as it then stands. False, with the reason on screen, when it failed. */
  const change = async (make: (k: Keeper) => Promise<unknown>): Promise<boolean> => {
    const k = await ready;
    try {
      await make(k);
      await refresh(k);
      return true;
    } catch (e) {
      setSaid(`That did not work: ${(e as Error).message}`);
      return false;
    }
  };
  const put = async (n: Note, line: string) => {
    if (!(await change((k) => k.put(n)))) return;
    setSaid(line);
    setMode(null);
  };

  const start = (was: Scene, asReplay: boolean) => {
    setBroken(null);
    setMode(null);
    setRun((r) => ({ id: r.id + 1, stage: new Stage(was, asReplay) }));
  };
  const reopen = (note: Note) => {
    // From one reopened note to the next, the real game stays where it was parked.
    const parked = replay?.parked ?? broken ?? stage.capture();
    record(`Opened the note "${note.text.slice(0, 40)}"`);
    setReplay({ note, parked, started: false });
    start(unpack(note.scene) as Scene, true);
  };
  const goBack = () => {
    record('Went back to the real game');
    setReplay(null);
    start(replay!.parked, false);
  };

  const make = () => setMode({ kind: 'spot', draft: moment(broken ?? stage.capture()) });
  const setShown = useCallback((on: boolean) => (saveShown(on), setShownNow(on)), []);
  const openList = useCallback(() => setMode({ kind: 'list' }), []);
  const menu = useMemo(() => ({ count: notes.length, shown, setShown, open: openList }), [notes.length, shown, setShown, openList]);

  const brokenCard = (
    <div className="notes-broken">
      <h2>Something broke</h2>
      <p>{replay ? 'This note does not open in this build of the game.' : 'The game hit an error. Make a note of what you did, then reload.'}</p>
      {replay ? (
        <button type="button" onClick={goBack}>
          Back to my game
        </button>
      ) : (
        <>
          <button type="button" onClick={() => location.reload()}>
            Reload
          </button>
          {/* A game that breaks as it opens leaves no parts behind to say which screen it was. */}
          {(broken?.['app.screen'] ?? 'game') === 'game' && (
            <button type="button" onClick={() => (sure ? (onStartOver(), location.reload()) : setSure(true))}>
              {sure ? 'This game will be gone. Start over?' : 'Broken again after a reload? New game'}
            </button>
          )}
        </>
      )}
    </div>
  );

  return (
    <NotesContext.Provider value={menu}>
      <PausedContext.Provider value={!!mode || (!!replay && !replay.started)}>
        <StageContext.Provider value={stage}>
          <Guard
            key={run.id}
            broken={brokenCard}
            onBroken={(e) => {
              recordError(e);
              setBroken(stage.capture());
            }}
          >
            {children}
          </Guard>
        </StageContext.Provider>
      </PausedContext.Provider>
      {/* Keys typed into a note must not press the game's buttons. */}
      <div data-notes className="notes" onKeyDown={(e) => (e.stopPropagation(), e.key === 'Escape' && setMode(null))}>
        {(shown || broken) && !mode && !(replay && !replay.started) && (
          <button type="button" className="notes-button" onClick={make}>
            Note
          </button>
        )}
        {replay?.started && !mode && (
          <button type="button" className="notes-button is-replay" onClick={goBack}>
            Back to my game
          </button>
        )}
        {replay && !replay.started && !mode && !broken && (
          <Reopened note={replay.note} onStart={() => setReplay({ ...replay, started: true })} onBack={goBack} />
        )}
        {mode?.kind === 'spot' && (
          <div
            className="notes-pick"
            onClick={(e) => {
              const pin = { x: e.clientX / innerWidth, y: e.clientY / innerHeight };
              setMode({ kind: 'write', draft: { ...mode.draft, pin, spot: spotAt(stage, e.clientX, e.clientY) } });
            }}
          >
            <div className="notes-bar" role="dialog" aria-label="New note" onClick={(e) => e.stopPropagation()}>
              <strong>Tap the spot you mean</strong>
              <div>
                <button type="button" onClick={() => setMode({ kind: 'write', draft: mode.draft })}>
                  No spot
                </button>
                <button type="button" onClick={openList}>
                  All notes{notes.length ? ` (${notes.length})` : ''}
                </button>
                <button type="button" onClick={() => setMode(null)}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
        {mode?.kind === 'write' && (
          <>
            <Pin at={mode.draft.pin} />
            <Write spot={mode.draft.spot} onCancel={() => setMode(null)} onSave={(text) => put({ ...mode.draft, id: newId(), text }, 'Note saved. Play on.')} />
          </>
        )}
        {mode?.kind === 'edit' && <Write spot={mode.note.spot} text={mode.note.text} onCancel={openList} onSave={(text) => put({ ...mode.note, text }, 'Note changed.')} />}
        {mode?.kind === 'list' && (
          <List
            notes={notes}
            keeper={keeper}
            onSay={setSaid}
            onClose={() => setMode(null)}
            onEdit={(note) => setMode({ kind: 'edit', note })}
            onDelete={(gone) => change((k) => Promise.all(gone.map((n) => k.drop(n.id))))}
            onReopen={reopen}
          />
        )}
        {said && (
          <p className="notes-said" role="status">
            {said}
          </p>
        )}
      </div>
    </NotesContext.Provider>
  );
}

const Pin = ({ at }: { at: Note['pin'] }) => at && <i className="notes-pin" style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }} />;

function Write({ spot, text = '', onCancel, onSave }: { spot: string | null; text?: string; onCancel(): void; onSave(text: string): void }) {
  const [words, setWords] = useState(text);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    // Not a form element: the frame around a preview blocks forms.
    <div className="notes-write" role="dialog" aria-label={text ? 'Edit note' : 'New note'}>
      {spot && <p className="notes-spot">{spot}</p>}
      <textarea ref={box} rows={3} value={words} placeholder="What did you notice?" aria-label="Your note" onChange={(e) => setWords(e.target.value)} />
      <div className="notes-go">
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="act-go" disabled={!words.trim()} onClick={() => onSave(words.trim())}>
          Save note
        </button>
      </div>
    </div>
  );
}

function Reopened({ note, onStart, onBack }: { note: Note; onStart(): void; onBack(): void }) {
  return (
    <>
      <Pin at={note.pin} />
      <div className="notes-write" role="dialog" aria-label="Reopened note">
        <p>{note.text}</p>
        <p className="notes-spot">
          {whenOf(note.at)}, build {note.build}. {note.build !== BUILD && `This is build ${BUILD}, so it may play differently. `}Nothing you do here is saved.
        </p>
        <div className="notes-go">
          <button type="button" onClick={onBack}>
            Back to my game
          </button>
          <button type="button" className="act-go" onClick={onStart}>
            Play from here
          </button>
        </div>
      </div>
    </>
  );
}

interface ListProps {
  notes: Note[];
  keeper: Keeper | null;
  onSay(line: string): void;
  onClose(): void;
  onEdit(n: Note): void;
  onDelete(gone: Note[]): void;
  onReopen(n: Note): void;
}

function List({ notes, keeper, onSay, onClose, onEdit, onDelete, onReopen }: ListProps) {
  /** The note, or all of them, that a second tap deletes. */
  const [sure, setSure] = useState<string | null>(null);
  /** Notes read from a file. They are only looked at, not added to the player's own. */
  const [file, setFile] = useState<{ name: string; notes: Note[] } | null>(null);
  /** Shown to copy by hand when the page may not copy. */
  const [byHand, setByHand] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const copyAll = async () => {
    const text = notesText(notes);
    if (await copy(text)) onSay(`Copied ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}. Paste them into the chat.`);
    else setByHand(text);
  };
  const save = async () => {
    try {
      await keeper!.save(`gardener-notes-${new Date().toISOString().slice(0, 16).replace(/\D/g, '-')}.json`, notesFile(notes));
      onSay('File saved, with the full game state.');
    } catch (e) {
      onSay(`That did not work: ${(e as Error).message}`);
    }
  };
  const load = async (f: File | undefined) => {
    if (!f) return;
    const read = readFile(await f.text());
    if (read) setFile({ name: f.name, notes: read });
    else onSay('That is not a notes file.');
  };
  const askDelete = (key: string, gone: Note[]) => (sure === key ? (setSure(null), onDelete(gone)) : setSure(key));

  const row = (n: Note, own: boolean) => (
    <li key={n.id}>
      <p>{n.text}</p>
      <p className="notes-spot">
        {[n.facts.find((f) => f.name === 'Where')?.value, n.spot].filter(Boolean).join('. ')}
        <br />
        {whenOf(n.at)}, build {n.build}
      </p>
      <div className="notes-go">
        {n.scene && (
          <button type="button" onClick={() => onReopen(n)}>
            Reopen
          </button>
        )}
        {own && (
          <>
            <button type="button" onClick={() => onEdit(n)}>
              Edit
            </button>
            <button type="button" onClick={() => askDelete(n.id, [n])}>
              {sure === n.id ? 'Tap again to delete' : 'Delete'}
            </button>
          </>
        )}
      </div>
    </li>
  );

  return (
    <div className="notes-list" role="dialog" aria-label="Notes">
      <header>
        <h2>Notes</h2>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="notes-go">
        <button type="button" className="act-go" disabled={!notes.length} onClick={copyAll}>
          Copy all as text
        </button>
        <button type="button" disabled={!notes.length || !keeper?.files} onClick={save}>
          Save file
        </button>
        <button type="button" onClick={() => input.current?.click()}>
          Open a file
        </button>
        <ButtonSwitch />
        <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => (void load(e.target.files?.[0]), (e.target.value = ''))} />
      </div>
      {keeper && !keeper.lasting && <p className="notes-warn">This page cannot save files or keep notes after a reload. Copy them before you leave.</p>}
      {byHand && (
        <>
          <p className="notes-warn">This page may not copy. Select the text and copy it yourself.</p>
          <textarea readOnly rows={8} value={byHand} aria-label="Notes as text" onFocus={(e) => e.target.select()} />
        </>
      )}
      {file && (
        <section>
          <header>
            <h3>In {file.name}</h3>
            <button type="button" onClick={() => setFile(null)}>
              Put away
            </button>
          </header>
          <ul>{file.notes.map((n) => row(n, false))}</ul>
        </section>
      )}
      {notes.length ? <ul>{notes.map((n) => row(n, true))}</ul> : <p>No notes yet. Tap Note on any screen to make one.</p>}
      {notes.length > 1 && (
        <button type="button" onClick={() => askDelete('all', notes)}>
          {sure === 'all' ? `Tap again to delete all ${notes.length}` : 'Delete all'}
        </button>
      )}
    </div>
  );
}
