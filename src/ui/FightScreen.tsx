import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TERRAIN } from '../board/terrain';
import { hexEquals, hexKey, type Hex } from '../hex/hex';
import { intentOf } from '../fight/ai';
import { frameLines, outcomeLine } from '../fight/describe';
import { addAction, allLegalMoves, planPath, posAfter, removeAction, schedule, timeLeft, undo, whyNot } from '../fight/plan';
import { resolveRound, type Frame } from '../fight/resolve';
import { ACTIONS, FIGHT, UNIT_KINDS, type ActionId } from '../fight/rules';
import { lineOfSight, squadVision, visionOf } from '../fight/sight';
import { cellAt } from '../board/board';
import { cloneFight, living, unitAt, unitById, type FightState } from '../fight/state';
import { newTestFight } from '../fight/testFight';
import { board as boardTheme, fight as fightTheme } from '../theme';
import { FightOverlay, type AimView, type FloaterView, type MarkView, type PlanView, type ShotView, type UnitView } from './FightOverlay';
import { HexBoard, type HexBoardHandle } from './HexBoard';
import { Lanes, type LaneRow } from './Lanes';

// The milestone 2 test fight: plan each hero's 60-tick lane, press Go, watch the round play out.

interface LogLine {
  id: number;
  text: string;
}

interface Replay {
  frames: Frame[];
  next: FightState;
  tick: number;
  endTick: number;
  units: Record<string, { hex: Hex; hp: number; alive: boolean }>;
  marks: Record<string, MarkView>;
  shots: (ShotView & { tick: number })[];
  strikes: { tick: number; hexes: Hex[] }[];
  floaters: (FloaterView & { tick: number })[];
}

const SHOTS: ActionId[] = ['quick', 'aimed'];

/** A why-not reason cut down to fit under a button label. The hint line has the full one. */
function shortReason(why: string): string {
  if (why.startsWith('Needs')) return why.split(',')[0];
  if (why.startsWith('Out of range')) return 'Out of range';
  if (why === 'No foe in sight') return 'None in sight';
  return why;
}
const LOG_LIMIT = 40;

function firstLivingHero(s: FightState): string | null {
  return living(s, 'hero')[0]?.id ?? null;
}

export function FightScreen({ isDesktop, switcher }: { isDesktop: boolean; switcher: ReactNode }) {
  const [seed, setSeed] = useState(1);
  const [fight, setFight] = useState<FightState>(() => newTestFight(1));
  const [activeId, setActiveId] = useState<string | null>('hunter');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [hint, setHint] = useState<string>('');
  const [log, setLog] = useState<LogLine[]>([]);
  const [replay, setReplay] = useState<Replay | null>(null);
  const nextLogId = useRef(1);
  const boardRef = useRef<HexBoardHandle>(null);
  const hexSize = isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone;

  const addLog = useCallback((lines: string[]) => {
    if (!lines.length) return;
    setLog((old) => [...lines.map((text) => ({ id: nextLogId.current++, text })).reverse(), ...old].slice(0, LOG_LIMIT));
  }, []);

  const planning = fight.phase === 'plan' && !replay;
  const active = planning ? unitById(fight, activeId) : undefined;
  const activeHero = active?.alive && active.side === 'hero' ? active : undefined;

  // ---- what to draw ----
  const vision = useMemo(() => {
    if (!replay) return squadVision(fight);
    const viewers = fight.units.filter((u) => u.side === 'hero' && replay.units[u.id]?.alive).map((u) => ({ hex: replay.units[u.id].hex, kind: u.kind }));
    return visionOf(fight.board, viewers);
  }, [fight, replay]);
  const explored = useMemo(() => new Set([...fight.explored, ...vision]), [fight.explored, vision]);

  const units: UnitView[] = fight.units.map((u) => {
    const r = replay?.units[u.id];
    return { id: u.id, kind: u.kind, side: u.side, name: u.name, maxHp: u.maxHp, hex: r ? r.hex : u.hex, hp: r ? r.hp : u.hp, alive: r ? r.alive : u.alive };
  });

  const marks: MarkView[] = (replay ? Object.values(replay.marks) : living(fight, 'foe').flatMap((u) => (u.pending ? [{ hexes: u.pending.hexes, damage: u.pending.damage }] : [])))
    .map((m) => ({ ...m, hexes: m.hexes.filter((h) => vision.has(hexKey(h))) }))
    .filter((m) => m.hexes.length);

  const moves = activeHero ? allLegalMoves(fight, activeHero) : [];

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
        if (ACTIONS[a.type].effect !== 'shot' || !t?.alive) return [];
        const from = posAfter(activeHero, i);
        return [{ key: `aim${i}`, from, to: t.hex, clear: lineOfSight(fight.board, from, t.hex) }];
      })
    : [];

  // ---- lanes ----
  const laneRows: LaneRow[] = fight.units.map((u) => {
    const view = units.find((v) => v.id === u.id)!;
    const seen = u.side === 'hero' || !view.alive || vision.has(hexKey(view.hex));
    // Before the replay a foe's lane shows only what the squad knows: a strike set up last round.
    // In the replay a foe's lane opens up while the squad can see it.
    const shown = u.side === 'hero' || (replay && seen) ? u.plan : u.plan.filter((a) => ACTIONS[a.type].effect === 'strike');
    const blocks = schedule(u.plan)
      .filter((e) => shown.includes(e.action))
      .map((e) => ({ i: e.i, start: e.start, cost: e.cost, label: ACTIONS[e.action.type].short, effect: ACTIONS[e.action.type].effect }));
    let note = '';
    if (view.alive && u.side === 'hero' && planning) note = timeLeft(u) ? `Wait ${timeLeft(u)}` : '';
    else if (view.alive && u.side === 'foe' && !seen) note = 'in the fog';
    else if (view.alive && u.side === 'foe' && !replay) {
      const t = unitById(fight, intentOf(u));
      note = t ? `after the ${t.name}` : 'closing in';
    }
    const status = !view.alive ? 'down' : seen ? `${view.hp}/${u.maxHp}` : '?';
    return { id: u.id, name: u.name, side: u.side, status, alive: view.alive, blocks, note };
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
    setActiveId(id);
    setHint(`Planning the ${u.name}. ${timeLeft(u)} ticks left.`);
  };

  const addShot = (type: ActionId) => {
    if (!activeHero) return;
    const ok = edit((s) => addAction(s, unitById(s, activeHero.id)!, { type, target: targetId ?? undefined }));
    if (ok) setHint(`${ACTIONS[type].name} planned.`);
    else setHint(whyNot(fight, activeHero, type, targetId) ?? 'That does not fit.');
  };

  const undoLast = () => {
    if (!activeHero) return;
    edit((s) => undo(s, unitById(s, activeHero.id)!));
  };

  const removeFrom = (i: number) => {
    if (!activeHero) return;
    edit((s) => removeAction(s, unitById(s, activeHero.id)!, i));
  };

  const onTap = (h: Hex) => {
    if (!planning) return;
    const there = unitAt(fight, h);
    const move = moves.find((m) => hexEquals(m.to, h));
    // An ally who has planned to leave can be followed into its hex; any other ally hex picks that hero.
    if (there && there.side === 'hero' && there !== activeHero && !(move && there.plan.length)) return selectHero(there.id);
    if (move && activeHero) {
      edit((s) => addAction(s, unitById(s, activeHero.id)!, { type: move.type, by: move.by }));
      setHint(`${ACTIONS[move.type].name} planned.`);
      return;
    }
    if (there && there.side === 'foe' && vision.has(hexKey(h))) {
      const on = targetId === there.id ? null : there.id;
      setTargetId(on);
      setHint(on ? `Aiming at the ${there.name}. Add a Quick or Aimed shot.` : 'Target cleared. Shots go at the nearest foe in sight.');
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
    if (there && (there.side === 'hero' || vision.has(hexKey(h)))) {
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
    if (!planning) return;
    const result = resolveRound(fight);
    const last = result.frames[result.frames.length - 1];
    const ended = result.state.phase !== 'plan';
    const init: Replay['units'] = {};
    for (const u of fight.units) init[u.id] = { hex: u.hex, hp: u.hp, alive: u.alive };
    const marksInit: Record<string, MarkView> = {};
    for (const u of fight.units) if (u.alive && u.pending) marksInit[u.id] = { hexes: u.pending.hexes, damage: u.pending.damage };
    addLog([`Round ${fight.round}.`]);
    setHint('');
    setReplay({
      frames: result.frames,
      next: result.state,
      tick: -1,
      endTick: ended && last ? last.tick + 14 : FIGHT.roundTicks + 4,
      units: init,
      marks: marksInit,
      shots: [],
      strikes: [],
      floaters: [],
    });
  };

  const finishReplay = useCallback(
    (r: Replay) => {
      setReplay(null);
      setFight(r.next);
      setTargetId((t) => (unitById(r.next, t)?.alive ? t : null));
      setActiveId((id) => (unitById(r.next, id)?.alive ? id : firstLivingHero(r.next)));
      if (r.next.phase !== 'plan') addLog([outcomeLine(r.next)]);
      else {
        const marked = living(r.next, 'foe').some((u) => u.pending);
        setHint(marked ? 'Hatched hexes get hit as the next round starts. Step off them first.' : 'Plan the next round.');
      }
    },
    [addLog],
  );

  const replayRef = useRef<Replay | null>(null);
  replayRef.current = replay;
  const running = !!replay;

  useEffect(() => {
    if (!running) return;
    const t0 = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      const cur = replayRef.current;
      if (!cur) return;
      const tick = Math.floor((now - t0) / FIGHT.replayTickMs);
      if (tick !== cur.tick) {
        if (tick >= cur.endTick) {
          finishReplay(cur);
          return;
        }
        const next: Replay = { ...cur, tick, units: { ...cur.units }, marks: { ...cur.marks } };
        const lines: string[] = [];
        for (const f of cur.frames) {
          if (f.tick <= cur.tick || f.tick > tick) continue;
          for (const [id, a] of Object.entries(f.after)) next.units[id] = a;
          for (const w of f.windups) next.marks[w.by] = { hexes: w.hexes, damage: ACTIONS[ACTIONS[w.type].strike!].damage ?? 0 };
          for (const st of f.strikes) {
            delete next.marks[st.by];
            next.strikes = [...next.strikes, { tick: f.tick, hexes: st.hexes }];
            next.floaters = [...next.floaters, ...st.hits.map((h) => ({ key: `fl${f.tick}${h.id}${st.by}`, tick: f.tick, hex: f.after[h.id].hex, text: `-${h.damage}` }))];
          }
          const side = (id: string) => fight.units.find((u) => u.id === id)?.side ?? 'foe';
          next.shots = [
            ...next.shots,
            ...f.shots.map((sh) => ({ key: `sh${f.tick}${sh.by}`, tick: f.tick, from: sh.from, angle: sh.angle, length: sh.length, side: side(sh.by), hit: !!sh.hit })),
          ];
          next.floaters = [
            ...next.floaters,
            ...f.shots.filter((sh) => sh.hit).map((sh) => ({ key: `fl${f.tick}${sh.by}`, tick: f.tick, hex: f.after[sh.hit!].hex, text: `-${sh.damage}` })),
          ];
          for (const id of f.fell) delete next.marks[id];
          lines.push(...frameLines(f, fight));
        }
        const linger = fightTheme.shotLingerTicks;
        next.shots = next.shots.filter((s) => tick - s.tick < linger);
        next.strikes = next.strikes.filter((s) => tick - s.tick < linger);
        next.floaters = next.floaters.filter((s) => tick - s.tick < linger * 2);
        replayRef.current = next;
        setReplay(next);
        addLog(lines);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, finishReplay, addLog, fight]);

  const skip = () => {
    const cur = replayRef.current;
    if (!cur) return;
    addLog(cur.frames.filter((f) => f.tick > cur.tick).flatMap((f) => frameLines(f, fight)));
    finishReplay(cur);
  };

  const restart = () => {
    const s = seed + 1;
    setSeed(s);
    setFight(newTestFight(s));
    setActiveId('hunter');
    setTargetId(null);
    setReplay(null);
    setLog([]);
    setHint('A new test fight. The creatures start in the fog to the north.');
  };

  // Start each fight with the squad in view: on a phone the arena can be taller than the screen.
  const squadKey = `${seed}`;
  useEffect(() => {
    const id = window.setTimeout(() => {
      const hs = living(fight, 'hero').map((u) => u.hex);
      if (!hs.length) return;
      // Two rows above the squad's middle (q + 1 keeps the same x), so the ground ahead shows too.
      boardRef.current?.focus({ q: hs.reduce((n, h) => n + h.q, 0) / hs.length + 1, r: hs.reduce((n, h) => n + h.r, 0) / hs.length - 2 });
    }, 0);
    return () => window.clearTimeout(id);
  }, [squadKey, hexSize]);

  // ---- keys: Enter ends the turn, Escape drops the target or the last action, number keys pick heroes ----
  const keyActions = useRef({ go, undoLast, selectHero, skip, clearTarget: () => setTargetId(null), targetId, heroes: [] as string[] });
  keyActions.current = { go, undoLast, selectHero, skip, clearTarget: () => setTargetId(null), targetId, heroes: fight.units.filter((u) => u.side === 'hero').map((u) => u.id) };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keyActions.current;
      if (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (replayRef.current) k.skip();
        else k.go();
      } else if (e.key === 'Escape') {
        if (k.targetId) k.clearTarget();
        else k.undoLast();
      } else if (/^[1-9]$/.test(e.key)) {
        const id = k.heroes[Number(e.key) - 1];
        if (id) k.selectHero(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- layout ----
  const overlay = (
    <FightOverlay
      board={fight.board}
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
      shots={replay?.shots ?? []}
      strikes={replay?.strikes.map((s) => s.hexes) ?? []}
      floaters={replay?.floaters ?? []}
    />
  );

  const shotButtons = SHOTS.map((type) => {
    const why = activeHero ? whyNot(fight, activeHero, type, targetId) : 'Pick a hero';
    return (
      <button key={type} type="button" className="act" disabled={!planning || !!why} onClick={() => addShot(type)}>
        <span className="act-name">{ACTIONS[type].short}</span>
        <span className="act-sub">{why && planning ? shortReason(why) : `${ACTIONS[type].cost} ticks`}</span>
      </button>
    );
  });

  const controls = replay ? (
    <div className="fight-actions">
      <span className="replay-note">Round {fight.round}, tick {Math.max(0, Math.min(replay.tick, FIGHT.roundTicks - 1))}</span>
      <button type="button" onClick={skip}>
        Skip
      </button>
    </div>
  ) : fight.phase === 'plan' ? (
    <div className="fight-actions">
      {shotButtons}
      <button type="button" className="act" disabled={!activeHero?.plan.length} onClick={undoLast}>
        <span className="act-name">Undo</span>
      </button>
      <button type="button" className="act act-go" onClick={go}>
        <span className="act-name">Go</span>
      </button>
    </div>
  ) : (
    <div className="fight-actions">
      <button type="button" className="act act-go" onClick={restart}>
        <span className="act-name">Fight again</span>
      </button>
    </div>
  );

  const defaultHint = activeHero
    ? `${activeHero.name}: tap a lit hex to move (solid Step, ringed Dash). Tap a foe to aim.`
    : '';
  const hintLine = <p className="fight-hint" aria-live="polite">{replay ? '' : hint || defaultHint}</p>;

  const lanes = (
    <Lanes
      rows={laneRows}
      activeId={activeHero?.id ?? null}
      playhead={replay ? Math.max(0, Math.min(replay.tick, FIGHT.roundTicks)) : null}
      onSelect={selectHero}
      onRemove={removeFrom}
    />
  );

  const ended = fight.phase !== 'plan' && !replay;

  return (
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'} fight`}>
      <header className="topbar">
        <h1>Gardener of Giants</h1>
        {switcher}
        <span className="topbar-round">Round {fight.round}</span>
      </header>
      <main className="stage">
        <HexBoard ref={boardRef} board={fight.board} hexSize={hexSize} selected={null} onTap={onTap} onLongPress={onLongPress} overlay={overlay} noHover={!planning} />
        {ended && (
          <div className="fight-end" role="dialog" aria-label="Fight over">
            <h2>{fight.phase === 'won' ? 'Won' : fight.phase === 'lost' ? 'Lost' : 'Called off'}</h2>
            <p>{outcomeLine(fight)}</p>
            <button type="button" onClick={restart}>
              Fight again
            </button>
          </div>
        )}
      </main>
      {isDesktop ? (
        <aside className="sidepanel">
          <section>
            <h2>Lanes</h2>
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
          <p className="keys muted">Click a lit hex to move, a foe to aim. Enter plays the round, Escape drops the target or the last action, 1 and 2 pick heroes. Right click for details.</p>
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
