import { useState } from 'react';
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

// The page opens the game: camp, its people and the big map, saved by itself (src/save/game.ts). Everything else is for
// testing and is reached from the test tools in its menu: Fight and Board are the test screens from earlier milestones,
// and the Lab has the room lab, a throwaway copy of the game and the old campaign.

type Screen = 'game' | 'campaign' | 'fight' | 'board' | 'lab';

const SCREENS: { id: Screen; label: string }[] = [
  { id: 'game', label: 'Game' },
  { id: 'fight', label: 'Fight' },
  { id: 'board', label: 'Board' },
  { id: 'lab', label: 'Lab' },
];

/** ?lab in the address opens the room lab straight away, and ?lab=campaign the old campaign. */
function firstScreen(): Screen {
  const lab = new URLSearchParams(window.location.search).get('lab');
  return lab === null ? 'game' : lab === 'campaign' ? 'campaign' : 'lab';
}

export function App({ store }: { store: GameStore }) {
  const isDesktop = useMediaQuery(`(min-width: ${layout.desktopMinWidth}px)`);
  const { was } = useStage();
  useState(() => {
    // Notes from before the old campaign moved to the Lab call it the game.
    if ('app.game' in was && ['game', 'log'].includes(String(was['app.screen']))) was['app.screen'] = 'campaign';
  });
  const [screen, setScreen] = useKept<Screen>('app.screen', firstScreen);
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
  if (screen === 'lab') return <LabScreen isDesktop={isDesktop} switcher={switcher} onCampaign={() => setScreen('campaign')} />;
  return <EconomyScreen isDesktop={isDesktop} switcher={switcher} store={store} />;
}
