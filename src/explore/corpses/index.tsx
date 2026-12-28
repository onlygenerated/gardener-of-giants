import { useState, type ComponentType } from 'react';
import { newSeed } from './lib';
import { Rot } from './Rot';
import { Card } from './Shell';
import './corpses.css';

type Play = ComponentType<{ seed: number; onRestart(): void }>;
const APPROACHES: { id: string; tab: string; title: string; play: Play; how: string[] }[] = [
  {
    id: 'a', tab: 'A. Rot race', title: 'A fresh kill, going bad', play: Rot,
    how: [
      'A giant died this morning, and you have seven days before it is worthless.',
      'Each day, give your five people jobs: cut a body part, pack it in moss to stop its rot, drive the cart, or keep watch.',
      'Hearts and eyes go bad first. Bone never does, and it comes loose once the meat has rotted.',
      'Only what the cart takes home counts. Fill the three orders at the top.',
    ],
  },
];

export default function Corpses() {
  const [at, setAt] = useState(0);
  const [seed, setSeed] = useState(newSeed);
  const [help, setHelp] = useState(true);
  const a = APPROACHES[at]!;
  const go = (i: number) => {
    setAt(i);
    setSeed(newSeed());
    setHelp(true);
  };
  return (
    <main className="corpses">
      <nav className="corpses-nav">
        {APPROACHES.map((x, i) => (
          <button key={x.id} type="button" aria-pressed={i === at} onClick={() => i !== at && go(i)}>{x.tab}</button>
        ))}
        <span />
        <button type="button" onClick={() => setHelp(true)}>Help</button>
        <button type="button" onClick={() => setSeed(newSeed())}>Restart</button>
      </nav>
      <a.play key={`${a.id}${seed}`} seed={seed} onRestart={() => setSeed(newSeed())} />
      {help && (
        <Card title={a.title} action="Play" onClose={() => setHelp(false)}>
          {a.how.map((h) => <p key={h}>{h}</p>)}
        </Card>
      )}
    </main>
  );
}
