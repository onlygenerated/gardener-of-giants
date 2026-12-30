import { useMemo, useState } from 'react';
import { MapViewProvider } from '../../ui/MapView';
import { Notes } from '../../ui/Notes';
import { BoardScreen } from '../giant-fights/BoardScreen';
import { boardOfDeal, deal } from '../giant-fights/deal';
import type { BoardFight } from '../giant-fights/fight';
import { Figure } from '../run/Figure';
import { foeOf, natureOf } from '../run/giant';
import { WAY_NAME, type PartId } from '../run/parts';
import '../run/run.css';
import { CHALLENGES, goalOf, isDone, type Challenge } from './challenges';
import { LabScreen } from './LabScreen';
import type { Lab } from './lab';
import { pieceDef } from '../giant-fights/pieces';
import { openFor, suggest } from './suggest';
import { CAMP, LAB, VERSIONS, versionOf, type VersionId } from './versions';

// The lab's own pages: the list of versions and challenges, the fight that is on, and how it ended. Every version fights the
// same giant with the same team, picked by one number.

type Id = VersionId | 'today';
interface Result {
  won: boolean;
  rounds: number;
  camp: number | null;
  fell: number;
}
const TODAY = { name: "Today's fight", lines: ['The fight in the game now. Five strikes, and each takes at most 40% of the giant.', 'Everything goes off every round, and people move as much as you like.'] };
const GROUPS: { name: string; about: string; ids: Id[] }[] = [
  { name: 'Combined', about: 'The ideas that did best in testing, in one fight.', ids: ['D'] },
  { name: 'A. Stages', about: 'Parts of the fight need different combos.', ids: ['A1', 'A2', 'A3'] },
  { name: 'B. Energy and packs', about: 'Big attacks are slower and small ones faster.', ids: ['B1', 'B2', 'B3'] },
  { name: 'C. Moving and firing orders', about: 'Where people stand and who goes first changes every round.', ids: ['C1', 'C2', 'C3'] },
  { name: 'Today', about: 'To compare.', ids: ['today'] },
];
const wordsOf = (id: Id) => (id === 'today' ? TODAY : versionOf(id));
const query = new URLSearchParams(window.location.search);
const asked = query.get('v');
const FIRST = {
  team: Math.max(1, Number(query.get('team')) || 1 + Math.floor(Math.random() * 400)),
  id: (asked?.toLowerCase() === 'today' ? 'today' : (VERSIONS.find((v) => v.id === asked?.toUpperCase())?.id ?? null)) as Id | null,
  challenge: CHALLENGES.find((c) => c.id === query.get('challenge')) ?? null,
};
/** The board opens with a team already set up by Suggest, so any version is a tap away from its first strike. */
const open = (id: VersionId, team: number) => suggest(openFor(id, team));

export default function GiantLab() {
  const [team, setTeam] = useState(FIRST.challenge?.deal ?? FIRST.team);
  const [on, setOn] = useState<Id | null>(FIRST.challenge?.version ?? FIRST.id);
  const [challenge, setChallenge] = useState<Challenge | null>(FIRST.challenge);
  const [lab, setLab] = useState<Lab | null>(() => (on && on !== 'today' ? open(on, team) : null));
  const [today, setToday] = useState<BoardFight>(() => boardOfDeal(deal(team, 'last'), 'B'));
  const [results, setResults] = useState<Partial<Record<Id, Result>>>({});
  const [met, setMet] = useState<string[]>([]);
  const [ended, setEnded] = useState(false);
  const [round, setRound] = useState(0);

  const go = (id: Id, to = team, c: Challenge | null = null) => {
    if (to !== team) pick(to);
    setChallenge(c);
    setEnded(false);
    setRound(round + 1);
    if (id === 'today') setToday(boardOfDeal(deal(to, 'last'), 'B'));
    else setLab(open(id, to));
    setOn(id);
  };
  const pick = (to: number) => {
    setTeam(to);
    setResults({});
  };
  const end = () => {
    if (on === 'today') setResults({ ...results, today: { won: !!today.over?.won, rounds: today.made, camp: null, fell: today.fell.length } });
    else if (on && lab) {
      setResults({ ...results, [on]: { won: !!lab.over?.won, rounds: Math.min(LAB.camp, lab.round), camp: lab.over?.won ? lab.camp : 0, fell: lab.fell.length } });
      if (challenge && isDone(challenge, lab) && !met.includes(challenge.id)) setMet([...met, challenge.id]);
    }
    setEnded(true);
  };
  return (
    <Notes onStartOver={() => (on ? go(on, team, challenge) : pick(team))}>
      <MapViewProvider>
        <div className="economy-root gf">
          {on === null ? (
            <Home team={team} results={results} met={met} onTeam={pick} onGo={go} />
          ) : (
            <>
              <nav className="gl-bar" aria-label="Lab">
                <button type="button" onClick={() => setOn(null)}>All versions</button>
                <b>{on === 'today' ? '' : `${on}. `}{wordsOf(on).name}</b>
                <button type="button" onClick={() => go(on, team, challenge)}>Restart</button>
              </nav>
              <div className="gf-main" key={`${on} ${round}`}>
                {ended ? <End id={on} lab={on === 'today' ? null : lab} today={today} results={results} challenge={challenge} onGo={go} onHome={() => setOn(null)} team={team} />
                : on === 'today' ? <BoardScreen f={today} onChange={setToday} onOver={end} />
                : lab && <LabScreen f={lab} onChange={setLab} onOver={end} goal={challenge ? goalOf(challenge) : undefined} />}
              </div>
            </>
          )}
        </div>
      </MapViewProvider>
    </Notes>
  );
}

const resultText = (r: Result) => (r.won ? `Won in ${r.rounds}${r.camp === null ? ' strikes' : ` rounds, camp ${r.camp}/${LAB.camp}`}` : 'Lost');

function Home({ team, results, met, onTeam, onGo }: { team: number; results: Partial<Record<Id, Result>>; met: string[]; onTeam(n: number): void; onGo(id: Id, team?: number, c?: Challenge | null): void }) {
  const d = useMemo(() => deal(team, 'last'), [team]);
  const foe = foeOf(d.s);
  const parts = Object.entries(d.s.run.parts).sort((a, b) => b[1] - a[1]).map(([id]) => pieceDef(id as PartId).name.toLowerCase());
  return (
    <div className="gl-home">
      <h1>Giant fight lab</h1>
      <p>Ten versions of the giant fight, and today's. Every one has the same giant and the same team, already on the board. Change anything you like, then start.</p>
      <p><b>In all ten:</b> no limit to a strike, and up to {LAB.camp} rounds. Its attack is shown a round ahead, and each round it flattens a building at camp. What still stands when you win helps in the next chapter.</p>
      <div className="gl-team">
        <div className="gl-portrait"><Figure kind={d.s.run.kind} unit={26} still /></div>
        <span><b>Team {team}</b>: {d.team.length} people against {natureOf(d.s).name}, which is weak to {foe.weak ? WAY_NAME[foe.weak].toLowerCase() : 'nothing'}. Mostly {parts.slice(0, 3).join(', ')}.</span>
        <button type="button" onClick={() => onTeam(1 + Math.floor(Math.random() * 400))}>New team</button>
      </div>
      {GROUPS.map((g) => (
        <section key={g.name}>
          <h2>{g.name}</h2>
          <p>{g.about}</p>
          <div className="gl-list">
            {g.ids.map((id) => {
              const v = wordsOf(id);
              const r = results[id];
              return (
                <button key={id} type="button" className={id === 'D' ? 'is-pick' : ''} onClick={() => onGo(id)}>
                  {r && <em>{resultText(r)}</em>}
                  <b>{id === 'today' ? '' : `${id}. `}{v.name}</b>
                  {v.lines.map((x) => <span key={x}>{x}</span>)}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {CHALLENGES.length > 0 && (
        <section>
          <h2>Challenge fights</h2>
          <p>Each has a team and giant that show one version at its best.</p>
          <div className="gl-list">
            {CHALLENGES.map((c) => (
              <button key={c.id} type="button" onClick={() => onGo(c.version, c.deal, c)}>
                {met.includes(c.id) && <em>Done</em>}
                <b>{c.name}</b>
                <span>{c.version}. {versionOf(c.version).name}. {goalOf(c)}</span>
                <span>{c.why}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function End({ id, lab, today, results, challenge, team, onGo, onHome }: { id: Id; lab: Lab | null; today: BoardFight; results: Partial<Record<Id, Result>>; challenge: Challenge | null; team: number; onGo(id: Id, team?: number, c?: Challenge | null): void; onHome(): void }) {
  const won = lab ? !!lab.over?.won : !!today.over?.won;
  const kind = lab ? lab.set.giant.kind : today.s.run.kind;
  const name = lab ? lab.set.giant.name : natureOf(today.s).name;
  const calm = (lab ? lab.over?.how : today.over?.how) !== 'down';
  const did = lab ? Object.entries(lab.did).sort((a, b) => b[1] - a[1]) : [];
  const sum = did.reduce((n, [, x]) => n + x, 0);
  const next = GROUPS.flatMap((g) => g.ids).filter((x) => !results[x] && x !== id)[0];
  return (
    <section className="cs">
      <div className="cs-page">
        <div className="cs-body run-after">
          <div className={`run-stage${won ? (calm ? ' is-steered' : ' is-down') : ''}`}>
            <Figure kind={kind} unit={56} pose={{ walking: !won, steered: won && calm }} />
          </div>
          <h2>{won ? (calm ? `${name} turned away` : `${name} is down`) : lab?.camp === 0 ? 'Camp is flat' : lab ? 'Nobody is left standing' : 'The giant walked over the camp'}</h2>
          {challenge && lab && <p><b>{challenge.name}: {isDone(challenge, lab) ? 'done.' : 'not yet.'}</b> {goalOf(challenge)}</p>}
          {lab && won && (
            <>
              <h3>What the next chapter starts with</h3>
              <ul className="gl-kept">
                {CAMP.map((x, i) => {
                  const gone = i < LAB.camp - lab.camp;
                  return <li key={x.name} className={gone ? 'is-gone' : ''}><b>{x.name}</b>: {x.gives}</li>;
                })}
              </ul>
            </>
          )}
          {lab && sum > 0 && (
            <>
              <h3>What did the work</h3>
              <table className="gf-table">
                <tbody>
                  {did.slice(0, 4).map(([p, n]) => <tr key={p}><th scope="row">{p === 'poison' ? 'Poison' : pieceDef(p as PartId).name}</th><td>{n}</td><td>{Math.round((n / sum) * 100)}%</td></tr>)}
                  <tr><th scope="row">Biggest strike</th><td>{lab.best}</td><td>{Math.round((lab.best / sum) * 100)}%</td></tr>
                </tbody>
              </table>
            </>
          )}
          <h3>Team {team} so far</h3>
          <table className="gf-table">
            <thead><tr><th scope="col">Version</th><th scope="col">Won</th><th scope="col">Rounds</th><th scope="col">Camp</th><th scope="col">Fell</th></tr></thead>
            <tbody>
              {GROUPS.flatMap((g) => g.ids).filter((x) => results[x]).map((x) => {
                const r = results[x]!;
                return <tr key={x}><th scope="row">{x === 'today' ? '' : `${x}. `}{wordsOf(x).name}</th><td>{r.won ? 'Yes' : 'No'}</td><td>{r.rounds}</td><td>{r.camp ?? '-'}</td><td>{r.fell}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
        <div className="cs-foot cs-buttons">
          <button type="button" onClick={onHome}>All versions</button>
          <button type="button" onClick={() => onGo(id, team, challenge)}>Again</button>
          {next && <button type="button" onClick={() => onGo(next)}>Try {next === 'today' ? 'today' : next}</button>}
        </div>
      </div>
    </section>
  );
}
