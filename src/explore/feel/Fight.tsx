import { useCallback, useEffect, useRef, useState } from 'react';
import { hexDistance, hexKey, parseHexKey, type Hex } from '../../hex/hex';
import { Face, Icon, actText } from './bits';
import { FIGHT, FOES, HEROES, type FoeKind, type HeroKind } from './data';
import { alive, endTurn, fromFront, heldBy, heroAct, heroMove, reach, standFor, unitAt, type Ev, type Fight, type Unit } from './rules';
import { setSound, soundOn } from './sound';
import { BOARD, FightView, Stage } from './stage';

/** Alternates the first hint between fights. */
let fights = 0;

/** The controls laid over a fight. The stage may be this screen's own or a map's that has flown in close. */
export function FightHud({ stage, view, onEnd, onLeave }: { stage: Stage; view: FightView; onEnd(win: boolean): void; onLeave?(): void }) {
  const f = view.fight;
  const [, redraw] = useState(0);
  const again = useCallback(() => redraw((n) => n + 1), []);
  const [picked, setPicked] = useState<string>(() => alive(f, 'hero')[0]?.id ?? 'finch');
  const [armed, setArmed] = useState(0);
  const [banner, setBanner] = useState<{ text: string; id: number } | null>(null);
  const [card, setCard] = useState<FoeKind | null>(null);
  const [hint, setHint] = useState(f.waiting.length ? `${f.waiting.length} more will come as these fall.` : fights++ % 2 ? "Tap a creature's picture to see how to beat it." : 'Tap a creature to attack, or a pale hex to walk.');
  const [fast, setFast] = useState(view.speed > 1);
  const ended = useRef(false);
  const finishRef = useRef<() => void>(() => {});

  const hero = f.units.find((u) => u.id === picked && u.hp > 0) ?? alive(f, 'hero')[0];
  const acts = hero ? HEROES[hero.kind as HeroKind].acts : null;
  const act = acts ? acts[hero.rest > 0 ? 0 : armed] : null;

  const play = useCallback(
    (ev: Ev[], then?: () => void) => {
      view.marks = {};
      view.play(ev, () => {
        if (f.over) {
          if (!ended.current) {
            ended.current = true;
            view.tween(500, () => {}, () => onEnd(f.over === 'win'));
          }
          again();
          return;
        }
        then?.();
        // A person who fell on the way passes the turn to whoever is left.
        if (!then && !alive(f, 'hero').some((u) => !u.acted)) finishRef.current();
        again();
      });
      again();
    },
    [view, f, again, onEnd],
  );

  const finishTurn = useCallback(() => {
    setArmed(0);
    setCard(null);
    setHint('');
    play(endTurn(f), () => {
      const next = alive(f, 'hero')[0];
      if (next) setPicked(next.id);
    });
  }, [play, f]);

  useEffect(() => {
    finishRef.current = finishTurn;
  });

  /** After someone acts, the next person who can still act is picked, and the turn ends by itself after the last. */
  const onward = useCallback(() => {
    const next = alive(f, 'hero').find((u) => !u.acted);
    setArmed(0);
    if (next) setPicked(next.id);
    else finishTurn();
  }, [f, finishTurn]);

  const tap = (h: Hex) => {
    if (view.busy || f.over || !hero || !act) return;
    setHint('');
    setCard(null);
    const there = unitAt(f, h);
    if (there?.side === 'hero' && !(act.ground && armed)) {
      if (there.id === hero.id && act.around && armed) return use(h);
      setPicked(there.id);
      setArmed(0);
      again();
      return;
    }
    if (hero.acted) {
      if (there) setCard(there.kind as FoeKind);
      else setHint(`${hero.name} has acted. Pick someone else.`);
      return;
    }
    if (there?.side === 'foe' || (act.ground && armed)) {
      const stand = standFor(f, hero, act, h);
      if (!stand) {
        if (there) setCard(there.kind as FoeKind);
        setHint(heldBy(f, hero.id) ? `${hero.name} is held and can only use what is next to them.` : 'Too far to reach this round.');
        return;
      }
      const ev = heroMove(f, hero.id, stand);
      if (hero.hp > 0 && !f.over) {
        // An Echo hare may have moved while we walked, so aim again at whoever we meant.
        const aim = there && !act.ground ? there.at : h;
        ev.push(...(hexDistance(hero.at, aim) <= act.range ? heroAct(f, hero.id, act, aim) : []));
      }
      play(ev, hero.acted ? onward : undefined);
      return;
    }
    if (heldBy(f, hero.id)) {
      setHint(`${hero.name} is held. Hit the Latchhorn from behind, or knock it back.`);
      return;
    }
    if (reach(f, hero, FIGHT.heroMove - hero.moved).has(hexKey(h))) play(heroMove(f, hero.id, h));
  };
  const use = (h: Hex) => {
    if (hero && act) play(heroAct(f, hero.id, act, h), onward);
  };

  useEffect(() => {
    stage.onTap = tap;
  });
  useEffect(() => {
    // For checks while developing: the build leaves this out.
    if (import.meta.env.DEV) Object.assign(window, { feelFight: view });
    view.onChange = again;
    view.onTurn = (who, round) => setBanner({ text: who === 'you' ? `Round ${round}` : 'Their turn', id: performance.now() });
  }, [view, again]);

  // What the board shows for the person picked.
  useEffect(() => {
    if (view.busy || f.over || !hero || !act) {
      view.marks = {};
      return;
    }
    const held = heldBy(f, hero.id);
    const walk = held || hero.acted ? undefined : reach(f, hero, FIGHT.heroMove - hero.moved);
    const targets = new Map<string, string>();
    const aim = new Set<string>();
    if (!hero.acted) {
      const spots = walk ? [...walk.keys()] : [hexKey(hero.at)];
      if (act.ground && armed) {
        for (const h of view.hexes) {
          const d = Math.min(...spots.map((k) => hexDistance(h, parseHexKey(k))));
          if (d <= act.range && f.tiles.get(hexKey(h)) !== 'rock') aim.add(hexKey(h));
        }
      }
      if (act.around) {
        for (const u of alive(f, 'foe')) if (!u.under && hexDistance(u.at, hero.at) === 1) targets.set(u.id, dealt(u, hero.at));
      } else {
        for (const u of alive(f, 'foe')) {
          if (u.under) continue;
          const s = standFor(f, hero, act, u.at);
          if (s) targets.set(u.id, dealt(u, s));
        }
      }
    }
    function dealt(u: Unit, from: Hex) {
      if (!act) return '';
      let n = act.damage + (act.id === 'pot' ? 0 : f.bonus);
      if (u.dazed) n *= 2;
      if (u.kind === 'beetle' && fromFront(u, from)) n = 1;
      return `${n}${act.poison ? ` +${act.poison}` : ''}`;
    }
    view.marks = { selected: hero.id, walk: armed && act.ground ? undefined : walk, targets, aim: aim.size ? aim : undefined };
  });

  const foes = alive(f, 'foe');
  return (
    <div className="feel-hud">
      <div className="feel-foes">
        <div>
        {foes.map((u) => (
          <button type="button" key={u.id} className="feel-foe" aria-label={`About the ${u.name}`} aria-pressed={card === u.kind} onClick={() => setCard(card === u.kind ? null : (u.kind as FoeKind))}>
            <Face kind={u.kind} size={38} />
            <span>{view.figures.get(u.id)?.hp ?? u.hp}</span>
          </button>
        ))}
        {f.waiting.length > 0 && <small className="feel-more" title="Still to come">+{f.waiting.length}</small>}
        </div>
        <button type="button" className="feel-speed" aria-pressed={soundOn()} onClick={() => {
          setSound(!soundOn());
          again();
        }}>
          {soundOn() ? 'Sound on' : 'Sound off'}
        </button>
        <button type="button" className="feel-speed" aria-pressed={fast} onClick={() => {
          view.speed = fast ? 1 : 2;
          setFast(!fast);
        }}>
          {fast ? '2x' : '1x'}
        </button>
        {onLeave && (
          <button type="button" className="feel-speed" onClick={onLeave} disabled={view.busy}>
            Leave
          </button>
        )}
      </div>
      {banner && (
        <div key={banner.id} className="feel-banner">
          {banner.text}
        </div>
      )}
      {card && (
        <button type="button" className="feel-card" onClick={() => setCard(null)}>
          <Face kind={card} size={72} />
          <span>
            <b>{FOES[card].name}</b>
            <em>{FOES[card].does}</em>
            <em>
              <b>To beat it:</b> {FOES[card].beat}
            </em>
          </span>
        </button>
      )}
      {hint && !card && <div className="feel-hint">{hint}</div>}
      {hero && acts && (
        <div className={`feel-dock${view.busy ? ' is-busy' : ''}`}>
          <div className="feel-heroes">
            {f.units.filter((u) => u.side === 'hero').map((u) => {
              const hp = view.figures.get(u.id)?.hp ?? u.hp;
              return (
                <button type="button" key={u.id} disabled={u.hp <= 0} className={`feel-hero${u.id === hero.id ? ' is-on' : ''}${u.acted ? ' is-done' : ''}`} onClick={() => {
                  setPicked(u.id);
                  setArmed(0);
                }}>
                  <Face kind={u.kind} size={36} />
                  <span>
                    <b>{u.name}</b>
                    <i className="feel-bar">
                      <i style={{ width: `${(100 * hp) / u.max}%` }} />
                    </i>
                    <small>
                      {u.hp <= 0 ? 'Down' : `Health ${hp}`}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="feel-acts">
            {acts.map((a, i) => {
              const resting = i === 1 && hero.rest > 0;
              const off = resting || hero.acted;
              return (
                <button type="button" key={a.id} disabled={off} className={`feel-act${!off && act === a ? ' is-on' : ''}`} onClick={() => {
                  if (view.busy) return;
                  if (a.around && armed === 1) return use(hero.at);
                  setArmed(i);
                  if (a.around) setHint('Tap Sweep again to swing.');
                  else if (a.ground) setHint('Tap a creature or any glowing hex.');
                  else setHint('');
                }}>
                  <Icon name={a.icon} />
                  <span>
                    <b>{a.name}</b>
                    <small>{resting ? `Ready in ${hero.rest}` : i === 1 ? a.line : actText(a, f.bonus)}</small>
                  </span>
                </button>
              );
            })}
            <button type="button" className="feel-end" disabled={view.busy} onClick={finishTurn}>
              End turn
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A fight with a canvas of its own. */
export function FightPanel({ make, onEnd, onLeave, children }: { make(): Fight; onEnd(win: boolean, f: Fight): void; onLeave?(): void; children?: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [parts, setParts] = useState<{ stage: Stage; view: FightView } | null>(null);
  const first = useRef(make);
  useEffect(() => {
    const stage = new Stage(canvas.current!);
    const view = new FightView(first.current());
    stage.fight = view;
    stage.near = stage.nearGoal = 1;
    stage.locked = true;
    const frame = () => {
      stage.setInsets(fightInsets(stage), true);
      stage.go(0, BOARD.middle, stage.fit(BOARD.wide, BOARD.tall), true);
    };
    stage.onSize = frame;
    frame();
    setParts({ stage, view });
    return () => stage.stop();
  }, []);
  return (
    <div className="feel-fight">
      <canvas ref={canvas} className="feel-canvas" />
      {parts && <FightHud stage={parts.stage} view={parts.view} onEnd={(win) => onEnd(win, parts.view.fight)} onLeave={onLeave} />}
      {children}
    </div>
  );
}

export const fightInsets = (stage: Stage) => (stage.wide >= 900 ? { top: 64, bottom: 12, left: 0, right: 330 } : { top: 58, bottom: 146, left: 0, right: 0 });

export const fightHealth = (f: Fight): Record<HeroKind, number> => Object.fromEntries(f.units.filter((u) => u.side === 'hero').map((u) => [u.kind, u.hp])) as Record<HeroKind, number>;

