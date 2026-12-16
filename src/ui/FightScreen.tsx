import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TERRAIN } from '../board/terrain';
import { cellAt, makeBoard, withTerrain, type Board } from '../board/board';
import { hexEquals, hexKey, neighbors, type Hex } from '../hex/hex';
import { intentOf, planFoes, revealedPlan } from '../fight/ai';
import { outcomeLine } from '../fight/describe';
import { autoPlanHeroes, healthWarning, STANCES, warningKey, type Stance, type Warning } from '../fight/autoplay';
import { addAction, allLegalMoves, bombHexes, cutHexes, healTargets, planPath, posAfter, removeAction, schedule, stockLeft, timeLeft, undo, whyNot } from '../fight/plan';
import { endTickOf, nextStepTick, playbackAt, prevStepTick } from '../fight/playback';
import { pollenNext, resolveRound, type Frame } from '../fight/resolve';
import { ACTIONS, AUTO, FIGHT, TURNS, UNIT_KINDS, type ActionId, type KindId } from '../fight/rules';
import { actorOf, autoHeroChoice, foeTurn, heroChoice, notStarted, startTurns, stopTurns, takeTurn, turnOrder, type TurnChoice, type TurnResult } from '../fight/turns';
import { BATTLE_MODES, loadBattleMode, saveBattleMode, type BattleMode } from '../settings';
import { TurnOrder, type TurnChip } from './TurnOrder';
import { allHexes, isConcealed, lineOfSight, squadVision, visionOf } from '../fight/sight';
import { cloneFight, living, terrainAt, unitAt, unitById, type FightState } from '../fight/state';
import { DEFAULT_ARENA, newArena, type ArenaConfig } from '../fight/testFight';
import { board as boardTheme, fight as fightTheme } from '../theme';
import { ArenaSetup } from './ArenaSetup';
import { FightOverlay, type AimView, type BlastView, type HazardView, type PickView, type PlanView, type UnitView } from './FightOverlay';
import { HexBoard, type HexBoardHandle } from './HexBoard';
import { Lanes, type LaneRow } from './Lanes';

// The test arena: plan each hero's 60-tick lane, press Go, then watch the round play out. The replay can be
// paused, stepped tick by tick, stepped back and played again before the next planning phase.

interface LogLine {
  id: number;
  text: string;
}

interface Replay {
  frames: Frame[];
  next: FightState;
  tick: number;
  /** Where the replay starts: -1 for a round, just before the turn's tick in turn order. */
  start: number;
  endTick: number;
  playing: boolean;
  /** In turn order: whose turn it was. */
  by?: string;
}

/** A fight in the battle system the player picked: turn order switches it over before anyone acts. A fight that is
 * already in turn order (one inside a corpse) stays so. */
function inMode(s: FightState, mode: BattleMode): FightState {
  return mode === 'turns' && !s.turns ? startTurns(s) : s;
}

/** The map with the fight's own ground laid over it: cut vines and drifting pollen show where the fight has them. */
function overMap(map: Board, fight: Board): Board {
  return makeBoard(map.cells.map((c) => cellAt(fight, c.hex) ?? c));
}

/** A why-not reason cut down to fit under a button label. The hint line has the full one. */
function shortReason(why: string): string {
  if (why.startsWith('Needs')) return why.split(',')[0];
  if (why.startsWith('Out of range')) return 'Out of range';
  if (why === 'No foe in sight') return 'None in sight';
  if (why === 'Nobody in reach') return 'Nobody near';
  if (why === 'Not at the edge') return 'Not at edge';
  if (why === 'Not in a doorway') return 'Not at a door';
  if (why === 'No vines in reach') return 'No vines';
  return why;
}
const LOG_LIMIT = 60;

function firstLivingHero(s: FightState): string | null {
  return living(s, 'hero')[0]?.id ?? null;
}

/**
 * A fight handed over by the overworld: the board is ready, there is no setup card, and when the fight ends
 * the player carries on from a single button that calls `onDone` with the final state.
 */
export interface FightSession {
  fight: FightState;
  seed: number;
  /** The first hint line. */
  intro: string;
  onDone(final: FightState): void;
  /** Called the moment a round is worked out, before its replay plays, so a death can be saved at once. */
  onProgress?(state: FightState): void;
  /** The foes the squad can see right now, by kind, so the journal gets an entry the first time each is seen (milestone 11). */
  onSeen?(kinds: KindId[]): void;
  /**
   * Runs on its own (milestone 9): the squad plans every round by a stance and the round plays when planned. The
   * player can change the stance, pull a hero back, retreat, step in for a round or take over for good.
   */
  auto?: boolean;
  /** What the button that leaves a finished fight says, where it differs: a retreat inside a corpse steps out of the chamber. */
  doneLabels?: Partial<Record<FightState['phase'], string>>;
  /** The fight is always in turn order (inside a corpse, milestone 13): the toggle is hidden. */
  turnsOnly?: boolean;
  /**
   * The map the fight plays on in place (milestone 13): drawn round the fight area, dimmed where it has been seen and
   * fogged where it has not. The fight's own board shares its hex coordinates.
   */
  map?: { board: Board; explored: string[] };
}

const DONE_LABEL: Record<FightState['phase'], string> = { plan: '', won: 'Walk on', lost: 'Continue', draw: 'Continue', retreated: 'Back to camp' };

export function FightScreen({ isDesktop, switcher, session }: { isDesktop: boolean; switcher?: ReactNode; session?: FightSession }) {
  const [config, setConfig] = useState<ArenaConfig>(DEFAULT_ARENA);
  const [seed, setSeed] = useState(session?.seed ?? 1);
  const [fight, setFight] = useState<FightState>(() => inMode(session?.fight ?? newArena(DEFAULT_ARENA, 1), loadBattleMode()));
  const [activeId, setActiveId] = useState<string | null>(() => (session ? firstLivingHero(session.fight) : 'hunter'));
  const [targetId, setTargetId] = useState<string | null>(null);
  /** The Bomb or Salve waiting for a tap on a hex or a hero. */
  const [tool, setTool] = useState<ActionId | null>(null);
  const [hint, setHint] = useState<string>(session?.intro ?? '');
  const [log, setLog] = useState<LogLine[]>([]);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  // Automatic fights (milestone 9).
  const [auto, setAuto] = useState(!!session?.auto);
  /** The test arena's own choice, so Fight again starts the same way. */
  const [arenaAuto, setArenaAuto] = useState(false);
  const [stance, setStance] = useState<Stance>('aggressive');
  const [heldBack, setHeldBack] = useState<string[]>([]);
  const [retreating, setRetreating] = useState(false);
  /** The player stepped in: the next round waits for them, then automatic play carries on. */
  const [steppingIn, setSteppingIn] = useState(false);
  const [warned, setWarned] = useState<string[]>([]);
  const [warning, setWarning] = useState<Warning | null>(null);
  /** Which round, stance and orders the plan on the board was made for. */
  const [plannedKey, setPlannedKey] = useState('');
  const nextLogId = useRef(1);
  const boardRef = useRef<HexBoardHandle>(null);
  const hexSize = isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone;

  const addLog = useCallback((lines: string[]) => {
    if (!lines.length) return;
    setLog((old) => [...lines.map((text) => ({ id: nextLogId.current++, text })).reverse(), ...old].slice(0, LOG_LIMIT));
  }, []);

  const planning = fight.phase === 'plan' && !replay && !setupOpen;
  /** While an automatic fight plays itself, the player does not edit the plan. */
  const autoLocked = auto && !steppingIn;
  // Turn order: only the unit whose clock is lowest acts, and a hero's turn waits for the player unless the fight runs itself.
  const turnsMode = !!fight.turns;
  const actor = turnsMode ? actorOf(fight) : undefined;
  const active = planning ? unitById(fight, turnsMode ? (actor?.side === 'hero' && !autoLocked ? actor.id : null) : activeId) : undefined;
  const activeHero = active?.alive && active.side === 'hero' ? active : undefined;

  // ---- what to draw ----
  const view = useMemo(() => (replay ? playbackAt(fight, replay.frames, replay.tick, fightTheme.shotLingerTicks) : null), [fight, replay]);

  // The ground as the replay stands: vines cut so far are cut, so sight and hiding follow them.
  const cutKey = (view?.cuts ?? []).map(hexKey).join('|');
  const boardNow = useMemo(() => (view?.cuts ?? []).reduce((b, h) => withTerrain(b, h, 'cutVines'), fight.board), [fight.board, cutKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const vision = useMemo(() => {
    if (fight.fog === false) return allHexes(boardNow);
    if (!view) return squadVision(fight);
    const viewers = fight.units.filter((u) => u.side === 'hero' && view.units[u.id]?.alive).map((u) => ({ hex: view.units[u.id].hex, kind: u.kind }));
    return visionOf(boardNow, viewers, fight.sightCap);
  }, [fight, view, boardNow]);
  const mapBoard = session?.map?.board;
  const mapExplored = session?.map?.explored;
  const explored = useMemo(() => new Set([...fight.explored, ...vision, ...(mapExplored ?? [])]), [fight.explored, vision, mapExplored]);
  // In place on a map: the whole map is drawn, with the fight's ground over it.
  const shownBoard = useMemo(() => (mapBoard ? overMap(mapBoard, boardNow) : boardNow), [mapBoard, boardNow]);

  const unitsBase: UnitView[] = fight.units.map((u) => {
    const r = view?.units[u.id];
    return { id: u.id, kind: u.kind, side: u.side, name: u.name, maxHp: u.maxHp, hex: r ? r.hex : u.hex, hp: r ? r.hp : u.hp, alive: r ? r.alive : u.alive, marked: view ? view.marked.includes(u.id) : u.marked, burning: r ? !!r.burning : !!u.burning };
  });
  // A creature hiding in vines is unseen unless a hero stands next to it or it has struck.
  const heroHexes = unitsBase.filter((u) => u.side === 'hero' && u.alive).map((u) => u.hex);
  const exposed = new Set(view ? view.exposed : fight.units.filter((u) => u.exposed).map((u) => u.id));
  const units: UnitView[] = unitsBase.map((u) => ({ ...u, hidden: u.side === 'foe' && u.alive && isConcealed(boardNow, u.kind, u.hex, exposed.has(u.id), heroHexes) }));
  const seenFoe = (id: string): boolean => {
    const v = units.find((u) => u.id === id);
    return !!v && v.alive && !v.hidden && vision.has(hexKey(v.hex));
  };

  // The journal: a foe counts as seen once the squad can see it, so a lynx hiding in the moss is not written up until it shows itself.
  const seenKey = [...new Set(units.filter((u) => u.side === 'foe' && seenFoe(u.id)).map((u) => u.kind))].sort().join(',');
  useEffect(() => {
    if (seenKey) session?.onSeen?.(seenKey.split(',') as KindId[]);
  }, [seenKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const marks = (view ? Object.values(view.windups) : living(fight, 'foe').flatMap((u) => (u.pending ? [{ hexes: u.pending.hexes, damage: u.pending.damage }] : [])))
    .map((m) => ({ ...m, hexes: m.hexes.filter((h) => vision.has(hexKey(h))) }))
    .filter((m) => m.hexes.length);

  const moves = activeHero && !tool ? allLegalMoves(fight, activeHero) : [];

  const plans: PlanView[] = planning
    ? living(fight, 'hero')
        .filter((u) => u.plan.length)
        .map((u) => {
          const path = planPath(u);
          return { id: u.id, kind: u.kind, path, ghost: path.length > 1 ? path[path.length - 1] : null };
        })
    : [];

  const aims: AimView[] = activeHero
    ? activeHero.plan.flatMap((a, i) => {
        const t = unitById(fight, a.target);
        const effect = ACTIONS[a.type].effect;
        if (!t?.alive || (effect !== 'shot' && effect !== 'mark' && effect !== 'heal')) return [];
        const from = posAfter(activeHero, i);
        return [{ key: `aim${i}`, from, to: t.hex, clear: effect === 'shot' ? lineOfSight(fight.board, from, t.hex) : true, kind: effect === 'shot' ? 'shot' : effect === 'mark' ? 'mark' : 'heal' } satisfies AimView];
      })
    : (view?.links ?? []).map((l) => ({ key: l.key, from: l.from, to: l.to, clear: true, kind: l.kind }));

  const hazards: HazardView[] = planning
    ? living(fight, 'hero').flatMap((u) => {
        const damage = terrainAt(fight.board, posAfter(u))?.hurts ?? 0;
        return damage ? [{ hex: posAfter(u), damage }] : [];
      })
    : [];
  const cutting = activeHero ? activeHero.plan.flatMap((a) => (ACTIONS[a.type].effect === 'cut' && a.at ? [a.at] : [])) : [];

  const blasts: BlastView[] = activeHero
    ? activeHero.plan.flatMap((a, i) => {
        if (ACTIONS[a.type].effect !== 'lob' || !a.at) return [];
        const hexes = [a.at, ...neighbors(a.at)].filter((h) => cellAt(fight.board, h));
        return [{ key: `blast${i}`, hexes, damage: ACTIONS[a.type].damage ?? 0 }];
      })
    : [];

  const picks: PickView[] =
    activeHero && tool
      ? ACTIONS[tool].effect === 'lob'
        ? bombHexes(fight, activeHero, tool).map((hex) => ({ hex, kind: 'bomb' as const }))
        : ACTIONS[tool].effect === 'cut'
          ? cutHexes(fight, activeHero, tool).map((hex) => ({ hex, kind: 'cut' as const }))
          : healTargets(fight, activeHero, tool).map((u) => ({ hex: u.hex, kind: 'heal' as const }))
      : [];

  // ---- lanes ----
  const laneRows: LaneRow[] = fight.units.map((u) => {
    const v = units.find((x) => x.id === u.id)!;
    const seen = u.side === 'hero' || !v.alive || seenFoe(u.id);
    // Before the replay a foe's lane shows what the squad can read: the attacks that start right away, and with a
    // living Hunter every later attack with its time. In the replay a foe's whole lane opens up while the squad sees it.
    const shown = u.side === 'hero' || (replay && seen) ? schedule(u.plan) : revealedPlan(fight, u);
    const blocks = shown.map((e) => ({ i: e.i, start: e.start, cost: e.cost, label: ACTIONS[e.action.type].short, effect: ACTIONS[e.action.type].effect }));
    let note = '';
    if (v.alive && u.side === 'hero' && planning) note = timeLeft(u) ? `Wait ${timeLeft(u)}` : '';
    else if (v.alive && u.side === 'foe' && UNIT_KINDS[u.kind].actions.length === 0) note = 'rooted';
    else if (v.alive && u.side === 'foe' && !seen) note = v.hidden && vision.has(hexKey(v.hex)) ? 'hiding' : 'in the fog';
    else if (v.alive && u.side === 'foe' && !replay) {
      const t = unitById(fight, intentOf(u));
      note = t ? `after the ${t.name}` : 'closing in';
    }
    const status = !v.alive ? 'down' : seen ? `${v.hp}/${u.maxHp}` : '?';
    return { id: u.id, name: u.name, side: u.side, status, alive: v.alive, blocks, note };
  });

  // ---- planning actions ----
  const edit = (fn: (s: FightState) => boolean): boolean => {
    const next = cloneFight(fight);
    if (!fn(next)) return false;
    setFight(next);
    return true;
  };

  const selectHero = (id: string) => {
    const u = unitById(fight, id);
    if (!u?.alive || u.side !== 'hero') return;
    if (turnsMode) {
      if (u !== activeHero) setHint(`The ${u.name} waits for its turn. Watch the turn order.`);
      return;
    }
    setActiveId(id);
    setTool(null);
    setHint(`Planning the ${u.name}. ${timeLeft(u)} ticks left.`);
  };

  const addShot = (type: ActionId) => {
    if (!activeHero) return;
    setTool(null);
    if (turnsMode) {
      heroTurn({ type, target: targetId ?? undefined });
      return;
    }
    const ok = edit((s) => addAction(s, unitById(s, activeHero.id)!, { type, target: targetId ?? undefined }));
    if (ok) setHint(`${ACTIONS[type].name} planned.`);
    else setHint(whyNot(fight, activeHero, type, targetId) ?? 'That does not fit.');
  };

  /** Bomb and Salve wait for a tap on the board: arm them, or put them away. */
  const armTool = (type: ActionId) => {
    if (!activeHero) return;
    if (tool === type) {
      setTool(null);
      setHint('');
      return;
    }
    const why = whyNot(fight, activeHero, type);
    if (why) return setHint(why);
    setTool(type);
    const effect = ACTIONS[type].effect;
    setHint(
      effect === 'lob'
        ? `Tap a lit hex to throw the ${ACTIONS[type].name}. It hits that hex and the six round it.`
        : effect === 'cut'
          ? 'Tap a lit patch of vines next to you to cut. Cut vines stop blocking sight and shots, so shoot through them next round.'
          : `Tap a lit hero to use the ${ACTIONS[type].name} on. It restores ${ACTIONS[type].heal} HP before damage lands.`,
    );
  };

  const undoLast = () => {
    if (!activeHero || autoLocked) return;
    edit((s) => undo(s, unitById(s, activeHero.id)!));
  };

  const removeFrom = (i: number) => {
    if (!activeHero || autoLocked) return;
    edit((s) => removeAction(s, unitById(s, activeHero.id)!, i));
  };

  const onTap = (h: Hex) => {
    if (!planning) return;
    if (autoLocked) return onLongPress(h);
    const there = unitAt(fight, h);
    if (tool && activeHero) {
      const def = ACTIONS[tool];
      if (turnsMode) {
        if (def.effect === 'lob' || def.effect === 'cut') heroTurn({ type: tool, at: h });
        else if (there && there.side === 'hero') heroTurn({ type: tool, target: there.id });
        else setHint('Tap one of the lit heroes, or tap the button again to put it away.');
        return;
      }
      if (def.effect === 'lob' || def.effect === 'cut') {
        const ok = edit((s) => addAction(s, unitById(s, activeHero.id)!, { type: tool, at: h }));
        if (ok) {
          setTool(null);
          setHint(`${def.name} planned.`);
        } else setHint(whyNot(fight, activeHero, tool, null, h) ?? 'That does not fit.');
      } else if (there && there.side === 'hero') {
        const ok = edit((s) => addAction(s, unitById(s, activeHero.id)!, { type: tool, target: there.id }));
        if (ok) {
          setTool(null);
          setHint(`${def.name} planned on the ${there.name}.`);
        } else setHint(whyNot(fight, activeHero, tool, there.id) ?? 'That does not fit.');
      } else setHint('Tap one of the lit heroes, or tap the button again to put it away.');
      return;
    }
    const move = moves.find((m) => hexEquals(m.to, h));
    // An ally who has planned to leave can be followed into its hex; any other ally hex picks that hero.
    if (there && there.side === 'hero' && there !== activeHero && !(move && there.plan.length)) return selectHero(there.id);
    if (move && activeHero && turnsMode) {
      heroTurn({ type: move.type, by: move.by });
      return;
    }
    if (move && activeHero) {
      edit((s) => addAction(s, unitById(s, activeHero.id)!, { type: move.type, by: move.by }));
      setHint(`${ACTIONS[move.type].name} planned.`);
      return;
    }
    if (there && there.side === 'foe' && seenFoe(there.id)) {
      const on = targetId === there.id ? null : there.id;
      setTargetId(on);
      setHint(on ? `Aiming at the ${there.name}. Add a shot or a Mark.` : 'Target cleared. Shots go at the nearest foe in sight.');
      return;
    }
    if (there === activeHero && activeHero) {
      setHint(`The ${activeHero.name}. ${timeLeft(activeHero)} ticks left. Tap a lit hex to move.`);
      return;
    }
    const cell = cellAt(fight.board, h);
    if (cell) setHint(vision.has(hexKey(h)) ? TERRAIN[cell.terrain].name : 'Fog. Nobody can see there.');
  };

  const onLongPress = (h: Hex) => {
    const there = units.find((u) => u.alive && hexEquals(u.hex, h));
    if (there && (there.side === 'hero' || seenFoe(there.id))) {
      setHint(`${there.name}, ${there.hp}/${there.maxHp}. ${UNIT_KINDS[there.kind].note}`);
      return;
    }
    const cell = cellAt(fight.board, h);
    if (!cell) return;
    const mark = marks.find((m) => m.hexes.some((x) => hexEquals(x, h)));
    const t = TERRAIN[cell.terrain];
    setHint(`${t.name}. ${t.note}${mark ? ` Marked: takes ${mark.damage} as next round starts.` : ''}`);
  };

  // ---- the replay ----
  const go = () => {
    if (!planning || turnsMode) return;
    const result = resolveRound(fight);
    session?.onProgress?.(result.state);
    const ended = result.state.phase !== 'plan';
    addLog([`Round ${fight.round}.`]);
    setHint('');
    setTool(null);
    setSteppingIn(false);
    setReplay({ frames: result.frames, next: result.state, tick: -1, start: -1, endTick: endTickOf(result.frames, ended), playing: true });
  };

  // ---- turn order: one action at a time ----
  /** Shows a turn that has been worked out: its replay plays at once, and the next turn follows when it is done. */
  const runTurn = (r: TurnResult) => {
    session?.onProgress?.(r.state);
    setHint('');
    setTool(null);
    const last = r.frames[r.frames.length - 1];
    setReplay({ frames: r.frames, next: r.state, tick: r.at - 1, start: r.at - 1, endTick: last.tick + TURNS.linger, playing: true, by: r.by });
  };
  /** The acting hero does what the player asked, if the rules allow it. */
  const heroTurn = (wish: TurnChoice): boolean => {
    if (!planning || !activeHero) return false;
    const c = heroChoice(fight, wish);
    if ('why' in c) {
      setHint(c.why);
      return false;
    }
    setSteppingIn(false);
    runTurn(takeTurn(fight, c.choice));
    return true;
  };

  const finishReplay = useCallback(
    (r: Replay) => {
      setReplay(null);
      setFight(r.next);
      setTargetId((t) => (unitById(r.next, t)?.alive ? t : null));
      setActiveId((id) => (unitById(r.next, id)?.alive ? id : firstLivingHero(r.next)));
      if (r.next.phase !== 'plan') addLog([outcomeLine(r.next)]);
      else if (r.next.turns) setHint('');
      else {
        const marked = living(r.next, 'foe').some((u) => u.pending);
        setHint(marked ? 'Hatched hexes get hit as the next round starts. Step off them first.' : 'Plan the next round.');
      }
    },
    [addLog],
  );

  // Log each tick group of the round as it is first played, once.
  const loggedUpTo = useRef(-2);
  useEffect(() => {
    if (!replay) {
      loggedUpTo.current = -2;
      return;
    }
    if (replay.tick <= loggedUpTo.current) return;
    const lines: string[] = [];
    for (const f of replay.frames) {
      if (f.tick <= loggedUpTo.current || f.tick > replay.tick) continue;
      lines.push(...playbackAt(fight, [f], f.tick).caption.map((t) => `Tick ${f.tick}: ${t}`));
    }
    loggedUpTo.current = replay.tick;
    addLog(lines);
  }, [replay, fight, addLog]);

  const playing = !!replay?.playing;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let acc = 0;
    let raf = 0;
    const loop = (now: number) => {
      acc += now - last;
      last = now;
      const steps = Math.floor(acc / FIGHT.replayTickMs);
      if (steps > 0) {
        acc -= steps * FIGHT.replayTickMs;
        setReplay((cur) => {
          if (!cur || !cur.playing) return cur;
          const tick = Math.min(cur.tick + steps, cur.endTick);
          return { ...cur, tick, playing: tick < cur.endTick };
        });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const togglePlay = () =>
    setReplay((cur) => {
      if (!cur) return cur;
      if (cur.playing) return { ...cur, playing: false };
      // Playing again from the very end starts the round over.
      return { ...cur, tick: cur.tick >= cur.endTick ? cur.start : cur.tick, playing: true };
    });
  const stepForward = () => setReplay((cur) => (cur ? { ...cur, playing: false, tick: nextStepTick(cur.frames, cur.tick, cur.endTick) } : cur));
  const stepBack = () => setReplay((cur) => (cur ? { ...cur, playing: false, tick: prevStepTick(cur.frames, cur.tick) } : cur));
  const replayAgain = () => setReplay((cur) => (cur ? { ...cur, tick: cur.start, playing: true } : cur));
  const continueOn = () => {
    const cur = replay;
    if (!cur) return;
    // Anything not yet played is logged first, so skipping ahead leaves the log whole.
    const lines: string[] = [];
    for (const f of cur.frames) if (f.tick > loggedUpTo.current) lines.push(...playbackAt(fight, [f], f.tick).caption.map((t) => `Tick ${f.tick}: ${t}`));
    addLog(lines);
    finishReplay(cur);
  };

  // ---- starting fights ----
  const start = (cfg: ArenaConfig, nextSeed: number, autoOn: boolean = arenaAuto) => {
    const s = inMode(newArena(cfg, nextSeed), loadBattleMode());
    setArenaAuto(autoOn);
    setAuto(autoOn);
    setStance('aggressive');
    setHeldBack([]);
    setRetreating(false);
    setSteppingIn(false);
    setWarned([]);
    setWarning(null);
    setPlannedKey('');
    setConfig(cfg);
    setSeed(nextSeed);
    setFight(s);
    setActiveId(firstLivingHero(s));
    setTargetId(null);
    setTool(null);
    setReplay(null);
    setSetupOpen(false);
    setLog([]);
    setHint(cfg.board === 'living' ? 'A new fight on the living field. Roots slow you, spores hurt, vines hide. Tap a lit hex to move.' : 'A new fight in the open field. Tap a lit hex to move, a foe to aim.');
  };
  const restart = () => start(config, seed + 1);

  // Start each fight with the squad in view. In place on a map, the middle of everyone in the fight; the map's box may
  // not have its final size on the first frame, so it is done again a moment later.
  useEffect(() => {
    const aim = () => {
      const inPlace = !!session?.map;
      const hs = (inPlace ? living(fight) : living(fight, 'hero')).map((u) => u.hex);
      if (!hs.length) return;
      const q = hs.reduce((n, h) => n + h.q, 0) / hs.length;
      const r = hs.reduce((n, h) => n + h.r, 0) / hs.length;
      boardRef.current?.focus(inPlace ? { q, r } : { q: q + 1, r: r - 2 });
    };
    const id = window.setTimeout(aim, 0);
    const again = window.setTimeout(aim, 120);
    return () => (window.clearTimeout(id), window.clearTimeout(again));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, hexSize]);

  // ---- automatic fights: plan each round for the heroes, show it a moment, then play it ----
  const planKey = `${fight.round}|${stance}|${heldBack.join(',')}|${retreating}`;
  useEffect(() => {
    if (turnsMode || !auto || !planning || warning) return;
    // Stepped in: the round is planned once for the player to edit, then left alone.
    if (steppingIn && plannedKey.startsWith(`${fight.round}|`)) return;
    if (plannedKey === planKey) return;
    if (!steppingIn) {
      const w = healthWarning(fight, warned);
      if (w) {
        setWarning(w);
        return;
      }
    }
    const next = cloneFight(fight);
    autoPlanHeroes(next, { stance, heldBack, retreat: retreating });
    setFight(next);
    setPlannedKey(planKey);
    setHint(
      steppingIn
        ? `You stepped in. Edit the plan, use a flask, then press Go. Automatic play carries on after.`
        : retreating
          ? (fight.exits ? 'Retreating: heading for a doorway out of the chamber.' : 'Retreating: heading for the edge of the board.')
          : `Round ${fight.round} planned, ${stance}${heldBack.length ? `, ${heldBack.length} held back` : ''}. Playing in a moment.`,
    );
  }, [turnsMode, auto, planning, warning, steppingIn, plannedKey, planKey, fight, warned, stance, heldBack, retreating]);

  const goRef = useRef(go);
  goRef.current = go;
  const finishRef = useRef(continueOn);
  finishRef.current = continueOn;
  useEffect(() => {
    if (turnsMode || !auto || !planning || steppingIn || warning || plannedKey !== planKey) return;
    const id = window.setTimeout(() => goRef.current(), AUTO.planMs);
    return () => window.clearTimeout(id);
  }, [turnsMode, auto, planning, steppingIn, warning, plannedKey, planKey]);

  // When a round has played out, rest a moment and carry on to the next.
  const replayDone = !!replay && !replay.playing && replay.tick >= replay.endTick;
  useEffect(() => {
    if (turnsMode || !auto || !replayDone) return;
    const id = window.setTimeout(() => finishRef.current(), AUTO.restMs);
    return () => window.clearTimeout(id);
  }, [turnsMode, auto, replayDone]);

  // Turn order: a turn's replay moves straight on to the next turn when it is done.
  useEffect(() => {
    if (!turnsMode || !replayDone) return;
    const id = window.setTimeout(() => finishRef.current(), TURNS.restMs);
    return () => window.clearTimeout(id);
  }, [turnsMode, replayDone]);

  // Turn order: creatures act by themselves after a short pause. So does a hero in a fight that runs itself, after the
  // health warning has had its say. A hero's turn otherwise waits for the player.
  const runTurnRef = useRef(runTurn);
  runTurnRef.current = runTurn;
  const actorId = actor?.id ?? null;
  useEffect(() => {
    if (!turnsMode || !planning || !actorId) return;
    const who = unitById(fight, actorId)!;
    if (who.side === 'foe') {
      const id = window.setTimeout(() => runTurnRef.current(foeTurn(fight)), TURNS.foeDelayMs);
      return () => window.clearTimeout(id);
    }
    if (!autoLocked || warning) return;
    const w = healthWarning(fight, warned);
    if (w) {
      setWarning(w);
      return;
    }
    setHint(retreating ? (fight.exits ? 'Retreating: heading for a doorway out of the chamber.' : 'Retreating: heading for the edge of the board.') : `The ${who.name}'s turn, ${stance}${heldBack.length ? `, ${heldBack.length} held back` : ''}.`);
    const id = window.setTimeout(() => runTurnRef.current(takeTurn(fight, autoHeroChoice(fight, { stance, heldBack, retreat: retreating }))), TURNS.heroDelayMs);
    return () => window.clearTimeout(id);
  }, [turnsMode, planning, actorId, fight, autoLocked, warning, warned, stance, heldBack, retreating]);

  /** Before anyone acts, the fight can switch between rounds and turn order. The choice is remembered for later fights. */
  const switchMode = () => {
    if (!notStarted(fight) || replay) return;
    const mode: BattleMode = turnsMode ? 'rounds' : 'turns';
    saveBattleMode(mode);
    setFight(mode === 'turns' ? startTurns(fight) : stopTurns(fight, planFoes));
    setTool(null);
    setPlannedKey('');
    setHint(BATTLE_MODES.find((m) => m.id === mode)!.note);
  };

  // ---- keys: Enter ends the turn, Escape drops the tool, the target or the last action, number keys pick heroes ----
  const keys = { go, undoLast, selectHero, continueOn, togglePlay, stepForward, stepBack, replayAgain, tool, targetId, heroes: fight.units.filter((u) => u.side === 'hero').map((u) => u.id) };
  const keyRef = useRef(keys);
  keyRef.current = keys;
  const replayOn = !!replay;
  const setupOn = setupOpen;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keyRef.current;
      if (setupOn) return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) return;
      if (replayOn) {
        if (e.key === 'Enter') {
          e.preventDefault();
          k.continueOn();
        } else if (e.key === ' ') {
          e.preventDefault();
          k.togglePlay();
        } else if (e.key === '.') k.stepForward();
        else if (e.key === ',') k.stepBack();
        else if (e.key === 'r' || e.key === 'R') k.replayAgain();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        k.go();
      } else if (e.key === 'Escape') {
        if (k.tool) setTool(null);
        else if (k.targetId) setTargetId(null);
        else k.undoLast();
      } else if (/^[1-9]$/.test(e.key)) {
        const id = k.heroes[Number(e.key) - 1];
        if (id) k.selectHero(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [replayOn, setupOn]);

  // ---- layout ----
  const overlay = (
    <FightOverlay
      board={shownBoard}
      hexSize={hexSize}
      units={units}
      vision={vision}
      explored={explored}
      marks={marks}
      activeId={activeHero?.id ?? null}
      targetId={planning ? targetId : null}
      moves={moves}
      plans={plans}
      aims={aims}
      blasts={blasts}
      picks={picks}
      cutting={cutting}
      cutDown={view?.cuts ?? []}
      hazards={hazards}
      drift={planning ? pollenNext(fight) : []}
      rim={planning && !fight.exits}
      exits={planning ? fight.exits : undefined}
      shots={view?.shots ?? []}
      strikes={view?.strikes ?? []}
      floaters={view?.floaters ?? []}
    />
  );

  // In turn order the buttons stay on the board between turns, for the hero whose turn comes next, so they do not jump about.
  const order = turnsMode ? turnOrder(fight) : [];
  const kitHero = turnsMode ? (activeHero ?? unitById(fight, order.find((o) => unitById(fight, o.id)?.side === 'hero')?.id)) : activeHero;
  const kitButtons = (kitHero ? kitHero.kit : []).filter((t) => ACTIONS[t].effect !== 'move').map((type) => {
    const def = ACTIONS[type];
    const why = activeHero ? whyNot(fight, activeHero, type, def.effect === 'shot' || def.effect === 'mark' ? targetId : null) : 'Pick a hero';
    const armed = tool === type;
    const left = kitHero ? stockLeft(kitHero, type) : Infinity;
    const sub = !planning || !activeHero ? (turnsMode ? `${def.cost} ticks` : '') : armed ? 'tap target' : why ? shortReason(why) : Number.isFinite(left) ? `${left} left, ${def.cost}` : `${def.cost} ticks`;
    const onClick = () => (def.effect === 'lob' || def.effect === 'heal' || def.effect === 'cut' ? armTool(type) : addShot(type));
    return (
      <button key={type} type="button" className={`act${armed ? ' is-armed' : ''}`} disabled={!planning || (!!why && !armed)} aria-pressed={armed} onClick={onClick} title={def.note}>
        <span className="act-name">{def.short}</span>
        <span className="act-sub">{sub}</span>
      </button>
    );
  });

  const atEnd = !!replay && replay.tick >= replay.endTick;

  // ---- the controls of an automatic fight: a stance, orders for single heroes, and a way to step in ----
  const pullBack = (id: string) => setHeldBack((cur) => (cur.includes(id) ? cur.filter((h) => h !== id) : [...cur, id]));
  /** Stepping in holds the plan on the board for the player to edit; handing back lets the timer play it. */
  const stepIn = (on: boolean) => {
    setSteppingIn(on);
    if (turnsMode) setHint(on ? 'You stepped in. The next hero turn waits for you, then the squad carries on by itself.' : 'Handed back.');
    else if (planning && plannedKey === planKey) setHint(on ? 'You stepped in. Edit the plan, use a flask, then press Go. Automatic play carries on after.' : 'Handed back. Playing in a moment.');
  };
  const takeOver = () => {
    setAuto(false);
    setSteppingIn(false);
    setWarning(null);
    setHint('You have the fight. Plan the round yourself.');
  };
  const autoBar = auto ? (
    <div className="auto-bar">
      <div className="fight-actions">
        {STANCES.map((st) => (
          <button key={st.id} type="button" className={`act${stance === st.id ? ' is-armed' : ''}`} aria-pressed={stance === st.id} title={st.note} onClick={() => setStance(st.id)}>
            <span className="act-name">{st.name}</span>
            <span className="act-sub">{stance === st.id ? 'stance' : 'switch'}</span>
          </button>
        ))}
        <button type="button" className={`act${retreating ? ' is-armed' : ''}`} aria-pressed={retreating} title={fight.exits ? 'Everyone heads for a doorway out of the chamber and the first there walks the squad out.' : 'Everyone heads for the edge of the board and the first there pulls the squad out.'} onClick={() => setRetreating((r) => !r)}>
          <span className="act-name">Retreat</span>
          <span className="act-sub">{retreating ? 'heading out' : fight.exits ? 'out the door' : 'to the edge'}</span>
        </button>
      </div>
      <div className="fight-actions">
        {living(fight, 'hero').map((u) => (
          <button key={u.id} type="button" className={`act${heldBack.includes(u.id) ? ' is-armed' : ''}`} aria-pressed={heldBack.includes(u.id)} title={`Keeps the ${u.name} clear of the foes. It only heals.`} onClick={() => pullBack(u.id)}>
            <span className="act-name">{u.name}</span>
            <span className="act-sub">{heldBack.includes(u.id) ? 'pulled back' : 'pull back'}</span>
          </button>
        ))}
        <button type="button" className={`act${steppingIn ? ' is-armed' : ''}`} aria-pressed={steppingIn} title="Plan the next round by hand, flasks included, then carry on automatically." onClick={() => stepIn(!steppingIn)}>
          <span className="act-name">Step in</span>
          <span className="act-sub">{steppingIn ? (turnsMode ? 'next turn' : 'next round') : turnsMode ? 'one turn' : 'one round'}</span>
        </button>
        <button type="button" className="act" title="Plan every round yourself from now on." onClick={takeOver}>
          <span className="act-name">Manual</span>
          <span className="act-sub">take over</span>
        </button>
      </div>
    </div>
  ) : null;

  /** Answers the health warning: the warned hero is not warned about again, and the player carries on, pulls the hero back or takes over. */
  const answerWarning = (how: 'watch' | 'pullBack' | 'takeOver') => {
    if (!warning) return;
    // One answer covers everyone who is in trouble right now, so two hurt heroes do not mean two cards in a row.
    setWarned((cur) => {
      const all = [...cur, warningKey(warning)];
      for (let w = healthWarning(fight, all); w; w = healthWarning(fight, all)) all.push(warningKey(w));
      return all;
    });
    setWarning(null);
    if (how === 'pullBack') setHeldBack((cur) => (cur.includes(warning.hero) ? cur : [...cur, warning.hero]));
    if (how === 'takeOver') takeOver();
  };

  const turnControls = (
    <>
      <div className="fight-actions">
        {kitButtons}
        <button type="button" className="act" disabled={!planning || !activeHero} title="Do nothing for a moment." onClick={() => heroTurn({ type: 'wait' })}>
          <span className="act-name">Wait</span>
          <span className="act-sub">{TURNS.waitCost} ticks</span>
        </button>
        {(session?.auto || arenaAuto) && (!auto || steppingIn) && (
          <button type="button" className="act" title="Let the squad take its turns again." onClick={() => (auto ? stepIn(false) : setAuto(true))}>
            <span className="act-name">Auto</span>
            <span className="act-sub">hand back</span>
          </button>
        )}
        {replay && (
          <button type="button" className="act" onClick={continueOn}>
            <span className="act-name">Skip</span>
          </button>
        )}
      </div>
      {autoBar}
    </>
  );

  const controls = turnsMode && (fight.phase === 'plan' || (replay && replay.next.phase === 'plan')) ? (
    turnControls
  ) : replay && auto ? (
    <>
      <div className="fight-actions">
        <button type="button" className="act" onClick={togglePlay}>
          <span className="act-name">{replay.playing ? 'Pause' : 'Play'}</span>
        </button>
        <button type="button" className="act" onClick={replayAgain}>
          <span className="act-name">Replay</span>
        </button>
        <button type="button" className="act act-go" onClick={continueOn}>
          <span className="act-name">{replay.next.phase === 'plan' ? 'Next' : 'Finish'}</span>
        </button>
      </div>
      {autoBar}
    </>
  ) : planning && autoLocked ? (
    <>
      <div className="fight-actions">
        <button type="button" className="act act-go" onClick={go}>
          <span className="act-name">Play now</span>
        </button>
      </div>
      {autoBar}
    </>
  ) : replay ? (
    <div className="fight-actions">
      <button type="button" className="act" onClick={togglePlay}>
        <span className="act-name">{replay.playing ? 'Pause' : 'Play'}</span>
      </button>
      <button type="button" className="act" onClick={stepBack} disabled={replay.tick < 0}>
        <span className="act-name">Back</span>
      </button>
      <button type="button" className="act" onClick={stepForward} disabled={atEnd}>
        <span className="act-name">Step</span>
      </button>
      <button type="button" className="act" onClick={replayAgain}>
        <span className="act-name">Replay</span>
      </button>
      <button type="button" className="act act-go" onClick={continueOn}>
        <span className="act-name">{replay.next.phase === 'plan' ? 'Next' : 'Finish'}</span>
      </button>
    </div>
  ) : fight.phase === 'plan' ? (
    <div className="fight-actions">
      {kitButtons}
      <button type="button" className="act" disabled={!activeHero?.plan.length} onClick={undoLast}>
        <span className="act-name">Undo</span>
      </button>
      {(session?.auto || arenaAuto) && (!auto || steppingIn) && (
        <button type="button" className="act" title="Let the squad plan the rounds again." onClick={() => (auto ? stepIn(false) : setAuto(true))}>
          <span className="act-name">Auto</span>
          <span className="act-sub">hand back</span>
        </button>
      )}
      <button type="button" className="act act-go" disabled={setupOpen} onClick={go}>
        <span className="act-name">Go</span>
      </button>
    </div>
  ) : (
    <div className="fight-actions">
      {session ? (
        <button type="button" className="act act-go" onClick={() => session.onDone(fight)}>
          <span className="act-name">{session.doneLabels?.[fight.phase] ?? DONE_LABEL[fight.phase]}</span>
        </button>
      ) : (
        <button type="button" className="act act-go" onClick={restart}>
          <span className="act-name">Fight again</span>
        </button>
      )}
    </div>
  );

  const actorSeen = !!actor && (actor.side === 'hero' || seenFoe(actor.id));
  const defaultHint = turnsMode
    ? activeHero
      ? `The ${activeHero.name}'s turn, tick ${fight.turns!.clocks[activeHero.id]}. One action: tap a lit hex to move, a foe to aim, or a button.`
      : actor && planning
        ? actorSeen
          ? `The ${actor.name}'s turn.`
          : 'Something moves where the squad cannot see.'
        : ''
    : activeHero
      ? `${activeHero.name}: tap a lit hex to move (solid Step, ringed Dash). Tap a foe to aim.`
      : '';
  const turnBy = replay?.by ? unitById(fight, replay.by) : undefined;
  const replayHint = view
    ? view.captionTick === null
      ? turnsMode
        ? ''
        : `Round ${fight.round}. Everyone starts together.`
      : `Tick ${view.captionTick}: ${view.caption.join(' ') || (turnBy && (turnBy.side === 'hero' || seenFoe(turnBy.id)) ? `The ${turnBy.name} acts.` : '')}`
    : '';
  const hintLine = (
    <p className="fight-hint" aria-live="polite">
      {replay ? replayHint : hint || defaultHint}
    </p>
  );

  const chips: TurnChip[] = order.map((o, i) => {
    const u = unitById(fight, o.id)!;
    const seen = u.side === 'hero' || seenFoe(u.id);
    return { key: `${i}${o.id}`, name: seen ? u.name : 'Unseen', side: u.side, at: o.at, strike: o.strike && seen, status: seen ? `${u.hp}/${u.maxHp}` : '' };
  });
  const lanes = turnsMode ? (
    <TurnOrder chips={chips} now={replay?.by ? replay.start + 1 : (order[0]?.at ?? fight.turns!.time)} />
  ) : (
    <Lanes
      rows={laneRows}
      activeId={activeHero?.id ?? null}
      playhead={replay ? Math.max(0, Math.min(replay.tick, FIGHT.roundTicks)) : null}
      onSelect={selectHero}
      onRemove={removeFrom}
    />
  );

  const ended = fight.phase !== 'plan' && !replay && !setupOpen;

  return (
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'} fight`}>
      <header className="topbar">
        <h1>Gardener of Giants</h1>
        {switcher}
        {auto && <span className="topbar-auto">Auto</span>}
        <span className="topbar-round">Round {fight.round}</span>
      </header>
      <main className="stage">
        <HexBoard ref={boardRef} board={shownBoard} hexSize={hexSize} selected={null} onTap={onTap} onLongPress={onLongPress} overlay={overlay} noHover={!planning} />
        {notStarted(fight) && !replay && !setupOpen && !session?.turnsOnly && (
          <button type="button" className={`mode-btn${turnsMode ? ' is-on' : ''}`} aria-pressed={turnsMode} title="Switch between simultaneous rounds and turn order. Only before anyone acts." onClick={switchMode}>
            Turn order: {turnsMode ? 'on' : 'off'}
          </button>
        )}
        {!setupOpen && !session && (
          <button type="button" className="setup-btn" onClick={() => setSetupOpen(true)} aria-label="Change who fights">
            Setup
          </button>
        )}
        {ended && (
          <div className="fight-end" role="dialog" aria-label="Fight over">
            <h2>{fight.phase === 'won' ? 'Won' : fight.phase === 'lost' ? 'Lost' : fight.phase === 'retreated' ? 'Retreated' : 'Called off'}</h2>
            <p>{outcomeLine(fight)}</p>
            {session ? (
              <div className="setup-go">
                <button type="button" className="act-go" onClick={() => session.onDone(fight)}>
                  {session.doneLabels?.[fight.phase] ?? DONE_LABEL[fight.phase]}
                </button>
              </div>
            ) : (
              <div className="setup-go">
                <button type="button" onClick={() => setSetupOpen(true)}>
                  Setup
                </button>
                <button type="button" className="act-go" onClick={restart}>
                  Fight again
                </button>
              </div>
            )}
          </div>
        )}
        {auto && warning && planning && (
          <div className="fight-end" role="dialog" aria-label="Health warning">
            <h2>{warning.kind === 'down' ? `${warning.name} fell` : `${warning.name} is hurt`}</h2>
            <p>
              {warning.kind === 'down'
                ? `The ${warning.name} is down for good. The fight goes on with whoever is left.`
                : `The ${warning.name} has ${warning.hp} of ${warning.maxHp} hit points left. Keep watching, pull the ${warning.name} back, or take over?`}
            </p>
            <div className="setup-go">
              <button type="button" onClick={() => answerWarning('watch')}>
                Keep watching
              </button>
              {warning.kind === 'hurt' && living(fight, 'hero').length > 1 && (
                <button type="button" onClick={() => answerWarning('pullBack')}>
                  Pull back
                </button>
              )}
              <button type="button" className="act-go" onClick={() => answerWarning('takeOver')}>
                Take over
              </button>
            </div>
          </div>
        )}
        {setupOpen && (
          <ArenaSetup config={config} canCancel={fight.phase === 'plan' || !!replay} onStart={(cfg, autoOn) => start(cfg, seed + 1, autoOn)} onCancel={() => setSetupOpen(false)} />
        )}
      </main>
      {isDesktop ? (
        <aside className="sidepanel">
          <section>
            <h2>{turnsMode ? 'Turn order' : 'Lanes'}</h2>
            {lanes}
          </section>
          <section>
            <h2>Plan</h2>
            {hintLine}
            {controls}
          </section>
          <section className="log">
            <h2>Log</h2>
            {log.length === 0 ? (
              <p className="muted">Nothing yet.</p>
            ) : (
              <ol>
                {log.map((line) => (
                  <li key={line.id}>{line.text}</li>
                ))}
              </ol>
            )}
          </section>
          {turnsMode ? (
            <p className="keys muted">
              Turn order: the unit with the lowest clock acts, one action at a time, and its cost goes on its clock. Click a lit hex to move, a foe to aim, or a button. Bomb, Salve and Cut wait for a click on the board. Enter skips a turn's replay. Right click for details.
            </p>
          ) : (
          <p className="keys muted">
            Click a lit hex to move, a foe to aim. Bomb, Salve and Cut wait for a click on the board. Retreat works from the dotted rim of the board. Enter plays the round, Escape drops the tool, the target or the last action, 1 to 3 pick heroes. In the replay: Space pauses,
            . and , step, R plays again, Enter goes on. Right click for details.
          </p>
          )}
        </aside>
      ) : (
        <footer className="bottombar fight-bottom">
          {lanes}
          {hintLine}
          {controls}
        </footer>
      )}
    </div>
  );
}
