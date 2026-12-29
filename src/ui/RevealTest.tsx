import { useState } from 'react';
import { GIANTS, type GiantId } from '../econ/data';
import { giantAt, newEcon } from '../econ/economy';
import { mapOf } from '../econ/inside';
import { FIRST } from '../econ/people';
import { revealTalk } from '../econ/story';
import { worldOf } from '../econ/world';
import { GiantReveal } from './GiantReveal';

// ?reveal in the address: any giant's reveal on its own, without fighting through it first. For testing.

export function RevealTest({ isDesktop }: { isDesktop: boolean }) {
  const [s] = useState(() => newEcon(Math.floor(Number(new URLSearchParams(location.search).get('seed'))) || 1));
  const [shown, setShown] = useState<GiantId | null>(null);
  const [first, setFirst] = useState(false);
  const places = worldOf(s.seed).places.filter((p) => p.corpse !== undefined);
  const p = places.find((x) => giantAt(s, x)!.id === shown);
  return (
    <div className="reveal-test">
      <h1>Giant reveals</h1>
      <label>
        <input type="checkbox" checked={first} onChange={(e) => setFirst(e.target.checked)} /> With the first giant's longer talk
      </label>
      {GIANTS.map((g) => (
        <button key={g.id} type="button" disabled={!places.some((x) => giantAt(s, x)!.id === g.id)} onClick={() => setShown(g.id)}>
          {g.name}
        </button>
      ))}
      <a href=".">Back to the game</a>
      {shown && p && (
        <GiantReveal
          key={shown}
          name={GIANTS.find((g) => g.id === shown)!.name}
          map={mapOf(s, p)}
          seed={s.seed}
          isDesktop={isDesktop}
          lines={revealTalk(shown, first).map((text, i) => ({ who: s.people[i % s.people.length] ?? FIRST[0], text }))}
          onDone={() => setShown(null)}
        />
      )}
    </div>
  );
}
