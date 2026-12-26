// Line icons for the round buttons over the map: 24 by 24, drawn in ink with the current text color.

export type IconId = 'wait' | 'aimed' | 'mark' | 'bomb' | 'shot' | 'flask' | 'swap' | 'reach' | 'bag' | 'stop' | 'out' | 'menu' | 'leaf' | 'home' | 'close' | 'burr' | 'bigBurr' | 'torch';

const PATHS: Record<IconId, string> = {
  // An hourglass.
  wait: 'M7 3h10 M7 21h10 M8 3c0 5 8 6 8 9s-8 4-8 9 M16 3c0 5-8 6-8 9s8 4 8 9',
  // A target: two rings and a dot.
  aimed: 'M12 3a9 9 0 1 0 0.01 0 M12 8a4 4 0 1 0 0.01 0 M12 11.5v1',
  // Crosshairs: a ring and four ticks.
  mark: 'M12 5.5a6.5 6.5 0 1 0 0.01 0 M12 2v6 M12 16v6 M2 12h6 M16 12h6',
  // A round bomb with a fuse.
  bomb: 'M10.5 8a6.5 6.5 0 1 0 0.01 0 M15 9.5l2.5-2.5 M17.5 7c1-1 2.5-1 3.5-3',
  // An arrow in flight.
  shot: 'M4 20L19 5 M19 5h-5 M19 5v5 M4 20l2-5 M4 20l5-2',
  // A round-bottomed flask.
  flask: 'M9.5 3h5 M10.5 3v6L5.5 18a2 2 0 0 0 1.8 3h9.4a2 2 0 0 0 1.8-3L13.5 9V3 M7.5 15h9',
  // Two arrows passing each other.
  swap: 'M4 8h15 M15 4l4 4-4 4 M20 16H5 M9 12l-4 4 4 4',
  // A spear: a long shaft with a leaf-shaped point.
  reach: 'M4 20L15.5 8.5 M15.5 8.5l1-4.5 4-1-1 4z',
  // A drawstring bag.
  bag: 'M8 7h8 M9 4h6l-1 3h-4z M8 7c-3 3-4 6-4 9a5 5 0 0 0 5 5h6a5 5 0 0 0 5-5c0-3-1-6-4-9',
  stop: 'M7 7h10v10H7z',
  // A doorway with an arrow walking out of it.
  out: 'M14 4H6v16h8 M10 12h11 M17 8l4 4-4 4',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  // A leaf with its midrib.
  leaf: 'M5 19C5 10 10 5 20 4c-1 10-6 15-15 15z M5 19l8-8',
  home: 'M4 11l8-7 8 7 M6 9.5V20h12V9.5 M10 20v-6h4v6',
  close: 'M6 6l12 12 M18 6L6 18',
  // A burr: a small round body and its hooks.
  burr: 'M12 8.5a3.5 3.5 0 1 0 0.01 0 M12 3v5.5 M12 15.5V21 M3 12h5.5 M15.5 12H21 M5.6 5.6l3.9 3.9 M14.5 14.5l3.9 3.9 M18.4 5.6l-3.9 3.9 M9.5 14.5l-3.9 3.9',
  // The same with a second ring of hooks.
  bigBurr: 'M12 9a3 3 0 1 0 0.01 0 M12 2v7 M12 15v7 M2 12h7 M15 12h7 M5 5l4.900 4.900 M14.100 14.100L19 19 M19 5l-4.900 4.900 M9.900 14.100L5 19 M12 5.500a6.500 6.500 0 0 1 6.500 6.500 M12 18.500A6.500 6.500 0 0 1 5.500 12',
  // A flame.
  torch: 'M12 21c-4 0-6-2.6-6-5.8 0-4 3.7-5.7 3.9-10.2 2.8 1.6 4.1 4 4.1 6.3 1-.7 1.6-1.9 1.7-3.3 1.6 1.9 2.3 4.2 2.3 7.2 0 3.3-2 5.8-6 5.800z',
};

export function Icon({ id, size = 26 }: { id: IconId; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[id]} />
    </svg>
  );
}
