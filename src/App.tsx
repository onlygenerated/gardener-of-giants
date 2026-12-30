import { useState } from 'react';
import { RunScreen } from './explore/run/RunScreen';
import type { RunStore } from './explore/run/store';
import './explore/run/run.css';
import { useKept, useStage } from './notes/scene';
import type { GameStore } from './save/game';
import { layout } from './theme';
import { BoardScreen } from './ui/BoardScreen';
import { CampaignScreen } from './ui/CampaignScreen';
import { EconomyScreen } from './ui/EconomyScreen';
import { FightScreen } from './ui/FightScreen';
import { LabScreen } from './ui/LabScreen';
import { NotesMenu } from './ui/Notes';
import { RevealTest } from './ui/RevealTest';
import { useMediaQuery } from './ui/useMediaQuery';

// The page opens the game: a full run, from the first camp to the living giant, saved by itself (src/explore/run/store.ts).
// Everything else is for testing and is reached from the test tools in its menu: Fight and Board are the test screens from
// earlier milestones, and the Lab has the room lab, the game from before there was a living giant, with its own save
// (src/save/game.ts), a throwaway copy of that one, and the old campaign.

type Screen = 'game' | 'older' | 'campaign' | 'fight' | 'board' | 'lab';

const SCREENS: { id: Screen; label: string }[] = [
  { id: 'game', label: 'Game' },
  { id: 'fight', label: 'Fight' },
  { id: 'board', label: 'Board' },
  { id: 'lab', label: 'Lab' },
];

/** ?lab in the address opens the room lab straight away, ?lab=older the game without the giant, and ?lab=campaign the old campaign. */
function firstScreen(): Screen {
  const lab = new URLSearchParams(window.location.search).get('lab');
  return lab === null ? 'game' : lab === 'campaign' || lab === 'older' ? lab : 'lab';
}

/** The save that starting over erases: the one of the game on show, and no other. */
let onShow: Screen = 'game';
export const startOver = (run: RunStore, older: GameStore) => (onShow === 'older' ? older : run).erase();

export function App({ store, run }: { store: GameStore; run: RunStore }) {
  const isDesktop = useMediaQuery(`(min-width: ${layout.desktopMinWidth}px)`);
  const { was } = useStage();
  useState(() => {
    // Notes from before the old campaign moved to the Lab call it the game.
    if ('econ.s' in was && was['app.screen'] === 'game') was['app.screen'] = 'older';
    if ('app.game' in was && ['game', 'log'].includes(String(was['app.screen']))) was['app.screen'] = 'campaign';
  });
  const [screen, setScreen] = useKept<Screen>('app.screen', firstScreen);
  onShow = screen;
  const buttons = (ids: Screen[]) =>
    SCREENS.filter((s) => ids.includes(s.id)).map((s) => (
      <button key={s.id} type="button" className={screen === s.id ? 'is-on' : ''} aria-pressed={screen === s.id} onClick={() => setScreen(s.id)}>
        {s.label}
      </button>
    ));
  const switcher = (
    <nav className="switcher" aria-label="Screens">
      {buttons(['game', 'fight', 'board', 'lab'])}
      <NotesMenu />
    </nav>
  );

  if (new URLSearchParams(window.location.search).has('reveal')) return <RevealTest isDesktop={isDesktop} />;
  if (screen === 'campaign') return <CampaignScreen isDesktop={isDesktop} screens={buttons(['game', 'lab'])} />;
  if (screen === 'fight') return <FightScreen isDesktop={isDesktop} switcher={switcher} />;
  if (screen === 'board') return <BoardScreen isDesktop={isDesktop} switcher={switcher} />;
  if (screen === 'lab') return <LabScreen isDesktop={isDesktop} switcher={switcher} onCampaign={() => setScreen('campaign')} onOlder={() => setScreen('older')} />;
  if (screen === 'older') return <EconomyScreen isDesktop={isDesktop} switcher={switcher} store={store} />;
  return <RunScreen isDesktop={isDesktop} switcher={switcher} store={run} />;
}
