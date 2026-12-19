import { createContext, useContext, useState, type ReactNode } from 'react';

const MapView = createContext({ tilted: false, toggle: () => {} });

export function MapViewProvider({ children }: { children: ReactNode }) {
  const [tilted, setTilted] = useState(() => new URLSearchParams(location.search).get('view') === '3q');
  const toggle = () => setTilted(!tilted);
  return <MapView.Provider value={{ tilted, toggle }}>{children}</MapView.Provider>;
}

export const useMapView = () => useContext(MapView);

export function ViewButton() {
  const { tilted, toggle } = useMapView();
  const label = tilted ? 'Switch to overhead view' : 'Switch to three-quarter view';
  return (
    <button type="button" className="view-button" title={label} aria-label={label} onClick={toggle}>
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        {tilted ? <path d="M2 12 7 3H17L22 12 17 21H7Z M9 12H15 M12 9V15" /> :
          <path d="M2 10 7 5H17L22 10 17 15H7Z M2 10V15L7 20H17L22 15V10 M7 15V20 M17 15V20" />}
      </svg>
      {tilted ? 'Top' : '¾'}
    </button>
  );
}
