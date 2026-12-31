import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useKept } from '../../notes/scene';
import { Face } from '../../ui/EconPeople';
import { Notes, NotesMenu } from '../../ui/Notes';
import type { Piece, Target } from '../giant-fights/fight';
import { useDrag } from '../giant-fights/drag';
import { Mark } from '../run/Mark';
import { chord, pluck } from '../run/sound';
import '../giant-fights/fights.css';
import { AttackIcon, GiantTop, SignIcon, Stars } from './art';
import { ATTACKS, D, ITEMS, MARK, MOMENTS, SIDES, SIGNS, SILK, SQUAD, doStrike, harmOf, itemOf, newFight, orderOf, planOf, put, ready, restOf, silkLeft, whyNot, type Beat, type Fight, type ItemId, type Thing } from './rules';
import './die.css';

// One fight on one phone screen. Five people always stand around it. Drag them to other sides, drag items to
// them, strike, and see what the giant does next. A tap only
// says what something is. All rules are in rules.ts.

const START = Number(new URLSearchParams(window.location.search).get('seed')) || 1 + Math.floor(Math.random() * 9999);
const BEAT_MS = 420;
const FEET_MS = 950;
const names = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
const turns = (n: number) => (n === 1 ? '1 turn' : `${n} turns`);
/** Their harm changes from turn to turn, so the satchel shows it. */
const CHANGES: ItemId[] = ['pearl', 'wound', 'rot'];
const sizeText = (id: ItemId) => (id === SILK ? '' : `${itemOf(id).big ? 'Big' : 'Small'}: rests ${turns(restOf(id))}.`);

type Tapped = Thing | { side: number } | { mark: true };
/** The dragging code is the giant fights', which knows people and machines by a key and parts by their id. */
const pieceOf = (t: Thing): Piece => ('who' in t ? { key: String(t.who) } : { part: t.item, ...(t.from !== undefined && { from: { who: '', slot: t.from } }) });
const thingOf = (p: Piece): Thing => ('part' in p ? { item: p.part as ItemId, ...(p.from && { from: p.from.slot }) } : { who: Number(p.key) });

const Chip = ({ id, size }: { id: ItemId; size: number }) => (
  <span className={`gd-chip is-${itemOf(id).kind}${itemOf(id).big ? ' is-big' : ''}`} style={{ width: size, height: size }}>
    <Mark id={id} size={Math.round(size * 0.84)} />
  </span>
);

/** One bar, its health. The striped part is what a strike now would take, and the line is the mark for a capture. */
function Bar({ health, next }: { health: number; next: number }) {
  const at = (n: number) => `${(n / D.health) * 100}%`;
  return (
    <div className="gd-bar" role="img" aria-label={`Health: ${health} of ${D.health}, ${next} after this strike. The rider may lean out below ${MARK()}`}>
      <i className="is-left" style={{ left: 0, width: at(next) }} />
      <i className="is-next" style={{ left: at(next), width: at(health - next) }} />
      <i className="gd-mark" style={{ left: at(MARK()) }} />
    </div>
  );
}
/** One thick segment for each point of health. The striped ones are about to go. */
const Health = ({ who, now, gains }: { who: number; now: number; gains: number }) => (
  <span className="gd-health" role="img" aria-label={`${SQUAD[who].name}: ${now} of ${SQUAD[who].health} health${gains ? `, about to ${gains < 0 ? 'lose' : 'heal'} ${Math.abs(gains)}` : ''}`}>
    {Array.from({ length: SQUAD[who].health }, (_, i) => <i key={i} className={i >= now ? (i < now + gains ? 'is-healing' : '') : i >= now + gains ? 'is-going' : now === 1 ? 'is-full is-low' : 'is-full'} />)}
  </span>
);
const House = ({ gone, going, falling }: { gone: boolean; going: boolean; falling: boolean }) => (
  <svg width="13" height="14" viewBox="0 0 13 14" className={`gd-house${gone ? ' is-gone' : going ? ' is-going' : ''}${falling ? ' is-falling' : ''}`}>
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
  const [f, setF] = useKept<Fight>('giantDie.fight4', () => newFight(START));
  /** The fight before each change this turn. */
  const [past, setPast] = useKept<Fight[]>('giantDie.past4', []);
  const [tapped, setTapped] = useState<Tapped | null>(null);
  const [said, setSaid] = useState('');
  const [play, setPlay] = useState<{ beats: Beat[]; i: number; feet: boolean } | null>(null);
  const [menu, setMenu] = useState(false);
  const mid = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(52);
  useEffect(() => {
    const el = mid.current!;
    const see = () => setSize(Math.min((el.clientWidth - 8) / 5, (el.clientHeight - 6) / 5.2, 92));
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

  const { roll } = f;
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
    if (next === f) return setSaid(whyNot(f, thing, to === 'inventory' ? null : to.spot));
    setSaid('');
    setTapped('item' in thing ? (thing.item === SILK ? { item: SILK, ...(to !== 'inventory' && { from: to.spot }) } : { item: thing.item }) : thing);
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
    const all = (says: string, who: string[]) => (who.length ? `${names(who)} ${who.length > 1 ? 'are' : 'is'} ${says}. ` : '');
    const pick = (is: (who: number) => boolean) => SQUAD.flatMap((x, who) => (is(who) ? [x.name] : []));
    const news = next.over ? '' : `${all('out of the fight', pick((who) => !next.squad[who] && f.squad[who] > 0))}${next.silkBack && !f.silkBack ? 'Cy got the silk back. ' : ''}`;
    setSaid(news && news + MOMENTS[next.roll.id].hint);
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
        pluck(1 + beats.slice(0, i + 1).reduce((n, b) => n + b.harm, 0) * 20);
        return setPlay({ ...play, i: i + 1 });
      }
      if (plan.over) return done.current();
      chord(0.5);
      setPlay({ ...play, feet: true });
    }, feet ? FEET_MS : i ? BEAT_MS : 80);
    return () => window.clearTimeout(id);
  }, [play, plan.over]);
  const now = play && play.i > 0 && !play.feet ? play.beats[play.i - 1] : null;
  const soFar = play ? play.beats.slice(0, play.i).reduce((n, b) => n + b.harm, 0) : 0;
  const health = Math.max(0, f.health - soFar);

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
  const itemWords = (id: ItemId, from?: number): ReactNode => {
    const it = itemOf(id);
    const beat = plan.strike.beats.find((b) => b.id === id && (id !== SILK || b.side === from));
    const attack = beat && roll.attacks[beat.side];
    const why = beat && [beat.adds > 0 && `Quill +${beat.adds}`, beat.sign !== 1 && `${SIGNS[roll.signs[beat.side]].name} ${beat.sign}x`, beat.lens !== 1 && `Lens ${beat.lens}x`, beat.hand !== 1 && `Ana ${beat.hand}x`].filter(Boolean);
    const changes = CHANGES.includes(id) && !beat && !f.rest[id];
    const holds = beat && roll.signs[beat.side] === 'reins';
    const longer = beat && id !== SILK && attack && ATTACKS[attack].rests ? `rests ${turns(ATTACKS[attack].rests)} longer` : '';
    const here = !beat ? '' : id === SILK ? (holds ? 'holds a rein' : attack ? `stops the ${ATTACKS[attack].name.toLowerCase()}` : 'nothing to stop') : [beat.harm && `${beat.harm} harm${why!.length ? ` (${why!.join(', ')})` : ''}`, longer].filter(Boolean).join(', ');
    // Two lines have to be enough, so what it does here comes first.
    const fits = it.name.length + it.does.length + here.length < 98;
    return (
      <>
        <b>{it.name}</b> {fits && `${it.does}. `}{here ? <b>Here: {here}.</b> : <>{changes && <b>Now {harmOf(f, id, 0, false)} harm. </b>}{sizeText(id)}</>}
      </>
    );
  };
  const sideWords = (i: number) => {
    const attack = roll.attacks[i];
    return (
      <>
        {plan.missed[i] && <b>Nobody here: the {ATTACKS[attack!].name.toLowerCase()} costs 1 more building. </b>}
        {(roll.signs[i] !== 'none' || !attack) && <><b>{SIGNS[roll.signs[i]].name}</b> {SIGNS[roll.signs[i]].does}. </>}
        {attack && !plan.missed[i] && <><b>{ATTACKS[attack].name}</b> {ATTACKS[attack].does}.</>}
      </>
    );
  };
  const whoWords = (who: number) => {
    const n = plan.wounds[who] - plan.heals[who];
    return (
      <>
        <b>{SQUAD[who].name}:</b> {SQUAD[who].does}. {f.squad[who]} of {SQUAD[who].health} health{n !== 0 && `, about to ${n > 0 ? 'lose' : 'heal'} ${Math.abs(n)}`}.{f.stunned[who] ? <b> Stunned: cannot be moved this turn.</b> : plan.stuns[who] && <b> About to be stunned.</b>}
      </>
    );
  };
  const active = held && thingOf(held.piece);
  const over = held?.over ?? null;
  let info: ReactNode;
  if (play) info = play.feet ? <b>{plan.wounds.some(Boolean) && `It hurts ${names(SQUAD.flatMap((x, who) => (plan.wounds[who] ? [x.name] : [])))}. `}{plan.falls > 1 ? `${plan.falls} buildings fall.` : 'A building falls.'}</b> : now ? <><b>{itemOf(now.id).name}</b> {now.harm ? `${now.harm} harm` : now.id === SILK && roll.signs[now.side] === 'reins' ? 'holds a rein' : now.as ? `does what the ${itemOf(now.as).name.toLowerCase()} did` : itemOf(now.id).does.toLowerCase()}</> : 'Strike!';
  else if (active && over && over !== 'inventory') info = whyNot(f, active, over.spot) || sideWords(over.spot);
  else if (active && 'item' in active) info = itemWords(active.item, active.from);
  else if (said) info = said;
  else if (tapped && 'item' in tapped) info = itemWords(tapped.item, tapped.from);
  else if (tapped && 'side' in tapped) info = sideWords(tapped.side);
  else if (tapped && 'who' in tapped) info = whoWords(tapped.who);
  else if (tapped) info = <><b>The mark</b> Below it, the rider may lean out. Silk on both reins then captures the giant.</>;
  else if (f.over) info = '';
  else if (roll.id === 'leans') info = f.silk > 1 ? 'Silk on both reins captures it, unless the strike kills it first.' : `Both reins need silk, and you have ${f.silk}.`;
  else info = f.turn || past.length ? MOMENTS[roll.id].hint : 'Drag items to people, and people to other sides.';

  const { harm } = plan.strike;
  const ends = f.over ? null : plan.over;
  const reads = play ? `${soFar} harm` : f.over ? '' : `${harm} harm: ${ends === 'killed' ? 'kills it' : ends === 'captured' ? 'captures it' : 'it lives'}`;
  const isOn = (t: Tapped) => !busy && JSON.stringify(tapped) === JSON.stringify(t);
  const isHeld = (t: Thing) => !!active && JSON.stringify(active) === JSON.stringify(t);

  const chip = (id: ItemId, px: number, from?: number) => {
    const thing: Thing = { item: id, ...(id === SILK && from !== undefined && { from }) };
    const n = id === SILK && from === undefined ? silkLeft(f) : 0;
    return (
      <button key={id} type="button" className={`gd-item${isOn(thing) ? ' is-on' : ''}${isHeld(thing) && n < 2 ? ' is-held' : ''}`} aria-label={`${itemOf(id).name}${n ? `, ${n} left` : ''}`} onPointerDown={f.rest[id] ? undefined : hold(thing)} onClick={(e) => (e.stopPropagation(), tap(thing))}>
        <Chip id={id} size={px} />
        {from === undefined && !f.rest[id] && CHANGES.includes(id) && <b className="gd-now">{harmOf(f, id, 0, false)} harm</b>}
        {from === undefined && !f.rest[id] && <small>{itemOf(id).name}{n > 0 && <b> {n}</b>}</small>}
      </button>
    );
  };
  const shelf = (title: string, has: (n: number) => boolean) => {
    const here = f.satchel.filter((id) => has(f.rest[id]));
    return (
      <div className="gd-shelf" role="group" aria-label={title} style={{ flexGrow: Math.max(3, here.length) }}>
        <h3>{title}</h3>
        <div>{here.map((id) => chip(id, 27))}</div>
      </div>
    );
  };
  const out = SQUAD.filter((_, who) => !f.squad[who]).map((x) => x.name);

  return (
    <div ref={root} className="economy-root gd">
      <header className="gd-head">
        <h1>{f.over ? { killed: 'It is dead', captured: 'It is yours', lost: f.buildings ? 'Nobody is left' : 'The camp is gone' }[f.over] : MOMENTS[roll.id].name}</h1>
        <span className="gd-camp" role="img" aria-label={`Camp: ${f.buildings} of ${D.buildings} buildings`}>
          <b>Camp</b>
          {Array.from({ length: D.buildings }, (_, i) => <House key={i} gone={i >= f.buildings} going={!f.over && i >= f.buildings - plan.falls} falling={!!play?.feet && i < f.buildings && i >= f.buildings - plan.falls} />)}
        </span>
        <button type="button" className="gd-menu" aria-expanded={menu} onClick={() => setMenu(true)}>Menu</button>
      </header>
      <section className="gd-pull">
        <div><span><b>Health</b> {health} of {D.health}</span><span className={ends ? 'is-end' : ''}>{reads}</span></div>
        <button type="button" onClick={() => tap({ mark: true })}><Bar health={health} next={play || f.over ? health : plan.health} /></button>
        <small className="gd-mark-name" style={{ left: `calc(8px + ${D.mark} * (100% - 16px))` }}>Capture</small>
      </section>
      <div ref={mid} className="gd-stage" onClick={() => play && done.current()}>
        {out.length > 0 && <p className="gd-out">Out: {names(out)}</p>}
        <div ref={ring} className="gd-ring" style={{ width: w, height: h, left: `calc(50% - ${w / 2}px)` }}>
          <svg width={w} height={h} aria-hidden="true">
            {roll.signs.map((sign, i) => (
              <polygon
                key={i} points={corners(at(i).x, at(i).y, size - 2)}
                className={`gd-hex is-${sign}${now?.side === i ? ' is-lit' : ''}${roll.attacks[i] && !plan.stopped[i] ? ' is-attacked' : plan.lands[i].stuns ? ' is-reached' : ''}${play?.feet && (plan.lands[i].wounds || plan.lands[i].stuns) ? ' is-stomp' : ''}${!!held && over !== 'inventory' && over?.spot === i ? (whyNot(f, active!, i) ? ' is-no' : ' is-over') : ''}${isOn({ side: i }) ? ' is-on' : ''}`}
              />
            ))}
            {/* The order: an arrow over each edge between two sides, but not back to the head. They turn when the strike goes the other way. */}
            {orderOf(roll.id).slice(1).map((to, i, all) => {
              const [a, b] = [at(i ? all[i - 1] : 0), at(to)];
              return <path key={i} className={`gd-arrow${MOMENTS[roll.id].back ? ' is-back' : ''}`} d="M-6-6 8 0-6 6-3 0z" transform={`translate(${w / 2 + ((a.x + b.x) / 2 - w / 2) * 1.3} ${h / 2 + ((a.y + b.y) / 2 - h / 2) * 1.3}) rotate(${(Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI})`} />;
            })}
          </svg>
          <div className={`gd-giant is-${roll.id}${play?.feet ? ' is-feet' : ''}${now?.harm ? ' is-touched' : ''}${f.over ? ` is-${f.over}` : ''}`} key={`giant ${f.turn}`}>
            <GiantTop size={size * 2.1} />
          </div>
          {roll.signs.map((sign, i) => {
            const spot = f.at[i];
            const p = at(i);
            const attack = roll.attacks[i];
            const who = spot?.who ?? -1;
            const isStunned = !!spot && f.stunned[who];
            return (
              <div key={`${f.seed} ${f.turn} ${i}`} className="gd-side" style={{ left: p.x - size, top: p.y - size * 0.866, width: size * 2, height: size * 1.732, '--i': i } as CSSProperties}>
                <button type="button" className="gd-tap" aria-label={`Side ${i + 1}: ${SIGNS[sign].name}${attack ? `, ${ATTACKS[attack].name}` : ''}${spot ? `, ${SQUAD[who].name}${isStunned ? ', stunned' : ''}${spot.item ? ` with the ${itemOf(spot.item).name.toLowerCase()}` : ''}` : ', nobody'}`} onPointerDown={spot && !isStunned ? hold({ who }) : undefined} onClick={() => tap({ side: i })} />
                {(sign !== 'none' || attack) && (
                  <span className={`gd-signs${spot ? ' is-small' : ''}${attack && sign !== 'none' ? ' is-both' : ''}`}>
                    {sign !== 'none' && <span className="gd-sign"><SignIcon id={sign} size={size * (spot ? 0.34 : attack ? 0.52 : 0.72)} /><b>{SIGNS[sign].name}</b></span>}
                    {attack && <span className={`gd-sign is-attack${plan.stopped[i] ? ' is-stopped' : ''}`}><AttackIcon id={attack} size={size * (spot ? 0.34 : sign !== 'none' ? 0.52 : 0.72)} /><b>{ATTACKS[attack].name}</b></span>}
                  </span>
                )}
                {plan.missed[i] && <span className="gd-sign is-camp"><House gone={false} going={false} falling={false} /><b>Hits camp</b></span>}
                {spot && (
                  <span className={`gd-who${isStunned ? ' is-stunned' : ''}${play?.feet && plan.wounds[who] ? ' is-struck' : ''}${isHeld({ who }) ? ' is-held' : ''}`}>
                    <button type="button" className={`gd-item gd-person${isOn({ who }) ? ' is-on' : ''}`} aria-label={SQUAD[who].name} onPointerDown={isStunned ? undefined : hold({ who })} onClick={() => tap({ who })}>
                      <Face who={SQUAD[who]} size={Math.round(size * 0.5)} />
                      <small>{SQUAD[who].name}</small>
                      {isStunned && <b className="gd-stunned">Stunned</b>}
                      {(isStunned || (!play && plan.stuns[who])) && <Stars size={size * 0.34} soon={!isStunned} />}
                    </button>
                    {spot.item ? chip(spot.item, Math.round(size * 0.68), i) : <i className="gd-hole" style={{ width: size * 0.62, height: size * 0.62 }} />}
                    <Health who={who} now={f.squad[who]} gains={play || f.over ? 0 : plan.heals[who] - plan.wounds[who]} />
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {/* In the two free corners under the ring. */}
        <div className="gd-buttons">
          <button type="button" disabled={busy || !past.length} onClick={() => { setF(past.at(-1)!); setPast(past.slice(0, -1)); setTapped(null); setSaid(''); }}>Undo</button>
          <button type="button" className="gd-go" disabled={busy} onClick={(e) => (e.stopPropagation(), strike())}>Strike{ends && <small>{ends === 'killed' ? 'to kill' : 'to capture'}</small>}</button>
        </div>
        {f.over && (
          <div className="gd-end" role="dialog" aria-label="The end">
            <h2>{{ killed: 'You killed it', captured: 'You captured it', lost: 'It walked over the camp' }[f.over]}</h2>
            <dl>
              <dt>Turns</dt><dd>{f.turn}</dd>
              <dt>Buildings left</dt><dd>{f.buildings}</dd>
              <dt>People standing</dt><dd>{f.squad.filter(Boolean).length} of {SQUAD.length}</dd>
              <dt>Silk left</dt><dd>{f.silk}</dd>
              <dt>Its health</dt><dd>{f.health} of {D.health}</dd>
            </dl>
            <button type="button" onClick={() => start(f.seed + 1)}>New giant</button>
            <button type="button" onClick={() => start(f.seed)}>Same fight again</button>
          </div>
        )}
      </div>
      <footer className="gd-foot">
        <p className="gd-info" role="status"><span>{info}</span></p>
        <div className="gd-ready" role="group" aria-label="Satchel">{ready(f).map((id) => chip(id, itemOf(id).big ? 34 : 29))}</div>
        <div className="gd-shelves">{shelf('Next turn', (n) => n === 1)}{shelf('In 2 turns', (n) => n === 2)}{shelf('Later', (n) => n > 2)}</div>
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
              <li>Take its health to 0 to kill it.</li>
              <li>Or capture it: below the mark, the rider may lean out. Put silk on both reins.</li>
              <li>Items go off clockwise, from the side at its head. When it swings round, they go the other way.</li>
              <li>Every turn it is still standing, a building falls. An attack on a side with nobody there costs 1 more.</li>
              <li>Drag someone onto another person to swap them. A stunned person stays put, but can use an item.</li>
              <li>Someone at 0 health is out of the fight.</li>
              <li>Used items rest: small ones miss {turns(D.restSmall)}, big ones {D.restBig}.</li>
              <li>Each fight has {D.satchel} of the {ITEMS.length - 1} kinds of item, and silk.</li>
              <li>Silk stops the attack on its side. You have {D.silk} pieces, each used once.</li>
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
