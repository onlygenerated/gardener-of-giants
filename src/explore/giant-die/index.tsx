import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useKept } from '../../notes/scene';
import { Face } from '../../ui/EconPeople';
import { Notes, NotesMenu } from '../../ui/Notes';
import type { Piece, Target } from '../giant-fights/fight';
import { useDrag } from '../giant-fights/drag';
import { Mark } from '../run/Mark';
import { chord, pluck } from '../run/sound';
import '../giant-fights/fights.css';
import { GiantTop, SignIcon } from './art';
import { D, ITEMS, MOMENTS, SIDES, SIGNS, doStrike, itemOf, newFight, planOf, put, ready, rollOf, waiting, type Beat, type Fight, type ItemId, type Thing } from './rules';
import './die.css';

// One fight on one phone screen. Drag people and items to the six sides, strike, and see what the giant does next. A tap only
// says what something is. All rules are in rules.ts.

const SQUAD = [
  { name: 'Ana', color: '#d9b48a' },
  { name: 'Bo', color: '#a9bd8c' },
  { name: 'Cy', color: '#9db7b4' },
  { name: 'Dot', color: '#d6a5a0' },
  { name: 'Eli', color: '#c3aed6' },
];
const START = Number(new URLSearchParams(window.location.search).get('seed')) || 1 + Math.floor(Math.random() * 9999);
const BEAT_MS = 420;
const FEET_MS = 950;
const names = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
const turns = (n: number) => (n === 1 ? '1 turn' : `${n} turns`);
const pullText = (n: number) => `${Math.abs(n)} ${n < 0 ? 'harm' : 'soothing'}`;
const sizeText = (id: ItemId) => `${itemOf(id).rest === 2 ? 'Big' : 'Small'}: rests ${turns(itemOf(id).rest)}.`;

type Tapped = { item: ItemId } | { side: number } | { who: number };
/** The dragging code is the giant fights', which knows people and machines by a key and parts by their id. */
const pieceOf = (t: Thing): Piece => ('who' in t ? { key: String(t.who) } : { part: t.item });
const thingOf = (p: Piece): Thing => ('part' in p ? { item: p.part as ItemId } : { who: Number(p.key) });

const Chip = ({ id, size }: { id: ItemId; size: number }) => (
  <span className={`gd-chip is-${itemOf(id).kind}${itemOf(id).rest === 2 ? ' is-big' : ''}`} style={{ width: size, height: size }}>
    <Mark id={id} size={Math.round(size * 0.84)} />
    {itemOf(id).silk && <i className="gd-silk"><SignIcon id="reins" size={Math.round(size * 0.36)} /></i>}
  </span>
);

/** One bar: harm fills it to the left, soothing to the right. The striped part is what a strike now would change. */
function Bar({ bar, next }: { bar: number; next: number }) {
  const at = (n: number) => 50 + (n / D.bar) * 50;
  const part = (a: number, b: number): CSSProperties => ({ left: `${at(Math.min(a, b))}%`, width: `${at(Math.max(a, b)) - at(Math.min(a, b))}%` });
  return (
    <div className="gd-bar" role="img" aria-label={`${bar === 0 ? 'The bar is in the middle' : `${pullText(bar)} of ${D.bar}`}. After this strike: ${pullText(next)}`}>
      <i className={bar < 0 ? 'is-harm' : 'is-calm'} style={part(0, bar)} />
      <i className={`gd-next ${next < bar ? 'is-harm' : 'is-calm'}`} style={part(bar, next)} />
      <i className="gd-mid" />
      <i className="gd-now" style={{ left: `${at(bar)}%` }} />
    </div>
  );
}
const House = ({ gone, falling }: { gone: boolean; falling: boolean }) => (
  <svg width="13" height="14" viewBox="0 0 13 14" className={`gd-house${gone ? ' is-gone' : ''}${falling ? ' is-falling' : ''}`}>
    <path d="M1 7 6.500 1.500 12 7H10.500v5.500h-8V7z" />
  </svg>
);

export default function GiantDie() {
  return (
    <Notes onStartOver={() => {}}>
      <Screen />
    </Notes>
  );
}

function Screen() {
  const [f, setF] = useKept<Fight>('giantDie.fight', () => newFight(START));
  /** The fight before each change this turn. */
  const [past, setPast] = useKept<Fight[]>('giantDie.past', []);
  const [tapped, setTapped] = useState<Tapped | null>(null);
  const [said, setSaid] = useState('');
  const [play, setPlay] = useState<{ beats: Beat[]; i: number; feet: boolean } | null>(null);
  const [menu, setMenu] = useState(false);
  const mid = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(52);
  useEffect(() => {
    const el = mid.current!;
    // The squad's column stands beside the ring.
    const see = () => setSize(Math.min((el.clientWidth - 62) / 5, (el.clientHeight - 6) / 5.2, 92));
    see();
    const watch = new ResizeObserver(see);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // Nothing scrolls here. Without this, a quick drag counts as a flick, and the browser swallows the next tap to stop it.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current!;
    const still = (e: TouchEvent) => e.cancelable && !(e.target as Element).closest?.('.gd-sheet') && e.preventDefault();
    el.addEventListener('touchmove', still, { passive: false });
    return () => el.removeEventListener('touchmove', still);
  }, []);

  const roll = useMemo(() => rollOf(f.seed, f.turn), [f.seed, f.turn]);
  const plan = useMemo(() => planOf(f), [f]);
  const busy = !!play || !!f.over;
  const [w, h] = [size * 5, size * 5.2];
  /** The middle of each side, clockwise from the head at the top. */
  const at = (i: number) => {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    return { x: w / 2 + Math.cos(a) * size * 1.732, y: h / 2 + Math.sin(a) * size * 1.732 };
  };
  const corners = (x: number, y: number, r: number) => Array.from({ length: 6 }, (_, k) => `${x + r * Math.cos((k * Math.PI) / 3)},${y + r * Math.sin((k * Math.PI) / 3)}`).join(' ');

  const change = (next: Fight, undo = true) => {
    if (undo) setPast([...past, f]);
    setF(next);
  };
  const find = (x: number, y: number): Target | null => {
    const r = ring.current!.getBoundingClientRect();
    const near = Array.from({ length: SIDES }, (_, i) => ({ i, d: Math.hypot(at(i).x - (x - r.left), at(i).y - (y - r.top)) })).sort((a, b) => a.d - b.d)[0];
    if (near.d < size * 1.05) return { spot: near.i, side: 0 };
    const off = Math.hypot(x - r.left - w / 2, y - r.top - h / 2);
    return off > size * 2.5 ? 'inventory' : null;
  };
  const { held, grab, justDragged } = useDrag(find, () => null, (piece, to) => {
    if (busy || !to) return;
    const thing = thingOf(piece);
    const next = put(f, thing, to === 'inventory' ? null : to.spot);
    if (next === f) return setSaid(to !== 'inventory' && 'item' in thing && !f.at[to.spot] ? 'Everyone has an item. Take one back first.' : '');
    setSaid('');
    setTapped('item' in thing ? thing : to === 'inventory' ? null : { side: to.spot });
    change(next);
  });
  const hold = (t: Thing) => (busy ? undefined : grab(pieceOf(t)));
  const tap = (t: Tapped) => {
    if (justDragged.current || busy) return;
    setSaid('');
    setTapped(t);
  };

  // ---- the strike ----

  const strike = () => {
    setTapped(null);
    setSaid('');
    setPlay({ beats: plan.strike.beats, i: 0, feet: false });
  };
  const finish = () => {
    const next = doStrike(f);
    setPlay(null);
    setPast([]);
    if (next.over && next.over !== 'lost') chord(12);
    setSaid(next.over || !plan.hit.length ? '' : `${names(plan.hit.map((x) => SQUAD[x].name))} got hit, and ${plan.hit.length > 1 ? 'miss' : 'misses'} ${turns(D.hurt)}.`);
    setF(next);
  };
  const done = useRef(finish);
  done.current = finish;
  useEffect(() => {
    if (!play) return;
    const { beats, i, feet } = play;
    const id = window.setTimeout(() => {
      if (feet) return done.current();
      if (i < beats.length) {
        pluck(1 + Math.abs(beats.slice(0, i + 1).reduce((n, b) => n + b.pull, 0)) * 20);
        return setPlay({ ...play, i: i + 1 });
      }
      if (plan.over) return done.current();
      chord(0.5);
      setPlay({ ...play, feet: true });
    }, feet ? FEET_MS : i ? BEAT_MS : 80);
    return () => window.clearTimeout(id);
  }, [play, plan.over]);
  const now = play && play.i > 0 && !play.feet ? play.beats[play.i - 1] : null;
  const soFar = play ? play.beats.slice(0, play.i).reduce((n, b) => n + b.pull, 0) : 0;
  const bar = Math.max(-D.bar, Math.min(D.bar, f.bar + soFar));

  const start = (seed: number) => {
    setF(newFight(seed));
    setPast([]);
    setTapped(null);
    setSaid('');
    setPlay(null);
    setMenu(false);
  };

  // ---- words ----

  /** An item in one line, and what it does from where it lies. */
  const itemWords = (id: ItemId): ReactNode => {
    const it = itemOf(id);
    const beat = plan.strike.beats.find((b) => b.id === id);
    const why = beat && [beat.sign !== 1 && `${SIGNS[roll.signs[beat.side]].name} ${beat.sign}x`, beat.lens !== 1 && `Lens ${beat.lens}x`].filter(Boolean);
    return (
      <>
        <b>{it.name}</b> {it.does}. {beat?.pull ? <b>Here: {pullText(beat.pull)}{why!.length > 0 && ` (${why!.join(', ')})`}.</b> : beat && it.kind === 'follow' ? <b>Here: nothing to follow.</b> : sizeText(id)}
      </>
    );
  };
  const sideWords = (i: number) => <><b>{SIGNS[roll.signs[i]].name}</b> {SIGNS[roll.signs[i]].does}.</>;
  const active = held && thingOf(held.piece);
  const over = held?.over ?? null;
  let info: ReactNode;
  if (play) info = play.feet ? <b>{plan.hit.length ? `Feet hit ${names(plan.hit.map((x) => SQUAD[x].name))}.` : 'Feet come down.'} A building falls.</b> : now ? <><b>{itemOf(now.id).name}</b> {now.pull ? pullText(now.pull) : now.as ? `does what the ${itemOf(now.as).name.toLowerCase()} did` : itemOf(now.id).does.toLowerCase()}</> : 'Strike!';
  else if (held && over && over !== 'inventory') info = sideWords(over.spot);
  else if (active && 'item' in active) info = itemWords(active.item);
  else if (said) info = said;
  else if (tapped && 'item' in tapped) info = itemWords(tapped.item);
  else if (tapped && 'side' in tapped) info = sideWords(tapped.side);
  else if (tapped && 'who' in tapped) info = <><b>{SQUAD[tapped.who].name}</b> {f.hurt[tapped.who] ? `is back ${f.hurt[tapped.who] === 1 ? 'next turn' : `in ${turns(f.hurt[tapped.who])}`}.` : 'carries one item.'}</>;
  else info = f.turn || past.length ? 'Tap a sign or an item to read what it does.' : 'Drag items to the giant. Someone goes with each one.';

  const change1 = plan.strike.pull;
  const reads = play ? `${pullText(bar)} of ${D.bar}` : plan.over && !f.over ? 'This strike wins' : change1 ? `This strike: ${pullText(change1)}` : bar ? `${pullText(bar)} of ${D.bar}` : 'In the middle';
  const isOn = (t: Tapped) => !busy && JSON.stringify(tapped) === JSON.stringify(t);
  const isHeld = (t: Thing) => !!active && JSON.stringify(active) === JSON.stringify(t);

  const chip = (id: ItemId, px: number, label = false) => (
    <button key={id} type="button" className={`gd-item${isOn({ item: id }) ? ' is-on' : ''}${isHeld({ item: id }) ? ' is-held' : ''}`} aria-label={itemOf(id).name} onPointerDown={f.rest[id] ? undefined : hold({ item: id })} onClick={(e) => (e.stopPropagation(), tap({ item: id }))}>
      <Chip id={id} size={px} />
      {label && <small>{itemOf(id).name}</small>}
    </button>
  );
  const shelf = (n: number, title: string) => (
    <div className="gd-shelf" role="group" aria-label={title}>
      <h3>{title}</h3>
      <div>
        {f.hurt.map((x, who) => x === n && <button key={who} type="button" className="gd-item" aria-label={`${SQUAD[who].name}, hurt`} onClick={() => tap({ who })}><Face who={SQUAD[who]} size={28} /></button>)}
        {ITEMS.filter((x) => f.rest[x.id] === n).map((x) => chip(x.id, 28))}
      </div>
    </div>
  );
  const last = f.buildings - 1;

  return (
    <div ref={root} className="economy-root gd">
      <header className="gd-head">
        <h1>{f.over ? { down: 'It is down', control: 'It is yours', lost: 'The camp is gone' }[f.over] : MOMENTS[roll.id].name}</h1>
        <span className="gd-camp" role="img" aria-label={`Camp: ${f.buildings} of ${D.buildings} buildings`}>
          <b>Camp</b>
          {Array.from({ length: D.buildings }, (_, i) => <House key={i} gone={i >= f.buildings} falling={!!play?.feet && i === last} />)}
        </span>
        <button type="button" className="gd-menu" aria-expanded={menu} onClick={() => setMenu(true)}>Menu</button>
      </header>
      <section className="gd-pull">
        <div><b>Bring down</b><span>{reads}</span><b>Take control</b></div>
        <Bar bar={bar} next={play || f.over ? bar : plan.bar} />
      </section>
      <div ref={mid} className="gd-stage" onClick={() => play && done.current()}>
        <div className="gd-squad" role="group" aria-label="Squad">
          {SQUAD.map((p, who) => waiting(f).includes(who) && (
            <button key={who} type="button" className={`gd-item${isHeld({ who }) ? ' is-held' : ''}`} onPointerDown={hold({ who })} onClick={() => tap({ who })}>
              <Face who={p} size={34} />
              <small>{p.name}</small>
            </button>
          ))}
        </div>
        <div ref={ring} className="gd-ring" style={{ width: w, height: h, left: `max(58px, 50% - ${w / 2}px)` }}>
          <svg width={w} height={h} aria-hidden="true">
            {roll.signs.map((sign, i) => (
              <polygon
                key={i} points={corners(at(i).x, at(i).y, size - 2)}
                className={`gd-hex is-${sign}${now?.side === i ? ' is-lit' : ''}${play?.feet && sign === 'foot' ? ' is-stomp' : ''}${!!held && over !== 'inventory' && over?.spot === i ? ' is-over' : ''}${isOn({ side: i }) ? ' is-on' : ''}`}
              />
            ))}
            {/* The order: an arrow over each edge between two sides, but not back to the head. */}
            {[0, 1, 2, 3, 4].map((i) => {
              const [a, b] = [at(i), at(i + 1)];
              return <path key={i} className="gd-arrow" d="M-6-6 8 0-6 6-3 0z" transform={`translate(${w / 2 + ((a.x + b.x) / 2 - w / 2) * 1.3} ${h / 2 + ((a.y + b.y) / 2 - h / 2) * 1.3}) rotate(${(Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI})`} />;
            })}
          </svg>
          <div className={`gd-giant is-${roll.id}${play?.feet ? ' is-feet' : ''}${now?.pull ? ' is-touched' : ''}${f.over ? ` is-${f.over}` : ''}`} key={`giant ${f.turn}`}>
            <GiantTop size={size * 2.1} moment={roll.id} />
          </div>
          {roll.signs.map((sign, i) => {
            const spot = f.at[i];
            const p = at(i);
            const struck = !!play?.feet && !!spot && plan.hit.includes(spot.who);
            return (
              <div key={`${f.seed} ${f.turn} ${i}`} className="gd-side" style={{ left: p.x - size, top: p.y - size * 0.866, width: size * 2, height: size * 1.732, '--i': i } as CSSProperties}>
                <button type="button" className="gd-tap" aria-label={`Side ${i + 1}: ${SIGNS[sign].name}${spot ? `, ${SQUAD[spot.who].name}${spot.item ? ` with the ${itemOf(spot.item).name.toLowerCase()}` : ''}` : ''}`} onClick={() => tap({ side: i })} />
                {sign !== 'none' && (
                  <span className={`gd-sign${spot ? ' is-small' : ''}`}>
                    <SignIcon id={sign} size={size * (spot ? 0.36 : 0.72)} />
                    <b>{SIGNS[sign].name}</b>
                  </span>
                )}
                {spot && (
                  <span className={`gd-who${struck ? ' is-struck' : ''}${plan.hit.includes(spot.who) ? ' is-risk' : ''}`}>
                    <button type="button" className={`gd-item${isHeld({ who: spot.who }) ? ' is-held' : ''}`} aria-label={SQUAD[spot.who].name} onPointerDown={hold({ who: spot.who })} onClick={() => tap({ side: i })}>
                      <Face who={SQUAD[spot.who]} size={Math.round(size * 0.6)} />
                    </button>
                    {spot.item && chip(spot.item, Math.round(size * 0.78))}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {f.over && (
          <div className="gd-end" role="dialog" aria-label="The end">
            <h2>{{ down: 'You brought it down', control: 'You took control', lost: 'It walked over the camp' }[f.over]}</h2>
            <dl>
              <dt>Turns</dt><dd>{f.turn}</dd>
              <dt>Buildings left</dt><dd>{f.buildings}</dd>
              <dt>{f.bar < 0 ? 'Harm' : 'Soothing'}</dt><dd>{Math.abs(f.bar)} of {D.bar}</dd>
            </dl>
            <button type="button" onClick={() => start(f.seed + 1)}>New giant</button>
            <button type="button" onClick={() => start(f.seed)}>Same fight again</button>
          </div>
        )}
      </div>
      <footer className="gd-foot">
        <p className="gd-info" role="status"><span>{info}</span></p>
        <div className="gd-ready" role="group" aria-label="Satchel">{ready(f).map((id) => chip(id, itemOf(id).rest === 2 ? 42 : 34, true))}</div>
        <div className="gd-shelves">{shelf(1, 'Next turn')}{shelf(2, 'In 2 turns')}</div>
        <div className="gd-buttons">
          <button type="button" disabled={busy || !past.length} onClick={() => { setF(past.at(-1)!); setPast(past.slice(0, -1)); setTapped(null); setSaid(''); }}>Undo</button>
          <button type="button" className="gd-go" disabled={busy} onClick={strike}>{plan.strike.beats.length || f.over ? 'Strike' : 'Let it pass'}</button>
        </div>
      </footer>
      {held && (
        <span className="gf-ghost" style={{ left: held.x, top: held.y }}>
          {'item' in active! ? <Chip id={active.item} size={50} /> : <Face who={SQUAD[(active as { who: number }).who]} size={46} />}
        </span>
      )}
      {menu && (
        <div className="cs-over">
          <div className="cs-scrim" onClick={() => setMenu(false)} />
          <div className="cs-sheet gd-sheet" role="dialog" aria-label="Menu">
            <h2>How it works</h2>
            <ul>
              <li>Fill the bar to one end. Harm pulls left, soothing pulls right.</li>
              <li>Items go off clockwise, from the side at its head.</li>
              <li>Every turn it is still standing, a building falls.</li>
              <li>Used items rest: small ones miss 1 turn, big ones 2.</li>
            </ul>
            <div className="cs-buttons">
              <button type="button" onClick={() => start(f.seed)}>Same fight again</button>
              <button type="button" onClick={() => start(f.seed + 1)}>New giant</button>
            </div>
            <NotesMenu />
            <p className="cs-soft">Fight {f.seed}, turn {f.turn + 1}</p>
            <div className="cs-buttons"><button type="button" onClick={() => setMenu(false)}>Close</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
