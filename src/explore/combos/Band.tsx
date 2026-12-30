import { useState } from 'react';
import { face } from './art';
import { BAND, FIELD, act, actsOf, apart, canStep, costOf, friends, join, mates, missing, movesFor, newBand, reachOf, readyBand, lateBand, settle, step, stomped, toSecond, up, whoDef, worth, type BandRun, type Beat, type WhoId } from './band';
import { Steps, Shout, heat, Card, Crossing, Ending, Ladder, big, brief, hexPoints, spot, toBoard, usePlay, type Jump } from './shared';

const S = 50;
const place = (cell: string) => {
  const p = spot(cell, S);
  return { x: p.x + 50, y: p.y + 44 };
};
const times = (n: number) => `${n >= 100 ? big(Math.round(n)) : Number(n.toFixed(1))}x`;
const Face = ({ id, size = 44 }: { id: WhoId; size?: number }) => <img src={face(id)} width={size} height={size} alt="" />;

export function BandGame({ jump, onRestart }: { jump: Jump; onRestart(): void }) {
  const [run, setRun] = useState<BandRun>(() => (jump.ready === 'late' ? lateBand(jump.seed) : jump.ready ? readyBand(jump.seed, jump.ready === 'wild') : newBand(jump.seed)));
  const [undo, setUndo] = useState<BandRun[]>([]);
  const [held, setHeld] = useState<WhoId | null>(null);
  const [crossing, setCrossing] = useState(false);
  /** Chapter two as it began, to try it again. */
  const [begun, setBegun] = useState<BandRun | null>(() => (run.chapter === 2 ? run : null));
  const play = usePlay<Beat>();
  const { beat } = play;
  const second = run.chapter === 2;
  const idle = !play.playing && !run.over && !run.offer;
  const plan = act(run);
  const folk = up(run);
  const chosen = held ? folk.find((p) => p.id === held) : undefined;
  const danger = stomped(run);
  const first = !second && run.fight === 1 && run.turn === 1 && !run.over;
  const inReach = chosen ? run.foes.filter((f) => apart(f.cell, chosen.cell) <= reachOf(run, chosen)).map((f) => f.uid) : [];

  function go() {
    setHeld(null);
    setUndo([]);
    play.start(plan.beats, health, () => setRun((r) => settle(r, plan)));
  }
  function tap(cell: string) {
    if (!idle) return;
    const p = folk.find((x) => x.cell === cell);
    if (p) return setHeld(held === p.id ? null : p.id);
    if (held && canStep(run, held, cell)) {
      setUndo([...undo, run]);
      setRun(step(run, held, cell));
    } else setHeld(null);
  }

  if (crossing) {
    const pairs = run.people.flatMap((a, i) => run.people.slice(i + 1).filter((b) => friends(run, a.id, b.id)).map(() => 1)).length;
    return (
      <Crossing
        title="Chapter two: giants that stomp"
        lead={`Giants stomp wherever you stand thickest, and catch everyone around that hex. You see it coming, so you can scatter. Triangles and friends count ${BAND.triangle[1]}x now, not 2x. Each fight lasts ${BAND.clock} turns at most.`}
        rows={[
          { icon: <Face id="weaver" />, name: 'Friends', note: `${pairs} pairs`, text: '', later: 'costs' as const, laterText: "Leaving a friend's side takes 2 moves, and friends of the fallen miss a turn." },
          { icon: <Face id="mason" />, name: 'Tight triangles', text: '', later: 'fades' as const, laterText: 'Counts less, and it is just where a giant puts its foot.' },
          ...run.people.map((p) => ({ icon: <Face id={p.id} />, name: whoDef(p.id).name, text: whoDef(p.id).does, later: whoDef(p.id).later, laterText: whoDef(p.id).laterText })),
        ]}
        action="Start chapter two"
        onGo={() => {
          const next = toSecond(run);
          setRun(next);
          setBegun(next);
          setHeld(null);
          setCrossing(false);
        }}
      />
    );
  }

  const links = folk.flatMap((a, i) => folk.slice(i + 1).filter((b) => apart(a.cell, b.cell) === 1).map((b) => ({ a, b, friend: friends(run, a.id, b.id) })));
  const actor = beat ? run.people.find((p) => p.id === beat.who) : undefined;
  const health = run.foes.reduce((n, f) => n + f.hp, 0);

  return (
    <div className="combos-game">
      <div className="combos-main">
        <Ladder label={play.playing ? 'This turn' : 'If you act now'} value={beat ? beat.total : run.offer || run.over ? 0 : plan.total} goal={Math.max(1, health)} goalLabel="Their health" best={run.best} bestLabel="Best turn" />
        <div className={`combos-board is-field${heat(beat?.total ?? 0, health)}`}>
          <svg viewBox="-2 -2 404 568" role="group" aria-label="The field">
            {FIELD.map((cell) => {
              const { x, y } = place(cell);
              const open = chosen && idle && canStep(run, chosen.id, cell);
              return (
                <g key={cell} transform={`translate(${x} ${y})`} onClick={() => tap(cell)} className={`combos-tile${danger.has(cell) && !run.offer && !run.over ? ' is-stomp' : ''}${open ? ' is-open' : ''}`} role="button" aria-label={open ? 'Move here' : 'Ground'}>
                  <polygon points={hexPoints(S - 2)} />
                  {open && costOf(run, chosen, cell) > 1 && <text y="6" className="combos-cost">2 moves</text>}
                </g>
              );
            })}
            {links.map(({ a, b, friend }) => {
              const [p, q] = [place(a.cell), place(b.cell)];
              return <line key={a.id + b.id} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={`combos-link${friend ? ' is-friend' : ''}`} />;
            })}
            {run.foes.map((f) => {
              const { x, y } = place(f.cell);
              const hp = beat?.foes[f.uid] ?? f.hp;
              const struck = beat?.hits.find((h) => h.uid === f.uid);
              const size = f.giant || f.still ? 80 : 58;
              return (
                <g key={f.uid} transform={`translate(${x} ${y})`} className={`combos-foe${hp <= 0 ? ' is-dead' : ''}${inReach.includes(f.uid) ? ' is-reached' : ''}`} onClick={() => tap(f.cell)} role="img" aria-label={`${f.name}, ${hp} health`}>
                  <polygon points={hexPoints(S - 2)} />
                  <g key={struck ? beat!.count : 'still'} className={struck ? 'combos-shake' : ''}>
                    <image href={face(f.kind)} x={-size / 2} y={-size / 2 - 7} width={size} height={size} />
                  </g>
                  <rect x="-27" y="22" width="54" height="7" rx="3.5" fill="#f6f0e2" stroke="#2b2620" strokeWidth="1.5" />
                  <rect x="-26" y="23" width={52 * Math.max(0, hp / f.max)} height="5" rx="2.5" fill="#a8432a" />
                  <text y="41" className="combos-hp">{brief(hp)}</text>
                </g>
              );
            })}
            {folk.map((p) => {
              const { x, y } = place(p.cell);
              const w = worth(run, p).times;
              const def = whoDef(p.id);
              return (
                <g key={p.id} transform={`translate(${x} ${y})`} className={`combos-who${held === p.id ? ' is-held' : ''}${beat?.who === p.id ? ' is-lit' : ''}`} onClick={() => tap(p.cell)} role="button" aria-label={`${def.name}, ${p.hp} health, counts ${times(w)}`}>
                  <circle r="34" cy="-3" />
                  <image href={face(p.id)} x="-29" y="-35" width="58" height="58" opacity={p.grief ? 0.4 : 1} />
                  <text y="31" className="combos-name">{def.name}</text>
                  <rect x="-22" y="35" width="44" height="6" rx="3" fill="#f6f0e2" stroke="#2b2620" strokeWidth="1.3" />
                  <rect x="-21" y="36" width={(42 * p.hp) / def.hp} height="4" rx="2" fill="#617a52" />
                  {w > 1 && (
                    <g key={Math.round(w * 10)} className="combos-times" transform="translate(20 -30)">
                      <rect x="-23" y="-12" width="46" height="23" rx="11" className={w >= 8 ? 'is-hot' : ''} />
                      <text y="5">{w >= 1000 ? `${brief(w)}x` : times(w)}</text>
                    </g>
                  )}
                </g>
              );
            })}
            {beat && actor && (
              <g key={beat.count} pointerEvents="none" className="combos-fx">
                {beat.hits.map((h) => {
                  const f = run.foes.find((o) => o.uid === h.uid)!;
                  const [a, b] = [place(actor.cell), place(f.cell)];
                  return (
                    <g key={h.uid}>
                      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                      <g transform={`translate(${Math.min(345, Math.max(55, b.x))} ${Math.max(28, b.y - 26)})`}>
                        <text className="combos-pop">{brief(h.n)}</text>
                      </g>
                    </g>
                  );
                })}
              </g>
            )}
          </svg>
          {beat && <Shout total={beat.total} goal={health} ended={play.ended} />}
        </div>
      </div>
      <div className="combos-side">
        <div className="combos-status">
          <b>{`${second ? 'Chapter two, fight' : 'Fight'} ${run.fight} of ${second ? BAND.giants.length : BAND.fights}`}</b>
          <span>Turn {run.turn}{second ? ` of ${BAND.clock}` : ''}</span>
          {idle && <span>Moves left: {run.moves} of {movesFor(run)}</span>}
        </div>
        {run.over ? (
          <Ending
            won={run.over === 'won'}
            toll={second ? run.toll : undefined}
            title={second ? (run.over === 'won' ? 'The giants are down' : folk.length ? 'The giants reached your camp' : 'Everyone is down') : run.over === 'won' ? 'The living giant falls' : 'Everyone is down'}
            text={`Best turn: ${big(run.best)}, with someone counting ${times(run.bestTimes)}.${!second && run.over === 'lost' ? ' You can still take these people into chapter two.' : ''}`}
          >
            {!second && (
              <button type="button" className="combos-go" onClick={() => setCrossing(true)}>
                On to chapter two
              </button>
            )}
            {begun && (
              <button type="button" className="combos-go" onClick={() => { setRun(begun); setHeld(null); }}>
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
            <h2>Fight won. Who joins you?</h2>
            {run.offer.map((id) => {
              const d = whoDef(id);
              return <Card key={id} icon={<Face id={id} />} name={d.name} note={`hit ${d.hit}, reach ${d.reach}, health ${d.hp}`} text={d.does} later={second ? undefined : d.later} laterText={d.laterText} onPick={() => { setRun(join(run, id)); toBoard(); }} />;
            })}
            {!second && run.fight === 2 && <p className="combos-hint">This world has no {missing(run.seed).map((id) => whoDef(id).name.toLowerCase()).join(', ')}.</p>}
            <button type="button" onClick={() => setRun(join(run, null))}>
              Nobody
            </button>
          </>
        ) : (
          <>
            {first && <Steps at={held ? 1 : run.moves ? 0 : 2} steps={['Tap one of your people', 'Tap a light hex. Put them beside each other, 3 moves a turn', 'Act. Everyone hits the nearest creature, then the creatures move']} />}
            <div className="combos-row">
              <button type="button" className="combos-go" style={{ flex: 3 }} onClick={go}>
                {plan.total ? `Act: ${big(plan.total)}` : 'Act (nobody in reach)'}
              </button>
              <button
                type="button"
                disabled={!undo.length}
                onClick={() => {
                  setRun(undo.at(-1)!);
                  setUndo(undo.slice(0, -1));
                }}
              >
                Undo
              </button>
            </div>
            {run.stomps.length > 0 && <p className="combos-stompnote">{second ? `Red hexes get stomped after you act: ${BAND.stomp}` : `The ground swells where you stand thickest. Red hexes burst after you act: ${BAND.burst}`} damage to everyone there.</p>}
            {run.news && !chosen && <p className="combos-news">{run.news}</p>}
            {chosen ? (
              <div className="combos-person">
                <Card icon={<Face id={chosen.id} />} name={whoDef(chosen.id).name} note={`health ${chosen.hp} of ${whoDef(chosen.id).hp}`} text={whoDef(chosen.id).does} />
                <table>
                  <tbody>
                    <tr>
                      <td>Hit</td>
                      <td>{whoDef(chosen.id).hit + chosen.more}</td>
                    </tr>
                    <tr>
                      <td>Reach</td>
                      <td>{reachOf(run, chosen)}</td>
                    </tr>
                    {worth(run, chosen).why.map((w) => (
                      <tr key={w.text}>
                        <td>{w.text}</td>
                        <td>{times(w.times)}</td>
                      </tr>
                    ))}
                    {actsOf(run, chosen) !== 1 && (
                      <tr>
                        <td>Times they act</td>
                        <td>{actsOf(run, chosen)}</td>
                      </tr>
                    )}
                    <tr className="is-sum">
                      <td>Damage a turn</td>
                      <td>{big((whoDef(chosen.id).hit + chosen.more) * worth(run, chosen).times * actsOf(run, chosen))}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="combos-hint">Friends: {mates(run, chosen).filter((o) => friends(run, o.id, chosen.id)).map((o) => whoDef(o.id).name).join(', ') || 'none beside them'}. {inReach.length ? 'Creatures in reach have a red edge. ' : 'No creature is in reach. '}Tap a light hex to move.</p>
              </div>
            ) : (
              <ul className="combos-rules">
                <li><b>Side by side</b><span>+0.5x each</span></li>
                <li><b>Each triangle of 3</b><span>{BAND.triangle[run.chapter - 1]}x</span></li>
                <li><b>Friends, after 3 turns together</b><span>{BAND.friend[run.chapter - 1]}x each</span></li>
                <li><b>3 of you around a creature</b><span>{BAND.around}x to it</span></li>
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
