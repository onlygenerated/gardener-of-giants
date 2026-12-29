import type { Way } from '../../src/explore/run/parts';
import { ROLES, onRole } from '../../src/explore/run/roles';
import { playOn, type Style } from '../../src/explore/run/bot';
import { NATURES, RUN, isAwake, isHushed, newRun, outpostsNear, partsOwned, plans, tryBlock, weakOf, type RunEcon } from '../../src/explore/run/giant';
import { isOver, strengthOf } from '../../src/econ/economy';
import { leanOf, offered, partDef } from '../../src/explore/run/parts';
import { HABITS, walkerOf, type Care } from './player';
import { drawHere } from './odds';
import { memoryOf, remember } from './visit';

// The five choices of a run, tried out: a run is played up to the choice, copied, and every option played to the end from
// there, several times with other luck. The same map, people and giant each time, so what differs is the option.

export interface Option {
  name: string;
  style: Style;
  /** Clears one more place before it plays on in that style. */
  oneMore?: boolean;
}
export interface Choice {
  id: string;
  name: string;
  /** True as soon as the choice is there to make. */
  at: (s: RunEcon) => boolean;
  options: Option[];
}

const canTry = (s: RunEcon) => s.run.arrived || (outpostsNear(s).length > 0 && !tryBlock(s));
export const CHOICES: Choice[] = [
  { id: 'where', name: 'Attack from an outpost, or wait at camp', at: isAwake, options: [{ name: 'outpost', style: { early: true } }, { name: 'camp', style: { early: false } }] },
  { id: 'role', name: 'Which role gets most of your spare people', at: (s) => !isHushed(s), options: [...ROLES.map((r) => ({ name: r.id, style: { early: true, spare: r.way } })), { name: 'even', style: { early: true, spare: 'even' as const } }] },
  { id: 'order', name: 'The order of the parts', at: canTry, options: (['suggested', 'random', 'found'] as const).map((order) => ({ name: order, style: { early: true, order } })) },
  { id: 'job', name: 'Which camp job to fill first', at: (s) => !isHushed(s), options: (['crafter', 'trader', 'ranger', 'armorer'] as const).map((first) => ({ name: first, style: { early: true, first } })) },
  { id: 'awake', name: 'Once it wakes, explore one more place or prepare', at: isAwake, options: [{ name: 'one more', style: { early: true, awake: 'prepare' }, oneMore: true }, { name: 'prepare', style: { early: true, awake: 'prepare' } }] },
];

/** Times each option is played to the end on a map, and other luck it tries to get as far as the choice. */
export const LUCKS = 20;
const STARTS = 5;

/** How one option ended: a win, who fell from the choice on, and the places camp still had. */
export interface End {
  won: boolean;
  fell: number;
  kept: number;
  camp: boolean;
  /** People in the three roles at the end. */
  spare: number;
  /** Which way did most of it. */
  way?: Way;
  /** Tries from an outpost since the choice, and the share of the giant they took: the bar they got further with. */
  tries: number;
  took: number;
}
export interface Tried {
  seed: number;
  care: Care;
  choice: string;
  /** Null: the camp was lost before the choice came up, whatever the luck. Else by option, then by luck. */
  ends: End[][] | null;
  /** What was so when the choice came up, for what tips it. */
  facts: Record<string, string | number>;
}

/** People beyond a squad of three, the four camp jobs and one Keeper. */
export const spareOf = (s: RunEcon) => Math.max(0, s.people.length - 3 - 4 - 1);

function factsOf(s: RunEcon): Tried['facts'] {
  const count = (way: string) => offered(s.seed).filter((id) => partDef(id).way === way).reduce((n, id) => n + partsOwned(s, id), 0);
  const most = (a: 'strength' | 'agility' | 'knack' | 'wits') => Math.max(...s.people.map((x) => x.attributes[a]));
  return {
    'the map leans to': leanOf(s.seed),
    'the giant is': NATURES[s.run.kind].nature,
    'the giant is weak to': weakOf(s.seed),
    'people in camp': s.people.length,
    'people to spare': spareOf(s),
    'fight parts found': count('fight'),
    'silk parts found': count('silk'),
    'machine plans known': plans(s).length,
    'the squad\'s strength': strengthOf(s),
    'places held': Object.keys(s.holdings).length,
    outposts: s.outposts.length,
    'best Strength': most('strength'),
    'best Agility': most('agility'),
    'best Knack': most('knack'),
    'best Wits': most('wits'),
  };
}

export function tryChoice(seed: number, care: Care, id: string): Tried {
  const choice = CHOICES.find((c) => c.id === id)!;
  const walker = walkerOf(care, drawHere);
  const own = HABITS[care].style;
  for (let start = 0; start < STARTS; start++) {
    const at = playOn(remember(newRun(seed), { luck: start }), own, walker, choice.at);
    if (at.run.over || isOver(at)) continue;
    const ends = choice.options.map((o) =>
      Array.from({ length: LUCKS }, (_, i): End => {
        const style = { ...own, ...o.style };
        let s = remember(at, { luck: 100 + i });
        if (o.oneMore) s = playOn(s, { ...style, awake: 'explore' }, walker, (n) => memoryOf(n).visits > memoryOf(at).visits || n.run.arrived);
        s = playOn(s, style, walker);
        const won = !!s.run.over?.won;
        const early = s.run.tries.slice(at.run.tries.length).filter((t) => !t.camp);
        const took = Math.max(...(['harm', 'calm'] as const).map((k) => early.reduce((n, t) => n + t[k], 0) / (k === 'harm' ? RUN.health : RUN.need)));
        return { spare: ROLES.reduce((n, r) => n + onRole(s, r.way).length, 0), won, fell: s.fallen.length - at.fallen.length, kept: won ? Object.keys(s.holdings).length : 0, camp: !!s.run.over?.camp, way: s.run.over?.way, tries: early.length, took };
      }),
    );
    return { seed, care, choice: id, ends, facts: factsOf(at) };
  }
  return { seed, care, choice: id, ends: null, facts: {} };
}
