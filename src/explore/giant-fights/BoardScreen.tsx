import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { hexCorners, hexToPixel, boardBounds } from '../../hex/hex';
import { Face } from '../../ui/EconPeople';
import { Glyph } from '../../ui/EconIcons';
import { HealthBar, Tag } from '../../ui/Stats';
import { GiantBars } from '../run/Bits';
import { Figure } from '../run/Figure';
import { MACHINE_KIND } from '../run/Land';
import { Mark } from '../run/Mark';
import { FIGHT, struck, type Beat, type Strike } from '../run/fight';
import { WAY_WORDS, foeOf, isFriends, isMachineKey, natureOf, weakOf, weakTimes } from '../run/giant';
import { WAY_NAME, partDef, type MachineId } from '../run/parts';
import { healthNow, healthOf } from '../run/rules';
import { chord, pluck } from '../run/sound';
import { isFront } from './board';
import { ATTACKS, arrange, boardIn, breaksNext, canGo, canMove, doBoardStrike, doesHere, hitBy, lossesOf, move, nameIn, natureHere, partsAt, peopleIn, planOf, turnHands, unitsOf, type BoardFight } from './fight';

// The fight on the rings or the rows. The giant stands at the top, and the hexes under it hold the people and machines.
// Tap one, then a hex, to move it. All rules are in fight.ts and board.ts.

const beatMs = (i: number) => Math.max(70, 330 * 0.93 ** i);
const MOST_SIZE = { rings: 43, rows: 47 };

/** What the next attack hits, in a few words. */
const hitsWords = (f: BoardFight) => {
  const wide = foeOf(f.s).nature === 'wide';
  if (f.next.id === 'stomp') return wide ? '2 lanes, front to back' : '1 lane, front to back';
  if (f.next.id === 'sweep') return wide ? 'the front 2 hexes of every lane' : 'every front hex';
  return 'everyone';
};

export function BoardScreen({ f, onChange, onOver }: { f: BoardFight; onChange(next: BoardFight): void; onOver(): void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [play, setPlay] = useState<{ beats: Beat[]; i: number } | null>(null);
  const [blow, setBlow] = useState<{ on: number[]; losses: Record<number, number> } | null>(null);
  const [help, setHelp] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(340);
  useLayoutEffect(() => {
    const el = box.current!;
    const see = () => setWide(el.clientWidth);
    see();
    const watch = new ResizeObserver(see);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const { s } = f;
  const board = boardIn(f);
  const plan = useMemo(() => planOf(f), [f]);
  const losses = useMemo(() => lossesOf(f, plan.blow), [f, plan]);
  // A roar hits everyone wherever they stand, so it marks people and not places.
  const hit = useMemo(() => hitBy(f).filter((i) => f.next.id !== 'roar' || peopleIn(f).some((k) => f.at[k] === i)), [f]);
  const breaks = breaksNext(f);
  const foe = foeOf(s);
  const units = unitsOf(f);
  const busy = !!play || !!blow || !!f.over;

  const hexes = board.spots.map((x) => x.hex);
  const unit = boardBounds(hexes, 1);
  const size = Math.min(MOST_SIZE[f.board], (wide - 4) / (unit.maxX - unit.minX));
  const b = boardBounds(hexes, size);
  const at = (i: number) => {
    const p = hexToPixel(hexes[i], size);
    return { x: p.x - b.minX + 2, y: p.y - b.minY + 2 };
  };
  const [w, h] = [b.maxX - b.minX + 4, b.maxY - b.minY + 4];

  // The box about whoever is picked takes room, so on a short phone they are kept in sight.
  useEffect(() => {
    if (picked) box.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [picked]);

  const strikeBack = () => {
    const next = doBoardStrike(f);
    setPlay(null);
    if (next.over?.won) chord(12);
    else {
      chord(plan.harm + plan.calm > 200 ? 2 : 0.5);
      setBlow({ on: hit, losses: Object.fromEntries(Object.entries(losses).filter(([, n]) => n).map(([id, n]) => [f.at[id], n])) });
    }
    onChange(next);
  };
  const done = useRef(strikeBack);
  done.current = strikeBack;
  useEffect(() => {
    if (!play) return;
    const last = play.i >= play.beats.length;
    const id = window.setTimeout(() => {
      if (last) return done.current();
      const x = play.beats[play.i];
      pluck(x.harmed + x.calmed);
      setPlay({ ...play, i: play.i + 1 });
    }, last ? 500 : beatMs(play.i));
    return () => window.clearTimeout(id);
  }, [play]);
  const over = useRef(onOver);
  over.current = onOver;
  const isOver = !!f.over;
  useEffect(() => {
    if (!blow && !isOver) return;
    const id = window.setTimeout(() => (setBlow(null), isOver && over.current()), 1300);
    return () => window.clearTimeout(id);
  }, [blow, isOver]);

  const now = play && play.i > 0 ? play.beats[play.i - 1] : null;
  const shown = now ? struck(foe, { ...plan, harm: Math.min(now.harmed, FIGHT.most * foe.most), calm: Math.min(now.calmed, FIGHT.most * foe.need) } as unknown as Strike) : foe;
  /** The hand that is going off, or null for one that stays quiet from here. */
  const slotAt = (block: number, slot: number) => plan.slots.find((x) => x.block === block && x.slot === slot);
  /** Its hands with something to say, by what they add this strike. */
  const adds = (block: number) => plan.beats.filter((x) => x.block === block).reduce((n, x) => ({ harm: n.harm + x.harm, calm: n.calm + x.calm }), { harm: 0, calm: 0 });

  const tap = (spot: number) => {
    if (play) return setPlay({ ...play, i: play.beats.length });
    if (busy) return;
    const there = units.find((k) => f.at[k] === spot) ?? null;
    if (picked && picked in f.at) {
      if (f.at[picked] === spot) return setPicked(null);
      if (canGo(f, picked, spot)) {
        onChange(move(f, picked, spot));
        return setPicked(null);
      }
    }
    setPicked(there);
  };
  const lossOf = (id: string) => losses[id] ?? 0;
  const falls = Object.entries(losses).filter(([id, n]) => n >= healthNow(s, s.people.find((x) => x.id === id)!)).length;
  const lossSum = Object.values(losses).reduce((a, n) => a + n, 0);
  const attack = ATTACKS[f.next.id];
  const who = picked && picked in f.at ? picked : null;
  const block = who ? units.indexOf(who) : -1;
  const person = who && !isMachineKey(who) ? s.people.find((x) => x.id === who)! : null;
  const mine = who ? adds(block) : null;
  const friends = person ? units.filter((k) => !isMachineKey(k) && board.beside[f.at[who!]].includes(f.at[k]) && isFriends(s, who!, k)) : [];

  return (
    <section className="cs run-fight" aria-label={`Facing ${natureOf(s).name}`}>
      <div className="cs-page">
        <div className="cs-body gf-body" onClick={() => play && play.i > 1 && setPlay({ ...play, i: play.beats.length })}>
          <header className="gf-head">
            <h2>{natureOf(s).name}</h2>
            <span>
              {f.left} {f.left === 1 ? 'strike' : 'strikes'} left
            </span>
            <button type="button" className="gf-help" onClick={() => setHelp(true)}>
              Rules
            </button>
          </header>
          <GiantBars foe={foe} health={shown.health} calm={shown.calm} />
          <div className="gf-scene">
            <div className={`gf-stage${now?.harm ? ' is-hit' : ''}${blow ? ' is-blow' : ''}`}>
              <Figure kind={s.run.kind} unit={32} pose={{ strike: blow ? 0.9 : 0, steered: shown.calm > shown.need * 0.4 }} />
              {now ? (
                <div className="run-total">
                  <span>
                    <b>{now.harmed}</b> harm
                  </span>
                  <span>
                    <b>{now.calmed}</b> calm
                  </span>
                  {now.times > 1.01 && <span>{Math.round(now.times * 100) / 100}x</span>}
                </div>
              ) : (
                !f.over && !blow && (
                  <div className="gf-next">
                    <small>Next attack</small>
                    <b>{attack.name}</b>
                    <span>Hits {hitsWords(f)}</span>
                  </div>
                )
              )}
            </div>
            <div ref={box} className="gf-wrap">
              <div className="gf-board" style={{ width: w, height: h }}>
                <svg width={w} height={h} aria-hidden="true">
                  {[false, true].map((top) =>
                    hexes.map((_, i) => {
                      const unitHere = units.find((k) => f.at[k] === i);
                      const isLit = !!now && now.block >= 0 && unitHere === units[now.block];
                      const marked = blow ? blow.on.includes(i) : !busy && hit.includes(i);
                      const state = [isLit && 'is-lit', !!who && f.at[who] === i && 'is-picked', marked && (blow ? 'is-struck' : 'is-hit')].filter(Boolean);
                      // Marked outlines go on top, so their neighbors do not cover them.
                      if (top && !state.length) return null;
                      return <polygon key={i} points={hexCorners(at(i), size - 1.5).map((p) => `${p.x},${p.y}`).join(' ')} className={`gf-hex${isFront(board, i) ? ' is-front' : ''} ${state.join(' ')}`} />;
                    }),
                  )}
                </svg>
                {hexes.map((_, i) => {
                  const p = at(i);
                  const key = units.find((k) => f.at[k] === i);
                  const n = key ? units.indexOf(key) : -1;
                  const style = { left: p.x - size, top: p.y - size * 0.866, width: size * 2, height: size * 1.732 };
                  const loss = key ? lossOf(key) : 0;
                  const human = key && !isMachineKey(key) ? s.people.find((x) => x.id === key) : undefined;
                  const health = human ? healthNow(s, human) : 0;
                  const isLit = !!now && now.block === n && n >= 0;
                  return (
                    <div key={i}>
                      <button
                        type="button"
                        className="gf-tap"
                        style={style}
                        aria-pressed={!!who && who === key}
                        aria-label={`Hex ${i + 1}${isFront(board, i) ? ', front' : ''}: ${key ? nameIn(f, key) : 'empty'}${human ? `, ${health} health${loss && !busy ? `, will lose ${loss}` : ''}` : ''}`}
                        onClick={(e) => (e.stopPropagation(), tap(i))}
                      />
                      <div className={`gf-unit${key ? '' : ' is-empty'}`} style={style}>
                        <span className="gf-n">{i + 1}</span>
                        {human && (
                          <>
                            <span className="gf-who">
                              <Face who={human} size={Math.round(size * 0.44)} />
                              <span className="gf-health">
                                <Glyph id="heart" size={11} className="is-bad" />
                                <b>{health}</b>
                              </span>
                            </span>
                            <span className="gf-parts">
                              {partsAt(f, key!).map((id, slot) => {
                                const x = slotAt(n, slot);
                                return (
                                  <span key={slot} className={`gf-part${id ? ` is-${partDef(id).way}` : ''}${x ? '' : ' is-quiet'}${isLit && now!.slot === slot ? ' is-lit' : ''}`}>
                                    {id ? <Mark id={id} size={Math.round(size * 0.56)} /> : <Glyph id="hand" size={Math.round(size * 0.4)} />}
                                    {x?.set && <i>{FIGHT.setTimes}x</i>}
                                  </span>
                                );
                              })}
                            </span>
                            <span className="gf-name">{human.name}</span>
                            {loss > 0 && !busy && <b className="gf-loss is-bad">-{loss}</b>}
                          </>
                        )}
                        {key && !human && (
                          <>
                            <span className="gf-machine">
                              <Figure kind={MACHINE_KIND[partsAt(f, key)[0] as MachineId]} unit={size * 0.62} pose={{ side: 'us', strike: isLit ? 0.7 : 0 }} />
                              {slotAt(n, 0)?.set && <i>{FIGHT.setTimes}x</i>}
                            </span>
                            <span className="gf-name">{breaks === key && !busy ? <span className="is-bad">Breaks next</span> : partsAt(f, key)[0] === 'thrower' ? 'Thrower' : nameIn(f, key)}</span>
                          </>
                        )}
                        {isLit && (
                          <span key={play!.i} className="run-pop">
                            {now!.harm > 0 && <b className="is-harm">{now!.harm}</b>}
                            {now!.calm > 0 && <b className="is-calm">{now!.calm}</b>}
                            {!now!.harm && !now!.calm && <b>!</b>}
                          </span>
                        )}
                        {blow?.losses[i] && (
                          <span className="run-pop is-loss">
                            <b className="is-harm">-{blow.losses[i]}</b>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
        <div className="cs-foot gf-foot">
          {who && !busy ? (
            <div className="gf-detail">
              <div className="gf-line">
                <b>{nameIn(f, who)}</b>
                {person && <HealthBar now={healthNow(s, person)} of={healthOf(s, person)} />}
                {person && (
                  <button type="button" onClick={() => onChange(turnHands(f, who))}>
                    Swap parts
                  </button>
                )}
              </div>
              {partsAt(f, who).map((id, slot) => (
                <div key={slot} className="gf-does">
                  {id ? <Mark id={id} size={26} /> : <Glyph id="hand" size={20} />}
                  <span>
                    <b>{id ? partDef(id).name : 'Bare hand'}</b>. {id ? doesHere(id) : `Does ${FIGHT.scratch} harm`}.{!slotAt(block, slot) && <b className="is-bad"> Too far back to work.</b>}
                  </span>
                </div>
              ))}
              <small>
                Now adds {mine!.harm} harm, {mine!.calm} calm.
                {friends.length > 0 && ` Beside a friend, ${friends.map((k) => nameIn(f, k)).join(' and ')}: ${Math.round(FIGHT.friend ** friends.length * 100) / 100}x.`} <b>{canMove(f, who) ? 'Tap a hex to move here.' : 'Machines stay put once the fight has begun.'}{isMachineKey(who) && !f.made && ' It stays put after the first strike.'}</b>
              </small>
            </div>
          ) : (
            <p className={`gf-tip${f.made && !play ? '' : ' cs-soft'}`}>{play ? ' ' : f.made ? f.said : 'Tap someone or a machine, then a hex, to move it.'}</p>
          )}
          <div className="gf-plan">
            <span>
              This strike <b>{plan.harm}</b> harm <b>{plan.calm}</b> calm {plan.over && <Tag>Its limit a strike</Tag>}
            </span>
            <span>
              Then your team loses <b className={lossSum ? 'is-bad' : ''}>{lossSum}</b> health {falls > 0 && <Tag tone="bad">{falls} will fall</Tag>} {plan.blow < 1 && <Tag>Its blow {plan.blow}x</Tag>}
            </span>
          </div>
          <div className="cs-buttons">
            <button type="button" disabled={busy} onClick={() => (setPicked(null), onChange(arrange(f)))}>
              Suggest
            </button>
            <button type="button" className="cs-amber" disabled={busy} onClick={() => (setPicked(null), setPlay({ beats: plan.beats, i: 0 }))}>
              Strike
            </button>
          </div>
        </div>
      </div>
      {help && <Rules f={f} onClose={() => setHelp(false)} />}
    </section>
  );
}

function Rules({ f, onClose }: { f: BoardFight; onClose(): void }) {
  const { s } = f;
  const hard = (id: keyof typeof ATTACKS) => ATTACKS[id][f.camp ? 'camp' : 'outpost'];
  return (
    <div className="cs-over">
      <div className="cs-scrim" onClick={onClose} />
      <div className="cs-sheet gf-rules" role="dialog" aria-label="Rules">
        <h2>{natureOf(s).name}</h2>
        <p>
          {natureHere(s)}. {WAY_WORDS[weakOf(s.seed)]} do {weakTimes(s)}x.
        </p>
        <h3>A strike</h3>
        <ul>
          <li>Hexes go off by their number: {f.board === 'rings' ? 'the middle first, then outward, clockwise' : 'lane by lane from the left, front to back'}.</li>
          <li>
            {WAY_NAME.fight} parts only work from the {boardIn(f).lanes} front hexes, which are green. Silk parts and machines work from anywhere.
          </li>
          <li>
            {FIGHT.set} or more touching parts of one kind do {FIGHT.setTimes}x. Friends side by side do {FIGHT.friend}x.
          </li>
          <li>One strike takes at most {FIGHT.most * 100}% of its health or calm.</li>
        </ul>
        <h3>Its attacks</h3>
        <ul>
          <li>Stomp: {hard('stomp')} health from everyone in a lane, front to back.</li>
          <li>Sweep: {hard('sweep')} health from everyone in front.</li>
          <li>Roar: {hard('roar')} health from everyone.</li>
          <li>Armor takes some off a stomp or a sweep. Machines are not hurt by any of them.</li>
        </ul>
        <h3>You win</h3>
        <p>When its health is 0, or its calm bar is full. The weaker it is, the less calm it takes.</p>
        <div className="cs-buttons">
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
