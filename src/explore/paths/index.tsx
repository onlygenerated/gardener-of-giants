import { useState } from 'react';
import { Laws } from './Laws';
import './paths.css';
import { ValleyContext, valleyOf } from './valleys';
import { Roads } from './Roads';

type Way = 'roads' | 'laws';

export default function Paths() {
  const [way, setWay] = useState<Way>('roads');
  const [seed, setSeed] = useState(1);
  const [run, setRun] = useState(0);
  const World = way === 'roads' ? Roads : Laws;
  return (
    <main className="paths">
      <header className="paths-top">
        <div className="paths-switch" role="group" aria-label="Approach">
          <button type="button" aria-pressed={way === 'roads'} onClick={() => setWay('roads')}>A: Three roads</button>
          <button type="button" aria-pressed={way === 'laws'} onClick={() => setWay('laws')}>B: Strange laws</button>
        </div>
        <span className="paths-seed">World {seed}</span>
        <button type="button" onClick={() => setRun(run + 1)}>Restart</button>
        <button type="button" onClick={() => setSeed(seed + 1)}>New world</button>
      </header>
      <ValleyContext.Provider value={valleyOf(way === 'roads' ? seed : seed + 2)}>
        <World key={`${way}-${seed}-${run}`} seed={seed} />
      </ValleyContext.Provider>
    </main>
  );
}
