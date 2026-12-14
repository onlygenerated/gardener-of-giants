import type { ReactNode } from 'react';
import { UNIT_KINDS } from '../fight/rules';
import type { Line } from '../story/story';
import { HeroIcon } from './HeroIcon';

/**
 * A story pause (milestone 11): what the heroes say, one speech after another, and the buttons that dismiss it.
 * The lines come from the heroes, never a narrator.
 */
export function StoryCard({ title, lines, children }: { title: string; lines: Line[]; children?: ReactNode }) {
  return (
    <div className="fight-end story-card story-scene" role="dialog" aria-label={title}>
      <h2>{title}</h2>
      <div className="story-lines">
        {lines.map((l, i) => (
          <div key={i} className="story-line">
            <HeroIcon kind={l.who} />
            <div>
              <span className="story-who">{UNIT_KINDS[l.who].name}</span>
              <p>{l.text}</p>
            </div>
          </div>
        ))}
      </div>
      {children}
    </div>
  );
}
