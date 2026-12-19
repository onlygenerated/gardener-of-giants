import { ViewButton } from './MapView';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cellAt, createTestBoard } from '../board/board';
import { TERRAIN } from '../board/terrain';
import type { Hex } from '../hex/hex';
import { board as boardTheme } from '../theme';
import { HexBoard, type CanvasLayers, type HexBoardHandle } from './HexBoard';

/** Nothing on the test board but its hexes and the pick. */
const EMPTY: CanvasLayers = { units: [] };

// Milestone 1's scrolling test board, kept as a second screen for checking taps and scrolling.

interface LogLine {
  id: number;
  text: string;
}

const LOG_LIMIT = 30;

function describe(h: Hex, terrainName: string): string {
  return `${terrainName} at ${h.q}, ${h.r}`;
}

export function BoardScreen({ isDesktop, switcher }: { isDesktop: boolean; switcher: ReactNode }) {
  const board = useMemo(() => createTestBoard(), []);
  const boardRef = useRef<HexBoardHandle>(null);
  const [selected, setSelected] = useState<Hex | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const nextLogId = useRef(1);

  const hexSize = isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone;
  const selectedCell = selected ? cellAt(board, selected) : undefined;
  const selectedTerrain = selectedCell ? TERRAIN[selectedCell.terrain] : undefined;

  const addLog = (text: string) =>
    setLog((lines) => [{ id: nextLogId.current++, text }, ...lines].slice(0, LOG_LIMIT));

  const onTap = (h: Hex) => {
    const cell = cellAt(board, h);
    if (!cell) return;
    setShowDetails(false);
    setSelected(h);
    addLog(`Tapped ${describe(h, TERRAIN[cell.terrain].name)}`);
  };

  const onLongPress = (h: Hex) => {
    const cell = cellAt(board, h);
    if (!cell) return;
    setSelected(h);
    setShowDetails(true);
    addLog(`Looked at ${describe(h, TERRAIN[cell.terrain].name)}`);
  };

  const clearSelection = () => {
    setSelected(null);
    setShowDetails(false);
  };

  const recenter = () => boardRef.current?.centerOn(selected ?? { q: 0, r: 0 });

  // Desktop keys: arrows scroll the board, Escape lets go of the picked hex.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = boardTheme.keyPanStep;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [step, 0],
        ArrowRight: [-step, 0],
        ArrowUp: [0, step],
        ArrowDown: [0, -step],
      };
      if (moves[e.key]) {
        e.preventDefault();
        boardRef.current?.panBy(...moves[e.key]);
      } else if (e.key === 'Escape') {
        clearSelection();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hexInfo = (
    <div className="hexinfo" aria-live="polite">
      {selected && selectedTerrain ? (
        <>
          <div className="hexinfo-name">{selectedTerrain.name}</div>
          <div className="hexinfo-coords">
            Hex {selected.q}, {selected.r}
          </div>
          {showDetails && <div className="hexinfo-note">{selectedTerrain.note}</div>}
        </>
      ) : (
        <div className="hexinfo-empty">{isDesktop ? 'Click a hex.' : 'Tap a hex.'}</div>
      )}
    </div>
  );

  const actions = (
    <div className="actions">
      <button type="button" onClick={recenter}>
        Center
      </button>
      <button type="button" onClick={clearSelection} disabled={!selected}>
        Clear
      </button>
    </div>
  );

  return (
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'}`}>
      <header className="topbar">
        <h1>Gardener of Giants</h1>
        {switcher}
      </header>
      <main className="stage">
        <HexBoard
          ref={boardRef}
          board={board}
          hexSize={hexSize}
          selected={selected}
          onTap={onTap}
          onLongPress={onLongPress}
          scene={EMPTY}
        />
        <ViewButton />
      </main>
      {isDesktop ? (
        <aside className="sidepanel">
          <section>
            <h2>Squad</h2>
            <p className="muted">No heroes yet.</p>
          </section>
          <section>
            <h2>Hex</h2>
            {hexInfo}
            {actions}
          </section>
          <section className="log">
            <h2>Log</h2>
            {log.length === 0 ? (
              <p className="muted">Nothing yet.</p>
            ) : (
              <ol>
                {log.map((line) => (
                  <li key={line.id}>{line.text}</li>
                ))}
              </ol>
            )}
          </section>
          <p className="keys muted">Drag or scroll to move the board. Right click for details. Arrow keys scroll, Escape clears.</p>
        </aside>
      ) : (
        <footer className="bottombar">
          {hexInfo}
          {actions}
        </footer>
      )}
    </div>
  );
}
