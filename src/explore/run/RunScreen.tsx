import { useCallback,useEffect,useMemo,useRef,useState,type ReactNode } from 'react';
import { terrainOf,withGround } from '../../board/board';
import { TERRAIN } from '../../board/terrain';
import type { Inside } from '../../corpse/corpse';
import { leaderTurn } from '../../corpse/dungeon';
import { knownOf,estimateOf,needsOf,titleOf,whereOf } from '../../econ/advisor';
import { ECON,spotDef,SIZES,type Amounts } from '../../econ/data';
import { enter,foeHarder,foeHealth,siteHealth,siteHarder,foodLeft,foodNames,goOn,hasWon,haul,isWon,kindOf,leave,mapOf,roomsToWin,see,stairsBlock,takeStairs,worthLine,worthOf } from '../../econ/inside';
import {
atBase,atCamp,buildOutpost,clearNow,dayOf,field,healthNow,healthOf,findOf,giantAt,isOver,needsClearing,hasLeft,nameOf,ordersOf,outpostBlock,keepersOf,leftAt,nameAt,placeHere,roads,route,squadOf,step,strengthOf,type Econ
} from '../../econ/economy';
import { clearedLayers,dangerOf,depthDef,depthOf,isOverrun,layerWaits } from '../../econ/depths';
import { findName } from '../../econ/sites';
import { carried } from '../../corpse/corpse';
import { LAYOUT,hexOf,worldOf,type Place } from '../../econ/world';
import { FIRST,type Person } from '../../econ/people';
import { FIRST_ORDERS,answer,drive,handBack,runOn,sendIn,takeOver,type Orders } from '../../econ/squad';
import { hexDistance,hexEquals,hexKey,type Hex } from '../../hex/hex';
import { freshSeed } from '../../lab/lab';
import { OVERWORLD } from '../../overworld/map';
import { useKept,usePart,usePaused,useStage,useWas } from '../../notes/scene';
import { record } from '../../notes/trail';
import { board as boardTheme } from '../../theme';
import type { PlaceView } from '../../ui/canvas/views';
import { Harvest,harvestLines,KnownPlaces,Leftovers,PlaceCard,Yield,exactLine } from './Places';
import { CreaturesScreen,EconMenu,HeroScreen } from '../../ui/EconHeroes';
import { Face,PeopleScreen,PeopleSub } from '../../ui/EconPeople';
import { Glyph } from '../../ui/EconIcons';
import { AskCard,SquadHealth,WatchBar,type Speed } from '../../ui/EconSquad';
import { CorpseScreen,type LevelWays,type Pilot } from '../../ui/CorpseScreen';
import { BuildScreen,CampFrame,CampHome,CampSub,FixSheet,RestSheet,Sheet,StoresScreen,type CampView } from './Camp';
import { DaysScreen,NewsBanner,StopCard } from '../../ui/EconNews';
import { Find,InsideStrip,StoresStrip,Supplies,TestBox } from '../../ui/EconStores';
import { HexBoard,type CanvasLayers,type HexBoardHandle,type TapPoint } from './MapBoard';
import { namedAt } from '../../ui/canvas/names';
import type { Run } from '../../econ/runs';
import { nextNews,resultLines,tellNews,type News } from '../../econ/news';
import { linesOf,revealTalk,storyDue,STORY } from '../../econ/story';
import { isFirstGiant,revealDue,revealed } from '../../econ/reveal';
import { GiantReveal } from '../../ui/GiantReveal';
import { savePoint } from '../../save/game';
import { NotesMenu } from '../../ui/Notes';
import { CraftScreen } from './Craft';
import { EndScreen } from './EndScreen';
import { FastForward } from './FastForward';
import { FightScreen } from './FightScreen';
import { GiantPage } from './GiantPage';
import { useRoles } from './Roles';
import { OrderSheet,SharedJobs } from '../../ui/EconJobs';
import { Land } from './Land';
import { PartRow,days as daysText } from './Bits';
import { VisitorSheet } from './Visitor';
import { aheadBlock,daysToCamp,didText,follow,giantSpot,isAwake,isHushed,openRun,toldNews,tryBlock,waitRun,wakesIn,type RunEcon } from './giant';
import { GearAsk,JobAsk } from './Start';
import { asksAtEntrance,gearDue } from './send';
import { Mark } from './Mark';
import { offered,partDef,type PartId } from './parts';
import type { RunStore } from './store';
import { MapShell,RoundButton,type Hint } from '../../ui/MapShell';

// The game on the front page: a whole run, from the first camp to the living giant. It is the screen of the game before it
// (src/ui/EconomyScreen.tsx) with the giant on top. What is new here: every change goes through follow(), which catches the giant up; the Giant tab; the giant on the
// map; facing it; the end of a run; jobs and gear asked for at the start; and Send, on a place's card.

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
type Card = { kind: 'place'; place: Place; /** The squad was sent here and waits to be told again. */ waiting?: boolean } | { kind: 'done'; place: Place; before: Before };

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  store: RunStore;
}

const nothing = () => {};
const FIRST_HINT = 'Scouts have looked over the land within a day of camp. Tap a place to hear what they think.';
/** Time inside counts while the page shows and the last touch is no older than this, so a phone left on the table does not. */
const IDLE_MS = 60_000;
/** The visit being timed: which one, and the time on the screen so far. */
let visit = { key: '', ms: 0 };
/** How long the squad plays on between two looks at the map, when skipping. */
const SKIP_MS = 60;
const minutes = (ms: number) => `${(ms / 60_000).toFixed(1)} min`;
/** What a find inside a place is worth at camp. */
const WORTH = { words: worthLine, lines: (item: string) => harvestLines(worthOf(item)).map((x) => ({ ...x, name: findName(item) ?? x.name })) };
const KEYS = LAYOUT.hexes.map(hexKey);
const ALL = new Set(KEYS);
const round = (n: number, places = 2) => String(Math.round(n * 10 ** places) / 10 ** places);
const startSeed = () => Math.floor(Number(new URLSearchParams(location.search).get('seed'))) || freshSeed();

export function RunScreen({ isDesktop, switcher, store }: Props) {
  const { replay } = useStage();
  const paused = usePaused();
  const saved = store.first;
  const [s, setNow] = useKept<RunEcon>('run.s', () => saved?.s ?? openRun(startSeed()));
  /** Every change to the game goes through here, so the giant is never behind the clock. */
  const setS = useCallback((next: Econ | ((cur: Econ) => Econ)) => setNow((cur) => follow(typeof next === 'function' ? next(cur) : next)), []); // eslint-disable-line react-hooks/exhaustive-deps
  /** The story cards already shown. */
  const [told, setTold] = useKept<string[]>('econ.told', () => saved?.told ?? []);
  const world = worldOf(s.seed);
  const [goal, setGoal] = useState<number | null>(null);
  const [card, setCard] = useKept<Card | null>('econ.card', null);
  /** The camp screen that is open, or null for the map. */
  const [view, setView] = useKept<CampView | null>('econ.view', () => (atCamp(s) && !isOver(s) ? 'home' : null));
  /** Whose page is open, and the screen it was opened from. */
  const [hero, setHero] = useKept<{ id: string; from: CampView }>('econ.hero', { id: FIRST[0].id, from: 'people' });
  /** A way back from the stores: to the map when the strip there opened them. */
  const [fromMap, setFromMap] = useKept('econ.fromMap', false);
  /** The news of the giant led to the map, and the player is asked to tap it. */
  const [finding, setFinding] = useKept('run.finding', false);
  const boardRef = useRef<HexBoardHandle>(null);
  const [sheet, setSheet] = useKept<'rest' | 'fix' | 'visitor' | null>('econ.sheet', null);
  /** Days of a wait still to go, when a stop card came in between. */
  const [waiting, setWaiting] = useKept('econ.waiting', 0);
  /** Where the squad is walking to be sent in, and whether it asks again once it is there. */
  const [sending, setSending] = useKept<{ place: number; ask: boolean } | null>('run.sending', null);
  /** The jobs at the start were put off. */
  const [later, setLater] = useKept('run.later', false);
  /** The orders the squad got last, how fast it is watched, and whether the player takes the lead on its next turn. */
  const [orders, setOrders] = useKept<Orders>('econ.orders', () => saved?.orders ?? FIRST_ORDERS);
  const [speed, setSpeed] = useKept<Speed>('econ.speed', 1);
  const [taking, setTaking] = useState(false);
  /** The level the squad comes to on its way all the way out of a mine or a great tree, and which visit it is. */
  const [goingOut, setGoingOut] = useState('');
  const [test, setTest] = useKept('econ.test', keptTest.game);
  const [lifted, setLifted] = useKept('econ.lifted', false);
  const reveal = test && lifted;
  const [hint, setHintNow] = useKept<Hint>('econ.hint', () => ({ text: s.turn ? '' : FIRST_HINT, n: 0 }));
  const setHint = useCallback((text: string) => setHintNow((h) => ({ text, n: h.n + 1 })), []);
  useEffect(() => {
    if (!replay) keptTest.game = test;
  }, [test, replay]);
  /** The outpost whose defenses the Giant page was opened for. */
  const [defending, setDefending] = useState<number | null>(null);
  useEffect(() => {
    if (view !== 'giant') setDefending(null);
  }, [view]);
  /** The game is being played ahead to the giant. */
  const [ahead, setAhead] = useState(false);
  /** The team is getting ready to face the giant. */
  const [trying, setTrying] = useState(!!s.run.fight);
  // Saving. `latest` only ever holds a game that has been on the screen, so one that breaks it is not saved.
  const latest = useRef({ s, orders, told });
  useEffect(() => {
    latest.current = { s, orders, told };
  }, [s, orders, told]);
  const point = goal === null ? savePoint(s) : 'walking';
  useEffect(() => {
    if (replay) return;
    const save = () => store.save(latest.current);
    if (point !== 'walking') save();
    const hidden = () => document.hidden && save();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', save);
    };
  }, [point, orders, told, store, replay, s.run]);
  // To another screen and back: the game goes on where it was.
  useEffect(() => () => {
    if (!replay) store.save(latest.current);
  }, [store, replay]);
  const logged = useRef(s.log.length);
  useEffect(() => {
    for (const l of s.log.slice(logged.current)) record(l.text);
    logged.current = s.log.length;
  }, [s.log]);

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
  const stood = placeHere(s);
  const here = stood && !s.run.trampled.includes(stood.id) ? stood : null;
  const over = isOver(s);
  const hushed = isHushed(s) && !(s.inside && (revealDue(s) || s.inside.revealed));
  const facing = !s.inside && card?.kind !== 'done' && !s.run.over && (trying || !!s.run.fight || (s.run.arrived && !s.run.news.length));
  /** What the giant did, told one at a time once the squad is out in the open. */
  const giantNews = s.inside || card?.kind === 'done' || facing ? null : (s.run.news[0] ?? null);

  // What the player has not been told yet, one at a time. News from inside a place waits for the result card to close.
  const news = useMemo(() => (s.inside || over || card?.kind === 'done' ? null : nextNews(s)), [s, over, card]);
  const stop = !giantNews && !facing && news?.where === 'stop' ? news : null;
  const needs = useMemo(() => needsOf(s).length, [s]);

  const arrive = (at: Econ) => {
    const p = placeHere(at);
    if (atCamp(at)) setView('home');
    else if (p && !(at as RunEcon).run.trampled.includes(p.id)) {
      const sent = sending?.place === p.id ? sending : null;
      setSending(null);
      if (sent && !sent.ask && (needsClearing(at, p) || hasLeft(at, p))) sendAlone(at, p);
      else setCard({ kind: 'place', place: p, waiting: !!sent });
    }
  };
  /** The squad stands at the place and goes in by itself. */
  const sendAlone = (at: Econ, p: Place) => {
    setCard(null);
    setTaking(false);
    // Each visit starts where it can be seen.
    if (speed === 'skip') setSpeed(1);
    setS(sendIn(enter(at), needsClearing(at, p) ? orders : { ...orders, take: 'all' }));
  };

  // What the outposts did today, each day they did something.
  const { struck } = s.run;
  const struckDay = useRef(struck?.day);
  useEffect(() => {
    if (struck && struck.day !== struckDay.current) setHint(`Outposts today: ${didText(struck)}.`);
    struckDay.current = struck?.day;
  }, [struck, setHint]);

  // One step at a time toward the goal, on a steady beat. The way is worked out again each step, as new ground shows.
  useEffect(() => {
    if (goal === null || paused || stop || giantNews) return;
    if (s.run.arrived || s.run.over) return setGoal(null);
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
  }, [goal, s, paused, !stop, !giantNews]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (v: CampView) => {
    setFinding(false);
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
  const stops = (x: Econ) => nextNews(x)?.where === 'stop';
  const restFor = (days: number) => {
    const { s: next, left } = waitRun(s, days, stops);
    setS(next);
    setWaiting(left);
    setSheet(null);
  };

  const go = (to: number) => {
    setFinding(false);
    closeCamp();
    setCard(null);
    setHint('');
    setSending(null);
    if (to === s.at) {
      setGoal(null);
      arrive(s);
      return;
    }
    if (!squadOf(s).length) {
      setGoal(null);
      setHint('Nobody goes out yet. Choose who on People.');
    } else if (route(s, to)) setGoal(to);
    else {
      setGoal(null);
      setHint('No way there yet.');
    }
  };
  /** Send, on a place's card: walks there first where the squad is elsewhere. */
  const send = (p: Place) => {
    if (s.at === p.at) return sendAlone(s, p);
    const ask = asksAtEntrance(s, p);
    go(p.at);
    setSending({ place: p.id, ask });
  };
  const openPlace = (p: Place) => {
    setFinding(false);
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
    const { s: next, left } = waitRun(told as RunEcon, waiting, stops);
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

  /** To the giant on the map, where a tap on it opens its page. */
  const showGiant = () => {
    setS(toldNews(s));
    setWaiting(0);
    setGoal(null);
    setCard(null);
    closeCamp();
    setFinding(true);
  };
  const spotted = giantSpot(s);
  useEffect(() => {
    if (finding && spotted !== undefined) boardRef.current?.centerOn(hexOf(spotted));
  }, [finding, spotted]);
  const carryOnGiant = () => {
    const next = toldNews(s);
    if (!waiting || next.run.news.length || next.run.arrived) {
      setWaiting(0);
      return setS(next);
    }
    const { s: later, left } = waitRun(next, waiting, stops);
    setS(later);
    setWaiting(left);
  };

  // A tap on a place says what is known of it. A tap on open ground walks there.
  const onTap = (hex: Hex, at?: TapPoint) => {
    if (card || over) return;
    // A place's name stands under its hex, on other ground, and opens it just the same.
    const named = at && !places.some((v) => hexEquals(v.hex, hex)) ? namedAt(places, at, at.size, at.tilt) : undefined;
    if (named) hex = named.hex;
    const i = LAYOUT.index(hex.q, hex.r);
    const p = world.places[world.placeAt[i]];
    if (spotted !== undefined && hexDistance(hex, hexOf(spotted)) <= 1) return open('giant');
    if (p && s.run.trampled.includes(p.id)) {
      if (s.explored[i]) go(i);
      return;
    }
    if (p && (test || s.explored[i])) {
      setGoal(null);
      setCard({ kind: 'place', place: p });
    } else if (s.explored[i]) go(i);
    else setHint('Nobody has seen that yet.');
  };

  // ---- the map ----
  const explored = useMemo(() => (reveal ? ALL : new Set(KEYS.filter((_, i) => s.explored[i] || i === s.run.lair || (test && world.placeAt[i] >= 0)))), [reveal, test, world, s.explored, s.run.lair]);
  const tracks = useMemo(() => roads(s), [s.holdings, s.outposts, s.explored]); // eslint-disable-line react-hooks/exhaustive-deps
  const roadHexes = useMemo(() => tracks.map((t) => t.map(hexOf)), [tracks]);
  const board = useMemo(() => withGround(world.board, roadHexes.flat().map((h) => [h, 'meadow'] as const)), [world, roadHexes]);
  const strength = strengthOf(s);
  const roles = useRoles(s, hushed, setS);
  const places = useMemo(() => {
    const out: PlaceView[] = [{ hex: hexOf(world.camp), sprite: 'camp', label: 'Camp', calling: false }];
    for (const p of world.places) {
      if (s.run.trampled.includes(p.id)) continue;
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
        label: vague ? '' : `${p.spot === 'garden' ? 'Garden' : titleOf(s, p)}${layerWaits(s, p) ? ` · ${depthDef(p)!.way}` : isOverrun(s, p) ? ' · overrun' : s.run.split === p.id && !cleared ? ' · iron' : cleared ? ' ✓' : guess?.size && p.size !== 1 ? ` · ${guess.size.toLowerCase()}` : ''}`,
        calling: false,
        unknown: vague,
        giant: !!giant && !cleared && !vague,
        scale: giant && !cleared && !vague ? 1.3 : 1,
        test: test && !cleared ? exactLine(s, p) : undefined,
      });
    }
    if (s.run.lair !== undefined && !isAwake(s)) out.push({ hex: hexOf(s.run.lair), sprite: 'heart', label: 'Breathing', calling: false, giant: true, scale: 1.3 });
    // Larger markers last, so they lie over their neighbors.
    return out.sort((a, b) => (a.scale ?? 1) - (b.scale ?? 1));
  }, [test, world, s.holdings, s.depths, s.outposts, s.explored, s.read, s.visited, s.items, s.run.trampled, s.run.split, s.run.lair, s.run.woke]); // eslint-disable-line react-hooks/exhaustive-deps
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
    const shown = world.places.filter((p) => s.explored[p.at] && !s.run.trampled.includes(p.id)).sort((a, b) => far(a) - far(b));
    const away = (p: Place) => `${whereOf(s, p, fromCamp[p.at])}.${p.at === s.at ? ' You are here.' : steps[p.at] < 0 ? ' No way there yet.' : ''}`;
    return <KnownPlaces s={s} places={shown} test={test} away={away} onOpen={openPlace} onView={setView} />;
  };

  const newGame = () => {
    setGoal(null);
    setCard(null);
    closeCamp();
    setWaiting(0);
    setNow(openRun(freshSeed()));
    setSending(null);
    setLater(false);
    setTrying(false);
    setTold([]);
    setView('home');
    setHint(FIRST_HINT);
  };

  /** Plays this game on by itself to the day the giant shows on the explored map, and looks at it there. */
  const fastForward = async () => {
    setGoal(null);
    setSending(null);
    setAhead(true);
    try {
      const [{ playAhead }] = await Promise.all([import('./ahead'), new Promise((ok) => window.setTimeout(ok, 50))]);
      const next = playAhead(s);
      if (!next) return setHint('Camp did not live to see the giant, so nothing was changed. Try again on another day, or in a new game.');
      setCard(null);
      setSheet(null);
      setWaiting(0);
      setTold(Object.keys(STORY));
      setNow(next);
      closeCamp();
      setHint('');
      setFinding(true);
    } catch {
      setHint('Fast-forward did not load. Check the connection and try again.');
    } finally {
      setAhead(false);
    }
  };

  const placeCard = (p: Place) => {
    return (
      <PlaceCard
        key={p.id}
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
        orders={orders}
        onOrders={setOrders}
        onSend={() => send(p)}
        waiting={card?.kind === 'place' && card.waiting}
        onOutpost={() => setS(buildOutpost(s))}
        onRest={() => setSheet('rest')}
        onPeople={() => open('people')}
        onDefend={() => (setDefending(p.at), open('giant'))}
      />
    );
  };

  const doneCard = (p: Place, before: Before) => {
    const { won } = before;
    // How everyone came out who went in by themselves.
    const crew = before.own && <SquadHealth title="The squad" all={before.own.map((who) => ({ who, now: s.people.some((x) => x.id === who.id) ? healthNow(s, who) : 0, of: healthOf(s, who) }))} />;
    // The squad is where it went in, unless nobody came out.
    const back = s.at === p.at;
    const title = won ? `${p.spot ? nameAt(p, clearedLayers(s, p)) : titleOf(s, p)} cleared` : back ? 'The squad came out again' : 'Nobody came back';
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
        {s.run.finds.filter((f) => f.place === p.id && f.turn >= before.turn).map((f, i) => (hushed ? <FindName key={i} id={f.id} /> : <PartRow key={i} s={s} id={f.id} />))}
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
    <EconMenu saves={store.lasting ? 'yes' : 'no'} onNew={newGame}>
      <h3>For testing</h3>
      <FastForward block={aheadBlock(s)} onGo={() => void fastForward()} />
      {testSwitch}
      {/* The switcher has the notes too. */}
      {!test && <NotesMenu />}
      {test && (
        <TestBox className="econ-test-buttons">
          {switcher}
          <button type="button" aria-pressed={lifted} onClick={() => setLifted(!lifted)}>
            Whole map: {lifted ? 'on' : 'off'}
          </button>
          <button type="button" onClick={() => setS({ ...s, run: { ...s.run, named: s.run.named ?? s.turn } } as RunEcon)}>
            Zoom out was seen
          </button>
          <button type="button" onClick={() => setS({ ...s, run: { ...s.run, parts: Object.fromEntries(offered(s.seed).map((id) => [id, (s.run.parts[id] ?? 0) + 2])) } } as RunEcon)}>
            2 more of each part
          </button>
        </TestBox>
      )}
    </EconMenu>
  );
  const dock = goal !== null ? (
    <RoundButton icon="stop" label="Stop walking" onClick={() => (setGoal(null), setSending(null))} />
  ) : card || view || over ? null : (
    <>
      <RoundButton icon="home" label={`${camp ? 'Camp' : 'Go home to camp'}${needs ? `, ${needs} need you` : ''}`} badge={needs || undefined} onClick={() => go(world.camp)} />
      {here && <RoundButton icon="reach" label={titleOf(s, here)} onClick={() => setCard({ kind: 'place', place: here })} />}
      <RoundButton icon="mark" label="Places" onClick={() => open('places')} />
      {isAwake(s) && !tryBlock(s) && <RoundButton icon="burr" label="Face the giant" on onClick={() => setTrying(true)} />}
    </>
  );
  const away = !camp;
  const who = s.people.find((x) => x.id === hero.id);
  const campScreen = view && (
    <CampFrame
      view={view}
      title={{ home: 'Camp', stores: 'Stores', setout: '', people: 'People', hero: who?.name ?? '', build: 'Build', craft: 'Build', days: 'Journal', creatures: 'Journal', places: 'Journal', giant: 'Giant' }[view]}
      sub={view === 'home' ? <CampSub s={s} /> : view === 'people' ? <PeopleSub s={s} /> : undefined}
      onBack={view === 'hero' ? () => setView(hero.from) : view === 'stores' ? () => (fromMap ? closeCamp() : setView('home')) : undefined}
      onView={(v) => (setFromMap(false), setView(v))}
      onMap={away && view !== 'home' && !(view === 'stores' && fromMap) ? closeCamp : undefined}
      needs={needs}
      menu={menu}
      foot={
        view === 'home' && (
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
            <button type="button" className="cs-amber" onClick={closeCamp}>
              {away ? 'Back to the map' : 'Set out'}
            </button>
          </div>
        )
      }
    >
      {view === 'home' && <CampHome s={s} test={test} onView={(v) => (setFromMap(false), setView(v))} onFix={() => setSheet('fix')} onJobs={() => setLater(false)} onVisitor={() => setSheet('visitor')} onHero={openHero} onPlace={openPlace} onWait={restFor} onChange={setS} />}
      {view === 'stores' && <StoresScreen s={s} test={test} />}
      {view === 'people' && <PeopleScreen s={s} onChange={setS} onHero={openHero} onPlace={openPlace} />}
      {view === 'hero' && who && <HeroScreen key={who.id} s={s} who={who} onChange={setS} />}
      {view === 'days' && <DaysScreen s={s} onView={setView} />}
      {view === 'creatures' && <CreaturesScreen s={s} onView={setView} />}
      {view === 'build' && <BuildScreen s={s} onView={setView} onChange={setS} />}
      {view === 'craft' && <CraftScreen s={s} onView={setView} onChange={setS} />}
      {view === 'places' && placesScreen()}
      {view === 'giant' && <GiantPage s={s} onChange={setS} onPeople={() => setView('people')} onTry={() => (closeCamp(), setTrying(true))} onMap={closeCamp} outpost={defending} />}
    </CampFrame>
  );

  // A story card waits until the squad stands still and has seen what it brought back.
  const story = goal === null && !giantNews && !facing && !s.run.over && !stop && card?.kind !== 'done' ? storyDue(s, told) : null;

  // Gear is asked about as soon as someone first joins the squad, and jobs one after the other until all three have one.
  const free = !s.inside && !s.run.over && !facing && !story && !stop && !giantNews && !sheet && card?.kind !== 'done' && goal === null;
  const toGear = free ? gearDue(s) : undefined;
  const toJob = free && !toGear && !later && camp ? s.people.find((x) => x.id === s.jobless?.[0]) : undefined;

  const toOrder = free && !toGear && !toJob && !story && !!s.run.askOrder && ordersOf(s).length > 0;
  /** A banner waits for whatever covers the screen and asks something first. */
  const banner = news && !stop && !giantNews && !facing && !story && !sheet && !toGear && !toJob && !toOrder ? news : null;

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

  if (s.run.over && card?.kind !== 'done') {
    return (
      <div className="economy-root">
        <EndScreen s={s} onNew={newGame} />
      </div>
    );
  }
  const wakes = wakesIn(s);
  return (
    <div className="economy-root">
      <MapShell className={`economy${test ? ' is-test' : ''}`} title={`Day ${dayOf(s)}`} menu={menu} hint={card || banner ? { text: '', n: hint.n } : hint} dock={dock}>
      <HexBoard
        ref={boardRef}
        wide
        board={board}
        hexSize={isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone}
        selected={null}
        onTap={onTap}
        onLongPress={onTap}
        beacon={spotted !== undefined && !s.run.over && !card ? { hex: hexOf(spotted), name: 'Giant' } : null}
        describe={(h) => {
          const p = world.places[world.placeAt[LAYOUT.index(h.q, h.r)]];
          return p ? `${titleOf(s, p)} (place ${p.id})` : hexKey(h) === hexKey(hexOf(world.camp)) ? 'camp' : TERRAIN[terrainOf(world.board, h)!].name;
        }}
        scene={scene}
        over={(at, size) => <Land s={s} at={at} size={size} />}
        noHover={!!card || !!view}
        follow={{ hex: hexOf(s.at), ms: slideMs, ease: 'linear' }}
      />
      <StoresStrip s={s} test={test} onOpen={() => open('stores')} />
      {!hushed && !card && (
        <button type="button" className="run-pill" onClick={() => open('giant')}>
          <Glyph id="giant" size={18} />
          {isAwake(s) ? `${daysText(daysToCamp(s))} to camp` : wakes !== null ? `Wakes in ${daysText(wakes)}` : ''}
        </button>
      )}
      {finding && !card && <p className="run-prompt" role="status">Tap the giant</p>}
      {card?.kind === 'place' && placeCard(card.place)}
      {card?.kind === 'done' && doneCard(card.place, card.before)}
      </MapShell>
      <SharedJobs.Provider value={roles}>{campScreen}</SharedJobs.Provider>
      {sheet === 'rest' && <RestSheet s={s} onRest={restFor} onClose={() => setSheet(null)} />}
      {toGear && <GearAsk key={toGear.id} s={s} who={toGear} onChange={setS} />}
      {toJob && <JobAsk key={toJob.id} s={s} who={toJob} onChange={setS} onLater={() => setLater(true)} />}
      {toOrder && (
        <OrderSheet
          s={s}
          title="The visitor left. What should the next one bring?"
          onChange={setS}
          onClose={() => setS((cur) => ({ ...cur, run: { ...(cur as RunEcon).run, askOrder: false } }) as RunEcon)}
        />
      )}
      {ahead && (
        <Sheet title="Fast-forwarding" glyph="sun" onClose={nothing}>
          <p className="cs-words">Playing on to the day the giant comes into sight.</p>
        </Sheet>
      )}
      {facing && <FightScreen s={s} onChange={setS} onClose={() => setTrying(false)} />}
      {sheet === 'visitor' && s.visitor && <VisitorSheet s={s} onChange={setS} onClose={() => setSheet(null)} />}
      {sheet === 'fix' && <FixSheet s={s} onChange={setS} onClose={() => setSheet(null)} />}
      {banner && <NewsBanner key={`${s.seed} ${banner.told[0]}`} s={s} news={banner} held={paused} atCamp={!!view} onOpen={() => openNews(banner)} onDone={() => setS((cur) => tellNews(cur, banner))} />}
      {stop && <StopCard news={stop} go={goLabel(stop)} onGo={() => goTo(stop)} onClose={() => carryOn(stop)} />}
      {giantNews && (
        <Sheet title={giantNews.title} glyph="giant" onClose={nothing}>
          {giantNews.lines.map((text) => (
            <p key={text} className="cs-words">
              {text}
            </p>
          ))}
          <div className="cs-buttons">
            {giantNews.place !== undefined && !s.run.arrived && (
              <button
                type="button"
                onClick={() => {
                  setS(toldNews(s));
                  setWaiting(0);
                  openPlace(world.places[giantNews.place!]);
                }}
              >
                See the place
              </button>
            )}
            {giantNews.go && !giantNews.map && !s.run.arrived && (
              <button
                type="button"
                onClick={() => {
                  setS(toldNews(s));
                  setWaiting(0);
                  open('giant');
                }}
              >
                See the giant
              </button>
            )}
            <button type="button" className={giantNews.map && !s.run.arrived ? undefined : 'cs-amber'} onClick={carryOnGiant}>
              {s.run.arrived ? 'Stand together' : 'Carry on'}
            </button>
            {giantNews.map && !s.run.arrived && (
              <button type="button" className="cs-amber" onClick={showGiant}>
                See the giant
              </button>
            )}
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

/** A find before anyone knows what it is for. */
const FindName = ({ id }: { id: PartId }) => (
  <div className="cs-card cs-slot">
    <Mark id={id} size={32} />
    <span className="cs-slot-text">
      <strong>{partDef(id).name}</strong>
      <small>Nobody can say what it is for</small>
    </span>
  </div>
);
