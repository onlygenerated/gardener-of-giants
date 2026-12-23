import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { withGround } from '../board/board';
import { knownOf, estimateOf, titleOf, whereOf } from '../econ/advisor';
import { ECON, amountsText, spotDef, SIZES } from '../econ/data';
import {
  atBase, atCamp, buildOutpost, clearedPlaces, clearHere, dayOf, field, findName, findOf, giantAt, inReach, isCleared, newEcon, outpostBlock, packNow, packSize,
  placeHere, reachLeft, rest, rewardOf, roads, route, step, strengthOf, tended, type Econ,
} from '../econ/economy';
import { LAYOUT, hexOf, nearOf, worldOf, type Place } from '../econ/world';
import { hexKey, type Hex } from '../hex/hex';
import { freshSeed } from '../lab/lab';
import { OVERWORLD } from '../overworld/map';
import { board as boardTheme } from '../theme';
import type { PlaceView } from './canvas/views';
import { PlaceCard, exactLine, paysLine } from './EconPlaces';
import { Glyph } from './EconIcons';
import { BuildScreen, CampFrame, CampHome, CampSub, CraftScreen, FixSheet, RestSheet, StoresScreen, type CampView } from './EconCamp';
import { StoresStrip, TestBox } from './EconStores';
import { HexBoard, type CanvasLayers } from './HexBoard';
import { MapShell, RoundButton, type Hint } from './MapShell';

// The economy sandbox (test-only, from the Lab): one big overland under fog, with camp, ordinary places and giants'
// corpses to clear without a fight. The rules are in src/econ/. The run is kept while the page is open and never
// touches the save. The Test button adds the playtest view: exact numbers, hidden names and shortcuts, all in dashed
// blue. Without it the screen shows only what a player would know.

let kept: Econ | null = null;
let keptTest = new URLSearchParams(location.search).has('playtest');

type Card = { kind: 'place'; place: Place } | { kind: 'done'; place: Place; before: Econ };

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  /** Back to the room lab's own card. */
  onLab(): void;
}

const KEYS = LAYOUT.hexes.map(hexKey);
const ALL = new Set(KEYS);
const round = (n: number, places = 2) => String(Math.round(n * 10 ** places) / 10 ** places);
const startSeed = () => Math.floor(Number(new URLSearchParams(location.search).get('seed'))) || freshSeed();

export function EconomyScreen({ isDesktop, switcher, onLab }: Props) {
  const [s, setS] = useState<Econ>(() => kept ?? newEcon(startSeed()));
  const world = worldOf(s.seed);
  const [goal, setGoal] = useState<number | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  /** The camp screen that is open, or null for the map. */
  const [view, setView] = useState<CampView | null>(null);
  /** A way back from the stores: to the map when the strip there opened them. */
  const [fromMap, setFromMap] = useState(false);
  const [sheet, setSheet] = useState<'rest' | 'fix' | null>(null);
  /** What happened over the last rest. */
  const [news, setNews] = useState<string[]>([]);
  const [test, setTest] = useState(keptTest);
  const [lifted, setLifted] = useState(false);
  const reveal = test && lifted;
  const [hint, setHintNow] = useState<Hint>({ text: 'Scouts have looked over the land within a day of camp. Tap a place to hear what they think.', n: 0 });
  const setHint = useCallback((text: string) => setHintNow((h) => ({ text, n: h.n + 1 })), []);
  useEffect(() => {
    kept = s;
    keptTest = test;
  }, [s, test]);

  const hands = useMemo(() => tended(s), [s]);
  const fromCamp = useMemo(() => field(s, [world.camp]).dist, [s, world]);
  const camp = atCamp(s);
  const here = placeHere(s);

  const arrive = (at: Econ) => {
    const p = placeHere(at);
    if (atCamp(at)) setView('home');
    else if (p) setCard({ kind: 'place', place: p });
  };

  // One step at a time toward the goal, on a steady beat. The way is worked out again each step, as new ground shows.
  useEffect(() => {
    if (goal === null) return;
    const id = window.setTimeout(() => {
      const way = s.at === goal ? null : route(s, goal);
      const next = way && !way.far ? step(s, way.path[0]) : s;
      if (next === s) {
        setGoal(null);
        if (s.at !== goal) setHint('The pack would not get the squad back from any farther.');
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
  }, [goal, s]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (v: CampView) => {
    setGoal(null);
    setCard(null);
    setFromMap(view === null);
    setView(v);
  };
  const closeCamp = () => {
    setView(null);
    setSheet(null);
    setNews([]);
  };
  const restFor = (days: number) => {
    const next = rest(s, days);
    setNews(next.log.slice(s.log.length).map((l) => l.text));
    setS(next);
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
    const way = route(s, to);
    if (way && !way.far) setGoal(to);
    else {
      setGoal(null);
      setHint(way ? 'Too far: the pack would not get the squad there and back. Build an outpost or a better drying rack.' : 'No way there yet.');
    }
  };
  // A tap on a place says what is known of it. A tap on open ground walks there.
  const onTap = (hex: Hex) => {
    if (card) return;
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
  // Ground the pack cannot reach lies under a light haze. Rock and water clear with the ground next to them.
  const vision = useMemo(() => {
    if (reveal) return ALL;
    const reach = inReach(s);
    const clear = (i: number) => s.explored[i] && (reach[i] || (!world.open[i] && nearOf(i).some((n) => n >= 0 && reach[n] === 1)));
    return new Set(KEYS.filter((_, i) => clear(i) || (test && world.placeAt[i] >= 0)));
  }, [reveal, test, world, s]);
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
        sprite: outpost ? 'camp' : giant ? (cleared ? giant.sprite : 'heart') : spotDef(p.spot!).sprite,
        label: outpost ? 'Outpost' : vague ? '' : `${p.spot === 'garden' ? 'Garden' : titleOf(s, p)}${cleared ? ' ✓' : guess && p.size !== 1 ? ` · ${guess.size.toLowerCase()}` : ''}`,
        calling: false,
        unknown: vague,
        giant: !!giant && !cleared && !vague,
        scale: giant && !cleared && !vague ? 1.3 : 1,
        test: test && !cleared ? exactLine(s, p) : undefined,
      });
    }
    // Larger markers last, so they lie over their neighbors.
    return out.sort((a, b) => (a.scale ?? 1) - (b.scale ?? 1));
  }, [test, world, s.holdings, s.outposts, s.explored, s.scouted, s.visited, s.items]); // eslint-disable-line react-hooks/exhaustive-deps
  const slideMs = OVERWORLD.stepMs + OVERWORLD.slideOverlapMs;
  const scene: CanvasLayers = {
    explored,
    vision,
    deepFog: 1,
    units: [{ id: 'squad', kind: 'hunter', side: 'hero', name: 'Hunter, Brewer', hex: hexOf(s.at), hp: 1, maxHp: 1, alive: true, party: ['hunter', 'brewer'], bars: [1, 1] }],
    slide: { ms: slideMs, ease: 'linear' },
    places,
    roads: roadHexes,
    path: goal !== null ? [s.at, ...(route(s, goal)?.path ?? [])].map(hexOf) : [],
    pathEnd: false,
  };

  // ---- the cards ----
  const placesScreen = () => {
    const steps = field(s, [s.at]).dist;
    const reach = inReach(s);
    const shown = world.places.filter((p) => s.explored[p.at]);
    const away = (p: Place) => (steps[p.at] < 0 ? 999 : steps[p.at]);
    shown.sort((a, b) => Number(isCleared(s, a)) - Number(isCleared(s, b)) || away(a) - away(b));
    return (
      <>
        <p className="cs-soft">
          {clearedPlaces(s).length} cleared, {shown.length} on the map. The pack has {Math.floor(packNow(s))} of {packSize(s)} rations: {reachLeft(s)} {reachLeft(s) === 1 ? 'hex' : 'hexes'} out and back.
        </p>
        <div className="econ-list">
          {shown.map((p) => {
            const guess = estimateOf(s, p);
            return (
              <div key={p.id} className="econ-row">
                <div>
                  <strong>
                    {titleOf(s, p)}
                    {isCleared(s, p) && ' ✓'}
                    {s.outposts.includes(p.at) && ' · outpost'}
                  </strong>
                  <small>{whereOf(s, p, fromCamp[p.at])}</small>
                  {isCleared(s, p) ? <small>{paysLine(s, p, hands)}</small> : guess && <small>{`${guess.size}. ${guess.danger}. ${guess.time}.`}</small>}
                  {!guess && p.corpse !== undefined && !isCleared(s, p) && knownOf(s, p) !== 'unknown' && <small>Bigger and more dangerous than the rest.</small>}
                  {test && <small className="econ-exact">{exactLine(s, p)}</small>}
                </div>
                <button type="button" onClick={() => (closeCamp(), setCard({ kind: 'place', place: p }))}>
                  {p.at === s.at ? 'Here' : steps[p.at] < 0 ? 'No way' : reach[p.at] ? `${steps[p.at]} steps` : `Far, ${steps[p.at]}`}
                </button>
              </div>
            );
          })}
        </div>
      </>
    );
  };

  const placeCard = (p: Place) => {
    const way = p.at === s.at ? null : route(s, p.at);
    return (
      <PlaceCard
        s={s}
        p={p}
        test={test}
        fromCamp={fromCamp[p.at]}
        walk={way && { steps: way.path.length, far: way.far }}
        onClose={() => setCard(null)}
        onGo={() => go(p.at)}
        onClear={(sure) => {
          setS(clearHere(s, sure));
          setCard({ kind: 'done', place: p, before: s });
        }}
        onOutpost={() => setS(buildOutpost(s))}
        onRest={() => setSheet('rest')}
      />
    );
  };

  const doneCard = (p: Place, before: Econ) => {
    const won = isCleared(s, p);
    const giant = giantAt(s, p);
    const item = won ? findOf(before, p) : null;
    const found = item && findName(item);
    const news = s.log.slice(before.log.length, won ? -1 : undefined);
    return (
      <div className="fight-end econ-card" role="dialog" aria-label={won ? `${titleOf(s, p)} cleared` : 'The squad came out again'}>
        <h2>{won ? `${titleOf(s, p)} cleared` : 'The squad came out again'}</h2>
        <p className="setup-lead">It is day {dayOf(s)}.</p>
        {won && giant && <p>It was a {giant.name}.</p>}
        {won && <p>You got {amountsText(rewardOf(s, p))}.</p>}
        {found && (
          <p>
            <strong>{found.name}.</strong> {found.does}
          </p>
        )}
        {won && <p>{paysLine(s, p, hands)}</p>}
        {won && p.beyond !== undefined && <p>The way through is open.</p>}
        {news.map((l, i) => (
          <p key={i}>{l.text}</p>
        ))}
        {test && (
          <TestBox className="econ-mono">
            {s.turn - before.turn} turns = {round((s.turn - before.turn) / ECON.turnsPerDay)} d · pack {packNow(before).toFixed(1)} to {packNow(s).toFixed(1)} · people {before.people} to {s.people}
            {p.spot && ` · ${SIZES[p.size].name.toLowerCase()}`} · strength {strength}
          </TestBox>
        )}
        <div className="setup-go">
          <button type="button" onClick={() => setCard(null)}>
            Stay here
          </button>
          {won && !outpostBlock(s) && (
            <button type="button" onClick={() => setCard({ kind: 'place', place: p })}>
              Outpost
            </button>
          )}
          <button type="button" className="act-go" onClick={() => go(world.camp)}>
            Head home
          </button>
        </div>
      </div>
    );
  };

  const menu = (
    <>
      {switcher}
      <button type="button" className="menu-item" onClick={onLab}>
        Back to the room lab
      </button>
      <button
        type="button"
        className="menu-item"
        onClick={() => {
          setGoal(null);
          setCard(null);
          setS(newEcon(freshSeed()));
          setHint('A new land, with the giants dealt out again.');
        }}
      >
        New game
      </button>
      {test && (
        <TestBox className="econ-test-buttons">
          <button type="button" aria-pressed={lifted} onClick={() => setLifted(!lifted)}>
            Whole map: {lifted ? 'on' : 'off'}
          </button>
        </TestBox>
      )}
      <details className="menu-log" open>
        <summary>What happened</summary>
        <ol reversed>
          {[...s.log].reverse().map((l, i) => (
            <li key={s.log.length - i}>
              Day {l.day}: {l.text}
            </li>
          ))}
        </ol>
      </details>
      <p className="muted menu-help">
        A test of the camp economy. Nothing here is saved, and it ends when the page reloads. Hazy ground is farther than the pack can take you and back. Pinch, or hold ctrl and scroll, to zoom out. The Test button shows the exact numbers.
      </p>
    </>
  );
  const dock = goal !== null ? (
    <RoundButton icon="stop" label="Stop walking" onClick={() => setGoal(null)} />
  ) : card || view ? null : (
    <>
      <RoundButton icon="home" label={camp ? 'Camp' : 'Go home to camp'} onClick={() => go(world.camp)} />
      {here && <RoundButton icon="reach" label={titleOf(s, here)} onClick={() => setCard({ kind: 'place', place: here })} />}
      <RoundButton icon="mark" label="Places" onClick={() => open('places')} />
    </>
  );
  const testButton = (
    <button type="button" className={`econ-toggle${test ? ' is-on' : ''}`} aria-pressed={test} aria-label="Playtest view" onClick={() => setTest(!test)}>
      Test
    </button>
  );
  const away = !camp;
  const campScreen = view && (
    <CampFrame
      view={view}
      title={{ home: 'Camp', stores: 'Stores', build: 'Build', craft: 'Build', places: 'Journal' }[view]}
      sub={view === 'home' ? <CampSub s={s} /> : undefined}
      onBack={view === 'stores' ? () => (fromMap ? closeCamp() : setView('home')) : undefined}
      onView={(v) => (setFromMap(false), setView(v))}
      onMap={away && view !== 'home' && !(view === 'stores' && fromMap) ? closeCamp : undefined}
      menu={menu}
      testButton={testButton}
      foot={
        view === 'home' && (
          <div className="cs-buttons">
            {atBase(s) && (
              <button type="button" onClick={() => setSheet('rest')}>
                <Glyph id="sun" size={20} /> Rest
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
      {view === 'home' && <CampHome s={s} test={test} news={news} onView={(v) => (setFromMap(false), setView(v))} onFix={() => setSheet('fix')} onChange={setS} />}
      {view === 'stores' && <StoresScreen s={s} test={test} />}
      {view === 'build' && <BuildScreen s={s} onView={setView} onChange={setS} />}
      {view === 'craft' && <CraftScreen s={s} onView={setView} onChange={setS} />}
      {view === 'places' && placesScreen()}
    </CampFrame>
  );

  return (
    <div className="economy-root">
      <MapShell className={`economy${test ? ' is-test' : ''}`} title={`Day ${dayOf(s)}`} menu={menu} hint={card ? { text: '', n: hint.n } : hint} dock={dock} tools={testButton}>
      <HexBoard
        wide
        board={board}
        hexSize={isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone}
        selected={null}
        onTap={onTap}
        onLongPress={onTap}
        scene={scene}
        noHover={!!card || !!view}
        follow={{ hex: hexOf(s.at), ms: slideMs, ease: 'linear' }}
      />
      <StoresStrip s={s} test={test} onOpen={() => open('stores')} />
      {card?.kind === 'place' && placeCard(card.place)}
      {card?.kind === 'done' && doneCard(card.place, card.before)}
      </MapShell>
      {campScreen}
      {sheet === 'rest' && <RestSheet s={s} onRest={restFor} onClose={() => setSheet(null)} />}
      {sheet === 'fix' && <FixSheet s={s} onChange={setS} onClose={() => setSheet(null)} />}
    </div>
  );
}
