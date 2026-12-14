import { useState } from 'react';
import { layout } from './theme';
import { BoardScreen } from './ui/BoardScreen';
import { FightScreen } from './ui/FightScreen';
import { useMediaQuery } from './ui/useMediaQuery';

type Screen = 'fight' | 'board';

const SCREENS: { id: Screen; label: string }[] = [
  { id: 'fight', label: 'Fight' },
  { id: 'board', label: 'Board' },
];

export function App() {
  const isDesktop = useMediaQuery(`(min-width: ${layout.desktopMinWidth}px)`);
  const [screen, setScreen] = useState<Screen>('fight');

  const switcher = (
    <nav className="switcher" aria-label="Screens">
      {SCREENS.map((s) => (
        <button key={s.id} type="button" className={screen === s.id ? 'is-on' : ''} aria-pressed={screen === s.id} onClick={() => setScreen(s.id)}>
          {s.label}
        </button>
      ))}
    </nav>
  );

  return screen === 'fight' ? <FightScreen isDesktop={isDesktop} switcher={switcher} /> : <BoardScreen isDesktop={isDesktop} switcher={switcher} />;
}
