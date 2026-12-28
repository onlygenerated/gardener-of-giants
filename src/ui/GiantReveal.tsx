import { useMemo, useState } from 'react';
import type { DungeonArt } from '../art/terrain';
import type { Corpse } from '../corpse/mossback';
import { HEART } from '../econ/inside';
import type { Person } from '../econ/people';
import { board as boardTheme } from '../theme';
import { Face } from './EconPeople';
import { HexBoard, type CanvasLayers } from './HexBoard';

// The end of a giant: the squad says a few lines by the heart, then the view draws slowly back until the whole of it
// shows, with its name. A tap goes on at every step.

export const ZOOM_MS = 4000;

interface Props {
  /** The giant's name. */
  name: string;
  map: Corpse;
  seed: number;
  isDesktop: boolean;
  lines: { who: Person; text: string }[];
  /** One more line under the name at the end. */
  after?: string;
  onDone(): void;
}

export function GiantReveal({ name, map, seed, isDesktop, lines, after, onDone }: Props) {
  const [step, setStep] = useState<'talk' | 'zoom' | 'done'>('talk');
  const heart = map.chambers.find((ch) => ch.id === HEART)!.at!;
  const scene = useMemo((): CanvasLayers => {
    const art: DungeonArt = { site: 'mossback', floorBoard: map.board, seed, entry: map.mouth, end: heart };
    return { art, explored: map.outline, vision: map.outline, deepFog: 1, units: [] };
  }, [map, seed, heart]);
  const next = () => (step === 'talk' ? setStep('zoom') : step === 'zoom' && setStep('done'));
  return (
    <div className="reveal" role="dialog" aria-label={step === 'talk' ? 'The heart is down' : name} onClick={next}>
      <HexBoard
        board={map.board}
        hexSize={isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone}
        selected={null}
        onTap={() => {}}
        onLongPress={() => {}}
        noHover
        scene={scene}
        reveal={{ hexes: map.outline!, from: heart, step: step === 'talk' ? 'wait' : step, ms: ZOOM_MS, clear: { top: 96, bottom: 96 }, onDone: () => setStep('done') }}
      />
      {step === 'talk' && (
        <div className="reveal-talk">
          <div className="story-lines econ-story">
            {lines.map(({ who, text }) => (
              <div key={text} className="story-line">
                <Face who={who} size={34} />
                <div>
                  <span className="story-who">{who.name}</span>
                  <p>{text}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="cs-buttons">
            <button type="button" className="cs-amber">
              Look back
            </button>
          </div>
        </div>
      )}
      {step === 'done' && (
        <>
          <div className="reveal-name">
            <h2>{name}</h2>
            {after && <p>{after}</p>}
          </div>
          <div className="reveal-foot cs-buttons">
            <button type="button" className="cs-amber" onClick={onDone}>
              Back inside
            </button>
          </div>
        </>
      )}
    </div>
  );
}
