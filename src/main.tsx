import { MapViewProvider } from './ui/MapView';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { watch } from './notes/trail';
import { openGameStore } from './save/game';
import { applyTheme } from './theme';
import { Notes } from './ui/Notes';
import './styles.css';

applyTheme();
watch();

// A PR preview has to ask the page around it for the save first. In the game itself there is nothing to wait for.
void openGameStore().then((store) =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Notes onStartOver={store.erase}>
        <MapViewProvider><App store={store} /></MapViewProvider>
      </Notes>
    </StrictMode>,
  ),
);
