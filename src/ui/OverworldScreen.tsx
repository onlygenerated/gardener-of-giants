import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import type { KindId } from '../fight/rules';
import { UNIT_KINDS } from '../fight/rules';
import { hexEquals, type Hex } from '../hex/hex';
import { OVERWORLD, WORLD, type PlaceId } from '../overworld/map';
import { canEnterHill, findPath, placeAt, returnToCamp, squadOrder, stepTo, type OverworldState } from '../overworld/world';
import { hasSeen, hookPending, linesFor, markSeen, type Line, type StoryState } from '../story/story';
import { board as boardTheme } from '../theme';
import { HeroIcon } from './HeroIcon';
import { HexBoard, type HexBoardHandle } from './HexBoard';
import { OverworldOverlay } from './OverworldOverlay';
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
  const [hint, setHint] = useState(note || (hookDue ? HOOK_HINT : START_HINT));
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
    else setHint(START_HINT);
  };

  // ---- walking: one step at a time along the queued path ----
  useEffect(() => {
    if (phase !== 'map' || !queue.length) return;
    const id = window.setTimeout(() => {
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
    }, OVERWORLD.stepMs);
    return () => window.clearTimeout(id);
  }, [phase, queue, world, setWorld, hookDue]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the squad in view as it walks.
  useEffect(() => {
    boardRef.current?.focus(world.at);
  }, [world.at, hexSize, phase]);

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
    setHint(place ? `Walking to ${place.id === 'camp' ? 'camp' : place.name.replace(/^The /, 'the ').replace(/^Your /, 'your ')}.` : 'Walking.');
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
  const overlay = <OverworldOverlay hexSize={hexSize} places={WORLD.places} calling={calling} at={world.at} party={party} path={queue} />;
  const onCamp = hexEquals(world.at, WORLD.camp);

  // ---- layout ----
  const squadList = (
    <ul className="squad">
      {world.squad.map((m) => (
        <li key={m.kind} className={`squad-row${m.kind === world.leader ? ' is-leader' : ''}`}>
          <HeroIcon kind={m.kind} />
          <span className="squad-name">
            {UNIT_KINDS[m.kind].name}
            {m.kind === world.leader && <span className="squad-tag"> leads</span>}
          </span>
          <span className="squad-hp" aria-label={`${m.hp} of ${m.maxHp} hit points`}>
            <span className="squad-hp-fill" style={{ width: `${(100 * m.hp) / m.maxHp}%` }} />
          </span>
          <span className="squad-hpn">
            {m.hp}/{m.maxHp}
          </span>
        </li>
      ))}
    </ul>
  );

  const hintLine = (
    <p className="fight-hint" aria-live="polite">
      {hint}
    </p>
  );
  const mapActions = (
    <div className="fight-actions">
      <button type="button" className="act" disabled={!walking} onClick={() => setQueue([])}>
        <span className="act-name">Stop</span>
      </button>
      <button type="button" className="act" disabled={walking || phase !== 'map'} onClick={() => onTap(WORLD.camp)}>
        <span className="act-name">{onCamp ? 'Camp' : 'Go home'}</span>
      </button>
      <button type="button" className="act" onClick={() => boardRef.current?.focus(world.at)}>
        <span className="act-name">Find squad</span>
      </button>
    </div>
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
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'} fight`}>
      <header className="topbar">
        <h1>Gardener of Giants</h1>
        {switcher}
      </header>
      <main className="stage">
        <HexBoard ref={boardRef} board={WORLD.board} hexSize={hexSize} selected={null} onTap={onTap} onLongPress={onLongPress} overlay={overlay} noHover={phase !== 'map'} />
        {cards}
      </main>
      {isDesktop ? (
        <aside className="sidepanel">
          <section>
            <h2>Squad</h2>
            {squadList}
          </section>
          <section>
            <h2>Walk</h2>
            {hintLine}
            {mapActions}
          </section>
          <p className="keys muted">Click a hex to walk there. Drag or scroll to look around, right click for details. The marked hexes are places: click the one the squad stands on to use it, to rest at camp or go into the Mossback.</p>
        </aside>
      ) : (
        <footer className="bottombar fight-bottom overworld-bottom">
          {squadList}
          {hintLine}
          {mapActions}
        </footer>
      )}
    </div>
  );
}
