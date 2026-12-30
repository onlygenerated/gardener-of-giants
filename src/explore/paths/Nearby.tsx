import { Icon, PlaceArt } from './art';
import { num } from './bits';
import { dist } from './land';
import { ASK, GROUPS, LAWS, SITES, giantAt, open, type Group, type Site, type World } from './laws';
import { PEOPLE, PLACES, ROADS, canFace, daily, dailyOf, needs, nowOf, strength, tripDays, type Game, type Place, type Road } from './roads';

// What to do next, as a short list to tap, so the first days have a direction in both approaches.

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
const TO: Record<Road, string> = { fight: 'fighting it', trade: 'a silk rein', siege: 'engines' };

/** What matters most right now, in one line. */
function advice(g: Game): string {
  const d = daily(g);
  if (d.food < 0 && g.stock.food / -d.food < 6) return `Food lasts ${days(Math.floor(g.stock.food / -d.food))} more. Take a place that gives food.`;
  if (g.places.filter((p) => p.done).length < 3) return 'Places you take pay you every day. Start with the close, weak ones.';
  if (ROADS.some((r) => canFace(g, r) && needs(g, r).every((n) => n.have >= n.need))) return 'You have what you need for one road. See Roads.';
  const far = (r: Road) => needs(g, r).reduce((n, x) => n + Math.min(1, x.have / x.need), 0);
  return `You are closest to ${TO[[...ROADS].sort((a, b) => far(b) - far(a))[0]]}. Roads shows what is missing.`;
}

function gives(g: Game, p: Place): string {
  if (p.person) return `${PEOPLE[p.person].name}, who would join you`;
  switch (p.kind) {
    case 'traders': return `They want ${p.wants!.join(' and ')}`;
    case 'den': return 'Each person +1 strength';
    case 'ledge': return 'Engines hit 1.5x';
    case 'wreck': return 'Engines cost half';
    case 'hooks': return 'A way up a giant';
    case 'corpse': return '+4 strength, silk, a weak spot';
  }
  const day = Object.values(dailyOf(g, p)).map((n) => `${num(n)} a day`)[0];
  return [Object.entries(nowOf(g, p)).map(([k, n]) => `+${n} ${k}`).join(', '), day].filter(Boolean).join(', then ');
}

/** The places you know of and have not taken, nearest first. */
export function Nearby({ g, pick }: { g: Game; pick(h: number): void }) {
  const list = g.places
    .filter((p) => g.seen[p.hex] && !p.lost && (!p.done || p.kind === 'traders') && p.hex !== g.squad)
    .sort((a, b) => tripDays(g, a) - tripDays(g, b) || a.danger - b.danger)
    .slice(0, 5);
  return (
    <div className="paths-near">
      <p className="paths-need">{advice(g)}</p>
      {list.length === 0 && <p className="paths-hint">Nothing else in sight. Tap a fogged hex on the map to scout.</p>}
      {list.map((p) => {
        const fight = p.danger > 0 && p.kind !== 'traders';
        return (
          <button key={p.id} type="button" onClick={() => pick(p.hex)}>
            <svg className="paths-thumb" viewBox="-22 -26 44 44" aria-hidden="true"><PlaceArt kind={p.kind} /></svg>
            <span><b>{PLACES[p.kind].name}</b><small>{gives(g, p)}</small></span>
            <small className={fight && p.danger > strength(g) ? 'is-bad' : ''}>{fight ? `Danger ${p.danger}` : ''}</small>
            <b>{days(tripDays(g, p))}</b>
          </button>
        );
      })}
    </div>
  );
}

/** One thing worth trying for each law still unknown. */
export function Tries({ w, pick, show }: { w: World; pick(h: number): void; show(t: 'laws' | 'camp'): void }) {
  const nearest = (f: (s: Site) => boolean) => w.sites.filter((s) => w.seen[s.hex] && !s.lost && f(s)).sort((a, b) => dist(a.hex, w.squad) - dist(b.hex, w.squad))[0];
  const site: Partial<Record<Group, Site>> = {
    land: nearest((s) => !!SITES[s.kind].ware),
    beasts: nearest((s) => s.kind === 'den' && s.back <= w.day),
    giant: nearest((s) => s.kind === 'bones' && !s.visits),
  };
  const say: Record<Group, string> = {
    land: site.land ? `Gather at the ${SITES[site.land.kind].name.toLowerCase()}` : 'Find a place to gather',
    beasts: site.beasts ? 'Hunt the nearest den' : 'Find a den',
    folk: 'Practice at camp',
    giant: site.giant ? 'Look at the old bones' : 'Get close to it and throw something',
  };
  const go = (g: Group, known: boolean) => (known ? show('laws') : site[g] ? pick(site[g].hex) : g === 'folk' ? show('camp') : g === 'giant' ? pick(giantAt(w)) : show('laws'));
  return (
    <div className="paths-near">
      <p className="paths-need">Four laws to work out. Each of these tells you something about one.</p>
      {GROUPS.map((g) => {
        const left = open(w, g);
        const known = left.length === 1;
        return (
          <button key={g} type="button" onClick={() => go(g, known)}>
            <Icon of={g === 'land' ? 'food' : g === 'beasts' ? 'trophy' : g === 'folk' ? 'people' : 'giant'} />
            <span><b>{known ? LAWS[left[0]].name : say[g]}</b><small>{ASK[g].title}</small></span>
            <small />
            <b>{known ? 'Known' : `${left.length} left`}</b>
          </button>
        );
      })}
    </div>
  );
}
