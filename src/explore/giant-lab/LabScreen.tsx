import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as Press, type ReactNode } from 'react';
import { boardBounds, hexCorners, hexDistance, hexToPixel, pixelToHex, type Hex } from '../../hex/hex';
import { Face } from '../../ui/EconPeople';
import { Glyph } from '../../ui/EconIcons';
import { HealthBar, Tag } from '../../ui/Stats';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { Chip, Kind } from '../giant-fights/Info';
import type { Order } from '../giant-fights/board';
import { useDrag } from '../giant-fights/drag';
import type { Piece, Target } from '../giant-fights/fight';
import { pieceDef, rangeOf } from '../giant-fights/pieces';
import { GiantBars } from '../run/Bits';
import { Figure } from '../run/Figure';
import type { PartId } from '../run/parts';
import { chord, pluck } from '../run/sound';
import '../giant-fights/fights.css';
import './lab.css';
import { PLAYS, placesFor, sideOf, type PlayId } from './ground';
import {
  ATTACKS, begin, blowTimes, canGrab, canStep, drop, handsOf, hitsOf, isMachine, leftOf, lossesOf, machinesOn, moved, moodAfter, faceAfter, nameOf, energyOf, pairOf, peopleOn, placesOfLab, planOf, roomIn, setPlay, stockOf, strike, toggle, unitAt, waitingMachines, waitingPeople, chargeOf,
  type Lab, type Plan, type Why,
} from './lab';
import { LabKey, LabRules, SIZE_WORDS, doesHere } from './Words';
import { TRICKS, knownOf, type LabBeat, type TrickId } from './strike';
import { suggest } from './suggest';
import { LAB, MOODS, POOL, STAGES, STAMINA, TURN, sizeOf } from './versions';

// One fight in the lab. The board, dragging and pieces look as they do in the game. What a version adds has a strip of its own
// above the board. All rules are in lab.ts and strike.ts.

type Tab = 'people' | 'machines' | 'parts' | 'fight' | 'key' | 'how';
const beatMs = (i: number) => Math.max(50, 260 * 0.91 ** i);
const same = (a: Piece | null, b: Piece) => !!a && JSON.stringify(a) === JSON.stringify(b);
const listed = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
const two = (n: number) => Math.round(n * 100) / 100;
const WHY: Record<Why, string> = { far: 'Too far back', off: 'Held back', wait: 'Recharging', energy: 'Not enough energy left', stamina: 'Not enough stamina left', worker: 'Nobody beside it has 3 stamina' };

export function LabScreen({ f, onChange, onOver, goal }: { f: Lab; onChange(next: Lab): void; onOver(): void; goal?: string }) {
  const isWide = useMediaQuery('(min-width: 900px)');
  const { rules, board, giant } = f.set;
  const [tab, setTab] = useState<Tab>(f.begun ? 'fight' : 'people');
  const [picked, setPicked] = useState<Piece | null>(null);
  const [note, setNote] = useState<string[]>([]);
  const [play, setPlayback] = useState<{ beats: LabBeat[]; i: number } | null>(null);
  const [blow, setBlow] = useState<{ on: number[]; losses: Record<number, number> } | null>(null);
  /** The path being drawn. */
  const [draw, setDraw] = useState<number[] | null>(null);
  const drawing = useRef(false);
  const mid = useRef<HTMLDivElement>(null);
  const boardEl = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [room, setRoom] = useState({ w: 360, h: 600 });
  useLayoutEffect(() => {
    const el = mid.current!;
    const see = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    see();
    const watch = new ResizeObserver(see);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const plan = useMemo(() => planOf(f, true), [f]);
  const losses = useMemo(() => lossesOf(f, plan), [f, plan]);
  const times = blowTimes(f, plan);
  const hits = useMemo(() => hitsOf(f, times), [f, times]);
  const places = useMemo(() => (draw ? placesFor(rules, f.order, f.face, 'path', draw) : placesOfLab(f)), [f, rules, draw]);
  const busy = !!play || !!blow || !!f.over;
  const spare = f.begun ? moved(f) : [];

  const hexes = board.spots.map((x) => x.hex);
  const all: Hex[] = rules.turns ? [...hexes, { q: 0, r: 0 }] : hexes;
  const unit = boardBounds(all, 1);
  const across = (room.w - 4) / (unit.maxX - unit.minX);
  const down = (room.h - 6) / (unit.maxY - unit.minY);
  // On a phone the whole board shows in a fight if that takes no more than a little off its size. Else it scrolls.
  const size = Math.max(30, isWide ? Math.min(across, down, 92) : f.begun ? Math.min(across, Math.max(down, across * (rules.stamina ? 1 : 0.88))) : across);
  const b = boardBounds(all, size);
  const pixel = (h: Hex) => {
    const p = hexToPixel(h, size);
    return { x: p.x - b.minX + 2, y: p.y - b.minY + 2 };
  };
  const at = (i: number) => pixel(hexes[i]);
  const [w, h] = [b.maxX - b.minX + 4, b.maxY - b.minY + 4];

  // ---- moving pieces, and drawing a path ----

  const spotAt = (x: number, y: number) => {
    const r = boardEl.current!.getBoundingClientRect();
    const p = { x: x - r.left + b.minX - 2, y: y - r.top + b.minY - 2 };
    const over = pixelToHex(p, size);
    const spot = hexes.findIndex((q) => hexDistance(q, over) === 0);
    return spot < 0 ? null : { spot, side: p.x < hexToPixel(hexes[spot], size).x ? 0 : 1 };
  };
  const findTarget = (x: number, y: number): Target | null => {
    const inside = (el: HTMLElement | null) => {
      const r = el?.getBoundingClientRect();
      return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    return inside(mid.current) ? spotAt(x, y) : inside(panel.current) ? 'inventory' : null;
  };
  const outcome = (p: Plan, g: Lab) => {
    const n = Object.values(lossesOf(g, p)).reduce((x, y) => x + y, 0);
    return { harm: p.harm, calm: p.calm, n, left: leftOf(rules, p.foe) };
  };
  /** What a change does to the coming strike and blow. */
  const changeText = (g: Lab): string[] => {
    const [x, y] = [outcome(plan, f), outcome(planOf(g), g)];
    const parts = [x.harm !== y.harm && `${x.harm} → ${y.harm} harm`, x.calm !== y.calm && `${x.calm} → ${y.calm} calm`].filter(Boolean);
    return [...(parts.length ? [`Strike: ${parts.join(', ')}.`] : []), ...(x.n !== y.n ? [`Your side loses ${x.n} → ${y.n} health.`] : [])];
  };
  const { held, grab, justDragged } = useDrag(findTarget, () => mid.current, (piece, to) => {
    const next = to === null || busy ? f : drop(f, piece, to);
    if (next === f) return setPicked(null);
    setPicked('part' in piece ? { part: piece.part } : piece);
    setNote(changeText(next));
    if (!next.begun) {
      if (tab === 'people' && !waitingPeople(next).length) setTab(machinesOn(next).length < LAB.machines && waitingMachines(next).length ? 'machines' : 'parts');
      if (tab === 'machines' && machinesOn(next).length >= LAB.machines) setTab('parts');
    }
    onChange(next);
  });
  const hold = (piece: Piece) => (!busy && !draw && canGrab(f, piece) ? grab(piece) : undefined);
  const tap = (piece: Piece) => {
    if (justDragged.current || busy) return;
    setPicked(piece);
    setNote([]);
  };
  const tapHex = (e: MouseEvent, spot: number, on?: Piece) => {
    if (draw) return;
    e.stopPropagation();
    if (play) return setPlayback({ ...play, i: play.beats.length });
    if (justDragged.current || busy) return;
    const there = unitAt(f, spot);
    // A machine is its own piece, so a tap on it is a tap on what it does.
    const slot = on && 'part' in on && on.from ? `${on.from.who}.${on.from.slot}` : there && isMachine(there) ? `${there}.0` : null;
    setNote([]);
    setPicked(on ?? (there ? { key: there } : null));
    if (f.begun) setTab('fight');
    if (!slot || !f.begun || !rules.choose || f.wait[slot] > 0) return;
    const next = toggle(f, slot);
    if (next !== f) {
      setNote([next.off[slot] ? 'Held back this round.' : 'Goes off this round.', ...changeText(next)]);
      onChange(next);
    }
  };
  const drawAt = (x: number, y: number) => {
    const to = spotAt(x, y);
    if (!to || !draw) return;
    if (canStep(f, draw, to.spot)) setDraw([...draw, to.spot]);
    else if (draw.at(-2) === to.spot) setDraw(draw.slice(0, -1));
  };
  const active = held?.piece ?? picked;
  const over = held?.over ?? null;
  const overKey = JSON.stringify(over);
  const landed = useMemo(() => (held && over !== null ? drop(f, held.piece, over) : f), [f, held?.piece, overKey]); // eslint-disable-line
  const lands = landed !== f;

  // ---- the strike ----

  const strikeBack = () => {
    const next = strike(f);
    setPlayback(null);
    if (next.over?.won) chord(12);
    else {
      chord(plan.harm + plan.calm > f.set.power ? 2 : 0.5);
      setBlow({ on: times ? Object.keys(hits).map(Number) : [], losses: Object.fromEntries(Object.entries(losses).map(([k, n]) => [f.at[k], n])) });
    }
    setPicked(null);
    setNote([]);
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
      setPlayback({ ...play, i: play.i + 1 });
    }, last ? 450 : beatMs(play.i));
    return () => window.clearTimeout(id);
  }, [play]);
  const ended = useRef(onOver);
  ended.current = onOver;
  const isOver = !!f.over;
  useEffect(() => {
    if (!blow && !isOver) return;
    const id = window.setTimeout(() => (setBlow(null), isOver && ended.current()), isOver ? 1500 : 900);
    return () => window.clearTimeout(id);
  }, [blow, isOver]);
  const now = play && play.i > 0 ? play.beats[play.i - 1] : null;
  const foe = now?.foe ?? f.foe;

  // ---- words ----

  const partLine = (id: PartId, extra?: string) => (
    <div className="gf-does">
      <Chip id={id} size={32} />
      <span>
        <b>{pieceDef(id).name}</b> <Kind id={id} />{sizeWord(f, id)}
        <br />
        {doesHere(f, id)}. {extra && <b>{extra}</b>}
      </span>
    </div>
  );
  const adds = (key: string, i?: number) => {
    const mine = plan.beats.filter((x) => x.key === key && (i === undefined || x.i === i));
    const [harm, calm] = [mine.reduce((n, x) => n + x.harm, 0), mine.reduce((n, x) => n + x.calm, 0)];
    return harm || calm ? `Adds ${[harm && `${harm} harm`, calm && `${calm} calm`].filter(Boolean).join(' and ')}.` : '';
  };
  const quietWhy = (slot: string) => (plan.quiet[slot] ? `${WHY[plan.quiet[slot]]}${plan.quiet[slot] === 'wait' ? `, ready in ${f.wait[slot]}` : ''}.` : '');
  const about = (piece: Piece, lines: string[]): ReactNode => {
    const more = lines.length > 0 && <p className="gf-change">{lines.join(' ')}</p>;
    if ('part' in piece) {
      const { from } = piece;
      return <>{partLine(piece.part, from && (quietWhy(`${from.who}.${from.slot}`) || adds(from.who, from.slot)))}{more}</>;
    }
    const { key } = piece;
    if (isMachine(key)) return <>{partLine(f.set.machines[key], key in f.at ? quietWhy(`${key}.0`) || adds(key) : '')}{more}</>;
    const who = f.set.people[key];
    if (!who) return null;
    const pals = Object.keys(f.set.people).filter((k) => f.set.friends.has(pairOf(key, k))).map((k) => nameOf(f, k));
    return (
      <>
        <p>
          <b>{who.person.name}</b>: {f.health[key]} of {who.most} health. {rules.stamina && `${plan.stamina[key]} stamina left of ${f.stamina[key]}. ${roomIn(f, key)} room in the pack. `}
          {pals.length > 0 && `Friend of ${listed(pals)}: 1.25x side by side. `}{key in f.at && adds(key)}
        </p>
        {more}
      </>
    );
  };
  let info: ReactNode = null;
  if (draw) info = <p><b>Draw a path</b> over up to 8 hexes. Each hex with someone on it adds 0.2x to the next.</p>;
  else if (held) info = about(held.piece, lands ? changeText(landed) : [cannot(f, held.piece, over)]);
  else if (picked) info = about(picked, note);
  else if (note.length) info = <p className="gf-change">{note.join(' ')}</p>;

  const token = (piece: Piece, art: ReactNode, name: string, sub: string) => (
    <button key={JSON.stringify(piece)} type="button" className={`gf-token${same(active, piece) ? ' is-active' : ''}`} aria-pressed={same(picked, piece)} onPointerDown={hold(piece)} onClick={() => tap(piece)}>
      {art}
      <b>{name}</b>
      <small>{sub}</small>
    </button>
  );
  const personArt = (key: string, px: number) => <Face who={f.set.people[key].person} size={px} />;
  const stock = stockOf(f);
  const tray =
    tab === 'people' ? waitingPeople(f).map((k) => token({ key: k }, personArt(k, 40), nameOf(f, k), `${f.health[k]} health`))
    : tab === 'machines' ? waitingMachines(f).map((k) => token({ key: k }, <Chip id={f.set.machines[k]} size={44} />, nameOf(f, k), rangeOf(f.set.machines[k])))
    : tab === 'parts' ? stock.map(({ id, n }) => token({ part: id }, <Chip id={id} size={44}>{n > 1 && <i className="gf-count">{n}</i>}</Chip>, pieceDef(id).name, rules.stamina ? SIZE_WORDS[sizeOf(id)] : rangeOf(id)))
    : null;

  const falls = Object.entries(losses).filter(([k, n]) => n >= f.health[k]).map(([k]) => nameOf(f, k));
  const byLoss = Object.entries(losses).reduce<Record<number, string[]>>((o, [k, n]) => ({ ...o, [n]: [...(o[n] ?? []), nameOf(f, k)] }), {});
  const attack = listed(f.next.map((a) => ATTACKS[a.id].name.toLowerCase()));
  const outlook = peopleOn(f).length > 0 && (
    <div className="gf-plan">
      <p>
        Your strike: <b>{plan.harm}</b> harm, <b>{plan.calm}</b> calm. <Outcome f={f} plan={plan} />
      </p>
      <p>
        Then the {attack}: {times === 0 ? 'it sleeps through it' : Object.keys(byLoss).length ? <span className="is-bad">{Object.entries(byLoss).map(([n, who]) => `${listed(who)} ${who.length > 1 ? 'lose' : 'loses'} ${n}`).join('; ')} health</span> : 'hits nobody'} {falls.length > 0 && <Tag tone="bad">{listed(falls)} will fall</Tag>} {times !== 1 && times > 0 && <Tag>{two(times)}x</Tag>}
      </p>
    </div>
  );
  const tabs: [Tab, string][] = [
    ...(f.begun ? ([['fight', 'Fight']] as [Tab, string][]) : ([['people', `People ${peopleOn(f).length}/${Object.keys(f.set.people).length}`], ['machines', `Machines ${machinesOn(f).length}/${LAB.machines}`], ['parts', stock.length ? `Parts, ${stock.reduce((n, x) => n + x.n, 0)} left` : 'Parts']] as [Tab, string][])),
    ...(isWide ? [] : ([['key', 'Key'], ['how', 'Rules']] as [Tab, string][])),
  ];
  const run = (next: Lab, words: string[] = []) => {
    setPicked(null);
    setNote(words);
    if (next.begun) setTab('fight');
    onChange(next);
  };
  const setOrder = (change: Partial<Order>) => {
    const next = { ...f, order: { ...f.order, ...change } };
    run(next, changeText(next));
  };
  const seg = (id: keyof Order, show: string[], says: string[]) => (
    <div className="cs-seg">
      {[false, true].map((on, i) => (
        <button key={i} type="button" disabled={busy} aria-pressed={f.order[id] === on} aria-label={says[i]} title={says[i]} onClick={() => f.order[id] !== on && setOrder({ [id]: on })}>
          {show[i]}
        </button>
      ))}
    </div>
  );
  const pickPlay = (id: PlayId) => {
    if (id === 'path') return setDraw(f.play === 'path' ? f.path : []);
    const next = setPlay(f, id);
    run(next, [`${PLAYS.find((p) => p.id === id)!.order}.`, ...changeText(next)]);
  };
  const finishPath = () => {
    if (draw?.length) {
      const next = setPlay(f, 'path', draw);
      run(next, changeText(next));
    }
    setDraw(null);
  };
  const setAll = (off: boolean) => {
    const next = { ...f, off: off ? Object.fromEntries(Object.keys(f.at).flatMap((k) => handsOf(f, k).map((_, i) => [`${k}.${i}`, true]))) : {} };
    run(next, changeText(next));
  };
  const onBoard = draw
    ? {
        onPointerDown: (e: Press) => ((drawing.current = true), e.currentTarget.setPointerCapture(e.pointerId), drawAt(e.clientX, e.clientY)),
        onPointerMove: (e: Press) => drawing.current && drawAt(e.clientX, e.clientY),
        onPointerUp: () => (drawing.current = false),
        onPointerCancel: () => (drawing.current = false),
      }
    : {};
  const route = draw ?? (rules.plays && f.play === 'path' ? f.path : null);
  const lined = route ?? (rules.plays ? places.map((n, i) => [n, i]).sort((x, y) => x[0] - y[0]).map(([, i]) => i) : null);

  return (
    <div className="gf-fight gl-fight">
      <section className="gf-giant" aria-label="This giant">
        <div className={`gf-stage${now?.harm ? ' is-hit' : ''}${blow ? ' is-blow' : ''}`}>
          <Figure kind={giant.kind} unit={33} pose={{ strike: blow ? 0.9 : 0, steered: leftOf(rules, foe) < 0.3 }} />
        </div>
        <div className="gf-about">
          <div className="gf-title">
            <h2>{giant.name}</h2>
            <span>{foe.poison > 0 && `Poison ${foe.poison}. `}Round {f.round}</span>
          </div>
          <GiantState f={f} foe={foe} />
          <Camp left={f.camp} />
          <p className="gl-traits">
            {f.set.weak && <b>{{ fight: 'Fight', silk: 'Silk', machine: 'Machine' }[f.set.weak]} pieces do {f.set.weakTimes}x.</b>} {natureText(f)}
          </p>
          {now ? <p className="gf-sum"><b>{now.harmed}</b> harm <b>{now.calmed}</b> calm{now.cracks > 0 && <> <b>{now.cracks}</b> {now.cracks > 1 ? 'plates' : 'plate'}!</>}</p> : (
            <p className="gf-next">
              <b>Next: {listed(f.next.map((a) => ATTACKS[a.id].name))}</b>{f.next.map((a) => `, ${attackLine(f, a.id)}`).join('')}
            </p>
          )}
        </div>
      </section>
      <div className="gl-strip">
        {goal && <p className="gl-goal"><b>Challenge:</b> {goal}</p>}
        {rules.mood && <Moods f={f} plan={plan} />}
        {rules.tricks && f.begun && <Tricks f={f} plan={plan} onPick={(t) => setNote([`${TRICKS[t].name}: ${TRICKS[t].does}.`])} />}
        {rules.pool && f.begun && <Energy f={f} left={plan.energy} />}
        {rules.plays ? (
          draw ? (
            <div className="gl-plays"><b>{draw.length} of 8 hexes</b><button type="button" onClick={() => setDraw([])}>Clear</button><button type="button" aria-pressed onClick={finishPath}>{draw.length ? 'Use this path' : 'Cancel'}</button></div>
          ) : (
            <>
              <div className="gl-plays" role="group" aria-label="Playbook">
                {PLAYS.map((p) => (
                  <button key={p.id} type="button" aria-pressed={f.play === p.id} disabled={busy || !!f.rests[p.id]} onClick={() => pickPlay(p.id)}>
                    {p.name}{f.rests[p.id] ? <small>rests {f.rests[p.id]}</small> : null}
                  </button>
                ))}
              </div>
              <p className="gl-bonus"><b>{PLAYS.find((p) => p.id === f.play)!.does}.</b></p>
            </>
          )
        ) : (
          <div className="gf-order" role="group" aria-label="The order hexes go off in">
            <b>Order</b>
            {rules.turns ? seg('byRow', ['Around', 'Rings'], ['Direction by direction around it', 'The inner ring first']) : seg('byRow', ['Columns', 'Rows'], ['Column by column', 'Row by row'])}
            {rules.turns ? seg('fromRight', ['↻', '↺'], ['Clockwise from its face', 'The other way round']) : seg('fromRight', ['→', '←'], ['Left to right', 'Right to left'])}
            {seg('fromBottom', rules.turns ? ['In first', 'Out first'] : ['↓', '↑'], ['From the giant outward', 'Toward the giant'])}
          </div>
        )}
      </div>
      <div ref={mid} className="gf-mid" onClick={() => (play ? setPlayback({ ...play, i: play.beats.length }) : !justDragged.current && !draw && (setPicked(null), setNote([])))}>
        <div ref={boardEl} className={`gf-board${draw ? ' is-drawing' : ''}`} style={{ width: w, height: h }} {...onBoard}>
          <svg width={w} height={h} aria-hidden="true">
            {[false, true].map((top) =>
              hexes.map((_, i) => {
                const here = unitAt(f, i);
                const isLit = !!now && !!now.key && here === now.key;
                const marked = blow ? blow.on.includes(i) : !busy && f.begun && hits[i] > 0 && (f.next.some((a) => a.id !== 'roar' && a.hits[i]) || !!here);
                const isAim = !!held && over !== 'inventory' && over?.spot === i;
                const state = [isLit && 'is-lit', !!active && 'key' in active && !!here && active.key === here && 'is-picked', marked && (blow ? 'is-struck' : 'is-hit'), isAim && (lands ? 'is-over' : 'is-no')].filter(Boolean);
                if (top && !state.length) return null;
                const ground = f.holes[i] ? ' is-hole' : f.cracks.includes(i) ? ' is-crack' : '';
                return <polygon key={i} points={hexCorners(at(i), size - 1.5).map((p) => `${p.x},${p.y}`).join(' ')} className={`gf-hex${board.spots[i].depth === 0 ? ' is-front' : ''}${ground} ${state.join(' ')}`} />;
              }),
            )}
            {f.cracks.map((i) => <path key={`c${i}`} className="gl-crack" transform={`translate(${at(i).x} ${at(i).y}) scale(${size / 40})`} d="M-30 -8L-14 -2L-8 -16L2 -4L12 -12L16 4L31 2M-14 -2L-18 18L-4 14L2 28M2 -4L4 12L18 20" />)}
            {lined && !busy && <polyline className={`gl-route${route ? ' is-path' : ''}`} points={lined.map((i) => `${at(i).x},${at(i).y}`).join(' ')} />}
            {rules.turns && <Facing f={f} plan={plan} center={pixel({ q: 0, r: 0 })} size={size} />}
          </svg>
          {rules.turns && <span className="gl-middle" style={{ left: pixel({ q: 0, r: 0 }).x, top: pixel({ q: 0, r: 0 }).y + size * 0.62 }}><Figure kind={giant.kind} unit={size * 0.62} pose={{ strike: blow ? 0.9 : 0 }} /></span>}
          {hexes.map((_, i) => {
            const p = at(i);
            const key = unitAt(f, i);
            const machine = !!key && isMachine(key);
            const style = { left: p.x - size, top: p.y - size * 0.866, width: size * 2, height: size * 1.732 };
            const loss = key && !busy && f.begun ? (losses[key] ?? 0) : 0;
            const piece = key ? { key } : null;
            const gift = f.gifts.find((g) => g.spot === i);
            const side = rules.turns ? sideOf(board.spots[i].lane, f.face) : null;
            const badge = (gift || (side && side !== 'side')) && !f.holes[i] && <span className={`gl-gift is-${gift?.id ?? side}`}>{gift ? { high: '2x', spring: '+4', echo: 'Twice' }[gift.id] : side === 'back' ? `${TURN.back}x` : `${TURN.face}x`}</span>;
            const hands = key ? handsOf(f, key) : [];
            const lit = (slot: number) => !!now && now.key === key && now.i === slot;
            const marks = (slot: number) => {
              const at = `${key}.${slot}`;
              const mine = plan.slots.find((x) => x.key === key && x.i === slot);
              return (
                <>
                  {f.wait[at] > 0 && <i className="gl-wait">{f.wait[at]}</i>}
                  {mine?.set && <i className="gf-x">set</i>}
                  {rules.recharge && !f.wait[at] && chargeOf(f, at) > 1 && <i className="gl-charge">{chargeOf(f, at)}x</i>}
                  {rules.pool && hands[slot] && <i className="gl-cost">{energyOf(hands[slot]!)}</i>}
                </>
              );
            };
            const px = Math.round(size * (hands.length > 2 ? 0.52 : 0.7));
            return (
              <div key={i}>
                <button
                  type="button" className="gf-tap" style={{ ...style, touchAction: draw || (piece && !busy && canGrab(f, piece)) ? 'none' : undefined }} aria-pressed={!!piece && same(picked, piece)}
                  aria-label={`Hex ${places[i] + 1}${board.spots[i].depth === 0 ? ', front' : ''}${f.holes[i] ? ', gone' : ''}: ${key ? `${nameOf(f, key)}, ${f.health[key]} health${loss ? `, will lose ${loss}` : ''}` : 'empty'}`}
                  onPointerDown={piece && !draw ? hold(piece) : undefined} onClick={(e) => tapHex(e, i)}
                />
                <div className={`gf-unit${key ? '' : ' is-empty'}${held && 'key' in held.piece && held.piece.key === key ? ' is-held' : ''}`} style={style}>
                  {!key && badge}
                  {!key && !f.holes[i] && <span className="gf-n">{places[i] + 1}{!busy && f.begun && f.next.some((a) => a.id !== 'roar' && a.hits[i]) && hits[i] > 0 && <b className="gf-loss">-{Math.round(hits[i])}</b>}</span>}
                  {key && (
                    <>
                      <span className="gf-who">
                        {!machine && <Face who={f.set.people[key].person} size={Math.round(size * 0.36)} />}
                        <Glyph id="heart" size={12} className="is-bad" />
                        <b>{f.health[key]}</b>
                        {loss > 0 && <b className="gf-loss">-{loss}</b>}
                        {rules.stamina && !machine && <b className="gl-stamina">{f.begun ? plan.stamina[key] : f.stamina[key]}</b>}
                      </span>
                      <span className={`gf-hands${hands.length > 2 ? ' is-pack' : ''}`}>
                        {hands.map((id, slot) => {
                          const part: Piece | null = id && !machine ? { part: id, from: { who: key, slot } } : null;
                          const quiet = !!id && !!plan.quiet[`${key}.${slot}`];
                          const box = machine ? Math.round(size * 0.8) : px;
                          if (machine) return <span key={slot} className={`gf-hand${quiet ? ' is-quiet' : ''}${lit(0) ? ' is-lit' : ''}`}><Chip id={id!} size={box}>{marks(0)}</Chip></span>;
                          return (
                            <button
                              key={slot} type="button" tabIndex={part ? 0 : -1} className={`gf-hand${quiet ? ' is-quiet' : ''}${lit(slot) ? ' is-lit' : ''}${part && same(active, part) ? ' is-active' : ''}`}
                              style={{ width: box, height: box, pointerEvents: part && !draw ? 'auto' : 'none' }} aria-label={id ? `${nameOf(f, key)}'s ${pieceDef(id).name}${quiet ? `, ${WHY[plan.quiet[`${key}.${slot}`]].toLowerCase()}` : ''}` : 'Empty hand'}
                              onPointerDown={part && !f.begun ? hold(part) : piece ? hold(piece) : undefined} onClick={(e) => tapHex(e, i, part ?? undefined)}
                            >
                              {id ? <Chip id={id} size={box}>{marks(slot)}</Chip> : <span className="gf-hole" />}
                            </button>
                          );
                        })}
                      </span>
                      <span className="gf-name">{badge || <i>{places[i] + 1}</i>} {spare.includes(key) ? <b className="gl-moved">Moved</b> : pieceDef(f.set.machines[key] ?? 'point').id === 'thrower' ? 'Thrower' : nameOf(f, key)}</span>
                    </>
                  )}
                  {!!now && now.key === key && !!key && (
                    <span key={play!.i} className="run-pop">
                      {now.harm > 0 && <b className="is-harm">{now.harm}</b>}
                      {now.calm > 0 && <b className="is-calm">{now.calm}</b>}
                      {!now.harm && !now.calm && <b>!</b>}
                    </span>
                  )}
                  {blow?.losses[i] ? <span className="run-pop"><b className="is-harm">-{blow.losses[i]}</b></span> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <section ref={panel} className={`gf-panel${held && !f.begun ? (over === 'inventory' ? ' is-over' : ' is-open') : ''}`} aria-label={f.begun ? 'The fight' : 'Inventory'}>
        {!f.begun && <div className="gf-tabs" role="tablist">
          {tabs.map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => (setTab(id), setPicked(null), setNote([]))}>{name}</button>
          ))}
        </div>}
        <div className={`gf-page${f.begun ? ' is-fight' : ''}${f.begun && tab !== 'fight' ? ' is-open' : ''}`}>
          {tab === 'key' && !isWide ? <LabKey f={f} />
          : tab === 'how' && !isWide ? <><LabRules f={f} />{f.begun && <LabKey f={f} />}</>
          : f.begun ? <div aria-live="polite">{info ?? (f.said.length ? <p>{f.said.join(' ')}</p> : <p>{firstWords(f)}</p>)}</div>
          : (
            <>
              <div className="gf-tray">{tray?.length ? tray : <p>{{ people: 'Everyone is on the board.', machines: 'Every machine is on the board.', parts: 'Every part is in use.' }[tab as 'people']} Drag one here to take it back.</p>}</div>
              <div className="gf-info" aria-live="polite">{info ?? outlook}</div>
            </>
          )}
        </div>
        {f.begun && outlook}
        {f.begun && (
          <div className="gl-tally">
            {rules.moves !== undefined && <span>Moves <b>{rules.moves - spare.length}</b> of {rules.moves} left</span>}
            {rules.pool && <span>A move costs {POOL.move} energy</span>}
            {rules.stamina && <span>A move costs {STAMINA.move} stamina</span>}
            {!isWide && <button type="button" aria-pressed={tab === 'how'} onClick={() => setTab(tab === 'how' ? 'fight' : 'how')}>{tab === 'how' ? 'Close rules' : 'Rules'}</button>}
            {rules.choose && <><button type="button" disabled={busy} onClick={() => setAll(true)}>Hold all</button><button type="button" disabled={busy} onClick={() => setAll(false)}>Use all</button></>}
          </div>
        )}
        <div className="cs-buttons">
          {!f.begun && <button type="button" disabled={!peopleOn(f).length} onClick={() => run({ ...f, at: {}, hold: {} })}>Empty</button>}
          <button type="button" disabled={busy || !!draw} onClick={() => run(suggest(f))}>Suggest</button>
          {f.begun ? (
            <button type="button" className="cs-amber" disabled={busy || !!draw} onClick={() => (setPicked(null), setNote([]), setTab('fight'), setPlayback({ beats: plan.beats, i: 0 }))}>Strike</button>
          ) : (
            <button type="button" className="cs-amber" disabled={!peopleOn(f).length || !!draw} onClick={() => run(begin(f))}>Start the fight</button>
          )}
        </div>
        {isWide && (
          <>
            <details open><summary>What this version changes</summary><LabRules f={f} /></details>
            <details><summary>Key</summary><LabKey f={f} /></details>
          </>
        )}
      </section>
      {held && (
        <div className="gf-ghost" style={{ left: held.x, top: held.y }} aria-hidden="true">
          {'part' in held.piece ? <Chip id={held.piece.part} size={52} /> : isMachine(held.piece.key) ? <Chip id={f.set.machines[held.piece.key]} size={60} /> : personArt(held.piece.key, 48)}
        </div>
      )}
    </div>
  );
}

const sizeWord = (f: Lab, id: PartId) => (f.set.rules.pool || f.set.rules.recharge || f.set.rules.stamina ? <span className="gf-kind">, {SIZE_WORDS[sizeOf(id)].toLowerCase()}</span> : null);
const firstWords = (f: Lab) => `Drag a person to another hex to move them.${f.set.rules.choose ? ' Tap a piece to hold it back or use it.' : ' Tap a piece to see what it does.'}`;
function cannot(f: Lab, p: Piece, over: Target | null): string {
  if (over === null || over === 'inventory') return f.begun ? 'Drag it to a hex.' : 'Drag it to a hex, or here to take it back.';
  if (f.holes[over.spot]) return 'There is no ground there for now.';
  if (f.begun && 'key' in p) return f.set.rules.moves !== undefined ? `Only ${f.set.rules.moves} people can change hexes in a round.` : f.set.rules.pool ? 'Not enough energy to move.' : 'Not enough stamina to move.';
  if ('part' in p && f.set.rules.stamina) return 'It does not fit in that pack.';
  if ('key' in p && isMachine(p.key) && !(p.key in f.at) && machinesOn(f).length >= LAB.machines) return `${LAB.machines} machines is the most. Take one back first.`;
  return 'It cannot go there.';
}
const natureText = (f: Lab) => ({
  hide: `Thick hide: hits do ${LAB.hide} less.`, breaker: 'Long arms: 2x to machines.', mender: f.set.rules.stages ? '' : 'It mends 1% of its health a round.', restless: f.set.rules.stages ? '' : 'It shakes off 3% of its calm a round.', wide: 'Wide blows reach further.',
})[f.set.giant.nature];
const attackLine = (f: Lab, id: keyof typeof ATTACKS) => {
  const n = ATTACKS[id].takes;
  return { stomp: f.set.rules.turns ? `${n} health in front of its face` : `${n} health down a column`, sweep: f.set.rules.turns ? `${n} health from the half it faces` : `${n} health from the front`, roar: `${n} health from everyone`, lob: `${n} on one hex, ${ATTACKS.lob.around} around it`, scatter: `${n} on the red hexes`, tail: `${n} health right behind it` }[id];
};

/** How far along the giant is: two bars, or its three stages. */
function GiantState({ f, foe }: { f: Lab; foe: Lab['foe'] }) {
  if (!f.set.rules.stages) return <GiantBars foe={{ ...foe, nature: null, weak: null }} />;
  const stages = [
    { name: 'Hide', now: foe.plates, of: STAGES.plates },
    { name: 'Rage', now: foe.rage, of: foe.rageMost },
    { name: 'Heart', now: foe.heart, of: foe.heartMost },
  ];
  return (
    <>
      <div className="gl-stages">
        {stages.map((x, i) => (
          <div key={x.name} className={i + 1 === foe.stage ? 'is-now' : ''}>
            <span><b>{x.name}</b> {i + 1 < foe.stage ? 'done' : i + 1 === foe.stage ? `${x.now}/${x.of}` : ''}</span>
            <HealthBar now={i + 1 < foe.stage ? 0 : x.now} of={x.of} />
          </div>
        ))}
      </div>
      <p>{[`A hit of ${f.set.big} cracks a plate, ${f.set.big * 2} cracks 2.`, `Calm 1x, harm ${STAGES.harmInRage}x, each person it misses ${Math.round(foe.rageMost * STAGES.dodge)}.`, `Each piece adds 0.1x to the next. Heals ${STAGES.heals * 100}% a round.`][foe.stage - 1]}</p>
    </>
  );
}
const Camp = ({ left }: { left: number }) => (
  <div className="gl-camp" role="img" aria-label={`Camp: ${left} of ${LAB.camp} buildings stand`}>
    <b>Camp</b>
    {Array.from({ length: LAB.camp }, (_, i) => <i key={i} className={i < left ? '' : 'is-gone'} />)}
    <span>{left}</span>
  </div>
);
function Outcome({ f, plan }: { f: Lab; plan: Plan }) {
  const { rules } = f.set;
  const tags: string[] = [];
  if (rules.stages && f.foe.stage === 1) tags.push(plan.foe.stage > 1 ? 'Opens the hide' : `Cracks ${f.foe.plates - plan.foe.plates}`);
  if (rules.stages && f.foe.stage === 2 && plan.foe.stage === 3) tags.push('Ends the rage');
  if (rules.tricks && f.begun) tags.push(`Tricks: ${two(plan.trickTimes)}x`);
  if (rules.pool && f.begun && f.energy - plan.energy - moved(f).length * POOL.move >= POOL.allIn) tags.push(`All in: ${POOL.allInTimes}x`);
  if (rules.stages ? plan.foe.stage === 3 && !plan.foe.heart : leftOf(rules, plan.foe) <= 0) return <Tag tone="good">This ends it</Tag>;
  return <>{tags.map((t) => <Tag key={t}>{t}</Tag>)}</>;
}
function Moods({ f, plan }: { f: Lab; plan: Plan }) {
  const next = moodAfter(f, plan);
  const m = MOODS[f.mood];
  return (
    <div className="gl-moods">
      <div>{MOODS.map((x, i) => <span key={x.name} className={`${i === f.mood ? 'is-now' : ''}${f.begun && i === next && next !== f.mood ? ' is-next' : ''}`}>{x.name}</span>)}</div>
      <p><b>{m.name}:</b> harm {m.harm}x, calm {m.calm}x, its attacks {m.blow}x.{f.begun && next !== f.mood && <> Your strike makes it <b>{MOODS[next].name.toLowerCase()}</b>.</>}</p>
    </div>
  );
}
function Tricks({ f, plan, onPick }: { f: Lab; plan: Plan; onPick(t: TrickId): void }) {
  return (
    <div className="gl-tricks" role="group" aria-label="Tricks">
      {(Object.keys(TRICKS) as TrickId[]).map((t) => {
        const known = knownOf(f, t);
        return <button key={t} type="button" title={TRICKS[t].does} aria-pressed={plan.tricks.includes(t)} className={`is-${known}`} onClick={() => onPick(t)}>{TRICKS[t].name} <i>{{ fresh: '+0.3', known: '0', stale: '-0.1' }[known]}</i></button>;
      })}
    </div>
  );
}
const Energy = ({ f, left }: { f: Lab; left: number }) => (
  <div className="gl-energy" role="img" aria-label={`Energy: ${left} of ${f.energy} left`}>
    <b>Energy</b>
    <span>{Array.from({ length: f.energy }, (_, i) => <i key={i} className={i < left ? '' : 'is-spent'} />)}</span>
    <b>{left}/{f.energy}</b>
  </div>
);
/** Which way it looks, and which way it will after this strike. */
function Facing({ f, plan, center, size }: { f: Lab; plan: Plan; center: { x: number; y: number }; size: number }) {
  const next = f.begun ? faceAfter(f, plan) : f.face;
  const wedge = (face: number, cls: string) => {
    const a = (face * Math.PI) / 6;
    const to = (turn: number, r: number) => `${center.x + Math.sin(a + turn) * r},${center.y - Math.cos(a + turn) * r}`;
    return <polygon className={cls} points={`${to(0, size * 1.02)} ${to(0.28, size * 0.72)} ${to(-0.28, size * 0.72)}`} />;
  };
  return (
    <>
      <circle className="gl-ground" cx={center.x} cy={center.y} r={size * 0.82} />
      {next !== f.face && wedge(next, 'gl-face is-next')}
      {wedge(f.face, 'gl-face')}
    </>
  );
}
