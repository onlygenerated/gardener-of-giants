import type { ReactNode } from 'react';
import { progressOf, type CampState } from '../camp/camp';
import { PATHS } from '../camp/levels';
import { UNIT_KINDS } from '../fight/rules';
import { TARGETS, clock, currentGame, fightsOf, summarize, type BalanceLog } from '../log/log';
import type { StoryState } from '../story/story';
import { HeroIcon } from './HeroIcon';

// The end screen (milestone 12): the first chapter closes once the guest hut is built and the Spotter has come.
// It says what the run came to and offers to keep playing at camp or start again.

interface Props {
  isDesktop: boolean;
  switcher: ReactNode;
  camp: CampState;
  story: StoryState;
  log: BalanceLog;
  onKeepPlaying(): void;
  onNewGame(): void;
  onLog(): void;
}

export function EndScreen({ isDesktop, switcher, camp, log, onKeepPlaying, onNewGame, onLog }: Props) {
  const game = log.games[currentGame(log)];
  const played = game.endedMs ?? game.playMs;
  const fights = summarize(fightsOf(log, currentGame(log)));
  const runs = log.runs.filter((r) => r.game === currentGame(log));
  const lastRun = runs[runs.length - 1];
  return (
    <div className={`app ${isDesktop ? 'layout-desktop' : 'layout-phone'} camp`}>
      <header className="topbar">
        <h1>Gardener of Giants</h1>
        {switcher}
      </header>
      <main className="stage camp-stage">
        <div className="camp-scroll">
          <section className="end-card" aria-label="The end of the first chapter">
            <h2>The first chapter ends</h2>
            <p className="end-lead">
              The Mossback is a garden now, and the guest hut has a guest. The pale patch is still out there, spreading toward home. But the camp has a Spotter, a garden that gives and a squad that knows what it is walking on.
            </p>
            <ul className="end-heroes">
              {camp.roster.map((h) => {
                const p = progressOf(camp, h);
                return (
                  <li key={h}>
                    <HeroIcon kind={h} />
                    <span>
                      <strong>{UNIT_KINDS[h].name}</strong> · Level {p.level}
                      {p.path ? ` ${PATHS[p.path]?.name}` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
            <dl className="end-stats">
              <div>
                <dt>Time played</dt>
                <dd>
                  {clock(played)} <span className="camp-detail">(about {TARGETS.gameMinutes} minutes is the target)</span>
                </dd>
              </div>
              <div>
                <dt>Fights</dt>
                <dd>
                  {fights.won} won of {fights.fights}
                  {fights.lost ? `, ${fights.lost} lost` : ''}
                  {fights.retreated ? `, ${fights.retreated} retreated` : ''}
                </dd>
              </div>
              {lastRun && (
                <div>
                  <dt>Last Mossback run</dt>
                  <dd>
                    {clock(lastRun.ms)} <span className="camp-detail">(about {TARGETS.runMinutes} minutes is the target)</span>
                  </dd>
                </div>
              )}
              <div>
                <dt>Garden</dt>
                <dd>Level {camp.garden.level}</dd>
              </div>
            </dl>
            <div className="camp-going end-buttons">
              <button type="button" className="act-go" onClick={onKeepPlaying}>
                Keep playing at camp
              </button>
              <button type="button" onClick={onLog}>
                Balance log
              </button>
              <button type="button" onClick={onNewGame}>
                New game
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
