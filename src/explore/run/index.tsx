import { useEffect, useState } from 'react';
import { layout } from '../../theme';
import { MapViewProvider } from '../../ui/MapView';
import { Notes, NotesMenu } from '../../ui/Notes';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { RunScreen } from './RunScreen';
import { openStore, type RunStore } from './store';
import './run.css';

// One whole run, from the first camp to the living giant. It is the live game (src/ui/EconomyScreen.tsx and the rules in
// src/econ/) with the giant on top, saved in a slot of its own.

export default function Run() {
  const isDesktop = useMediaQuery(`(min-width: ${layout.desktopMinWidth}px)`);
  const [store, setStore] = useState<RunStore | null>(null);
  useEffect(() => void openStore().then(setStore), []);
  if (!store) return <p className="try-note">Loading...</p>;
  return (
    <Notes onStartOver={() => store.erase()}>
      <MapViewProvider>
        <RunScreen isDesktop={isDesktop} switcher={<NotesMenu />} store={store} />
      </MapViewProvider>
    </Notes>
  );
}
