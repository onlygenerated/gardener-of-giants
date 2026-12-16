import type { FightInfo } from '../log/report';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import type { FightState } from '../fight/state';
import type { KindId } from '../fight/rules';
import type { PendingFight } from '../save/save';
import { UNIT_KINDS } from '../fight/rules';
import { hexEquals, hexKey, type Hex } from '../hex/hex';
import { OVERWORLD, WORLD, type Encounter } from '../overworld/map';
import { ROOM_MODIFIERS } from '../overworld/room';
import {
  applyFight,
  canEnterHill,
  encounterAt,
  encounterRoom,
  findPath,
  isExplored,
  poiAt,
  returnToCamp,
  partyToken,
  startEncounter,
  stepTo,
  trackHexes,
  type FightOutcome,
  type OverworldState,
} from '../overworld/world';
import { hasSeen, hookPending, linesFor, markSeen, type Line, type StoryState } from '../story/story';
import { board as boardTheme } from '../theme';
import { firstStrikeLine } from '../fight/describe';
import { FightScreen } from './FightScreen';
import { HeroIcon } from './HeroIcon';
import { HexBoard, type HexBoardHandle } from './HexBoard';
import { OverworldOverlay } from './OverworldOverlay';
import { StoryCard } from './StoryCard';

// The overworld (milestone 5): a small fogged map around camp. Tap a hex and the squad, one token (milestone 15), walks
// there by the shortest path. Walking into a beast opens a battle room built from its tile and one modifier, and
// a retreat sends the squad home. Camp is its own screen (milestone 6): the squad comes out of it with the loadouts
// chosen there, and every way home (walking onto camp, retreat, a lost fight) hands the survivors back to it.
// Entering the Mossback hill opens the corpse map (milestone 8).

type Phase = 'map' | 'fight' | 'hill' | 'hook';

interface ActiveFight {
  enc: Encounter;
  state: FightState;
  seed: number;
}

const START_HINT = 'Tap a hex to walk there. Drag to look around.';

const OUTCOME_HINT: Record<FightOutcome, string> = {
  won: 'The beast is down. Walk on.',
  lost: '',
  retreated: '',
  draw: 'Both sides backed away. The beast is still there.',
};

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  /** The overworld, kept by the app so fog and beaten beasts outlast a visit to camp. */
  world: OverworldState;
  setWorld(w: OverworldState): void;
  /** The squad is home: the survivors, healed, and a line for camp to show. */
  onHome(world: OverworldState, note: string): void;
  /** A fight waiting from a save, to start again from its beginning, or null. */
  fight: PendingFight | null;
  /** A seed for the next fight, counted across the whole game. */
  nextSeed(): number;
  /** A save point: the world as it stands and the fight that has begun, or null once it is over. */
  onCheckpoint(world: OverworldState, fight: PendingFight | null): void;
  /** Heroes fell in a fight. They are gone from the squad and the roster at once and the game is saved. */
  onFallen(kinds: KindId[]): void;
  /** A fight is over, before the map changes: the game logs it and hands out experience (milestone 12). */
  onFightEnd(info: FightInfo, final: FightState): void;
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
  /** Creatures the squad can see, for the journal. */
  onSeen(kinds: KindId[]): void;
}

export function OverworldScreen({ isDesktop, switcher, world, setWorld, onHome, fight, nextSeed, onCheckpoint, onFallen, onFightEnd, onEnter, beenInside, note, story, roster, onStory, onJoinBrewer, onSeen }: Props) {
  // A save that was closed mid-fight starts that fight again from its beginning.
  const resumed = useMemo(() => {
    const enc = fight && WORLD.encounters.find((e) => e.id === fight.enc);
    return fight && enc ? ({ enc, seed: fight.seed, state: startEncounter(world, enc, fight.seed) } satisfies ActiveFight) : null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [phase, setPhase] = useState<Phase>(resumed ? 'fight' : 'map');
  const [queue, setQueue] = useState<Hex[]>([]);
  const [hint, setHint] = useState(note || START_HINT);
  const [fightOn, setFightOn] = useState<ActiveFight | null>(resumed);
  /** What the heroes say on the hill card, fixed when the card opens. */
  const [hillLines, setHillLines] = useState<Line[]>([]);
  /** The Brewer joined on this walk, so the walk home says so. */
  const joined = useRef(false);
  const boardRef = useRef<HexBoardHandle>(null);
  const hexSize = isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone;

  const explored = useMemo(() => new Set(world.explored), [world.explored]);
  const party = useMemo(() => partyToken(world), [world]);
  const tracks = useMemo(() => trackHexes(world), [world]);
  const beasts = useMemo(() => WORLD.encounters.filter((e) => !world.defeated.includes(e.id)), [world.defeated]);
  const squadKinds = useMemo(() => world.squad.map((m) => m.kind), [world.squad]);
  const hookDue = hookPending(story, roster, world.defeated);
  const gardenHex = WORLD.pois.find((p) => p.id === 'garden')!.hex;
  const onCamp = hexEquals(world.at, WORLD.camp);
  const onHill = hexEquals(world.at, WORLD.hill);

  // Beasts on the map count as seen once their hex is out of the fog.
  useEffect(() => {
    const kinds = beasts.filter((e) => explored.has(hexKey(e.hex))).flatMap((e) => e.foes);
    if (kinds.length) onSeen(kinds);
  }, [beasts, explored, onSeen]);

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

  const beginFight = useCallback(
    (enc: Encounter) => {
      const seed = nextSeed();
      setQueue([]);
      // The fight is saved as waiting, so closing the tab now puts the squad back at its start.
      onCheckpoint(world, { enc: enc.id, seed });
      setFightOn({ enc, seed, state: startEncounter(world, enc, seed) });
      setPhase('fight');
    },
    [world, nextSeed, onCheckpoint],
  );

  const homeLine = () =>
    joined.current
      ? 'The squad walked home with the Brewer. Everyone rests and heals. Choose who goes out and who leads, and pack the Brewer\'s flasks.'
      : 'The squad walked home. Everyone rests and heals.';

  // ---- walking: one step at a time along the queued path ----
  useEffect(() => {
    if (phase !== 'map' || !queue.length) return;
    const id = window.setTimeout(() => {
      const next = queue[0];
      const enc = encounterAt(world, next);
      if (enc) {
        // The beast is in the way: the squad stops short and the fight starts.
        beginFight(enc);
        return;
      }
      const moved = stepTo(world, next);
      setWorld(moved);
      setQueue(queue.slice(1));
      const poi = poiAt(next);
      if (hexEquals(next, WORLD.camp)) {
        setQueue([]);
        onHome(returnToCamp(moved), homeLine());
      } else if (hexEquals(next, WORLD.hill)) {
        setQueue([]);
        openHill();
      } else if (poi?.id === 'garden' && hookDue) {
        setQueue([]);
        setPhase('hook');
      } else if (poi) setHint(`${poi.name}. ${poi.note}`);
      else if (!queue.slice(1).length) setHint(START_HINT);
    }, OVERWORLD.stepMs);
    return () => window.clearTimeout(id);
  }, [phase, queue, world, beginFight, setWorld, onHome, openHill, hookDue]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the squad in view as it walks.
  useEffect(() => {
    boardRef.current?.focus(world.at);
  }, [world.at, hexSize, phase]);

  const onTap = (h: Hex) => {
    if (phase !== 'map') return;
    if (hexEquals(h, world.at)) {
      setQueue([]);
      if (onCamp) onHome(returnToCamp(world), 'The squad is back at camp. Everyone rests and heals.');
      else if (onHill) openHill();
      else if (hookDue && hexEquals(h, gardenHex)) setPhase('hook');
      else {
        const poi = poiAt(h);
        setHint(poi ? `${poi.name}. ${poi.note}` : 'The squad is here. Tap a hex to walk.');
      }
      return;
    }
    if (!isExplored(world, h)) {
      setQueue([]);
      setHint('Fog. Walk closer to see what is there.');
      return;
    }
    // The first walk home after the first fight goes by the wilting garden, where the Brewer is waiting.
    if (hookDue && hexEquals(h, WORLD.camp)) {
      const toGarden = findPath(world, gardenHex);
      const toCamp = findPath({ ...world, at: gardenHex }, WORLD.camp);
      if (toGarden && toCamp) {
        setHint('Walking home by the garden.');
        setQueue([...toGarden, ...toCamp]);
        return;
      }
    }
    const path = findPath(world, h);
    if (!path) {
      setQueue([]);
      const cell = cellAt(WORLD.board, h);
      setHint(cell && TERRAIN[cell.terrain].blocksMove ? `${TERRAIN[cell.terrain].name}. No way through.` : 'No way there. A beast may be in the way: tap it to fight it.');
      return;
    }
    const enc = encounterAt(world, h);
    setHint(enc ? `Walking up to the ${UNIT_KINDS[enc.foes[0]].name}.` : 'Walking.');
    setQueue(path);
  };

  const onLongPress = (h: Hex) => {
    const cell = cellAt(WORLD.board, h);
    if (!cell) return;
    if (!isExplored(world, h)) return setHint(tracks.some((t) => hexEquals(t, h)) ? 'Fresh tracks in the fog. Something big passed here.' : 'Fog. Nobody has seen this hex.');
    const enc = encounterAt(world, h);
    if (enc) return setHint(`${UNIT_KINDS[enc.foes[0]].name}, ${UNIT_KINDS[enc.foes[0]].hp} HP. ${UNIT_KINDS[enc.foes[0]].note}`);
    const poi = poiAt(h);
    if (poi) return setHint(`${poi.name}. ${poi.note}`);
    setHint(`${TERRAIN[cell.terrain].name}. ${TERRAIN[cell.terrain].note}`);
  };

  // ---- fights ----
  const finishFight = (final: FightState) => {
    if (!fightOn) return;
    onFightEnd({ where: `${UNIT_KINDS[fightOn.enc.foes[0]].name} (overworld)`, inside: false, auto: false }, final);
    const { state, outcome } = applyFight(world, fightOn.enc, final);
    setFightOn(null);
    if (outcome === 'lost') {
      onHome(state, 'The squad was lost in the fight.');
    } else if (outcome === 'retreated') {
      onHome(state, 'The squad retreated and made it back to camp. Everyone rests and heals.');
    } else {
      // After each fight the game is saved, with no fight waiting.
      onCheckpoint(state, null);
      setPhase('map');
      const firstWin = outcome === 'won' && !hookDue && hookPending(story, roster, state.defeated);
      setHint(firstWin ? 'The beast is down. Your garden has looked wrong all week. Head home and see what is wrong with it.' : OUTCOME_HINT[outcome]);
    }
  };

  if (phase === 'fight' && fightOn) {
    const room = encounterRoom(fightOn.enc, fightOn.seed);
    const roomLine = `${TERRAIN[room.tile].name}, ${ROOM_MODIFIERS[room.modifier].name.toLowerCase()}. ${ROOM_MODIFIERS[room.modifier].note} `;
    return (
      <FightScreen
        key={`${fightOn.enc.id}-${fightOn.seed}`}
        isDesktop={isDesktop}
        session={{
          fight: fightOn.state,
          seed: fightOn.seed,
          intro: `A ${fightOn.enc.foes.map((f) => UNIT_KINDS[f].name.toLowerCase()).join(' and a ')} bars the way. ${roomLine}${firstStrikeLine(world.leader)}Retreat sends the squad back to camp.`,
          onDone: finishFight,
          onSeen,
          onProgress: (state) => {
            const fallen = world.squad.filter((m) => state.units.some((u) => u.id === m.kind && !u.alive)).map((m) => m.kind);
            if (fallen.length) onFallen(fallen);
          },
        }}
      />
    );
  }

  const finishHook = () => {
    // The Brewer joins the squad and the roster, and the walk home carries on from the garden.
    joined.current = true;
    onJoinBrewer();
    setPhase('map');
    const path = findPath(world, WORLD.camp);
    setHint('The Brewer joined the squad at level 1. Heading home.');
    if (path) setQueue(path);
  };

  // ---- layout ----
  const overlay = (
    <OverworldOverlay board={WORLD.board} hexSize={hexSize} explored={explored} pois={WORLD.pois} beasts={beasts} tracks={tracks} party={party} path={queue} />
  );

  const squadRows = world.squad.map((m) => (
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
  ));
  const squadList = <ul className="squad">{squadRows}</ul>;

  const hintLine = (
    <p className="fight-hint" aria-live="polite">
      {hint}
    </p>
  );
  const walking = queue.length > 0;
  const mapActions = (
    <div className="fight-actions">
      <button type="button" className="act" disabled={!walking} onClick={() => setQueue([])}>
        <span className="act-name">Stop</span>
      </button>
      <button type="button" className="act" disabled={!onCamp || walking} onClick={() => onHome(returnToCamp(world), 'The squad is back at camp. Everyone rests and heals.')}>
        <span className="act-name">Camp</span>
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
          <p className="keys muted">Click a hex to walk there. Drag or scroll to look around. Right click for details. A beast stops the walk and opens a battle room. Retreat sends the squad back to camp.</p>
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

