import { useState } from 'react';
import { Art, face } from './art';
import { CELLS } from './camp';
import { Steps, Shout, heat, Card, Crossing, Ending, Ladder, big, brief, hexPoints, spot, toBoard, usePlay, type Jump } from './shared';
import { ARMS, CARRIERS, canSwap, costOf, friendly, friendsBeside, friendTimes, grabbed, silent, swapCarriers, incoming, move, newArms, partDef, readyArms, lateArms, missing, settle, strike, take, toSecond, type ArmsRun, type Beat } from './weapon';

const S = 50;

export function WeaponGame({ jump, onRestart }: { jump: Jump; onRestart(): void }) {
  const [run, setRun] = useState<ArmsRun>(() => (jump.ready === 'late' ? lateArms(jump.seed) : jump.ready ? readyArms(jump.seed, jump.ready === 'wild') : newArms(jump.seed)));
  const [held, setHeld] = useState<number | null>(null);
  const [heldCarrier, setHeldCarrier] = useState<number | null>(null);
  const [crossing, setCrossing] = useState(false);
  /** Chapter two as it began, to try it again. */
  const [begun, setBegun] = useState<ArmsRun | null>(() => (run.chapter === 2 ? run : null));
  const [last, setLast] = useState(0);
  const play = usePlay<Beat>();
  const { beat } = play;
  const second = run.chapter === 2;
  const idle = !play.playing && !run.over && !run.offer;
  const first = !second && run.fight === 1 && run.strikes === 0 && !run.over;
  // Between strikes the ladder shows the most this weapon could do to anyone here.
  const most = idle ? Math.max(...run.foes.map((f) => strike(run, f.uid).total)) : last;
  const left = run.foes.reduce((n, f) => n + f.hp, 0);

  function hit(uid: number) {
    if (!idle) return;
    const s = strike(run, uid);
    setHeld(null);
    setHeldCarrier(null);
    setLast(s.total);
    play.start(s.beats, left, () => setRun((r) => settle(r, s)));
  }
  function tapSlot(i: number) {
    if (play.playing || run.over) return;
    setHeldCarrier(null);
    const part = i < run.slots.length ? run.slots[i] : run.bag[i - run.slots.length];
    if (held === null) return part ? setHeld(i) : undefined;
    if (held !== i) setRun(move(run, held, i));
    setHeld(null);
  }

  const quiet = silent(run);
  const taken = grabbed(run);
  function tapCarrier(c: number) {
    if (play.playing || run.over) return;
    setHeld(null);
    if (heldCarrier === null) return setHeldCarrier(c);
    if (heldCarrier !== c && canSwap(run, heldCarrier, c)) setRun(swapCarriers(run, heldCarrier, c));
    setHeldCarrier(null);
  }

  if (crossing) {
    const pairs = [0, 1, 2].filter((c) => friendly(run, c, c + 1)).length;
    const ids = [...new Set([...run.slots, ...run.bag].filter((p) => p !== null))];
    return (
      <Crossing
        title="Chapter two: one giant to a hex"
        lead="Three giants, one at a time. Their hide takes 12 off every hit, and half of any poison wears off each turn. You start with 60 health."
        rows={[...(pairs ? [{ icon: <img src={face('hunter')} width={44} height={44} alt="" />, name: 'Friends', note: pairs === 1 ? '1 pair' : `${pairs} pairs`, text: '', later: 'costs' as const, laterText: 'Giants grab one carrier every third strike. Friends beside them hold on, so their parts do nothing either, and friends will not be parted.' }] : []), ...ids.map((id) => ({ icon: <Art id={id} />, name: partDef(id).name, text: partDef(id).does, later: partDef(id).later, laterText: partDef(id).laterText }))]}
        action="Start chapter two"
        onGo={() => {
          const next = toSecond(run);
          setRun(next);
          setBegun(next);
          setLast(0);
          setCrossing(false);
        }}
      />
    );
  }

  const heldPart = held === null ? null : ((held < run.slots.length ? run.slots[held] : run.bag[held - run.slots.length]) ?? null);
  const slot = (i: number, bag = false) => {
    const id = bag ? run.bag[i - run.slots.length] : run.slots[i];
    return (
      <button key={i} type="button" className={`combos-slot${held === i ? ' is-held' : ''}${beat?.slot === i ? ' is-lit' : play.trail.some((t) => t.slot === i) ? ' is-warm' : ''}${!bag && quiet.includes(i % 4) ? ' is-quiet' : ''}`} onClick={() => tapSlot(i)} aria-label={id ? partDef(id).name : 'Empty'}>
        {!bag && <small>{i + 1}</small>}
        {id ? <Art id={id} size={34} /> : null}
        <span>{id ? partDef(id).name : held !== null ? 'Move here' : 'Empty'}</span>
      </button>
    );
  };

  return (
    <div className="combos-game">
      <div className="combos-main">
        <Ladder label={idle ? 'Best now' : 'This strike'} value={beat ? beat.total : most} goal={Math.max(1, second || run.fight === ARMS.fights ? left : left || ARMS.waves[run.fight - 1]!.hp * ARMS.waves[run.fight - 1]!.n)} goalLabel="Their health" best={run.best} bestLabel="Best strike" />
        <div className={`combos-board is-fight${heat(beat?.total ?? 0, left)}`}>
          <svg viewBox="-204 -222 408 444" role="group" aria-label="The fight">
            {CELLS.map((cell) => {
              const { x, y } = spot(cell, S);
              return <polygon key={cell} transform={`translate(${x} ${y})`} points={hexPoints(S - 2)} className="combos-ground" />;
            })}
            {run.foes.map((f) => {
              const now = beat?.foes[f.uid] ?? f;
              const { x, y } = spot(f.cell, S);
              const struck = beat?.hits.filter((h) => h.uid === f.uid) ?? [];
              const sum = struck.reduce((n, h) => n + h.n, 0);
              const size = f.boss ? 78 : 62;
              return (
                <g key={f.uid} transform={`translate(${x} ${y})`} className={`combos-foe${now.hp <= 0 ? ' is-dead' : ''}${idle ? ' is-ready' : ''}`} onClick={() => hit(f.uid)} role="button" aria-label={`${f.name}, ${f.hp} health`}>
                  <polygon points={hexPoints(S - 2)} />
                  <g key={struck.length ? beat!.count : 'still'} className={struck.length ? 'combos-shake' : ''}>
                    <image href={face(f.kind)} x={-size / 2} y={-size / 2 - 7} width={size} height={size} />
                  </g>
                  <rect x="-27" y="22" width="54" height="7" rx="3.5" fill="#f6f0e2" stroke="#2b2620" strokeWidth="1.5" />
                  <rect x="-26" y="23" width={52 * Math.max(0, Math.min(1, now.hp / f.max))} height="5" rx="2.5" fill="#a8432a" />
                  <text y="41" className="combos-hp">{brief(now.hp)}</text>
                  {f.hide > 0 && now.hp > 0 && (
                    <g transform="translate(-26 -27)">
                      <path d="M0 -13L12 -9V1C12 8 6 12 0 15C-6 12 -12 8 -12 1V-9Z" fill="#bdb3a0" stroke="#2b2620" strokeWidth="1.5" />
                      <text y="5" className="combos-hide">{f.hide}</text>
                    </g>
                  )}
                  {now.poison > 0 && now.hp > 0 && (
                    <g transform="translate(24 -26)">
                      <circle r="13" fill="#8d7aa8" stroke="#2b2620" strokeWidth="1.5" />
                      <text y="4.500" className="combos-poison">{brief(now.poison)}</text>
                    </g>
                  )}
                  {struck.length > 0 && (
                    <text key={`p${beat!.count}-${beat!.slot}`} y="-22" className={`combos-pop${struck.some((h) => h.burn) ? ' is-burn' : ''}`}>
                      {sum ? brief(sum) : 'Hide'}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          {beat && <Shout total={beat.total} goal={left} ended={play.ended} />}
          {beat && (
            <div className="combos-count">
              {beat.times > 1 && <b>Drum {brief(beat.times)}x</b>} {beat.slot < 0 ? 'Poison' : `${beat.count} parts`}
            </div>
          )}
        </div>
      </div>
      <div className="combos-side">
        <div className="combos-status">
          <b>{second ? `Chapter two, giant ${run.fight} of ${ARMS.giants.length}` : `Fight ${run.fight} of ${ARMS.fights}`}</b>
          <span className="combos-health" aria-label={`Health ${run.health} of ${run.most}`}>
            <i>
              <s style={{ width: `${(run.health / run.most) * 100}%` }} />
            </i>
            Health {run.health}
          </span>
          {run.bonus > 0 && <span>Hooks +{run.bonus} a hit</span>}
        </div>
        {first && <Steps at={run.offer ? 0 : play.playing ? 2 : 1} steps={['Pick 2 parts for your weapon', 'Tap a creature. Your parts go off in order, 1 to 8', 'Whoever is left hits back']} />}
        {!run.over && (
          <div className="combos-weapon" style={{ order: run.offer ? 1 : 0 }}>
            {run.carriers.map((id, c) => (
              <button key={id} type="button" className={`combos-carrier${heldCarrier === c ? ' is-held' : ''}${quiet.includes(c) ? ' is-quiet' : ''}`} onClick={() => tapCarrier(c)}>
                <img src={face(id)} width={34} height={34} alt="" />
                <span>
                  <b>{CARRIERS[id]}</b>
                  {taken === c ? 'Grabbed' : quiet.includes(c) ? 'Holding on' : friendsBeside(run, c).length ? `${Number(friendTimes(run, c).toFixed(1))}x` : '1x'}
                </span>
                {c < 3 && friendly(run, c, c + 1) && <em aria-label="friends" />}
              </button>
            ))}
            {run.slots.map((_, i) => slot(i))}
          </div>
        )}
        {run.over ? (
          <Ending
            won={run.over === 'won'}
            toll={second ? run.toll : undefined}
            title={second ? (run.over === 'won' ? 'All three giants are down' : 'Your squad falls back') : run.over === 'won' ? 'The living giant falls' : 'Your squad falls back'}
            text={`Best strike: ${big(run.best)}, with ${run.bestChain} parts going off.${!second && run.over === 'lost' ? ' You can still take this weapon into chapter two.' : ''}`}
          >
            {!second && (
              <button type="button" className="combos-go" onClick={() => setCrossing(true)}>
                On to chapter two
              </button>
            )}
            {begun && (
              <button type="button" className="combos-go" onClick={() => { setRun(begun); setLast(0); }}>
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
        ) : (
          <>
            {run.news && <p className="combos-news">{run.news}</p>}
            {heldCarrier !== null ? (
              <p className="combos-hint">
                {CARRIERS[run.carriers[heldCarrier]!]} carries the parts below them. Fight {ARMS.friendAfter} times beside someone and you are friends: your parts count {ARMS.friend[run.chapter - 1]}x for each friend beside you. {second ? 'Friends will not be parted now. ' : 'Tap someone else to swap places.'}
              </p>
            ) : heldPart ? (
              <>
                <Card icon={<Art id={heldPart} />} name={partDef(heldPart).name} text={partDef(heldPart).does} later={partDef(heldPart).later} laterText={partDef(heldPart).laterText} />
                <p className="combos-hint">Tap another slot to swap. Order matters: parts go off left to right.</p>
              </>
            ) : run.offer ? (
              <>
                <h2>Pick a part ({run.picks} to pick)</h2>
                {run.offer.map((id) => {
                  const d = partDef(id);
                  return <Card key={id} icon={<Art id={id} />} name={d.name} text={d.does} later={second ? undefined : d.later} laterText={d.laterText} onPick={() => { setRun(take(run, id)); if (run.picks === 1) toBoard(); }} />;
                })}
                {first && <p className="combos-hint">This world has no {missing(run.seed).map((id) => partDef(id).name.toLowerCase()).join(', ')}.</p>}
                <button type="button" onClick={() => setRun(take(run, null))}>
                  Take none
                </button>
              </>
            ) : (
              <>
                <p className="combos-news">
                  <b>Tap a creature to strike it.</b>
                </p>
                <div className="combos-status">
                  <span>Their hits: {incoming(run)} a turn</span>
                  {taken !== null && <span className="is-bad">{CARRIERS[run.carriers[taken]!]} is grabbed this strike</span>}
                  {costOf(run) > 0 && <span className="is-bad">Your own parts: {costOf(run)} a turn</span>}
                  {second && <span>Hide: {Math.max(...run.foes.map((f) => f.hide))} off each hit</span>}
                </div>
                {!second && run.fight >= 3 && (
                  <ul className="combos-rules">
                    {run.foes.some((f) => f.hide) && <li><b>Shield: hide</b><span>takes {[...new Set(run.foes.filter((f) => f.hide).map((f) => f.hide))].join(' or ')} off each hit</span></li>}
                    {run.foes.some((f) => f.clean) && <li><b>Puffcaps</b><span>poison does nothing</span></li>}
                    {run.foes.some((f) => f.kind === 'mossLynx') && <li><b>Moss lynxes</b><span>hit twice as hard</span></li>}
                  </ul>
                )}
                <p className="combos-hint">Parts go off left to right. Tap a part to read it or move it.</p>
              </>
            )}
            {(run.bag.length > 0 || (held !== null && held < run.slots.length)) && (
              <>
                <h2>Bag</h2>
                <div className="combos-weapon">
                  {run.bag.map((_, i) => slot(run.slots.length + i, true))}
                  {held !== null && held < run.slots.length && slot(run.slots.length + run.bag.length, true)}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
