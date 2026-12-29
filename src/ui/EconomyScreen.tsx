import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { terrainOf, withGround } from '../board/board';
import { TERRAIN } from '../board/terrain';
import type { Inside } from '../corpse/corpse';
import { leaderTurn } from '../corpse/dungeon';
import { knownOf, estimateOf, needsOf, titleOf, whereOf } from '../econ/advisor';
import { ECON, spotDef, SIZES, type Amounts } from '../econ/data';
import { enter, foeHarder, foeHealth, siteHealth, siteHarder, foodLeft, foodNames, goOn, hasWon, haul, isWon, kindOf, leave, mapOf, roomsToWin, see, stairsBlock, takeStairs, worthLine, worthOf } from '../econ/inside';
import {
  atBase, atCamp, buildOutpost, clearNow, dayOf, field, healthNow, healthOf, findOf, giantAt, isOver, needsClearing, nameOf, newEcon, outpostBlock,
  isCleared, keepersOf, leftAt, nameAt, placeHere, roads, route, squadOf, step, strengthOf, type Econ,
} from '../econ/economy';
import { clearedLayers, dangerOf, depthDef, depthOf, isOverrun, layerWaits } from '../econ/depths';
import { findName } from '../econ/sites';
import { carried } from '../corpse/corpse';
import { LAYOUT, hexOf, worldOf, type Place } from '../econ/world';
import { FIRST, type Person } from '../econ/people';
import { FIRST_ORDERS, answer, drive, handBack, runOn, sendIn, takeOver, type Orders } from '../econ/squad';
import { hexEquals, hexKey, type Hex } from '../hex/hex';
import { freshSeed } from '../lab/lab';
import { OVERWORLD } from '../overworld/map';
import { useKept, usePart, usePaused, useStage, useWas } from '../notes/scene';
import { record } from '../notes/trail';
import { board as boardTheme } from '../theme';
import type { PlaceView } from './canvas/views';
import { Harvest, harvestLines, KnownPlaces, Leftovers, PlaceCard, Yield, exactLine } from './EconPlaces';
import { CraftScreen, CreaturesScreen, EconMenu, HeroScreen } from './EconHeroes';
import { Face, PeopleScreen, PeopleSub, SetOutScreen, VisitorSheet } from './EconPeople';
import { Glyph } from './EconIcons';
import { AskCard, OrdersCard, SquadHealth, WatchBar, type Speed } from './EconSquad';
import { CorpseScreen, type LevelWays, type Pilot } from './CorpseScreen';
import { BuildScreen, CampFrame, CampHome, CampSub, FixSheet, RestSheet, Sheet, StoresScreen, type CampView } from './EconCamp';
import { DaysScreen, NewsBanner, StopCard } from './EconNews';
import { Find, InsideStrip, StoresStrip, Supplies, TestBox } from './EconStores';
import { HexBoard, type CanvasLayers, type TapPoint } from './HexBoard';
import { namedAt } from './canvas/names';
import { addRun, averageOf, dayFrom, readRuns, type Run } from '../econ/runs';
import { nextNews, resultLines, tellNews, waitDays, type News } from '../econ/news';
import { linesOf, revealTalk, storyDue, STORY } from '../econ/story';
import { isFirstGiant, revealDue, revealed } from '../econ/reveal';
import { GiantReveal } from './GiantReveal';
import { isUnreadable, loadGame, saveGame, savePoint, type GameStore } from '../save/game';
import { browserStore } from '../save/save';
import { NotesMenu } from './Notes';
import { Lines } from './Stats';
import { MapShell, RoundButton, type Hint } from './MapShell';

// The game: one big overland under fog, with camp, ordinary places and giants' corpses. Each is walked and fought through
// on the old campaign's corpse screen. The rules are in src/econ/. On the front page it saves by itself (src/save/game.ts)
// and has its story cards. The Lab's sandbox is the same game with nothing saved: it is kept while the page is open. The
// test tools, off until switched on in the menu, add exact numbers, hidden names and shortcuts, all in dashed blue.
// Without them the screen shows only what a player would know.

/** The Lab's throwaway game. */
let kept: Econ | null = null;
/** The test tools, in the game and in the Lab. */
const keptTest = { game: new URLSearchParams(location.search).has('playtest'), lab: new URLSearchParams(location.search).has('playtest') };

/** How things stood when the squad went in, to say afterwards what it came to. */
interface Before {
  turn: number;
  log: number;
  people: Person[];
  find: ReturnType<typeof findOf>;
  /** What the squad carried out. Nothing when nobody came back. */
  got: Amounts;
  /** The food in it, by name. */
  foods?: string[];
  /** Something was cleared: the place, or a new level of it. */
  won: boolean;
  /** Who the squad was, when it went through the place by itself. */
  own?: Person[];
  /** How long it really took. */
  run?: Run;
}
type Card = { kind: 'place' | 'orders'; place: Place } | { kind: 'done'; place: Place; before: Before };

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  /** Where the game is saved. None for the Lab's sandbox. */
  store?: GameStore;
  /** From the sandbox, back to the room lab's own card. */
  onLab?(): void;
}

const nothing = () => {};
const FIRST_HINT = 'Scouts have looked over the land within a day of camp. Tap a place to hear what they think.';
/** The list while the page is open. A PR preview has no browser storage, so there it goes no further. */
let keptRuns: Run[] | null = null;
const RUNS_KEY = 'gardener-of-giants/economy-runs';
/** Time inside counts while the page shows and the last touch is no older than this, so a phone left on the table does not. */
const IDLE_MS = 60_000;
/** The visit being timed: which one, and the time on the screen so far. */
let visit = { key: '', ms: 0 };
/** How long the squad plays on between two looks at the map, when skipping. */
const SKIP_MS = 60;
const minutes = (ms: number) => `${(ms / 60_000).toFixed(1)} min`;
const ENDS = { cleared: 'cleared', left: 'walked out', lost: 'nobody came back' };
/** What a find inside a place is worth at camp. */
const WORTH = { words: worthLine, lines: (item: string) => harvestLines(worthOf(item)).map((x) => ({ ...x, name: findName(item) ?? x.name })) };
const KEYS = LAYOUT.hexes.map(hexKey);
const ALL = new Set(KEYS);
const round = (n: number, places = 2) => String(Math.round(n * 10 ** places) / 10 ** places);
const startSeed = () => Math.floor(Number(new URLSearchParams(location.search).get('seed'))) || freshSeed();

/** The playtest view's list of real visits, newest first, and the day they ask for. */
function RunLog({ runs, onClear }: { runs: Run[]; onClear(): void }) {
  const average = (name: string, giant: boolean) => {
    const a = averageOf(runs, giant);
    return (
      <div>
        {name}: {a ? `${Math.round(a.turns)} turns, ${minutes(a.ms)} on average, ${a.count} cleared` : 'none cleared yet'}
      </div>
    );
  };
  const day = dayFrom(runs);
  return (
    <TestBox className="econ-mono econ-runs">
      <b>Your runs</b>
      {average('Giants', true)}
      {average('Ordinary places', false)}
      <div>
        A day is {ECON.turnsPerDay} turns. {day === null ? 'Clear a giant to see what your runs ask for.' : `Your giants ask for ${day}.`}
      </div>
      {runs.length > 0 && (
        <>
          <ol>
            {[...runs].reverse().map((r, i) => (
              <li key={runs.length - i}>
                {r.name}: {r.turns} turns, {minutes(r.ms)}, {ENDS[r.end]}
              </li>
            ))}
          </ol>
          <button type="button" onClick={(e) => (e.stopPropagation(), onClear())}>
            Clear this list
          </button>
        </>
      )}
    </TestBox>
  );
}

export function EconomyScreen({ isDesktop, switcher, store, onLab }: Props) {
  const { replay } = useStage();
  const paused = usePaused();
  const [saved] = useState(() => (store && !replay ? loadGame(store) : null));
  const [unreadable, setUnreadable] = useState(() => !!store && !replay && isUnreadable(store));
  const [s, setS] = useKept<Econ>('econ.s', () => (store ? saved?.s : kept) ?? newEcon(startSeed()));
  /** The story cards already shown. */
  const [told, setTold] = useKept<string[]>('econ.told', () => saved?.told ?? []);
  const world = worldOf(s.seed);
  const [goal, setGoal] = useState<number | null>(null);
  const [card, setCard] = useKept<Card | null>('econ.card', null);
  /** The camp screen that is open, or null for the map. */
  const [view, setView] = useKept<CampView | null>('econ.view', () => (store && atCamp(s) && !isOver(s) ? 'home' : null));
  /** Whose page is open, and the screen it was opened from. */
  const [hero, setHero] = useKept<{ id: string; from: CampView }>('econ.hero', { id: FIRST[0].id, from: 'people' });
  /** A way back from the stores: to the map when the strip there opened them. */
  const [fromMap, setFromMap] = useKept('econ.fromMap', false);
  const [sheet, setSheet] = useKept<'rest' | 'fix' | 'visitor' | null>('econ.sheet', null);
  /** Days of a wait still to go, when a stop card came in between. */
  const [waiting, setWaiting] = useKept('econ.waiting', 0);
  /** The orders the squad got last, how fast it is watched, and whether the player takes the lead on its next turn. */
  const [orders, setOrders] = useKept<Orders>('econ.orders', () => saved?.orders ?? FIRST_ORDERS);
  const [speed, setSpeed] = useKept<Speed>('econ.speed', 1);
  const [taking, setTaking] = useState(false);
  /** The level the squad comes to on its way all the way out of a mine or a great tree, and which visit it is. */
  const [goingOut, setGoingOut] = useState('');
  const [test, setTest] = useKept('econ.test', store ? keptTest.game : keptTest.lab);
  const [lifted, setLifted] = useKept('econ.lifted', false);
  const reveal = test && lifted;
  const [hint, setHintNow] = useKept<Hint>('econ.hint', () => ({ text: s.turn ? '' : FIRST_HINT, n: 0 }));
  const setHint = useCallback((text: string) => setHintNow((h) => ({ text, n: h.n + 1 })), []);
  useEffect(() => {
    if (replay) return;
    if (!store) kept = s;
    keptTest[store ? 'game' : 'lab'] = test;
  }, [s, test, replay, store]);

  // Saving. `latest` only ever holds a game that has been on the screen, so one that breaks it is not saved.
  const latest = useRef({ s, orders, told });
  useEffect(() => {
    latest.current = { s, orders, told };
  }, [s, orders, told]);
  const point = goal === null ? savePoint(s) : 'walking';
  useEffect(() => {
    if (!store || replay) return;
    const save = () => saveGame(store, latest.current);
    if (point !== 'walking') save();
    const hidden = () => document.hidden && save();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', save);
    };
  }, [point, orders, told, store, replay]);
  // To another screen and back: the game goes on where it was.
  useEffect(() => () => {
    if (store && !replay) saveGame(store, latest.current);
  }, [store, replay]);
  const logged = useRef(s.log.length);
  useEffect(() => {
    for (const l of s.log.slice(logged.current)) record(l.text);
    logged.current = s.log.length;
  }, [s.log]);

  // The playtest view's record of how long real visits take.
  const [runs, setRuns] = useState<Run[]>(() => (keptRuns ??= readRuns(browserStore(RUNS_KEY).read())));
  const keepRuns = (next: Run[]) => {
    setRuns(next);
    if (replay) return;
    keptRuns = next;
    browserStore(RUNS_KEY).write(JSON.stringify(next));
  };
  const visitKey = s.inside ? `${s.seed}:${s.inside.place}:${s.inside.since.turn}` : '';
  const wasVisit = useWas<typeof visit>('econ.visit');
  usePart('econ.visit', () => ({ ...visit }));
  useEffect(() => {
    if (!visitKey || paused) return;
    if (visit.key !== visitKey) visit = wasVisit?.key === visitKey ? { ...wasVisit } : { key: visitKey, ms: 0 };
    let last = Date.now();
    let touched = last;
    const touch = () => (touched = Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      if (!document.hidden && now - touched < IDLE_MS) visit.ms += Math.min(now - last, 2000);
      last = now;
    }, 500);
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
    };
  }, [visitKey, paused, wasVisit]);

  const keepers = useMemo(() => keepersOf(s), [s]);
  const fromCamp = useMemo(() => field(s, [world.camp]).dist, [s, world]);
  const camp = atCamp(s);
  const here = placeHere(s);
  const over = isOver(s);

  // What the player has not been told yet, one at a time. News from inside a place waits for the result card to close.
  const news = useMemo(() => (s.inside || over || card?.kind === 'done' ? null : nextNews(s)), [s, over, card]);
  const stop = news?.where === 'stop' ? news : null;
  const needs = useMemo(() => needsOf(s).length, [s]);

  const arrive = (at: Econ) => {
    const p = placeHere(at);
    if (atCamp(at)) setView('home');
    else if (p) setCard({ kind: 'place', place: p });
  };

  // One step at a time toward the goal, on a steady beat. The way is worked out again each step, as new ground shows.
  useEffect(() => {
    if (goal === null || paused || stop) return;
    const id = window.setTimeout(() => {
      const way = s.at === goal ? null : route(s, goal);
      const next = way ? step(s, way[0]) : s;
      if (next === s) {
        setGoal(null);
        return;
      }
      setS(next);
      const found = world.places.filter((p) => next.explored[p.at] && !s.explored[p.at]).length;
      if (found) setHint(found === 1 ? 'Something new in the distance.' : `${found} new places in the distance.`);
      if (next.at === goal) {
        setGoal(null);
        arrive(next);
      }
    }, OVERWORLD.stepMs);
    return () => window.clearTimeout(id);
  }, [goal, s, paused, !stop]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (v: CampView) => {
    setGoal(null);
    setCard(null);
    setFromMap(view === null);
    setView(v);
  };
  const openHero = (id: string) => {
    setHero({ id, from: view ?? 'people' });
    setView('hero');
  };
  const closeCamp = () => {
    setView(null);
    setSheet(null);
  };
  const restFor = (days: number) => {
    const { s: next, left } = waitDays(s, days);
    setS(next);
    setWaiting(left);
    setSheet(null);
  };

  const go = (to: number) => {
    closeCamp();
    setCard(null);
    setHint('');
    if (to === s.at) {
      setGoal(null);
      arrive(s);
      return;
    }
    if (route(s, to)) setGoal(to);
    else {
      setGoal(null);
      setHint('No way there yet.');
    }
  };
  const openPlace = (p: Place) => {
    closeCamp();
    setGoal(null);
    setCard({ kind: 'place', place: p });
  };

  // ---- news ----
  /** The stop card's button: to the place it is about, and for someone who left, to camp. */
  const goLabel = (n: News) => (!n.place ? (camp ? 'See People' : 'Go to camp') : s.at === n.place.at ? 'See this place' : 'Go there');
  const goTo = (n: News) => {
    setS(tellNews(s, n));
    setWaiting(0);
    if (n.place) go(n.place.at);
    else if (camp) open('people');
    else go(world.camp);
  };
  const carryOn = (n: News) => {
    const told = tellNews(s, n);
    if (!waiting) return setS(told);
    // The rest of the wait, up to the next thing that stops it.
    const { s: next, left } = waitDays(told, waiting);
    setS(next);
    setWaiting(left);
  };
  const openNews = (n: News) => {
    setS(tellNews(s, n));
    if (n.place) return openPlace(n.place);
    if (n.kind === 'visitor' || n.kind === 'worn') {
      setGoal(null);
      setSheet(n.kind === 'visitor' ? 'visitor' : 'fix');
      return;
    }
    if (n.kind === 'skill' && n.who) {
      setGoal(null);
      setCard(null);
      openHero(n.who);
    } else open(n.kind === 'hungry' ? 'stores' : n.kind === 'made' ? 'craft' : 'people');
  };

  // A tap on a place says what is known of it. A tap on open ground walks there.
  const onTap = (hex: Hex, at?: TapPoint) => {
    if (card || over) return;
    // A place's name stands under its hex, on other ground, and opens it just the same.
    const named = at && !places.some((v) => hexEquals(v.hex, hex)) ? namedAt(places, at, at.size, at.tilt) : undefined;
    if (named) hex = named.hex;
    const i = LAYOUT.index(hex.q, hex.r);
    const p = world.places[world.placeAt[i]];
    if (p && (test || s.explored[i])) {
      setGoal(null);
      setCard({ kind: 'place', place: p });
    } else if (s.explored[i]) go(i);
    else setHint('Nobody has seen that yet.');
  };

  // ---- the map ----
  const explored = useMemo(() => (reveal ? ALL : new Set(KEYS.filter((_, i) => s.explored[i] || (test && world.placeAt[i] >= 0)))), [reveal, test, world, s.explored]);
  const tracks = useMemo(() => roads(s), [s.holdings, s.outposts, s.explored]); // eslint-disable-line react-hooks/exhaustive-deps
  const roadHexes = useMemo(() => tracks.map((t) => t.map(hexOf)), [tracks]);
  const board = useMemo(() => withGround(world.board, roadHexes.flat().map((h) => [h, 'meadow'] as const)), [world, roadHexes]);
  const strength = strengthOf(s);
  const places = useMemo(() => {
    const out: PlaceView[] = [{ hex: hexOf(world.camp), sprite: 'camp', label: 'Camp', calling: false }];
    for (const p of world.places) {
      const known = knownOf(s, p);
      if (known === 'unseen' && !test) continue;
      const outpost = s.outposts.includes(p.at);
      const giant = giantAt(s, p);
      const vague = known === 'unseen' || known === 'unknown';
      const guess = estimateOf(s, p);
      const cleared = known === 'cleared';
      out.push({
        hex: hexOf(p.at),
        sprite: giant ? (cleared ? giant.sprite : 'heart') : spotDef(p.spot!).sprite,
        outpost,
        label: vague ? '' : `${p.spot === 'garden' ? 'Garden' : titleOf(s, p)}${layerWaits(s, p) ? ` · ${depthDef(p)!.way}` : isOverrun(s, p) ? ' · overrun' : cleared ? ' ✓' : guess?.size && p.size !== 1 ? ` · ${guess.size.toLowerCase()}` : ''}`,
        calling: false,
        unknown: vague,
        giant: !!giant && !cleared && !vague,
        scale: giant && !cleared && !vague ? 1.3 : 1,
        test: test && !cleared ? exactLine(s, p) : undefined,
      });
    }
    // Larger markers last, so they lie over their neighbors.
    return out.sort((a, b) => (a.scale ?? 1) - (b.scale ?? 1));
  }, [test, world, s.holdings, s.depths, s.outposts, s.explored, s.read, s.visited, s.items]); // eslint-disable-line react-hooks/exhaustive-deps
  const slideMs = OVERWORLD.stepMs + OVERWORLD.slideOverlapMs;
  const shown = squadOf(s).map(kindOf);
  const scene: CanvasLayers = {
    explored,
    // All the squad knows is clear: no ground is out of its reach.
    vision: explored,
    deepFog: 1,
    units: !shown.length ? [] : [{ id: 'squad', kind: shown[0], side: 'hero', name: squadOf(s).map((x) => x.name).join(', '), hex: hexOf(s.at), hp: 1, maxHp: 1, alive: true, party: shown, bars: shown.map(() => 1) }],
    slide: { ms: slideMs, ease: 'linear' },
    places,
    roads: roadHexes,
    path: goal !== null ? [s.at, ...(route(s, goal) ?? [])].map(hexOf) : [],
    pathEnd: false,
  };

  // ---- the cards ----
  const placesScreen = () => {
    const steps = field(s, [s.at]).dist;
    const far = (p: Place) => (steps[p.at] < 0 ? 999 : steps[p.at]);
    const shown = world.places.filter((p) => s.explored[p.at]).sort((a, b) => far(a) - far(b));
    const away = (p: Place) => `${whereOf(s, p, fromCamp[p.at])}.${p.at === s.at ? ' You are here.' : steps[p.at] < 0 ? ' No way there yet.' : ''}`;
    return <KnownPlaces s={s} places={shown} test={test} away={away} onOpen={openPlace} onView={setView} />;
  };

  const newGame = () => {
    setGoal(null);
    setCard(null);
    closeCamp();
    setWaiting(0);
    setS(newEcon(freshSeed()));
    setTold([]);
    if (store) {
      setView('home');
      setHint(FIRST_HINT);
    } else setHint('A new land, with the giants dealt out again.');
  };

  const placeCard = (p: Place) => {
    return (
      <PlaceCard
        s={s}
        p={p}
        test={test}
        fromCamp={fromCamp[p.at]}
        way={p.at !== s.at && !!route(s, p.at)}
        onClose={() => setCard(null)}
        onGo={() => go(p.at)}
        onClear={(sure) => {
          if (!sure) {
            setCard(null);
            setS(enter(s));
            return;
          }
          setS(clearNow(s));
          setCard({ kind: 'done', place: p, before: { turn: s.turn, log: s.log.length, people: s.people, find: findOf(s, p), got: leftAt(s, p), foods: foodLeft(s, p), won: true } });
        }}
        onChange={setS}
        onSend={() => setCard({ kind: 'orders', place: p })}
        onOutpost={() => setS(buildOutpost(s))}
        onRest={() => setSheet('rest')}
        onPeople={() => open('people')}
      />
    );
  };

  /** Nobody is left. The only way on is a new game. */
  const overCard = (crew?: ReactNode) => {
    const cleared = world.places.filter((p) => isCleared(s, p));
    const giants = cleared.filter((p) => p.corpse !== undefined).length;
    return (
      <div className="fight-end econ-card" role="dialog" aria-label="Game over">
        <h2>The camp stands empty</h2>
        <p>Everyone went in, and nobody came out. The moss will have the huts by spring.</p>
        {crew}
        <Lines
          lines={[
            { glyph: 'sun', name: 'Days', value: dayOf(s) },
            { glyph: 'heart', name: 'Giants cleared', value: giants },
            { glyph: 'tabJournal', name: 'Other places', value: cleared.length - giants },
          ]}
        />
        <div className="setup-go">
          <button type="button" className="act-go" onClick={newGame}>
            New game
          </button>
        </div>
      </div>
    );
  };

  const doneCard = (p: Place, before: Before) => {
    const { won } = before;
    // How everyone came out who went in by themselves.
    const crew = before.own && <SquadHealth title="The squad" all={before.own.map((who) => ({ who, now: s.people.some((x) => x.id === who.id) ? healthNow(s, who) : 0, of: healthOf(s, who) }))} />;
    // The squad is where it went in, unless nobody came out.
    const back = s.at === p.at;
    const title = won ? `${p.spot ? nameAt(p, clearedLayers(s, p)) : titleOf(s, p)} cleared` : back ? 'The squad came out again' : 'Nobody came back';
    if (over) return overCard(crew);
    return (
      <div className="fight-end econ-card" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <p className="setup-lead">It is day {dayOf(s)}.</p>
        {crew}
        {back && <Harvest title="Harvested" a={before.got} foods={before.foods} none="Nothing" />}
        {won && before.find && (
          <div className="st-block">
            <div className="st-head">
              <h3>Found</h3>
            </div>
            <Find item={before.find} />
          </div>
        )}
        {back && <Leftovers s={s} p={p} />}
        {won && <Yield s={s} p={p} keepers={keepers} title="Expected Daily Yield" />}
        {resultLines(s, before.log, !!before.own).map((text, i) => (
          <p key={i}>{text}</p>
        ))}
        {test && (
          <TestBox className="econ-mono">
            {s.turn - before.turn} turns = {round((s.turn - before.turn) / ECON.turnsPerDay)} d · food {s.stores.food} · people {before.people.length} to {s.people.length}
            {before.run && ` · you took ${before.run.turns} turns in ${minutes(before.run.ms)}`}
            {p.spot && ` · ${SIZES[p.size].name.toLowerCase()}`} · weapon power {strength}
          </TestBox>
        )}
        <div className="setup-go">
          {back && (
            <button type="button" onClick={() => setCard(null)}>
              Stay here
            </button>
          )}
          {won && !outpostBlock(s) && (
            <button type="button" onClick={() => setCard({ kind: 'place', place: p })}>
              Outpost
            </button>
          )}
          <button type="button" className="act-go" onClick={() => go(world.camp)}>
            {back ? 'Head home' : 'To camp'}
          </button>
        </div>
      </div>
    );
  };

  const testSwitch = (
    // The menu stays open, so the tools can be seen to come and go.
    <button type="button" className="menu-item" aria-pressed={test} onClick={(e) => (e.stopPropagation(), setTest(!test))}>
      Test tools: {test ? 'on' : 'off'}
    </button>
  );
  const menu = (
    <EconMenu saves={!store ? 'sandbox' : store.lasting ? 'yes' : 'no'} onNew={newGame}>
      <h3>For testing</h3>
      {testSwitch}
      {/* The switcher has the notes too. */}
      {!test && <NotesMenu />}
      {test && (
        <TestBox className="econ-test-buttons">
          {switcher}
          {onLab && (
            <button type="button" onClick={onLab}>
              Back to the room lab
            </button>
          )}
          <button type="button" aria-pressed={lifted} onClick={() => setLifted(!lifted)}>
            Whole map: {lifted ? 'on' : 'off'}
          </button>
        </TestBox>
      )}
      {test && <RunLog runs={runs} onClear={() => keepRuns([])} />}
    </EconMenu>
  );
  const dock = goal !== null ? (
    <RoundButton icon="stop" label="Stop walking" onClick={() => setGoal(null)} />
  ) : card || view || over ? null : (
    <>
      <RoundButton icon="home" label={`${camp ? 'Camp' : 'Go home to camp'}${needs ? `, ${needs} need you` : ''}`} badge={needs || undefined} onClick={() => go(world.camp)} />
      {here && <RoundButton icon="reach" label={titleOf(s, here)} onClick={() => setCard({ kind: 'place', place: here })} />}
      <RoundButton icon="mark" label="Places" onClick={() => open('places')} />
    </>
  );
  const away = !camp;
  const who = s.people.find((x) => x.id === hero.id);
  const campScreen = view && (
    <CampFrame
      view={view}
      title={{ home: 'Camp', stores: 'Stores', setout: 'Set out', people: 'People', hero: who?.name ?? '', build: 'Build', craft: 'Build', days: 'Journal', creatures: 'Journal', places: 'Journal' }[view]}
      sub={view === 'home' ? <CampSub s={s} /> : view === 'people' ? <PeopleSub s={s} /> : undefined}
      onBack={view === 'hero' ? () => setView(hero.from) : view === 'stores' || view === 'setout' ? () => (fromMap ? closeCamp() : setView('home')) : undefined}
      onView={(v) => (setFromMap(false), setView(v))}
      onMap={away && view !== 'home' && !(view === 'stores' && fromMap) ? closeCamp : undefined}
      needs={needs}
      menu={menu}
      foot={
        view === 'setout' ? (
          <div className="cs-buttons">
            <button type="button" className="cs-amber" onClick={closeCamp}>
              Leave camp
            </button>
          </div>
        ) : view === 'home' && (
          <div className="cs-buttons">
            {atBase(s) && (
              <button type="button" onClick={() => setSheet('rest')}>
                <Glyph id="sun" size={20} /> Wait a day
              </button>
            )}
            {away && (
              <button type="button" onClick={() => go(world.camp)}>
                Go home
              </button>
            )}
            <button type="button" className="cs-amber" onClick={() => (away ? closeCamp() : setView('setout'))}>
              {away ? 'Back to the map' : 'Set out'}
            </button>
          </div>
        )
      }
    >
      {view === 'home' && <CampHome s={s} test={test} onView={(v) => (setFromMap(false), setView(v))} onFix={() => setSheet('fix')} onVisitor={() => setSheet('visitor')} onHero={openHero} onPlace={openPlace} onWait={restFor} onChange={setS} />}
      {view === 'stores' && <StoresScreen s={s} test={test} />}
      {view === 'setout' && <SetOutScreen s={s} onView={(v) => (setFromMap(false), setView(v))} onChange={setS} onHero={openHero} />}
      {view === 'people' && <PeopleScreen s={s} onChange={setS} onHero={openHero} />}
      {view === 'hero' && who && <HeroScreen key={who.id} s={s} who={who} onChange={setS} />}
      {view === 'days' && <DaysScreen s={s} onView={setView} />}
      {view === 'creatures' && <CreaturesScreen s={s} onView={setView} />}
      {view === 'build' && <BuildScreen s={s} onView={setView} onChange={setS} />}
      {view === 'craft' && <CraftScreen s={s} onView={setView} onChange={setS} />}
      {view === 'places' && placesScreen()}
    </CampFrame>
  );

  // A story card waits until the squad stands still and has seen what it brought back.
  const story = store && !unreadable && goal === null && !stop && card?.kind !== 'done' ? storyDue(s, told) : null;

  /** A banner waits for whatever covers the screen and asks something first. */
  const banner = news && !stop && !story && !sheet ? news : null;

  // ---- inside a place ----
  if (s.inside) {
    const stay = s.inside;
    const p = world.places[stay.place];
    const map = mapOf(s, p);
    const danger = dangerOf(s, p, stay.level);
    const { found } = depthOf(s, p);
    const words = depthDef(p);
    const got = haul(stay.now);
    const { auto } = stay;
    const lookBack = revealDue(s) ? giantAt(s, p)! : null;
    const out = (end: Run['end'], turns: number, got: Amounts = {}, foods: string[] = []) => {
      const run: Run = { seed: s.seed, place: p.id, name: nameOf(s, p), giant: p.corpse !== undefined, turns, ms: visit.ms, end };
      // The record is of how long places take the player.
      if (!auto) keepRuns(addRun(runs, run));
      setCard({ kind: 'done', place: p, before: { ...stay.since, find: findOf(s, p), got, foods, ...(auto ? { own: stay.since.people.filter((x) => x.job === 'trip') } : { run }), won: end === 'cleared' } });
    };
    const move = (i: Inside) => setS((cur) => goOn(cur, i));
    const walkOut = (last: Econ) => {
      const { now, acts } = last.inside!;
      setS(leave(last));
      out(hasWon(last) ? 'cleared' : 'left', acts, haul(now), foodNames(carried(now.corpse)));
    };
    const levels: LevelWays | undefined = words && found > 1
      ? {
          back: stay.level > 1 ? words.back : undefined,
          on: stay.level < found ? { go: words.go, block: stairsBlock(s) } : undefined,
          leaving: goingOut === `${stay.since.turn}:${stay.level}`,
          take: (i, way, leaving) => {
            setGoingOut(leaving ? `${stay.since.turn}:${stay.level + way}` : '');
            setS((cur) => takeStairs(goOn(cur, i), way));
          },
        }
      : undefined;
    const take = () => {
      setTaking(false);
      setS((cur) => takeOver(cur));
    };
    const pilot: Pilot | undefined = !auto?.on
      ? undefined
      : {
          speed,
          doing: taking ? 'You lead from the next turn' : auto.rest ? `Resting, ${auto.rest} turns left` : auto.doing,
          card: auto.ask && <AskCard s={s} onAnswer={(a) => setS((cur) => answer(cur, a))} onTake={take} />,
          dock: !auto.ask && <WatchBar speed={speed} taking={taking} onSpeed={setSpeed} onTake={() => setTaking(true)} />,
          next: () => {
            if (taking) return take(), null;
            const d = drive(s);
            if (d.do === 'out') return walkOut(d.s), null;
            setS(d.s);
            return d.do === 'turn' ? { inside: d.s.inside!.now, choice: d.choice } : null;
          },
          skip: () => {
            if (taking && leaderTurn(stay.now, map)) return take(), [];
            const until = performance.now() + SKIP_MS;
            // It stops to look back over a giant before it goes on.
            const r = runOn(s, (now) => taking || revealDue(now) || performance.now() > until);
            if (r.stop === 'out') walkOut(r.s);
            else setS(r.s);
            if (r.stop === 'lost') out('lost', stay.acts);
            return r.events;
          },
        };
    return (
      <div className={`economy-root is-inside${test ? ' is-test' : ''}${Object.keys(got).length ? ' is-carrying' : ''}`}>
        <CorpseScreen
          key={`${s.seed}:${p.id}:${stay.since.turn}:${stay.level}`}
          levels={levels}
          prototypeTitle={stay.level > 1 || (levels && stairsBlock(s) === null) ? `${nameAt(p, stay.level)} · level ${stay.level}` : titleOf(s, p)}
          outdoors={!!p.spot}
          isDesktop={isDesktop}
          switcher={
            <>
              {testSwitch}
              {test ? switcher : <NotesMenu />}
            </>
          }
          map={map}
          inside={stay.now}
          setInside={move}
          onCheckpoint={move}
          onSeen={(kinds) => setS((cur) => see(cur, kinds))}
          onWalkOut={(i) => {
            const last = goOn(s, i);
            setS((cur) => leave(goOn(cur, i)));
            out(hasWon(last) ? 'cleared' : 'left', last.inside!.acts, haul(i), foodNames(carried(i.corpse)));
          }}
          onLost={() => out('lost', stay.acts)}
          onFallen={nothing}
          onFightEnd={nothing}
          worth={WORTH}
          pilot={pilot}
          held={!!lookBack}
          extra={auto && !pilot && <button type="button" className="squad-take squad-back" onClick={() => setS(handBack(s))}>Let the squad go on</button>}
          supplies={<Supplies s={s} onChange={setS} />}
          strip={
            <InsideStrip
              s={s}
              got={got}
              test={test}
              note={`${nameOf(s, p)} · danger ${danger} · health x${round((p.spot ? siteHealth : foeHealth)(danger))} · blows +${(p.spot ? siteHarder : foeHarder)(danger)} · ${stay.acts} turns in · rooms ${roomsToWin(s).filter((id) => stay.now.corpse.cleared.includes(id)).length} of ${roomsToWin(s).length}`}
              done={isWon(s) || !needsClearing(s, p) ? 'Cleared' : ''}
            />
          }
        />
        {lookBack && (
          <GiantReveal
            name={lookBack.name}
            map={map}
            seed={stay.now.corpse.seed}
            isDesktop={isDesktop}
            lines={revealTalk(lookBack.id, isFirstGiant(s)).map((text, i) => {
              const squad = squadOf(s);
              return { who: squad[i % squad.length], text };
            })}
            after={p.beyond !== undefined ? 'The way through is open.' : undefined}
            onDone={() => setS((cur) => revealed(cur))}
          />
        )}
      </div>
    );
  }

  return (
    <div className="economy-root">
      <MapShell className={`economy${test ? ' is-test' : ''}`} title={`Day ${dayOf(s)}`} menu={menu} hint={card || banner ? { text: '', n: hint.n } : hint} dock={dock}>
      <HexBoard
        wide
        board={board}
        hexSize={isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone}
        selected={null}
        onTap={onTap}
        onLongPress={onTap}
        describe={(h) => {
          const p = world.places[world.placeAt[LAYOUT.index(h.q, h.r)]];
          return p ? `${titleOf(s, p)} (place ${p.id})` : hexKey(h) === hexKey(hexOf(world.camp)) ? 'camp' : TERRAIN[terrainOf(world.board, h)!].name;
        }}
        scene={scene}
        noHover={!!card || !!view}
        follow={{ hex: hexOf(s.at), ms: slideMs, ease: 'linear' }}
      />
      <StoresStrip s={s} test={test} onOpen={() => open('stores')} />
      {card?.kind === 'place' && placeCard(card.place)}
      {card?.kind === 'orders' && (
        <OrdersCard
          title={titleOf(s, card.place)}
          orders={orders}
          fetching={!needsClearing(s, card.place)}
          onChange={setOrders}
          onClose={() => setCard({ kind: 'place', place: card.place })}
          onSend={() => {
            setCard(null);
            setTaking(false);
            // Each visit starts where it can be seen.
            if (speed === 'skip') setSpeed(1);
            setS(sendIn(enter(s), needsClearing(s, card.place) ? orders : { ...orders, take: 'all' }));
          }}
        />
      )}
      {card?.kind === 'done' && doneCard(card.place, card.before)}
      {over && !card && overCard()}
      </MapShell>
      {campScreen}
      {sheet === 'rest' && <RestSheet s={s} onRest={restFor} onClose={() => setSheet(null)} />}
      {sheet === 'visitor' && s.visitor && <VisitorSheet s={s} onChange={setS} onClose={() => setSheet(null)} />}
      {sheet === 'fix' && <FixSheet s={s} onChange={setS} onClose={() => setSheet(null)} />}
      {banner && <NewsBanner key={`${s.seed} ${banner.told[0]}`} s={s} news={banner} held={paused} atCamp={!!view} onOpen={() => openNews(banner)} onDone={() => setS((cur) => tellNews(cur, banner))} />}
      {stop && <StopCard news={stop} go={goLabel(stop)} onGo={() => goTo(stop)} onClose={() => carryOn(stop)} />}
      {unreadable && (
        <Sheet title="The saved game cannot be opened" onClose={nothing}>
          <p>It was made by another version of the game, and this one cannot read it. A new game has started in its place.</p>
          <div className="cs-buttons">
            <button type="button" className="cs-amber" onClick={() => setUnreadable(false)}>
              Go on
            </button>
          </div>
        </Sheet>
      )}
      {story && (
        // Closed by its button only, so a stray tap does not lose it.
        <Sheet title={STORY[story].title} onClose={nothing}>
          <div className="story-lines econ-story">
            {linesOf(s, story).map(({ who, text }) => (
              <div key={who.id} className="story-line">
                <Face who={who} size={34} />
                <div>
                  <span className="story-who">{who.name}</span>
                  <p>{text}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="cs-buttons">
            <button type="button" className="cs-amber" onClick={() => setTold([...told, story])}>
              {STORY[story].go}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
