import { MapViewProvider } from './ui/MapView';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, startOver } from './App';
import { openStore } from './explore/run/store';
import { watch } from './notes/trail';
import { openGameStore } from './save/game';
import { TryPage } from './try/TryPage';
import { applyTheme } from './theme';
import { Notes } from './ui/Notes';
import './styles.css';

applyTheme();
watch();

// ?try=name opens a throwaway sandbox from src/explore/ instead of the game, and leaves the save alone.
const sandbox = new URLSearchParams(window.location.search).get('try');

if (sandbox !== null) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <TryPage name={sandbox} />
    </StrictMode>,
  );
} else {
  // A PR preview has to ask the page around it for the save first. In the game itself there is nothing to wait for.
  void Promise.all([openGameStore(), openStore()]).then(([store, run]) =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <Notes onStartOver={() => startOver(run, store)}>
          <MapViewProvider><App store={store} run={run} /></MapViewProvider>
        </Notes>
      </StrictMode>,
    ),
  );
}
