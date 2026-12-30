import { ECON, amountsText, type Cost, type ResId } from '../../econ/data';
import {
  atBase, atCamp, bank, canPay, clearedPlaces, dayOf, elapse, healthNow, hexLine, isCleared, isHungry, isOver, leavePerson, nameOf, newEcon, personOn, rest, squadOf, working, type Econ,
} from './rules';
import { whereOf } from '../../econ/advisor';
import { ordersOf } from '../../econ/economy';
import { armorOf, leave } from '../../econ/inside';
import { hexOf, spotOnPage, worldOf, type Place } from '../../econ/world';
import { hexDistance } from '../../hex/hex';
import { createRng } from '../../rng';
import type { Person } from '../../econ/people';
import { DEFENSE_ROOM, defenseDef, type Defense, type DefenseId } from './defenses';
import { splitGround } from './iron';
import { FIGHT, isBeaten, strike, struck, type Block, type Foe, type Strike } from './fight';
import { INVENTED, MACHINES, WAYS, findAt, isMachine, leanOf, offered, partDef, type MachineId, type PartId, type Way } from './parts';
import { lineRate, onRole, roleFor, trainRoles } from './roles';
import { ROOMY } from './roomy';

// The living giant's side of a run, kept beside the game's own state: when it wakes, the way it walks to camp and what it
// tramples, the parts and machines set against it, what four jobs at camp learn about it, and each try to stop it.
// follow() catches all of this up with the game's clock after anything the player does. No drawing here.

export type NatureId = 'hide' | 'breaker' | 'mender' | 'restless' | 'wide';
export type GiantKind = 'mossback' | 'titan' | 'rootstag' | 'burrowback' | 'puffwarden';
export const NATURES: Record<GiantKind, { name: string; nature: NatureId; does: string }> = {
  mossback: { name: 'The Walking Hill', nature: 'hide', does: `Thick hide: every hit does ${FIGHT.hide} less` },
  titan: { name: 'The Crowned Ridge', nature: 'breaker', does: 'Long arms: it breaks a machine after every strike' },
  rootstag: { name: 'The Old Stag', nature: 'mender', does: 'It mends: 4% of its health comes back every day' },
  burrowback: { name: 'The Rolling Fort', nature: 'restless', does: 'Restless: 10% of its calm wears off every day' },
  puffwarden: { name: 'The Drifting Bloom', nature: 'wide', does: 'Wide blows: each one falls on 2 places in the row' },
};
const KINDS = Object.keys(NATURES) as GiantKind[];

export const RUN = {
  /** Days from the first zoom out until it wakes, and the last day it can sleep to. */
  wakeAfter: 5,
  wakeDay: 25,
  walkDays: 25,
  /** Hexes from an outpost at which a team can try it, and from its feet to what it tramples. */
  reach: 5,
  tramples: 1,
  /** People in a team: from an outpost, and at camp before the guest hut's levels. */
  team: { outpost: 3, camp: 5 },
  strikes: { outpost: 3, camp: 5 },
  health: 7200,
  need: 6000,
  /** What a blow does where it falls, and what everyone else up close takes. */
  blow: { outpost: 5, camp: 6, near: 1 },
  /** Turns a try takes, and turns until the next one can start. */
  tryTurns: 50,
  againTurns: 200,
  mends: 0.04,
  calmWears: 0.1,
  /** Cleared places and tries two people have been through together before they are friends. */
  friendAfter: 5,
  machine: {
    ballista: { cost: { wood: 16, bone: 4 }, days: 4 },
    thrower: { cost: { stone: 18, wood: 8 }, days: 4 },
    snare: { cost: { fiber: 14, silk: 4 }, days: 3 },
    ram: { cost: { wood: 10, iron: 8, heartwood: 4 }, days: 6 },
    pot: { cost: { stone: 8, spores: 8, iron: 4 }, days: 4 },
    gong: { cost: { iron: 10, heartwood: 2 }, days: 5 },
    loom: { cost: { fiber: 10, silk: 8, heartwood: 8 }, days: 5 },
  } as Record<MachineId, { cost: Cost; days: number }>,
  /** Machines that fit at an outpost, and at camp. */
  room: { outpost: 2, camp: 3 },
  make: { fight: { bone: 4, stone: 4 }, silk: { silk: 4, fiber: 4 }, machine: { wood: 8, bone: 2 } } as Record<Way, Cost>,
  /** Each point of the right attribute adds this share a day: a part made, a kind studied, the weakness learned. */
  makeRate: 1 / 18,
  studyRate: 1 / 9,
  learnRate: 1 / 32,
  /** Kinds to study for the counter, and what it does to the giant's blows. */
  studies: 4,
  counterBlow: 0.5,
  /** What each point of an Engineer's Wits adds to how fast machines are built. */
  buildMore: 0.15,
  /** Days ahead the Ranger sees with 1 Agility, and for each point more. A day on the job adds one more. */
  ranger: { first: 2, more: 1.5 },
  price: { everyday: 10, part: 4 },
};

/** What the people in one role are making. The materials of the part in hand are taken when it is begun. */
export interface Line {
  part: PartId;
  worked: number;
  paid: boolean;
}
export interface Machine {
  id: MachineId;
  /** The hex of the base it stands at. */
  at: number;
  /** Days of work left. */
  left: number;
}
export interface News {
  title: string;
  lines: string[];
  /** Where it opens: the giant's page, or this place's card. */
  go?: boolean;
  place?: number;
  /** News of where it is: the button leads to it on the map first, and a tap there opens the page. */
  map?: boolean;
}
export interface Fight {
  /** The base's hex. */
  at: number;
  camp: boolean;
  /** Strikes left. */
  left: number;
  /** Who and what stands in the row, from left to right: people by id, machines as "m" and their number in Run.machines. */
  row: string[];
  /** Places in the line of people, from 0, that the next blow falls on. */
  watch: number[];
  /** Health lost in this try. */
  lost: number;
  /** Who fell. */
  fell: string[];
  said: string;
  /** How the giant stood when the team went at it. */
  from: { health: number; calm: number };
}
export interface Over {
  won: boolean;
  /** Won: it fell or it was steered away, and by which way most of it was done. */
  how?: 'down' | 'steered';
  way?: Way;
  camp: boolean;
  day: number;
  /** The outposts' defenses finished it, with no team there. */
  outposts?: boolean;
}
export interface Run {
  /** The turn of the first zoom out, and the turn the giant woke. */
  named?: number;
  woke?: number;
  kind: GiantKind;
  /** Its way, hex by hex, and how far along it the game has followed. */
  path: number[];
  done: number;
  arrived: boolean;
  health: number;
  calm: number;
  poison: number;
  by: Record<Way, number>;
  tries: { day: number; at: number; camp: boolean; harm: number; calm: number }[];
  /** The turn from which it can be tried again. */
  again: number;
  fight: Fight | null;
  /** The day up to which jobs have been counted. */
  day: number;
  /** How many of each part camp has, with those in people's hands. Machines: 1 for a plan. */
  parts: Partial<Record<PartId, number>>;
  /** Every find, in order. */
  finds: { id: PartId; place: number; turn: number }[];
  searched: number[];
  /** The two parts each person carries. */
  hold: Record<string, (PartId | null)[]>;
  /** The order people stand in. */
  line: string[];
  bonds: Record<string, number>;
  machines: Machine[];
  /** The Crafter's: a part being made, how far along, the kinds studied, and how far the next one is. */
  work: PartId | null;
  worked: number;
  /** The roles', one for each way. */
  lines: Partial<Record<Way, Line>>;
  studied: PartId[];
  studying: number;
  /** How far the Trader is with the weakness, and days the Ranger has watched. */
  heard: number;
  watched: number;
  /** The last visitor whose part was bought. */
  bought: number;
  trampled: number[];
  news: News[];
  over: Over | null;
  /** Those who have been asked what they carry and wear. Left out, nobody is asked. */
  geared?: string[];
  /** What outposts have built against it (defenses.ts). Left out in notes from before there were any. */
  defenses?: Defense[];
  /** All the defenses have done so far, and what they did on the last day they worked. */
  held?: { harm: number; calm: number; silk: number };
  struck?: { day: number; harm: number; calm: number; silk: number };
  /** The quarry whose tunnel opened when it woke, or -1 when camp had iron without it. */
  split?: number;
  /** The hex the living giant lies on, from the day camp hears it breathing until it wakes. */
  lair?: number;
  /** A visitor is at camp, and after they go, whether the Trader still has to be told what the next one should bring. */
  hosted?: boolean;
  askOrder?: boolean;
}
export interface RunEcon extends Econ {
  run: Run;
}

export const newRun = (seed: number): RunEcon => ({
  ...newEcon(seed),
  tune: ROOMY,
  run: {
    kind: KINDS[Math.floor(createRng(seed * 41 + 17)() * KINDS.length)], path: [], done: 0, arrived: false, health: RUN.health, calm: 0, poison: 0, by: { fight: 0, silk: 0, machine: 0 }, tries: [], again: 0, fight: null, day: 1,
    parts: {}, finds: [], searched: [], hold: {}, line: [], bonds: {}, machines: [], work: null, worked: 0, lines: {}, studied: [], studying: 0, heard: 0, watched: 0, bought: -1, trampled: [], news: [], over: null, defenses: [],
  },
});

/** The run as the player starts it: nobody has a job yet, so nobody is in the squad. */
export function openRun(seed: number): RunEcon {
  const s = newRun(seed);
  return { ...s, people: s.people.map((x) => ({ ...x, job: 'free' as const })), jobless: s.people.map((x) => x.id), run: { ...s.run, geared: [] } };
}

const change = (s: RunEcon, more: Partial<Run>): RunEcon => ({ ...s, run: { ...s.run, ...more } });
/** A line in the Journal. */
const log = (s: RunEcon, text: string, place?: number): RunEcon => ({ ...s, log: [...s.log, { day: dayOf(s), text, place }] });
const tell = (s: RunEcon, title: string, ...lines: string[]): RunEcon => change(log(s, [title, ...lines].map((x) => (/[.!?]$/.test(x) ? x : `${x}.`)).join(' ')), { news: [...s.run.news, { title, lines, go: true }] });
/** News of where it is: its button leads to the giant on the map first. */
const tellWhere = (s: RunEcon, title: string, ...lines: string[]): RunEcon => {
  const next = tell(s, title, ...lines);
  return change(next, { news: next.run.news.map((n, i) => (i === next.run.news.length - 1 ? { ...n, map: true } : n)) });
};
/** Where the living giant is on the map: its lair until it wakes, then wherever it has walked. Nobody knows before camp hears of it. */
export const giantSpot = (s: RunEcon): number | undefined => (s.run.woke !== undefined ? s.run.path[s.run.done] : s.run.lair);
export const toldNews = (s: RunEcon): RunEcon => change(s, { news: s.run.news.slice(1) });

/** Before the first zoom out, or before one stands up, nobody knows what the parts are for: no roles, no work on them. */
export const isHushed = (s: Econ) => {
  const { run } = s as Partial<RunEcon>;
  return !!run && run.named === undefined && run.woke === undefined;
};
export const isAwake = (s: RunEcon) => s.run.woke !== undefined;
export const natureOf = (s: RunEcon) => NATURES[s.run.kind];
export const hasCounter = (s: RunEcon) => s.run.studied.length >= RUN.studies;
export const knowsWeak = (s: RunEcon) => s.run.heard >= 1;
/** What it is weak to: more often than not what the map leans to. */
export const weakOf = (seed: number): Way => {
  const rng = createRng(seed * 17 + 401);
  return rng() < 0.5 ? leanOf(seed) : WAYS[Math.floor(rng() * 3)];
};
/** Before anyone knows the weakness: the two ways it may be, the true one among them. */
export const hintOf = (seed: number): Way[] => {
  const wrong = WAYS.filter((w) => w !== weakOf(seed));
  const out = wrong[Math.floor(createRng(seed * 29 + 77)() * wrong.length)];
  return WAYS.filter((w) => w !== out);
};
/** What the kind it is weak to counts for: more for each person in the role that makes it. */
export const weakTimes = (s: RunEcon) => FIGHT.weak + FIGHT.helper * onRole(s, weakOf(s.seed)).length;
/** What it is weak to, what that counts for now, and what one more person in the suiting role would make it. */
export function weakLine(s: RunEcon): string {
  const way = weakOf(s.seed);
  const { name } = roleFor(way);
  const n = onRole(s, way).length;
  const now = `${WAY_WORDS[way]} do ${weakTimes(s)}x to this giant${n ? ` with ${n} ${name}${n > 1 ? 's' : ''}` : ''}.`;
  return `${now} ${n ? n + 1 : `1 ${name}`} would make it ${weakTimes(s) + FIGHT.helper}x.`;
}
export const foeOf = (s: RunEcon): Foe => ({
  health: s.run.health, most: RUN.health, calm: s.run.calm, need: RUN.need, poison: s.run.poison, nature: hasCounter(s) ? null : natureOf(s).nature, weak: knowsWeak(s) ? weakOf(s.seed) : null, weakTimes: weakTimes(s),
});

// ---- its walk ----

/** The day it wakes, or null while only the last day is known. */
export const wakeTurn = (s: RunEcon) => Math.min((RUN.wakeDay - 1) * ECON.turnsPerDay, s.run.named === undefined ? Infinity : s.run.named + RUN.wakeAfter * ECON.turnsPerDay);
export const wakesIn = (s: RunEcon) => (s.run.named === undefined ? null : Math.max(0, (wakeTurn(s) - s.turn) / ECON.turnsPerDay));

/** From where it lies to camp, by way of a few places in between, over any ground. */
function pathFrom(seed: number, start: number): number[] {
  const { camp, places } = worldOf(seed);
  const rng = createRng(seed * 23 + 9);
  const [a, b] = [spotOnPage(start), spotOnPage(camp)];
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  const stops = [start];
  for (const t of [0.25, 0.5, 0.75]) {
    const off = (rng() * 2 - 1) * 9;
    const want = { x: a.x + (b.x - a.x) * t - ((b.y - a.y) / long) * off, y: a.y + (b.y - a.y) * t + ((b.x - a.x) / long) * off };
    const far = (p: Place) => Math.hypot(spotOnPage(p.at).x - want.x, spotOnPage(p.at).y - want.y);
    stops.push(places.filter((p) => p.spot).reduce((x, p) => (far(p) < far(x) ? p : x)).at);
  }
  stops.push(camp);
  const { layout } = worldOf(seed).board;
  const out: number[] = [start];
  for (let i = 1; i < stops.length; i++) out.push(...hexLine(hexOf(stops[i - 1]), hexOf(stops[i])).slice(1).map((h) => layout.index(h.q, h.r)));
  return out.filter((h) => h >= 0);
}
const turnsPerStep = (s: RunEcon) => (RUN.walkDays * ECON.turnsPerDay) / Math.max(1, s.run.path.length - 2);
/** Steps along its way by some turn. It stops at the edge of camp. */
const stepAt = (s: RunEcon, turn: number) => Math.min(s.run.path.length - 2, Math.floor((turn - s.run.woke!) / turnsPerStep(s)));
/** The hex it stands on. */
export const giantHex = (s: RunEcon) => s.run.path[s.run.done];
export const daysToCamp = (s: RunEcon) => Math.max(0, ((s.run.path.length - 2) * turnsPerStep(s) - (s.turn - s.run.woke!)) / ECON.turnsPerDay);
const apart = (a: number, b: number) => hexDistance(hexOf(a), hexOf(b));

/** Days ahead the Ranger can say where it goes. None without one. Infinity: the whole way. */
export function seesAhead(s: RunEcon): number {
  const who = personOn(s, 'ranger');
  if (!who) return 0;
  const days = RUN.ranger.first + (who.attributes.agility - 1) * RUN.ranger.more + s.run.watched;
  return days >= RUN.walkDays ? Infinity : days;
}
/** The hexes it will walk, as far as the Ranger knows. Before it wakes nobody knows where from. */
export function pathAhead(s: RunEcon): number[] {
  if (!isAwake(s) || !seesAhead(s)) return [];
  const steps = Math.floor((seesAhead(s) * ECON.turnsPerDay) / turnsPerStep(s));
  return s.run.path.slice(s.run.done + 1, Number.isFinite(steps) ? s.run.done + 1 + steps : undefined);
}
/** Days until it comes near a base, by what the Ranger sees. Null: not on the way as far as anyone knows. */
export function nearsIn(s: RunEcon, base: number): number | null {
  const ahead = pathAhead(s);
  const i = ahead.findIndex((h) => apart(h, base) <= RUN.reach);
  return apart(giantHex(s), base) <= RUN.reach ? 0 : i < 0 ? null : ((i + 1) * turnsPerStep(s)) / ECON.turnsPerDay;
}

/** Days until it walks over a base, by what the Ranger sees. Null: it does not, as far as anyone knows. */
export function walksOverIn(s: RunEcon, base: number): number | null {
  const i = pathAhead(s).findIndex((h) => apart(h, base) <= RUN.tramples);
  return i < 0 ? null : ((i + 1) * turnsPerStep(s)) / ECON.turnsPerDay;
}

/** The farthest giant nobody has beaten, which is the one that turns out to be alive. */
function lairOf(s: RunEcon): Place {
  const { places, camp } = worldOf(s.seed);
  const lying = places.filter((p) => p.corpse !== undefined && !isCleared(s, p) && s.at !== p.at && s.inside?.place !== p.id);
  return (lying.length ? lying : places).reduce((a, p) => (apart(p.at, camp) > apart(a.at, camp) ? p : a));
}
/** Nothing is left there to go into: the hill is the giant itself. */
const without = (s: RunEcon, p: Place) => (s.run.trampled.includes(p.id) ? s.run.trampled : [...s.run.trampled, p.id]);

function wake(s: RunEcon): RunEcon {
  const { places } = worldOf(s.seed);
  const start = places.find((p) => p.at === s.run.lair) ?? lairOf(s);
  const next = change(s, { woke: s.turn, named: s.run.named ?? s.turn, lair: start.at, path: pathFrom(s.seed, start.at), done: 0, trampled: without(s, start) });
  const { name, does } = natureOf(s);
  return tellWhere(next, `${name} wakes`, 'Far off, a hill stands up. This giant is alive, and it is walking toward camp.', `${does}.`, `It will be here in about ${RUN.walkDays} days, and it flattens what it walks over.`);
}

/** What is under its feet is gone: places with their Keepers' work, and outposts. */
function trample(s: RunEcon, hex: number): RunEcon {
  const { places } = worldOf(s.seed);
  const near = (at: number) => apart(at, hex) <= RUN.tramples;
  for (const p of places) {
    if (!p.spot || !near(p.at) || s.run.trampled.includes(p.id) || s.inside?.place === p.id) continue;
    const held = isCleared(s, p);
    const { [p.id]: _, ...holdings } = s.holdings;
    const { [p.id]: __, ...depths } = s.depths;
    const who = personOn(s, p.id);
    s = change({ ...s, holdings, depths, people: s.people.map((x) => (x === who ? { ...x, job: 'free' as const } : x)) }, { trampled: [...s.run.trampled, p.id] });
    if (held) s = tell(s, `${nameOf(s, p)} trampled`, `The giant walked over it, and nothing is left.${who ? ` ${who.name} ran to camp.` : ''}`);
  }
  for (const at of s.outposts) {
    if (!near(at)) continue;
    s = change({ ...s, outposts: s.outposts.filter((o) => o !== at) }, { machines: s.run.machines.filter((m) => m.at !== at), defenses: defensesOf(s).filter((d) => d.at !== at) });
    s = tell(s, 'An outpost is gone', 'The giant walked through it. The crew got away.');
  }
  return s;
}

// ---- parts ----

export const partsOwned = (s: RunEcon, id: PartId) => s.run.parts[id] ?? 0;
const holding = (s: RunEcon, id: PartId) => Object.values(s.run.hold).flat().filter((x) => x === id).length;
/** Parts nobody carries. */
export const spare = (s: RunEcon, id: PartId) => partsOwned(s, id) - holding(s, id);
/** Every kind of part camp has that is carried. */
export const carriedKinds = (s: RunEcon) => offered(s.seed).filter((id) => !isMachine(id) && partsOwned(s, id) > 0);
export const plans = (s: RunEcon): MachineId[] => MACHINES.filter((id) => partsOwned(s, id) > 0 || (INVENTED.includes(id) && !isHushed(s)));
const gain = (s: RunEcon, id: PartId) => change(s, { parts: { ...s.run.parts, [id]: isMachine(id) ? 1 : partsOwned(s, id) + 1 } });
export const holdOf = (s: RunEcon, id: string): (PartId | null)[] => s.run.hold[id] ?? [null, null];

/** How many finds lie in a place: 2 in a giant, 1 where it is dangerous, and none in the easy places near camp. */
export const findsIn = (s: RunEcon, p: Place) => (s.run.searched.includes(p.id) ? 0 : p.corpse !== undefined ? 2 : p.danger >= ECON.hardDanger ? 1 : 0);

const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const isFriends = (s: RunEcon, a: string, b: string) => (s.run.bonds[pair(a, b)] ?? 0) >= RUN.friendAfter;
function together(s: RunEcon, ids: string[]): RunEcon {
  const bonds = { ...s.run.bonds };
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => (bonds[pair(a, b)] = (bonds[pair(a, b)] ?? 0) + 1)));
  const name = (id: string) => s.people.find((x) => x.id === id)?.name;
  const made = Object.keys(bonds).filter((k) => bonds[k] >= RUN.friendAfter && (s.run.bonds[k] ?? 0) < RUN.friendAfter);
  return made.reduce((n, k) => log(n, `${k.split('|').map(name).join(' and ')} are friends now.`), change(s, { bonds }));
}

/** Newly cleared places give up their finds, and whoever cleared them knows each other better. */
function search(s: RunEcon): RunEcon {
  for (const p of clearedPlaces(s)) {
    if (s.run.searched.includes(p.id)) continue;
    const n = findsIn(s, p);
    for (let i = 0; i < n; i++) {
      const id = findAt(s.seed, s.run.finds.length);
      s = log(change(gain(s, id), { finds: [...s.run.finds, { id, place: p.id, turn: s.turn }] }), `Found: ${partDef(id).name}${isMachine(id) ? ' plan' : ''}.`, p.id);
    }
    s = together(change(s, { searched: [...s.run.searched, p.id] }), squadOf(s).map((x) => x.id));
    if (p.corpse !== undefined && s.run.named === undefined) {
      s = change(s, { named: s.turn });
      if (!isAwake(s)) {
        const lair = lairOf(s);
        s = change(s, { lair: lair.at, trampled: without(s, lair) });
        s = tellWhere(s, 'One of them is breathing', 'Now that camp knows what the hills are, everyone looks at them again. One far off rises and falls, very slowly.', `It will wake in about ${Math.max(1, Math.round(wakesIn(s)!))} days. What the squad has been finding came from giants, and may stop one.`);
      }
    }
  }
  return s;
}

/** The part a visitor sells next to their own goods, for what they want. Null once it is bought. */
export function saleOf(s: RunEcon): { id: PartId; cost: Cost } | null {
  const v = s.visitor;
  if (!v || s.run.bought === s.visits) return null;
  const kinds = offered(s.seed).filter((id) => !isMachine(id));
  const id = kinds[Math.floor(createRng(s.seed * 11 + s.visits * 389 + 1)() * kinds.length)];
  return { id, cost: { [v.want]: ['food', 'wood', 'stone', 'fiber'].includes(v.want) ? RUN.price.everyday : RUN.price.part } };
}
const spend = (s: RunEcon, cost: Cost): RunEcon => {
  const stores = { ...s.stores };
  for (const [r, n] of Object.entries(cost) as [ResId, number][]) stores[r] -= n;
  return { ...s, stores };
};
export const canBuyPart = (s: RunEcon) => !!saleOf(s) && (atCamp(s) || !!personOn(s, 'trader')) && canPay(s, saleOf(s)!.cost);
export function buyPart(s: RunEcon): RunEcon {
  if (!canBuyPart(s)) return s;
  const { id, cost } = saleOf(s)!;
  return log(change(gain(spend(s, cost), id), { bought: s.visits }), `Bought: ${partDef(id).name} for ${amountsText(cost)}.`);
}

/**
 * Making a part of a kind camp has seen. With people in the role for its way it goes to their line, which goes on making
 * it until it is stopped. Else the Crafter makes one. What it is made of is taken when it is begun.
 */
export function canStart(s: RunEcon, id: PartId): boolean {
  if (isMachine(id) || partsOwned(s, id) < 1) return false;
  const { way } = partDef(id);
  if (!onRole(s, way).length) return !s.run.work && !!personOn(s, 'crafter') && canPay(s, RUN.make[way]);
  const line = s.run.lines[way];
  // Changing what a line makes costs nothing: every part of a way is made of the same.
  return line?.part !== id && (!!line?.paid || canPay(s, RUN.make[way]));
}
export function startPart(s: RunEcon, id: PartId): RunEcon {
  if (!canStart(s, id)) return s;
  const { way } = partDef(id);
  if (!onRole(s, way).length) return change(spend(s, RUN.make[way]), { work: id, worked: 0 });
  const line = s.run.lines[way];
  const paid = line?.paid ? s : spend(s, RUN.make[way]);
  return change(paid, { lines: { ...s.run.lines, [way]: { part: id, worked: line?.worked ?? 0, paid: true } } });
}
/** Stops a line, and puts back what the part in hand was made of. */
export function stopLine(s: RunEcon, way: Way): RunEcon {
  const line = s.run.lines[way];
  if (!line) return s;
  const { [way]: _, ...lines } = s.run.lines;
  const stores = { ...s.stores };
  if (line.paid) for (const [r, n] of Object.entries(RUN.make[way]) as [ResId, number][]) stores[r] += n;
  return change({ ...s, stores }, { lines });
}

/** A day of each line. */
function makeLines(s: RunEcon): RunEcon {
  for (const way of WAYS) {
    let line = s.run.lines[way];
    const work = lineRate(s, way);
    if (!line || !work) continue;
    if (!line.paid) {
      if (!canPay(s, RUN.make[way])) continue;
      s = spend(s, RUN.make[way]);
      line = { ...line, paid: true, worked: 0 };
    }
    let worked = line.worked + work;
    let paid = true;
    let made = 0;
    while (paid && worked >= 1) {
      s = gain(s, line.part);
      made++;
      worked -= 1;
      paid = canPay(s, RUN.make[way]);
      if (paid) s = spend(s, RUN.make[way]);
    }
    if (made) s = log(s, `The ${roleFor(way).name.toLowerCase()}s made ${made} ${partDef(line.part).name.toLowerCase()}.`);
    s = change(s, { lines: { ...s.run.lines, [way]: { ...line, worked: paid ? worked : 0, paid } } });
  }
  return s;
}
/** Whether a role has something to work on. */
export const roleBusy = (s: RunEcon, way: Way) => !!s.run.lines[way]?.paid || (way === 'machine' && s.run.machines.some((m) => m.left > 0));

export const roomAt = (s: RunEcon, base: number) => (base === worldOf(s.seed).camp ? RUN.room.camp : RUN.room.outpost) - s.run.machines.filter((m) => m.at === base).length;
export const canBuildMachine = (s: RunEcon, id: MachineId) => atBase(s) && !s.run.arrived && plans(s).includes(id) && roomAt(s, s.at) > 0 && canPay(s, RUN.machine[id].cost);
export function buildMachine(s: RunEcon, id: MachineId): RunEcon {
  if (!canBuildMachine(s, id)) return s;
  return log(change(spend(s, RUN.machine[id].cost), { machines: [...s.run.machines, { id, at: s.at, left: RUN.machine[id].days }] }), `Work on a ${partDef(id).name.toLowerCase()} began.`);
}
// ---- outpost defenses ----

export const defensesOf = (s: RunEcon, at?: number): Defense[] => (s.run.defenses ?? []).filter((d) => at === undefined || d.at === at);
export const defenseRoom = (s: RunEcon, at: number) => DEFENSE_ROOM - defensesOf(s, at).length;
/** An outpost's crew builds, so it can be ordered from anywhere. */
export const canDefend = (s: RunEcon, id: DefenseId, at: number) => !isHushed(s) && !s.run.arrived && !s.run.over && s.outposts.includes(at) && defenseRoom(s, at) > 0 && canPay(s, defenseDef(id).cost);
export function defend(s: RunEcon, id: DefenseId, at: number): RunEcon {
  if (!canDefend(s, id, at)) return s;
  const { cost, days, name } = defenseDef(id);
  return log(change(spend(s, cost), { defenses: [...defensesOf(s), { id, at, left: days }] }), `Work on ${name.toLowerCase()} began at an outpost.`);
}
/** Takes one down for good, to make room. */
export function takeDown(s: RunEcon, d: Defense): RunEcon {
  return change(s, { defenses: defensesOf(s).filter((x) => x !== d) });
}

/** A day of the defenses: work on new ones, and what those in reach of the giant do to it. They count as they are, whatever it is weak to. */
function guard(s: RunEcon, rate: number): RunEcon {
  const ready = defensesOf(s).filter((d) => !d.left);
  s = change(s, { defenses: defensesOf(s).map((d) => ({ ...d, left: Math.max(0, d.left - rate) })) });
  if (!isAwake(s) || s.run.arrived) return s;
  const near = ready.filter((d) => apart(giantHex(s), d.at) <= RUN.reach).map((d) => defenseDef(d.id));
  if (!near.length) return s;
  const all = (of: 'harm' | 'calm' | 'silk') => near.reduce((n, d) => n + (d[of] ?? 0), 0);
  const did = { harm: all('harm'), calm: all('calm'), silk: all('silk') };
  const held = s.run.held ?? { harm: 0, calm: 0, silk: 0 };
  const first = !s.run.held;
  s = change(bank(s, { silk: did.silk }) as RunEcon, {
    health: Math.max(0, s.run.health - did.harm), calm: s.run.calm + did.calm, struck: { day: s.run.day, ...did },
    held: { harm: held.harm + did.harm, calm: held.calm + did.calm, silk: held.silk + did.silk },
  });
  s = log(s, `Outposts: ${didText(did)}.`);
  const beaten = isBeaten(foeOf(s));
  if (beaten) return log(change(s, { over: { won: true, how: beaten, camp: false, day: s.run.day, outposts: true } }), beaten === 'down' ? `${natureOf(s).name} is down.` : `${natureOf(s).name} turned away, and walks with you now.`);
  return first ? tell(s, 'The outposts are at work', `The giant is in reach of your defenses. Today: ${didText(did)}.`, `They work every day it is within ${RUN.reach} hexes, with nobody there.`) : s;
}
/** "240 harm, 90 calm, 2 silk", without what is none. */
export const didText = (x: { harm?: number; calm?: number; silk?: number }) => (['harm', 'calm', 'silk'] as const).filter((k) => x[k]).map((k) => `${x[k]} ${k}`).join(', ');

/** When it has stood up: iron for whoever has none (iron.ts). */
function split(s: RunEcon): RunEcon {
  const found = splitGround(s, s.run.path, RUN.tramples);
  if (!found) return change(s, { split: -1 });
  const { place, steps } = found;
  s = change(found.s, { split: place.id });
  const held = isCleared(s, place);
  const text = [`The ground shook when it stood up, and a tunnel lies open under the quarry. There is iron in it.`, `${whereOf(s, place, steps)}, and off the giant's way. ${held ? 'The squad has to clear the tunnel.' : 'The squad has to clear the quarry first, and then the tunnel.'}`];
  s = tell(s, 'The ground has split', ...text);
  return change(s, { news: s.run.news.map((n, i, all) => (i === all.length - 1 ? { ...n, go: false, place: place.id } : n)) });
}

export const buildRate = (s: RunEcon) => 1 + (isHungry(s) ? 0 : onRole(s, 'machine').reduce((n, x) => n + x.attributes.wits * RUN.buildMore, 0));

// ---- the days ----

/** What the next kind to study is, or null when there is none. */
export const nextStudy = (s: RunEcon): PartId | null => (hasCounter(s) ? null : (offered(s.seed).find((id) => partsOwned(s, id) > 0 && !s.run.studied.includes(id)) ?? null));

function day(s: RunEcon): RunEcon {
  s = trainRoles(s, (way) => roleBusy(s, way));
  const rate = buildRate(s);
  const ready = s.run.machines.filter((m) => m.left > 0 && m.left <= rate);
  s = change(s, { machines: s.run.machines.map((m) => ({ ...m, left: Math.max(0, m.left - rate) })) });
  for (const m of ready) s = log(s, `The ${partDef(m.id).name.toLowerCase()} is ready.`);
  s = guard(s, rate);
  if (s.run.over) return s;
  s = makeLines(s);
  const crafter = working(s, 'crafter');
  if (crafter && s.run.work) {
    const worked = s.run.worked + crafter.attributes.knack * RUN.makeRate;
    s = worked < 1 ? change(s, { worked }) : log(change(gain(s, s.run.work), { work: null, worked: 0 }), `${crafter.name} made a ${partDef(s.run.work).name.toLowerCase()}.`);
  } else if (crafter && !isHushed(s) && nextStudy(s)) {
    const studying = s.run.studying + crafter.attributes.knack * RUN.studyRate;
    if (studying < 1) s = change(s, { studying });
    else {
      s = change(s, { studied: [...s.run.studied, nextStudy(s)!], studying: 0 });
      if (hasCounter(s)) s = tell(s, 'A counter for the giant', `${crafter.name} has seen how these parts were grown, and knows how to turn them against it.`, `${isAwake(s) ? `${natureOf(s).name} has lost its strength: "${natureOf(s).does}" no longer holds.` : 'What makes this giant special will not work.'} Its blows do ${RUN.counterBlow}x.`);
    }
  }
  const trader = working(s, 'trader');
  if (trader && !isHushed(s) && !knowsWeak(s)) {
    s = change(s, { heard: Math.min(1, s.run.heard + trader.attributes.wits * RUN.learnRate) });
    if (knowsWeak(s)) s = tell(s, 'Its weakness', `${trader.name} heard it on the road, from three people who never met.`, weakLine(s));
  }
  if (isAwake(s)) {
    if (working(s, 'ranger')) s = change(s, { watched: s.run.watched + 1 });
    const { nature } = foeOf(s);
    if (nature === 'mender' && s.run.health < RUN.health) s = change(s, { health: Math.min(RUN.health, Math.round(s.run.health + RUN.health * RUN.mends)) });
    if (nature === 'restless') s = change(s, { calm: Math.floor(s.run.calm * (1 - RUN.calmWears)) });
  }
  return s;
}
export const WAY_WORDS: Record<Way, string> = { fight: 'Fight parts', silk: 'Silk parts', machine: 'Machines' };

/** The giant walks on to where it is by some turn, over whatever is in its way. */
function walk(s: RunEcon, turn: number): RunEcon {
  if (!isAwake(s) || s.run.arrived) return s;
  for (const to = stepAt(s, turn); s.run.done < to; ) {
    s = change(s, { done: s.run.done + 1 });
    s = trample(s, giantHex(s));
  }
  return s;
}

/** When a visitor goes and there is a Trader who takes orders, the player is asked what the next one should bring. */
function hosting(s: RunEcon): RunEcon {
  if (s.visitor) return s.run.hosted ? s : change(s, { hosted: true, askOrder: false });
  if (!s.run.hosted) return s;
  return change(s, { hosted: false, askOrder: !!personOn(s, 'trader') && ordersOf(s).length > 0 && !s.order });
}

/** Catches the giant and its parts up with the game. Called after everything that changes the game. */
export function follow(econ: Econ): RunEcon {
  let s = econ as RunEcon;
  if (s.run.over) return s;
  // Whoever has been given something to do is no longer waiting for it.
  if (s.jobless?.some((id) => s.people.find((x) => x.id === id)?.job !== 'free')) s = { ...s, jobless: s.jobless.filter((id) => s.people.find((x) => x.id === id)?.job === 'free') };
  s = hosting(s);
  s = search(s);
  // A run saved before the giant had a place on the map, or one told of it by the test tools, is given one.
  if (s.run.named !== undefined && !isAwake(s) && s.run.lair === undefined) {
    const lair = lairOf(s);
    s = change(s, { lair: lair.at, trampled: without(s, lair) });
  }
  while (s.run.day < dayOf(s) && !s.run.over) {
    // It has walked that far by the time the day ends, however long the squad was busy.
    s = walk(s, s.run.day * ECON.turnsPerDay);
    s = day(change(s, { day: s.run.day + 1 }));
  }
  if (s.run.over) return s;
  if (!isAwake(s) && s.turn >= wakeTurn(s)) s = wake(s);
  s = walk(s, s.turn);
  // Also in a run saved before there was any of this, with the giant already on its way.
  if (isAwake(s) && !s.run.arrived && s.run.split === undefined) s = split(s);
  if (isAwake(s) && !s.run.arrived && s.run.done >= s.run.path.length - 2) s = arrive(s);
  if (isOver(s) && !s.run.over) s = change(s, { over: { won: false, camp: false, day: dayOf(s) } });
  return s;
}

/** It is here. Everyone who was out runs home, and nothing else can be done until it is settled. */
function arrive(s: RunEcon): RunEcon {
  const { camp } = worldOf(s.seed);
  const home = s.inside ? (leave(s) as RunEcon) : s;
  return tell(change({ ...home, at: camp, prev: camp, wounds: {} }, { arrived: true }), 'The giant is at camp', 'The huts shake with every step. Everyone is home, and there is nowhere further to go.', 'Stop it here, or the camp is lost.');
}

/** Waits up to this many days, and stops when there is news of the giant or it stands at camp. */
export function waitRun(s: RunEcon, days: number, stops: (s: RunEcon) => boolean = () => false): { s: RunEcon; left: number } {
  let left = days;
  for (; left > 0 && !s.run.news.length && !s.run.arrived && !stops(s); left--) s = follow(rest(s, 1));
  return { s, left };
}

// ---- a try ----

export const teamMost = (s: RunEcon, camp: boolean) => (camp ? RUN.team.camp + s.built.hut : RUN.team.outpost);
/** Why the squad cannot try the giant from here now, or null when it can. */
export function tryBlock(s: RunEcon): string | null {
  if (!isAwake(s)) return 'It is not awake.';
  if (s.run.arrived) return null;
  if (s.inside || !s.outposts.includes(s.at)) return 'Go to an outpost near it.';
  if (apart(giantHex(s), s.at) > RUN.reach) return 'It is too far from this outpost.';
  if (s.turn < s.run.again) return 'The team needs a day before it tries again.';
  return null;
}
/** Outposts it can be tried from now. */
export const outpostsNear = (s: RunEcon) => (isAwake(s) && !s.run.arrived ? s.outposts.filter((o) => apart(giantHex(s), o) <= RUN.reach) : []);
export const readyAt = (s: RunEcon, base: number) => s.run.machines.map((m, i) => ({ ...m, i })).filter((m) => m.at === base && !m.left);

/** Who could stand in the row here: the squad at an outpost, everyone at camp. */
export const teamPool = (s: RunEcon, camp: boolean): Person[] => (camp ? s.people : squadOf(s));

function watchNext(s: RunEcon, f: Fight): number[] {
  const n = f.row.filter((x) => !isMachineKey(x)).length;
  const rng = createRng(s.seed * 83 + s.run.tries.length * 31 + f.left * 7 + 5);
  const all = Array.from({ length: n }, (_, i) => i);
  const count = foeOf(s).nature === 'wide' ? 2 : 1;
  return Array.from({ length: Math.min(n, count) }, () => all.splice(Math.floor(rng() * all.length), 1)[0]).sort();
}
export const isMachineKey = (key: string) => /^m\d+$/.test(key);

export function startTry(s: RunEcon, team: string[]): RunEcon {
  const camp = s.run.arrived;
  if (tryBlock(s) || s.run.fight) return s;
  const pool = teamPool(s, camp).map((x) => x.id);
  const who = [...new Set(team)].filter((id) => pool.includes(id)).slice(0, teamMost(s, camp));
  if (!who.length) return s;
  const f: Fight = { at: s.at, camp, left: camp ? RUN.strikes.camp : RUN.strikes.outpost, row: [...readyAt(s, s.at).map((m) => `m${m.i}`), ...who], watch: [], lost: 0, fell: [], said: '', from: { health: s.run.health, calm: s.run.calm } };
  return change(s, { fight: { ...f, watch: watchNext(s, f) } });
}

/** The row as the strike runs it. */
export function blocksOf(s: RunEcon, row: string[]): Block[] {
  const people = row.filter((x) => !isMachineKey(x));
  return row.map((key): Block => {
    if (isMachineKey(key)) return { machine: s.run.machines[Number(key.slice(1))].id };
    const i = people.indexOf(key);
    const friends = [people[i - 1], people[i + 1]].filter((x) => x && isFriends(s, x, key)).length;
    return { who: key, parts: holdOf(s, key), bond: FIGHT.friend ** friends };
  });
}
export const strikeNow = (s: RunEcon, row = s.run.fight!.row, lost = s.run.fight?.lost ?? 0): Strike => strike(foeOf(s), blocksOf(s, row), lost);

/** Whether someone stands up close: they carry a fight part. */
export const isClose = (s: RunEcon, id: string) => holdOf(s, id).some((p) => p && partDef(p).way === 'fight');
/** What the next blow would do to each in the row, after armor. */
export function blowOn(s: RunEcon, f: Fight, times = 1): Record<string, number> {
  const people = f.row.filter((x) => !isMachineKey(x));
  const hard = (f.camp ? RUN.blow.camp : RUN.blow.outpost) * times * (hasCounter(s) ? RUN.counterBlow : 1);
  return Object.fromEntries(people.map((id, i) => {
    const who = s.people.find((x) => x.id === id)!;
    if (!isClose(s, id)) return [id, 0];
    return [id, f.watch.includes(i) ? Math.max(1, Math.round(hard) - armorOf(s, who)) : RUN.blow.near];
  }));
}

export const setRow = (s: RunEcon, row: string[]): RunEcon => (s.run.fight ? change(s, { fight: { ...s.run.fight, row } }) : s);
/** Turns someone's own two parts round. */
export const turnParts = (s: RunEcon, id: string): RunEcon => change(s, { hold: { ...s.run.hold, [id]: [...holdOf(s, id)].reverse() } });
/** Puts a part in someone's hand, or takes one out. Not while the row stands. */
export function give(s: RunEcon, id: string, slot: number, part: PartId | null): RunEcon {
  if (s.run.fight || (part && (isMachine(part) || (spare(s, part) < 1 && holdOf(s, id)[slot] !== part)))) return s;
  const hold = [...holdOf(s, id)];
  hold[slot] = part;
  return change(s, { hold: { ...s.run.hold, [id]: hold } });
}
export const setHold = (s: RunEcon, hold: Run['hold']): RunEcon => (s.run.fight ? s : change(s, { hold }));

/** Everyone who is left strikes once, and the giant strikes back. */
export function doStrike(s: RunEcon): RunEcon {
  const f = s.run.fight;
  if (!f || !f.left || !f.row.length) return s;
  const hit = strikeNow(s);
  const after = struck(foeOf(s), hit);
  const by = Object.fromEntries(WAYS.map((w) => [w, s.run.by[w] + hit.by[w]])) as Run['by'];
  s = change(s, { health: after.health, calm: after.calm, poison: after.poison, by });
  const beaten = isBeaten(foeOf(s));
  if (beaten) {
    const way = WAYS.reduce((a, b) => (by[b] > by[a] ? b : a));
    s = countTry(s, f);
    return log(change(s, { fight: null, over: { won: true, how: beaten, way, camp: f.camp, day: dayOf(s) } }), beaten === 'down' ? `${natureOf(s).name} is down.` : `${natureOf(s).name} turned away, and walks with you now.`);
  }
  // The blow falls where it was looking.
  const blows = blowOn(s, f, hit.blow);
  const said: string[] = [];
  let lost = f.lost;
  const fell: string[] = [];
  for (const [id, n] of Object.entries(blows)) {
    const who = s.people.find((x) => x.id === id)!;
    const now = healthNow(s, who);
    const down = n >= now;
    lost += Math.min(n, now);
    if (down) fell.push(id);
    else if (n) s = { ...s, wounds: { ...s.wounds, [id]: (s.wounds[id] ?? 0) + n } };
    if (n > RUN.blow.near || down) said.push(down ? `${who.name} fell.` : `${who.name} lost ${n} health.`);
  }
  const people = f.row.filter((x) => !isMachineKey(x));
  if (f.watch.some((i) => people[i] && !isClose(s, people[i]))) said.push(`It could not reach ${f.watch.filter((i) => !isClose(s, people[i])).map((i) => s.people.find((x) => x.id === people[i])!.name).join(' and ')}.`);
  let row = f.row.filter((x) => !fell.includes(x));
  if (foeOf(s).nature === 'breaker') {
    const last = row.filter(isMachineKey).at(-1);
    if (last) {
      const i = Number(last.slice(1));
      said.push(`It broke the ${partDef(s.run.machines[i].id).name.toLowerCase()}.`);
      // The numbers of the machines after it move down by one.
      row = row.filter((x) => x !== last).map((x) => (isMachineKey(x) && Number(x.slice(1)) > i ? `m${Number(x.slice(1)) - 1}` : x));
      s = change(s, { machines: s.run.machines.filter((_, n) => n !== i) });
    }
  }
  for (const id of fell) s = leavePerson(s, id) as RunEcon;
  s = change(s, { hold: Object.fromEntries(Object.entries(s.run.hold).filter(([id]) => !fell.includes(id))) });
  const next: Fight = { ...f, row, left: f.left - 1, lost, fell: [...f.fell, ...fell], said: said.join(' ') || 'Its blow hit nobody.' };
  s = change(s, { fight: { ...next, watch: watchNext(s, next) } });
  const out = !row.some((x) => !isMachineKey(x));
  return out || !next.left ? endTry(s) : s;
}

const countTry = (s: RunEcon, f: Fight): RunEcon =>
  change(s, { tries: [...s.run.tries, { day: dayOf(s), at: f.at, camp: f.camp, harm: Math.max(0, f.from.health - s.run.health), calm: Math.max(0, s.run.calm - f.from.calm) }] });

/** The team steps back. At camp there is nowhere to step back to. */
export function endTry(s: RunEcon): RunEcon {
  const f = s.run.fight;
  if (!f) return s;
  s = countTry(s, f);
  if (f.camp || !s.people.length) return log(change(s, { fight: null, over: { won: false, camp: f.camp, day: dayOf(s) } }), 'The giant walked over the camp.');
  s = together(s, f.row.filter((x) => !isMachineKey(x)));
  s = log(change(s, { fight: null, again: s.turn + RUN.againTurns }), `The team tried ${natureOf(s).name}. ${f.said}`);
  // Nobody is left at the outpost: whoever is at camp goes on.
  if (!squadOf(s).length) {
    const { camp } = worldOf(s.seed);
    const next = s.people.find((x) => x.first) ?? s.people[0];
    s = tell({ ...s, at: camp, prev: camp, lead: next.id, people: s.people.map((x) => (x === next ? { ...x, job: 'trip' as const } : x)) }, 'Nobody came back', `${next.name} leads the squad now.`);
  }
  return follow({ ...elapse(s, RUN.tryTurns), wounds: atBase(s) ? {} : s.wounds });
}

export type { Strike };
