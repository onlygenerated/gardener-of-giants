import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { cellAt } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { BUILDINGS, ECON, RES, SITES, amountsText, siteDef, type Amounts, type ResId, type SiteId } from '../econ/data';
import {
  HOME_GOAL, atCamp, beds, build, canBuild, canClear, canRepair, capOf, clearSite, dayOf, income, isCleared, isWorn, moveToward, newEcon, nextLevel, outing,
  packSize, pathToward, payOf, peopleAtCamp, placeHere, rationsFor, reached, repair, rest, richness, tended, tripTurns, turnsFor, type Econ, type Goal,
} from '../econ/economy';
import { REGIONS, whereIs, type EconPlaceId } from '../econ/maps';
import { hexEquals, type Hex } from '../hex/hex';
import { OVERWORLD } from '../overworld/map';
import { findPath, placeAt } from '../overworld/world';
import { board as boardTheme } from '../theme';
import type { PlaceView } from './canvas/views';
import { HexBoard, type CanvasLayers } from './HexBoard';
import { MapShell, RoundButton, type Hint } from './MapShell';

// The economy sandbox (test-only, from the Lab): camp, two placeholder overlands and mock clears. The squad walks to a
// place, Clear spends the days and pays out as if it had been fought through, and the place then feeds camp. The rules
// are in src/econ/. The run is kept while the page is open and never touches the save.

let kept: Econ | null = null;

type Card = { kind: 'camp' | 'places' | 'pass' } | { kind: 'site'; id: SiteId } | { kind: 'done'; id: SiteId; before: Econ };

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  /** Back to the room lab's own card. */
  onLab(): void;
}

const num = (n: number) => String(Math.round(n * 10) / 10);
const days = (turns: number) => `${num(turns / ECON.turnsPerDay)} ${turns === ECON.turnsPerDay ? 'day' : 'days'}`;
const perDay = (a: Amounts) => (Object.entries(a) as [ResId, number][]).map(([r, n]) => `${Math.round(n * 100) / 100} ${RES.find((x) => x.id === r)!.name.toLowerCase()}`).join(', ');

export function EconomyScreen({ isDesktop, switcher, onLab }: Props) {
  const [s, setS] = useState<Econ>(() => kept ?? newEcon());
  const [goal, setGoal] = useState<Goal | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [hint, setHintNow] = useState<Hint>({ text: 'Walk to the garden and clear it. Nothing is fought here: the days pass and it pays.', n: 0 });
  const setHint = useCallback((text: string) => setHintNow((h) => ({ text, n: h.n + 1 })), []);
  useEffect(() => {
    kept = s;
  }, [s]);

  const region = REGIONS[s.region];
  const hands = useMemo(() => tended(s), [s]);
  const gains = useMemo(() => income(s), [s]);
  const home = atCamp(s);

  const arrive = (at: Econ) => {
    const id = placeHere(at);
    if (!id) return;
    if (id === 'camp') setCard({ kind: 'camp' });
    else if (id === 'gate' || (id === 'mossback' && isCleared(at, id))) setCard({ kind: 'pass' });
    else if (isCleared(at, id)) setHint(`${siteDef(id).name} pays ${perDay(payOf(at, id))} a day.`);
    else setCard({ kind: 'site', id });
  };

  // One move at a time toward the goal, on a steady beat.
  useEffect(() => {
    if (!goal) return;
    const id = window.setTimeout(() => {
      const next = moveToward(s, goal);
      setS(next);
      if (next === s || reached(next, goal)) {
        setGoal(null);
        arrive(next);
      }
    }, OVERWORLD.stepMs);
    return () => window.clearTimeout(id);
  }, [goal, s]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (to: Goal) => {
    setCard(null);
    setHint('');
    if (reached(s, to)) {
      setGoal(null);
      arrive(s);
    } else setGoal(to);
  };
  const onTap = (hex: Hex) => {
    if (card) return;
    if (!hexEquals(hex, s.at) && !findPath(s.at, hex, region.map)) {
      const cell = cellAt(region.map.board, hex);
      if (cell) setHint(`${TERRAIN[cell.terrain].name}. No way through.`);
      return;
    }
    go({ region: s.region, hex });
  };
  const onLongPress = (hex: Hex) => {
    const place = placeAt(hex, region.map);
    const cell = cellAt(region.map.board, hex);
    if (place) setHint(`${place.name}. ${place.note}`);
    else if (cell) setHint(TERRAIN[cell.terrain].name);
  };

  const label = (id: EconPlaceId, plain: string) => {
    if (id === 'gate') return s.built.outpost ? 'Outpost' : plain;
    return id !== 'camp' && isCleared(s, id) ? `${plain} ✓` : plain;
  };
  const places = useMemo(
    () => region.map.places.map((p): PlaceView => {
      const site = p.id === 'camp' || p.id === 'gate' ? null : siteDef(p.id);
      return {
        hex: p.hex,
        sprite: p.id === 'gate' && s.built.outpost ? 'camp' : p.id === 'garden' && isCleared(s, 'garden') ? 'bloom' : p.sprite,
        label: label(p.id, p.label),
        calling: !!site && !isCleared(s, site.id) && (!site.needs || isCleared(s, site.needs)),
      };
    }),
    [region, s.holdings, s.built.outpost], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const slideMs = OVERWORLD.stepMs + OVERWORLD.slideOverlapMs;
  const scene: CanvasLayers = {
    units: [{ id: 'squad', kind: 'hunter', side: 'hero', name: 'Hunter, Brewer', hex: s.at, hp: 1, maxHp: 1, alive: true, party: ['hunter', 'brewer'], bars: [1, 1] }],
    slide: { ms: slideMs, ease: 'linear' },
    places,
    path: goal ? [s.at, ...pathToward(s, goal)] : [],
    pathEnd: false,
  };

  // ---- the cards ----
  const cost = (a: Amounts) => (
    <small>
      {(Object.entries(a) as [ResId, number][]).map(([r, n], i) => (
        <span key={r} className={s.stores[r] < n ? 'tone-bad' : ''}>
          {i > 0 && ', '}
          {n} {RES.find((x) => x.id === r)!.name.toLowerCase()} ({s.stores[r]})
        </span>
      ))}
    </small>
  );
  const close = (text = 'Close') => (
    <button type="button" onClick={() => setCard(null)}>
      {text}
    </button>
  );
  const eaten = peopleAtCamp(s) * ECON.eats;

  const campCard = () => (
    <div className="fight-end" role="dialog" aria-label="Camp">
      <h2>{home ? 'Camp' : 'Camp stores'}</h2>
      <p className="setup-lead">
        Day {dayOf(s)}. {s.people} people, {beds(s)} beds. {peopleAtCamp(s)} at camp eat {num(eaten)} food a day, and each tends one cleared giant.
        {s.hungry > 0 && ' Camp is hungry, so nobody tends anything.'}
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
          {RES.filter((r) => s.stores[r.id] > 0 || gains[r.id] || r.id === 'food').map((r) => {
            const net = (gains[r.id] ?? 0) - (r.id === 'food' ? eaten : 0);
            return (
              <tr key={r.id}>
                <td>{r.name}</td>
                <td>{s.stores[r.id]}</td>
                <td>{capOf(s, r.id)}</td>
                <td className={net < 0 ? 'tone-bad' : ''}>
                  {net > 0 ? '+' : ''}
                  {Math.round(net * 100) / 100}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="econ-list">
        <div className="econ-row">
          <div>
            <strong>Tools {Math.round(s.tools)}%</strong>
            <small className={isWorn(s) ? 'tone-bad' : ''}>{isWorn(s) ? 'Worn: cleared giants pay half.' : `Under ${ECON.wornAt}% cleared giants pay half.`}</small>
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
                <small>{(next ?? b.levels[now - 1]).gives}</small>
                {next && cost(next.cost)}
                {b.id === 'outpost' && !isCleared(s, 'mossback') && <small>Needs the Mossback cleared.</small>}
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
      </div>
      <div className="setup-go">
        {home && [1, 5].map((n) => (
          <button key={n} type="button" onClick={() => setS(rest(s, n))}>
            Rest {n} {n === 1 ? 'day' : 'days'}
          </button>
        ))}
        {close()}
      </div>
      {!home && <p className="setup-lead">Go home to build, fix or rest.</p>}
    </div>
  );

  const placesCard = () => (
    <div className="fight-end" role="dialog" aria-label="Places">
      <h2>Places</h2>
      <p className="setup-lead">Outings are counted from camp and back. The pack holds {packSize(s)} rations, and the squad eats {ECON.squad * ECON.eats} a day.</p>
      <div className="econ-list">
        {SITES.map((d) => {
          const trip = outing(s, d.id);
          const to = whereIs(d.id);
          const away = tripTurns(s, to);
          const cleared = isCleared(s, d.id);
          return (
            <div key={d.id} className="econ-row">
              <div>
                <strong>
                  {d.name}
                  {cleared ? ' ✓' : ''}
                </strong>
                {cleared ? (
                  <>
                    <small>Pays {perDay(payOf(s, d.id, hands))} a day.</small>
                    <small>
                      {d.selfTending
                        ? 'Looks after itself and never thins.'
                        : `${hands.has(d.id) ? 'Tended' : 'Nobody tends it, so it pays half'}. Left: ${(Object.keys(d.daily) as ResId[]).map((r) => `${RES.find((x) => x.id === r)!.name.toLowerCase()} ${Math.round(richness(s, d, r) * 100)}%`).join(', ')}.`}
                    </small>
                  </>
                ) : (
                  <>
                    <small>{d.note}</small>
                    <small>
                      {d.clearDays} {d.clearDays === 1 ? 'day' : 'days'} to clear. Pays {perDay(d.daily)} a day at first.
                    </small>
                    {trip ? (
                      <small className={trip.rations > packSize(s) ? 'tone-bad' : ''}>
                        Whole outing {days(trip.turns)}, {trip.rations} rations.{trip.rations > packSize(s) ? ' More than the pack holds, so the end goes at half pace.' : ''}
                      </small>
                    ) : (
                      <small>Behind the Mossback. Clear that first.</small>
                    )}
                  </>
                )}
              </div>
              {away !== null && (
                <button type="button" onClick={() => go(to)}>
                  {away === 0 ? 'Here' : `Go, ${days(away)}`}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="setup-go">{close()}</div>
    </div>
  );

  const siteCard = (id: SiteId) => {
    const d = siteDef(id);
    const effort = d.clearDays * ECON.turnsPerDay;
    const turns = turnsFor(s, effort);
    return (
      <div className="fight-end" role="dialog" aria-label={d.name}>
        <h2>{d.name}</h2>
        <p>{d.note}</p>
        <p>
          Clearing takes {days(effort)} and {num(rationsFor(effort))} rations. The pack has {num(s.pack)}.{turns > effort ? ` It will run out, so this takes ${days(turns)}.` : ''}
        </p>
        <p>
          You get {amountsText(d.reward)}. Then it pays {perDay(d.daily)} a day{d.halfLife ? ', thinning over time' : ''}.
        </p>
        {d.needs && !isCleared(s, d.needs) && <p>Clear {siteDef(d.needs).name.toLowerCase()} first.</p>}
        <div className="setup-go">
          {close('Not yet')}
          <button
            type="button"
            className="act-go"
            disabled={!canClear(s, id)}
            onClick={() => {
              setS(clearSite(s, id));
              setCard({ kind: 'done', id, before: s });
            }}
          >
            Clear it
          </button>
        </div>
      </div>
    );
  };

  const doneCard = (id: SiteId, before: Econ) => {
    const d = siteDef(id);
    const news = s.log.slice(before.log.length, -1);
    return (
      <div className="fight-end" role="dialog" aria-label={`${d.name} cleared`}>
        <h2>{d.name} cleared</h2>
        <p>
          {days(s.turn - before.turn)} passed. It is day {dayOf(s)}.
        </p>
        <p>You got {amountsText(d.reward)}.</p>
        <p>It now pays camp {perDay(payOf(s, id, hands))} a day{!d.selfTending && !hands.has(id) ? '. Nobody tends it, so that is half' : ''}.</p>
        {news.map((l, i) => (
          <p key={i}>{l.text}</p>
        ))}
        {id === 'mossback' && <p>The way through is open.</p>}
        <div className="setup-go">
          {close('Stay here')}
          {id === 'mossback' && (
            <button type="button" onClick={() => go({ region: 'far', hex: REGIONS.far.gate })}>
              Go through
            </button>
          )}
          <button type="button" className="act-go" onClick={() => go(HOME_GOAL)}>
            Head home
          </button>
        </div>
      </div>
    );
  };

  const passCard = () => {
    const to = s.region === 'home' ? REGIONS.far : REGIONS.home;
    return (
      <div className="fight-end" role="dialog" aria-label="Through the Mossback">
        <h2>{s.region === 'far' && s.built.outpost ? 'The outpost' : 'Through the Mossback'}</h2>
        <p>
          {to.id === 'far' ? 'The cleared tunnels come out on the far side, in land you have not walked.' : 'The tunnels lead back to the home valley.'} It takes {days(turnsFor(s, ECON.passTurns))}. The pack has {num(s.pack)} rations.
        </p>
        {s.region === 'far' && !s.built.outpost && <p>An outpost could stand here. It is built from camp.</p>}
        <div className="setup-go">
          {close('Not yet')}
          <button type="button" className="act-go" onClick={() => go({ region: to.id, hex: to.gate })}>
            Go through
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
          setS(newEcon());
          setHint('A new camp, day 1.');
        }}
      >
        Start the sandbox over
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
      <p className="muted menu-help">A test of the camp economy. Nothing here is saved, and it ends when the page reloads. 100 turns make a day.</p>
    </>
  );
  const dock = (
    <>
      {goal ? (
        <RoundButton icon="stop" label="Stop walking" onClick={() => setGoal(null)} />
      ) : (
        !card && (
          <>
            <RoundButton icon="home" label={home ? 'Camp' : 'Go home to camp'} onClick={() => go(HOME_GOAL)} />
            {!home && <RoundButton icon="bag" label="Camp stores" onClick={() => setCard({ kind: 'camp' })} />}
            <RoundButton icon="mark" label="Places" onClick={() => setCard({ kind: 'places' })} />
          </>
        )
      )}
    </>
  );

  return (
    <MapShell className="economy" title={`Day ${dayOf(s)} · ${region.name}`} menu={menu} hint={card ? { text: '', n: hint.n } : hint} dock={dock}>
      <HexBoard
        key={region.id}
        board={region.map.board}
        hexSize={isDesktop ? boardTheme.hexSizeDesktop : boardTheme.hexSizePhone}
        selected={null}
        onTap={onTap}
        onLongPress={onLongPress}
        scene={scene}
        noHover={!!card}
        follow={{ hex: s.at, ms: slideMs, ease: 'linear' }}
      />
      {card?.kind !== 'camp' && card?.kind !== 'places' && <div className="econ-strip" aria-label="Stores">
        <span className={s.hungry > 0 || s.stores.food < peopleAtCamp(s) ? 'is-low' : ''}>
          Food {s.stores.food}/{capOf(s, 'food')}
        </span>
        {!home && (
          <span className={s.pack < ECON.squad ? 'is-low' : ''}>
            Pack {num(s.pack)}/{packSize(s)}
          </span>
        )}
        <span>
          People {s.people}/{beds(s)}
        </span>
        <span className={isWorn(s) ? 'is-low' : ''}>Tools {Math.round(s.tools)}%</span>
        {RES.filter((r) => r.id !== 'food' && (s.stores[r.id] > 0 || gains[r.id])).map((r) => (
          <span key={r.id}>
            {r.name} {s.stores[r.id]}
          </span>
        ))}
      </div>}
      {card?.kind === 'camp' && campCard()}
      {card?.kind === 'places' && placesCard()}
      {card?.kind === 'pass' && passCard()}
      {card?.kind === 'site' && siteCard(card.id)}
      {card?.kind === 'done' && doneCard(card.id, card.before)}
    </MapShell>
  );
}
