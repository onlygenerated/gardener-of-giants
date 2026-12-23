import { UNIT_KINDS } from '../fight/rules';
import { ENTRY_KINDS, FIELD_NOTES, type StoryState } from '../story/story';
import { Glyph } from './EconIcons';
import { HeroIcon } from './HeroIcon';

// The field journal (milestone 11): a bestiary in its simplest form. Each creature gets an entry the first time
// the squad sees it: a sketch slot, a name and two notes. Creatures not seen yet show an empty page.

export function Journal({ story, onClose }: { story: StoryState; onClose(): void }) {
  const seen = ENTRY_KINDS.filter((k) => story.bestiary.includes(k));
  return (
    <div className="journal-backdrop" role="dialog" aria-label="Field journal" onClick={onClose}>
      <div className="journal" onClick={(e) => e.stopPropagation()}>
        <header className="journal-head">
          <h2>Field journal</h2>
          <span className="journal-count">
            {seen.length} of {ENTRY_KINDS.length} creatures seen
          </span>
        </header>
        <ul className="journal-list">
          {ENTRY_KINDS.map((k) => {
            const known = story.bestiary.includes(k);
            const info = UNIT_KINDS[k];
            const field = FIELD_NOTES[k];
            return known ? (
              <li key={k} className="journal-entry">
                <div className="journal-sketch">
                  <HeroIcon kind={k} />
                </div>
                <div className="journal-text">
                  <h3>
                    {info.name}
                  </h3>
                  <p className="st-line journal-hp">
                    <Glyph id="heart" className="is-bad" /> <b>{info.hp}</b> health
                  </p>
                  <p className="journal-where">{field.where}</p>
                  <p>{field.note}</p>
                  <p className="journal-tactic">{info.note}</p>
                </div>
              </li>
            ) : (
              <li key={k} className="journal-entry is-blank">
                <div className="journal-sketch">
                  <span aria-hidden="true">?</span>
                </div>
                <div className="journal-text">
                  <h3>Not seen yet</h3>
                  <p className="journal-where">The page is empty.</p>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="setup-go">
          <button type="button" className="act-go" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
