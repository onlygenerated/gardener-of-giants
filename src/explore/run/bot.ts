import { ECON, amountsText, type BuildingId } from '../../econ/data';
import { bases, canPay, clearedPlaces, dayOf, giveJob, outpostCost, isOver, rest, personOn, squadOf, atCamp, outpostBlock, buildOutpost, beds, canDeal, offerBed, sellsOf, trade, type Econ } from './rules';
import { CAMP_JOB_USES, visitorDef, type CampJob } from '../../econ/people';
import { hexOf, worldOf } from '../../econ/world';
import { hexDistance } from '../../hex/hex';
import { buildMachine, buyPart, canBuildMachine, canBuyPart, canDefend, canStart, defend, doStrike, endTry, follow, hasCounter, isAwake, isHushed, newRun, nearsIn, outpostsNear, plans, readyAt, startPart, startTry, stopLine, teamMost, teamPool, toldNews, tryBlock, type RunEcon } from './giant';
import { isMachineKey, reorder, strongest, suggest, usePlan, type Plan } from './plan';
import { createRng } from '../../rng';
import { MACHINES, WAYS, isMachine, offered, partDef, type PartId, type Way } from './parts';
import { giveRole, onRole, roleFor } from './roles';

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
  /** Which role gets most of the spare people: the way it makes, or an even split, which is the usual. */
  spare?: Way | 'even';
  /** The camp job it fills before the others. */
  first?: CampJob;
  /** How the parts stand in the row: as suggested, or the same parts shuffled, or in the order camp found them. */
  order?: 'suggested' | 'random' | 'found';
  /** Small changes it tries when it looks for a good row, if not as many as the button does. */
  looks?: number;
  /** Goes on with a try at an outpost after someone fell. */
  stubborn?: boolean;
  /** Once the giant is awake: goes on exploring, stays at camp to prepare, or first puts outposts along its way. */
  awake?: 'explore' | 'prepare' | 'outposts';
  /** The guest hut before the other buildings, or not until the zoom out. Left out: the least built first. */
  hut?: 'early' | 'late';
  /** Builds defenses at outposts the giant comes near. Left out, it does. */
  defends?: boolean;
}
export interface Walker {
  turn(s: Econ, more?: { shop?: (s: Econ) => Econ }): Econ;
  walkTo(s: Econ, to: number): Econ;
  /** What camp builds and makes with what it has. */
  shop?(s: Econ, order?: BuildingId[], first?: BuildingId): Econ;
}

/** The walker's shopping, with the guest hut where the style wants it. */
function shopFor(style: Style, walker: Walker): ((s: Econ) => Econ) | undefined {
  const buys = walker.shop;
  if (!buys || !style.hut) return buys;
  return (s) => {
    const rest: BuildingId[] = ['workshop', 'rack', 'forge'];
    if (style.hut === 'early') return buys(s, ['hut', ...rest], 'hut');
    return buys(s, (s as RunEcon).run.named === undefined ? rest : [...rest, 'hut']);
  };
}

/** Feeds a spare bed: one trade with a visitor who might stay, then the offer. Only while there is food for one more. */
function invite(s: RunEcon): RunEcon {
  const v = s.visitor;
  if (!v || !visitorDef(v.id).stays || !canDeal(s) || s.people.length >= beds(s) || s.stores.food < (s.people.length + 1) * ECON.eats) return s;
  if (!v.done) for (const give of sellsOf(s, v)) if (!s.visitor!.done) s = trade(s, give) as RunEcon;
  return offerBed(s) as RunEcon;
}

/** Makes roles of whoever is spare: not out, without a camp job, and not the one left to keep a place. */
function share(s: RunEcon, favor: Way | 'even'): RunEcon {
  const others = WAYS.filter((w) => w !== favor);
  const order = favor === 'even' ? WAYS.map((_, i) => WAYS[(i + s.seed) % 3]) : [favor, favor, others[s.seed % 2], favor, favor, others[1 - (s.seed % 2)]];
  for (;;) {
    const spare = s.people.filter((x) => x.job === 'free' || typeof x.job === 'number');
    if (spare.length < 2) return s;
    const way = order[WAYS.reduce((n, w) => n + onRole(s, w).length, 0) % order.length];
    const { uses, id } = roleFor(way);
    s = giveRole(s, spare.reduce((a, b) => (b.attributes[uses] > a.attributes[uses] ? b : a)).id, id);
  }
}

/** A line makes whichever of its kinds camp has fewest of, and stops when there is enough of each. */
function lines(s: RunEcon, only?: Way): RunEcon {
  for (const way of WAYS) {
    if (!onRole(s, way).length || (only && way !== only)) continue;
    const kinds = offered(s.seed).filter((id) => !isMachine(id) && partDef(id).way === way && (s.run.parts[id] ?? 0) > 0);
    const pick = kinds.filter((id) => (s.run.parts[id] ?? 0) < ENOUGH).sort((a, b) => (s.run.parts[a] ?? 0) - (s.run.parts[b] ?? 0))[0];
    s = pick ? startPart(s, pick) : stopLine(s, way);
  }
  return s;
}
const ENOUGH = 5;

const JOBS: Record<string, CampJob[]> = { any: ['crafter', 'trader', 'ranger', 'armorer'], machine: ['armorer', 'trader', 'crafter', 'ranger'] };

/** Fills camp jobs, each with whoever at home is best at it. */
function man(s: RunEcon, jobs: CampJob[]): RunEcon {
  for (const job of jobs) {
    const home = s.people.filter((x) => x.job === 'free' || typeof x.job === 'number');
    // Someone has to feed camp.
    if (personOn(s, job) || home.length < 2) continue;
    const use = CAMP_JOB_USES[job];
    s = giveJob(s, home.reduce((a, b) => (b.attributes[use] > a.attributes[use] ? b : a)).id, job) as RunEcon;
  }
  return s;
}

function manage(s: RunEcon, style: Style): RunEcon {
  while (s.run.news.length) s = toldNews(s);
  if (style.jobs !== false && !isHushed(s)) {
    const all = JOBS[style.only ?? 'any'] ?? JOBS.any;
    let jobs = style.first ? [style.first, ...all.filter((x) => x !== style.first)] : all;
    // Told which role to favor, it mans the Trader, who says which role suits this giant, then the roles with whoever is not
    // out but for one to feed camp, then the other camp jobs. Else the camp jobs come first and the roles get who is left.
    s = style.spare ? man(lines(share(man(s, ['trader']), style.spare), style.only), jobs) : lines(share(man(s, jobs), 'even'), style.only);
  }
  const mine = (id: PartId) => !style.only || partDef(id).way === style.only;
  s = invite(s);
  if (canBuyPart(s)) s = buyPart(s);
  if (!s.run.work && (hasCounter(s) || style.only)) {
    const pick = offered(s.seed).filter((id) => mine(id) && !onRole(s, partDef(id).way).length && canStart(s, id)).sort((a, b) => (s.run.parts[a] ?? 0) - (s.run.parts[b] ?? 0))[0];
    if (pick) s = startPart(s, pick);
  }
  if ((!style.only || style.only === 'machine') && !isHushed(s)) {
    const known = plans(s).sort((a, b) => MACHINES.indexOf(a) - MACHINES.indexOf(b));
    for (const id of [...known, ...known]) if (canBuildMachine(s, id) && (atCamp(s) || (isAwake(s) && nearsIn(s, s.at) !== null))) s = buildMachine(s, id);
  }
  return style.defends === false ? s : defendAll(s);
}

/** Defenses for every outpost near the giant's way, the strongest camp can pay for, soonest needed first. Silk is left to the weavers. */
function defendAll(s: RunEcon): RunEcon {
  const due = s.outposts.map((at) => ({ at, n: isAwake(s) ? nearsIn(s, at) : null })).filter((x) => x.n !== null).sort((a, b) => a.n! - b.n!);
  for (const { at } of due) for (const id of ['jaws', 'horn', 'stakes'] as const) while (canDefend(s, id, at)) s = defend(s, id, at);
  return s;
}

/** An outpost at the cleared place that the giant passes soonest, but not before the defenses would stand. Null when there is none, or camp cannot pay for it. */
function alongWay(s: RunEcon, walker: Walker): Econ | null {
  if (!canPay(s, outpostCost(s)) || !squadOf(s).length) return null;
  const { at } = clearedPlaces(s).filter((p) => !s.outposts.includes(p.at) && bases(s).every((b) => hexDistance(hexOf(b), hexOf(p.at)) >= ECON.outpostGap)).map((p) => ({ at: p.at, n: nearsIn(s, p.at) })).filter((x) => x.n !== null && x.n > 1).sort((a, b) => a.n! - b.n!)[0] ?? {};
  if (at === undefined) return null;
  const there = walker.walkTo(s, at);
  return there.at === at && !outpostBlock(there) ? buildOutpost(there) : null;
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
  const shop = shopFor(style, walker);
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
    if (style.awake === 'outposts' && isAwake(s)) {
      const there = alongWay(s, walker);
      if (there) {
        s = follow(there);
        continue;
      }
    }
    if ((style.awake === 'prepare' || style.awake === 'outposts') && isAwake(s)) {
      const home = atCamp(s) ? s : follow(walker.walkTo(s, worldOf(s.seed).camp));
      s = atCamp(home) ? follow(rest(shop?.(home) ?? home, 1)) : follow(rest(home, 1));
      if (home === s) s = follow(walker.turn(s, { shop }));
      continue;
    }
    const next = walker.turn(s, { shop });
    s = follow(next);
    if (!outpostBlock(s) && isAwake(s) && nearsIn(s, s.at) !== null) s = follow(buildOutpost(s));
  }
  return s;
}

export const report = (s: RunEcon) => {
  const o = s.run.over;
  return `${s.seed} ${o ? (o.won ? `${o.how} by ${o.way} ${o.camp ? 'camp' : 'outpost'}` : 'lost') : 'open'} day ${dayOf(s)} people ${s.people.length} tries ${s.run.tries.length} health ${s.run.health} calm ${s.run.calm} places ${Object.keys(s.holdings).length} of ${worldOf(s.seed).places.length} trampled ${s.run.trampled.length} stores ${amountsText(s.stores)}`;
};
