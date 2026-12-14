import { useState } from 'react';
import { layout } from './theme';
import { BoardScreen } from './ui/BoardScreen';
import { FightScreen } from './ui/FightScreen';
import { OverworldScreen } from './ui/OverworldScreen';
import { useMediaQuery } from './ui/useMediaQuery';

type Screen = 'overworld' | 'fight' | 'board';

const SCREENS: { id: Screen; label: string }[] = [
  { id: 'overworld', label: 'Overworld' },
  { id: 'fight', label: 'Fight' },
  { id: 'board', label: 'Board' },
];

export function App() {
  const isDesktop = useMediaQuery(`(min-width: ${layout.desktopMinWidth}px)`);
  const [screen, setScreen] = useState<Screen>('overworld');

  const switcher = (
    <nav className="switcher" aria-label="Screens">
      {SCREENS.map((s) => (
        <button key={s.id} type="button" className={screen === s.id ? 'is-on' : ''} aria-pressed={screen === s.id} onClick={() => setScreen(s.id)}>
          {s.label}
        </button>
      ))}
    </nav>
  );

  if (screen === 'overworld') return <OverworldScreen isDesktop={isDesktop} switcher={switcher} />;
  return screen === 'fight' ? <FightScreen isDesktop={isDesktop} switcher={switcher} /> : <BoardScreen isDesktop={isDesktop} switcher={switcher} />;
}
