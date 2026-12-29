import { ECON } from './data';
import { depthDef, depthOf, isOverrun, layerWaits } from './depths';
import { giantAt, isCleared, isHungry, isWorn, nameOf, rest, skillsFor, type Econ } from './economy';
import { EVENTS, rankOf, type EventKind, type LogEntry } from './events';
import { comer, visitorDef } from './people';
import { worldOf, type Place } from './world';

// What the player has not been told yet. Whatever happens is put in Econ.unread by note(), and the screen shows it one at a
// time, the most serious first. Inside a place it waits, since the screen only asks for it once the result card is closed.

export interface News {
  kind: EventKind;
  where: 'stop' | 'banner';
  title: string;
  /** What a stop card says under its title. */
  lines: string[];
  place?: Place;
  who?: string;
  /** The lines of the log it tells, by index. The same thing twice is told once. */
  told: number[];
}

const placeOf = (s: Econ, e: LogEntry): Place | undefined => (e.place === undefined ? undefined : worldOf(s.seed).places[e.place]);
const personIn = (s: Econ, e: LogEntry) => s.people.find((x) => x.id === e.who);

/** Whether there is still something to tell. What was settled in the meantime is only in the Journal. */
function stands(s: Econ, e: LogEntry): boolean {
  const p = placeOf(s, e);
  switch (e.kind) {
    case 'overrun': return isOverrun(s, p!);
    case 'hungry': return isHungry(s);
    case 'worn': return isWorn(s);
    case 'infested': return isCleared(s, p!) && depthOf(s, p!).infested >= ECON.depth.warnAt;
    case 'layer': return layerWaits(s, p!);
    case 'visitor': return s.visitor?.id === e.who;
    case 'skill': return !!personIn(s, e) && skillsFor(personIn(s, e)!).length > 0;
    case 'joined': return !!personIn(s, e);
    default: return true;
  }
}

/** A few words for it. The log has the whole of it. */
function titleFor(s: Econ, e: LogEntry): string {
  const p = placeOf(s, e);
  const name = p ? nameOf(s, p) : '';
  switch (e.kind) {
    case 'overrun': return `${name} overrun`;
    case 'left': return `${comer(s.seed, e.who!).name} left camp`;
    case 'giant': return 'A giant cleared';
    case 'hungry': return 'The food ran out';
    case 'infested': return `Creatures build up in the ${name.toLowerCase()}`;
    case 'worn': return 'The tools are worn';
    case 'layer': return `${depthDef(p!)!.ways[depthOf(s, p!).found - 2]} found`;
    case 'visitor': return `${visitorDef(e.who!).title} came to trade`;
    case 'skill': return `${personIn(s, e)!.name} can learn a skill`;
    case 'explored': return `${name} explored to the end`;
    default: return e.text.replace(/\.$/, '');
  }
}

function linesFor(s: Econ, e: LogEntry): string[] {
  const p = placeOf(s, e);
  if (e.kind === 'giant') return [`It was a ${giantAt(s, p!)!.name}.`, ...(p!.beyond !== undefined ? ['The way through is open.'] : [])];
  if (e.kind === 'left') return ['There was no food. If it stays that way, others may leave too.'];
  // The title says the first sentence already.
  if (e.kind === 'overrun') return [e.text.replace(/^[^.]*\. /, '')];
  return [];
}

/** What to tell the player next, or null. */
export function nextNews(s: Econ): News | null {
  const waiting = s.unread.filter((i) => s.log[i]?.kind && stands(s, s.log[i]));
  if (!waiting.length) return null;
  const e = s.log[waiting.reduce((a, b) => (rankOf(s.log[b].kind!) < rankOf(s.log[a].kind!) ? b : a))];
  const told = waiting.filter((i) => s.log[i].kind === e.kind && s.log[i].text === e.text);
  const kind = e.kind!;
  return { kind, where: EVENTS[kind] as News['where'], title: `${titleFor(s, e)}${told.length > 1 ? ` (${told.length}x)` : ''}`, lines: linesFor(s, e), place: placeOf(s, e), who: e.who, told };
}

/** The player has seen it. */
export const tellNews = (s: Econ, news: News): Econ => ({ ...s, unread: s.unread.filter((i) => !news.told.includes(i)) });

/** Waits up to this many days, and stops at the end of one with something that stops the game. `left`: the days not waited yet. */
export function waitDays(s: Econ, days: number): { s: Econ; left: number } {
  let left = days;
  for (; left > 0 && nextNews(s)?.where !== 'stop'; left--) s = rest(s, 1);
  return { s, left };
}

/**
 * What a result card says in words: only who the visit cost, from the log since the squad went in. The card's title and
 * lists show the rest of the visit. `own`: the squad went by itself, and the card has everyone's health, the fallen too.
 */
export const resultLines = (s: Econ, from: number, own: boolean): string[] =>
  s.log.slice(from).filter((e) => e.kind === 'lost' || (e.kind === 'fell' && !own)).map((e) => e.text);
