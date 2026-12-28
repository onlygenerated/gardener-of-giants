import { useState } from 'react';
import { Creatures } from './Creatures';
import './feel.css';

const WAYS = [
  { id: 'creatures', name: 'Creatures' },
] as const;
type Way = (typeof WAYS)[number]['id'];

export default function Feel() {
  const [way, setWay] = useState<Way>('creatures');
  const [run, setRun] = useState(0);
  return (
    <div className="feel">
      <header className="feel-top">
        <nav>
          {WAYS.map((w) => (
            <button type="button" key={w.id} aria-pressed={w.id === way} onClick={() => setWay(w.id)}>
              {w.name}
            </button>
          ))}
        </nav>
        <button type="button" onClick={() => setRun(run + 1)}>
          Restart
        </button>
      </header>
      <div className="feel-body" key={`${way}${run}`}>
        {way === 'creatures' && <Creatures />}
      </div>
    </div>
  );
}
