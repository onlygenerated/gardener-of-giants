// Where each thing that happens in the game is told. Every line of the log has a kind, and every kind has one place here:
// a new kind does not compile without one, and tests/econNews.test.ts fails. Everything is in the Journal, by day, too.
//
// stop: pauses the game with a card of its own, for what changes the player's plans.
// banner: a picture and a few words at the top of the screen, for what can wait. A tap opens it.
// result: said by the result card of the visit it is part of, and nowhere else.
// journal: only in the Journal. For what the player just did, which the screen shows already, and for small steps.

export type Where = 'stop' | 'banner' | 'result' | 'journal';

/** The most serious first, which is the order they are shown in when several wait. */
export const EVENTS = {
  overrun: 'stop',
  left: 'stop',
  hungry: 'banner',
  infested: 'banner',
  worn: 'banner',
  layer: 'banner',
  visitor: 'banner',
  skill: 'banner',
  joined: 'banner',
  explored: 'banner',
  made: 'banner',
  // The reveal of the whole giant is its stop card (reveal.ts), shown inside, when the heart falls.
  giant: 'result',
  lost: 'result',
  fell: 'result',
  cleared: 'result',
  wonBack: 'result',
  carried: 'result',
  walkedOut: 'result',
  trained: 'journal',
  learned: 'journal',
  built: 'journal',
  outpost: 'journal',
  madeByHand: 'journal',
  fixed: 'journal',
  traded: 'journal',
  bedTaken: 'journal',
  honed: 'journal',
} as const satisfies Record<string, Where>;

export type EventKind = keyof typeof EVENTS;

const ORDER = Object.keys(EVENTS) as EventKind[];
/** Lower is more serious. */
export const rankOf = (kind: EventKind) => ORDER.indexOf(kind);

export interface LogEntry {
  day: number;
  text: string;
  /** None in games saved before events had kinds. Those lines are only in the Journal. */
  kind?: EventKind;
  /** The place it is about, by id, and the person or visitor. */
  place?: number;
  who?: string;
}
