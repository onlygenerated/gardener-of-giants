import { MapViewProvider } from './ui/MapView';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { watch } from './notes/trail';
import { applyTheme } from './theme';
import { Notes } from './ui/Notes';
import './styles.css';

applyTheme();
watch();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Notes>
      <MapViewProvider><App /></MapViewProvider>
    </Notes>
  </StrictMode>,
);
