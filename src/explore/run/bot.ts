import { ECON, amountsText } from '../../econ/data';
import { dayOf, giveJob, isOver, rest, personOn, squadOf, atCamp, outpostBlock, buildOutpost, type Econ } from './rules';
import type { CampJob } from '../../econ/people';
import { worldOf } from '../../econ/world';
import { buildMachine, buyPart, canBuildMachine, canBuyPart, canStart, doStrike, endTry, follow, hasCounter, isAwake, isHushed, newRun, nearsIn, outpostsNear, plans, readyAt, startPart, startTry, teamMost, teamPool, toldNews, tryBlock, type RunEcon } from './giant';
import { reorder, strongest, suggest, usePlan } from './plan';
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
}
export interface Walker {
  turn(s: Econ): Econ;
  walkTo(s: Econ, to: number): Econ;
}

const JOBS: Record<string, CampJob[]> = { any: ['crafter', 'trader', 'ranger', 'armorer'], machine: ['armorer', 'trader', 'crafter', 'ranger'] };

function manage(s: RunEcon, style: Style): RunEcon {
  while (s.run.news.length) s = toldNews(s);
  if (style.jobs !== false && !isHushed(s)) {
    for (const job of JOBS[style.only ?? 'any'] ?? JOBS.any) {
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

export function fightOut(s: RunEcon, style: Style): RunEcon {
  const camp = s.run.arrived;
  const team = strongest(s, teamPool(s, camp), teamMost(s, camp));
  const machines = style.only && style.only !== 'machine' ? [] : readyAt(s, s.at).map((m) => `m${m.i}`);
  const plan = suggest(s, team, machines, style.only);
  s = startTry({ ...s, run: { ...s.run, hold: plan.hold } }, team);
  if (!s.run.fight) return s;
  s = usePlan(s, plan);
  while (s.run.fight && !s.run.over) {
    s = reorder(s);
    s = doStrike(s);
    // Nobody is thrown away at an outpost.
    if (s.run.fight && !camp && s.run.fight.fell.length) s = endTry(s);
  }
  return s;
}

/** Plays a whole run, and says how it went. */
export function playRun(seed: number, style: Style, walker: Walker): RunEcon {
  let s = newRun(seed);
  for (let n = 0; n < 900 && !s.run.over && !isOver(s); n++) {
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
