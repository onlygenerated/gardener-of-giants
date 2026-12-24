import { homeField, newEcon, type Econ } from '../src/econ/economy';
import { nearOf, worldOf, type Place } from '../src/econ/world';

export function at(seed: number, p: Place, over: Partial<Econ> = {}): Econ {
  const w = worldOf(seed); const s: Econ = { ...newEcon(seed), explored: new Uint8Array(w.open.length).fill(1), ...over };
  const far = (n: number) => (homeField(s).dist[n] < 0 ? 999 : homeField(s).dist[n]);
  const prev = nearOf(p.at).filter((n) => n >= 0 && w.open[n] === 1 && n !== p.beyond).sort((a, b) => far(a) - far(b))[0];
  return { ...s, at: p.at, prev };
}
