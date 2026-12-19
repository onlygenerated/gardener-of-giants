import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import { hexEquals, type Hex } from '../hex/hex';
import { OVERWORLD, WORLD, type PlaceId } from '../overworld/map';
import { canEnterHill, findPath, placeAt, returnToCamp, squadOrder, stepTo, type OverworldState } from '../overworld/world';
import { hasSeen, hookPending, linesFor, markSeen, type Line, type StoryState } from '../story/story';
import { board as boardTheme } from '../theme';
import { MapShell, RoundButton, type Hint } from './MapShell';
import { HexBoard, type CanvasLayers, type HexBoardHandle } from './HexBoard';
import type { PlaceView } from './canvas/views';
import { StoryCard } from './StoryCard';

// The overland (milestone 5, reworked in milestone 19): a small hex map round camp. Tap a hex and the squad, one
// token, walks there by the shortest path. Nothing on the map fights. The hexes with something to do are marked:
// walking onto camp goes home, the Mossback asks to enter, and the first walk to the wilting garden plays the scene
// where the Brewer joins (a stand-in until milestone 20 makes the garden a place to explore).

type Phase = 'map' | 'hill' | 'hook';

const START_HINT = 'Tap a hex to walk there. The marked hexes are places to visit.';
const HOOK_HINT = 'Your garden has looked wrong all week. Walk over and see what is wrong with it.';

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
  /** The first hint line, such as what the squad brought out of the Mossback. */
  note?: string;
  /** The story so far, and who is on the roster, which decide whether the garden scene is due. */
  story: StoryState;
  roster: KindId[];
  /** A story moment was shown on the map. */
  onStory(next: StoryState): void;
  /** The scene at the wilting garden is over: the Brewer joins the squad and the roster. Saved. */
  onJoinBrewer(): void;
}

export function OverworldScreen({ isDesktop, switcher, world, setWorld, onHome, onEnter, beenInside, note, story, roster, onStory, onJoinBrewer }: Props) {
  const hookDue = hookPending(story, roster);
  const [phase, setPhase] = useState<Phase>('map');
  const [queue, setQueue] = useState<Hex[]>([]);
  const [hint, setHintNow] = useState<Hint>(() => ({ text: note || (hookDue ? HOOK_HINT : START_HINT), n: 0 }));
  const setHint = useCallback((text: string) => setHintNow((h) => ({ text, n: h.n + 1 })), []);
  /** When the squad last took a step: steps keep a steady beat, also when a tap mid-walk changes course. */
  const lastStep = useRef(0);
  /** What the heroes say on the hill card, fixed when the card opens. */
  const [hillLines, setHillLines] = useState<Line[]>([]);
  /** The Brewer joined on this walk, so the walk home says so. */
  const joined = useRef(false);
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

  const homeLine = () =>
    joined.current
      ? "The squad walked home with the Brewer. Everyone rests and heals. Choose who goes out and who leads, and pack the Brewer's flasks."
      : 'The squad walked home. Everyone rests and heals.';

  /** What happens on reaching a place, at the end of a walk or on tapping the hex the squad stands on. */
  const arrive = (h: Hex, moved: OverworldState) => {
    const place = placeAt(h);
    if (place?.id === 'camp') onHome(returnToCamp(moved), homeLine());
    else if (place?.id === 'mossback') openHill();
    else if (place?.id === 'garden' && hookDue) setPhase('hook');
    else if (place) setHint(`${place.name}. ${place.note}`);
    else setHint('');
  };

  // ---- walking: one step at a time along the queued path ----
  useEffect(() => {
    if (phase !== 'map' || !queue.length) return;
    const wait = Math.max(0, lastStep.current + OVERWORLD.stepMs - performance.now());
    const id = window.setTimeout(() => {
      lastStep.current = performance.now();
      const next = queue[0];
      const moved = stepTo(world, next);
      setWorld(moved);
      const rest = queue.slice(1);
      setQueue(rest);
      // The wilting garden stops the squad when the scene there is due, even when it only passes over it.
      const garden = placeAt(next)?.id === 'garden' && hookDue;
      if (!rest.length || garden) {
        setQueue([]);
        arrive(next, moved);
      }
    }, wait);
    return () => window.clearTimeout(id);
  }, [phase, queue, world, setWorld, hookDue]); // eslint-disable-line react-hooks/exhaustive-deps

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
    setHint(place ? `${place.name}. ${place.note}` : `${TERRAIN[cell.terrain].name}. ${TERRAIN[cell.terrain].note}`);
  };

  const finishHook = () => {
    // The Brewer joins the squad and the roster, and the pair walks home together.
    joined.current = true;
    onJoinBrewer();
    setPhase('map');
    setHint('The Brewer joined the squad at level 1. Heading home.');
    setQueue(findPath(world.at, WORLD.camp) ?? []);
  };

  // ---- the map ----
  const calling: PlaceId[] = hookDue ? ['garden'] : [];
  const health = party.map((k) => {
    const m = world.squad.find((x) => x.kind === k);
    return m ? m.hp / m.maxHp : 1;
  });
  const callKey = calling.join(',');
  const places = useMemo(
    () => WORLD.places.map((p): PlaceView => ({ hex: p.hex, sprite: p.sprite, label: p.label, calling: calling.includes(p.id) })),
    [callKey], // eslint-disable-line react-hooks/exhaustive-deps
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
      {phase === 'hook' && (
        <StoryCard title="The wilting garden" lines={linesFor('hook', ['hunter', 'brewer'])}>
          <p className="story-join">The Brewer joins the squad at level 1.</p>
          <div className="setup-go">
            <button type="button" className="act-go" onClick={finishHook}>
              Go home together
            </button>
          </div>
        </StoryCard>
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
      <HexBoard ref={boardRef} board={WORLD.board} hexSize={hexSize} selected={null} onTap={onTap} onLongPress={onLongPress} scene={scene} noHover={phase !== 'map'} follow={{ hex: world.at, ms: OVERWORLD.stepMs + OVERWORLD.slideOverlapMs, ease: 'linear' }} />
      {cards}
    </MapShell>
  );
}
