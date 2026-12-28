import { useState } from 'react';
import { Climb } from './Climb';
import { Inside } from './Inside';
import './living.css';

type Way = 'a' | 'b';

export default function Living() {
  const [way, setWay] = useState<Way>(() => (new URLSearchParams(window.location.search).get('way') === 'b' ? 'b' : 'a'));
  const [run, setRun] = useState(0);
  const pick = (w: Way) => {
    setWay(w);
    setRun(run + 1);
  };
  return (
    <main className="living">
      <header className="living-top">
        <div className="living-seg" role="group" aria-label="Way in">
          <button type="button" aria-pressed={way === 'a'} onClick={() => pick('a')}>
            A: Inside
          </button>
          <button type="button" aria-pressed={way === 'b'} onClick={() => pick('b')}>
            B: Climb it
          </button>
        </div>
        <button type="button" onClick={() => setRun(run + 1)}>
          Restart
        </button>
      </header>
      {way === 'a' ? <Inside key={run} /> : <Climb key={run} />}
    </main>
  );
}
