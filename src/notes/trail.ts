// The last things that happened, and any error the game hit, for playtest notes. Kept in memory only.

export interface Step {
  at: number;
  text: string;
}

const MOST = 60;
const MOST_ERRORS = 5;
const STACK_LINES = 6;
let steps: Step[] = [];
let errors: Step[] = [];

export function record(text: string, at = Date.now()): void {
  if (!text || steps.at(-1)?.text === text) return;
  steps = [...steps, { at, text }].slice(-MOST);
}

/** An error as short text. Web addresses are cut out: they say nothing about the bug, and in a preview the whole game is in them. */
export function errorText(e: unknown): string {
  const full = e instanceof Error ? `${e.name}: ${e.message}\n${(e.stack ?? '').replace(`${e.name}: ${e.message}`, '')}` : String(e);
  return full
    .replace(/(?:data:|blob:|https?:\/\/)[^\s()]*?((?::\d+){0,2})(?=[\s()]|$)/g, 'game$1')
    .split('\n')
    .map((l) => l.trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, STACK_LINES)
    .join(' | ');
}

export function recordError(e: unknown, at = Date.now()): void {
  const text = errorText(e);
  if (errors.at(-1)?.text === text) return;
  errors = [...errors, { at, text }].slice(-MOST_ERRORS);
}

const ago = (ms: number) => (ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);
const told = (list: Step[], now: number) => list.map((x) => `${ago(now - x.at)} before: ${x.text}`);
export const lastSteps = (n: number, now = Date.now()): string[] => told(steps.slice(-n), now);
export const lastErrors = (now = Date.now()): string[] => told(errors, now);

/** What a button is called: its spoken label, or the words on it. */
export const labelOf = (el: Element): string => (el.getAttribute('aria-label') ?? (el as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);

/** Notes every button pressed and every error, from here on. What is typed into a field is never noted. */
export function watch(): void {
  const ours = (e: Event) => !!(e.target as Element | null)?.closest?.('[data-notes]');
  document.addEventListener(
    'click',
    (e) => {
      const button = (e.target as Element).closest('button, summary');
      if (button && !ours(e)) record(`Pressed ${labelOf(button)}`);
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (!ours(e) && !(e.target as Element).closest?.('input, textarea') && !e.repeat) record(`Key ${e.key}`);
    },
    true,
  );
  window.addEventListener('error', (e) => recordError(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => recordError(e.reason));
}
