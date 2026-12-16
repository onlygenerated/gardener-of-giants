import type { FightInfo } from '../log/report';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { costText } from '../camp/items';
import {
  corpseBoard,
  allEntered,
  applyChamberFight,
  beginChamberFight,
  chamberById,
  chamberOfFight,
  corpsePath,
  corpseTokens,
  corpseTracks,
  fightId,
  fightIsAuto,
  fightWaits,
  holderOf,
  isSeen,
  knownChambers,
  moveItem,
  pathOut,
  slotsOf,
  startChamberFight,
  stepInside,
  touchBloom,
  applyItem,
  visibleFinds,
  chamberAt,
  type Inside,
  type StepEvent,
} from '../corpse/corpse';
import { MOSSBACK, MOSSBACK_MAP, ROOM_TYPES, ZONES, itemDef, type BloomOutcome, type Chamber } from '../corpse/mossback';
import { firstStrikeLine } from '../fight/describe';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import type { FightState } from '../fight/state';
import { hexEquals, type Hex } from '../hex/hex';
import { linesFor, MOMENTS, type Line } from '../story/story';
import type { PendingFight } from '../save/save';
import { board as boardTheme } from '../theme';
import { CorpseOverlay } from './CorpseOverlay';
import { FightScreen } from './FightScreen';
import { HeroIcon } from './HeroIcon';
import { HexBoard, type HexBoardHandle } from './HexBoard';
import { StoryCard } from './StoryCard';

// Inside the Mossback (milestone 8): one fogged map of the body, explored chamber by chamber. Tap a hex and the
// leader walks there, followers trailing. Walking into a chamber where something waits starts the fight there, in
// place on this map and in turn order (milestone 13); retreating from a doorway walks the squad out of the chamber. Finds go into the heroes' slots and then the run pack. Walk out at
// any time from the belly mouth, and everything carried goes to the stockpile.

type Phase = 'map' | 'fight' | 'card' | 'bloom' | 'mouth';

interface ActiveFight {
  chamber: Chamber;
  state: FightState;
  seed: number;
}

const START_HINT = 'Tap a hex to walk there. Drag to look around. Long press for details.';

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  inside: Inside;
  /** Walking is not a save point. */
  setInside(i: Inside): void;
  /** A save point: entering a chamber, a fight starting (with the fight) and ending (null). */
  onCheckpoint(i: Inside, fight: PendingFight | null): void;
  /** A fight waiting from a save, to start again from its beginning, or null. */
  fight: PendingFight | null;
  nextSeed(): number;
  onFallen(kinds: KindId[]): void;
  /** A fight is over, before the map changes: the game logs it and hands out experience (milestone 12). */
  onFightEnd(info: FightInfo, final: FightState): void;
  /** The squad walks out of the belly with what it carries. */
  onWalkOut(i: Inside): void;
  /** Everyone fell: the run is over. */
  onLost(i: Inside): void;
  /** Creatures the squad can see, for the journal. */
  onSeen(kinds: KindId[]): void;
}

function itemLine(id: string): string {
  const def = itemDef(id);
  const worth = def.gives ? costText(def.gives) : def.artifact ? 'a story item' : '';
  return worth ? `${def.name} (${worth})` : def.name;
}

function whereName(to: KindId | 'pack'): string {
  return to === 'pack' ? 'the run pack' : `the ${UNIT_KINDS[to].name}`;
}

export function CorpseScreen({ isDesktop, switcher, inside, setInside, onCheckpoint, fight, nextSeed, onFallen, onFightEnd, onWalkOut, onLost, onSeen }: Props) {
  const { world, corpse } = inside;
  const resumed = useMemo(() => {
    const ch = fight && chamberOfFight(fight.enc);
    return fight && ch ? ({ chamber: ch, seed: fight.seed, state: startChamberFight(world, corpse, ch, fight.seed) } satisfies ActiveFight) : null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [phase, setPhase] = useState<Phase>(resumed ? 'fight' : 'map');
  const [queue, setQueue] = useState<Hex[]>([]);
  /** Walking to the mouth to leave: arriving there walks out without asking. */
  const [leaving, setLeaving] = useState(false);
  const here = chamberById(corpse.chamber);
  const [hint, setHint] = useState(() => (here ? `${ZONES[here.zone]}: ${here.name}. ${here.line}` : START_HINT));
  const [fightOn, setFightOn] = useState<ActiveFight | null>(resumed);
  /** A lore card or a story pause. `after` runs when it is dismissed: a fight that was waiting behind the pause starts then. */
  const [card, setCard] = useState<{ title: string; text?: string; lines?: Line[]; after?: () => void } | null>(null);
  const [bloom, setBloom] = useState<{ chamber: Chamber; outcome: BloomOutcome | null } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  /** On a phone the slots and the run pack open as a sheet over the map. */
  const [packOpen, setPackOpen] = useState(false);
  const boardRef = useRef<HexBoardHandle>(null);
  const hexSize = isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone;

  const explored = useMemo(() => new Set(corpse.explored), [corpse.explored]);
  const tokens = useMemo(() => corpseTokens(world, corpse), [world, corpse]);
  const tracks = useMemo(() => corpseTracks(world, corpse), [world, corpse]);
  const finds = useMemo(() => visibleFinds(corpse), [corpse]);
  const waiting = useMemo(() => new Set(MOSSBACK_MAP.chambers.filter((ch) => fightWaits(corpse, ch)).map((ch) => ch.id)), [corpse]);
  // The map as the squad finds it: pollen settles once the orchid is beaten.
  const ground = useMemo(() => corpseBoard(corpse), [corpse.cleared]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = knownChambers(corpse);
  const onMouth = hexEquals(corpse.at, MOSSBACK_MAP.mouth);

  const beginFight = useCallback(
    (next: Inside, ch: Chamber) => {
      const seed = nextSeed();
      setQueue([]);
      setLeaving(false);
      // The fog over the fight area lifts, and that is saved with the fight, so a reload starts it again the same way.
      const r = beginChamberFight(next, ch, seed);
      onCheckpoint(r.inside, { enc: fightId(ch.id), seed });
      setFightOn({ chamber: ch, seed, state: r.fight });
      setPhase('fight');
    },
    [nextSeed, onCheckpoint],
  );

  /** Turns what happened on a step into the hint line, cards and fights. Returns false when walking must stop. */
  const handle = useCallback(
    (next: Inside, events: StepEvent[], lastStep: boolean): boolean => {
      const lines: string[] = [];
      let go = true;
      const entered = events.some((e) => e.kind === 'enter');
      const squadKinds = next.world.squad.map((m) => m.kind);
      const talk = events.flatMap((e) => (e.kind === 'moment' ? [{ title: MOMENTS[e.moment].title, lines: linesFor(e.moment, squadKinds) }] : [])).find((t) => t.lines.length);
      for (const e of events) {
        if (e.kind === 'enter') lines.push(`${ZONES[e.chamber.zone]}: ${e.chamber.name}. ${e.chamber.line}`);
        if (e.kind === 'vent') lines.push(`Spores sting everyone for ${e.damage}.`);
        if (e.kind === 'find') lines.push(`Found ${itemLine(e.item)}. It goes to ${whereName(e.to)}.`);
        if (e.kind === 'card') {
          setCard(e.chamber.card!);
          setPhase('card');
          go = false;
        }
        if (e.kind === 'moment' && talk && !events.some((x) => x.kind === 'fight')) {
          setCard(talk);
          setPhase('card');
          go = false;
        }
        if (e.kind === 'bloom') {
          setBloom({ chamber: e.chamber, outcome: null });
          setPhase('bloom');
          go = false;
        }
        if (e.kind === 'mouth' && (leaving || lastStep)) {
          if (leaving) {
            onWalkOut(next);
            return false;
          }
          setPhase('mouth');
          go = false;
        }
        if (e.kind === 'fight') {
          setHint(lines.join(' '));
          if (talk) {
            // The heroes talk first, and the fight starts when the pause is dismissed.
            setInside(next);
            setCard({ ...talk, after: () => beginFight(next, e.chamber) });
            setPhase('card');
          } else beginFight(next, e.chamber);
          return false;
        }
      }
      if (entered) onCheckpoint(next, null);
      else setInside(next);
      if (lines.length) setHint(lines.join(' '));
      else if (lastStep) setHint(START_HINT);
      return go;
    },
    [leaving, onWalkOut, beginFight, onCheckpoint, setInside],
  );

  // ---- walking: one step at a time along the queued path ----
  useEffect(() => {
    if (phase !== 'map' || !queue.length) return;
    const id = window.setTimeout(() => {
      const { inside: next, events } = stepInside(inside, queue[0]);
      const rest = queue.slice(1);
      const go = handle(next, events, !rest.length);
      setQueue(go ? rest : []);
      if (!go || !rest.length) setLeaving(false);
    }, MOSSBACK.stepMs);
    return () => window.clearTimeout(id);
  }, [phase, queue, inside, handle]);

  // Keep the leader in view. Again on the next frame: coming back from a fight the board is new and its box may
  // not have its final size yet.
  useEffect(() => {
    boardRef.current?.focus(corpse.at);
    const id = window.requestAnimationFrame(() => boardRef.current?.focus(corpse.at));
    return () => window.cancelAnimationFrame(id);
  }, [corpse.at, hexSize, phase]);

  const describeHex = (h: Hex): string => {
    const cell = cellAt(ground, h);
    if (!cell) return '';
    if (!isSeen(corpse, h)) return tracks.some((t) => hexEquals(t, h)) ? 'Fresh tracks in the fog. Something waits there.' : 'Fog. Nobody has seen this hex.';
    const ch = chamberAt(h);
    const find = finds.find((f) => hexEquals(f.hex, h));
    if (find) return `${itemLine(find.id)}. ${itemDef(find.id).note}`;
    if (ch?.at && hexEquals(ch.at, h)) {
      if (ch.fight && waiting.has(ch.id)) return `${ch.fight.foes.map((f) => UNIT_KINDS[f].name).join(' and ')} waits here.${ch.fight.auto ? ' The squad will handle it on its own.' : ''}`;
      if (ch.type === 'entry') return 'The belly mouth: the way out.';
      if (ch.type === 'bloom') return corpse.done.includes(ch.id) ? 'The bloom, closed now.' : 'A strange bloom. Step on it to decide whether to touch it.';
      if (ch.featureMoment) return corpse.done.includes(ch.id) ? `${MOMENTS[ch.featureMoment].title}, seen.` : 'The lookout. Step on it to look out over the land.';
      if (ch.card) return corpse.done.includes(ch.id) ? `${ch.card.title}, seen.` : `${ch.card.title}. Step on it to look.`;
    }
    const t = TERRAIN[cell.terrain];
    return ch ? `${ch.name} (${ROOM_TYPES[ch.type]}). ${t.name}. ${t.note}` : `${t.name}. ${t.note}`;
  };

  const onTap = (h: Hex) => {
    if (phase !== 'map') return;
    setLeaving(false);
    if (hexEquals(h, corpse.at)) {
      setQueue([]);
      if (onMouth) setPhase('mouth');
      else setHint(describeHex(h));
      return;
    }
    if (!isSeen(corpse, h)) {
      setQueue([]);
      setHint('Fog. Walk closer to see what is there.');
      return;
    }
    const path = corpsePath(corpse, h);
    if (!path) {
      setQueue([]);
      const cell = cellAt(ground, h);
      setHint(cell && TERRAIN[cell.terrain].blocksMove ? `${TERRAIN[cell.terrain].name}. No way through.` : 'No way there that the squad has seen.');
      return;
    }
    setHint('Walking.');
    setQueue(path);
  };

  const walkOut = () => {
    if (phase !== 'map') return;
    const path = pathOut(corpse);
    if (!path) return setHint('No way back to the mouth that the squad has seen.');
    if (!path.length) return onWalkOut(inside);
    setHint('Heading back to the belly mouth to walk out.');
    setLeaving(true);
    setQueue(path);
  };

  // ---- fights ----
  const finishFight = (final: FightState) => {
    if (!fightOn) return;
    onFightEnd({ where: fightOn.chamber.name, inside: true, auto: fightIsAuto(fightOn.chamber) }, final);
    const r = applyChamberFight(inside, fightOn.chamber, final);
    setFightOn(null);
    if (r.outcome === 'lost') return onLost(r.inside);
    onCheckpoint(r.inside, null);
    setPhase('map');
    if (r.outcome === 'won') {
      const got = r.loot.map((l) => `${itemLine(l.item)} to ${whereName(l.to)}`);
      setHint(`${fightOn.chamber.name} is clear.${got.length ? ` Taken: ${got.join('; ')}.` : ''}`);
      // After the boss falls the heroes talk about what came free.
      const squadKinds = r.inside.world.squad.map((m) => m.kind);
      const talk = r.moments.map((m) => ({ title: MOMENTS[m].title, lines: linesFor(m, squadKinds) })).find((t) => t.lines.length);
      if (talk) {
        setCard(talk);
        setPhase('card');
      }
    } else {
      const back = chamberById(r.inside.corpse.chamber);
      setHint(`The squad stepped out of the ${fightOn.chamber.name} into the ${back?.name ?? 'next chamber'}. Whatever waits in there is still there, and walking back in starts the fight again.`);
    }
  };

  if (phase === 'fight' && fightOn) {
    return (
      <FightScreen
        key={`${fightOn.chamber.id}-${fightOn.seed}`}
        isDesktop={isDesktop}
        session={{
          fight: fightOn.state,
          seed: fightOn.seed,
          auto: fightIsAuto(fightOn.chamber),
          intro: `${fightOn.chamber.fight!.intro} ${firstStrikeLine(world.leader)}${fightIsAuto(fightOn.chamber) ? 'The squad plays this one itself: switch stance, step in or take over any time. ' : ''}To retreat, Retreat from a dotted doorway hex and the squad steps out of the chamber.`,
          onDone: finishFight,
          doneLabels: { retreated: 'Step out', draw: 'Step out' },
          turnsOnly: true,
          map: { board: ground, explored: inside.corpse.explored },
          onSeen,
          onProgress: (state) => {
            const fallen = world.squad.filter((m) => state.units.some((u) => u.id === m.kind && !u.alive)).map((m) => m.kind);
            if (fallen.length) onFallen(fallen);
          },
        }}
      />
    );
  }

  // ---- items ----
  const pickedHolder = picked ? holderOf(corpse, picked) : null;
  const itemChip = (id: string) => (
    <button key={id} type="button" className={`item-chip${picked === id ? ' is-on' : ''}`} aria-pressed={picked === id} onClick={() => setPicked(picked === id ? null : id)}>
      {itemDef(id).name}
    </button>
  );
  const emptyChips = (n: number) => Array.from({ length: n }, (_, i) => <span key={`e${i}`} className="item-chip is-empty">empty</span>);

  const squadRows = world.squad.map((m) => {
    const n = slotsOf(corpse, m.kind).length;
    return (
      <li key={m.kind} className={`squad-row${m.kind === world.leader ? ' is-leader' : ''}`}>
        <HeroIcon kind={m.kind} />
        <span className="squad-name">
          {UNIT_KINDS[m.kind].name}
          {m.kind === world.leader && <span className="squad-tag"> leads</span>}
        </span>
        <span className="squad-items">{n ? `${n}/${MOSSBACK.itemSlots} items` : ''}</span>
        <span className="squad-hp" aria-label={`${m.hp} of ${m.maxHp} hit points`}>
          <span className="squad-hp-fill" style={{ width: `${(100 * m.hp) / m.maxHp}%` }} />
        </span>
        <span className="squad-hpn">
          {m.hp}/{m.maxHp}
        </span>
      </li>
    );
  });

  const slotRows = world.squad.map((m) => {
    const slots = slotsOf(corpse, m.kind);
    return (
      <div key={m.kind} className="pack-row">
        <span className="camp-label">{UNIT_KINDS[m.kind].name}</span>
        <div className="item-row" aria-label={`${UNIT_KINDS[m.kind].name}'s item slots`}>
          {slots.map(itemChip)}
          {emptyChips(MOSSBACK.itemSlots - slots.length)}
        </div>
      </div>
    );
  });

  const pickedDef = picked ? itemDef(picked) : null;
  const itemPanel = picked && pickedDef && pickedHolder && (
    <div className="item-panel">
      <p className="item-note">
        <strong>{itemLine(picked)}</strong>. {pickedDef.note}
      </p>
      <div className="item-moves">
        {pickedDef.heal && pickedHolder !== 'pack' && (
          <button
            type="button"
            onClick={() => {
              setInside(applyItem(inside, picked));
              setHint(`The ${UNIT_KINDS[pickedHolder].name} drinks the sweet sap and heals ${pickedDef.heal}.`);
              setPicked(null);
            }}
          >
            Use
          </button>
        )}
        {world.squad
          .filter((m) => m.kind !== pickedHolder && slotsOf(corpse, m.kind).length < MOSSBACK.itemSlots)
          .map((m) => (
            <button
              key={m.kind}
              type="button"
              onClick={() => {
                setInside({ world, corpse: moveItem(world, corpse, picked, m.kind) });
                setPicked(null);
              }}
            >
              To {UNIT_KINDS[m.kind].name}
            </button>
          ))}
        {pickedHolder !== 'pack' && (
          <button
            type="button"
            onClick={() => {
              setInside({ world, corpse: moveItem(world, corpse, picked, 'pack') });
              setPicked(null);
            }}
          >
            To pack
          </button>
        )}
      </div>
    </div>
  );

  const packRow = (
    <div className="pack-row">
      <span className="camp-label">Run pack</span>
      <div className="item-row">{corpse.pack.length ? corpse.pack.map(itemChip) : <span className="muted">empty</span>}</div>
    </div>
  );

  const itemsView = (
    <div className="items-view">
      {slotRows}
      {packRow}
      {itemPanel || <p className="muted item-help">Tap a find to see it, use it, or hand it to someone. Finds in the pack are lost if the whole crew falls.</p>}
    </div>
  );

  const progress = (
    <p className="corpse-progress">
      {here ? `${ZONES[here.zone]}: ${here.name} (${ROOM_TYPES[here.type]})` : 'The Mossback'} · {corpse.entered.length} of {MOSSBACK_MAP.chambers.length} chambers
      {allEntered(corpse) ? ', all explored' : ''}
    </p>
  );

  const hintLine = (
    <p className="fight-hint" aria-live="polite">
      {hint}
    </p>
  );
  const walking = queue.length > 0;
  const mapActions = (
    <div className="fight-actions">
      <button type="button" className="act" disabled={!walking} onClick={() => (setQueue([]), setLeaving(false))}>
        <span className="act-name">Stop</span>
      </button>
      <button type="button" className="act" disabled={walking} onClick={walkOut}>
        <span className="act-name">Walk out</span>
      </button>
      {!isDesktop && (
        <button type="button" className="act" disabled={walking} onClick={() => (setPackOpen(true), setPicked(null))}>
          <span className="act-name">Items</span>
          <span className="act-sub">{Object.values(corpse.slots).reduce((a, l) => a + (l?.length ?? 0), 0) + corpse.pack.length}</span>
        </button>
      )}
      <button type="button" className="act" onClick={() => boardRef.current?.focus(corpse.at)}>
        <span className="act-name">Find squad</span>
      </button>
    </div>
  );

  const dismissCard = () => {
    const after = card?.after;
    setCard(null);
    if (after) after();
    else setPhase('map');
  };

  const cards = (
    <>
      {!isDesktop && packOpen && phase === 'map' && (
        <div className="fight-end pack-sheet" role="dialog" aria-label="Items">
          <h2>Items</h2>
          {itemsView}
          <div className="setup-go">
            <button type="button" className="act-go" onClick={() => (setPackOpen(false), setPicked(null))}>
              Close
            </button>
          </div>
        </div>
      )}
      {phase === 'card' && card && (
        card.lines ? (
          <StoryCard title={card.title} lines={card.lines}>
            <div className="setup-go">
              <button type="button" className="act-go" onClick={dismissCard}>
                Go on
              </button>
            </div>
          </StoryCard>
        ) : (
          <div className="fight-end story-card" role="dialog" aria-label={card.title}>
            <h2>{card.title}</h2>
            <p>{card.text}</p>
            <div className="setup-go">
              <button type="button" className="act-go" onClick={dismissCard}>
                Go on
              </button>
            </div>
          </div>
        )
      )}
      {phase === 'bloom' && bloom && (
        <div className="fight-end story-card" role="dialog" aria-label="A bloom">
          {bloom.outcome ? (
            <>
              <h2>{bloom.outcome.title}</h2>
              <p>{bloom.outcome.text}</p>
              <div className="setup-go">
                <button type="button" className="act-go" onClick={() => (setBloom(null), setPhase('map'))}>
                  Go on
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>A bloom</h2>
              <p>A flower the size of a shield opens and closes, slowly, as if breathing. Touching it could help, or hurt. Nobody knows which.</p>
              <div className="setup-go">
                <button type="button" onClick={() => (setBloom(null), setPhase('map'), setHint('You leave the bloom alone. You can come back to it.'))}>
                  Leave it
                </button>
                <button
                  type="button"
                  className="act-go"
                  onClick={() => {
                    const r = touchBloom(inside, bloom.chamber.id);
                    setInside(r.inside);
                    const f = r.events.find((e) => e.kind === 'find');
                    if (f && f.kind === 'find') setHint(`Found ${itemLine(f.item)}. It goes to ${whereName(f.to)}.`);
                    setBloom({ chamber: bloom.chamber, outcome: r.outcome });
                  }}
                >
                  Touch it
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {phase === 'mouth' && (
        <div className="fight-end" role="dialog" aria-label="Walk out">
          <h2>The belly mouth</h2>
          <p>
            Walk out of the Mossback?{' '}
            {(() => {
              const n = Object.values(corpse.slots).reduce((a, l) => a + (l?.length ?? 0), 0) + corpse.pack.length;
              return n ? `The squad carries ${n} ${n === 1 ? 'find' : 'finds'}, and they go to the stockpile.` : 'The squad carries nothing yet.';
            })()}{' '}
            Cleared chambers stay cleared.
          </p>
          <div className="setup-go">
            <button type="button" onClick={() => setPhase('map')}>
              Stay
            </button>
            <button type="button" className="act-go" onClick={() => onWalkOut(inside)}>
              Walk out
            </button>
          </div>
        </div>
      )}
    </>
  );

  const overlay = (
    <CorpseOverlay
      board={ground}
      hexSize={hexSize}
      stepMs={MOSSBACK.stepMs}
      explored={explored}
      chambers={MOSSBACK_MAP.chambers}
      waiting={waiting}
      finds={finds}
      tracks={tracks}
      tokens={tokens}
      path={queue}
    />
  );

  return (
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'} fight corpse`}>
      <header className="topbar">
        <h1>The Mossback</h1>
        {switcher}
      </header>
      <main className="stage">
        <HexBoard ref={boardRef} board={ground} hexSize={hexSize} selected={null} onTap={onTap} onLongPress={(h) => setHint(describeHex(h))} overlay={overlay} noHover={phase !== 'map'} />
        {cards}
      </main>
      {isDesktop ? (
        <aside className="sidepanel">
          <section>
            <h2>Squad</h2>
            <ul className="squad">{squadRows}</ul>
          </section>
          <section>
            <h2>Items</h2>
            {itemsView}
          </section>
          <section>
            <h2>Explore</h2>
            {progress}
            {hintLine}
            {mapActions}
          </section>
          <p className="keys muted">
            Click a hex to walk there. Right click for details. Known chambers: {known.map((c) => c.name).join(', ')}.
          </p>
        </aside>
      ) : (
        <footer className="bottombar fight-bottom overworld-bottom corpse-bottom">
          <ul className="squad">{squadRows}</ul>
          {progress}
          {hintLine}
          {mapActions}
        </footer>
      )}
    </div>
  );
}
