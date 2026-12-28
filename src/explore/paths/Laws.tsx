import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { Face, Giant, Icon } from './art';
import { Card, Climbing, Line, Meter, big, num } from './bits';
import { Scene } from './Finales';
import { dist, walk } from './land';
import {
  AMMO, ASK, BASE, CARVED, CLOSEST, GROUPS, IN, LAWS, SITES, VOLLEYS, WARES, WAYS, able, afterwards, betFor, closeMult, folk, giantAt, left, nearBones, newWorld, open, pays, scare, tripTo, turn,
  type Ammo, type Do, type Group, type LawId, type Site, type Way, type World,
} from './laws';
import type { PersonId } from './roads';
import { Tries } from './Nearby';
import { useValley } from './valleys';
import { Valley, type Mark } from './Valley';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const CREW: PersonId[] = ['lookout', 'gardener', 'climber', 'hunter', 'smith', 'peddler', 'carpenter', 'brawler'];
type Tab = 'place' | 'laws' | 'camp' | 'volley';
type Send = (a: Do) => void;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export function Laws({ seed }: { seed: number }) {
  const [w, act] = useReducer(turn, seed, newWorld);
  const [tab, setTab] = useState<Tab>('place');
  const [picked, setPicked] = useState<number | null>(null);
  const look = useValley();
  const [heard, setHeard] = useState(false);
  const busy = !!w.trip || w.wait > 0;
  useEffect(() => {
    if (!busy || w.facing) return;
    const id = setTimeout(() => act({ t: 'tick' }), 560);
    return () => clearTimeout(id);
  }, [w, busy]);
  const pick = useCallback((h: number) => { setPicked(h); setTab('place'); }, []);
  const marks: Mark[] = useMemo(() => w.sites.map((s) => ({
    id: s.id, hex: s.hex, kind: s.kind, label: s.kind === 'standing' ? 'Stone' : s.kind === 'grove' ? 'Resin' : SITES[s.kind].name, lost: s.lost,
    spent: (s.kind === 'traveler' || s.kind === 'bones' || s.kind === 'standing') && s.visits > 0 || (s.kind === 'den' && s.back > w.day),
  })), [w.sites, w.day]);
  const site = picked === null ? undefined : w.sites.find((s) => s.hex === picked && w.seen[s.hex]);
  const last = w.log[w.log.length - 1];
  const solved = GROUPS.filter((g) => open(w, g).length === 1).length;

  if (w.facing) return <VolleyFinale w={w} act={act} />;
  return (
    <div className="paths-play">
      <div className="paths-stores">
        <span><Icon of="day" /><b>{w.day}</b><small>Day</small></span>
        {WARES.map((k) => <span key={k}><Icon of={k} /><b>{num(w.stock[k])}</b><small>{k === 'food' ? `-${num(w.crew * 0.5)}` : cap(k)}</small></span>)}
        <span className={left(w) <= 4 ? 'is-low' : ''}><Icon of="giant" /><b>{left(w)}</b><small>{left(w) === 1 ? 'day' : 'days'}</small></span>
      </div>
      <div className="paths-field" style={{ background: look.fog[1] }}>
        <Valley land={w.land} seen={(h) => w.seen[h]} marks={marks} squad={w.squad} crew={w.crew} giant={w.giant} picked={picked} onPick={pick}
          route={w.trip ? w.trip.route : picked !== null && picked !== w.squad && !busy ? walk(w.squad, picked) : []} pops={w.pops} ring={(h) => w.seen[h] && nearBones(w, h) && open(w, 'land').includes('blood')} />
        <p className="paths-where">{look.name}</p>
      </div>
      <p key={w.log.length} className={`paths-toast${last.tone ? ` is-${last.tone}` : ''}`}><b>Day {last.day}</b> {last.text}</p>
      <div className="paths-panel">
        <nav className="paths-tabs">
          {(['place', 'laws', 'camp', 'volley'] as Tab[]).map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); if (t === 'place') setPicked(null); }}>{cap(t)}{t === 'laws' ? ` ${solved}/4` : ''}</button>)}
        </nav>
        <div className="paths-sheet">
          {tab === 'place' && (picked === null ? <Tries w={w} pick={pick} show={setTab} /> : <SiteSheet w={w} hex={picked} site={site} busy={busy} act={act} />)}
          {tab === 'laws' && <LawSheet w={w} busy={busy} act={act} />}
          {tab === 'camp' && <CampSheet w={w} busy={busy} act={act} walkHome={() => act({ t: 'go', hex: w.land.camp, site: -1 })} />}
          {tab === 'volley' && <Forecast w={w} busy={busy} act={act} />}
        </div>
      </div>
      {!heard && (
        <Card title={`${look.name}, gone strange`} wide>
          <div className="paths-opening"><Scene dusk><g transform="translate(90 26)"><Giant /></g></Scene></div>
          <p>The giant reaches camp in {left(w)} days, and nothing you own would scratch it. But this land breaks the rules you know. Four strange laws hold here, and nobody will tell you which.</p>
          <p>Try things and see what they do. Name a law while you are still unsure and it pays more. Carve the ones you know into standing stones and they grow. Then stack them all into three great throws.</p>
          <button type="button" onClick={() => setHeard(true)}>Start looking</button>
        </Card>
      )}
    </div>
  );
}

function SiteSheet({ w, hex, site, busy, act }: { w: World; hex: number; site?: Site; busy: boolean; act: Send }) {
  const here = w.squad === hex;
  const d = here ? 1 : tripTo(w, hex);
  const shot = <Throw w={w} busy={busy} act={act} />;
  if (hex === w.land.camp) return <><h2>Camp</h2>{here ? <button type="button" disabled={busy} onClick={() => act({ t: 'rest' })}>Wait a day</button> : <button type="button" disabled={busy} onClick={() => act({ t: 'go', hex, site: -1 })}>Walk home, {days(d)}</button>}</>;
  if (!site) return <><h2>{w.seen[hex] ? 'Open ground' : 'Unknown ground'}</h2>{here ? <button type="button" disabled={busy} onClick={() => act({ t: 'rest' })}>Wait a day</button> : <button type="button" disabled={busy} onClick={() => act({ t: 'go', hex, site: -1 })}>{w.seen[hex] ? 'Walk' : 'Scout'} there, {days(d)}</button>}{shot}</>;
  const kind = SITES[site.kind];
  const soon = w.land.path.slice(w.giant).indexOf(hex);
  if (site.lost) return <><h2>{kind.name}</h2><p className="paths-warn">Trampled by the giant.</p></>;
  const laws = open(w, 'land');
  return (
    <>
      <h2>{kind.name}</h2>
      <p className="paths-hint">{kind.line}</p>
      {soon >= 0 && <p className="paths-warn">In the giant's way, {days(soon)} from now.</p>}
      {kind.ware && (
        <>
          <h3>{laws.length > 1 ? `On day ${w.day + d} it would give, if the law is` : `On day ${w.day + d} it gives`}</h3>
          {laws.map((l) => { const x = pays(w, l, site, w.day + d); return <Line key={l} icon={kind.ware} name={LAWS[l].name} value={`+${num(BASE * x * (w.carved.includes('land') ? 2 : 1))}`} tone={x > 1 ? 'good' : undefined} />; })}
          <button type="button" className="paths-main" disabled={busy} onClick={() => act(here ? { t: 'gather', site: site.id } : { t: 'go', hex, site: site.id })}>{here ? 'Gather again' : 'Go and gather'}, {days(d)}</button>
        </>
      )}
      {site.kind === 'den' && (site.back > w.day + d ? <p className="paths-hint">Empty. Something will move in again on day {site.back}.</p> : (
        <>
          <h3>Ways in</h3>
          {(Object.keys(WAYS) as Way[]).map((k) => {
            const c = WAYS[k].cost;
            const beasts = open(w, 'beasts');
            const state = !beasts.includes(k) ? 'Wrong way' : beasts.length === 1 ? 'Clean win' : 'Unknown';
            const total = d + WAYS[k].days;
            return <div key={k} className="paths-deal"><span>{c && <Icon of={c[0]} />}{c ? `${c[1]} ${c[0]}` : days(total)}</span><small className={state === 'Clean win' ? 'is-good' : state === 'Wrong way' ? 'is-bad' : ''}>{state}</small><button type="button" disabled={busy || (!!c && w.stock[c[0]] < c[1])} onClick={() => act(here ? { t: 'hunt', site: site.id, way: k } : { t: 'go', hex, site: site.id, way: k })}>{WAYS[k].name}, {days(total)}</button></div>;
          })}
          <Line icon="trophy" name="The right way" value={`+${w.carved.includes('beasts') ? 6 : 3} pairs of horns`} tone="good" /><Line icon="trophy" name="A wrong way" value="+1 pair, 1 hurt" tone="bad" />
        </>
      ))}
      {(site.kind === 'traveler' || site.kind === 'bones') && (site.visits ? <p className="paths-hint">Nothing more to learn here.</p> : (
        <>
          {site.kind === 'traveler' ? <><Line icon="people" name="People" value="+1" /><Line icon="law" name="Laws ruled out" value="1" /></> : <Line icon="law" name="Giant laws ruled out" value="2" />}
          <button type="button" className="paths-main" disabled={busy} onClick={() => act({ t: 'go', hex, site: site.id })}>{site.kind === 'traveler' ? 'Go and talk' : 'Go and look'}, {days(d)}</button>
        </>
      ))}
      {site.kind === 'standing' && (site.visits ? <p className="paths-hint">This stone has its law now.</p> : (
        <>
          <h3>Carve a law you have named, and it grows</h3>
          {GROUPS.map((g) => {
            const ok = !!w.named[g] && !w.carved.includes(g);
            return <button key={g} type="button" className="paths-law" disabled={busy || !here || !ok} onClick={() => act({ t: 'carve', group: g })}><b>{w.named[g] ? LAWS[w.truth[g]].name : ASK[g].title}</b><small>{w.carved.includes(g) ? 'Already carved' : w.named[g] ? `${CARVED[g]}, 1 day` : 'Not named yet'}</small></button>;
          })}
          {!here && <button type="button" className="paths-main" disabled={busy} onClick={() => act({ t: 'go', hex, site: site.id })}>Walk there, {days(d)}</button>}
        </>
      ))}
      {shot}
    </>
  );
}

function Throw({ w, busy, act }: { w: World; busy: boolean; act: Send }) {
  const far = dist(w.squad, giantAt(w));
  if (far > 2) return null;
  const laws = open(w, 'giant');
  if (laws.length === 1) return null;
  return (
    <>
      <h3>The giant is in reach. Test something on it, 1 day</h3>
      <div className="paths-acts" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>{AMMO.map((g) => <button key={g} type="button" className="paths-act" disabled={busy || w.stock[g] < 2 || !laws.includes(g)} onClick={() => act({ t: 'throw', good: g })}><Icon of={g} /><small>{laws.includes(g) ? `2 ${g}` : 'Ruled out'}</small></button>)}</div>
    </>
  );
}

function LawSheet({ w, busy, act }: { w: World; busy: boolean; act: Send }) {
  const [on, setOn] = useState<LawId | null>(null);
  return (
    <>
      <p className="paths-hint">Crossed out means it cannot be so. Tap a law to name it. Fewer clues, bigger prize.</p>
      {GROUPS.map((g: Group) => {
        const list = open(w, g);
        const named = w.named[g];
        const spoiled = w.spoiled.includes(g);
        return (
          <section key={g} className="paths-group">
            <header><h2>{ASK[g].title}</h2>{named ? <span className="paths-badge">Named, {num(named)}x</span> : spoiled ? <span className="paths-badge is-bad">Bet lost</span> : <span className="paths-badge">Worth {num(betFor(w, g))}x</span>}</header>
            {list.length > 1 && <p className="paths-hint">{ASK[g].how}</p>}
            {IN[g].map((l) => {
              const out = !list.includes(l);
              return <button key={l} type="button" className={`paths-law${out ? ' is-out' : ''}${list.length === 1 && !out ? ' is-true' : ''}`} aria-pressed={on === l} disabled={out || busy} onClick={() => setOn(on === l ? null : l)}><b>{LAWS[l].name}</b>{!out && <small>{LAWS[l].line}</small>}</button>;
            })}
            {on && list.includes(on) && !named && !spoiled && (
              <>
                {list.length > 1 && <p className="paths-warn">If you are wrong, you lose 2 days and this prize.</p>}
                <button type="button" disabled={busy} onClick={() => { act({ t: 'name', law: on }); setOn(null); }}>Name it: {LAWS[on].name}, {num(betFor(w, g))}x</button>
              </>
            )}
          </section>
        );
      })}
    </>
  );
}

function CampSheet({ w, busy, act, walkHome }: { w: World; busy: boolean; act: Send; walkHome(): void }) {
  const home = w.squad === w.land.camp;
  const laws = open(w, 'folk');
  const fit = able(w);
  return (
    <>
      <div className="paths-crew">{CREW.slice(0, w.crew).map((p, i) => <Face key={p} who={p} hurt={i >= fit} />)}</div>
      <Line icon="people" name="People fit to throw" value={`${fit} of ${w.crew}`} />
      <Line icon="food" name="Eaten each day" value={num(w.crew * 0.5)} />
      <Line icon="trophy" name="Pairs of horns" value={w.trophies} />
      <h3>{laws.length > 1 ? 'They would throw this hard, if the law is' : 'They throw this hard'}</h3>
      {laws.map((l) => <Line key={l} icon="strength" name={LAWS[l].name} value={`${num(folk(l, fit, w.stock.food))}x`} />)}
      {home ? <button type="button" disabled={busy || laws.length === 1} onClick={() => act({ t: 'practice' })}>{laws.length === 1 ? 'Nothing more to learn from practice' : 'Practice, 1 day'}</button> : <button type="button" disabled={busy} onClick={walkHome}>Walk home to practice, {days(tripTo(w, w.land.camp))}</button>}
      <div className="paths-acts is-two">
        <button type="button" disabled={busy || w.crew <= 1} onClick={() => act({ t: 'send' })}>Send 1 away</button>
        <button type="button" disabled={busy || w.stock.food <= 0} onClick={() => act({ t: 'feast' })}>Give food away</button>
      </div>
    </>
  );
}

function Forecast({ w, busy, act }: { w: World; busy: boolean; act: Send }) {
  const [good, setGood] = useState<Ammo>('stone');
  const giant = open(w, 'giant');
  const crew = open(w, 'folk');
  const known = giant.length === 1 && crew.length === 1;
  const g = giant.length === 1 ? (giant[0] === good ? (w.carved.includes('giant') ? 10 : 5) : 1) : giant.includes(good) ? null : 1;
  const f = crew.length === 1 ? folk(crew[0], able(w), w.stock.food) * (w.carved.includes('folk') ? 2 : 1) : null;
  let total = Math.floor(w.stock[good]) * scare(w) * (g ?? 1) * (f ?? able(w));
  for (const x of GROUPS) total *= w.named[x] ?? 1;
  return (
    <div className="paths-sum">
      <h2>If you threw it all today</h2>
      <div className="paths-ammo">{AMMO.map((a) => <button key={a} type="button" aria-pressed={good === a} onClick={() => setGood(a)}><Icon of={a} /><b>{Math.floor(w.stock[a])}</b><small>{cap(a)}</small></button>)}</div>
      <Line icon={good} name={`${cap(good)} thrown`} value={Math.floor(w.stock[good])} />
      <Line icon="giant" name="What hurts the giant" value={g === null ? 'Unknown' : `${g}x`} />
      <Line icon="people" name="Your people" value={f === null ? 'Unknown' : `${num(f)}x`} />
      <Line icon="trophy" name="Horns on show" value={`${num(scare(w))}x`} />
      {GROUPS.filter((x) => w.named[x]).map((x) => <Line key={x} icon="law" name={`Named: ${LAWS[w.truth[x]].name}`} value={`${num(w.named[x]!)}x`} />)}
      <div className="paths-total"><span>{known ? 'Damage' : 'Damage, at least about'}</span><b>{big(total)}</b></div>
      <Meter icon="giant" name="To stop it" have={total} need={w.maxHealth} text={big(w.maxHealth)} />
      <button type="button" disabled={busy} onClick={() => act({ t: 'face' })}>Face it now</button>
      <p className="paths-hint">You get {VOLLEYS} throws. This ends the chapter.</p>
      <h3>Testing</h3>
      <button type="button" onClick={() => act({ t: 'test' })}>Skip to the end with a full store</button>
    </div>
  );
}

function VolleyFinale({ w, act }: { w: World; act: Send }) {
  const [shown, setShown] = useState(99);
  const v = w.volleys[w.volleys.length - 1];
  const step = v ? Math.min(shown, v.parts.length - 1) : 0;
  const playing = !!v && shown < v.parts.length;
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setShown((n) => n + 1), 620);
    return () => clearTimeout(id);
  }, [shown, playing]);
  const before = v && playing ? Math.min(w.maxHealth, w.maxHealth - w.volleys.slice(0, -1).reduce((n, x) => n + x.total, 0)) : w.health;
  const over = !playing && (w.health <= 0 || w.volleys.length >= VOLLEYS || AMMO.every((a) => w.stock[a] < 1));
  const down = !playing && w.health <= 0;
  const all = w.volleys.reduce((n, x) => n + x.total, 0);
  const now = v ? v.parts[step].total : 0;
  const after = afterwards(w);
  return (
    <div className="paths-final">
      <div className={`paths-stage${v && !playing ? ' is-shaken' : ''}`} key={`${w.volleys.length}-${playing}`}>
        <Scene dusk>
          <g style={{ transform: `translate(${120 + (down ? 30 : 0) - w.nerve * 12}px, ${24 - w.nerve * 5}px) scale(${1 + w.nerve * 0.05})`, transition: 'transform .6s' }}><Giant kneel={down} walking={!down} crack={w.health < w.maxHealth / 2 && !playing} rider={!down} silk={!down} /></g>
          <g transform="translate(34 176)">{CREW.slice(0, Math.min(6, Math.max(1, able(w)))).map((p, i) => <Face key={p} who={p} in={{ x: (i % 3) * 25 - 8, y: Math.floor(i / 3) * 22 - 14, size: 26 }} />)}</g>
          {playing && <g key={shown} className="paths-fly" style={{ transformOrigin: '60px 160px' }}><circle cx="60" cy="160" r={7 + step * 3} fill={v.good === 'resin' ? '#e8942b' : v.good === 'silk' ? '#fffdf0' : v.good === 'iron' ? '#8d9296' : '#b9ae9a'} stroke="#2b2620" strokeWidth="2" /></g>}
        </Scene>
        {v && <div className="paths-tally">{v.parts.slice(0, step + 1).map((p, i) => <Line key={i} name={p.name} value={p.value} />)}<div className={`paths-tally-total${now >= w.maxHealth ? ' is-huge' : ''}`}><Climbing key={w.volleys.length * 100 + step} to={now} ms={420} /></div></div>}
      </div>
      <div className="paths-desk">
        <p className="paths-said">{playing ? 'Everything you have, all at once.' : !v ? 'It fills the valley from side to side. Three throws.' : down ? (all >= w.maxHealth * 3 ? 'It does not fall so much as stop being there.' : 'It folds its legs and does not get up.') : over ? 'The dust clears, and it is still walking.' : `${big(v.total)} damage. It keeps coming.`}</p>
        <Meter icon="giant" name="The giant" have={before} need={w.maxHealth} tone="bad" text={big(before)} />
        <Meter icon="day" name="Throws left" have={VOLLEYS - w.volleys.length} need={VOLLEYS} tone="warm" />
        {!over && !playing && <div className="paths-ammo">{AMMO.map((a) => <button key={a} type="button" disabled={w.stock[a] < 1} onClick={() => { act({ t: 'fire', good: a }); setShown(0); }}><Icon of={a} /><b>{Math.floor(w.stock[a])}</b><small>{open(w, 'giant').includes(a) ? (open(w, 'giant').length === 1 ? (w.carved.includes('giant') ? '10x' : '5x') : `Throw ${a}`) : '1x'}</small></button>)}</div>}
        {!over && !playing && <>
          <Line icon="people" name="People fit to throw" value={able(w)} />
          <Line icon="strength" name="How close it is" value={`${closeMult(w.nerve)}x`} />
          <button type="button" className="paths-act" disabled={w.nerve >= CLOSEST} onClick={() => act({ t: 'closer' })}><span>{w.nerve >= CLOSEST ? 'It cannot come any closer' : 'Let it come closer'}</span>{w.nerve < CLOSEST && <small>Throws {closeMult(w.nerve + 1)}x{able(w) > 1 ? ', but 1 person is hurt' : ''}</small>}</button>
          <p className="paths-hint">Each throw uses all of one thing.</p>
        </>}
        {over && w.end === null && <div className="paths-over">{down && <Line icon="strength" name="More than you needed" value={`${num(all / w.maxHealth)}x`} tone="good" />}<button type="button" onClick={() => act({ t: 'end' })}>{down ? 'What comes next' : 'Go on'}</button></div>}
      </div>
      {w.end !== null && (
        <Card title={w.end ? 'Chapter one is over' : 'It walked on'}>
          <h3>The laws of this land were</h3>
          {GROUPS.map((g) => <Line key={g} icon="law" name={LAWS[w.truth[g]].name} value={w.named[g] ? `Named, ${num(w.named[g]!)}x` : 'Not named'} tone={w.named[g] ? 'good' : undefined} />)}
          <Line icon="strength" name="Total damage" value={big(all)} />
          {w.end ? <><h3>Chapter two starts easier</h3>{after.good.map((t) => <p key={t} className="paths-carry is-good">{t}</p>)}<h3>And harder</h3>{after.bad.map((t) => <p key={t} className="paths-carry is-bad">{t}</p>)}</> : <p>The camp stands. Chapter one goes on.</p>}
          <button type="button" onClick={() => { setShown(99); act({ t: 'again' }); }}>Throw again</button>
          <p className="paths-hint">Restart plays this land again. New world deals other laws.</p>
        </Card>
      )}
    </div>
  );
}
