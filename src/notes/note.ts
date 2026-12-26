import type { Fact } from './brief';

// A playtest note: what the player wrote, and what the game knew at that moment. Plain data. This file turns notes into
// the text to paste into a chat and into the file that puts the game back, and reads both the file and the kept notes.

export interface Note {
  id: string;
  text: string;
  /** When it was made, in ms. */
  at: number;
  /** Which build of the game: the pull request, if it is a preview, and the commit. */
  build: string;
  /** The page's size, such as "390 x 844". */
  page: string;
  /** What was tapped, in words, and where on the page as shares of its width and height. Null when the note is about all of it. */
  spot: string | null;
  pin: { x: number; y: number } | null;
  /** The cards and sheets that were open, the one on top last. */
  open: string[];
  facts: Fact[];
  /** What led up to it, oldest first. */
  steps: string[];
  errors: string[];
  /** The whole state of the game, packed. Null for a screen that cannot be put back. */
  scene: Record<string, unknown> | null;
}

// ---- the state as plain JSON ----

const BYTES = '$bytes';
/** JSON has no word for no end, such as a turn that never comes. */
const ENDLESS = '$endless';

/** A copy that survives JSON. Lists of bytes become text, and endless numbers their sign. Anything JSON would quietly change is an error. */
export function pack(x: unknown): unknown {
  if (x === null || typeof x === 'string' || typeof x === 'boolean') return x;
  if (typeof x === 'number') {
    if (Math.abs(x) === Infinity) return { [ENDLESS]: Math.sign(x) };
    if (!Number.isFinite(x)) throw new Error(`cannot keep the number ${x}`);
    return x;
  }
  if (x instanceof Uint8Array) return { [BYTES]: btoa(Array.from(x, (n) => String.fromCharCode(n)).join('')) };
  if (Array.isArray(x)) return x.map(pack);
  if (typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, pack(v)]));
  }
  throw new Error(`cannot keep a ${typeof x === 'object' ? (x as object).constructor?.name : typeof x}`);
}

export function unpack(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(unpack);
  if (!x || typeof x !== 'object') return x;
  const bytes = (x as Record<string, unknown>)[BYTES];
  if (typeof bytes === 'string') return Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
  const endless = (x as Record<string, unknown>)[ENDLESS];
  if (typeof endless === 'number') return endless * Infinity;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, unpack(v)]));
}

// ---- reading notes back ----

const isText = (x: unknown): x is string => typeof x === 'string';
const texts = (x: unknown): string[] => (Array.isArray(x) ? x.filter(isText) : []);
const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** A note from storage or a file, or null when it is not one. */
export function readNote(x: unknown): Note | null {
  if (!isRecord(x) || !isText(x.id) || !isText(x.text) || typeof x.at !== 'number' || !Number.isFinite(x.at)) return null;
  const pin = isRecord(x.pin) && typeof x.pin.x === 'number' && typeof x.pin.y === 'number' ? { x: x.pin.x, y: x.pin.y } : null;
  return {
    id: x.id,
    text: x.text,
    at: x.at,
    build: isText(x.build) ? x.build : 'unknown',
    page: isText(x.page) ? x.page : '',
    spot: isText(x.spot) ? x.spot : null,
    pin,
    open: texts(x.open),
    facts: Array.isArray(x.facts) ? x.facts.filter((f): f is Fact => isRecord(f) && isText(f.name) && isText(f.value)) : [],
    steps: texts(x.steps),
    errors: texts(x.errors),
    scene: isRecord(x.scene) ? x.scene : null,
  };
}

const KIND = 'gardener-of-giants-notes';
export const notesFile = (notes: Note[]): string => JSON.stringify({ kind: KIND, version: 1, notes });

/** The notes in a file, or null when it is not a notes file. */
export function readFile(text: string): Note[] | null {
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw) || raw.kind !== KIND || !Array.isArray(raw.notes)) return null;
    return raw.notes.map(readNote).filter((n) => n !== null);
  } catch {
    return null;
  }
}

// ---- the text to paste ----

const share = (n: number) => `${Math.round(n * 100)}%`;
export const whenOf = (at: number) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function noteText(n: Note, i: number, build: boolean): string {
  const line = (name: string, value: string) => (value ? [`- ${name}: ${value}`] : []);
  const list = (name: string, items: string[]) => (items.length ? [`- ${name}:`, ...items.map((t) => `  - ${t}`)] : []);
  return [
    `${i + 1}. ${n.text.trim().replace(/\n+/g, '\n   ') || '(no words)'}`,
    ...line('Spot', [n.spot, n.pin && `(${share(n.pin.x)} across, ${share(n.pin.y)} down)`].filter(Boolean).join(' ')),
    ...line('Open', n.open.join(', then ')),
    ...n.facts.flatMap((f) => line(f.name, f.value)),
    ...list('Error', n.errors),
    ...list('Just before', n.steps),
    ...line('Made', `${whenOf(n.at)}, page ${n.page}${build ? `, build ${n.build}` : ''}`),
  ].join('\n');
}

/** All the notes as text, oldest first. */
export function notesText(notes: Note[]): string {
  const sorted = [...notes].sort((a, b) => a.at - b.at);
  const builds = [...new Set(sorted.map((n) => n.build))];
  const head = `Gardener of Giants: ${notes.length} playtest ${notes.length === 1 ? 'note' : 'notes'}${builds.length === 1 ? `, build ${builds[0]}` : ''}`;
  return [head, ...sorted.map((n, i) => noteText(n, i, builds.length > 1))].join('\n\n');
}
