import { useState, type ReactNode } from 'react';
import { TARGETS, againstTarget, clock, currentGame, fightsOf, summarize, type BalanceLog, type FightEntry } from '../log/log';

// The balance log's debug screen (milestone 12): each fight's result and each Mossback run's length, with the PRD's
// targets beside them. Kept in the browser, apart from the save.

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  log: BalanceLog;
  onClear(): void;
}

const percent = (x: number | null) => (x === null ? 'no fights yet' : `${Math.round(x * 100)}%`);

function fightLine(f: FightEntry): string {
  const result = { won: 'Won', lost: 'Lost', retreated: 'Retreated', draw: 'Draw' }[f.result];
  return `${result} in ${f.rounds} round${f.rounds === 1 ? '' : 's'}`;
}

export function LogScreen({ isDesktop, switcher, log, onClear }: Props) {
  const [askClear, setAskClear] = useState(false);
  const game = currentGame(log);
  const g = log.games[game];
  const now = fightsOf(log, game);
  const all = summarize(log.fights);
  const mine = summarize(now);
  // "Early" fights are the first six of a game: the ones the 80 to 90% target is about.
  const early = summarize(now.slice(0, 6));
  const runs = log.runs.filter((r) => r.game === game);
  const played = g.endedMs ?? g.playMs;
  const minutes = played / 60000;
  return (
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'} camp`}>
      <header className="topbar">
        <h1>Gardener of Giants</h1>
        {switcher}
      </header>
      <main className="stage camp-stage">
        <div className="camp-scroll">
          <div className="camp-panel log-panel">
            <section className="camp-card" aria-label="This game">
              <h3>This game</h3>
              <ul className="camp-stock">
                <li>
                  <span className="camp-value">Time played</span>
                  <strong>{clock(played)}</strong>
                  <span className="camp-detail">
                    {g.endedMs !== null ? 'To the end screen' : 'So far'}. Target: about {TARGETS.gameMinutes} minutes ({againstTarget(minutes, TARGETS.gameMinutes)}).
                  </span>
                </li>
                <li>
                  <span className="camp-value">Fights won</span>
                  <strong>
                    {mine.won} of {mine.fights}
                  </strong>
                  <span className="camp-detail">
                    {percent(mine.winRate)}. {mine.lost} lost, {mine.retreated} retreated, {mine.draw} called off.
                  </span>
                </li>
                <li>
                  <span className="camp-value">Early fights won</span>
                  <strong>{percent(early.winRate)}</strong>
                  <span className="camp-detail">
                    The first {early.fights} of the game. Target: {TARGETS.earlyWinMin * 100} to {TARGETS.earlyWinMax * 100}%.
                  </span>
                </li>
              </ul>
            </section>
            <section className="camp-card" aria-label="Mossback runs">
              <h3>Mossback runs</h3>
              {runs.length ? (
                <ul className="camp-stock">
                  {runs.map((r, i) => (
                    <li key={i}>
                      <span className="camp-value">
                        Run {i + 1}: {r.result === 'walkedOut' ? 'walked out' : 'squad lost'}
                      </span>
                      <strong>{clock(r.ms)}</strong>
                      <span className="camp-detail">
                        {r.chambers} chamber{r.chambers === 1 ? '' : 's'} entered. Target: about {TARGETS.runMinutes} minutes ({againstTarget(r.ms / 60000, TARGETS.runMinutes)}).
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="camp-detail">No run yet. A run is the time from walking into the Mossback to walking out.</p>
              )}
            </section>
            <section className="camp-card" aria-label="Fights">
              <h3>Fights this game</h3>
              {now.length ? (
                <ol className="log-fights">
                  {now.map((f, i) => (
                    <li key={i} className={`log-${f.result}`}>
                      <span className="camp-value">{f.where}</span>
                      <span className="camp-detail">
                        {fightLine(f)}. {f.squad.length} hero{f.squad.length === 1 ? '' : 'es'}
                        {f.fallen ? `, ${f.fallen} fell` : ''}. {f.hpLeft}/{f.hpMax} HP left{f.auto ? '. Automatic.' : '.'}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="camp-detail">No fights yet. The test arena is not logged.</p>
              )}
            </section>
            <section className="camp-card" aria-label="All games">
              <h3>Every game on this device</h3>
              <p className="camp-detail">
                {log.games.length} game{log.games.length === 1 ? '' : 's'}, {all.fights} fights, {percent(all.winRate)} won, {log.runs.length} run{log.runs.length === 1 ? '' : 's'}.
              </p>
              {askClear ? (
                <div className="camp-going">
                  <button type="button" onClick={() => setAskClear(false)}>
                    Keep the log
                  </button>
                  <button
                    type="button"
                    className="is-on"
                    onClick={() => {
                      setAskClear(false);
                      onClear();
                    }}
                  >
                    Clear the log
                  </button>
                </div>
              ) : (
                <div className="camp-going">
                  <button type="button" onClick={() => setAskClear(true)}>
                    Clear the log
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
