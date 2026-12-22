import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { withGround } from '../board/board';
import { BUILDINGS, ECON, RES, amountsText, giantDef, resName, spotDef, type Amounts, type Cost, type ResId } from '../econ/data';
import {
  atBase, atCamp, beds, build, buildOutpost, canBuild, canMakeKit, canRepair, capOf, clearBlock, clearHere, clearTurns, clearedPlaces, dailyOf, dayOf, field, giantAt,
  haveOf, inReach, income, isCleared, isWorn, makeKit, nameOf, newEcon, nextLevel, outpostBlock, outpostCost, packNow, packSize, payOf, peopleAtCamp, placeHere,
  rationsFor, reachLeft, repair, rest, rewardOf, richness, riskOf, roads, route, step, strengthOf, tended, type Econ,
} from '../econ/economy';
import { LAYOUT, hexOf, nearOf, worldOf, type Place } from '../econ/world';
import { hexKey, type Hex } from '../hex/hex';
import { freshSeed } from '../lab/lab';
import { OVERWORLD } from '../overworld/map';
import { board as boardTheme } from '../theme';
import type { PlaceView } from './canvas/views';
import { HexBoard, type CanvasLayers } from './HexBoard';
import { MapShell, RoundButton, type Hint } from './MapShell';

// The economy sandbox (test-only, from the Lab): one big overland under fog, with camp, ordinary places and giants'
// corpses to clear without a fight. The rules are in src/econ/. The run is kept while the page is open and never
// touches the save.

let kept: Econ | null = null;

type Card = { kind: 'camp' | 'places' } | { kind: 'place'; place: Place } | { kind: 'done'; place: Place; before: Econ };

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  /** Back to the room lab's own card. */
  onLab(): void;
}

const KEYS = LAYOUT.hexes.map(hexKey);
const ALL = new Set(KEYS);
const round = (n: number, places = 1) => String(Math.round(n * 10 ** places) / 10 ** places);
const days = (turns: number) => {
  const n = turns / ECON.turnsPerDay;
  return n < 1 ? `${round(n, 2)} of a day` : `${round(n, 2)} ${n === 1 ? 'day' : 'days'}`;
};
const rations = (n: number) => `${round(n)} ${round(n) === '1' ? 'ration' : 'rations'}`;
const startSeed = () => Math.floor(Number(new URLSearchParams(location.search).get('seed'))) || freshSeed();

export function EconomyScreen({ isDesktop, switcher, onLab }: Props) {
  const [s, setS] = useState<Econ>(() => kept ?? newEcon(startSeed()));
  const world = worldOf(s.seed);
  const [goal, setGoal] = useState<number | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  // Test switches: giants' names before they are explored, and the map without fog.
  const [names, setNames] = useState(true);
  const [reveal, setReveal] = useState(false);
  const [hint, setHintNow] = useState<Hint>({ text: 'Your garden is close by. Walk there and clear it, then see what else is in the valley.', n: 0 });
  const setHint = useCallback((text: string) => setHintNow((h) => ({ text, n: h.n + 1 })), []);
  useEffect(() => {
    kept = s;
  }, [s]);

  const hands = useMemo(() => tended(s), [s]);
  const gains = useMemo(() => income(s), [s]);
  const camp = atCamp(s);
  const base = atBase(s);
  const here = placeHere(s);
  const shown = useCallback((p: Place) => reveal || s.explored[p.at] === 1, [reveal, s.explored]);
  /** What the player may know of a place's name. */
  const title = (p: Place, at = s) => (p.corpse !== undefined && !names && !isCleared(at, p) ? 'Unknown giant' : nameOf(at, p));

  const arrive = (at: Econ) => {
    const p = placeHere(at);
    if (atCamp(at)) setCard({ kind: 'camp' });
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
      const found = world.places.filter((p) => next.explored[p.at] && !s.explored[p.at]);
      if (found.length) setHint(`Found: ${found.map((p) => title(p, next)).join(', ')}.`);
      if (next.at === goal) {
        setGoal(null);
        arrive(next);
      }
    }, OVERWORLD.stepMs);
    return () => window.clearTimeout(id);
  }, [goal, s]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (to: number) => {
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
      setHint(way ? `Too far: the pack holds ${rations(packNow(s))}, and the squad has to get back. Build an outpost or a better drying rack.` : 'No way there yet.');
    }
  };
  const onTap = (hex: Hex) => {
    if (card) return;
    const i = LAYOUT.index(hex.q, hex.r);
    if (s.explored[i]) go(i);
    else setHint('Nobody has seen that yet.');
  };
  const onLongPress = (hex: Hex) => {
    const i = LAYOUT.index(hex.q, hex.r);
    const p = world.places[world.placeAt[i]];
    if (reveal || s.explored[i]) setHint(`${p ? `${title(p)}, ` : ''}${world.regions[world.regionOf[i]].name}.`);
  };

  // ---- the map ----
  const explored = useMemo(() => (reveal ? ALL : new Set(KEYS.filter((_, i) => s.explored[i]))), [reveal, s.explored]);
  // Ground the pack cannot reach lies under a light haze. Rock and water clear with the ground next to them.
  const vision = useMemo(() => {
    if (reveal) return ALL;
    const reach = inReach(s);
    return new Set(KEYS.filter((_, i) => s.explored[i] && (reach[i] || (!world.open[i] && nearOf(i).some((n) => n >= 0 && reach[n] === 1)))));
  }, [reveal, s]);
  const tracks = useMemo(() => roads(s), [s.holdings, s.outposts, s.explored]); // eslint-disable-line react-hooks/exhaustive-deps
  const roadHexes = useMemo(() => tracks.map((t) => t.map(hexOf)), [tracks]);
  const board = useMemo(() => withGround(world.board, roadHexes.flat().map((h) => [h, 'meadow'] as const)), [world, roadHexes]);
  const places = useMemo(() => {
    const out: PlaceView[] = [{ hex: hexOf(world.camp), sprite: 'camp', label: 'Camp', calling: false }];
    for (const p of world.places) {
      if (!shown(p)) continue;
      const cleared = isCleared(s, p);
      const giant = giantAt(s, p);
      const known = !giant || names || cleared;
      out.push({
        hex: hexOf(p.at),
        sprite: s.outposts.includes(p.at) ? 'camp' : giant ? (known ? giant.sprite : 'heart') : spotDef(p.spot!).sprite,
        label: s.outposts.includes(p.at) ? 'Outpost' : `${p.spot === 'garden' ? 'Garden' : title(p)}${cleared ? ' ✓' : giant ? ` · ${p.danger}` : ''}`,
        calling: false,
        giant: !!giant && !cleared,
      });
    }
    return out;
  }, [shown, names, s.holdings, s.outposts, s.seed]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const cost = (a: Cost) => (
    <small>
      {(Object.entries(a) as [ResId | 'any', number][]).map(([r, n], i) => (
        <span key={r} className={haveOf(s, r) < n ? 'tone-bad' : ''}>
          {i > 0 && ', '}
          {n} {resName(r)} ({haveOf(s, r)})
        </span>
      ))}
    </small>
  );
  const close = (text = 'Close') => (
    <button type="button" onClick={() => setCard(null)}>
      {text}
    </button>
  );
  const restButtons = [1, 5].map((n) => (
    <button key={n} type="button" onClick={() => setS(rest(s, n))}>
      Rest {n} {n === 1 ? 'day' : 'days'}
    </button>
  ));
  const eaten = (base ? s.people : s.people - ECON.squad) * ECON.eats;

  const campCard = () => (
    <div className="fight-end" role="dialog" aria-label="Camp">
      <h2>{camp ? 'Camp' : 'Camp stores'}</h2>
      <p className="setup-lead">
        Day {dayOf(s)}. {s.people} people, {beds(s)} beds. {peopleAtCamp(s)} at camp, and each tends one cleared place. Strength {strengthOf(s)}.
        {s.hungry > 0 && ' Camp is hungry, so nobody from camp tends anything.'}
      </p>
      <table className="econ-stores">
        <thead>
          <tr>
            <th>Store</th>
            <th>Have</th>
            <th>Holds</th>
            <th>A day</th>
          </tr>
        </thead>
        <tbody>
          {RES.filter((r) => s.stores[r.id] > 0 || gains[r.id] || (!r.strange && r.id !== 'silk')).map((r) => {
            const net = (gains[r.id] ?? 0) - (r.id === 'food' ? eaten : 0);
            return (
              <tr key={r.id}>
                <td>{r.name}</td>
                <td>{s.stores[r.id]}</td>
                <td>{capOf(s, r.id)}</td>
                <td className={net < 0 ? 'tone-bad' : ''}>
                  {net > 0 ? '+' : ''}
                  {round(net)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="econ-list">
        <div className="econ-row">
          <div>
            <strong>
              Expedition kits {s.kits}/{ECON.kitsHeld[s.built.workshop]}
            </strong>
            <small>{s.built.workshop ? 'Each giant takes one, whether the expedition works out or not.' : 'Needs a workshop.'}</small>
            {cost(ECON.kitCost)}
          </div>
          <button type="button" disabled={!canMakeKit(s)} onClick={() => setS(makeKit(s))}>
            Make
          </button>
        </div>
        <div className="econ-row">
          <div>
            <strong>Tools {Math.round(s.tools)}%</strong>
            <small className={isWorn(s) ? 'tone-bad' : ''}>{isWorn(s) ? 'Worn: cleared places pay half.' : `Under ${ECON.wornAt}% cleared places pay half.`}</small>
            {cost(ECON.repairCost)}
          </div>
          <button type="button" disabled={!canRepair(s)} onClick={() => setS(repair(s))}>
            Fix
          </button>
        </div>
        {BUILDINGS.map((b) => {
          const next = nextLevel(s, b.id);
          const now = s.built[b.id];
          return (
            <div key={b.id} className="econ-row">
              <div>
                <strong>
                  {b.name}
                  {now > 0 && ` · level ${now}`}
                </strong>
                <small>{next ? next.gives : b.levels[now - 1].gives}</small>
                {next && cost(next.cost)}
              </div>
              {next ? (
                <button type="button" disabled={!canBuild(s, b.id)} onClick={() => setS(build(s, b.id))}>
                  {now ? 'Improve' : 'Build'}
                </button>
              ) : (
                <small>Done</small>
              )}
            </div>
          );
        })}
        {s.items.map((id) => {
          const item = world.corpses.map((p) => giantAt(s, p)!.item).find((x) => x.id === id)!;
          return (
            <div key={id} className="econ-row">
              <div>
                <strong>{item.name}</strong>
                <small>{item.does}</small>
              </div>
            </div>
          );
        })}
      </div>
      <div className="setup-go">
        {camp && restButtons}
        {close()}
      </div>
      {!camp && <p className="setup-lead">Go to camp to build, fix or make kits.</p>}
    </div>
  );

  const placesCard = () => {
    const steps = field(s, [s.at]).dist;
    const reach = inReach(s);
    const found = world.places.filter((p) => s.explored[p.at]).sort((a, b) => Number(isCleared(s, a)) - Number(isCleared(s, b)) || steps[a.at] - steps[b.at]);
    return (
      <div className="fight-end" role="dialog" aria-label="Places">
        <h2>Places found</h2>
        <p className="setup-lead">
          {clearedPlaces(s).length} cleared, {found.length} found. The pack has {round(packNow(s))} of {packSize(s)} rations: {reachLeft(s)} hexes out and back.
        </p>
        <div className="econ-list">
          {found.map((p) => (
            <div key={p.id} className="econ-row">
              <div>
                <strong>
                  {title(p)}
                  {isCleared(s, p) ? ' ✓' : p.corpse !== undefined ? ` · danger ${p.danger}` : ''}
                </strong>
                <small>
                  {world.regions[p.region].name}
                  {s.outposts.includes(p.at) ? ', outpost' : ''}
                </small>
                {isCleared(s, p) && <small>{paysLine(p)}</small>}
              </div>
              <button type="button" disabled={steps[p.at] < 0} onClick={() => go(p.at)}>
                {p.at === s.at ? 'Here' : steps[p.at] < 0 ? 'No way' : reach[p.at] ? `Go, ${steps[p.at]}` : `Far, ${steps[p.at]}`}
              </button>
            </div>
          ))}
        </div>
        <div className="setup-go">{close()}</div>
      </div>
    );
  };

  const paysLine = (p: Place) => {
    const left = (Object.keys(dailyOf(s, p)) as ResId[]).map((r) => `${resName(r)} ${Math.round(richness(s, p, r) * 100)}%`).join(', ');
    const tending = p.spot === 'garden' ? 'It looks after itself.' : hands.has(p.id) ? 'Tended.' : 'Nobody tends it, so it pays half.';
    return `Pays ${amountsText(payOf(s, p, hands))} a day. ${tending}${p.corpse !== undefined ? ` Left: ${left}.` : ''}`;
  };

  const placeCard = (p: Place) => {
    const giant = giantAt(s, p);
    const known = !giant || names || isCleared(s, p);
    const region = world.regions[p.region].name;
    if (isCleared(s, p)) {
      const outpost = s.outposts.includes(p.at);
      const block = outpostBlock(s);
      return (
        <div className="fight-end" role="dialog" aria-label={title(p)}>
          <h2>{outpost ? 'Outpost' : title(p)}</h2>
          <p>
            {outpost ? `At the ${title(p).toLowerCase()}, ` : ''}
            {region}. {paysLine(p)}
          </p>
          {outpost ? (
            <p>
              The pack is filled here from camp's stores, and the crew tends the {ECON.outpostCrew} nearest places.
            </p>
          ) : (
            <div className="econ-list">
              <div className="econ-row">
                <div>
                  <strong>Outpost</strong>
                  <small>Fills the pack here, so the squad can go farther. Its crew tends the {ECON.outpostCrew} nearest places. Takes {days(ECON.outpostDays * ECON.turnsPerDay)}.</small>
                  {cost(outpostCost(s))}
                  {block && <small className="tone-bad">{block}</small>}
                </div>
                <button
                  type="button"
                  disabled={!!block}
                  onClick={() => {
                    setS(buildOutpost(s));
                  }}
                >
                  Build
                </button>
              </div>
            </div>
          )}
          <div className="setup-go">
            {outpost && restButtons}
            {close()}
          </div>
        </div>
      );
    }
    const turns = clearTurns(s, p);
    const risk = riskOf(s, p);
    const block = clearBlock(s, p);
    return (
      <div className="fight-end" role="dialog" aria-label={title(p)}>
        <h2>{title(p)}</h2>
        <p>
          {region}. {giant ? (p.pass ? 'A dead giant lying across the ridge. Clearing it opens a way through.' : 'A dead giant.') : spotDef(p.spot!).note}
        </p>
        {giant && (
          <p className={risk > 0 ? 'tone-bad' : ''}>
            Danger {p.danger}, your strength {strengthOf(s)}.{' '}
            {risk > 0
              ? `The chance of failing is ${Math.round(risk * 100)}%. That costs the kit, half the spare rations${s.items.includes('charm') || s.people <= ECON.squad ? '' : ' and one person'}.`
              : 'You are ready for this one.'}
          </p>
        )}
        <p>
          Takes {days(turns)}, {rations(rationsFor(turns))}{giant ? ` and a kit (you have ${s.kits})` : ''}. The pack has {round(packNow(s))}.
        </p>
        <p>
          {known
            ? `You get ${amountsText(rewardOf(s, p))}${giant && !s.items.includes(giant.item.id) ? `, and the ${giant.item.name}` : ''}. Then ${amountsText(dailyOf(s, p))} a day${giant ? ', thinning fast' : ''}.`
            : 'Nobody knows what fell here, or what is in it.'}
        </p>
        {block && <p className="tone-bad">{block}</p>}
        <div className="setup-go">
          {close('Not yet')}
          <button
            type="button"
            className="act-go"
            disabled={!!block}
            onClick={() => {
              setS(clearHere(s));
              setCard({ kind: 'done', place: p, before: s });
            }}
          >
            {risk > 0 ? 'Risk it' : 'Clear it'}
          </button>
        </div>
      </div>
    );
  };

  const doneCard = (p: Place, before: Econ) => {
    const won = isCleared(s, p);
    const giant = giantAt(s, p);
    const found = s.items.length > before.items.length && giant ? giantDef(giant.id).item : null;
    const news = s.log.slice(before.log.length, won ? -1 : undefined);
    const reward: Amounts = rewardOf(s, p);
    return (
      <div className="fight-end" role="dialog" aria-label={won ? `${title(p)} cleared` : 'The expedition failed'}>
        <h2>{won ? `${title(p)} cleared` : 'The expedition failed'}</h2>
        <p>
          {days(s.turn - before.turn)} passed. It is day {dayOf(s)}.
        </p>
        {won && <p>You got {amountsText(reward)}.</p>}
        {found && (
          <p>
            <strong>{found.name}.</strong> {found.does}
          </p>
        )}
        {won && <p>{paysLine(p)}</p>}
        {won && p.pass && <p>The way through is open.</p>}
        {news.map((l, i) => (
          <p key={i}>{l.text}</p>
        ))}
        <div className="setup-go">
          {close('Stay here')}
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

  const toggle = (on: boolean, set: (v: boolean) => void, text: string) => (
    <button type="button" className={`menu-item${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => set(!on)}>
      {text}: {on ? 'on' : 'off'}
    </button>
  );
  const menu = (
    <>
      {switcher}
      {toggle(names, setNames, 'Test: giants are named before you explore them')}
      {toggle(reveal, setReveal, 'Test: show the whole map')}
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
        A test of the camp economy. Nothing here is saved, and it ends when the page reloads. Hazy ground is farther than the pack can take you and back. Pinch, or hold ctrl and scroll, to zoom out. Game {s.seed}.
      </p>
    </>
  );
  const dock = goal !== null ? (
    <RoundButton icon="stop" label="Stop walking" onClick={() => setGoal(null)} />
  ) : card ? null : (
    <>
      <RoundButton icon="home" label={camp ? 'Camp' : 'Go home to camp'} onClick={() => go(world.camp)} />
      {!camp && <RoundButton icon="bag" label="Camp stores" onClick={() => setCard({ kind: 'camp' })} />}
      {here && <RoundButton icon="reach" label={title(here)} onClick={() => setCard({ kind: 'place', place: here })} />}
      <RoundButton icon="mark" label="Places found" onClick={() => setCard({ kind: 'places' })} />
    </>
  );
  const strange = RES.filter((r) => r.strange).reduce((n, r) => n + s.stores[r.id], 0);

  return (
    <MapShell className="economy" title={`Day ${dayOf(s)} · ${world.regions[world.regionOf[s.at]].name}`} menu={menu} hint={card ? { text: '', n: hint.n } : hint} dock={dock}>
      <HexBoard
        wide
        board={board}
        hexSize={isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone}
        selected={null}
        onTap={onTap}
        onLongPress={onLongPress}
        scene={scene}
        noHover={!!card}
        follow={{ hex: hexOf(s.at), ms: slideMs, ease: 'linear' }}
      />
      {card?.kind !== 'camp' && card?.kind !== 'places' && (
        <div className="econ-strip" aria-label="Stores">
          <span className={s.hungry > 0 || s.stores.food < s.people ? 'is-low' : ''}>
            Food {s.stores.food}/{capOf(s, 'food')}
          </span>
          <span className={!base && reachLeft(s) < 2 ? 'is-low' : ''}>
            Pack {round(packNow(s))}/{packSize(s)} · {reachLeft(s)} hexes
          </span>
          <span>
            People {s.people}/{beds(s)}
          </span>
          <span className={isWorn(s) ? 'is-low' : ''}>Tools {Math.round(s.tools)}%</span>
          <span>
            Strength {strengthOf(s)}
            {s.kits > 0 && ` · ${s.kits} ${s.kits === 1 ? 'kit' : 'kits'}`}
          </span>
          <span>
            {RES.filter((r) => r.id !== 'food' && !r.strange && (r.id !== 'silk' || s.stores.silk > 0))
              .map((r) => `${r.name} ${s.stores[r.id]}`)
              .join(' · ')}
          </span>
          {strange > 0 && <span>Giant materials {strange}</span>}
        </div>
      )}
      {card?.kind === 'camp' && campCard()}
      {card?.kind === 'places' && placesCard()}
      {card?.kind === 'place' && placeCard(card.place)}
      {card?.kind === 'done' && doneCard(card.place, card.before)}
    </MapShell>
  );
}
