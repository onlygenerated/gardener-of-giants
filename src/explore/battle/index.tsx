import { useState, type ReactNode } from 'react';
import { Turns } from './Turns';
import { Orders } from './Orders';
import { Siege } from './Siege';
import './battle.css';

const WAYS = [
  { id: 'A', name: 'By turns', screen: Turns },
  { id: 'B', name: 'By orders', screen: Orders },
  { id: 'C', name: 'In its path', screen: Siege },
] as const;

/** The bar every battle has on top: which way to fight, and a fresh start. */
function Top({ way, onWay, onRestart }: { way: string; onWay(id: string): void; onRestart(): void }): ReactNode {
  return (
    <header className="battle-top">
      <div className="battle-ways" role="tablist" aria-label="Way to fight">
        {WAYS.map((w) => (
          <button key={w.id} type="button" role="tab" aria-selected={way === w.id} className={way === w.id ? 'is-on' : ''} onClick={() => onWay(w.id)}>
            <b>{w.id}</b> {w.name}
          </button>
        ))}
      </div>
      <button type="button" className="battle-restart" onClick={onRestart} aria-label="Restart on a new map">
        ↻<span> Restart</span>
      </button>
    </header>
  );
}

export default function BigBattles() {
  const [way, setWay] = useState<string>(() => (/way=([ABC])/.exec(location.search) ?? [])[1] ?? 'A');
  const [run, setRun] = useState(() => 1 + Math.floor(Math.random() * 9999));
  const Screen = WAYS.find((w) => w.id === way)!.screen;
  return (
    <main className="battle">
      <Top way={way} onWay={setWay} onRestart={() => setRun(run + 1)} />
      <Screen key={`${way}${run}`} seed={run} onRestart={() => setRun(run + 1)} />
    </main>
  );
}
