import { useEffect, useRef, type ReactNode } from 'react';
import type { Econ } from '../econ/economy';
import type { EventKind, LogEntry } from '../econ/events';
import type { News } from '../econ/news';
import { visitorDef } from '../econ/people';
import { Sheet, type CampView } from './EconCamp';
import { JournalTabs } from './EconHeroes';
import { Glyph, type GlyphId } from './EconIcons';
import { Face } from './EconPeople';

// How the game tells what happened: a stop card, a banner, or only the Journal. Which one each event gets is in src/econ/events.ts.

/** How long a banner stays. What is still unsettled after it stays under Needs you at camp. */
const BANNER_MS = 6000;

const PICTURE: Record<EventKind, GlyphId> = {
  overrun: 'claws', left: 'person', giant: 'giant', hungry: 'food', infested: 'claws', worn: 'tools', layer: 'lantern', visitor: 'swap', skill: 'star', joined: 'person', explored: 'eye', made: 'anvil',
  lost: 'person', fell: 'person', cleared: 'check', wonBack: 'check', carried: 'pack', walkedOut: 'pack',
  trained: 'person', learned: 'star', built: 'tools', outpost: 'tabCamp', madeByHand: 'anvil', fixed: 'tools', traded: 'swap', bedTaken: 'bed', honed: 'whetstone',
};

/** Someone's own face where the news is about them, and else what it is about. */
function Picture({ s, kind, who, size }: { s: Econ; kind: EventKind; who?: string; size: number }) {
  const face = kind === 'visitor' && who ? visitorDef(who) : kind === 'skill' || kind === 'joined' ? s.people.find((x) => x.id === who) : undefined;
  return face ? <Face who={face} size={size + 8} /> : <Glyph id={PICTURE[kind]} size={size} />;
}

/** A few words at the top of the screen. A tap opens what they are about, and after a while they go by themselves. */
export function NewsBanner({ s, news, held, atCamp, onOpen, onDone }: { s: Econ; news: News; held: boolean; atCamp: boolean; onOpen(): void; onDone(): void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (held) return;
    const id = window.setTimeout(() => done.current(), BANNER_MS);
    return () => window.clearTimeout(id);
  }, [held]);
  return (
    <div className={`news-banner${atCamp ? ' is-camp' : ''}`} role="status">
      <button type="button" onClick={onOpen}>
        <Picture s={s} kind={news.kind} who={news.who} size={22} />
        <span>{news.title}</span>
        <Glyph id="next" className="is-soft" />
      </button>
    </div>
  );
}

/** Pauses the game for one event. Closed by its buttons only, so a stray tap does not lose it. */
export const StopCard = ({ news, go, onGo, onClose }: { news: News; go: string; onGo(): void; onClose(): void }) => (
  <Sheet title={news.title} glyph={PICTURE[news.kind]} onClose={() => {}}>
    {news.lines.map((text) => (
      <p key={text} className="cs-words">
        {text}
      </p>
    ))}
    <div className="cs-buttons">
      <button type="button" onClick={onClose}>
        Carry on
      </button>
      <button type="button" className="cs-amber" onClick={onGo}>
        {go}
      </button>
    </div>
  </Sheet>
);

/** Everything that has happened, the last day first and each day from its start. */
export function DaysScreen({ s, onView }: { s: Econ; onView(v: CampView): void }): ReactNode {
  const days = new Map<number, LogEntry[]>();
  for (const e of s.log) days.set(e.day, [...(days.get(e.day) ?? []), e]);
  return (
    <>
      <JournalTabs on="days" onView={onView} />
      {!days.size && <p className="cs-soft">Nothing has happened yet.</p>}
      {[...days].reverse().map(([day, all]) => (
        <section key={day} className="news-day">
          <h3>Day {day}</h3>
          {all.map((e, i) => (
            <p key={i}>
              <Glyph id={e.kind ? PICTURE[e.kind] : 'tabJournal'} size={18} />
              <span>{e.text}</span>
            </p>
          ))}
        </section>
      ))}
    </>
  );
}
