import { useState, type ComponentType } from 'react';
import { Colony } from './Colony';
import { newSeed } from './lib';
import { Rivals } from './Rivals';
import { Rot } from './Rot';
import { Card } from './Shell';
import './corpses.css';

type Play = ComponentType<{ seed: number; onRestart(): void }>;
const APPROACHES: { id: string; tab: string; title: string; play: Play; how: string[] }[] = [
  {
    id: 'a', tab: 'A. Rot', title: 'A fresh kill, going bad', play: Rot,
    how: [
      'A giant died this morning, and you have seven days before it is worthless.',
      'Each day, give your five people jobs: cut a body part, pack it in moss to stop its rot, drive the cart, or keep watch.',
      'Hearts and eyes go bad first. Bone never does, and it comes loose once the meat has rotted.',
      'Only what the cart takes home counts. Fill the three orders at the top.',
    ],
  },
  {
    id: 'b', tab: 'B. Rivals', title: 'Three crews, one kill', play: Rivals,
    how: [
      'The same kill, but two other crews got here too, and they change from kill to kill. After 14 turns it is dark, and only what is on your cart counts.',
      'Pick one of your three people, then tap goods to walk there and cut, or tap a rival to shove them. A shoved person drops everything and is dazed for a turn.',
      'Nobody can be shoved while a mate stands beside them, except by an Ox or a brute.',
      'The heart is worth 15, but three ribs cover it and its carrier is slow. Dotted lines show what rivals mean to do.',
      'The swollen belly can be burst from 2 hexes away. Everyone next to it drops their load.',
    ],
  },
  {
    id: 'c', tab: 'C. Camp', title: 'Somebody already lives here', play: Colony,
    how: [
      'The Red Wagon people live inside this old giant, and keep the Spindlings caged at its heart. Get them out. How is up to you.',
      'Trade: visitors may walk the camp. Buy a pass from Oda, win people over, then buy the Spindlings from the captain.',
      'Sneak: the back rooms are off limits. Red hexes are what guards can see. Moss hides you, stones draw guards away, and you can knock people out from behind.',
      'Fight: whoever leads takes the hits, and everyone standing adds 1 damage. Doorways help.',
      'Tap to walk, and tap a person to deal with them. Tap a face to change who leads, for free.',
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
