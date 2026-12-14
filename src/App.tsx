import { useState } from 'react';
import { isGameOver, leaveCamp, newCamp, returnHome, type CampState } from './camp/camp';
import { UNIT_KINDS } from './fight/rules';
import { newOverworld, withHeroes, type OverworldState } from './overworld/world';
import { layout } from './theme';
import { BoardScreen } from './ui/BoardScreen';
import { CampScreen } from './ui/CampScreen';
import { FightScreen } from './ui/FightScreen';
import { OverworldScreen } from './ui/OverworldScreen';
import { useMediaQuery } from './ui/useMediaQuery';

// The game is camp and the overworld (milestones 5 and 6). Camp is home: the game opens there, the squad leaves
// it with the loadouts chosen there, and every way back from the overworld lands there. Fight and Board are the
// test screens from earlier milestones.

type Screen = 'game' | 'fight' | 'board';

const SCREENS: { id: Screen; label: string }[] = [
  { id: 'game', label: 'Game' },
  { id: 'fight', label: 'Fight' },
  { id: 'board', label: 'Board' },
];

export function App() {
  const isDesktop = useMediaQuery(`(min-width: ${layout.desktopMinWidth}px)`);
  const [screen, setScreen] = useState<Screen>('game');
  const [camp, setCamp] = useState<CampState>(newCamp);
  const [world, setWorld] = useState<OverworldState>(() => newOverworld(['hunter']));
  /** Is the squad out on the overworld? */
  const [out, setOut] = useState(false);
  const [note, setNote] = useState('');

  const switcher = (
    <nav className="switcher" aria-label="Screens">
      {SCREENS.map((s) => (
        <button key={s.id} type="button" className={screen === s.id ? 'is-on' : ''} aria-pressed={screen === s.id} onClick={() => setScreen(s.id)}>
          {s.label}
        </button>
      ))}
    </nav>
  );

  const leave = () => {
    const outing = leaveCamp(camp);
    setCamp(outing.camp);
    setWorld(withHeroes(world, outing.heroes, outing.leader));
    setNote('');
    setOut(true);
  };

  /** The squad is home: unused flasks go back, a fallen hero is gone from the roster for good. */
  const home = (back: OverworldState, line: string) => {
    const next = returnHome(camp, back.squad.map((m) => ({ kind: m.kind, stock: m.gear?.stock })));
    const lost = camp.roster.filter((h) => !next.roster.includes(h)).map((h) => UNIT_KINDS[h].name);
    setCamp(next);
    setWorld(back);
    setOut(false);
    setNote(lost.length ? `${line} ${lost.join(' and ')} did not come back and is gone for good.` : line);
  };

  const startOver = () => {
    setCamp(newCamp());
    setWorld(newOverworld(['hunter']));
    setOut(false);
    setNote('');
  };

  if (screen === 'fight') return <FightScreen isDesktop={isDesktop} switcher={switcher} />;
  if (screen === 'board') return <BoardScreen isDesktop={isDesktop} switcher={switcher} />;

  if (isGameOver(camp)) {
    return (
      <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'}`}>
        <header className="topbar">
          <h1>Gardener of Giants</h1>
          {switcher}
        </header>
        <main className="stage">
          <div className="fight-end" role="dialog" aria-label="Game over">
            <h2>Game over</h2>
            <p>Every hero is down for good. Nobody waits at camp.</p>
            <div className="setup-go">
              <button type="button" className="act-go" onClick={startOver}>
                Start again
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (out) return <OverworldScreen isDesktop={isDesktop} switcher={switcher} world={world} setWorld={setWorld} onHome={home} />;
  return <CampScreen isDesktop={isDesktop} switcher={switcher} camp={camp} setCamp={setCamp} note={note} onLeave={leave} />;
}
