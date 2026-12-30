import { Face } from './bits';
import type { KindId } from '../../fight/rules';

const LINES: Record<'a' | 'b', { title: string; goal: string; lines: [KindId, string][] }> = {
  a: {
    title: 'The far country',
    goal: 'Beat the living giant at the top of the map. On day 45 it gets up with 1.25x its health and walks to camp.',
    lines: [
      ['first', 'Tap a place, then walk the squad there and fight. Next, under the map, says where to start. Orchards and thickets pay you every morning. Rest runs to the next morning.'],
      ['boar', 'Every stretch farther out has a tougher creature. What it drops makes the gear for the next one.'],
      ['mossLynx', 'Dens send raiders to what you hold, and going farther out wakes more of them. A place they take grows over the land toward you.'],
      ['mason', 'Post guards and build walls, or meet raiders on the way. Whoever guards is not in the squad.'],
    ],
  },
  b: {
    title: 'The living land',
    goal: 'Burn all three hearts before the land is overgrown.',
    lines: [
      ['hunter', 'Tap a squad, then a light hex to walk, or growth next to it to cut. Claim places for food, wood and resin.'],
      ['orchid', 'Marked hexes grow tonight. A full hex bursts over all its neighbors, and so does a place it takes.'],
      ['brewer', 'The more places you hold, the more hexes grow. You can let a place go.'],
      ['spotter', 'A squad that guards stops growth around it, but does nothing else that day. Each heart grows its own way: tap it to see how.'],
    ],
  },
};

export function Help({ way, onClose }: { way: 'a' | 'b'; onClose(): void }) {
  const h = LINES[way];
  return (
    <div className="frontier-over" role="dialog" aria-label="How to play">
      <div>
        <h2>{h.title}</h2>
        <p><b>{h.goal}</b></p>
        {h.lines.map(([kind, text]) => <div key={kind} className="frontier-help"><Face kind={kind} /><span>{text}</span></div>)}
        <button type="button" className="frontier-go" onClick={onClose}>Start</button>
      </div>
    </div>
  );
}
