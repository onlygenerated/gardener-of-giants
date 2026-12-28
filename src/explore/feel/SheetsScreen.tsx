import { useCallback, useEffect, useRef, useState } from 'react';
import { hexDistance, hexEquals, hexToPixel } from '../../hex/hex';
import { Icon } from './bits';
import { FightHud, fightHealth, fightInsets } from './Fight';
import { JobList } from './Jobs';
import { Badge, BuildCard, Flow, Guards, Haul, KeeperPick, StoreStrip, YieldBar, wayThere } from './parts';
import { Sheet, type Snap } from './Sheet';
import { BOARD, FightView, Stage } from './stage';
import { BUILDS, LandView, at, placeOf, road, squadHurt, useWorld, type Person, type Place } from './world';

const HOME_ZOOM = 27;
const INSIDE = 0.105;

/** Way A: one map, always there. Everything else is a sheet that slides over it, and a fight is the camera going in. */
export function SheetsScreen({ seed }: { seed: number }) {
  const game = useWorld(seed);
  const { w } = game;
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const land = useRef<LandView | null>(null);
  const [open, setOpen] = useState<string>('camp');
  const [back, setBack] = useState(true);
  const [snap, setSnap] = useState<Snap>('peek');
  const [fight, setFight] = useState<{ view: FightView; place: Place } | null>(null);
  const [away, setAway] = useState(false);
  const [won, setWon] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const place = placeOf(w, open);

  if (!land.current) land.current = new LandView(w);

  useEffect(() => {
    const s = new Stage(canvas.current!);
    stage.current = s;
    s.world = land.current;
    s.setInsets(s.wide >= 900 ? { left: 380, top: 60 } : { top: 52, bottom: 80 }, true);
    // Start far out and settle in on the camp.
    s.go(0, 0, 15, true);
    s.go(0, 0, s.wide >= 900 ? 36 : HOME_ZOOM);
    // The sheet opens by itself once the map has settled, so the first thing to do is in sight.
    const show = setTimeout(() => setSnap((x) => (x === 'peek' ? (s.wide >= 900 ? 'full' : 'open') : x)), 900);
    s.pace = 4;
    return () => {
      clearTimeout(show);
      s.stop();
    };
  }, []);

  useEffect(() => land.current!.set(w), [w]);

  const show = useCallback((id: string, to: Snap = 'open') => {
    setBack(id === 'camp');
    setOpen(id);
    setSnap(to);
    setLost(false);
    if (id !== won) setWon(null);
    const s = stage.current!;
    s.pace = 7;
    const p = hexToPixel(at(w, id), 1);
    s.go(p.x, p.y, Math.max(s.goal.z, id === 'camp' ? HOME_ZOOM : 32));
  }, [w, won]);

  useEffect(() => {
    const s = stage.current!;
    if (fight) return;
    s.onTap = (h) => {
      if (away) return;
      const hit = w.places.find((p) => hexEquals(p.at, h));
      if (hit) show(hit.id);
      else if (hexEquals(h, { q: 0, r: 0 })) show('camp');
      else {
        // Bare ground puts the sheet away.
        if (s.wide < 900) setSnap('peek');
      }
    };
    // On a wide screen the sheet stands beside the map, so it can stay.
    s.onDragStart = () => s.wide < 900 && setSnap((x) => (x === 'gone' ? x : 'peek'));
    land.current!.chosen = open;
    land.current!.route = place && !place.cleared && !away ? road(w, w.squadAt, place.id) : away ? land.current!.route : [];
  }, [w, open, fight, place, away, show]);

  const onHeight = useCallback((px: number) => {
    const s = stage.current;
    if (!s || s.nearGoal) return;
    if (s.wide >= 900) s.setInsets({ left: 380, bottom: 0, top: 60, right: 0 });
    // Past half way the sheet covers the map, so the camera stays where it was.
    else s.setInsets({ left: 0, right: 0, top: 52, bottom: Math.min(px, 420) });
  }, []);

  const setOut = (p: Place) => {
    const s = stage.current!;
    const l = land.current!;
    setAway(true);
    setSnap('gone');
    const path = road(w, w.squadAt, p.id);
    const to = hexToPixel(p.at, 1);
    const from = hexToPixel(at(w, w.squadAt), 1);
    s.pace = 3.5;
    s.go((to.x + from.x) / 2, (to.y + from.y) / 2, Math.min(34, s.fit(Math.abs(to.x - from.x) + 5, Math.abs(to.y - from.y) + 5)));
    l.walk(path, () => {
      game.travel(p.id);
      const view = new FightView(game.fight(p));
      s.fight = view;
      s.fightAt = to;
      s.fightSize = INSIDE;
      s.locked = true;
      s.nearGoal = 1;
      s.pace = 4.6;
      l.hide = p.id;
      l.route = [];
      const frame = () => {
        s.setInsets(fightInsets(s));
        s.go(to.x, to.y + BOARD.middle * INSIDE, s.fit(BOARD.wide, BOARD.tall) / INSIDE);
      };
      frame();
      s.onSize = frame;
      setTimeout(() => setFight({ view, place: p }), 620);
    });
  };

  const comeOut = (win: boolean | null) => {
    const s = stage.current!;
    const { view, place: p } = fight!;
    s.onSize = () => {};
    s.nearGoal = 0;
    s.locked = false;
    s.pace = 4.6;
    s.setInsets(s.wide >= 900 ? { left: 380, right: 0, top: 60, bottom: 0 } : { left: 0, right: 0, top: 52, bottom: 380 });
    const to = win === false ? { x: 0, y: 0 } : hexToPixel(p.at, 1);
    s.go(to.x, to.y, 34);
    setTimeout(() => {
      land.current!.hide = null;
      s.fight = null;
    }, 900);
    setFight(null);
    setTimeout(() => {
      // Leaving keeps the squad outside with the place still guarded. Losing carries them home.
      if (win !== null) game.finish(p.id, win, fightHealth(view.fight));
      setAway(false);
      setWon(win ? p.id : null);
      setLost(win === false);
      setBack(win === false);
      setOpen(win === false ? 'camp' : p.id);
      setSnap('open');
    }, 650);
  };

  // ---------- Dragging a person onto the map ----------

  const ghost = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Person | null>(null);
  const [say, setSay] = useState('');
  const lift = (e: React.PointerEvent, p: Person) => {
    if (e.button !== 0) return;
    const home = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x0 = e.clientX;
    const y0 = e.clientY;
    let up = false;
    const put = (x: number, y: number) => {
      if (ghost.current) ghost.current.style.transform = `translate(${x - 26}px, ${y - 60}px)`;
    };
    const over = (x: number, y: number) => {
      // The person hangs above the finger, so that is where they land.
      const h = stage.current!.hexAt(x, y - 34);
      const near = w.places.filter((q) => q.cleared && hexDistance(q.at, h) <= 1).sort((a, b) => hexDistance(a.at, h) - hexDistance(b.at, h))[0];
      return near ?? null;
    };
    const move = (m: PointerEvent) => {
      if (!up && Math.hypot(m.clientX - x0, m.clientY - y0) > 6) {
        up = true;
        setHeld(p);
        const s = stage.current!;
        if (s.wide < 900) setSnap('peek');
        s.go(0, 0, Math.min(24, s.fit(17, 17)));
      }
      if (!up) return;
      requestAnimationFrame(() => put(m.clientX, m.clientY));
      const q = over(m.clientX, m.clientY);
      land.current!.hot = q?.id ?? null;
      setSay(q ? `${p.name} adds ${p.skill[q.good]} ${q.good} a day` : 'Drop on a place you hold');
    };
    const end = (m: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!up) return;
      const q = m.type === 'pointerup' ? over(m.clientX, m.clientY) : null;
      land.current!.hot = null;
      setSay('');
      const el = ghost.current;
      const to = q ? stage.current!.toWindow(hexToPixel(q.at, 1)) : { x: home.x + 26, y: Math.min(home.y, window.innerHeight - 40) + 60 };
      if (el) {
        const a = el.animate([{ transform: el.style.transform }, { transform: `translate(${to.x - 26}px, ${to.y - (q ? 26 : 60)}px) scale(${q ? 0.4 : 0.8})`, opacity: q ? 1 : 0.2 }], { duration: 240, easing: 'cubic-bezier(0.16, 0.9, 0.3, 1)', fill: 'forwards' });
        a.onfinish = () => setHeld(null);
      } else setHeld(null);
      if (q) setTimeout(() => game.keep(p.id, q.id), 200);
      else setSnap('open');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const holdings = w.places.filter((p) => p.cleared);
  const idle = w.people.filter((p) => !p.keeps);
  const allDone = holdings.length === w.places.length;

  return (
    <div className="feel-a">
      <canvas ref={canvas} className="feel-canvas" />
      <div className={`feel-float${fight || away ? ' is-gone' : ''}`}>
        <StoreStrip w={w} short />
      </div>
      {fight && <FightHud stage={stage.current!} view={fight.view} onEnd={comeOut} onLeave={() => comeOut(null)} />}
      <Sheet
        snap={snap}
        onSnap={setSnap}
        onHeight={onHeight}
        view={`${open}${won === open ? 'won' : ''}`}
        back={back}
        head={
          place ? (
            <>
              <div>
                <h2>{place.name}</h2>
                <small>{place.cleared ? (won === place.id ? 'Yours now' : 'You hold this place') : `${place.foes.length} creatures, ${wayThere(w, place)} away`}</small>
              </div>
              {place.cleared ? (
                <button type="button" onClick={() => show('camp', 'peek')}>
                  Done
                </button>
              ) : (
                <button type="button" onClick={() => setOut(place)}>
                  <Icon name="sword" size={18} /> Set out
                </button>
              )}
            </>
          ) : (
            <>
              <div>
                <h2>{lost ? 'Carried home' : 'Camp'}</h2>
                <small>{lost ? 'A day lost. Rest, then try again.' : allDone ? 'Every place is yours.' : squadHurt(w) ? 'The squad is hurt' : holdings.length && idle.length ? `${idle.length} without a place` : 'All is well'}</small>
              </div>
              <button type="button" onClick={game.rest}>
                <Icon name="rest" size={18} /> Rest a day
              </button>
            </>
          )
        }
      >
        {place && !place.cleared && (
          <>
            <Guards p={place} full />
            <h3>What you would carry home</h3>
            <Haul p={place} />
          </>
        )}
        {place && place.cleared && (
          <>
            {won === place.id && (
              <>
                <h3>Carried home</h3>
                <Haul p={place} />
              </>
            )}
            <h3>Daily yield</h3>
            <YieldBar w={w} p={place} />
            <h3>Keeper</h3>
            <KeeperPick w={w} p={place} onPick={(who, where) => {
              game.keep(who, where);
              // Just taken: with a Keeper picked there is nothing left to do here, so go on to the next job.
              if (won === place.id && where) setTimeout(() => show('camp'), 650);
            }} />
          </>
        )}
        {!place && (
          <>
            <h3>Do next</h3>
            {/* Rest is already the button at the top of this sheet. */}
            <JobList game={game} rest={false} most={4} go={(p) => {
              setBack(false);
              setOpen(p.id);
              setOut(p);
            }} />
            <h3>People</h3>
            <div className="feel-folk">
              {w.people.map((p) => (
                <button type="button" key={p.id} className={`feel-person${held?.id === p.id ? ' is-lifted' : ''}`} onPointerDown={(e) => lift(e, p)} onClick={() => p.keeps && show(p.keeps)}>
                  <Badge p={p} size={46} />
                  <b>{p.name}</b>
                  <small>{placeOf(w, p.keeps)?.name ?? 'At camp'}</small>
                </button>
              ))}
            </div>
            <p className="muted feel-tip">{holdings.length ? 'Drag someone onto a place you hold to make them its Keeper.' : 'Tap a place on the map to see what guards it.'}</p>
            <h3>Build</h3>
            <div className="feel-builds">
              {BUILDS.map((b) => (
                <BuildCard key={b.id} w={w} b={b} onBuild={game.build} />
              ))}
            </div>
            <h3>Stores</h3>
            <Flow w={w} />
          </>
        )}
      </Sheet>
      {held && (
        <div ref={ghost} className="feel-ghost">
          <Badge p={held} size={52} />
        </div>
      )}
      {say && <div className="feel-say">{say}</div>}
    </div>
  );
}
