import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { EngineArt, Face, Giant, Icon } from './art';
import { Card, Line, Meter, num, type IconName } from './bits';
import { ClimbFinale, ReinFinale, Scene, SiegeFinale } from './Finales';
import { daysTo, walk } from './land';
import {
  DEAL, GOODS, PEOPLE, PLACES, ROADS, RUN_FROM, TRUST_NEEDED, WORKS, affords, blocked, canFace, chapterTwo, costOf, daily, dailyOf, daysLeft, eaten, isHurt, lends, needs, newGame, nowOf, odds, rumors,
  speaks, speed, step, strength, type Game, type Good, type PersonId, type Road, type Stock, type Work,
} from './roads';
import { meetingOf, nameOf, whoCan } from './meetings';
import { Nearby } from './Nearby';
import { useValley } from './valleys';
import { BeastArt } from './Beasts';
import { NATURE, NATURES, canWatch, possible, prizeNow, type Nature } from './natures';
import { BEASTS, MOODS, ROUNDS, TRICKS, canTrick, hitFor, safeWith, type Blow } from './skirmish';
import { Valley, type Mark } from './Valley';

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const ROAD: Record<Road, { name: string; line: string; go: string; icon: IconName }> = {
  fight: { name: 'Fight it', line: 'Climb the giant and cut its harness.', go: 'Climb it', icon: 'strength' },
  trade: { name: 'Trade for a rein', line: 'Win over the colonizers, then walk it with silk.', go: 'Take the rein', icon: 'trust' },
  siege: { name: 'Build engines', line: 'Shoot it down on its way in.', go: 'Load the engines', icon: 'wood' },
};
const WORK: Record<Work, { name: string; line: string; road: Road | null }> = {
  weapon: { name: 'Better weapons', line: 'More strength', road: null },
  hooks: { name: 'Hooks and rope', line: 'A way up the giant', road: 'fight' },
  signal: { name: 'Signal fire', line: 'A colonizer scout comes to camp for 1 deal', road: 'trade' },
  rein: { name: 'Silk rein', line: 'Steers a giant', road: 'trade' },
  ballista: { name: 'Ballista', line: 'Fires every 2 turns, best on the harness', road: 'siege' },
  thrower: { name: 'Stone thrower', line: 'Fires every 3 turns, best on the shell', road: 'siege' },
  snare: { name: 'Silk snare', line: 'Holds it for 2 turns, once', road: 'siege' },
};
const TAG: Partial<Record<string, string>> = {};

type Tab = 'place' | 'roads' | 'camp' | 'people';

function Goods({ title, of, sign = '+' }: { title: string; of: Stock; sign?: string }) {
  const list = Object.entries(of);
  if (!list.length) return null;
  return <><h3>{title}</h3>{list.map(([k, n]) => <Line key={k} icon={k as Good} name={cap(k)} value={`${sign}${num(n)}`} />)}</>;
}

function PersonLine({ g, who }: { g: Game; who: PersonId }) {
  const p = PEOPLE[who];
  const hurt = isHurt(g, who);
  return (
    <div className="paths-person">
      <Face who={who} hurt={hurt} />
      <div><b>{p.name}</b><small>{p.gift}</small></div>
      <span className="paths-person-n"><Icon of="strength" />{hurt ? 0 : p.strength + g.lessons}{hurt && <em>Back in {g.hurt[who]! - g.day} days</em>}</span>
    </div>
  );
}

export function Roads({ seed }: { seed: number }) {
  const [g, act] = useReducer(step, seed, newGame);
  const [tab, setTab] = useState<Tab>('place');
  const [picked, setPicked] = useState<number | null>(null);
  const look = useValley();
  const [heard, setHeard] = useState(false);
  const [chosen, setChosen] = useState<PersonId[]>([]);
  const busy = !!g.trip || !!g.skirmish;

  useEffect(() => {
    if (!g.trip) return;
    const id = setTimeout(() => act({ t: 'tick' }), 560);
    return () => clearTimeout(id);
  }, [g]);

  const pick = useCallback((h: number) => { setPicked(h); setTab('place'); }, []);
  const marks: Mark[] = useMemo(() => g.places.map((p) => ({
    id: p.id, hex: p.hex, kind: p.kind, label: PLACES[p.kind].name === 'Climbers\u2019 cache' ? 'Cache' : PLACES[p.kind].name, held: p.done && !p.lost && !!PLACES[p.kind].daily,
    spent: p.done && !PLACES[p.kind].daily && p.kind !== 'traders', lost: p.lost, tag: !p.done && p.danger && p.kind !== 'traders' ? String(p.danger) : TAG[p.kind],
  })), [g.places]);
  const place = picked === null ? undefined : g.places.find((p) => p.hex === picked);
  const known = picked !== null && g.seen[picked];
  const d = daily(g);
  const left = daysLeft(g);
  const last = g.log[g.log.length - 1];

  if (g.final) {
    const F = g.final === 'fight' ? ClimbFinale : g.final === 'trade' ? ReinFinale : SiegeFinale;
    return <F game={g} done={(won) => act({ t: 'end', won })} />;
  }

  const days = picked !== null ? daysTo(g.squad, picked, speed(g)) : 0;
  const goText = (verb: string) => `${verb}, ${days} ${days === 1 ? 'day' : 'days'}`;

  return (
    <div className="paths-play">
      <div className="paths-stores">
        {GOODS.map((k) => <span key={k} className={k === 'food' && g.stock.food + d.food * 3 < 0 ? 'is-low' : ''}><Icon of={k} /><b>{num(g.stock[k])}</b><small>{d[k] ? `${d[k] > 0 ? '+' : ''}${num(d[k])}` : cap(k)}</small></span>)}
        <span className={left <= 5 ? 'is-low' : ''}><Icon of="giant" /><b>{left}</b><small>{left === 1 ? 'day' : 'days'}</small></span>
      </div>
      <div className="paths-field" style={{ background: look.fog[1] }}>
        <Valley land={g.land} seen={(h) => g.seen[h]} marks={marks} squad={g.squad} crew={g.people.length} giant={Math.min(g.giant, g.land.path.length - 1)} picked={picked} onPick={pick}
          route={g.trip ? g.trip.route : picked !== null && picked !== g.squad && !busy ? walk(g.squad, picked) : []} pops={g.pops} />
        <p className="paths-where">{look.name}</p>
      </div>
{last ? <p key={g.log.length} className={`paths-toast${last.tone ? ` is-${last.tone}` : ''}`}><b>Day {last.day}</b> {last.text}</p> : <p />}
      <div className="paths-panel">
        <nav className="paths-tabs">
          {(['place', 'roads', 'camp', 'people'] as Tab[]).map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); if (t === 'place') setPicked(null); }}>{cap(t)}</button>)}
        </nav>
        <div className="paths-sheet">
          {tab === 'place' && (picked === null ? <Nearby g={g} pick={pick} />
            : picked === g.land.camp ? <><h2>Camp</h2><p className="paths-hint">Work goes on here while you are out.</p>{g.squad === picked && <Nearby g={g} pick={pick} />}{g.squad !== picked && <button type="button" disabled={busy} onClick={() => act({ t: 'walk', hex: picked })}>{goText('Walk home')}</button>}<button type="button" disabled={busy} onClick={() => act({ t: 'rest' })}>Wait a day</button></>
            : !place || !known ? <><h2>{known ? cap({ meadow: 'open meadow', wood: 'woods', reeds: 'reeds', rock: 'broken rock', water: 'shallows', moor: 'moor' }[g.land.ground[picked]]) : 'Unknown ground'}</h2>
              {picked === g.squad ? <button type="button" disabled={busy} onClick={() => act({ t: 'rest' })}>Wait a day</button> : <button type="button" disabled={busy} onClick={() => act({ t: 'walk', hex: picked })}>{goText(known ? 'Walk there' : 'Scout there')}</button>}</>
            : <PlaceSheet key={place.id} g={g} id={place.id} busy={busy} go={goText} act={act} pick={pick} />)}
          {tab === 'roads' && <RoadsSheet g={g} busy={busy} act={act} />}
          {tab === 'camp' && <CampSheet g={g} act={act} />}
          {tab === 'people' && <><Line icon="strength" name="Squad strength" value={strength(g)} /><Line icon="food" name="Eaten each day" value={num(eaten(g))} />{g.people.map((p) => <PersonLine key={p} g={g} who={p} />)}</>}
        </div>
      </div>

      {!heard && (
        <Card title={look.name} wide>
          <div className="paths-opening"><Scene><g transform="translate(150 60) scale(.8)"><Giant /></g></Scene></div>
          <p>{look.line} A living giant is coming down through it, steered by a rider with reins of pale silk. It reaches your camp in {left} days.</p>
          <div className="paths-rule"><small>Only in this valley</small><b>{look.rule}</b></div>
          <p>Fight it, trade with the people who steer it, or build something big enough to stop it. One of the three is easier here. Look around before you choose.</p>
          <button type="button" onClick={() => setHeard(true)}>Make camp</button>
        </Card>
      )}
      {heard && g.offer && !busy && (
        <Card title={g.offer.take === 2 ? 'Who came with you?' : 'Two people at the fire'}>
          <p className="paths-hint">{g.offer.take === 2 ? 'Choose two of these four.' : 'Food for one more. Who stays?'}</p>
          <div className="paths-choose">{g.offer.from.map((p) => {
            const on = chosen.includes(p);
            return <button key={p} type="button" aria-pressed={on} onClick={() => setChosen(on ? chosen.filter((x) => x !== p) : [...chosen, p].slice(-g.offer!.take))}><Face who={p} /><span><b>{PEOPLE[p].name}</b><small>{PEOPLE[p].gift}</small></span><span className="paths-person-n"><Icon of="strength" />{PEOPLE[p].strength + g.lessons}</span></button>;
          })}</div>
          <button type="button" disabled={chosen.length < g.offer.take} onClick={() => { act({ t: 'join', who: chosen }); setChosen([]); }}>{g.offer.take === 2 ? 'Set out with them' : 'Take them in'}</button>
        </Card>
      )}
      {g.skirmish && <SkirmishCard key={g.skirmish.place * 100 + g.day} g={g} act={act} />}
      {heard && !g.offer && !g.arrived && g.meeting !== null && (
        <Card title={meetingOf(g.meeting).title}>
          <p>{meetingOf(g.meeting).text}</p>
          <div className="paths-choose">{meetingOf(g.meeting).choices.map((c, i) => {
            const by = whoCan(g, c);
            const off = (!!c.who && !by) || (!!c.pay && !affords(g, c.pay));
            return <button key={c.label} type="button" disabled={off} onClick={() => act({ t: 'answer', choice: i })}>{by ? <Face who={by} /> : null}<span><b>{c.label}</b></span><span className="paths-gives">{c.pay && Object.entries(c.pay).map(([k, n]) => <small key={k} className="is-bad">-{n} {k}</small>)}{c.gives.map((x) => <small key={x} className={x.startsWith('-') || x.includes('hurt') ? 'is-bad' : ''}>{x}</small>)}{c.who && !by && <small>Needs {c.who.map(nameOf).join(' or ')}</small>}</span></button>;
          })}</div>
        </Card>
      )}
      {heard && !g.offer && g.arrived && !g.end && (
        <Card title="It is here">
          <p>The ground jumps under the cooking pots. No more days. How will you meet it?</p>
          {ROADS.map((r) => <button key={r} type="button" disabled={!canFace(g, r)} onClick={() => act({ t: 'face', road: r })}>{ROAD[r].go}</button>)}
        </Card>
      )}
      {g.end && <EndCard g={g} again={() => act({ t: 'again' })} />}
    </div>
  );
}

type Send = (a: Parameters<typeof step>[1]) => void;

function PlaceSheet({ g, id, busy, go, act, pick }: { pick(h: number): void; g: Game; id: number; busy: boolean; go(v: string): string; act: Send }) {
  const p = g.places[id];
  const k = PLACES[p.kind];
  const here = g.squad === p.hex;
  const o = odds(g, p.danger);
  const top = Math.max(p.danger, strength(g), 1);
  const onPath = g.land.path.slice(g.giant).indexOf(p.hex);
  const fight = (
    <><Meter icon="danger" name="Danger" have={p.danger} need={top} tone="bad" text={String(p.danger)} /><Meter icon="strength" name="Your strength" have={strength(g)} need={top} tone="good" text={String(strength(g))} />
      <Line icon="law" name="The fight looks" value={{ clean: strength(g) >= p.danger * RUN_FROM ? 'Easy, they will run' : 'Fair', hurt: 'Hard', no: 'Very hard' }[o]} tone={o === 'clean' ? 'good' : 'bad'} /></>
  );
  if (p.lost) return <><h2>{k.name}</h2><p className="paths-warn">{p.kind === 'traders' && g.raided ? 'Empty tents. The pens are open.' : 'Trampled by the giant.'}</p></>;
  return (
    <>
      <h2>{k.name}</h2>
      <p className="paths-hint">{k.line}</p>
      {onPath >= 0 && <p className="paths-warn">In the giant's way, {onPath} {onPath === 1 ? 'day' : 'days'} from now.</p>}
      {p.kind === 'traders' ? (
        <>
          <Meter icon="trust" name="Trust" have={g.trust} need={TRUST_NEEDED} />
          {here && g.deals > 0 ? (
            <>
              <h3>Deals left today: {g.deals}</h3>
              <Deals g={g} wants={p.wants!} act={act} />
            </>
          ) : (
            <>
              <Line icon="silk" name="They want" value={p.wants!.map(cap).join(', ')} />
              <Line icon="people" name="You speak with them" value={speaks(g) ? 'Yes, 2x trust' : 'No'} />
              <button type="button" disabled={busy} onClick={() => act({ t: 'go', place: id, act: 'go' })}>{here ? 'Stay to trade, 1 day' : go('Visit')}</button>
            </>
          )}
          <h3>Or break in</h3>{fight}
          <Line icon="silk" name="Silk" value="+6" /><Line icon="giant" name="Giant's harness" value="Weaker" /><Line icon="trust" name="All trust" value="Lost for good" tone="bad" />
          <button type="button" disabled={busy} onClick={() => act({ t: 'go', place: id, act: 'raid' })}>{here ? 'Raid, 1 day' : go('Raid')}</button>
        </>
      ) : p.done ? (
        <>{here && <Nearby g={g} pick={pick} />}{k.daily ? <Goods title="Every day" of={dailyOf(g, p)} /> : <p className="paths-hint">Nothing more here.</p>}{!here && <button type="button" disabled={busy} onClick={() => act({ t: 'walk', hex: p.hex })}>{go('Walk there')}</button>}</>
      ) : (
        <>
          {p.danger > 0 && fight}
          <Goods title="Now" of={nowOf(g, p)} /><Goods title="Every day after" of={dailyOf(g, p)} />
          {p.kind === 'den' && <Line icon="strength" name="Each person" value="+1" />}
          {p.kind === 'corpse' && <><Line icon="strength" name="Rib blade" value="+4" /><Line icon="giant" name="A giant's weak spot" value="1.5x" /></>}
          {p.kind === 'hooks' && <Line icon="giant" name="A way up a giant" value="Yes" />}
          {p.kind === 'wreck' && <Line icon="wood" name="Engines cost" value="Half" />}
          {p.kind === 'ledge' && <Line icon="strength" name="Engines hit" value="1.5x" />}
          {p.person && <PersonLine g={g} who={p.person} />}
          <button type="button" className="paths-main" disabled={busy} onClick={() => act({ t: 'go', place: id, act: 'go' })}>{go(p.kind === 'traveler' ? 'Go and ask' : p.danger ? 'Go and fight' : 'Go')}</button>
          {p.danger > 0 && strength(g) < p.danger * RUN_FROM && <button type="button" disabled={busy} onClick={() => act({ t: 'go', place: id, act: 'go', care: true })}>Harry it first, 1 more day, half its health</button>}
        </>
      )}
    </>
  );
}

function RoadsSheet({ g, busy, act }: { g: Game; busy: boolean; act: Send }) {
  const heard = rumors(g);
  return (
    <div className="paths-roads">
      {ROADS.map((r) => {
        const ready = canFace(g, r);
        return (
          <section key={r}>
            <h2><Icon of={ROAD[r].icon} />{ROAD[r].name}<span className="paths-helpers">{g.people.filter((p) => PEOPLE[p].road === r).map((p) => <Face key={p} who={p} hurt={isHurt(g, p)} />)}</span></h2>
            <p className="paths-hint">{heard[r]}</p>
            {needs(g, r).map((n) => <Meter key={n.label} name={n.label} have={Math.min(n.have, 99)} need={n.need} />)}
            {lends(g, r).map((x) => <Line key={x.label} name={x.label} value={x.value} tone="good" />)}
            <button type="button" disabled={!ready || busy || !g.people.length} onClick={() => act({ t: 'face', road: r })}>{ROAD[r].go}</button>
          </section>
        );
      })}
      <p className="paths-hint">Work on one road can help another. Meeting it early gives you more turns, and saves the places in its way. This ends the chapter.</p>
      <NatureSheet g={g} busy={busy} act={act} />
      <h3>Testing: skip to an ending with a fair kit</h3>
      <div className="paths-acts">{ROADS.map((r) => <button key={r} type="button" onClick={() => act({ t: 'test', road: r })}>{cap(r)}</button>)}</div>
    </div>
  );
}

function CampSheet({ g, act }: { g: Game; act: Send }) {
  return (
    <>
      {g.engines.length > 0 && <div className="paths-engines is-flat">{g.engines.map((e, i) => <EngineArt key={i} kind={e} />)}</div>}
      <Line icon="strength" name="Weapons made" value={g.weapons} />
      {g.scout && g.deals > 0 && <div className="paths-scout"><h3>The colonizer scout will make 1 deal</h3><Deals g={g} wants={g.places.find((p) => p.kind === 'traders')!.wants!} act={act} /></div>}
      {WORKS.map((w) => {
        const c = costOf(g, w);
        const why = blocked(g, w);
        return (
          <div key={w} className="paths-work">
            <div><b>{WORK[w].name}</b><small>{w === 'weapon' ? `+${g.people.includes('smith') ? 3 : 2} strength` : WORK[w].line}</small></div>
            {why ? <small className="paths-why">{why}</small> : <div className="paths-costs">{Object.entries(c).map(([k, n]) => <Meter key={k} icon={k as Good} name={cap(k)} have={g.stock[k as Good]} need={n!} text={`${num(g.stock[k as Good])}/${n}`} />)}</div>}
            <button type="button" disabled={!!why || !affords(g, c)} onClick={() => act({ t: 'work', work: w })}>Make</button>
          </div>
        );
      })}
    </>
  );
}

function EndCard({ g, again }: { g: Game; again(): void }) {
  const { won, road } = g.end!;
  if (!won) return <Card title="It walked on"><p>The camp stands, but the outer places are under its feet. Chapter one goes on.</p><button type="button" onClick={again}>Try that again</button><p className="paths-hint">Or restart this world, or take a new one, at the top.</p></Card>;
  const next = chapterTwo(g, road);
  return (
    <Card title="Chapter one is over" wide>
      <div className="paths-opening"><Scene dusk={road !== 'trade'}><g transform="translate(130 50) scale(.85)"><Giant walking={false} rider={false} silk={road === 'trade'} calm={road === 'trade'} kneel={road !== 'trade'} crack={road === 'siege'} /></g></Scene></div>
      <Line icon="day" name="Days it took" value={g.day} />
      <h3>Chapter two starts easier</h3>{next.good.map((t) => <p key={t} className="paths-carry is-good">{t}</p>)}
      <h3>And harder</h3>{next.bad.map((t) => <p key={t} className="paths-carry is-bad">{t}</p>)}
      <button type="button" onClick={again}>Play the ending again</button>
    </Card>
  );
}

function Deals({ g, wants, act }: { g: Game; wants: Good[]; act: Send }) {
  return <>{wants.map((w) => <div key={w} className="paths-deal"><span><Icon of={w} />{DEAL} {w}</span><button type="button" disabled={g.stock[w] < DEAL} onClick={() => act({ t: 'deal', give: w, get: 'trust' })}>+{speaks(g) ? 2 : 1} trust</button><button type="button" disabled={g.stock[w] < DEAL} onClick={() => act({ t: 'deal', give: w, get: 'silk' })}>+{g.people.includes('picker') ? 3 : 2} silk</button></div>)}</>;
}

function NatureSheet({ g, busy, act }: { g: Game; busy: boolean; act: Send }) {
  const [on, setOn] = useState<Nature | null>(null);
  const left = possible(g);
  const done = g.prize > 1 || g.lostBet;
  return (
    <section className="paths-group">
      <header><h2>What kind of giant is it?</h2><span className={`paths-badge${g.lostBet ? ' is-bad' : ''}`}>{g.prize > 1 ? `Named, ${g.prize}x` : g.lostBet ? 'Bet lost' : `Worth ${prizeNow(g)}x`}</span></header>
      <p className="paths-hint">{done ? 'This is what it is, as far as you know.' : 'One of these is true. Travelers, colonizers and bones rule some out. Name it early for a bigger prize on the last day.'}</p>
      {NATURES.map((n) => {
        const out = !left.includes(n);
        return <button key={n} type="button" className={`paths-law${out ? ' is-out' : ''}${left.length === 1 && !out ? ' is-true' : ''}`} aria-pressed={on === n} disabled={out || busy || done} onClick={() => setOn(on === n ? null : n)}><b>{NATURE[n].name}</b>{!out && <small>{NATURE[n].line}</small>}</button>;
      })}
      {on && !done && left.includes(on) && <>{left.length > 1 && <p className="paths-warn">If you are wrong, you lose 2 days and the prize.</p>}<button type="button" onClick={() => { act({ t: 'name', nature: on }); setOn(null); }}>Name it: {NATURE[on].name}, {prizeNow(g)}x</button></>}
      {left.length > 1 && <button type="button" disabled={busy || !canWatch(g)} onClick={() => act({ t: 'watch' })}>{canWatch(g) ? 'Watch it, 1 day' : 'Watch it from within 2 hexes'}</button>}
    </section>
  );
}

function SkirmishCard({ g, act }: { g: Game; act: Send }) {
  const f = g.skirmish!;
  const blow = (b: Blow) => act({ t: 'blow', blow: b });
  const risk = (b: Blow) => f.now === 'charge' && !safeWith(b) && hitFor(g, f, b) < f.health;
  const note = (b: Blow) => <>{hitFor(g, f, b) > 0 && <small>{hitFor(g, f, b)} damage</small>}{risk(b) && <small className="is-bad">1 hurt</small>}</>;
  return (
    <Card title={BEASTS[f.beast].name}>
      <div className={`paths-arena is-${f.over ?? f.now}`}>
        <Scene dusk={f.beast === 'moth'}>
          <g key={f.round} className={f.hit ? 'paths-flinch' : ''}><g className="paths-beast" transform="translate(200 84) scale(1.15)"><BeastArt of={f.beast} /></g></g>
          <g key={`s${f.round}`} className={f.ouch ? 'paths-flinch' : ''}>{g.people.slice(0, 4).map((p, i) => <Face key={p} who={p} in={{ x: 34 + (i % 2) * 40, y: 116 + Math.floor(i / 2) * 42, size: 40 }} />)}</g>
          {f.hit > 0 && <g key={`h${f.round}`} className="paths-hit" style={{ transformOrigin: '290px 130px' }}><path d="M290 92 l10 24 l24 -12 l-10 24 l24 10 l-26 8 l6 24 l-22 -12 l-14 20 l-5 -24 l-26 3 l16 -19 l-20 -16 l26 -2Z" fill="#f2c14e" stroke="#a8432a" strokeWidth="2.4" /><text x="290" y="142" className="paths-hit-n">{f.hit}</text></g>}
        </Scene>
        {!f.over && <div className="paths-telegraph"><div><small>Now</small><b>{MOODS[f.now].name}</b><small>{MOODS[f.now].line}</small></div><div><small>Then</small><b>{f.stun > 0 ? MOODS.open.name : MOODS[f.next].name}</b></div></div>}
      </div>
      <p className="paths-said">{f.last}</p>
      <div><Meter icon="danger" name="Its health" have={f.health} need={f.max} tone="bad" /><Meter icon="day" name="Turns left" have={Math.max(0, ROUNDS - f.round + 1)} need={ROUNDS} tone="warm" /></div>
      {f.over ? <button type="button" onClick={() => act({ t: 'settle' })}>{f.over === 'won' ? 'Take what is here' : 'Go'}</button> : (
        <>
          <div className="paths-acts">
            <button type="button" className="paths-act" onClick={() => blow({ t: 'strike' })}><span>Strike</span>{note({ t: 'strike' })}</button>
            <button type="button" className="paths-act" onClick={() => blow({ t: 'brace' })}><span>Brace</span><small>Stops a charge, then it is off guard</small></button>
            <button type="button" className="paths-act" onClick={() => blow({ t: 'leave' })}><span>Back away</span><small>Keep everyone whole</small></button>
          </div>
          <h3>One trick each, once a fight</h3>
          <div className="paths-tricks">{g.people.map((p) => <button key={p} type="button" disabled={!canTrick(g, f, p)} onClick={() => blow({ t: 'trick', who: p })}><Face who={p} hurt={isHurt(g, p)} /><span><b>{TRICKS[p].name}</b><small>{TRICKS[p].line}</small>{canTrick(g, f, p) && note({ t: 'trick', who: p })}</span></button>)}</div>
        </>
      )}
    </Card>
  );
}
