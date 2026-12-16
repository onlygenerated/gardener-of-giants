import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { addXp, harvest, isGameOver, leaveCamp, progressOf, returnHome, wakeGarden, type CampState } from './camp/camp';
import { XP, canLevelUp, xpForFoes } from './camp/levels';
import { UNIT_KINDS, type KindId } from './fight/rules';
import { withHeroes, withMember, type OverworldState } from './overworld/world';
import { WORLD } from './overworld/map';
import { enterCorpse, newCorpse, walkOut, type Inside } from './corpse/corpse';
import { MOSSBACK_MAP, itemDef } from './corpse/mossback';
import { costText, type Cost, type ResourceId } from './camp/items';
import { buryFallen, clearGame, fightSeed, freshSnapshot, loadGame, saveGame, browserStore, type PendingFight, type Snapshot } from './save/save';
import { ENTRY_KINDS, addToBestiary, hasSeen, joinBrewer, linesFor, markSeen, type StoryState } from './story/story';
import { LOG_KEY, addPlayMs, endRun, loadLog, logFight, markEnded, newLog, saveLog, startGame, startRun, type BalanceLog } from './log/log';
import { reportFight, type FightInfo } from './log/report';
import type { FightState } from './fight/state';
import { layout } from './theme';
import { BoardScreen } from './ui/BoardScreen';
import { CampScreen } from './ui/CampScreen';
import { CorpseScreen } from './ui/CorpseScreen';
import { FightScreen } from './ui/FightScreen';
import { EndScreen } from './ui/EndScreen';
import { Journal } from './ui/Journal';
import { LabScreen } from './ui/LabScreen';
import { LogScreen } from './ui/LogScreen';
import { StoryCard } from './ui/StoryCard';
import { OverworldScreen } from './ui/OverworldScreen';
import { useMediaQuery } from './ui/useMediaQuery';

// The game is camp, the overworld and the Mossback (milestones 5, 6 and 8), saved by itself (milestone 7). Camp is home: the game opens there, the squad leaves
// it with the loadouts chosen there, and every way back from the overworld lands there. Fight and Board are the
// test screens from earlier milestones, and Lab is the room lab: a chosen squad straight into the Mossback, never saved.

type Screen = 'game' | 'fight' | 'board' | 'lab' | 'log';

const SCREENS: { id: Screen; label: string }[] = [
  { id: 'game', label: 'Game' },
  { id: 'fight', label: 'Fight' },
  { id: 'board', label: 'Board' },
  { id: 'lab', label: 'Lab' },
  { id: 'log', label: 'Log' },
];

const store = browserStore();
const logStore = browserStore(LOG_KEY);

export function App() {
  const isDesktop = useMediaQuery(`(min-width: ${layout.desktopMinWidth}px)`);
  // ?lab in the address opens the room lab (a test tool) straight away.
  const [screen, setScreen] = useState<Screen>(() => (new URLSearchParams(window.location.search).has('lab') ? 'lab' : 'game'));
  // The whole game is one snapshot, loaded from the save when there is one. `commit` changes it and, at a save
  // point, writes it. The ref keeps the latest copy so several changes in one event do not overwrite each other.
  const [game, setGame] = useState<Snapshot>(() => loadGame(store) ?? freshSnapshot());
  const live = useRef(game);
  const [note, setNote] = useState('');
  /** A line for the overworld when the squad has just walked out of the Mossback. */
  const [outNote, setOutNote] = useState('');
  /** Names of heroes who fell on this outing, for camp's welcome-home line. */
  const fallen = useRef<string[]>([]);
  const { camp, world, out, inside, corpse, story } = game;
  // The field journal (milestone 11): opened from the top bar, with a short toast when a creature is first written up.
  const [journalOpen, setJournalOpen] = useState(false);
  const [toast, setToast] = useState('');
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(id);
  }, [toast]);

  // The balance log (milestone 12): kept apart from the save, so a restart does not erase it. The play clock only
  // counts while the page is showing, and only re-renders anything while the Log screen is open.
  const liveLog = useRef<BalanceLog>(null as unknown as BalanceLog);
  if (!liveLog.current) liveLog.current = loadLog(logStore, Date.now());
  const [, bump] = useState(0);
  const updateLog = useCallback((change: (l: BalanceLog) => BalanceLog) => {
    liveLog.current = change(liveLog.current);
    saveLog(logStore, liveLog.current);
  }, []);
  useEffect(() => {
    let n = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      liveLog.current = addPlayMs(liveLog.current, 1000);
      n += 1;
      if (n % 10 === 0) saveLog(logStore, liveLog.current);
      if (screenRef.current === 'log') bump((x) => x + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);
  const screenRef = useRef<Screen>('game');
  screenRef.current = screen;

  const commit = useCallback((patch: Partial<Snapshot>, save = true) => {
    const next = { ...live.current, ...patch };
    live.current = next;
    setGame(next);
    if (save) saveGame(store, next);
  }, []);

  // Walking is not a save point; camp changes are.
  const setWorld = useCallback((w: OverworldState) => commit({ world: w }, false), [commit]);
  const setCamp = useCallback((c: CampState) => commit({ camp: c }), [commit]);
  const nextSeed = useCallback(() => {
    const fights = live.current.fights + 1;
    commit({ fights }, false);
    return fightSeed(fights);
  }, [commit]);
  const checkpoint = useCallback((w: OverworldState, fight: PendingFight | null) => commit({ world: w, fight }), [commit]);

  // ---- the story (milestone 11) ----
  const setStory = useCallback((next: StoryState) => commit({ story: next }, false), [commit]);
  /** Creatures the squad can see now. New ones go in the journal. Saved with the next save point. */
  const seeCreatures = useCallback(
    (kinds: KindId[]) => {
      const before = live.current.story;
      const after = addToBestiary(before, kinds);
      if (after === before) return;
      commit({ story: after }, false);
      const fresh = after.bestiary.filter((k) => !before.bestiary.includes(k)).map((k) => UNIT_KINDS[k].name);
      setToast(`Field journal: new entry, ${fresh.join(' and ')}`);
    },
    [commit],
  );
  /** The scene at the wilting garden is over: the Brewer joins the roster and the squad at level 1. Saved at once. */
  const brewerJoins = useCallback(() => {
    const g = live.current;
    commit({ camp: joinBrewer(g.camp), world: withMember(g.world, 'brewer'), story: markSeen(g.story, 'hook') });
  }, [commit]);

  /** A fight is over: it goes in the balance log, and a win hands experience to every hero still standing. */
  const fightDone = useCallback(
    (info: FightInfo, final: FightState) => {
      const r = reportFight(info, final);
      updateLog((l) => logFight(l, { ...r.entry, at: Date.now() }));
      if (r.entry.result !== 'won') return;
      const before = live.current.camp;
      const after = addXp(before, r.standing, xpForFoes(r.foes));
      if (after === before) return;
      commit({ camp: after }, false);
      const ready = r.standing.filter((h) => !canLevelUp(progressOf(before, h)) && canLevelUp(progressOf(after, h))).map((h) => UNIT_KINDS[h].name);
      if (ready.length) setToast(`${ready.join(' and ')} ${ready.length === 1 ? 'has' : 'have'} earned a level. Choose a path at camp.`);
    },
    [commit, updateLog],
  );

  /** A hero fell: gone from the squad and the roster at once, and saved, so a reload cannot undo it. */
  const onFallen = useCallback(
    (kinds: KindId[]) => {
      const names = kinds.filter((k) => live.current.camp.roster.includes(k)).map((k) => UNIT_KINDS[k].name);
      fallen.current.push(...names);
      const next = buryFallen(live.current, kinds);
      live.current = next;
      setGame(next);
      saveGame(store, next);
    },
    [],
  );

  // The end screen fixes the game's play time in the log (milestone 12).
  const reachedEnd = camp.hutBuilt && hasSeen(story, 'arrival');
  useEffect(() => {
    if (reachedEnd) updateLog(markEnded);
  }, [reachedEnd, updateLog]);

  const switcher = (
    <nav className="switcher" aria-label="Screens">
      {SCREENS.filter((s) => s.id !== 'log' || isDesktop || screen === 'log').map((s) => (
        <button key={s.id} type="button" className={screen === s.id ? 'is-on' : ''} aria-pressed={screen === s.id} onClick={() => setScreen(s.id)}>
          {s.label}
        </button>
      ))}
      <button type="button" className="journal-btn" onClick={() => setJournalOpen(true)}>
        Journal {story.bestiary.length}/{ENTRY_KINDS.length}
      </button>
    </nav>
  );

  const leave = () => {
    const outing = leaveCamp(camp);
    fallen.current = [];
    setNote('');
    setOutNote('');
    commit({ camp: outing.camp, world: withHeroes(world, outing.heroes, outing.leader), out: true, fight: null });
  };

  /** The squad is home: unused flasks go back, a fallen hero is gone from the roster for good. Saved at camp. */
  const home = useCallback(
    (back: OverworldState, line: string) => {
      const c = live.current.camp;
      const home = returnHome(c, back.squad.map((m) => ({ kind: m.kind, stock: m.gear?.stock })));
      // The garden yields once each time the squad comes home (milestone 12).
      const crop = back.squad.length ? harvest(home) : { camp: home, resin: 0 };
      const next = crop.camp;
      const lost = [...fallen.current, ...c.roster.filter((h) => !next.roster.includes(h)).map((h) => UNIT_KINDS[h].name)];
      fallen.current = [];
      const garden = crop.resin ? ` The garden yields ${crop.resin} amber resin.` : '';
      setNote(lost.length ? `${line} ${lost.join(' and ')} did not come back and is gone for good.${garden}` : `${line}${garden}`);
      commit({ camp: next, world: back, out: false, fight: null, inside: false });
    },
    [commit],
  );

  // ---- the Mossback ----
  /** The squad walks in at the belly mouth. Saved. */
  const enter = useCallback(() => {
    const g = live.current;
    const c = enterCorpse(g.world, g.corpse ?? newCorpse(fightSeed(g.fights) + 7));
    updateLog((l) => startRun(l, Date.now()));
    commit({ inside: true, corpse: c, fight: null });
  }, [commit, updateLog]);
  const setInside = useCallback((i: Inside) => commit({ world: i.world, corpse: i.corpse }, false), [commit]);
  const insideCheckpoint = useCallback((i: Inside) => commit({ world: i.world, corpse: i.corpse, fight: null }), [commit]);
  /** The squad walks out onto the hill, and what it carried goes to the stockpile. Saved. */
  const leaveCorpse = useCallback(
    (i: Inside) => {
      const r = walkOut(i.world, i.corpse, live.current.camp, WORLD.hill);
      const total: Cost = {};
      for (const id of r.items) for (const [k, n] of Object.entries(itemDef(id).gives ?? {}) as [ResourceId, number][]) total[k] = (total[k] ?? 0) + n;
      const arts = r.items.map((id) => itemDef(id).artifact).filter(Boolean);
      const got = [costText(total), ...arts].filter(Boolean).join(', ');
      setOutNote(got ? `The squad walked out of the Mossback. To the stockpile: ${got}.` : 'The squad walked out of the Mossback empty-handed.');
      // Finds carried out earn experience, and a cleared heart wakes the garden (milestone 12).
      const heart = MOSSBACK_MAP.chambers.find((c) => c.type === 'heart');
      let camp = addXp(r.camp, r.world.squad.map((m) => m.kind), r.items.length * XP.find);
      if (heart && r.corpse.cleared.includes(heart.id) && !camp.garden.awake) {
        camp = wakeGarden(camp);
        setOutNote((n) => `${n} The heart is cleared and the Mossback is quiet: it will be a garden. It yields amber resin each time the squad gets home.`);
      }
      updateLog((l) => endRun(l, Date.now(), 'walkedOut', i.corpse.entered.length));
      commit({ world: r.world, corpse: r.corpse, camp, inside: false, fight: null });
    },
    [commit, updateLog],
  );
  const lostInside = useCallback(
    (i: Inside) => {
      updateLog((l) => endRun(l, Date.now(), 'lost', i.corpse.entered.length));
      home({ ...i.world, squad: [] }, 'The squad was lost inside the Mossback, with everything it carried.');
    },
    [home, updateLog],
  );

  const startOver = () => {
    clearGame(store);
    updateLog((l) => startGame(l, Date.now()));
    fallen.current = [];
    setNote('');
    commit(freshSnapshot());
  };

  const frame = (node: ReactNode) => (
    <>
      {node}
      {journalOpen && <Journal story={story} onClose={() => setJournalOpen(false)} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );

  if (screen === 'fight') return <FightScreen isDesktop={isDesktop} switcher={switcher} />;
  if (screen === 'board') return <BoardScreen isDesktop={isDesktop} switcher={switcher} />;
  if (screen === 'lab') return <LabScreen isDesktop={isDesktop} switcher={switcher} />;
  if (screen === 'log') {
    return (
      <LogScreen
        isDesktop={isDesktop}
        switcher={switcher}
        log={liveLog.current}
        onClear={() => {
          updateLog(() => newLog(Date.now()));
          bump((x) => x + 1);
        }}
      />
    );
  }

  if (!out && isGameOver(camp)) {
    return frame(
      <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'}`}>
        <header className="topbar">
          <h1>Gardener of Giants</h1>
          {switcher}
        </header>
        <main className="stage">
          <div className="fight-end" role="dialog" aria-label="Game over">
            <h2>Game over</h2>
            <p>Every hero is down for good. Nobody waits at camp.</p>
            <div className="setup-go">
              <button type="button" className="act-go" onClick={startOver}>
                Start again
              </button>
            </div>
          </div>
        </main>
      </div>,
    );
  }

  if (out && inside && corpse) {
    return frame(
      <CorpseScreen
        isDesktop={isDesktop}
        switcher={switcher}
        inside={{ world, corpse }}
        setInside={setInside}
        onCheckpoint={insideCheckpoint}
        onFallen={onFallen}
        onWalkOut={leaveCorpse}
        onLost={lostInside}
        onSeen={seeCreatures}
        onFightEnd={fightDone}
      />,
    );
  }

  if (out) return frame(
      <OverworldScreen
        isDesktop={isDesktop}
        switcher={switcher}
        world={world}
        setWorld={setWorld}
        onHome={home}
        fight={game.fight}
        nextSeed={nextSeed}
        onCheckpoint={checkpoint}
        onFallen={onFallen}
        onEnter={enter}
        beenInside={!!corpse?.entered.length}
        note={outNote}
        story={story}
        roster={camp.roster}
        onStory={setStory}
        onJoinBrewer={brewerJoins}
        onSeen={seeCreatures}
        onFightEnd={fightDone}
      />,
    );

  // The guest hut is built: the Spotter walks in and the squad talks, then the first chapter ends (milestone 12).
  const arriving = camp.hutBuilt && !hasSeen(story, 'arrival');
  const ending = camp.hutBuilt && hasSeen(story, 'arrival') && !hasSeen(story, 'ending');
  if (ending) {
    return frame(
      <EndScreen
        isDesktop={isDesktop}
        switcher={switcher}
        camp={camp}
        story={story}
        log={liveLog.current}
        onKeepPlaying={() => commit({ story: markSeen(live.current.story, 'ending') })}
        onNewGame={startOver}
        onLog={() => setScreen('log')}
      />,
    );
  }
  return frame(
    <CampScreen
      isDesktop={isDesktop}
      onLog={() => setScreen('log')}
      switcher={switcher}
      camp={camp}
      setCamp={setCamp}
      note={note}
      onLeave={leave}
      onNewGame={startOver}
      overlay={
        arriving ? (
          <StoryCard title="A guest at camp" lines={linesFor('arrival', camp.roster)}>
            <div className="setup-go">
              <button type="button" className="act-go" onClick={() => commit({ story: markSeen(live.current.story, 'arrival') })}>
                Welcome the Spotter
              </button>
            </div>
          </StoryCard>
        ) : null
      }
    />,
  );
}
