// Approach C on screen: pick something to build, tap where, and watch the giant find out.
import { useEffect, useRef, useState } from 'react';
import { Fx, Portrait, Stage, type Actor, type Scene, type Tint, type Trail } from './stage';
import { PART_NAME, brokenParts, hexDistance, hexKey, type Hex, type PartId } from './kit';
import {
  BEASTS, BUILDS, BUILD_IDS, WAVES, afford, canPlace, openSiege, place, routeFrom, sendNow, siegeTick, takeDown,
  type BuildId, type Siege as State, type Stuff,
} from './siege';

const ALL: PartId[] = ['head', 'arms', 'legs', 'back', 'harness'];
const STUFF: [Stuff, string][] = [['wood', 'Wood'], ['stone', 'Stone'], ['iron', 'Iron']];
const DOES: Record<PartId, string> = {
  legs: 'Broken: walks at half speed, harness open',
  arms: 'Broken: ignores weapons, hits for a third',
  head: 'Broken: strays, throws no rocks',
  back: 'Broken: closer to falling',
  harness: 'Hits legs until the silk is open. Cut: it fights for you',
};

export function Siege({ seed, onRestart }: { seed: number; onRestart(): void }) {
  const game = useRef<State>(null as unknown as State);
  game.current ??= openSiege(seed);
  const s = game.current;
  // For checking by script while developing.
  if (import.meta.env.DEV) Object.assign(window, { battleC: s });
  const fx = useRef(new Fx()).current;
  const [, draw] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [begun, setBegun] = useState(false);
  const [pick, setPick] = useState<BuildId | null>('ballista');
  const [look, setLook] = useState<string | null>(null);
  const [news, setNews] = useState('');
  /** New ballistas aim where you last told one to. */
  const lastAim = useRef<PartId>('legs');
  const pace = useRef(speed);
  pace.current = speed;

  useEffect(() => {
    let last = performance.now();
    let owed = 0;
    let raf = requestAnimationFrame(function loop(ms) {
      raf = requestAnimationFrame(loop);
      owed += fx.holding ? 0 : Math.min(100, ms - last) * pace.current;
      last = ms;
      let any = false;
      while (owed >= 100 && !game.current.over) {
        owed -= 100;
        any = true;
        for (const e of siegeTick(game.current, 0.1)) {
          if (e.t === 'shot') {
            fx.strike(e.id);
            const ms2 = fx.shoot(e.from, e.to, e.kind, e.kind === 'rock' ? 520 : 240);
            fx.burst(e.to, '#ffb35c', 0.8, ms2);
            fx.text(e.to, `-${Math.round(e.n)}${e.part ? ` ${PART_NAME[e.part].toLowerCase()}` : ''}`, '#ffd9c0', ms2, 1.4);
          } else if (e.t === 'blow') {
            fx.strike(e.id);
            fx.burst(e.to, '#ff7a4a', 1, 160);
            fx.quake(0.25);
          } else if (e.t === 'broke') {
            fx.burst(e.at, '#ff5a3c', 2);
            fx.quake(0.7);
            if (e.part !== 'harness') fx.moment(e.at, `${PART_NAME[e.part]} broken`, DOES[e.part].split(': ')[1], false);
          } else if (e.t === 'fell') {
            fx.dust(e.at, 2.4);
            fx.quake(1.6);
            fx.moment(e.at, `The ${e.name} falls`, '+9 wood, +9 stone, +5 iron', true);
            setNews(`The ${e.name} falls.`);
          } else if (e.t === 'free') {
            fx.silk(e.at);
            fx.ring(e.at, 2.6, '#fff3d6');
            fx.moment(e.at, 'Set free', `The ${e.name} fights for you now`, true);
            setNews(`The ${e.name} is free, and stands with you.`);
          } else if (e.t === 'lost') {
            fx.burst(e.at, '#d9c9a0', e.town ? 2.4 : 1.4);
            fx.dust(e.at, e.town ? 2 : 1);
            fx.quake(e.town ? 1 : 0.3);
            if (e.town) setNews(`${e.name} is lost.`);
          } else if (e.t === 'step') fx.dust(e.at, 0.8), fx.quake(0.14);
          else if (e.t === 'pit') fx.dust(e.at, 1.6), fx.quake(1), fx.text(e.at, 'Into the pit', '#ffe08a', 0, 2.2);
          else if (e.t === 'built') fx.ring(e.at, 0.8, '#8bffe0');
          else if (e.t === 'gain') fx.text(e.at, e.words, '#ffe08a', 500, 1.2);
          else if (e.t === 'wave') setPick(null), setLook(null), setNews(`Wave ${e.n}: ${WAVES[e.n - 1].giants.map((g) => BEASTS[g].name).join(', ')}`);
          else if (e.t === 'word') fx.text(e.at, e.words, '#fff3d6', 0, 1.8);
        }
      }
      if (any) draw((n) => n + 1);
    });
    return () => cancelAnimationFrame(raf);
  }, [fx]);

  const go = (v: number) => {
    setSpeed(v);
    if (v) setBegun(true);
  };
  const foes = s.beasts.filter((b) => b.side === 'foe');
  const nextUp = WAVES[s.wave];
  const seen = s.built.find((b) => b.id === look) ?? null;
  const beast = s.beasts.find((b) => b.id === look) ?? (seen || pick ? null : foes[0] ?? null);

  const tap = (h: Hex) => {
    if (s.over) return;
    const k = hexKey(h);
    const b = s.built.find((x) => hexKey(x.at) === k);
    const g = s.beasts.find((x) => hexKey(x.at) === k);
    if (b || g) {
      setLook((b ?? g)!.id);
      setPick(null);
    } else if (pick) {
      if (place(s, pick, h, lastAim.current)) {
        fx.ring(h, 0.7, '#fff3d6');
        if (!afford(s, pick)) draw((n) => n + 1);
      } else fx.text(h, afford(s, pick) ? 'Not here' : 'Not enough', '#ff9d6b', 0, 0.8);
    } else setLook(null);
    draw((n) => n + 1);
  };

  const tints: Tint[] = [];
  const range = seen && BUILDS[seen.sort].range ? seen : null;
  if (range) for (const h of s.land.list) {
    const d = hexDistance(h, range.at);
    if (d <= BUILDS[range.sort].range! && d >= (BUILDS[range.sort].min ?? 1)) tints.push({ at: h, fill: 'rgba(255,224,138,.17)' });
  }
  const trails: Trail[] = [];
  for (const g of foes) if (g.path.length > 1 && !g.eating) trails.push({ path: g.path, color: 'rgba(255,110,70,.85)', dash: true });
  if (s.calm > 0)
    nextUp.giants.forEach((kind, i) => {
      const r = routeFrom(s, s.gates[(s.wave + i) % 3], kind);
      if (r) trails.push({ path: r.path, color: 'rgba(255,179,92,.75)', dash: true });
    });
  // Good spots to build: close to where something will walk.
  const lane = trails.flatMap((t) => t.path);
  if (pick && !s.over) for (const h of s.land.list) if (canPlace(s, pick, h) && lane.some((p) => hexDistance(p, h) <= (pick === 'pit' || pick === 'wall' ? 0 : pick === 'thrower' ? 3 : 2))) tints.push({ at: h, sign: 'dot', fill: 'rgba(96,214,190,.2)' });
  const scene: Scene = {
    land: s.land,
    tints,
    trails,
    actors: [
      ...s.towns.map((t): Actor => ({ id: t.id, kind: t.hp > 0 || t.kind === 'camp' ? t.kind : 'ruin', side: 'us', at: t.at, flat: true, size: 1.05, hp: t.hp > 0 ? t.hp / t.max : undefined })),
      ...s.built.map((b): Actor => ({
        id: b.id + (b.done < 1 ? 's' : ''), kind: b.done < 1 ? 'site' : BUILDS[b.sort].kind, side: 'us', at: b.at, built: b.done, picked: b.id === look,
        flat: ['pit', 'lure', 'wall'].includes(b.sort) || b.done < 1, hp: b.done < 1 ? undefined : b.hp / BUILDS[b.sort].hp, mirror: b.at.q > 5,
      })),
      ...s.crews.filter((c) => c.away <= 0 && !(c.id === 'c2' && s.towns[3].hp <= 0)).map((c): Actor => ({ id: c.id, kind: 'crew', side: 'us', at: c.at, pace: 0.4 })),
      ...s.raiders.map((r): Actor => ({ id: r.id, kind: 'boar', side: 'foe', at: r.at, hp: r.hp / 14, pace: 0.7 })),
      ...s.beasts.map((g): Actor => ({
        id: g.id, kind: g.kind, side: g.side, at: g.at, face: g.face, broken: brokenParts(g.parts), steered: g.side === 'foe', pace: BEASTS[g.kind].step * 0.55, picked: g.id === look,
        tag: g.held > 0 && g.side === 'foe' ? 'Held' : g.eating ? 'Eating' : undefined,
      })),
    ],
  };
  const standing = s.towns.filter((t) => t.kind !== 'camp' && t.hp > 0);
  return (
    <div className="battle-field">
      <div className="battle-stage">
        <Stage scene={scene} fx={fx} onTap={tap} speed={Math.max(0.6, speed)} />
        <div className="battle-over-map">
          <span className="battle-chip">Wave {s.wave + 1} of {WAVES.length}</span>
          {s.towns.filter((t) => t.kind !== 'camp').map((t) => (
            <span key={t.id} className={`battle-chip ${t.hp <= 0 ? 'is-lost' : ''}`}>{t.name}{t.hp > 0 && t.hp < t.max ? ` ${Math.ceil(t.hp)}` : ''}</span>
          ))}
        </div>
        {begun && news && <div className="battle-news is-low" key={news}>{news}</div>}
        {!begun && !s.built.length && (
          <div className="battle-brief">
            <h1>It is coming this way</h1>
            <p><b>1.</b> Tap a light hex near the dashed line to build a ballista there. <b>2.</b> Add a stake pit on the line. <b>3.</b> Start the clock. Weapons fire by themselves.</p>
          </div>
        )}
      </div>
      <div className="battle-panel">
        <div className="battle-stuff">
          {STUFF.map(([k, name]) => (
            <span key={k}><small>{name}</small><b>{Math.floor(s.stuff[k])}</b></span>
          ))}
          <div className="battle-speeds">
            {([[0, '❚❚'], [1, '1x'], [3, '3x']] as const).map(([v, name]) => (
              <button key={v} type="button" className={speed === v ? 'is-on' : ''} aria-label={v ? `Speed ${name}` : 'Pause'} onClick={() => go(v)}>{name}</button>
            ))}
          </div>
        </div>
        <div className="battle-builds">
          {BUILD_IDS.map((b) => {
            const ok = afford(s, b);
            return (
              <button key={b} type="button" className={`${pick === b ? 'is-on' : ''} ${ok ? '' : 'is-off'}`} onClick={() => { setPick(pick === b ? null : b); setLook(null); }}>
                <Portrait kind={BUILDS[b].kind} side="us" size={34} />
                <b>{BUILDS[b].name}</b>
                <small>{(Object.entries(BUILDS[b].cost) as [Stuff, number][]).map(([k, n]) => `${n} ${k}`).join(', ')}</small>
              </button>
            );
          })}
        </div>
        <div className="battle-info">
          {pick ? (
            <p><b>{BUILDS[pick].name}.</b> {BUILDS[pick].note}.{BUILDS[pick].range ? ` Range ${BUILDS[pick].min ? `${BUILDS[pick].min} to ` : ''}${BUILDS[pick].range}.` : ''}</p>
          ) : seen ? (
            <>
              <h2>
                {BUILDS[seen.sort].name}
                <small>{seen.done < 1 ? 'Being built' : `Health ${Math.ceil(seen.hp)}/${BUILDS[seen.sort].hp}`}</small>
              </h2>
              {(seen.sort === 'ballista' || seen.sort === 'thrower') && (
                <div className="battle-aims">
                  <span>Aim</span>
                  {(seen.sort === 'thrower' ? (['head', 'back'] as PartId[]) : (['legs', 'arms', 'head', 'harness'] as PartId[])).map((p) => (
                    <button key={p} type="button" className={seen.aim === p ? 'is-on' : ''} onClick={() => { seen.aim = p; if (seen.sort === 'ballista') lastAim.current = p; draw((n) => n + 1); }}>{p === 'harness' ? 'Harness' : PART_NAME[p]}</button>
                  ))}
                </div>
              )}
              <div className="battle-row">
                <p className="battle-hint">{seen.sort === 'ballista' || seen.sort === 'thrower' ? DOES[seen.aim] : BUILDS[seen.sort].note}.</p>
                <button type="button" onClick={() => { takeDown(s, seen.id); setLook(null); draw((n) => n + 1); }}>Take down</button>
              </div>
            </>
          ) : beast ? (
            <>
              <h2>{beast.name}<small className={beast.side === 'free' ? 'is-free' : ''}>{beast.side === 'free' ? 'Free, on your side' : BEASTS[beast.kind].note}</small></h2>
              <div className="battle-bars is-two">
                {ALL.filter((p) => beast.side === 'foe' || p !== 'harness').map((p) => (
                  <div key={p} className={`battle-bar ${beast.parts[p].hp <= 0 ? 'is-broken' : ''}`}>
                    <span>{p === 'harness' ? 'Silk' : PART_NAME[p]}</span>
                    <i><em style={{ width: `${(beast.parts[p].hp / beast.parts[p].max) * 100}%` }} /></i>
                    <b>{beast.parts[p].hp <= 0 ? 'Broken' : Math.ceil(beast.parts[p].hp)}</b>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="battle-hint">Tap a weapon to aim it, or a giant to see its parts.</p>
          )}
        </div>
        {!begun ? (
          <button type="button" className="battle-go" onClick={() => go(1)}>Start the clock</button>
        ) : s.calm > 0 ? (
          <button type="button" className="battle-go" onClick={() => { sendNow(s); if (!speed) go(1); }}>
            Wave {s.wave + 1} in {Math.ceil(s.calm)} seconds: start it now
          </button>
        ) : (
          <button type="button" onClick={() => { setLook(foes[0]?.id ?? null); setPick(null); }}>{foes.length ? `Look at the ${foes[0].name}` : 'Raiders left'}</button>
        )}
      </div>
      {s.over && (
        <div className="battle-end">
          <div>
            <h1>{s.over === 'won' ? 'The last one stops' : 'Everything out here is gone'}</h1>
            <p>{s.over === 'won' ? 'Nothing else is coming over the hills.' : 'The camp itself holds behind its walls. You start again from there.'}</p>
            <ul>
              <li><span>Places standing</span><b>{standing.length} of 4</b></li>
              <li><span>Giants set free</span><b>{s.freed}</b></li>
              <li><span>Giants felled</span><b>{s.felled}</b></li>
              <li><span>Waves beaten</span><b>{s.over === 'won' ? WAVES.length : s.wave} of {WAVES.length}</b></li>
            </ul>
            <button type="button" className="battle-go" onClick={onRestart}>New map</button>
          </div>
        </div>
      )}
    </div>
  );
}
