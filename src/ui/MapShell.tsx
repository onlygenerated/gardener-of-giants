import { ViewButton } from './MapView';
import { useEffect, type ReactNode } from 'react';
import { useKept } from '../notes/scene';
import { record } from '../notes/trail';
import { Icon, type IconId } from './icons';

// The map screens' frame (overland and Mossback): the map fills the screen, a thin top line names the place and opens the
// menu, a hint pill fades in under it, and the actions float as round buttons along the bottom edge.

export interface Hint {
  text: string;
  /** Goes up with every new hint, so the same words said twice show again. */
  n: number;
}

interface Props {
  className?: string;
  /** The place line, such as "Fern hollow · 3 of 11". */
  title: string;
  /** What the menu holds: the screens, the journal, items, and in the Lab the seed. */
  menu: ReactNode;
  hint: Hint;
  /** Floats just above the dock, such as a companion's stances. */
  above?: ReactNode;
  /** The round buttons. */
  dock: ReactNode;
  /** Buttons in the top line, before the menu, such as the bag. */
  tools?: ReactNode;
  /** The board, and any card over it. */
  children: ReactNode;
}

export function MapShell({ className = '', title, menu, hint, above, dock, tools, children }: Props) {
  const [open, setOpen] = useKept('map.menu', false);
  // For playtest notes. The first one only explains the screen, and captions of a shown turn (below 0) go in the message log.
  useEffect(() => {
    if (hint.n > 0) record(hint.text);
  }, [hint.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <div className={`app mapshell ${className}`}>
      <main className="stage">{children}</main>
      <header className="topline">
        <Icon id="leaf" size={20} />
        <span className="topline-title">{title}</span>
        <ViewButton />
        {tools}
        <button type="button" className="topline-menu" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Icon id={open ? 'close' : 'menu'} size={22} />
        </button>
      </header>
      {hint.text && !open && (
        <p key={hint.n} className="hint-pill" aria-live="polite">
          {hint.text}
        </p>
      )}
      {open && (
        <>
          <div className="menu-scrim" onClick={() => setOpen(false)} />
          <div className="menu-sheet" role="dialog" aria-label="Menu" onClick={(e) => (e.target as HTMLElement).closest('button') && setOpen(false)}>
            {menu}
          </div>
        </>
      )}
      {above && <div className="dock-above">{above}</div>}
      <nav className="dock" aria-label="Actions">
        {dock}
      </nav>
    </div>
  );
}

interface RoundProps {
  icon: IconId;
  /** Read aloud and shown on hover; the button itself shows only the icon. */
  label: string;
  onClick(): void;
  /** A count in the corner, such as flasks left. */
  badge?: number | string;
  /** Shown but not pressable for a moment, such as while the others take their turns. */
  busy?: boolean;
  /** Keyboard key, for the hover text. */
  keyName?: string;
  /** Greyed out: nothing in reach. Still pressable, so a press can say why. */
  off?: boolean;
  /** Pressed and waiting for a target. */
  on?: boolean;
}

export function RoundButton({ icon, label, onClick, badge, busy, keyName, off, on }: RoundProps) {
  return (
    <button
      type="button"
      className={`round${busy ? ' is-busy' : ''}${off ? ' is-off' : ''}${on ? ' is-on' : ''}`}
      aria-label={label}
      title={keyName ? `${label} (key ${keyName})` : label}
      aria-disabled={busy || off || undefined}
      aria-pressed={on || undefined}
      onClick={() => !busy && onClick()}
    >
      <Icon id={icon} />
      {badge !== undefined && badge !== '' && <b className="round-badge">{badge}</b>}
    </button>
  );
}
