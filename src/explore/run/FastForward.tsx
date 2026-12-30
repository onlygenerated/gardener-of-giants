import { useState } from 'react';

/** In the menu: plays the game on to the giant. The first tap only asks, because the days in between are gone. */
export function FastForward({ block, onGo }: { block: string | null; onGo(): void }) {
  const [sure, setSure] = useState(false);
  return (
    <>
      <button
        type="button"
        className="menu-item"
        disabled={!!block}
        onClick={(e) => {
          if (sure) return onGo();
          e.stopPropagation();
          setSure(true);
        }}
      >
        {sure ? 'You cannot come back to today. Go on?' : 'Fast-forward to the giant'}
      </button>
      <p className="cs-soft">{block ?? 'Plays this game on by itself until the living giant shows on the map you have explored.'}</p>
    </>
  );
}
