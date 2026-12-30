import { useState } from 'react';
import { Bar, Face, GiantFace, PersonFace, Icon } from './bits';
import * as C from './country';
import { LANDS } from './art';

const { FOES } = C;

/** A fight, a round at a time. What every creature is about to do is shown, and so is what each button brings. */
export function FightCard({ s, setS }: { s: C.Country; setS(s: C.Country): void }) {
  const f = s.fight!;
  const [aim, setAim] = useState(0);
  const target = (f.foes[aim]?.hp ?? 0) > 0 ? aim : Math.max(0, f.foes.findIndex((x) => x.hp > 0));
  const line = f.line.map((id) => s.people.find((p) => p.id === id)!).filter(Boolean);
  const strike = C.forecast(s, 'strike', target);
  const guard = C.forecast(s, 'guard', target);
  const sum = (r: typeof strike) => ({ deal: r.dealt.reduce((a, b) => a + b, 0), take: r.taken.reduce((a, b) => a + b.n, 0) });
  const hit = (who: string) => f.hits.filter((h) => h.who === who).reduce((n, h) => n + h.n, 0);
  const [a, b] = [sum(strike), sum(guard)];
  const land = LANDS['spot' in f.where ? s.spots[f.where.spot]!.land : C.landOf(s.squad)]!;
  const got = f.over ? C.spoils(s) : null;
  const says = (x: C.Foeman) => {
    const move = C.moveOf(x);
    const def = FOES[x.foe];
    if (move === 'rest') return { text: def.verbs.rest, n: 0 };
    return { text: def.verbs[move], n: Math.max(1, Math.round(def.hit * (move === 'heavy' ? 1.6 : 1)) - C.softer(s)) };
  };
  return (
    <div className="frontier-fight" style={{ background: `radial-gradient(circle at 50% 30%, ${land.ground}, ${land.leaf})` }} role="dialog" aria-label="Fight">
      <header><b>{'raid' in f.where ? 'Raiders' : C.nameOf(s.spots[f.where.spot]!)}</b><span>Round {f.round}</span></header>
      <div className="frontier-foes">
        {f.foes.map((x, i) => {
          const m = says(x);
          const n = hit(`foe${i}`);
          return (
            <button key={i} type="button" disabled={x.hp <= 0 || !!f.over} className={`${f.lunged.includes(i) ? `frontier-lunge-${f.round % 2}` : ''} ${i === target && !f.over ? 'is-aim' : ''} ${x.hp <= 0 ? 'is-down' : ''}`} onClick={() => setAim(i)}>
              {x.hp > 0 && <span className={`frontier-intent ${m.n ? '' : 'is-rest'}`}>{m.text}{m.n > 0 && <b> {m.n}</b>}</span>}
              <span key={f.round} className={n ? 'frontier-shake' : ''}>
                {x.foe === 'giant' ? <GiantFace className="is-giant" /> : <Face kind={FOES[x.foe].kind} />}
                {n > 0 && <i className="frontier-pop">{n}</i>}
              </span>
              <b>{FOES[x.foe].name}</b>
              <Bar value={Math.max(0, x.hp)} max={x.max} tone="bad" />
            </button>
          );
        })}
      </div>
      <p className="frontier-hint">{f.over ? '' : FOES[f.foes[target]!.foe].note}</p>
      <div className="frontier-line">
        {line.map((p, i) => {
          const n = hit(p.id);
          const falls = strike.falls.includes(p.id);
          return (
            <button key={p.id} type="button" disabled={!!f.over} onClick={() => setS(C.toFront(s, p.id))}>
              <small>{i === 0 ? 'Front' : i === line.length - 1 ? 'Last' : 'To front'}</small>
              <span key={f.round} className={n ? 'frontier-shake' : ''}><PersonFace name={p.name} />{n > 0 && <i className="frontier-pop">{n}</i>}</span>
              <b>{p.name}</b>
              <Bar value={p.hp} max={p.max} tone={p.hp < p.max * 0.4 ? 'bad' : 'good'} />
              {p.poison && <em className="is-bad">Poisoned</em>}
              {falls && !f.over && <em className="is-bad">Would fall</em>}
            </button>
          );
        })}
      </div>
      {got ? (
        <footer>
          <div className="frontier-got">
            {Object.entries(got.parts).map(([k, n]) => <span key={k}><Icon id={k} /> {C.PARTS.find((p) => p.id === k)!.name} {n}</span>)}
            {got.food > 0 && <span><Icon id="food" /> Food {got.food}</span>}
            {got.wood > 0 && <span><Icon id="wood" /> Wood {got.wood}</span>}
          </div>
          <button type="button" className="frontier-go" onClick={() => setS(C.finish(s))}>Take it</button>
        </footer>
      ) : (
        <footer>
          <button type="button" onClick={() => setS(C.act(s, 'strike', target))}><b>Strike</b><span>Deal {a.deal}</span><span>Take {a.take}</span></button>
          <button type="button" onClick={() => setS(C.act(s, 'guard', target))}><b>Guard</b><span>Deal {b.deal}</span><span>Take {b.take}</span></button>
          <button type="button" onClick={() => setS(C.leaveFight(s))}><b>Pull back</b><span>They heal</span><span>Take {b.take}</span></button>
        </footer>
      )}
    </div>
  );
}
