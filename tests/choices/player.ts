import { armorById } from '../../src/camp/items';
import { ECON } from '../../src/econ/data';
import { dangerOf, layerToClear } from '../../src/econ/depths';
import { atCamp, giveJob, homeField, isCleared, learnSkill, needsClearing, placeHere, skillsFor, spareArmor, squadOf, strengthOf, wear, type Econ } from '../../src/econ/economy';
import type { Person } from '../../src/econ/people';
import { worldOf, type Place } from '../../src/econ/world';
import type { Style, Walker } from '../../src/explore/run/bot';
import { shop, strongEnough, turn, walkTo } from '../econBot';
import { memoryOf, remember, standing, triesAt } from './visit';

// Scripted players of a whole run for whom a visit to a place can go wrong. They play as tests/econBot.ts does, and on top
// of that they go home to heal, fill the squad up again, and stay away from what beat them.

export type Care = 'careful' | 'careless';
/** Goes into the place the squad stands at: fought for real (visit.ts) or drawn from the odds (odds.ts). */
export type GoIn = (s: Econ) => Econ;

export interface Habits {
  /** Goes to a base to heal once the squad has less than this share of its health. */
  healAt: number;
  /** People it takes along, when there are enough, and people it leaves at camp before it takes a third. */
  squad: number;
  home: number;
  /** How far the squad's strength has to be over a place's danger, for a giant and for any other place. */
  giant: number;
  place: number;
  /** How often it goes back to a place that beat it, before it is any stronger. */
  retries: number;
  style: Style;
}
export const HABITS: Record<Care, Habits> = {
  careful: { healAt: 0.8, squad: 3, home: 0, giant: 2, place: 1, retries: 1, style: { early: true, awake: 'prepare' } },
  // As the first script played, but for healing when it is bad: once the giant is awake it goes on exploring.
  careless: { healAt: 0.5, squad: 2, home: 1, giant: 0, place: 0, retries: 2, style: { early: true, looks: 40, stubborn: true, awake: 'explore' } },
};

const best = (all: Person[]) => all.reduce((a, b) => (b.attributes.strength + b.attributes.agility > a.attributes.strength + a.attributes.agility ? b : a));

function fillSquad(s: Econ, h: Habits): Econ {
  while (atCamp(s) && squadOf(s).length < Math.min(h.squad, ECON.squadMost)) {
    const size = squadOf(s).length;
    const idle = s.people.filter((x) => x.job === 'free' || typeof x.job === 'number');
    const others = idle.length ? idle : s.people.filter((x) => x.job !== 'trip');
    if (!others.length || (size >= 2 && others.length <= h.home)) return s;
    s = giveJob(s, best(others).id, 'trip');
  }
  return s;
}
function dress(s: Econ): Econ {
  for (const x of squadOf(s)) {
    const spare = Object.keys(s.armors).find((a) => armorById(a as never) && spareArmor(s, a) > 0);
    if (spare && !s.armor[x.id]) s = wear(s, x.id, spare);
  }
  return s;
}

export function walkerOf(care: Care, goIn: GoIn, h = HABITS[care]): Walker {
  const dares = (s: Econ, p: Place) => strongEnough(s, p) && strengthOf(s) - dangerOf(s, p) >= (!dangerOf(s, p) ? 0 : p.corpse !== undefined ? h.giant : h.place);
  const shuns = (s: Econ, p: Place) => {
    const t = memoryOf(s).tried[p.id];
    return !!t && t.times > h.retries && strengthOf(s) - dangerOf(s, p) <= t.over && squadOf(s).length <= t.size;
  };
  const clear = (s: Econ): Econ => {
    const p = placeHere(s)!;
    const { over, size } = standing(s, p);
    const out = goIn(s);
    const won = isCleared(out, p) && (!needsClearing(out, p) || layerToClear(out, p) > layerToClear(s, p));
    const visits = memoryOf(s).visits + 1;
    return won ? remember(out, { visits }) : remember(out, { visits, tried: { ...memoryOf(out).tried, [p.id]: { times: triesAt(s, p) + 1, over, size } } });
  };
  return {
    walkTo,
    shop,
    turn(s, more) {
      for (const x of s.people) for (const k of skillsFor(x).slice(0, 1)) s = learnSkill(s, x.id, k.id);
      const { camp } = worldOf(s.seed);
      const want = Math.min(h.squad, s.people.length);
      // Short of people it goes home for more, and hurt to the nearest base.
      if (squadOf(s).length < Math.min(want, 2) && !atCamp(s)) s = walkTo(s, camp);
      s = fillSquad(s, h);
      s = dress(s);
      const { fit } = standing(s, worldOf(s.seed).places[0]);
      if (fit < h.healAt) {
        const f = homeField(s);
        let to = s.at;
        while (f.dist[to] > 0) to = f.from[to];
        const there = f.dist[s.at] > 0 ? walkTo(s, to) : s;
        if (there !== s) return there;
      }
      return turn(s, { ...more, clear, dares, shuns: care === 'careful' ? (n, p) => shuns(n, p) || !dares(n, p) : shuns });
    },
  };
}
