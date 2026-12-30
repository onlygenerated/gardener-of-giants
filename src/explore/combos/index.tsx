import { useState } from 'react';
import { BandGame } from './Band';
import { CampGame } from './Camp';
import type { Jump } from './shared';
import { setSound, soundOn } from './sound';
import { WeaponGame } from './Weapon';
import './combos.css';

const WAYS = [
  { id: 'camp', name: 'Camp', line: 'Finds that feed each other', Game: CampGame },
  { id: 'weapon', name: 'Weapon', line: 'Parts that set each other off', Game: WeaponGame },
  { id: 'band', name: 'Band', line: 'People who stand together', Game: BandGame },
] as const;

const fresh = (): Jump => ({ seed: Math.floor(Math.random() * 1e6) + 1, ready: null });

export default function Combos() {
  const [way, setWay] = useState(0);
  const [runs, setRuns] = useState(() => WAYS.map(() => ({ key: 0, jump: fresh() })));
  const [sound, setSoundOn] = useState(soundOn);
  const [menu, setMenu] = useState(false);
  const start = (ready: Jump['ready']) => {
    setRuns((all) => all.map((r, i) => (i === way ? { key: r.key + 1, jump: { ...fresh(), ready } } : r)));
    setMenu(false);
  };
  return (
    <div className="combos">
      <header className="combos-top">
        <nav aria-label="Approach">
          {WAYS.map((w, i) => (
            <button key={w.id} type="button" aria-pressed={i === way} onClick={() => { setWay(i); setMenu(false); }}>
              {w.name}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="combos-sound"
          aria-pressed={sound}
          onClick={() => {
            setSound(!sound);
            setSoundOn(!sound);
          }}
        >
          {sound ? 'Sound on' : 'Sound off'}
        </button>
        <button type="button" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          Restart
        </button>
      </header>
      {menu && (
        <div className="combos-menu">
          <button type="button" onClick={() => start(null)}>
            Start over
            <small>Chapter one, with new finds and foes</small>
          </button>
          <button type="button" onClick={() => start('late')}>
            Chapter one, end, wild build
            <small>See how high the numbers go</small>
          </button>
          <button type="button" onClick={() => start('wild')}>
            Chapter two, wild build
            <small>What made chapter one easy</small>
          </button>
          <button type="button" onClick={() => start('careful')}>
            Chapter two, careful build
            <small>Weaker, with nothing that costs you later</small>
          </button>
          <button type="button" onClick={() => setMenu(false)}>
            Keep playing
          </button>
        </div>
      )}
      {WAYS.map(({ id, Game }, i) => (
        <div key={id} className="combos-way" hidden={i !== way}>
          <Game key={runs[i]!.key} jump={runs[i]!.jump} onRestart={() => start(null)} />
        </div>
      ))}
    </div>
  );
}
