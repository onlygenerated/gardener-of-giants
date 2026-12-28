import { useEffect, useRef, useState } from 'react';
import { hexEquals, hexToPixel } from '../../hex/hex';
import { Icon } from './bits';
import { FightPanel, fightHealth } from './Fight';
import { Badge, BuildCard, Flow, Guards, Haul, KeeperPick, Slide, StoreStrip, YieldBar, openBuilds, wayThere } from './parts';
import { Stage } from './stage';
import { BUILDS, GOODS, LandView, at, canPay, keeperOf, placeOf, road, squadHurt, useWorld, walkDays, type Game, type Place } from './world';

const TABS = [
  { id: 'today', name: 'Today' },
  { id: 'people', name: 'People' },
  { id: 'build', name: 'Build' },
  { id: 'map', name: 'Map' },
];

/** Way B: the tabs the game has now, but pages follow the finger, things slide where they go, and most jobs take one tap. */
export function TabsScreen({ seed }: { seed: number }) {
  const game = useWorld(seed);
  const { w } = game;
  const [tab, setTab] = useState(0);
  const pages = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  const [out, setOut] = useState<{ place: Place; x: number; y: number; won: boolean | null; closing: boolean } | null>(null);

  const place = (n: number, slide: boolean) => {
    for (const [el, by] of [[track.current, -100 / TABS.length], [mark.current, 100]] as [HTMLElement | null, number][]) {
      if (!el) continue;
      el.style.transition = slide ? '' : 'none';
      el.style.transform = `translateX(${n * by}%)`;
    }
  };
  useEffect(() => place(tab, true), [tab]);

  // Pages follow a sideways finger. The map keeps its own dragging, so it is left out.
  const swipe = useRef<{ x: number; y: number; t: number; on: boolean | null } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    const lane = (e.target as HTMLElement).closest('.feel-lane > div');
    if (lane && lane.scrollWidth > lane.clientWidth + 2) return;
    swipe.current = e.isPrimary && tab !== 3 && e.pointerType !== 'mouse' ? { x: e.clientX, y: e.clientY, t: e.timeStamp, on: null } : null;
  };
  const onMove = (e: React.PointerEvent) => {
    const s = swipe.current;
    if (!s || s.on === false) return;
    const dx = e.clientX - s.x;
    if (s.on === null) {
      if (Math.hypot(dx, e.clientY - s.y) < 9) return;
      s.on = Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.2;
      if (!s.on) return;
      pages.current!.setPointerCapture(e.pointerId);
    }
    const n = tab - dx / pages.current!.clientWidth;
    place(n < 0 ? n * 0.3 : n > TABS.length - 1 ? TABS.length - 1 + (n - TABS.length + 1) * 0.3 : n, false);
  };
  const onUp = (e: React.PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s?.on) return;
    const dx = e.clientX - s.x;
    const quick = Math.abs(dx) / Math.max(1, e.timeStamp - s.t) > 0.4;
    const next = e.type === 'pointerup' && (quick || Math.abs(dx) > pages.current!.clientWidth * 0.35) ? tab - Math.sign(dx) : tab;
    const to = Math.max(0, Math.min(TABS.length - 1, next));
    void track.current!.offsetWidth;
    place(to, true);
    setTab(to);
  };

  const go = (p: Place, from: HTMLElement | { x: number; y: number }) => {
    const box = pages.current!.parentElement!.getBoundingClientRect();
    const r = from instanceof HTMLElement ? from.getBoundingClientRect() : null;
    const x = r ? r.x + r.width / 2 : (from as { x: number }).x;
    const y = r ? r.y + r.height / 2 : (from as { y: number }).y;
    setOut({ place: p, x: x - box.x, y: y - box.y, won: null, closing: false });
  };
  const close = (then?: () => void) => {
    setOut((o) => o && { ...o, closing: true });
    setTimeout(() => {
      setOut(null);
      then?.();
    }, 380);
  };

  return (
    <div className="feel-b">
      <StoreStrip w={w} />
      <div ref={pages} className="feel-pages" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div ref={track} className="feel-track" style={{ width: `${TABS.length * 100}%` }}>
          <div className="feel-page" inert={tab !== 0}>
            <Today game={game} go={go} />
          </div>
          <div className="feel-page" inert={tab !== 1}>
            <People game={game} />
          </div>
          <div className="feel-page" inert={tab !== 2}>
            <h2>Build</h2>
            <Slide className="feel-builds">
              {[...BUILDS].sort((a, b) => rank(game, a.id) - rank(game, b.id)).map((b) => (
                <div key={b.id} data-slide={b.id}>
                  <BuildCard w={w} b={b} onBuild={game.build} />
                </div>
              ))}
            </Slide>
          </div>
          <div className="feel-page is-map" inert={tab !== 3}>
            <MapPage game={game} go={go} shown={tab === 3} />
          </div>
        </div>
      </div>
      <nav className="feel-tabs">
        <i ref={mark} className="feel-mark" style={{ width: `${100 / TABS.length}%` }} />
        {TABS.map((t, i) => (
          <button type="button" key={t.id} aria-pressed={i === tab} onClick={() => setTab(i)}>
            <Icon name={t.id} size={24} />
            {t.name}
          </button>
        ))}
      </nav>
      {out && (
        <div className={`feel-wipe${out.closing ? ' is-closing' : ''}`} style={{ '--x': `${out.x}px`, '--y': `${out.y}px` } as React.CSSProperties}>
          <FightPanel
            make={() => game.fight(out.place)}
            onLeave={() => close()}
            onEnd={(win, f) => {
              game.travel(out.place.id);
              game.finish(out.place.id, win, fightHealth(f));
              setOut((o) => o && { ...o, won: win });
            }}
          >
            {out.won !== null && (
              <div className="feel-over">
                <div className="feel-result">
                  <h2>{out.won ? `${out.place.name} is yours` : 'Carried home'}</h2>
                  {out.won ? (
                    <>
                      <Haul p={out.place} />
                      <h3>Leave someone as its Keeper</h3>
                      <KeeperPick w={w} p={placeOf(w, out.place.id)!} onPick={(who, where) => {
                        game.keep(who, where);
                        close(() => setTab(0));
                      }} />
                      <button type="button" onClick={() => close(() => setTab(0))}>
                        Nobody for now
                      </button>
                    </>
                  ) : (
                    <>
                      <p>A day is lost carrying them back.</p>
                      <button type="button" onClick={() => close(() => setTab(0))}>
                        Back to camp
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </FightPanel>
        </div>
      )}
    </div>
  );
}

const rank = ({ w }: Game, id: string) => (w.built.includes(id) ? 2 : canPay(w, BUILDS.find((b) => b.id === id)!) ? 0 : 1);

interface Job {
  id: string;
  icon: string;
  title: string;
  line: string;
  button: string;
  run(el: HTMLElement): void;
  /** Leaves the list with a flick. Setting out does not: the screen itself moves. */
  flick?: boolean;
}

/** The few things worth doing now, each with the one button that does it. */
function Today({ game, go }: { game: Game; go(p: Place, el: HTMLElement): void }) {
  const { w } = game;
  const [leaving, setLeaving] = useState<string | null>(null);
  const jobs: Job[] = [];
  const free = w.people.filter((p) => !p.keeps);
  for (const p of w.places.filter((x) => x.cleared && !keeperOf(w, x.id))) {
    const best = free.sort((a, b) => b.skill[p.good] - a.skill[p.good])[0];
    if (!best || !best.skill[p.good]) continue;
    free.splice(free.indexOf(best), 1);
    const good = GOODS.find((g) => g.id === p.good)!.name.toLowerCase();
    jobs.push({ id: `keep${p.id}`, icon: p.good, title: p.name, line: `${best.name} would add ${best.skill[p.good]} ${good} a day`, button: `Send ${best.name}`, run: () => game.keep(best.id, p.id), flick: true });
  }
  for (const b of openBuilds(w)) if (canPay(w, b)) jobs.push({ id: b.id, icon: 'build', title: b.name, line: b.line, button: 'Build', run: () => game.build(b), flick: true });
  if (squadHurt(w)) {
    const low = Math.min(...Object.values(w.health));
    jobs.push({ id: 'rest', icon: 'rest', title: 'The squad is hurt', line: `Lowest health ${low}`, button: 'Rest a day', run: () => game.rest() });
  }
  const next = w.places.filter((p) => !p.cleared).sort((a, b) => a.foes.length - b.foes.length || walkDays(w, a.id) - walkDays(w, b.id)).slice(0, 2);
  const act = (j: Job, el: HTMLElement) => {
    if (!j.flick) return j.run(el);
    setLeaving(j.id);
    setTimeout(() => {
      j.run(el);
      setLeaving(null);
    }, 230);
  };
  return (
    <>
      <h2>Today</h2>
      <Slide className="feel-jobs">
        {jobs.map((j) => (
          <div key={j.id} data-slide={j.id} className={`feel-job${leaving === j.id ? ' is-leaving' : ''}`}>
            <Icon name={j.icon} size={28} />
            <span>
              <b>{j.title}</b>
              <small>{j.line}</small>
            </span>
            <button type="button" disabled={leaving !== null} onClick={(e) => act(j, e.currentTarget)}>
              {j.button}
            </button>
          </div>
        ))}
        {next.map((p) => (
          <div key={p.id} data-slide={p.id} className="feel-job is-place">
            <Guards p={p} />
            <span>
              <b>{p.name}</b>
              <small>{wayThere(w, p)} away</small>
            </span>
            <button type="button" onClick={(e) => go(p, e.currentTarget)}>
              Set out
            </button>
          </div>
        ))}
        {!next.length && <p data-slide="done">Every place is yours.</p>}
      </Slide>
      <h2>Stores</h2>
      <Flow w={w} />
    </>
  );
}

/** Everyone in a row of places. The badge slides to where you put them. */
function People({ game }: { game: Game }) {
  const { w } = game;
  const spots = [{ id: null as string | null, name: 'Camp', good: null as Place['good'] | null }, ...w.places.filter((p) => p.cleared).map((p) => ({ id: p.id as string | null, name: p.name, good: p.good as Place['good'] | null }))];
  return (
    <>
      <h2>People</h2>
      <Slide className="feel-lanes">
        {w.people.map((p) => (
          <div key={p.id} className="feel-lane">
            <b>{p.name}</b>
            <div>
              {spots.map((s) => {
                const here = p.keeps === s.id;
                return (
                  <button type="button" key={s.id ?? 'camp'} aria-pressed={here} onClick={() => game.keep(p.id, s.id)}>
                    {here && (
                      <i data-slide={p.id}>
                        <Badge p={p} size={34} />
                      </i>
                    )}
                    <span className={here ? 'is-here' : ''}>{s.good ? <Icon name={s.good} size={20} /> : <Icon name="camp" size={20} />}</span>
                    <small>{s.name}</small>
                    {s.good && <b>+{p.skill[s.good]}</b>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </Slide>
      {spots.length === 1 && <p className="muted">Take a place first. It shows up here as somewhere to send people.</p>}
      <h2>Places</h2>
      {w.places.filter((p) => p.cleared).map((p) => (
        <div key={p.id} className="feel-held">
          <b>{p.name}</b>
          <YieldBar w={w} p={p} />
        </div>
      ))}
    </>
  );
}

function MapPage({ game, go, shown }: { game: Game; go(p: Place, at: { x: number; y: number }): void; shown: boolean }) {
  const { w } = game;
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const land = useRef<LandView | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  if (!land.current) land.current = new LandView(w);
  const place = placeOf(w, open);
  useEffect(() => {
    const s = new Stage(canvas.current!);
    stage.current = s;
    s.world = land.current;
    s.go(0, 0, s.wide >= 900 ? 36 : 27, true);
    return () => s.stop();
  }, []);
  useEffect(() => {
    land.current!.set(w);
    land.current!.chosen = open;
    const p = placeOf(w, open);
    land.current!.route = p && !p.cleared ? road(w, w.squadAt, p.id) : [];
    stage.current!.onTap = (h) => {
      const hit = w.places.find((x) => hexEquals(x.at, h));
      setOpen(hit?.id ?? null);
      stage.current!.setInsets({ bottom: hit ? 250 : 0 });
      if (hit) {
        const to = hexToPixel(at(w, hit.id), 1);
        stage.current!.go(to.x, to.y);
      }
    };
  }, [w, open]);
  useEffect(() => {
    if (shown) return;
    setOpen(null);
    stage.current?.setInsets({ bottom: 0 });
  }, [shown]);
  return (
    <>
      <canvas ref={canvas} className="feel-canvas" />
      {place && (
        <div className="feel-popup" key={place.id}>
          <div className="feel-head">
            <div>
              <h2>{place.name}</h2>
              <small>{place.cleared ? 'You hold this place' : `${place.foes.length} creatures, ${wayThere(w, place)} away`}</small>
            </div>
            {!place.cleared && (
              <button type="button" onClick={() => go(place, stage.current!.toWindow(hexToPixel(place.at, 1)))}>
                Set out
              </button>
            )}
          </div>
          {place.cleared ? (
            <>
              <YieldBar w={w} p={place} />
              <KeeperPick w={w} p={place} onPick={game.keep} />
            </>
          ) : (
            <>
              <Guards p={place} full />
              <Haul p={place} />
            </>
          )}
        </div>
      )}
    </>
  );
}
