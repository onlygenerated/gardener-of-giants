import { ECON, amountsText } from '../../econ/data';
import { dayOf, giveJob, isOver, rest, personOn, squadOf, atCamp, outpostBlock, buildOutpost, type Econ } from './rules';
import type { CampJob } from '../../econ/people';
import { worldOf } from '../../econ/world';
import { buildMachine, buyPart, canBuildMachine, canBuyPart, canStart, doStrike, endTry, follow, hasCounter, isAwake, isHushed, newRun, nearsIn, outpostsNear, plans, readyAt, startPart, startTry, teamMost, teamPool, toldNews, tryBlock, type RunEcon } from './giant';
import { isMachineKey, reorder, strongest, suggest, usePlan, type Plan } from './plan';
import { createRng } from '../../rng';
import { offered, partDef, type PartId, type Way } from './parts';

// A scripted player of a whole run. The camp and the map are played by the game's own scripted player, which is handed in
// (tests/econBot.ts), and this adds what a run has on top: jobs, parts, machines and tries. It wins every place it goes
// into, so what it says is about the giant and not about the places.

export interface Style {
  /** Parts of one way only, or whatever is best. */
  only?: Way;
  /** Goes to an outpost to try it early. */
  early: boolean;
  /** Fills the four camp jobs. */
  jobs?: boolean;
  /** The camp job it fills before the others. */
  first?: CampJob;
  /** How the parts stand in the row: as suggested, or the same parts shuffled, or in the order camp found them. */
  order?: 'suggested' | 'random' | 'found';
  /** Small changes it tries when it looks for a good row, if not as many as the button does. */
  looks?: number;
  /** Goes on with a try at an outpost after someone fell. */
  stubborn?: boolean;
  /** Once the giant is awake: goes on exploring, or stays at camp to prepare. */
  awake?: 'explore' | 'prepare';
}
export interface Walker {
  turn(s: Econ): Econ;
  walkTo(s: Econ, to: number): Econ;
  /** What camp builds and makes with what it has. */
  shop?(s: Econ): Econ;
}

const JOBS: Record<string, CampJob[]> = { any: ['crafter', 'trader', 'ranger', 'armorer'], machine: ['armorer', 'trader', 'crafter', 'ranger'] };

function manage(s: RunEcon, style: Style): RunEcon {
  while (s.run.news.length) s = toldNews(s);
  if (style.jobs !== false && !isHushed(s)) {
    const jobs = JOBS[style.only ?? 'any'] ?? JOBS.any;
    for (const job of style.first ? [style.first, ...jobs.filter((x) => x !== style.first)] : jobs) {
      const home = s.people.filter((x) => x.job !== 'trip' && (x.job === 'free' || typeof x.job === 'number'));
      // Someone has to feed camp.
      if (personOn(s, job) || home.length < 2) continue;
      const use = ({ crafter: 'knack', trader: 'wits', ranger: 'agility', armorer: 'strength' } as const)[job];
      s = giveJob(s, home.reduce((a, b) => (b.attributes[use] > a.attributes[use] ? b : a)).id, job) as RunEcon;
    }
  }
  const mine = (id: PartId) => !style.only || partDef(id).way === style.only;
  if (canBuyPart(s)) s = buyPart(s);
  if (!s.run.work && (hasCounter(s) || style.only)) {
    const pick = offered(s.seed).filter((id) => mine(id) && canStart(s, id)).sort((a, b) => (s.run.parts[a] ?? 0) - (s.run.parts[b] ?? 0))[0];
    if (pick) s = startPart(s, pick);
  }
  if ((!style.only || style.only === 'machine') && !isHushed(s)) {
    const known = plans(s).sort((a, b) => ['ballista', 'thrower', 'snare'].indexOf(a) - ['ballista', 'thrower', 'snare'].indexOf(b));
    for (const id of [...known, ...known]) if (canBuildMachine(s, id) && (atCamp(s) || (isAwake(s) && nearsIn(s, s.at) !== null))) s = buildMachine(s, id);
  }
  return s;
}

/** The same people with the same parts, not in a chosen order: shuffled, or both as camp got them. Machines stay where they were built, on the left, unless all is shuffled. */
function unordered(s: RunEcon, plan: Plan, team: string[], order: 'random' | 'found'): Plan {
  const parts = team.flatMap((id) => plan.hold[id]);
  let row = [...plan.row.filter(isMachineKey), ...team];
  if (order === 'found') {
    const kinds = offered(s.seed);
    parts.sort((a, b) => (a ? kinds.indexOf(a) : 99) - (b ? kinds.indexOf(b) : 99));
  } else {
    const rng = createRng(s.seed * 61 + s.turn);
    const mix = <T>(all: T[]): T[] => all.map((x) => [rng(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
    parts.splice(0, parts.length, ...mix(parts));
    row = mix(row);
  }
  return { row, hold: { ...plan.hold, ...Object.fromEntries(team.map((id, i) => [id, [parts[i * 2], parts[i * 2 + 1]]])) } };
}

export function fightOut(s: RunEcon, style: Style): RunEcon {
  const camp = s.run.arrived;
  const team = strongest(s, teamPool(s, camp), teamMost(s, camp));
  const machines = style.only && style.only !== 'machine' ? [] : readyAt(s, s.at).map((m) => `m${m.i}`);
  const suggested = suggest(s, team, machines, style.only, style.looks);
  const order = style.order ?? 'suggested';
  const plan = order === 'suggested' ? suggested : unordered(s, suggested, team, order);
  s = startTry({ ...s, run: { ...s.run, hold: plan.hold } }, team);
  if (!s.run.fight) return s;
  s = usePlan(s, plan);
  while (s.run.fight && !s.run.over) {
    if (order === 'suggested') s = reorder(s, style.looks && Math.round(style.looks / 5));
    s = doStrike(s);
    // Nobody is thrown away at an outpost.
    if (s.run.fight && !camp && !style.stubborn && s.run.fight.fell.length) s = endTry(s);
  }
  return s;
}

/** Plays a whole run, and says how it went. */
export const playRun = (seed: number, style: Style, walker: Walker): RunEcon => playOn(newRun(seed), style, walker);

/** Plays on from here to the end, or until something is so, before the player does anything about it. */
export function playOn(s: RunEcon, style: Style, walker: Walker, until: (s: RunEcon) => boolean = () => false): RunEcon {
  for (let n = 0; n < 900 && !s.run.over && !isOver(s) && !until(s); n++) {
    s = manage(s, style);
    if (s.run.arrived) {
      s = fightOut(s, style);
      continue;
    }
    if (style.early && isAwake(s)) {
      const near = outpostsNear(s);
      if (near.length && squadOf(s).length < ECON.squadMost && s.people.length > squadOf(s).length && atCamp(s)) {
        const more = s.people.filter((x) => x.job !== 'trip')[0];
        s = giveJob(s, more.id, 'trip') as RunEcon;
      }
      if (near.length && !tryBlock(s)) {
        s = fightOut(s, style);
        continue;
      }
      if (near.length && near.includes(s.at)) {
        s = follow(rest(s, 1));
        continue;
      }
      if (near.length) {
        const there = follow(walker.walkTo(s, near[0]));
        if (there.at !== s.at) {
          s = there;
          continue;
        }
      }
    }
    if (style.awake === 'prepare' && isAwake(s)) {
      const home = atCamp(s) ? s : follow(walker.walkTo(s, worldOf(s.seed).camp));
      s = atCamp(home) ? follow(rest(walker.shop?.(home) ?? home, 1)) : follow(rest(home, 1));
      if (home === s) s = follow(walker.turn(s));
      continue;
    }
    const next = walker.turn(s);
    s = follow(next);
    if (!outpostBlock(s) && isAwake(s) && nearsIn(s, s.at) !== null) s = follow(buildOutpost(s));
  }
  return s;
}

export const report = (s: RunEcon) => {
  const o = s.run.over;
  return `${s.seed} ${o ? (o.won ? `${o.how} by ${o.way} ${o.camp ? 'camp' : 'outpost'}` : 'lost') : 'open'} day ${dayOf(s)} people ${s.people.length} tries ${s.run.tries.length} health ${s.run.health} calm ${s.run.calm} places ${Object.keys(s.holdings).length} of ${worldOf(s.seed).places.length} trampled ${s.run.trampled.length} stores ${amountsText(s.stores)}`;
};
