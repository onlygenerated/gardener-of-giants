import { useMemo, useRef, useState } from 'react';
import { hexDistance, hexEquals, hexKey, hexToPixel, parseHexKey, type Hex, type Point } from '../../hex/hex';
import { BONE, GOLD, INK, JADE, badge, bakeGround, boundsOf, creature, flag, hexPath, label, paid, site, stakes } from './art';
import { Bar, Face, Icon, Over, PersonFace, Stat, Toasts } from './bits';
import type { KindId } from '../../fight/rules';
import { shake, shards } from './drama';
import { burstRing, growth, mark } from './growth';
import * as L from './living';
import { MapView, SIZE } from './MapView';
import { standing } from './people';

const { TUNE, PLACE } = L;
const BOUNDS = boundsOf(L.LAND);
const SHARDS = ['#d63a36', '#ef9a34', '#8c5ad8', '#ffe08a'];
const HEART: Record<L.Temper, string> = { thorn: '#d63a36', spore: '#ef9a34', root: '#8c5ad8' };
const WHO: KindId[] = ['hunter', 'brewer', 'spotter'];
const NAMES = ['Ansa', 'Bram', 'Cleo', 'Dov'];

export function LivingScreen({ seed, start, onNew, onSame }: { seed: number; start?: L.Living; onNew(): void; onSame(): void }) {
  const [s, setNow] = useState(() => start ?? L.newLiving(seed));
  const [past, setPast] = useState<L.Living[]>([]);
  const [who, setWho] = useState(1);
  const [picked, setPicked] = useState<Hex | null>(null);
  const [calm, setCalm] = useState(false);
  const slides = useRef(new Map<number, Point>());
  const shown = useRef(new Map<string, { level: number; at: number }>());
  const night = useRef({ day: 1, at: -9999 });
  const ground = useMemo(() => {
    const clear = new Set([...s.sites.map((p) => p.hex), ...s.hearts.map((h) => h.hex), L.HOME].map(hexKey));
    return bakeGround(L.LAND.map((hex) => ({ hex, land: hexDistance(hex, L.HOME) >= 4 ? 1 : 0, blocked: s.rocks.includes(hexKey(hex)), clear: clear.has(hexKey(hex)) })), BOUNDS, seed);
    // The land never changes in a run.
    // eslint-disable-next-line
  }, [seed]);

  const act = (next: L.Living) => {
    if (next === s) return false;
    setPast([...past, s]);
    setNow(next);
    return true;
  };
  const q = s.squads.find((x) => x.id === who) ?? s.squads[0]!;
  const reach = useMemo(() => L.reach(s, q), [s, q]);
  const canAct = q.left > 0 && !q.guarding && !s.over && !s.gift;

  const paint = (c: CanvasRenderingContext2D, now: number) => {
    if (night.current.day !== s.day) night.current = { day: s.day, at: now };
    if (s.bursts.length) shake(c, now - night.current.at, Math.min(16, 5 + s.bursts.length));
    c.drawImage(ground, BOUNDS.x, BOUNDS.y, BOUNDS.w, BOUNDS.h);
    const px = (h: Hex) => hexToPixel(h, SIZE);
    const rows = [...L.LAND].sort((a, b) => px(a).y - px(b).y);
    if (canAct) for (const [k] of reach) {
      hexPath(c, px(parseHexKey(k)), SIZE * 0.86);
      c.fillStyle = 'rgba(255,245,210,.38)';
      c.fill();
    }
    for (const x of s.squads) if (x.guarding) for (const h of L.LAND) if (hexDistance(h, x.hex) <= 1) { hexPath(c, px(h), SIZE * 0.95); c.fillStyle = 'rgba(23,145,127,.42)'; c.fill(); c.strokeStyle = JADE; c.lineWidth = 3; c.stroke(); }
    for (const p of s.sites) if (p.held) { hexPath(c, px(p.hex), SIZE * 0.93); c.fillStyle = 'rgba(251,238,203,.5)'; c.fill(); c.strokeStyle = JADE; c.lineWidth = 4; c.stroke(); }
    for (const h of rows) {
      const at = px(h);
      const key = hexKey(h);
      if (hexEquals(h, L.HOME)) site(c, 'camp', at, now);
      const p = L.siteAt(s, h);
      const heart = L.heartAt(s, h);
      const lv = L.level(s, h);
      if (p) {
        c.globalAlpha = p.held ? 1 : 0.8;
        site(c, p.kind, at, now);
        c.globalAlpha = 1;
        if (p.held) { flag(c, at, now); stakes(c, at, p.stakes, TUNE.stakesMost); if (L.choked(s, p)) label(c, 'Choked', at.x, at.y - 30, 13, GOLD); }
      }
      if (heart) { site(c, 'heart', at, now, 0, HEART[heart.temper]); label(c, L.TEMPERS[heart.temper].name.replace(' heart', ''), at.x, at.y + 28, 13); }
      let was = shown.current.get(key);
      // At night each ring outward comes up a little later.
      if (!was || was.level !== lv) { was = { level: lv, at: was ? now + Math.min(1, (now - night.current.at) < 60 ? 1 : 0) * 220 : now }; shown.current.set(key, was); }
      if (lv > 0) growth(c, at, lv, now, Math.max(0.35, Math.min(1, (now - was.at) / 420)), h.q * 1.3 + h.r * 2.1 + 20, L.temperOf(s, h));
    }
    if (canAct) for (const h of L.LAND) if (hexDistance(h, q.hex) <= 1 && L.level(s, h) > 0) { hexPath(c, px(h), SIZE * 0.9); c.strokeStyle = BONE; c.lineWidth = 4; c.stroke(); }
    if (!s.over) for (const k of s.marks) { const h = parseHexKey(k); mark(c, px(h), now, L.level(s, k) >= 3, L.guarded(s, h)); }
    s.bursts.forEach((k, i) => { const age = (now - night.current.at - i * 90) / 700; burstRing(c, px(parseHexKey(k)), age); shards(c, px(parseHexKey(k)), age, SHARDS, 12); });
    for (const p of s.sites) if (p.held && !L.choked(s, p) && s.day > 1) paid(c, px(p.hex), `+${PLACE[p.kind].n}`, (now - night.current.at - 500) / 1500);
    if (picked) { hexPath(c, px(picked), SIZE * 0.96); c.strokeStyle = INK; c.lineWidth = 6; c.stroke(); c.strokeStyle = GOLD; c.lineWidth = 3; c.stroke(); }
    const spread = new Map<string, number>();
    for (const x of s.squads) {
      const n = spread.get(hexKey(x.hex)) ?? 0;
      spread.set(hexKey(x.hex), n + 1);
      const base = px(x.hex);
      const to = { x: base.x + (n ? (n % 2 ? 22 : -22) : 0), y: base.y + (n > 1 ? 12 : 0) };
      const at = slides.current.get(x.id) ?? { ...to };
      slides.current.set(x.id, at);
      at.x += (to.x - at.x) * 0.22;
      at.y += (to.y - at.y) * 0.22;
      const on = x.id === q.id;
      c.beginPath();
      c.ellipse(at.x, at.y + 20, 21, 9, 0, 0, 7);
      c.fillStyle = on ? GOLD : BONE;
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 2.5;
      c.stroke();
      const hop = Math.hypot(at.x - to.x, at.y - to.y) > 3 ? Math.abs(Math.sin(now / 80)) * 6 : on && canAct ? Math.abs(Math.sin(now / 380)) * 3 : 0;
      const foot = { x: at.x, y: at.y + 24 - hop };
      const kind = WHO[x.id - 1];
      if (kind) creature(c, kind, foot, 58);
      else standing(c, NAMES[x.id - 1]!, foot, 56);
      if (x.guarding) badge(c, 'G', at.x + 18, at.y - 24, JADE);
      else if (x.left) badge(c, String(x.left), at.x + 18, at.y - 24, INK);
    }
  };

  const tap = (h: Hex) => {
    if (s.over || s.gift || !L.LAND.some((x) => hexEquals(x, h))) { setPicked(null); return; }
    setCalm(false);
    const other = s.squads.filter((x) => hexEquals(x.hex, h));
    if (other.length) {
      // Squads that share camp take turns.
      const i = other.findIndex((x) => x.id === q.id);
      setWho(other[(i + 1) % other.length]!.id);
      setPicked(null);
      return;
    }
    if (L.level(s, h) > 0 && act(L.cut(s, q.id, h))) { setPicked(null); return; }
    if (act(L.move(s, q.id, h))) { setPicked(null); return; }
    setPicked(h);
  };

  const got = L.income(s);
  const own = L.held(s).length;
  const at = L.siteAt(s, picked ?? q.hex);
  const here = L.siteAt(s, q.hex);
  const heart = L.heartBy(s, q.hex);
  const over = L.overgrown(s);
  const can = (f: (s: L.Living, id: number) => L.Living) => f(s, q.id) !== s;
  const idle = s.squads.filter((x) => x.left > 0 && !x.guarding).length;
  const heartsLeft = s.hearts.length - L.burned(s);
  return (
    <div className="frontier-game">
      <div className="frontier-top">
        <span className="frontier-day"><b>Day {s.day}</b><small>{heartsLeft} {heartsLeft === 1 ? 'heart' : 'hearts'} left</small></span>
        <Stat id="food" name="Food" n={s.food} more={got.food} />
        <Stat id="wood" name="Wood" n={s.wood} more={got.wood} />
        <Stat id="resin" name="Resin" n={s.resin} more={got.resin} />
        <span className={`frontier-clock ${over > TUNE.full * 0.7 ? 'is-bad' : ''}`}><small>Overgrown</small><b>{over}/{TUNE.full}</b></span>
      </div>
      <div className="frontier-stage">
        <MapView bounds={BOUNDS} paint={paint} onTap={tap} label="The living land around camp" />
        <Toasts news={s.news} onPick={(id) => setPicked(s.news.find((n) => n.id === id)?.hex ?? null)} />
      </div>
      <div className="frontier-side">
        <div className="frontier-sheet">
          <section className="frontier-card">
            <div className="frontier-squads">
              {s.squads.map((x) => (
                <button key={x.id} type="button" aria-pressed={x.id === q.id} onClick={() => { setWho(x.id); setPicked(null); }}>
                  {WHO[x.id - 1] ? <Face kind={WHO[x.id - 1]!} /> : <PersonFace name={NAMES[x.id - 1]!} />}<span>{NAMES[x.id - 1]}<small>{x.guarding ? 'Guarding' : `${x.left} ${x.left === 1 ? 'move' : 'moves'}`}</small></span>
                </button>
              ))}
              {s.squads.length < TUNE.squadsMost && <button type="button" disabled={s.food < TUNE.squadCost} onClick={() => { if (act(L.newSquad(s))) setWho(s.squads.length + 1); }}><span>New squad<small>{TUNE.squadCost} food, eats {TUNE.squadEats}</small></span></button>}
            </div>
            <div className="frontier-acts">
              {here && !here.held && <button type="button" className="frontier-go" disabled={!can(L.claim)} onClick={() => act(L.claim(s, q.id))}>Claim {PLACE[here.kind].name.toLowerCase()}<small>1 move</small></button>}
              {here?.held && <button type="button" disabled={!can(L.stake)} onClick={() => act(L.stake(s, q.id))}>Stake {here.stakes}/{TUNE.stakesMost}<small>{TUNE.stakeCost} wood, 1 move</small></button>}
              {heart && <button type="button" className="frontier-go" disabled={!can(L.burnHeart)} onClick={() => act(L.burnHeart(s, q.id))}>Burn the heart<small>{s.resin}/{L.heartCost(s)} resin, 1 move</small></button>}
              <button type="button" disabled={!can(L.fire)} onClick={() => act(L.fire(s, q.id))}>Burn around<small>{TUNE.fireCost} resin, 1 move</small></button>
              <button type="button" disabled={!canAct} onClick={() => act(L.guard(s, q.id))}>Guard<small>ends its day</small></button>
              <button type="button" disabled={!past.length} onClick={() => { setNow(past.at(-1)!); setPast(past.slice(0, -1)); }}>Undo</button>
            </div>
            <Info s={s} hex={picked} />
            {at?.held && (
              <div className="frontier-row">
                {calm
                  ? <button type="button" onClick={() => { act(L.letGo(s, at.id)); setCalm(false); }}>Yes, give the {PLACE[at.kind].name.toLowerCase()} back</button>
                  : <button type="button" onClick={() => setCalm(true)}>Let the {PLACE[at.kind].name.toLowerCase()} go</button>}
                {calm && <button type="button" onClick={() => setCalm(false)}>Keep it</button>}
              </div>
            )}
            <div className="frontier-anger">
              <Bar name="Grows tonight" value={s.marks.length} max={12} tone="bad" text={String(s.marks.length)} />
              <Bar name="Next night" value={L.marksFor({ ...s, day: s.day + 1 })} max={12} tone="bad" text={String(L.marksFor({ ...s, day: s.day + 1 }))} />
              <Bar name="With 1 more place" value={L.marksFor({ ...s, day: s.day + 1 }, own + 1)} max={12} tone="gold" text={String(L.marksFor({ ...s, day: s.day + 1 }, own + 1))} />
            </div>
          </section>
          <div className="frontier-row frontier-main">
            <button type="button" className={idle ? '' : 'frontier-go'} disabled={!!s.over || s.gift} onClick={() => {
              const next = L.endDay(s);
              setPast([]);
              setNow(next);
              setPicked(null);
            }}>End the day{idle ? `, ${idle} ${idle === 1 ? 'squad has' : 'squads have'} moves left` : ''}</button>
          </div>
        </div>
      </div>
      {s.gift && (
        <div className="frontier-over"><div>
          <h2>The heart is ash</h2>
          <p>Something in it is still useful. Pick one.</p>
          {L.BOONS.filter((b) => !s.boons.includes(b.id)).map((b) => <button key={b.id} type="button" onClick={() => { setPast([]); setNow(L.choose(s, b.id)); }}>{b.name}<br /><small>{b.does}</small></button>)}
        </div></div>
      )}
      {s.over && (
        <Over title={s.over === 'won' ? 'The land lies still' : 'The land has closed over you'} onAgain={onNew} onSame={onSame}>
          <p>{s.over === 'won' ? 'All three hearts are burned. What you hold now is yours.' : 'There is more growth than ground. Camp still stands, but nothing around it is yours.'}</p>
          <Bar name="Days" value={s.day} max={50} tone="gold" text={String(s.day)} />
          <Bar name="Hearts burned" value={L.burned(s)} max={3} text={`${L.burned(s)}/3`} />
          <Bar name="Places held" value={own} max={12} text={String(own)} />
          <Bar name="Overruns" value={s.overruns} max={12} tone="bad" text={String(s.overruns)} />
        </Over>
      )}
    </div>
  );
}

function Info({ s, hex }: { s: L.Living; hex: Hex | null }) {
  if (!hex) return <p className="frontier-tip">Tap a light hex to walk there. Tap growth next to the squad to cut it.</p>;
  const p = L.siteAt(s, hex);
  const heart = L.heartAt(s, hex);
  const lv = L.level(s, hex);
  const marked = s.marks.includes(hexKey(hex));
  const temper = L.temperOf(s, hex);
  const name = heart ? L.TEMPERS[heart.temper].name : p ? PLACE[p.kind].name : s.rocks.includes(hexKey(hex)) ? 'Rock' : hexEquals(hex, L.HOME) ? 'Camp' : 'Open ground';
  return (
    <div className="frontier-info">
      <b>{name}</b>
      {p && <span><Icon id={PLACE[p.kind].gives} /> {PLACE[p.kind].gives[0]!.toUpperCase()}{PLACE[p.kind].gives.slice(1)} {PLACE[p.kind].n} a day{p.held && L.choked(s, p) ? ', choked: pays nothing' : ''}</span>}
      {temper && (heart || lv > 0) && <span>{heart ? '' : `${L.TEMPERS[temper].name}: `}{L.TEMPERS[temper].does}</span>}
      {heart && <span>Stand next to it with {L.heartCost(s)} resin to burn it</span>}
      {s.rocks.includes(hexKey(hex)) && <span>Nothing grows or walks here</span>}
      {lv > 0 && <span>Growth {lv}/3</span>}
      {marked && <span className="is-bad">{L.guarded(s, hex) ? 'Guarded tonight' : lv >= 3 ? 'Bursts tonight' : 'Grows tonight'}</span>}
      {p?.held && <span>Stakes {p.stakes}/{TUNE.stakesMost}</span>}
    </div>
  );
}
