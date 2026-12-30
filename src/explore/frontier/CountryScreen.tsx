import { useEffect, useMemo, useRef, useState } from 'react';
import { hexEquals, hexKey, hexToPixel, parseHexKey, type Hex, type Point } from '../../hex/hex';
import { BONE, GOLD, INK, JADE, LANDS, RED, air, badge, bakeGround, boundsOf, creature, flag, giant, hexPath, label, paid, site, stakes, trail } from './art';
import { Bar, Face, GiantFace, Icon, Over, Stat, Toasts, PersonFace } from './bits';
import * as C from './country';
import { clash, dust, shake } from './drama';
import { FightCard } from './FightCard';
import { growth, mark } from './growth';
import { MapView, SIZE } from './MapView';
import { standing } from './people';

const { FOES, RULES } = C;
const BOUNDS = boundsOf(C.HEXES);
const TIMES = ['Morning', 'Noon', 'Evening', 'Night'];

/** Things that slide on the map: where each one is drawn now. */
type Slides = Map<string, Point>;
function slide(m: Slides, id: string, to: Point): Point {
  const p = m.get(id);
  if (!p) { m.set(id, { ...to }); return to; }
  p.x += (to.x - p.x) * 0.2;
  p.y += (to.y - p.y) * 0.2;
  return p;
}

export function CountryScreen({ seed, start, onNew, onSame }: { seed: number; start?: C.Country; onNew(): void; onSame(): void }) {
  const [s, setS] = useState(() => start ?? C.newCountry(seed));
  const [picked, setPicked] = useState<Hex | null>(null);
  const [going, setGoing] = useState<Hex | null>(null);
  /** The raid the squad is walking to meet, wherever it goes. */
  const [hunt, setHunt] = useState<number | null>(null);
  const [tab, setTab] = useState<'map' | 'people' | 'make'>('map');
  const [eye, setEye] = useState({ hex: C.CAMP, key: 'start' });
  const slides = useRef<Slides>(new Map());
  const morning = useRef({ day: s.day, at: -9999 });
  const blocked = useMemo(() => new Set(s.blocked), [s.blocked]);
  const ground = useMemo(() => {
    const clear = new Set([...s.spots.map((p) => hexKey(p.hex)), hexKey(C.CAMP)]);
    return bakeGround(C.HEXES.map((hex) => ({ hex, land: C.landOf(hex), blocked: s.blocked.includes(hexKey(hex)), clear: clear.has(hexKey(hex)) })), BOUNDS, seed);
    // The land never changes in a run.
    // eslint-disable-next-line
  }, [seed]);
  const look = (hex: Hex) => setEye({ hex, key: `${hexKey(hex)} ${Math.random()}` });

  // Walking, a step at a time, until something happens.
  useEffect(() => {
    if (!going) return;
    const raid = s.raids.find((r) => r.id === hunt);
    const to = raid ? raid.hex : going;
    if (s.fight || s.over || s.offer.length || hexEquals(s.squad, to) || (hunt !== null && !raid)) { setGoing(null); setHunt(null); return; }
    const t = setTimeout(() => {
      const way = C.wayTo(s.squad, to, blocked);
      if (!way || way.length < 2) { setGoing(null); return; }
      const next = C.walk(s, way[1]!);
      setS(next);
      setEye({ hex: next.squad, key: `${next.day} ${next.step} ${hexKey(next.squad)}` });
      const fresh = next.news.filter((n) => n.id >= s.nextId);
      if (next === s || fresh.some((n) => n.tone === 'bad' && !(n.raid && hunt !== null))) setGoing(null);
    }, 330);
    return () => clearTimeout(t);
  }, [going, hunt, s, blocked]);

  const seen = useMemo(() => new Set(s.seen), [s.seen]);
  const route = useMemo(() => {
    const to = (going && s.raids.find((r) => r.id === hunt)?.hex) ?? going ?? picked;
    return to && !hexEquals(to, s.squad) && !blocked.has(hexKey(to)) ? C.wayTo(s.squad, to, blocked) : null;
  }, [going, hunt, picked, s.squad, s.raids, blocked]);

  // Raids that struck, each with the moment it did.
  const strikes = useRef(new Map<number, { hex: Hex; taken: boolean; at: number }>());
  useEffect(() => {
    const last = s.struck.at(-1);
    if (last) { look(last.hex); setGoing(null); setHunt(null); }
  }, [s.struck]);

  const paint = (c: CanvasRenderingContext2D, now: number) => {
    for (const x of s.struck) if (!strikes.current.has(x.id)) strikes.current.set(x.id, { ...x, at: now + 260 });
    for (const x of strikes.current.values()) if (x.taken) shake(c, now - x.at, 13);
    c.drawImage(ground, BOUNDS.x, BOUNDS.y, BOUNDS.w, BOUNDS.h);
    if (picked) { hexPath(c, hexToPixel(picked, SIZE), SIZE * 0.95); c.strokeStyle = BONE; c.lineWidth = 5; c.stroke(); c.strokeStyle = INK; c.lineWidth = 2; c.stroke(); }
    site(c, 'camp', hexToPixel(C.CAMP, SIZE), now);
    for (const h of C.HEXES) if (hexKey(h) in s.growth) growth(c, hexToPixel(h, SIZE), 2, now, 1, h.q * 1.3 + h.r * 2.1 + 40, 'thorn');
    for (const k of Object.keys(s.marks)) mark(c, hexToPixel(parseHexKey(k), SIZE), now, false, false);
    const spots = [...s.spots].sort((a, b) => hexToPixel(a.hex, SIZE).y - hexToPixel(b.hex, SIZE).y);
    for (const p of spots) {
      if (!p.seen) continue;
      const at = hexToPixel(p.hex, SIZE);
      if (p.kind === 'giant') { if (p.state === 'wild') giant(c, at, now); continue; }
      if (p.state === 'held') { hexPath(c, at, SIZE * 0.93); c.fillStyle = 'rgba(251,238,203,.45)'; c.fill(); c.strokeStyle = JADE; c.lineWidth = 4; c.stroke(); }
      c.globalAlpha = p.state === 'done' ? 0.45 : 1;
      site(c, p.kind as 'den', at, now, p.land);
      c.globalAlpha = 1;
      if (p.state === 'held') {
        stakes(c, at, p.walls, RULES.wallsMost);
        flag(c, at, now);
        const n = C.guardsOf(s, p.id).length;
        if (n) badge(c, String(n), at.x - 25, at.y - 20, JADE);
        if (C.choked(s, p)) label(c, 'Choked', at.x, at.y - 34, 13, GOLD);
      } else if (p.state === 'wild') {
        const own = p.pack[0]!;
        creature(c, FOES[own].kind, { x: at.x + 19, y: at.y + 25 }, 30, true);
        if (p.pack.length > 1) label(c, `x${p.pack.length}`, at.x + 28, at.y + 2, 16);
        if (p.kind === 'den' && p.awake) label(c, 'Awake', at.x, at.y - 34, 12, GOLD);
      }
    }
    for (const h of C.HEXES) if (seen.has(hexKey(h))) air(c, hexToPixel(h, SIZE), C.landOf(h), now, h.q * 7 + h.r * 13 + 300);
    // The dark over land nobody has seen. Its color still shows how far out it is.
    for (const h of C.HEXES) {
      if (seen.has(hexKey(h))) continue;
      const at = hexToPixel(h, SIZE);
      hexPath(c, at, SIZE + 0.8);
      c.fillStyle = LANDS[C.landOf(h)]!.leaf;
      c.globalAlpha = 0.93;
      c.fill();
      c.globalAlpha = 0.14;
      c.fillStyle = '#fff';
      const drift = Math.sin(now / 1900 + h.q * 1.7 + h.r) * 5;
      c.beginPath();
      c.ellipse(at.x + drift, at.y, 25, 9, 0, 0, 7);
      c.ellipse(at.x - drift - 8, at.y + 11, 17, 6, 0, 0, 7);
      c.fill();
      c.globalAlpha = 1;
    }
    const giantSpot = s.spots.find((p) => p.kind === 'giant')!;
    if (giantSpot.state === 'wild' && !seen.has(hexKey(giantSpot.hex))) giant(c, hexToPixel(giantSpot.hex, SIZE), now);
    C.BANDS.forEach((name, i) => {
      const row = i === 0 ? null : RULES.rows - 2 - RULES.bandEnds[i - 1]!;
      if (row !== null) label(c, name, BOUNDS.x + 74, hexToPixel({ q: 0, r: row + 2 }, SIZE).y, 15, LANDS[i]!.glow);
    });
    for (const r of s.raids) trail(c, r.path, RED, now);
    if (route) trail(c, route, GOLD, now);
    for (const r of s.raids) {
      const at = slide(slides.current, `r${r.id}`, hexToPixel(r.hex, SIZE));
      if (r.foe === 'giant') { giant(c, at, now); continue; }
      dust(c, at, now, r.id);
      const bob = Math.abs(Math.sin(now / 260 + r.id)) * 3;
      r.pack.slice(1).forEach((f, i) => creature(c, FOES[f].kind, { x: at.x - 17 + i * 34, y: at.y + 12 - bob }, 38));
      creature(c, FOES[r.foe].kind, { x: at.x, y: at.y + 24 - bob }, 52);
      badge(c, String(r.strength), at.x + 22, at.y - 22, RED, BONE, 13);
    }
    // The light of the hour, and what came in this morning.
    const light = [null, null, 'rgba(230,110,40,.13)', 'rgba(20,20,80,.3)'][s.step];
    if (light) { c.fillStyle = light; c.fillRect(BOUNDS.x, BOUNDS.y, BOUNDS.w, BOUNDS.h); }
    if (morning.current.day !== s.day) morning.current = { day: s.day, at: now };
    for (const p of s.spots) if (p.state === 'held' && !C.choked(s, p)) { const n = C.pays(p); paid(c, hexToPixel(p.hex, SIZE), `+${n.food || n.wood}`, (now - morning.current.at) / 1500); }
    for (const x of strikes.current.values()) clash(c, hexToPixel(x.hex, SIZE), now - x.at, x.taken);
    const squad = C.squadOf(s);
    const at = slide(slides.current, 'squad', hexToPixel(s.squad, SIZE));
    const moving = Math.hypot(at.x - hexToPixel(s.squad, SIZE).x, at.y - hexToPixel(s.squad, SIZE).y) > 3;
    c.beginPath();
    c.ellipse(at.x, at.y + 20, 31, 13, 0, 0, 7);
    c.strokeStyle = INK; c.lineWidth = 7; c.stroke();
    c.strokeStyle = GOLD; c.lineWidth = 4; c.stroke();
    squad.map((p, i) => ({ p, x: [0, -17, 17, -9, 9][i]!, y: [30, 22, 22, 12, 12][i]! })).sort((a, b) => a.y - b.y)
      .forEach((o, i) => standing(c, o.p.name, { x: at.x + o.x, y: at.y + o.y - (moving ? Math.abs(Math.sin(now / 90 + i)) * 5 : 0) }, 42, s.facing < 0));
  };

  const tap = (h: Hex) => {
    setGoing(null);
    setHunt(null);
    setTab('map');
    if (!C.HEXES.some((x) => hexEquals(x, h))) { setPicked(null); return; }
    // A second tap on the same hex walks there.
    if (picked && hexEquals(picked, h) && route) { setGoing(h); return; }
    setPicked(h);
  };

  const got = C.income(s);
  const giantDays = RULES.giantWakes - s.day;
  const place = picked ? s.spots.find((p) => hexEquals(p.hex, picked) && p.seen) : undefined;
  const here = C.spotAt(s, s.squad);
  const squad = C.squadOf(s);
  const step = C.nextStep(s);
  // No need to point at what is already open.
  const tip = step?.at && picked && hexEquals(step.at, picked) ? null : step?.at && hexEquals(step.at, s.squad) ? null : step;
  const canMake = C.GEAR.some((g) => C.canMake(s, g));

  return (
    <div className="frontier-game">
      <div className="frontier-top">
        <span className="frontier-day"><b>Day {s.day}</b><small>{TIMES[s.step]}</small></span>
        <Stat id="food" name="Food" n={s.food} more={got.food} />
        <Stat id="wood" name="Wood" n={s.wood} more={got.wood} />
        <span className={`frontier-clock ${giantDays <= 10 ? 'is-bad' : ''}`}><small>Giant wakes</small><b>{giantDays > 0 ? `${giantDays} days` : 'Awake'}</b></span>
      </div>
      <div className="frontier-stage">
        <MapView bounds={BOUNDS} paint={paint} onTap={tap} label="The land around camp" focus={{ ...hexToPixel(eye.hex, SIZE), key: eye.key }} />
        <div className="frontier-raids">
          {[...s.raids].sort((a, b) => Number(isSafe(s, a)) - Number(isSafe(s, b)) || C.raidDays(s, a) - C.raidDays(s, b)).slice(0, 4).map((r) => {
            const stands = r.to === -1 ? C.holds(s, 'camp') : r.to >= 0 ? C.holds(s, r.to) : 0;
            const safe = isSafe(s, r);
            return (
              <button key={r.id} type="button" className={safe ? 'is-safe' : 'is-bad'} onClick={() => { look(r.hex); setPicked(r.to >= 0 ? s.spots[r.to]!.hex : C.CAMP); setTab('map'); }}>
                {r.foe === 'giant' ? <GiantFace /> : <Face kind={FOES[r.foe].kind} />}
                <span><b>{r.to === -1 ? 'Camp' : r.to >= 0 ? C.nameOf(s.spots[r.to]!) : 'Turning'}, {C.raidDays(s, r)} {C.raidDays(s, r) === 1 ? 'day' : 'days'}</b><small>{r.foe === 'giant' ? 'Stop it' : safe ? `Holds: ${stands} against ${r.strength}` : `Falls: ${stands} against ${r.strength}`}</small></span>
              </button>
            );
          })}
        </div>
        <Toasts news={s.news.filter((n) => !n.raid)} onPick={(id) => { const h = s.news.find((n) => n.id === id)?.hex; if (h) look(h); }} />
      </div>
      <div className="frontier-side">
        <nav className="frontier-tabs">
          <button type="button" aria-pressed={tab === 'map'} onClick={() => setTab('map')}>{place || picked ? 'Place' : 'Squad'}</button>
          <button type="button" aria-pressed={tab === 'people'} onClick={() => setTab('people')}>People {s.people.length}</button>
          <button type="button" aria-pressed={tab === 'make'} onClick={() => setTab('make')}>Make{canMake ? ' (ready)' : ''}</button>
        </nav>
        <div className="frontier-sheet">
          {tip && tab === 'map' && !going && (
            <button type="button" className="frontier-next" onClick={() => { if (tip.tab) setTab(tip.tab); if (tip.at) { setPicked(tip.at); look(tip.at); } }}><b>Next</b> {tip.text}</button>
          )}
          {tab === 'people' && <People s={s} setS={setS} />}
          {tab === 'make' && <Make s={s} setS={setS} />}
          {tab === 'map' && (
            <>
              <HexCard s={s} setS={setS} hex={picked ?? s.squad} route={route} meet={(r) => { setHunt(r.id); setGoing(r.hex); }} />
              <div className="frontier-main">
              <SquadLine s={s} />
              <div className="frontier-row">
                {going ? <button type="button" onClick={() => { setGoing(null); setHunt(null); }}>Stop</button>
                  : route && squad.length > 0 ? <button type="button" className="frontier-go" onClick={() => setGoing(picked)}>Walk there, {days(route.length - 1)}</button>
                    : here?.state === 'wild' && squad.length > 0 ? <button type="button" className="frontier-go" onClick={() => setS(C.enter(s))}>Fight</button> : null}
                <button type="button" title="A quarter of a day" onClick={() => { setGoing(null); setS(C.wait(s)); }}>Wait</button>
                {(C.atCamp(s) || here?.state === 'held') && <button type="button" onClick={() => { let n = s; const struck = []; do { n = C.wait(n); struck.push(...n.struck); } while (n.step !== 0 && !n.fight && !n.over); setGoing(null); setS({ ...n, struck }); }}>Rest</button>}
                {!C.atCamp(s) && !going && <button type="button" onClick={() => { setPicked(null); setGoing(C.CAMP); }}>Go home</button>}
              </div>
              </div>
            </>
          )}
        </div>
      </div>
      {s.offer.length > 0 && !s.over && (
        <div className="frontier-over"><div>
          <h2>Something in the den</h2>
          <p>The squad can carry one of these home.</p>
          {s.offer.map((id) => { const f = C.FINDS.find((x) => x.id === id)!; return <button key={id} type="button" onClick={() => setS(C.keep(s, id))}>{f.name}<br /><small>For {f.helps === 'guard' ? 'guarding' : 'going out'}: {f.does}</small></button>; })}
        </div></div>
      )}
      {s.fight && <FightCard s={s} setS={setS} />}
      {s.over && (
        <Over title={s.over === 'won' ? 'The living giant is beaten' : 'The land has won'} onAgain={onNew} onSame={onSame}>
          <p>{s.over === 'won' ? 'Its steps stop, and for the first time the far country is quiet. Chapter one ends here.' : s.people.length ? 'The living giant walked through everything you built. Whoever could run, ran.' : 'Nobody is left to go out.'}</p>
          <Bar name="Days" value={s.day} max={RULES.giantWakes + 7} tone="gold" text={String(s.day)} />
          <Bar name="Places held" value={s.spots.filter((p) => p.state === 'held').length} max={12} text={String(s.spots.filter((p) => p.state === 'held').length)} />
          <Bar name="People lost" value={s.lost} max={10} tone="bad" text={String(s.lost)} />
        </Over>
      )}
    </div>
  );
}

const isSafe = (s: C.Country, r: C.Raid) => r.foe !== 'giant' && r.to >= -1 && C.holds(s, r.to < 0 ? 'camp' : r.to) >= r.strength;

function days(steps: number): string {
  const d = Math.round((steps / RULES.stepsADay) * 4) / 4;
  return d === 1 ? '1 day' : `${d} days`;
}

type Do = { s: C.Country; setS(s: C.Country): void };

function HexCard({ s, setS, hex, route, meet }: Do & { hex: Hex; route: Hex[] | null; meet(r: C.Raid): void }) {
  const [adding, setAdding] = useState(false);
  const land = C.landOf(hex);
  const p = s.spots.find((x) => hexEquals(x.hex, hex) && x.seen);
  const camp = hexEquals(hex, C.CAMP);
  const known = s.seen.includes(hexKey(hex));
  const raid = s.raids.find((r) => (p ? r.to === p.id : camp && r.to === -1) && r.foe !== 'giant');
  const id = p ? p.id : 'camp';
  if (!p && !camp) {
    return (
      <section className="frontier-card">
        <h2>{known ? C.BANDS[land] : 'Unknown ground'}</h2>
        <p>{s.blocked.includes(hexKey(hex)) && known ? 'Nobody gets through here.' : `${FOES[C.BAND_FOE[land]!].many} live this far out.`}{hexKey(hex) in s.growth ? ' It is overgrown. Walking in clears it and takes 1 more step.' : hexKey(hex) in s.marks ? ' It grows over tomorrow.' : ''}{route || hexEquals(hex, s.squad) ? '' : ' There is no way there.'}</p>
      </section>
    );
  }
  const guards = C.guardsOf(s, id);
  const coming = C.comingTo(s, id);
  const pay = p && C.pays(p);
  return (
    <section className="frontier-card">
      <h2>{camp ? 'Camp' : C.nameOf(p!)} <small>{C.BANDS[land]}</small></h2>
      {p?.state === 'wild' && <Pack pack={p.pack} />}
      {p?.state === 'wild' && C.squadOf(s).length > 0 && <Weigh s={s} pack={p.pack} />}
      {p?.kind === 'giant' && p.state === 'wild' && <p>Beat it to win. It gets up on day {RULES.giantWakes} and walks to camp, with {RULES.giantAwake}x its health.</p>}
      {p?.kind === 'den' && p.state === 'wild' && <p>{p.awake ? `Next raid in ${Math.max(1, p.next - s.day)} days. Clear it to stop them.${p.nest ? ' It grows 1 hex a day toward you until then.' : ''}` : 'Asleep. It wakes when you go this far out, or later by itself.'}</p>}
      {p?.kind === 'ruin' && p.state === 'wild' && <p>Someone may be hiding here, and there are stores to take.</p>}
      {p?.state === 'done' && <p>Nothing is left here.</p>}
      {pay && (pay.food > 0 || pay.wood > 0) && p.state !== 'done' && (
        <div className="frontier-pay"><span>Expected daily yield</span>{p.state === 'held' && C.choked(s, p) && <b className="is-bad">Choked: nothing</b>}{pay.food > 0 && <b><Icon id="food" /> Food {pay.food}</b>}{pay.wood > 0 && <b><Icon id="wood" /> Wood {pay.wood}</b>}</div>
      )}
      {(camp || p?.state === 'held') && (
        <>
          <Bar name="Defense" value={C.holds(s, id)} max={Math.max(20, raid?.strength ?? 0)} text={String(C.holds(s, id))} />
          {raid
            ? <Bar name={`${FOES[raid.foe].name} raid`} value={raid.strength} max={Math.max(20, raid.strength)} tone="bad" text={String(raid.strength)} />
            : <Bar name="Usual raid here" value={C.raidStrength(land, s.day)} max={20} tone="gold" text={String(C.raidStrength(land, s.day))} />}
          {raid && C.squadOf(s).length > 0 && <button type="button" onClick={() => meet(raid)}>Meet the raid with the squad: {raid.pack.length} {raid.pack.length === 1 ? FOES[raid.foe].name : FOES[raid.foe].many}</button>}
          <div className="frontier-chips">
            {[...guards, ...coming].map((g) => (
              <button key={g.id} type="button" title="Send home" disabled={camp} onClick={() => setS(C.send(s, g.id, 'camp'))}>
                <PersonFace name={g.name} />{g.name}<small>{g.from > s.day ? `in ${g.from - s.day} days` : camp ? `${g.hp}/${g.max}` : 'send home'}</small>
              </button>
            ))}
          </div>
          {!camp && p && (
            <div className="frontier-row">
              <button type="button" aria-expanded={adding} disabled={!s.people.some((x) => x.at === 'camp' && x.from <= s.day)} onClick={() => setAdding(!adding)}>Post a guard</button>
              <button type="button" disabled={s.wood < RULES.wallCost || p.walls >= RULES.wallsMost} onClick={() => setS(C.build(s, p.id))}>Wall {p.walls}/{RULES.wallsMost}, {RULES.wallCost} wood</button>
            </div>
          )}
          {adding && p && (
            <div className="frontier-chips">
              {s.people.filter((x) => x.at === 'camp' && x.from <= s.day).map((x) => (
                <button key={x.id} type="button" onClick={() => { setS(C.send(s, x.id, p.id)); setAdding(false); }}>
                  <PersonFace name={x.name} />{x.name}<small>+{C.might(s, x)}, {C.daysTo(p.hex)} {C.daysTo(p.hex) === 1 ? 'day' : 'days'}</small>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function SquadLine({ s }: { s: C.Country }) {
  const squad = C.squadOf(s);
  if (!squad.length) return <p>Nobody is in the squad. Pick people in People while the squad is at camp.</p>;
  return (
    <div className="frontier-squad">
      {squad.map((p) => <div key={p.id}><PersonFace name={p.name} /><span>{p.name}{p.poison && <b className="is-bad"> Poisoned</b>}</span><Bar value={p.hp} max={p.max} tone={p.hp < p.max * 0.4 ? 'bad' : 'good'} /></div>)}
    </div>
  );
}

/** Theirs against yours, for one round and in all. */
function Weigh({ s, pack }: { s: C.Country; pack: C.Foe[] }) {
  const squad = C.squadOf(s);
  const hits = Math.floor(squad.reduce((n, p) => n + C.might(s, p), 0) * (s.finds.includes('banner') ? 1.25 : 1));
  const health = pack.reduce((n, f) => n + FOES[f].hp, 0);
  const max = Math.max(hits, health);
  return <div><Bar name="Their health" value={health} max={max} tone="bad" text={String(health)} /><Bar name="You a round" value={hits} max={max} text={String(hits)} /></div>;
}

function Pack({ pack }: { pack: C.Foe[] }) {
  const kinds = [...new Set(pack)];
  return (
    <div className="frontier-pack">
      {kinds.map((k) => (
        <div key={k}>
          {k === 'giant' ? <GiantFace /> : <Face kind={FOES[k].kind} />}
          <div><b>{pack.filter((x) => x === k).length} {pack.filter((x) => x === k).length === 1 ? FOES[k].name : FOES[k].many}</b><small>Health {FOES[k].hp}, hits for {FOES[k].hit}</small><p>{FOES[k].note}</p></div>
        </div>
      ))}
    </div>
  );
}

function People({ s, setS }: Do) {
  const squad = C.squadOf(s);
  const home = C.atCamp(s);
  const where = (p: C.Person) => (p.at === 'squad' ? 'Squad' : p.at === 'camp' ? (p.from > s.day ? `Walking home, ${p.from - s.day} days` : 'Camp') : `${p.from > s.day ? 'On the way to' : 'Guards'} ${C.nameOf(s.spots[p.at]!).toLowerCase()}`);
  return (
    <section className="frontier-card">
      <h2>People <small>Squad {squad.length}/{C.squadMost(s)}</small></h2>
      {!home && <p>The squad can change at camp. A guard can join it where they stand.</p>}
      <ul className="frontier-people">
        {s.people.map((p) => {
          const canJoin = C.send(s, p.id, 'squad') !== s;
          return (
            <li key={p.id}>
              <PersonFace name={p.name} />
              <div><b>{p.name}</b><small>{where(p)}</small></div>
              <div><Bar name="Health" value={p.hp} max={p.max} tone={p.hp < p.max * 0.4 ? 'bad' : 'good'} /><Bar name="Damage" value={C.might(s, p)} max={8} tone="gold" text={String(C.might(s, p))} /></div>
              {p.at === 'squad'
                ? <button type="button" disabled={!home} onClick={() => setS(C.send(s, p.id, 'camp'))}>Stay home</button>
                : canJoin ? <button type="button" onClick={() => setS(C.send(s, p.id, 'squad'))}>Join squad</button>
                  : typeof p.at === 'number' ? <button type="button" onClick={() => setS(C.send(s, p.id, 'camp'))}>Send home</button> : <span />}
            </li>
          );
        })}
      </ul>
      <button type="button" disabled={s.food < C.newcomerCost(s) || s.people.length >= RULES.peopleMost} onClick={() => setS(C.recruit(s))}>Bring in a newcomer, {C.newcomerCost(s)} food</button>
      <p>Everyone eats 1 food a day. Won fights make the squad tougher, guards stay as they are.</p>
    </section>
  );
}

function Make({ s, setS }: Do) {
  return (
    <section className="frontier-card">
      <h2>Make <small>for everyone at once</small></h2>
      <ul className="frontier-gear">
        {C.GEAR.map((g) => {
          const part = C.PARTS.find((p) => p.id === g.part)!;
          const has = s.gear.includes(g.id);
          return (
            <li key={g.id} className={has ? 'is-done' : ''}>
              <div><b><Icon id={g.part} /> {g.name}</b><p>{g.does}.</p></div>
              {has ? <em>Made</em> : (
                <>
                  <div><Bar name={part.name} value={Math.min(s.parts[g.part], g.parts)} max={g.parts} text={`${s.parts[g.part]}/${g.parts}`} /><Bar name="Wood" value={Math.min(s.wood, g.wood)} max={g.wood} text={`${s.wood}/${g.wood}`} /></div>
                  <button type="button" disabled={!C.canMake(s, g)} onClick={() => setS(C.make(s, g.id))}>Make</button>
                </>
              )}
            </li>
          );
        })}
        {s.finds.map((id) => { const f = C.FINDS.find((x) => x.id === id)!; return <li key={id} className="is-done"><div><b>{f.name}</b><p>{f.does}</p></div><em>Found</em></li>; })}
      </ul>
    </section>
  );
}
