import { useState } from 'react';
import { MapViewProvider } from '../../ui/MapView';
import { Notes } from '../../ui/Notes';
import { GiantBars } from '../run/Bits';
import { Figure } from '../run/Figure';
import { foeOf, natureOf } from '../run/giant';
import '../run/run.css';
import { BoardScreen } from './BoardScreen';
import { WAYS2, boardOfDeal, deal, type Stand, type Way2 } from './deal';
import type { BoardFight } from './fight';
import './fights.css';

// Two boards to fight the same giant on, with the same people, parts and machines. Each keeps its place, so the player can
// go back and forth between them.

interface Result {
  harm: number;
  calm: number;
  strikes: number;
  fell: number;
  won: boolean;
}
interface Games {
  B: BoardFight;
  C: BoardFight;
}
const query = new URLSearchParams(window.location.search);
const START = {
  seed: Number(query.get('seed')) || 1 + Math.floor(Math.random() * 9999),
  stand: (query.get('stand') === 'outpost' ? 'outpost' : 'last') as Stand,
  way: (WAYS2.find((x) => x.id === query.get('way')?.toUpperCase())?.id ?? 'B') as Way2,
};
/** A new fight on both boards. Each keeps the order the player last set on it. */
const open = (seed: number, stand: Stand, old?: Games): Games => {
  const d = deal(seed, stand);
  const one = (id: Way2) => ({ ...boardOfDeal(d, id), ...(old && { order: old[id].order }) });
  return { B: one('B'), C: one('C') };
};

export default function GiantFights() {
  const [seed, setSeed] = useState(START.seed);
  const [stand, setStand] = useState<Stand>(START.stand);
  const [way, setWay] = useState<Way2>(START.way);
  const [games, setGames] = useState(() => open(seed, stand));
  const [results, setResults] = useState<Partial<Record<Way2, Result>>>({});
  /** Versions whose end is showing. */
  const [ended, setEnded] = useState<Partial<Record<Way2, boolean>>>({});
  const [menu, setMenu] = useState(false);
  const [round, setRound] = useState(0);

  const start = (nextSeed: number, nextStand: Stand) => {
    setSeed(nextSeed);
    setStand(nextStand);
    setGames(open(nextSeed, nextStand, games));
    setResults({});
    setEnded({});
    setMenu(false);
    setRound(round + 1);
  };
  /** The same giant, people and parts from the start, in one version. */
  const again = (id: Way2) => {
    setGames({ ...games, [id]: open(seed, stand, games)[id] });
    setEnded({ ...ended, [id]: false });
    setWay(id);
    setMenu(false);
    setRound(round + 1);
  };
  const setBoard = (id: Way2) => (f: BoardFight) => {
    setGames({ ...games, [id]: f });
    if (f.over) setResults({ ...results, [id]: { harm: f.from.health - f.s.run.health, calm: f.s.run.calm - f.from.calm, strikes: f.made, fell: f.fell.length, won: f.over.won } });
  };
  const end = (id: Way2) => setEnded((x) => ({ ...x, [id]: true }));
  const s = games[way].s;
  const result = results[way];

  return (
    <Notes onStartOver={() => start(seed, stand)}>
      <MapViewProvider>
        <div className="economy-root gf">
          <nav className="gf-bar" aria-label="Version">
            <div className="cs-seg">
              {WAYS2.map((x) => (
                <button key={x.id} type="button" aria-pressed={way === x.id} onClick={() => setWay(x.id)}>
                  {x.name}
                </button>
              ))}
            </div>
            <button type="button" className="gf-menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              Menu
            </button>
          </nav>
          <div className="gf-main" key={`${way} ${round}`}>
            {ended[way] && result ? (
              <section className="cs">
                <div className="cs-page">
                  <div className="cs-body run-after">
                    <div className={`run-stage${result.won ? (s.run.health <= 0 ? ' is-down' : ' is-steered') : ''}`}>
                      <Figure kind={s.run.kind} unit={56} pose={{ walking: !result.won, steered: result.won && s.run.health > 0 }} />
                    </div>
                    <h2>{result.won ? (s.run.health <= 0 ? `${natureOf(s).name} is down` : `${natureOf(s).name} turned away`) : stand === 'last' ? 'The giant walked over the camp' : 'The team steps back'}</h2>
                    <GiantBars foe={foeOf(s)} />
                    <h3>This fight so far</h3>
                    <table className="gf-table">
                      <thead>
                        <tr>
                          <th scope="col">Version</th>
                          <th scope="col">Harm</th>
                          <th scope="col">Calm</th>
                          <th scope="col">Strikes</th>
                          <th scope="col">Fell</th>
                          <th scope="col">Won</th>
                        </tr>
                      </thead>
                      <tbody>
                        {WAYS2.map(({ id, name }) => {
                          const r = results[id];
                          return (
                            <tr key={id}>
                              <th scope="row">{name}</th>
                              {r ? [r.harm, r.calm, r.strikes, r.fell, r.won ? 'Yes' : 'No'].map((x, i) => <td key={i}>{x}</td>) : <td colSpan={5}>Not played</td>}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <h3>Same fight again</h3>
                    <div className="cs-buttons">
                      {WAYS2.map(({ id, name }) => (
                        <button key={id} type="button" onClick={() => again(id)}>
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="cs-foot cs-buttons">
                    <button type="button" onClick={() => start(seed + 1, stand)}>
                      New giant and team
                    </button>
                  </div>
                </div>
              </section>
            ) : (
              <BoardScreen f={games[way]} onChange={setBoard(way)} onOver={() => end(way)} />
            )}
          </div>
          {menu && (
            <div className="cs-over">
              <div className="cs-scrim" onClick={() => setMenu(false)} />
              <div className="cs-sheet" role="dialog" aria-label="Menu">
                <h2>Which fight</h2>
                <div className="cs-seg">
                  <button type="button" aria-pressed={stand === 'last'} onClick={() => start(seed, 'last')}>
                    Last stand
                  </button>
                  <button type="button" aria-pressed={stand === 'outpost'} onClick={() => start(seed, 'outpost')}>
                    Outpost try
                  </button>
                </div>
                <p className="cs-soft">A last stand has 5 or 6 people, 3 of 5 machines and 5 strikes. An outpost try has 3 people, 2 of 3 machines and 3 strikes. Fight {seed}.</p>
                <div className="cs-buttons">
                  <button type="button" onClick={() => again(way)}>
                    Same fight again
                  </button>
                  <button type="button" onClick={() => start(seed + 1, stand)}>
                    New giant and team
                  </button>
                </div>
                <div className="cs-buttons">
                  <button type="button" onClick={() => setMenu(false)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </MapViewProvider>
    </Notes>
  );
}
