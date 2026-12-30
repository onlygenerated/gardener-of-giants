import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { boardBounds, hexCorners, hexDistance, hexToPixel, pixelToHex } from '../../hex/hex';
import { Face } from '../../ui/EconPeople';
import { Glyph } from '../../ui/EconIcons';
import { Tag } from '../../ui/Stats';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { FIGHT, type Beat } from '../run/fight';
import { foeOf, holdOf, isFriends, isMachineKey } from '../run/giant';
import { healthNow, healthOf } from '../run/rules';
import { chord, pluck } from '../run/sound';
import type { PartId } from '../run/parts';
import { Chip, GiantBox, Kind, HowList, KeyList } from './Info';
import { isFront, orderText, type Order } from './board';
import { pieceDef, rangeOf, reaches, type PieceId } from './pieces';
import { useDrag } from './drag';
import './fights.css';
import {
  ATTACKS, addsOf, arrange, begin, boardIn, canGrab, changeText, doBoardStrike, drop, dentsOf, hitsOf, lossesOf, machineHealth, machinesLeft, nameIn, partsAt, partsIn, peopleIn, peopleLeft, placed, placesIn, planOf, stockOf, unitAt, waiting, whyOf,
  type BoardFight, type Piece, type Target,
} from './fight';

// One fight on the rings or the rows, in the full run and in the sandbox. First the player brings people, machines and parts from the inventory onto the board,
// one by one. Then strike after strike. Pieces move by dragging only. A tap just says what a piece does, in the box under
// the board, which also says what a piece in hand would change. All rules are in fight.ts and board.ts.

type Tab = 'people' | 'machines' | 'parts' | 'fight' | 'key' | 'how';
const beatMs = (i: number) => Math.max(70, 330 * 0.93 ** i);
const same = (a: Piece | null, b: Piece) => !!a && JSON.stringify(a) === JSON.stringify(b);
const many = (n: number, one: string, more: string) => n > 0 && `${n} ${n === 1 ? one : more}`;
const names = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);

export function BoardScreen({ f, onChange, onOver, onLeave }: { f: BoardFight; onChange(next: BoardFight): void; onOver(): void; /** Puts the fight off, or steps back from it. Left out where there is no way back. */ onLeave?(): void }) {
  const isWide = useMediaQuery('(min-width: 900px)');
  const [tab, setTab] = useState<Tab>(f.begun ? 'fight' : 'people');
  /** Tapped, to read about it. */
  const [picked, setPicked] = useState<Piece | null>(null);
  /** The last piece put down, and what that changed. */
  const [note, setNote] = useState<{ piece?: Piece; lines: string[] } | null>(null);
  const [sure, setSure] = useState(false);
  const [play, setPlay] = useState<{ beats: Beat[]; i: number } | null>(null);
  const [blow, setBlow] = useState<{ on: number[]; losses: Record<number, number> } | null>(null);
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

  const { s } = f;
  const board = boardIn(f);
  const plan = useMemo(() => planOf(f), [f]);
  const losses = useMemo(() => lossesOf(f, plan.blow), [f, plan]);
  const hits = useMemo(() => hitsOf(f), [f]);
  const hit = useMemo(() => Object.keys(hits).map(Number), [hits]);
  const dents = useMemo(() => dentsOf(f, plan.blow), [f, plan]);
  const places = useMemo(() => placesIn(f), [f]);
  const foe = foeOf(s);
  const busy = !!play || !!blow || !!f.over;

  // The hexes fill the width of a phone. On a wide screen the whole board also has to fit the height.
  const hexes = board.spots.map((x) => x.hex);
  const unit = boardBounds(hexes, 1);
  const across = (room.w - 4) / (unit.maxX - unit.minX);
  const size = Math.max(30, isWide ? Math.min(across, (room.h - 8) / (unit.maxY - unit.minY), 86) : across);
  const b = boardBounds(hexes, size);
  const at = (i: number) => {
    const p = hexToPixel(hexes[i], size);
    return { x: p.x - b.minX + 2, y: p.y - b.minY + 2 };
  };
  const [w, h] = [b.maxX - b.minX + 4, b.maxY - b.minY + 4];

  // ---- moving pieces ----

  const findTarget = (x: number, y: number): Target | null => {
    const inside = (el: HTMLElement | null) => {
      const r = el?.getBoundingClientRect();
      return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    if (inside(mid.current)) {
      const r = boardEl.current!.getBoundingClientRect();
      const p = { x: x - r.left + b.minX - 2, y: y - r.top + b.minY - 2 };
      const over = pixelToHex(p, size);
      const spot = hexes.findIndex((q) => hexDistance(q, over) === 0);
      return spot < 0 ? null : { spot, side: p.x < hexToPixel(hexes[spot], size).x ? 0 : 1 };
    }
    return inside(panel.current) ? 'inventory' : null;
  };
  const put = (piece: Piece, to: Target | null) => {
    const next = to === null || busy ? f : drop(f, piece, to);
    if (next === f) return false;
    setPicked(null);
    setSure(false);
    const moved = 'key' in piece ? piece.key : to !== 'inventory' && to ? unitAt(next, to.spot) : undefined;
    setNote({ piece: 'part' in piece ? { part: piece.part } : piece, lines: [...(to === 'inventory' ? ['Back in the inventory.'] : moved ? whyOf(next, moved) : []), ...changeText(f, next, 'key' in piece ? moved : undefined)] });
    // The next kind of thing to place, once all of one kind is on the board.
    if (!next.begun) {
      const left = { people: Math.min(peopleLeft(next), waiting(next, next.team).length), machines: machinesLeft(next), parts: partsIn(next).most - partsIn(next).held };
      if (tab === 'people' && !left.people) setTab(left.machines ? 'machines' : 'parts');
      if (tab === 'machines' && !left.machines) setTab(left.people ? 'people' : 'parts');
    }
    onChange(next);
    return true;
  };
  const { held, grab, justDragged } = useDrag(findTarget, () => mid.current, (piece, to) => {
    if (!put(piece, to)) setPicked(null);
  });
  const hold = (piece: Piece) => (!busy && canGrab(f, piece) ? grab(piece) : undefined);
  const tap = (piece: Piece) => {
    if (justDragged.current || busy) return;
    setPicked(piece);
  };
  const tapHex = (e: MouseEvent, spot: number, on?: Piece) => {
    e.stopPropagation();
    if (play) return setPlay({ ...play, i: play.beats.length });
    if (justDragged.current || busy) return;
    const there = unitAt(f, spot);
    const piece = on ?? (there ? { key: there } : null);
    setPicked(piece);
    // An empty hex closes the box.
    if (!piece) setNote(null);
    if (piece && f.begun) setTab('fight');
  };
  /** The piece the player is thinking about, and the board as it would be with it there. */
  const active = held?.piece ?? picked;
  const over = held?.over ?? null;
  const overKey = JSON.stringify(over);
  const landed = useMemo(() => (held && over !== null ? drop(f, held.piece, over) : f), [f, held?.piece, overKey]); // eslint-disable-line
  const lands = landed !== f;

  // ---- the strike ----

  const strikeBack = () => {
    const next = doBoardStrike(f);
    setPlay(null);
    if (next.over?.won) chord(12);
    else {
      chord(plan.harm + plan.calm > 200 ? 2 : 0.5);
      setBlow({ on: hit, losses: Object.fromEntries(Object.entries({ ...losses, ...dents }).filter(([, n]) => n).map(([id, n]) => [f.at[id], n])) });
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
  const ended = useRef(onOver);
  ended.current = onOver;
  const isOver = !!f.over;
  useEffect(() => {
    if (!blow && !isOver) return;
    const id = window.setTimeout(() => (setBlow(null), isOver && ended.current()), 1500);
    return () => window.clearTimeout(id);
  }, [blow, isOver]);
  const now = play && play.i > 0 ? play.beats[play.i - 1] : null;
  const shown = now ? { health: Math.max(0, foe.health - Math.min(now.harmed, FIGHT.most * foe.most)), calm: foe.calm + Math.min(now.calmed, FIGHT.most * foe.need) } : foe;

  // ---- words about a piece ----

  const partLine = (id: PieceId, quiet = false) => (
    <div className="gf-does" key={id}>
      <Chip id={id} size={32} />
      <span>
        <b>{pieceDef(id).name}</b> <Kind id={id} quiet={quiet} />
        <br />
        {pieceDef(id).does}.
      </span>
    </div>
  );
  const about = (piece: Piece, lines: string[]): ReactNode => {
    const more = lines.length > 0 && <p className="gf-change">{lines.join(' ')}</p>;
    if ('part' in piece) return <>{partLine(piece.part)}{more}</>;
    const { key } = piece;
    if (isMachineKey(key)) return <>{partLine(partsAt(f, key)[0]!, key in f.at && !reaches(partsAt(f, key)[0], board.spots[f.at[key]].depth))}{more}</>;
    const who = s.people.find((x) => x.id === key);
    if (!who) return null;
    const friends = f.team.filter((k) => k !== key && s.people.some((x) => x.id === k) && isFriends(s, key, k)).map((k) => nameIn(f, k));
    const quiet = (id: PieceId) => key in f.at && !reaches(id, board.spots[f.at[key]].depth);
    if (f.begun) return <>{holdOf(s, key).map((id, i) => id && <div key={i}>{partLine(id, quiet(id))}</div>)}<p className="gf-change">{who.name}: {lines.join(' ')}</p></>;
    return (
      <>
        <p>
          <b>{who.name}</b>: {healthNow(s, who)} of {healthOf(s, who)} health. {friends.length > 0 ? `Friend of ${names(friends)}: ${FIGHT.friend}x side by side.` : ''} {!holdOf(s, key).some(Boolean) && 'Carries 2 parts.'}
        </p>
        {more}
      </>
    );
  };
  const adds = useMemo(() => addsOf(f, plan), [f, plan]);
  /** Why someone or something from the inventory has no room any more. */
  const full = (key: string) => (f.begun || key in f.at ? '' : isMachineKey(key) ? (machinesLeft(f) ? '' : `You have placed ${f.room} machines, which is the most. Take one back first.`) : peopleLeft(f) ? '' : `You have placed ${f.most} people, which is the most. Take one back first.`);
  let info: ReactNode = null;
  if (held) info = about(held.piece, lands ? changeText(f, landed, 'key' in held.piece ? held.piece.key : undefined) : [over === 'inventory' || over === null ? 'Drag it to a hex.' : ('key' in held.piece && full(held.piece.key)) || 'It cannot go there.']);
  else if (picked) {
    const mine = 'key' in picked && picked.key in f.at ? adds[picked.key] : null;
    info = about(picked, [...('key' in picked ? whyOf(f, picked.key) : []), ...(mine && (mine.harm || mine.calm) ? [`Adds ${mine.harm} harm, ${mine.calm} calm.`] : []), ...(canGrab(f, picked) ? ['part' in picked ? 'Drag it to a person.' : full(picked.key) || 'Drag it to a hex.'] : [])]);
  } else if (note) info = note.piece ? about(note.piece, note.lines) : <p className="gf-change">{note.lines.join(' ')}</p>;

  const out = { people: waiting(f, f.team), machines: waiting(f, f.machines), parts: stockOf(f) };
  const hands = partsIn(f);
  const partsLeft = f.begun ? 0 : Math.max(0, hands.most - hands.held);
  const peopleOut = Math.min(peopleLeft(f), out.people.length);
  const isLeft = peopleOut + machinesLeft(f) + partsLeft;
  const tip = { people: `${f.team.length > f.most ? `Choose up to ${f.most}. ` : ''}Drag a person onto the board. The green hexes are the front. Some pieces only work there, and sweeps land there.`, machines: `Choose up to ${f.room} and drag them onto the board. They cannot move once the fight starts. ▲ works in front only.`, parts: peopleIn(f).length ? 'Drag a part to a person. Each carries 2.' : 'Put a person on the board first. Then drag parts to them.' };
  const falls = Object.entries(losses).filter(([id, n]) => n >= healthNow(s, s.people.find((x) => x.id === id)!)).map(([id]) => nameIn(f, id));
  const hurt = Object.entries(losses).filter(([, n]) => n);
  const dented = Object.entries(dents).filter(([, n]) => n);
  const breaks = dented.filter(([key, n]) => n >= machineHealth(f, key)).map(([key]) => nameIn(f, key));

  const token = (piece: Piece, art: ReactNode, name: string, sub: string) => (
    <button key={JSON.stringify(piece)} type="button" className={`gf-token${same(active, piece) ? ' is-active' : ''}`} aria-pressed={same(picked, piece)} onPointerDown={hold(piece)} onClick={() => tap(piece)}>
      {art}
      <b>{name}</b>
      <small>{sub}</small>
    </button>
  );
  const personArt = (key: string, px: number) => <Face who={s.people.find((x) => x.id === key)} size={px} />;
  const tray =
    tab === 'people' ? out.people.map((k) => token({ key: k }, personArt(k, 40), nameIn(f, k), `${healthNow(s, s.people.find((x) => x.id === k)!)} health`))
    : tab === 'machines' ? out.machines.map((k) => token({ key: k }, <Chip id={partsAt(f, k)[0]!} size={44} />, nameIn(f, k), rangeOf(partsAt(f, k)[0]!)))
    : tab === 'parts' ? out.parts.map(({ id, n }) => token({ part: id }, <Chip id={id} size={44}>{n > 1 && <i className="gf-count">{n}</i>}</Chip>, pieceDef(id).name, rangeOf(id)))
    : null;

  const fightWords = info ?? (f.said ? <p><b>{f.said}</b></p> : <p>Drag a person to another hex to move them. Tap one to see what they carry.</p>);
  const everyone = peopleIn(f).length;
  const said = [
    ...Object.entries(groups(hurt, f)).map(([n, who]) => `${who.length > 2 && who.length === everyone ? 'everyone' : names(who)} ${who.length > 1 && who.length < Math.max(3, everyone) ? 'lose' : 'loses'} ${n}`),
    ...Object.entries(groups(dented, f)).map(([n, which]) => `${names(which)} ${which.length > 1 ? 'lose' : 'loses'} ${n}`),
  ];
  const outlook = (
    <div className="gf-plan">
      <p>
        Your strike: <b>{plan.harm}</b> harm, <b>{plan.calm}</b> calm {plan.over && <Tag>Its limit a strike</Tag>}
      </p>
      <p>
        Then the {ATTACKS[f.next.id].name.toLowerCase()}: {said.length ? <span className="is-bad">{said.join('; ')} health</span> : 'hits nothing'} {falls.length > 0 && <Tag tone="bad">{names(falls)} will fall</Tag>} {breaks.length > 0 && <Tag tone="bad">{names(breaks)} will break</Tag>} {plan.blow < 1 && <Tag>Veil: {plan.blow}x</Tag>}
      </p>
    </div>
  );
  const tabs: [Tab, string][] = [
    ...(f.begun ? ([['fight', 'Fight']] as [Tab, string][]) : ([['people', `People ${peopleIn(f).length}/${f.most}`], ['machines', `Machines ${placed(f)}/${Math.min(f.room, f.machines.length)}`], ['parts', `Parts ${hands.held}/${hands.most}`]] as [Tab, string][])),
    ...(isWide ? [] : ([['key', 'Key'], ['how', 'Rules']] as [Tab, string][])),
  ];

  const pieceArt = (piece: Piece) => ('part' in piece ? <Chip id={piece.part} size={52} /> : isMachineKey(piece.key) ? <Chip id={partsAt(f, piece.key)[0]!} size={60} /> : personArt(piece.key, 48));
  const start = () => {
    if (isLeft && !sure) return setSure(true);
    setPicked(null);
    setNote(null);
    setTab('fight');
    onChange(begin(f));
  };

  const setOrder = (change: Partial<Order>) => {
    const next = { ...f, order: { ...f.order, ...change } };
    const words = orderText(next.order);
    setPicked(null);
    setNote({ lines: [`${words[0].toUpperCase()}${words.slice(1)}.`, ...changeText(f, next)] });
    if (f.begun) setTab('fight');
    onChange(next);
  };
  const toggle = (id: keyof Order, show: string[], says: string[]) => (
    <div className="cs-seg">
      {[false, true].map((on, i) => (
        <button key={i} type="button" disabled={busy} aria-pressed={f.order[id] === on} aria-label={says[i]} title={says[i]} onClick={() => f.order[id] !== on && setOrder({ [id]: on })}>
          {show[i]}
        </button>
      ))}
    </div>
  );

  return (
    <div className="gf-fight">
      <GiantBox
        f={f} shown={shown} blow={!!blow} hit={!!now?.harm}
        total={now ? <p className="gf-sum"><b>{now.harmed}</b> harm <b>{now.calmed}</b> calm {now.times > 1.01 && <>all at <b>{Math.round(now.times * 100) / 100}x</b></>}</p> : blow ? <p className="gf-next"><b>{ATTACKS[f.last!].name}!</b></p> : undefined}
      />
      <div className="gf-order" role="group" aria-label="The order hexes go off in">
        <b>Order</b>
        {toggle('byRow', ['Columns', 'Rows'], ['Column by column', 'Row by row'])}
        {toggle('fromRight', ['→', '←'], ['Left to right', 'Right to left'])}
        {toggle('fromBottom', ['↓', '↑'], ['Top to bottom', 'Bottom to top'])}
      </div>
      <div ref={mid} className="gf-mid" onClick={() => (play ? setPlay({ ...play, i: play.beats.length }) : !justDragged.current && setPicked(null))}>
        <div ref={boardEl} className="gf-board" style={{ width: w, height: h }}>
          <svg width={w} height={h} aria-hidden="true">
            {[false, true].map((top) =>
              hexes.map((_, i) => {
                const here = unitAt(f, i);
                const isLit = !!now && now.block >= 0 && here === plan.units[now.block];
                const marked = blow ? blow.on.includes(i) : !busy && hit.includes(i) && (f.next.id !== 'roar' || !!here);
                const isOver = !!held && over !== 'inventory' && over?.spot === i;
                const state = [isLit && 'is-lit', !!active && 'key' in active && !!here && active.key === here && 'is-picked', marked && (blow ? 'is-struck' : 'is-hit'), isOver && (lands ? 'is-over' : 'is-no')].filter(Boolean);
                // Marked outlines go on top, so their neighbors do not cover them.
                if (top && !state.length) return null;
                return <polygon key={i} points={hexCorners(at(i), size - 1.5).map((p) => `${p.x},${p.y}`).join(' ')} className={`gf-hex${isFront(board, i) ? ' is-front' : ''} ${state.join(' ')}`} />;
              }),
            )}
          </svg>
          {hexes.map((_, i) => {
            const p = at(i);
            const key = unitAt(f, i);
            const n = key ? plan.units.indexOf(key) : -1;
            const style = { left: p.x - size, top: p.y - size * 0.866, width: size * 2, height: size * 1.732 };
            const loss = key && !busy ? (losses[key] ?? dents[key] ?? 0) : 0;
            const human = key && !isMachineKey(key) ? s.people.find((x) => x.id === key) : undefined;
            const health = human ? healthNow(s, human) : key ? machineHealth(f, key) : 0;
            const isLit = !!now && now.block === n && n >= 0;
            const piece = key ? { key } : null;
            const quiet = !!human && partsAt(f, key!).some((id, slot) => id && !plan.slots.some((x) => x.block === n && x.slot === slot));
            const isBack = !!key && !human && !reaches(partsAt(f, key)[0], board.spots[i].depth);
            const setMark = (slot: number) => plan.slots.some((x) => x.block === n && x.slot === slot && x.set) && <i className="gf-x">{FIGHT.setTimes}x</i>;
            return (
              <div key={i}>
                <button
                  type="button"
                  className="gf-tap"
                  style={{ ...style, touchAction: piece && !busy && canGrab(f, piece) ? 'none' : undefined }}
                  aria-pressed={!!piece && same(picked, piece)}
                  aria-label={`Hex ${places[i] + 1}${isFront(board, i) ? ', front' : ''}: ${key ? nameIn(f, key) : 'empty'}${human ? '' : key ? ', machine' : ''}${key ? `, ${health} health${loss ? `, will lose ${loss}` : ''}` : ''}`}
                  onPointerDown={piece ? hold(piece) : undefined}
                  onClick={(e) => tapHex(e, i)}
                />
                <div className={`gf-unit${key ? '' : ' is-empty'}${held && 'key' in held.piece && held.piece.key === key ? ' is-held' : ''}`} style={style}>
                  {!key && <span className="gf-n">{places[i] + 1}{!busy && f.next.id !== 'roar' && hits[i] > 0 && <b className="gf-loss">-{Math.round(hits[i])}</b>}</span>}
                  {human && (
                    <>
                      <span className="gf-who">
                        <Face who={human} size={Math.round(size * 0.38)} />
                        <Glyph id="heart" size={12} className="is-bad" />
                        <b>{health}</b>
                        {loss > 0 && <b className="gf-loss">-{loss}</b>}
                      </span>
                      <span className="gf-hands">
                        {partsAt(f, key!).map((id, slot) => {
                          const px = Math.round(size * 0.7);
                          const part: Piece | null = id && { part: id as PartId, from: { who: key!, slot } };
                          const isQuiet = !!id && !plan.slots.some((x) => x.block === n && x.slot === slot);
                          return (
                            <button
                              key={slot} type="button" tabIndex={part && !f.begun ? 0 : -1}
                              className={`gf-hand${isQuiet ? ' is-quiet' : ''}${isLit && now!.slot === slot ? ' is-lit' : ''}${part && same(active, part) ? ' is-active' : ''}`}
                              style={{ width: px, height: px, pointerEvents: !f.begun && part ? 'auto' : 'none' }}
                              aria-label={id ? `${human.name}'s ${pieceDef(id).name}, ${rangeOf(id)}` : 'Empty hand'}
                              onPointerDown={part ? hold(part) : undefined}
                              onClick={(e) => tapHex(e, i, part ?? undefined)}
                            >
                              {id ? <Chip id={id} size={px}>{setMark(slot)}</Chip> : <span className="gf-hole" />}
                            </button>
                          );
                        })}
                      </span>
                      <span className="gf-name">{!quiet && <i>{places[i] + 1}</i>} {quiet ? <b className="is-bad">Too far</b> : human.name}</span>
                    </>
                  )}
                  {key && !human && (
                    <>
                      <span className="gf-who">
                        <Glyph id="heart" size={12} className="is-bad" />
                        <b>{health}</b>
                        {loss > 0 && <b className="gf-loss">-{loss}</b>}
                      </span>
                      <span className={`gf-hand${isBack ? ' is-quiet' : ''}${isLit ? ' is-lit' : ''}`}>
                        <Chip id={partsAt(f, key)[0]!} size={Math.round(size * 0.8)}>{setMark(0)}</Chip>
                      </span>
                      <span className="gf-name">{!isBack && !(loss >= health) && <i>{places[i] + 1}</i>} {loss >= health ? <b className="is-bad">Will break</b> : isBack ? <b className="is-bad">Too far</b> : partsAt(f, key)[0] === 'thrower' ? 'Thrower' : nameIn(f, key)}</span>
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
                    <span className="run-pop">
                      <b className="is-harm">-{blow.losses[i]}</b>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <section ref={panel} className={`gf-panel${held && !f.begun ? (over === 'inventory' ? ' is-over' : ' is-open') : ''}`} aria-label={f.begun ? 'The fight' : 'Inventory'}>
        <div className="gf-tabs" role="tablist">
          {tabs.map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => (setTab(id), setPicked(null), setNote(null))}>
              {name}
            </button>
          ))}
        </div>
        <div className={`gf-page${f.begun ? ' is-fight' : ''}`}>
          {tab === 'key' && !isWide ? <KeyList f={f} />
          : tab === 'how' && !isWide ? <HowList f={f} />
          : f.begun ? fightWords
          : (
            <>
              <div className="gf-tray">{tray?.length ? tray : <p>{tab === 'people' ? 'Everyone is on the board.' : tab === 'machines' ? (f.machines.length ? 'Every machine is on the board.' : 'No machine stands here.') : hands.most ? 'Every part is in someone\'s hand.' : 'Camp has no parts.'}{' '}{(tab === 'people' || (tab === 'machines' ? f.machines.length : hands.most) > 0) && 'Drag one here to take it back.'}</p>}</div>
              <div className="gf-info" aria-live="polite">{info ?? <>{(tray?.length ?? 0) > 0 && <p>{tip[tab as keyof typeof tip]}</p>}{peopleIn(f).length > 0 && outlook}</>}</div>
            </>
          )}
        </div>
        {f.begun && outlook}
        {!f.begun && sure && isLeft > 0 && <p className="gf-warn is-bad">Still in the inventory: {[many(peopleOut, 'person', 'people'), many(machinesLeft(f), 'machine', 'machines'), many(partsLeft, 'part', 'parts')].filter(Boolean).join(', ')}. They cannot join later.</p>}
        <div className="cs-buttons">
          {onLeave && (
            <button type="button" disabled={busy} onClick={onLeave}>
              {f.begun ? 'Step back' : 'Not now'}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => (setPicked(null), setNote(null), setSure(false), onChange(arrange(f)))}>
            Suggest
          </button>
          {f.begun ? (
            <button type="button" className="cs-amber" disabled={busy || !peopleIn(f).length} onClick={() => (setPicked(null), setNote(null), setTab('fight'), setPlay({ beats: plan.beats, i: 0 }))}>
              Strike
            </button>
          ) : (
            <button type="button" className="cs-amber" disabled={!peopleIn(f).length} onClick={start}>
              {sure && isLeft ? 'Start anyway' : 'Start the fight'}
            </button>
          )}
        </div>
        {isWide && (
          <>
            <details open>
              <summary>Key</summary>
              <KeyList f={f} />
            </details>
            <details open>
              <summary>How the fight works</summary>
              <HowList f={f} />
            </details>
          </>
        )}
      </section>
      {held && (
        <div className="gf-ghost" style={{ left: held.x, top: held.y }} aria-hidden="true">
          {pieceArt(held.piece)}
        </div>
      )}
    </div>
  );
}

/** Names by how much they lose. */
function groups(hurt: [string, number][], f: BoardFight): Record<number, string[]> {
  const out: Record<number, string[]> = {};
  for (const [id, n] of hurt) (out[n] ??= []).push(nameIn(f, id));
  return out;
}
