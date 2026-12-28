import { useState } from 'react';
import { CountryScreen } from './CountryScreen';
import { Help } from './Help';
import { LivingScreen } from './LivingScreen';
import './frontier.css';

/** ?try=frontier&way=b&seed=7 opens one land again. */
const asked = new URLSearchParams(window.location.search);
const fresh = () => Math.floor(Math.random() * 1e6) + 1;

export default function Frontier() {
  const [way, setWay] = useState<'a' | 'b'>(asked.get('way') === 'b' ? 'b' : 'a');
  const [run, setRun] = useState({ seed: Number(asked.get('seed')) || fresh(), n: 0 });
  const [help, setHelp] = useState(true);
  const [known, setKnown] = useState<string[]>([]);
  const open = (w: 'a' | 'b') => { setWay(w); if (w !== way) setHelp(!known.includes(w)); };
  const again = () => setRun({ seed: fresh(), n: run.n + 1 });
  const same = () => setRun({ ...run, n: run.n + 1 });
  return (
    <main className="frontier">
      <header className="frontier-bar-top">
        <div role="group" aria-label="Approach">
          <button type="button" aria-pressed={way === 'a'} onClick={() => open('a')}>A: Far</button>
          <button type="button" aria-pressed={way === 'b'} onClick={() => open('b')}>B: Living</button>
        </div>
        <div>
          <button type="button" onClick={() => setHelp(true)}>Help</button>
          <button type="button" onClick={again}>Restart</button>
        </div>
      </header>
      {way === 'a' ? <CountryScreen key={`a${run.n}`} seed={run.seed} onNew={again} onSame={same} /> : <LivingScreen key={`b${run.n}`} seed={run.seed} onNew={again} onSame={same} />}
      {help && <Help way={way} onClose={() => { setHelp(false); setKnown([...known, way]); }} />}
    </main>
  );
}
