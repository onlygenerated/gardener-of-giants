import { useState } from 'react';
import { Art, ArtLayers } from './art';
import { CAMP, CELLS, FIRE, dawn, drop, findDef, goalOf, lookAgain, missing, newCamp, pick, place, readyCamp, lateCamp, settle, shakenBy, swap, toSecond, type CampRun, type Dawn, type FindId, type Pulse } from './camp';
import { Steps, Shout, heat, Card, Crossing, Ending, Ladder, big, brief, hexPoints, spot, toBoard, usePlay, type Jump } from './shared';

const S = 50;
const PASSIVE: FindId[] = ['echo', 'gland', 'pot', 'comb'];

export function CampGame({ jump, onRestart }: { jump: Jump; onRestart(): void }) {
  const [run, setRun] = useState<CampRun>(() => (jump.ready === 'late' ? lateCamp(jump.seed) : jump.ready ? readyCamp(jump.seed, jump.ready === 'wild') : newCamp(jump.seed)));
  const [held, setHeld] = useState<string | null>(null);
  const [crossing, setCrossing] = useState(false);
  /** Chapter two as it began, to try it again. */
  const [begun, setBegun] = useState<CampRun | null>(() => (run.chapter === 2 ? run : null));
  const [last, setLast] = useState<Dawn | null>(null);
  const play = usePlay<Pulse>();
  const second = run.chapter === 2;
  const { day: testDay, goal } = goalOf(run);
  const giant = CAMP.giants[run.giant]!;
  const beat = play.beat;
  const first = !second && run.day === 1 && !run.over;
  // While you arrange things, the ladder shows what this camp would add up to.
  const arranging = !play.playing && !run.offer && !run.hand && !run.over;
  const guess = arranging ? dawn(run.cells, second) : null;
  // Finds the fire does not reach, once you can still do something about it.
  const asleep = guess ? Object.keys(run.cells).filter((k) => !guess.pulses.some((x) => x.cell === k) && !['pot', 'comb'].includes(run.cells[k]!.id)) : [];
  const total = beat ? beat.total : (guess?.total ?? last?.total ?? 0);

  function light() {
    const d = dawn(run.cells, second);
    setHeld(null);
    setLast(d);
    play.start(d.pulses, second ? run.giantHp : goal, () => setRun((r) => settle(r, d)));
  }

  function tap(cell: string) {
    if (play.playing || run.over || cell === FIRE) return;
    if (run.hand) return setRun(place(run, cell));
    if (held === null) {
      if (run.cells[cell]) setHeld(cell);
      return;
    }
    setRun(swap(run, held, cell));
    setHeld(null);
  }

  if (crossing) {
    const ids = [...new Set(Object.values(run.cells).map((f) => f.id))];
    return (
      <Crossing
        title="Chapter two: walking giants"
        lead="Your camp now powers siege volleys. Three giants are coming, and you have 8 volleys. One find can add at most 500 a spark, and after every volley a giant shakes finds loose."
        rows={ids.map((id) => ({ icon: <Art id={id} />, name: findDef(id).name, text: findDef(id).does, later: findDef(id).later, laterText: findDef(id).laterText }))}
        action="Start chapter two"
        onGo={() => {
          const next = toSecond(run);
          setRun(next);
          setBegun(next);
          setLast(null);
          setCrossing(false);
        }}
      />
    );
  }

  const info = held ? run.cells[held] : null;
  const full = Object.keys(run.cells).length >= CELLS.length - 1;
  return (
    <div className="combos-game">
      <div className="combos-main">
        <Ladder
          label={arranging ? 'As it stands' : second ? 'Volley' : 'Today'}
          value={total}
          goal={second ? Math.max(1, run.giantHp) : goal}
          goalLabel={second ? `${giant.name}, health` : `Day ${testDay}, ${testDay === CAMP.days ? 'living giant' : 'overrun'}`}
          best={run.best}
          bestLabel={second ? 'Best volley' : 'Best day'}
        />
        <div className={`combos-board${heat(beat?.total ?? 0, second ? run.giantHp : goal)}`}>
          <svg viewBox="-204 -222 408 444" role="group" aria-label="Your camp">
            {CELLS.map((cell) => {
              const { x, y } = spot(cell, S);
              const f = run.cells[cell];
              const lit = beat?.cell === cell;
              const warm = !lit && play.trail.some((t) => t.cell === cell);
              const open = !f && cell !== FIRE && (run.hand !== null || held !== null);
              return (
                <g key={cell} transform={`translate(${x} ${y})`} className={`combos-hex${lit ? ' is-lit' : ''}${warm ? ' is-warm' : ''}${asleep.includes(cell) ? ' is-asleep' : ''}${open ? ' is-open' : ''}${held === cell ? ' is-held' : ''}${cell === FIRE ? ' is-fire' : ''}`} onClick={() => tap(cell)} role="button" aria-label={cell === FIRE ? 'Fire' : f ? `${findDef(f.id).name}, yield ${f.y}` : 'Empty hex'}>
                  <polygon points={hexPoints(S - 2)} />
                  {cell === FIRE && (
                    <g transform="translate(-26 -28) scale(1.1)">
                      <ArtLayers id="fire" />
                    </g>
                  )}
                  {f && (
                    <g className="combos-find">
                      <g transform={PASSIVE.includes(f.id) ? 'translate(-24 -25)' : 'translate(-22 -36) scale(0.92)'}>
                        <ArtLayers id={f.id} />
                      </g>
                      {!PASSIVE.includes(f.id) && (
                        <text y="31" className="combos-yield">
                          {brief(beat?.y[cell] ?? f.y)}
                        </text>
                      )}
                    </g>
                  )}
                </g>
              );
            })}
            {play.trail.map((t) => (
              <line key={t.sparks} className="combos-trail" x1={spot(t.from, S).x} y1={spot(t.from, S).y} x2={spot(t.cell, S).x} y2={spot(t.cell, S).y} />
            ))}
            {beat && (
              <g key={beat.sparks} className="combos-fx" pointerEvents="none">
                <line x1={spot(beat.from, S).x} y1={spot(beat.from, S).y} x2={spot(beat.cell, S).x} y2={spot(beat.cell, S).y} />
                <g transform={`translate(${spot(beat.cell, S).x} ${Math.max(-185, spot(beat.cell, S).y - 30)})`}>
                  <text className="combos-pop">{beat.times ? `${beat.times}x` : beat.add ? `+${brief(beat.add)}` : ''}</text>
                </g>
              </g>
            )}
          </svg>
          {beat && <Shout total={beat.total} goal={second ? run.giantHp : goal} ended={play.ended} />}
          {beat && <div className="combos-count">{beat.sparks} sparks</div>}
        </div>
      </div>
      <div className="combos-side">
        <div className="combos-status">
          <b>{second ? `Chapter two, volley ${run.day} of ${CAMP.volleys}` : `Day ${run.day} of ${CAMP.days}`}</b>
          {second && <span>Giant {run.giant + 1} of {CAMP.giants.length}</span>}
          {second && <span className={shakenBy(run.cells) > 1 ? 'is-bad' : ''}>Shaken loose: {shakenBy(run.cells)}</span>}
        </div>
        {first && <Steps at={run.offer ? 0 : run.hand ? 1 : play.playing ? 3 : 2} steps={['Pick a find. The first days give two', 'Place it. The fire sparks only what touches it', 'Light the fire, and watch the finds set each other off']} />}
        {run.over ? (
          <Ending
            won={run.over === 'won'}
            toll={second ? run.toll : undefined}
            title={second ? (run.over === 'won' ? 'All three giants are down' : 'The giants got through') : run.over === 'won' ? 'The living giant falls' : 'The living giant walks on'}
            text={second ? `Volleys used: ${run.days.length}. Best volley: ${big(run.best)}.` : run.over === 'won' ? `Day 10 added up to ${big(run.days.at(-1)!)}. That is ${big(run.days.at(-1)! / goal)}x what you needed.` : `Day 10 added up to ${big(run.days.at(-1)!)} and it took ${big(goal)}. You can still take this camp into chapter two.`}
          >
            {!second && (
              <button type="button" className="combos-go" onClick={() => setCrossing(true)}>
                On to chapter two
              </button>
            )}
            {begun && (
              <button type="button" className="combos-go" onClick={() => { setRun(begun); setLast(null); }}>
                Try chapter two again
              </button>
            )}
            <button type="button" onClick={onRestart}>
              Restart
            </button>
          </Ending>
        ) : play.playing ? (
          <button type="button" onClick={play.finish}>
            Skip to the total
          </button>
        ) : run.offer ? (
          <>
            {run.news && <p className="combos-news">{run.news}</p>}
            <h2>Pick a find{run.extra ? ' (2 today)' : ''}</h2>
            {run.offer.map((id) => {
              const d = findDef(id);
              return <Card key={id} icon={<Art id={id} />} name={d.name} note={d.base ? `yield ${d.base}` : undefined} text={d.does} later={second ? undefined : d.later} laterText={d.laterText} disabled={full} onPick={() => { setRun(pick(run, id)); setHeld(null); toBoard(); }} />;
            })}
            {first && <p className="combos-hint">This world has no {missing(run.seed).map((id) => findDef(id).name.toLowerCase()).join(', ')}.</p>}
            <div className="combos-row">
              <button type="button" disabled={!run.looks} onClick={() => setRun(lookAgain(run))}>
                Look again ({run.looks})
              </button>
              <button type="button" onClick={() => setRun({ ...run, offer: null })}>
                Take none
              </button>
            </div>
          </>
        ) : (
          <>
            {run.hand ? (
              <>
                <p className="combos-news">Tap an empty hex to place it.</p>
                <Card icon={<Art id={run.hand} />} name={findDef(run.hand).name} text={findDef(run.hand).does} />
              </>
            ) : (
              <>
                <button type="button" className="combos-go" onClick={light}>
                  {second ? 'Fire the volley' : 'Light the fire'}: {big(total)}
                </button>
                {asleep.length > 0 && !held && <p className="combos-stompnote">Greyed finds get no spark. Put them beside the fire, or beside a find that sparks others.</p>}
                {info && held ? (
                  <>
                    <Card icon={<Art id={info.id} />} name={findDef(info.id).name} note={PASSIVE.includes(info.id) ? undefined : `yield ${big(info.y)}`} text={findDef(info.id).does} later={findDef(info.id).later} laterText={findDef(info.id).laterText} />
                    <div className="combos-row">
                      <button type="button" onClick={() => setHeld(null)}>
                        Leave it here
                      </button>
                      <button type="button" onClick={() => { setRun(drop(run, held)); setHeld(null); }}>
                        Throw it out
                      </button>
                    </div>
                    <p className="combos-hint">Tap another hex to move it there.</p>
                  </>
                ) : (
                  <p className="combos-hint">Tap a find to read it or move it. A find sparks at most {second ? 2 : 3} times a day.</p>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
