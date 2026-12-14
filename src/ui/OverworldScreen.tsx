import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { sprites } from '../art/sprites';
import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import type { FightState } from '../fight/state';
import { HERO_KINDS, UNIT_KINDS, type KindId } from '../fight/rules';
import { hexEquals, type Hex } from '../hex/hex';
import { OVERWORLD, WORLD, type Encounter } from '../overworld/map';
import {
  applyFight,
  canEnterHill,
  encounterAt,
  findPath,
  isExplored,
  newOverworld,
  poiAt,
  returnToCamp,
  squadTokens,
  startEncounter,
  stepTo,
  trackHexes,
  withSquad,
  type FightOutcome,
  type OverworldState,
} from '../overworld/world';
import { board as boardTheme } from '../theme';
import { FightScreen } from './FightScreen';
import { HexBoard, type HexBoardHandle } from './HexBoard';
import { OverworldOverlay } from './OverworldOverlay';

// The overworld (milestone 5): a small fogged map around camp. Tap a hex and the leader walks there by the
// shortest path, followers trailing one hex behind. Walking into a beast starts a fight on an open field, and
// a retreat sends the squad home. Camp is a placeholder until milestone 6, and the Mossback is a stub until milestone 8.

type Phase = 'camp' | 'map' | 'fight' | 'hill' | 'inside' | 'over';

interface ActiveFight {
  enc: Encounter;
  state: FightState;
  seed: number;
}

const START_HINT = 'Tap a hex to walk there. Drag to look around.';

function Icon({ kind }: { kind: KindId }) {
  return (
    <svg className="setup-icon" viewBox="-1 -1 2 2" aria-hidden="true">
      <path d={sprites[kind].d} fill="none" stroke="currentColor" strokeWidth={0.1} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const OUTCOME_HINT: Record<FightOutcome, string> = {
  won: 'The beast is down. Walk on.',
  lost: '',
  retreated: '',
  draw: 'Both sides backed away. The beast is still there.',
};

export function OverworldScreen({ isDesktop, switcher }: { isDesktop: boolean; switcher: ReactNode }) {
  const [world, setWorld] = useState<OverworldState>(() => newOverworld(['hunter']));
  const [phase, setPhase] = useState<Phase>('camp');
  const [queue, setQueue] = useState<Hex[]>([]);
  const [hint, setHint] = useState(START_HINT);
  const [fightOn, setFightOn] = useState<ActiveFight | null>(null);
  const attempts = useRef(0);
  const boardRef = useRef<HexBoardHandle>(null);
  const hexSize = isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone;

  const explored = useMemo(() => new Set(world.explored), [world.explored]);
  const tokens = useMemo(() => squadTokens(world), [world]);
  const tracks = useMemo(() => trackHexes(world), [world]);
  const beasts = useMemo(() => WORLD.encounters.filter((e) => !world.defeated.includes(e.id)), [world.defeated]);
  const onCamp = hexEquals(world.at, WORLD.camp);
  const onHill = hexEquals(world.at, WORLD.hill);

  const beginFight = useCallback(
    (enc: Encounter) => {
      attempts.current += 1;
      const seed = 100 + attempts.current * 17;
      setQueue([]);
      setFightOn({ enc, seed, state: startEncounter(world, enc, seed) });
      setPhase('fight');
    },
    [world],
  );

  // ---- walking: one step at a time along the queued path ----
  useEffect(() => {
    if (phase !== 'map' || !queue.length) return;
    const id = window.setTimeout(() => {
      const next = queue[0];
      const enc = encounterAt(world, next);
      if (enc) {
        // The beast is in the way: the leader stops short and the fight starts.
        beginFight(enc);
        return;
      }
      const moved = stepTo(world, next);
      setWorld(moved);
      setQueue(queue.slice(1));
      const poi = poiAt(next);
      if (hexEquals(next, WORLD.camp)) {
        setQueue([]);
        setWorld(returnToCamp(moved));
        setPhase('camp');
      } else if (hexEquals(next, WORLD.hill)) {
        setQueue([]);
        setPhase('hill');
      } else if (poi) setHint(`${poi.name}. ${poi.note}`);
      else if (!queue.slice(1).length) setHint(START_HINT);
    }, OVERWORLD.stepMs);
    return () => window.clearTimeout(id);
  }, [phase, queue, world, beginFight]);

  // Keep the leader in view as it walks.
  useEffect(() => {
    boardRef.current?.focus(world.at);
  }, [world.at, hexSize, phase]);

  const onTap = (h: Hex) => {
    if (phase !== 'map') return;
    if (hexEquals(h, world.at)) {
      setQueue([]);
      if (onCamp) setPhase('camp');
      else if (onHill) setPhase('hill');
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
    const { state, outcome } = applyFight(world, fightOn.enc, final);
    setWorld(state);
    setFightOn(null);
    if (outcome === 'lost') {
      setPhase('over');
    } else if (outcome === 'retreated') {
      setPhase('camp');
      setHint('The squad made it back to camp. Everyone rests and heals.');
    } else {
      setPhase('map');
      setHint(OUTCOME_HINT[outcome]);
    }
  };

  // ---- camp (placeholder until milestone 6) ----
  const squadKinds = world.squad.map((m) => m.kind);
  const toggleHero = (kind: KindId) => {
    const kinds = HERO_KINDS.filter((k) => (k === kind ? !squadKinds.includes(k) : squadKinds.includes(k)));
    if (!kinds.length) return;
    setWorld(withSquad(world, kinds, world.leader));
  };
  const leaveCamp = () => {
    setPhase('map');
    setHint(START_HINT);
  };
  const startOver = () => {
    setWorld(newOverworld(['hunter']));
    setQueue([]);
    setPhase('camp');
    setHint(START_HINT);
  };

  if (phase === 'fight' && fightOn) {
    return (
      <FightScreen
        key={`${fightOn.enc.id}-${fightOn.seed}`}
        isDesktop={isDesktop}
        session={{
          fight: fightOn.state,
          seed: fightOn.seed,
          intro: `A ${fightOn.enc.foes.map((f) => UNIT_KINDS[f].name.toLowerCase()).join(' and a ')} bars the way. Retreat sends the squad back to camp.`,
          onDone: finishFight,
        }}
      />
    );
  }

  // ---- layout ----
  const overlay = (
    <OverworldOverlay board={WORLD.board} hexSize={hexSize} explored={explored} pois={WORLD.pois} beasts={beasts} tracks={tracks} tokens={tokens} path={queue} />
  );

  const squadRows = world.squad.map((m) => (
    <li key={m.kind} className={`squad-row${m.kind === world.leader ? ' is-leader' : ''}`}>
      <Icon kind={m.kind} />
      <span className="squad-name">
        {UNIT_KINDS[m.kind].name}
        {m.kind === world.leader && <span className="squad-tag"> leads</span>}
      </span>
      <span className="squad-hp" aria-label={`${m.hp} of ${UNIT_KINDS[m.kind].hp} hit points`}>
        <span className="squad-hp-fill" style={{ width: `${(100 * m.hp) / UNIT_KINDS[m.kind].hp}%` }} />
      </span>
      <span className="squad-hpn">
        {m.hp}/{UNIT_KINDS[m.kind].hp}
      </span>
    </li>
  ));
  const squadList = <ul className="squad">{squadRows}</ul>;

  const hintLine = (
    <p className="fight-hint" aria-live="polite">
      {hint}
    </p>
  );
  const sight = UNIT_KINDS[world.leader].sight + OVERWORLD.sightBonus;
  const walking = queue.length > 0;
  const mapActions = (
    <div className="fight-actions">
      <button type="button" className="act" disabled={!walking} onClick={() => setQueue([])}>
        <span className="act-name">Stop</span>
      </button>
      <button type="button" className="act" disabled={!onCamp || walking} onClick={() => setPhase('camp')}>
        <span className="act-name">Camp</span>
      </button>
      <button type="button" className="act" onClick={() => boardRef.current?.focus(world.at)}>
        <span className="act-name">Find squad</span>
      </button>
    </div>
  );

  const cards = (
    <>
      {phase === 'camp' && (
        <div className="fight-end camp-card" role="dialog" aria-label="Camp">
          <h2>Camp</h2>
          <p className="setup-lead">A placeholder until the real camp arrives. Everyone rests and heals here. The test squad below stands in for heroes you will recruit.</p>
          {squadList}
          <h3>Test squad</h3>
          <div className="setup-presets">
            {HERO_KINDS.map((k) => (
              <button key={k} type="button" className={squadKinds.includes(k) ? 'is-on' : ''} aria-pressed={squadKinds.includes(k)} onClick={() => toggleHero(k)}>
                {UNIT_KINDS[k].name}
              </button>
            ))}
          </div>
          {world.squad.length > 1 && (
            <>
              <h3>Leader</h3>
              <div className="setup-presets">
                {world.squad.map((m) => (
                  <button key={m.kind} type="button" className={m.kind === world.leader ? 'is-on' : ''} aria-pressed={m.kind === world.leader} onClick={() => setWorld(withSquad(world, squadKinds, m.kind))}>
                    {UNIT_KINDS[m.kind].name}
                  </button>
                ))}
              </div>
              <p className="setup-lead">The leader sees {sight} hexes through the fog. A Hunter leader also shows tracks of beasts just past the fog.</p>
            </>
          )}
          <div className="setup-go">
            <button type="button" className="act-go" onClick={leaveCamp}>
              Leave camp
            </button>
          </div>
        </div>
      )}
      {phase === 'hill' && (
        <div className="fight-end" role="dialog" aria-label="The Mossback hill">
          <h2>The Mossback hill</h2>
          {canEnterHill(world) ? (
            <>
              <p>The ground is warm and slowly rises and falls, like breathing. Go in?</p>
              <div className="setup-go">
                <button type="button" onClick={() => setPhase('map')}>
                  Not yet
                </button>
                <button type="button" className="act-go" onClick={() => setPhase('inside')}>
                  Enter
                </button>
              </div>
            </>
          ) : (
            <>
              <p>The ground is warm and the moss moves when you are not looking. You are not ready to go in. Someone who knows plants should see this first.</p>
              <div className="setup-go">
                <button type="button" className="act-go" onClick={() => setPhase('map')}>
                  Step back
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {phase === 'inside' && (
        <div className="fight-end" role="dialog" aria-label="Inside the Mossback">
          <h2>Inside the Mossback</h2>
          <p>The corpse map is milestone 8 and is not built yet. For now the squad turns back at the mouth of the hill.</p>
          <div className="setup-go">
            <button type="button" className="act-go" onClick={() => setPhase('map')}>
              Walk back out
            </button>
          </div>
        </div>
      )}
      {phase === 'over' && (
        <div className="fight-end" role="dialog" aria-label="Game over">
          <h2>Game over</h2>
          <p>Every hero is down for good. Nobody waits at camp.</p>
          <div className="setup-go">
            <button type="button" className="act-go" onClick={startOver}>
              Start again
            </button>
          </div>
        </div>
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
          <p className="keys muted">Click a hex to walk there. Drag or scroll to look around. Right click for details. A beast stops the walk and starts a fight. Retreat sends the squad back to camp.</p>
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

