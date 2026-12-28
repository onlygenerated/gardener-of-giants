import { useState } from 'react';
import { CountryScreen } from './CountryScreen';
import { LivingScreen } from './LivingScreen';
import './frontier.css';

/** ?try=frontier&way=b&seed=7 opens one land again. */
const asked = new URLSearchParams(window.location.search);
const fresh = () => Math.floor(Math.random() * 1e6) + 1;

export default function Frontier() {
  const [way, setWay] = useState<'a' | 'b'>(asked.get('way') === 'b' ? 'b' : 'a');
  const [run, setRun] = useState({ seed: Number(asked.get('seed')) || fresh(), n: 0 });
  const again = () => setRun({ seed: fresh(), n: run.n + 1 });
  const same = () => setRun({ ...run, n: run.n + 1 });
  return (
    <main className="frontier">
      <header className="frontier-bar-top">
        <div role="group" aria-label="Approach">
          <button type="button" aria-pressed={way === 'a'} onClick={() => setWay('a')}>A: Far country</button>
          <button type="button" aria-pressed={way === 'b'} onClick={() => setWay('b')}>B: Living land</button>
        </div>
        <button type="button" onClick={again}>Restart</button>
      </header>
      {way === 'a' ? <CountryScreen key={`a${run.n}`} seed={run.seed} onNew={again} onSame={same} /> : <LivingScreen key={`b${run.n}`} seed={run.seed} onNew={again} onSame={same} />}
    </main>
  );
}
