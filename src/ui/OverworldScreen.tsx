import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { KindId } from '../fight/rules';
import { UNIT_KINDS } from '../fight/rules';
import { MAP_SIZE, OVERWORLD, ROADS, WAYPOINTS, waypoint, type WaypointId } from '../overworld/map';
import { canEnterHill, returnToCamp, route, squadOrder, walkTo, type OverworldState } from '../overworld/world';
import { hasSeen, hookPending, linesFor, markSeen, type Line, type StoryState } from '../story/story';
import { colors } from '../theme';
import { Sprite } from './FightOverlay';
import { HeroIcon } from './HeroIcon';
import { StoryCard } from './StoryCard';

// The overland (milestone 19): a map of waypoints round camp. Tap a waypoint and the squad, one token, walks there
// along the roads. Nothing on the map fights. Walking onto camp goes home, the Mossback hill asks to enter, and the
// first walk to the wilting garden plays the scene where the Brewer joins (a stand-in until milestone 20 makes the
// garden a place to explore).

type Phase = 'map' | 'hill' | 'hook';

const START_HINT = 'Tap a place to walk there.';
const HOOK_HINT = 'Your garden has looked wrong all week. Walk over and see what is wrong with it.';

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  /** The overland, kept by the app so where the squad stands outlasts a reload of this screen. */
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
  const [queue, setQueue] = useState<WaypointId[]>([]);
  const [hint, setHint] = useState(note || (hookDue ? HOOK_HINT : START_HINT));
  /** What the heroes say on the hill card, fixed when the card opens. */
  const [hillLines, setHillLines] = useState<Line[]>([]);
  /** The Brewer joined on this walk, so the walk home says so. */
  const joined = useRef(false);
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

  /** What happens on reaching a waypoint, at the end of a walk or on tapping the one the squad stands on. */
  const arrive = (at: WaypointId, moved: OverworldState) => {
    if (at === 'camp') onHome(returnToCamp(moved), homeLine());
    else if (at === 'hill') openHill();
    else if (at === 'garden' && hookDue) setPhase('hook');
    else {
      const w = waypoint(at);
      setHint(`${w.name}. ${w.note}`);
    }
  };

  // ---- walking: one road at a time along the queued route ----
  useEffect(() => {
    if (phase !== 'map' || !queue.length) return;
    const id = window.setTimeout(() => {
      const next = queue[0];
      const moved = walkTo(world, next);
      setWorld(moved);
      const rest = queue.slice(1);
      setQueue(rest);
      // The wilting garden stops the squad when the scene there is due, even when it only passes by.
      if (!rest.length || (next === 'garden' && hookDue)) {
        setQueue([]);
        arrive(next, moved);
      }
    }, OVERWORLD.roadMs);
    return () => window.clearTimeout(id);
  }, [phase, queue, world, setWorld, hookDue]); // eslint-disable-line react-hooks/exhaustive-deps

  const onTap = (id: WaypointId) => {
    if (phase !== 'map') return;
    if (id === world.at) {
      setQueue([]);
      arrive(id, world);
      return;
    }
    const path = route(world.at, id);
    if (!path.length) return;
    setHint(`Walking to ${waypoint(id).called}.`);
    setQueue(path);
  };

  const finishHook = () => {
    // The Brewer joins the squad and the roster, and the pair walks home together.
    joined.current = true;
    onJoinBrewer();
    setPhase('map');
    setHint('The Brewer joined the squad at level 1. Heading home.');
    setQueue(route(world.at, 'camp'));
  };

  // ---- the map ----
  const here = waypoint(world.at);
  const target = queue.length ? queue[queue.length - 1] : null;
  const walkLine = [world.at, ...queue].map((id) => `${waypoint(id).x},${waypoint(id).y}`).join(' ');
  const r = 9;
  const map = (
    <svg className="waypoint-map" viewBox={`0 0 ${MAP_SIZE.w} ${MAP_SIZE.h}`} preserveAspectRatio="xMidYMid meet" role="group" aria-label="The land round camp">
      {ROADS.map(([a, b]) => {
        const p = waypoint(a);
        const q = waypoint(b);
        return <line key={`${a}-${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={colors.inkSoft} strokeWidth={1.4} strokeDasharray="1.5 2.5" strokeLinecap="round" />;
      })}
      {walking && <polyline points={walkLine} fill="none" stroke={colors.focus} strokeWidth={1.6} strokeDasharray="3 2" strokeLinecap="round" />}
      {WAYPOINTS.map((w) => (
        <g key={w.id} className="waypoint" data-waypoint={w.id} onClick={() => onTap(w.id)} role="button" aria-label={w.name}>
          <circle cx={w.x} cy={w.y} r={r + 5} fill="transparent" />
          <circle cx={w.x} cy={w.y} r={r} fill={w.id === 'garden' && hookDue ? colors.dangerSoft : colors.amberSoft} stroke={colors.ink} strokeWidth={0.8} />
          {target === w.id && <circle cx={w.x} cy={w.y} r={r + 2.5} fill="none" stroke={colors.focus} strokeWidth={1} strokeDasharray="2.5 1.5" />}
          <Sprite id={w.sprite} at={{ x: w.x, y: w.y }} scale={r * 0.62} color={colors.ink} />
          <text x={w.x} y={w.y + r + 6} className="waypoint-label" textAnchor="middle" fill={colors.ink}>
            {w.label}
          </text>
        </g>
      ))}
      {party.length > 0 && (
        <g className="waypoint-party" style={{ transform: `translate(${here.x + r * 0.9}px, ${here.y - r * 0.9}px)`, transition: `transform ${OVERWORLD.roadMs - 40}ms ease-in-out` }} pointerEvents="none">
          <circle r={5.5} fill={colors.heroToken} stroke={colors.ink} strokeWidth={0.7} />
          {party.map((k, i) => {
            const n = party.length;
            const scale = n === 1 ? 3.6 : n === 2 ? 2.6 : 2.1;
            const dx = (i - (n - 1) / 2) * (n === 2 ? 3.8 : 3.2);
            return <Sprite key={k} id={k} at={{ x: dx, y: 0 }} scale={scale} color={colors.ink} />;
          })}
          <title>{party.map((k) => UNIT_KINDS[k].name).join(', ')}</title>
        </g>
      )}
    </svg>
  );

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
      <button type="button" className="act" disabled={walking || phase !== 'map'} onClick={() => onTap('camp')}>
        <span className="act-name">{world.at === 'camp' ? 'Camp' : 'Go home'}</span>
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
        <StoryCard title={canEnterHill(world, beenInside) && hillLines.length ? 'Warm ground' : 'The Mossback hill'} lines={hillLines}>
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
        {map}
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
          <p className="keys muted">Click a place to walk there along the roads. Click the place the squad stands on to use it: rest at camp, or go into the hill.</p>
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
