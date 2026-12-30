import { useState } from 'react';
import { Face } from './bits';
import { AREAS, FOES, FOE_KINDS, type AreaKind, type FoeKind } from './data';
import { FightPanel } from './Fight';
import { newFight } from './rules';

const HOME: Record<FoeKind, AreaKind> = { beetle: 'orchard', moth: 'thicket', heron: 'stream', mole: 'meadow', hare: 'ruins', toad: 'reeds' };

/** Pick any mix of the six and fight them. */
export function Creatures() {
  const [picked, setPicked] = useState<FoeKind[]>(['beetle']);
  const [last, setLast] = useState<FoeKind>('beetle');
  const [game, setGame] = useState<{ n: number; foes: FoeKind[]; area: AreaKind } | null>(null);
  const [over, setOver] = useState<'win' | 'lose' | null>(null);
  const start = (foes: FoeKind[]) => {
    const areas = Object.keys(AREAS) as AreaKind[];
    setGame({ n: Math.floor(Math.random() * 1e6), foes, area: foes.length === 1 ? HOME[foes[0]] : foes.length > 3 ? 'hollow' : areas[Math.floor(Math.random() * areas.length)] });
    setOver(null);
  };
  if (game) {
    return (
      <FightPanel key={game.n} make={() => newFight({ seed: game.n, area: game.area, foes: game.foes })} onEnd={(win) => setOver(win ? 'win' : 'lose')} onLeave={() => setGame(null)}>
        {over && (
          <div className="feel-over">
            <h2>{over === 'win' ? 'All down' : 'Your people are down'}</h2>
            <button type="button" onClick={() => start(game.foes)}>
              Fight them again
            </button>
            <button type="button" onClick={() => setGame(null)}>
              Pick others
            </button>
          </div>
        )}
      </FightPanel>
    );
  }
  const info = FOES[last];
  return (
    <div className="feel-pick">
      <div className="feel-grid">
        {FOE_KINDS.map((k, i) => {
          const n = picked.filter((x) => x === k).length;
          return (
            <button type="button" key={k} style={{ animationDelay: `${i * 45}ms` }} className={`feel-tile${n ? ' is-on' : ''}`} aria-pressed={n > 0} onClick={() => {
              setLast(k);
              setPicked(n >= 2 ? picked.filter((x) => x !== k) : [...picked, k].slice(-6));
            }}>
              <Face kind={k} size={92} whole />
              <b>{FOES[k].name}</b>
              <small>Health {FOES[k].health}</small>
              {n > 0 && <i>{n}</i>}
            </button>
          );
        })}
      </div>
      <div className="feel-info" key={last}>
        <h2>{info.name}</h2>
        <p>{info.does}</p>
        <p>
          <b>To beat it:</b> {info.beat}
        </p>
      </div>
      <div className="feel-row">
        <button type="button" disabled={!picked.length} onClick={() => start(picked)}>
          {picked.length ? `Fight ${picked.length === 1 ? `the ${FOES[picked[0]].name}` : `these ${picked.length}`}` : 'Pick a creature'}
        </button>
        <button type="button" onClick={() => {
          const mix = [...FOE_KINDS].sort(() => Math.random() - 0.5).slice(0, 3);
          setPicked(mix);
          start(mix);
        }}>
          Surprise me with 3
        </button>
      </div>
      <p className="muted">Tap a creature again for a second one, and once more to take it off.</p>
    </div>
  );
}
