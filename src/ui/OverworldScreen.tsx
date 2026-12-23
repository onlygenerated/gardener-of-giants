import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { UNIT_KINDS } from '../fight/rules';
import { hexEquals, type Hex } from '../hex/hex';
import { OVERWORLD, WORLD, type Place } from '../overworld/map';
import { canEnterHill, findPath, placeAt, returnToCamp, squadOrder, stepTo, type OverworldState } from '../overworld/world';
import { hasSeen, linesFor, markSeen, type Line, type StoryState } from '../story/story';
import { useKept, usePaused } from '../notes/scene';
import { board as boardTheme } from '../theme';
import { MapShell, RoundButton, type Hint } from './MapShell';
import { HexBoard, type CanvasLayers, type HexBoardHandle } from './HexBoard';
import type { PlaceView } from './canvas/views';
import type { Homecoming } from './CampScreen';
import { Lines } from './Stats';
import { StoryCard } from './StoryCard';

// The overland (milestone 5, reworked in milestone 19): a small hex map round camp. Tap a hex and the squad, one
// token, walks there by the shortest path. Nothing on the map fights. The hexes with something to do are marked:
// Camp heals the party. The garden and the Mossback each have an entrance.
type Phase = 'map' | 'hill' | 'garden' | 'report';

const START_HINT = 'Tap a hex to walk there. The marked hexes are places to visit.';
const HOOK_HINT = 'The garden is wilting. Tap the marked garden to investigate.';

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  /** The overland, kept by the app so where the squad stands outlasts a visit to camp. */
  world: OverworldState;
  setWorld(w: OverworldState): void;
  /** The squad is home: the survivors, healed, and a line for camp to show. */
  onHome(world: OverworldState, note: string): void;
  /** The squad goes into the Mossback. */
  onEnter(): void;
  /** The squad has been inside the Mossback before, so it can go back in without the Brewer. */
  beenInside: boolean;
  /** The first hint line. */
  note?: string;
  /** What the squad brought out of the Mossback, shown until it is closed. */
  report?: Homecoming | null;
  onReportRead?(): void;
  /** Story moments on the hill and the state of the home garden. */
  story: StoryState;
  farmReady: boolean;
  /** A story moment was shown on the map. */
  onStory(next: StoryState): void;
  onGarden(): void;
}

export function OverworldScreen({ isDesktop, switcher, world, setWorld, onHome, onEnter, beenInside, note, report, onReportRead, story, farmReady, onStory, onGarden }: Props) {
  const [phase, setPhase] = useKept<Phase>('over.phase', report ? 'report' : 'map');
  const [queue, setQueue] = useState<Hex[]>([]);
  const [hint, setHintNow] = useKept<Hint>('over.hint', () => ({ text: note || (farmReady ? START_HINT : HOOK_HINT), n: 0 }));
  const setHint = useCallback((text: string) => setHintNow((h) => ({ text, n: h.n + 1 })), []);
  /** When the squad last took a step: steps keep a steady beat, also when a tap mid-walk changes course. */
  const lastStep = useRef(0);
  /** What the heroes say on the hill card, fixed when the card opens. */
  const [hillLines, setHillLines] = useKept<Line[]>('over.lines', []);
  const boardRef = useRef<HexBoardHandle>(null);
  const hexSize = isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone;
  const squadKinds = useMemo(() => world.squad.map((m) => m.kind), [world.squad]);
  const party = useMemo(() => squadOrder(world), [world]);
  const walking = queue.length > 0;

  /** The hill card: the first time the squad could go in the heroes talk; before the Brewer joins they say why they wait. */
  const openHill = useCallback(() => {
    if (canEnterHill(world, beenInside)) {
      if (!hasSeen(story, 'warm')) {
        setHillLines(linesFor('warm', squadKinds));
        onStory(markSeen(story, 'warm'));
      } else setHillLines([]);
    } else setHillLines(linesFor('hillWait', squadKinds));
    setPhase('hill');
  }, [world, beenInside, story, squadKinds, onStory]);

  const placeHint = (place: Place) =>
    place.id === 'garden' && farmReady ? 'Restored garden. Fresh moss grows here each trip home.' : `${place.name}. ${place.note}`;

  /** What happens on reaching a place, at the end of a walk or on tapping the hex the squad stands on. */
  const arrive = (h: Hex, moved: OverworldState) => {
    const place = placeAt(h);
    if (place?.id === 'camp') onHome(returnToCamp(moved), 'The squad walked home. Everyone rests and heals.');
    else if (place?.id === 'mossback') openHill();
    else if (place?.id === 'garden' && !farmReady) setPhase('garden');
    else if (place) setHint(placeHint(place));
    else setHint('');
  };

  const paused = usePaused();
  // ---- walking: one step at a time along the queued path ----
  useEffect(() => {
    if (phase !== 'map' || !queue.length || paused) return;
    const wait = Math.max(0, lastStep.current + OVERWORLD.stepMs - performance.now());
    const id = window.setTimeout(() => {
      lastStep.current = performance.now();
      const next = queue[0];
      const moved = stepTo(world, next);
      setWorld(moved);
      const rest = queue.slice(1);
      setQueue(rest);
      // Offer entry on the first pass, even when the route continues to the hill.
      const garden = placeAt(next)?.id === 'garden' && !farmReady;
      if (!rest.length || garden) {
        setQueue([]);
        arrive(next, moved);
      }
    }, wait);
    return () => window.clearTimeout(id);
  }, [phase, queue, world, setWorld, farmReady, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  const onTap = (h: Hex) => {
    if (phase !== 'map') return;
    if (hexEquals(h, world.at)) {
      setQueue([]);
      arrive(h, world);
      return;
    }
    const path = findPath(world.at, h);
    if (!path) {
      setQueue([]);
      const cell = cellAt(WORLD.board, h);
      setHint(cell ? `${TERRAIN[cell.terrain].name}. No way through.` : START_HINT);
      return;
    }
    const place = placeAt(h);
    setHint(place ? `Walking to ${place.id === 'camp' ? 'camp' : place.name.replace(/^The /, 'the ').replace(/^Your /, 'your ')}.` : '');
    setQueue(path);
  };

  const onLongPress = (h: Hex) => {
    const cell = cellAt(WORLD.board, h);
    if (!cell) return;
    const place = placeAt(h);
    setHint(place ? placeHint(place) : `${TERRAIN[cell.terrain].name}. ${TERRAIN[cell.terrain].note}`);
  };

  // ---- the map ----
  const health = party.map((k) => {
    const m = world.squad.find((x) => x.kind === k);
    return m ? m.hp / m.maxHp : 1;
  });
  const places = useMemo(
    () => WORLD.places.map((p): PlaceView => {
      const farm = p.id === 'garden' && farmReady;
      return { hex: p.hex, sprite: farm ? 'bloom' : p.sprite, label: farm ? 'Farm' : p.label, calling: p.id === 'garden' && !farmReady };
    }),
    [farmReady],
  );
  // The squad is one token with every hero's glyph and a thin health bar each.
  const scene: CanvasLayers = {
    units: party.length
      ? [{ id: 'squad', kind: party[0], side: 'hero', name: party.map((k) => UNIT_KINDS[k].name).join(', '), hex: world.at, hp: 1, maxHp: 1, alive: true, party, bars: health }]
      : [],
    slide: { ms: OVERWORLD.stepMs + OVERWORLD.slideOverlapMs, ease: 'linear' },
    places,
    path: queue.length ? [world.at, ...queue] : [],
    pathEnd: false,
  };
  const onCamp = hexEquals(world.at, WORLD.camp);

  // ---- layout: the map fills the screen, the buttons float over it (UI cleanup, Dec 17) ----
  const dock = (
    <>
      {walking && <RoundButton icon="stop" label="Stop walking" onClick={() => setQueue([])} />}
      {!walking && phase === 'map' && <RoundButton icon="home" label={onCamp ? 'Camp' : 'Go home to camp'} onClick={() => onTap(WORLD.camp)} />}
    </>
  );
  const here = placeAt(world.at);
  const menu = (
    <>
      {switcher}
      <p className="muted menu-help">
        {isDesktop ? 'Click' : 'Tap'} a hex to walk there. Drag to look around, {isDesktop ? 'right click' : 'long press'} for details. The marked hexes are places: {isDesktop ? 'click' : 'tap'} the one the squad stands on to use it.
      </p>
    </>
  );

  const cards = (
    <>
      {phase === 'report' && report && (
        <div className="fight-end" role="dialog" aria-label="Out of the Mossback">
          <h2>Out of the Mossback</h2>
          <p>{report.text}</p>
          {report.added.length > 0 && <Lines title="Added to the stockpile" lines={report.added} />}
          <div className="setup-go">
            <button type="button" className="act-go" onClick={() => (setPhase('map'), onReportRead?.())}>Go on</button>
          </div>
        </div>
      )}
      {phase === 'garden' && (
        <div className="fight-end" role="dialog" aria-label="The wilting garden">
          <h2>The wilting garden</h2>
          <p>Something has torn up the beds. Follow the tracks to the spring and clear the three creatures feeding here.</p>
          <div className="setup-go">
            <button type="button" onClick={() => setPhase('map')}>Step back</button>
            <button type="button" className="act-go" onClick={onGarden}>Enter garden</button>
          </div>
        </div>
      )}
      {phase === 'hill' && (
        <StoryCard title={canEnterHill(world, beenInside) && hillLines.length ? 'Warm ground' : 'The Mossback'} lines={hillLines}>
          {canEnterHill(world, beenInside) ? (
            <>
              <p>{hillLines.length ? 'Go in?' : 'The ground is warm and slowly rises and falls, like breathing. Go in?'}</p>
              <div className="setup-go">
                <button type="button" onClick={() => setPhase('map')}>
                  Not yet
                </button>
                <button type="button" className="act-go" onClick={onEnter}>
                  Enter
                </button>
              </div>
            </>
          ) : (
            <>
              <p>{hillLines.length ? 'You are not ready to go in.' : 'The ground is warm and the moss moves when you are not looking. You are not ready to go in. Someone who knows plants should see this first.'}</p>
              <div className="setup-go">
                <button type="button" className="act-go" onClick={() => setPhase('map')}>
                  Step back
                </button>
              </div>
            </>
          )}
        </StoryCard>
      )}
    </>
  );

  return (
    <MapShell className="overland" title={here ? here.name : 'The overland'} menu={menu} hint={hint} dock={dock}>
      <HexBoard ref={boardRef} board={WORLD.board} hexSize={hexSize} selected={null} onTap={onTap} onLongPress={onLongPress} describe={(h) => placeAt(h)?.name ?? TERRAIN[cellAt(WORLD.board, h)!.terrain].name} scene={scene} noHover={phase !== 'map'} follow={{ hex: world.at, ms: OVERWORLD.stepMs + OVERWORLD.slideOverlapMs, ease: 'linear' }} />
      {cards}
    </MapShell>
  );
}
