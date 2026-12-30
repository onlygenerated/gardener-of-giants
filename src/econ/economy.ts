import { armorById } from '../camp/items';
import type { KindId } from '../fight/rules';
import type { CorpseState, Inside } from '../corpse/corpse';
import { hexDistance } from '../hex/hex';
import { createRng } from '../rng';
import {
  ARTIFACTS, ECON, GIANTS, RES, SIZES, amountsText, buildingDef, resName, spotDef, type BuildingDef,
  type Amounts, type BuildingId, type Cost, type GiantDef, type ItemId, type ResId,
} from './data';
import { ARMOR, START_ARMOR, START_WEAPONS, WEAPONS, bestLoad, fits, loadPower, weaponDef, type WeaponDef } from './gear';
import { DEEPEST, FOCUSES, isSettled, dangerOf, depthDef, busyWith, exploreRate, freeArtifacts, hasFocus, hidesMore, infestRate, isOverrun, goesDeeper, depthOf, focusShare, knownLayers, layerKey, layerToClear, workedLayers, prizeOf, layerWaits, withDepth, type Focus, type Depth } from './depths';
import { EVENTS, type EventKind, type LogEntry } from './events';
import { siteExtra, bossRoomId } from './sites';
import { ATTRIBUTES, ATTRIBUTE_IDS, BASICS, CAMP_JOB_USES, GOODS, GUESTS, SKILL, SKILLS, START, VISITORS, comer, goodDef, goodsOf, skillDef, starters, visitorDef, type Attribute, type CampJob, type GoodDef, type GoodId, type Job, type Person, type SkillDef, type SkillId } from './people';
import { hexOf, nearOf, worldOf, type Place } from './world';
import type { Auto } from './squad';

// The game's rules at camp and on the map, plain data with no drawing. Every place is walked and fought through on a map
// of its own (inside.ts). The clock is in game turns, 100 to a day. Walking, every turn inside a place,
// building outposts and resting spend turns; camp menus do not. At the end of each day cleared places pay camp, camp eats, tools wear, guests come or go.
//
// There is one store of food, and it feeds everyone, at camp or out. No ground is too far for the squad. When the food
// runs out everyone hits weaker, Keepers add nothing and, after a while, guests leave.
// Camp and every outpost know the places within a day there and back. What is known of a place is in advisor.ts.
//
// Everyone at camp has a job the player gave them: out with the squad, the Keeper of a cleared place, or one of the four camp jobs.
// A cleared place gives its daily yield with nobody there, and a Keeper adds a bonus by their attributes. What people do trains them, and at 6 in an attribute they learn a skill. Who is in the squad also decides how strong it is and how well it sizes up what it finds.

export interface Holding {
  /** Days of the most it can give, taken from each thing, which is what thins a giant. */
  worked: Amounts;
}

export interface Visitor {
  id: string;
  /** The day they leave. */
  leaves: number;
  want: ResId;
  give: ResId;
  /** Trades done. See tradesLeft. */
  done: number;
  /** An artifact they have to sell. */
  artifact?: ItemId;
}

/** The squad inside a giant or an ordinary place. */
export interface Stay {
  /** The place's id, and the layer of it the squad is on: 1 but in a mine or a great tree. */
  place: number;
  level: number;
  now: Inside;
  /** The part of a turn not on the clock yet, with something that makes time inside pass slower. */
  part: number;
  /** Turns the leaders have taken since the squad went in. */
  acts: number;
  /** How things stood at the entrance, to tell afterwards what it came to. */
  since: { turn: number; log: number; people: Person[] };
  /** A whetstone has been used: everyone hits harder until the squad is out. */
  honed?: boolean;
  /** The whole giant has been shown, after its heart fell (reveal.ts). */
  revealed?: boolean;
  /** The squad's orders and what it remembers, when it goes through the place by itself (squad.ts). */
  auto?: Auto;
}

export interface Econ {
  seed: number;
  turn: number;
  /** Where the squad stands, and the hex it came from. */
  at: number;
  prev: number;
  /** 1 for each hex seen. */
  explored: Uint8Array;
  /** By place id: how well each found place was sized up, from 1 (vague) to 3 (clear). 0 for one not found. */
  read: Uint8Array;
  /** By place id: the name of who sized it up. None for the first places, which camp knows well. */
  finder: Record<number, string>;
  /** By place id: 1 for each place the squad has stood on. */
  visited: Uint8Array;
  people: Person[];
  /** Who leads the squad, by id. */
  lead: string;
  stores: Record<ResId, number>;
  /** Parts of a unit not paid or eaten yet, so small daily amounts add up. */
  owed: Record<string, number>;
  /** The place the squad is inside, if any, and how it left each layer of the ones it was in, by layerKey. */
  inside: Stay | null;
  sites: Record<string, CorpseState>;
  /** What is still in the layers the squad has been in, by layerKey. */
  left: Record<string, Amounts>;
  /** Who fell inside a place, by id. They never come again. */
  fallen: string[];
  /** Health lost, by person. A base makes everyone whole again. */
  wounds: Record<string, number>;
  /** By place id. */
  holdings: Record<number, Holding>;
  /** What is known of the layers of quarries and thickets (depths.ts), by place id. Missing for one nothing has happened in yet. */
  depths: Record<number, Depth>;
  /** Hexes with an outpost, in the order they were built. */
  outposts: number[];
  built: Record<BuildingId, number>;
  items: ItemId[];
  /** Weapons camp owns, by id. */
  weapons: string[];
  /** Weapons the player picked, by person. Someone without an entry takes the strongest there is. */
  picks: Record<string, string[]>;
  /** How many of each armor camp has, worn or not, and what each person wears, by its id in src/camp/items.ts. */
  armors: Record<string, number>;
  armor: Record<string, string>;
  /** The time out that has not taught anyone yet: how many turns, and what each of the squad used in fights, by id. */
  outing: { turns: number; did: Record<string, Attribute[]> };
  /** The weapon the player is saving for. */
  goal: string | null;
  /** Creatures seen, for the journal. */
  creatures: KindId[];
  /** Salves, bombs and torches camp owns, those with the squad too, how many of them the player wants in the bag, and what is in it on the road. */
  goods: Record<GoodId, number>;
  bag: Record<GoodId, number>;
  carry: Record<GoodId, number>;
  /** Work the Crafter has done on the next thing (GoodDef.work), and the share of the next piece the Armorer has. */
  crafting: number;
  armoring: number;
  /** What the player asked them to make. Null: the Crafter makes whichever basic thing camp is short of, the Armorer only sees to the tools. */
  making: { crafter: GoodId | null; armorer: string | null };
  /** What the Trader asked the next visitor to bring. */
  order: ResId | null;
  /** Who is at camp to trade, days since the last one left, and how many have come. */
  visitor: Visitor | null;
  quiet: number;
  visits: number;
  /** State of the tools, 100 to 0, and whether they are iron. */
  tools: number;
  ironTools: boolean;
  /** Days in a row someone has gone without food. See isHungry. */
  hungry: number;
  /** Days waited for the next guest. */
  waited: number;
  /** Numbers one game has of its own, over ECON and BUILDINGS: a full run (src/explore/run) fills its beds sooner. Never set in the game. */
  tune?: Tune;
  log: LogEntry[];
  /** Lines of the log the player has yet to be told, by index (news.ts). */
  unread: number[];
  /** Those of the first three the player has yet to give a job, where a game starts them without one (a run). */
  jobless?: string[];
}

export interface Tune {
  beds: readonly number[];
  guestEvery: number;
  visitEvery: number;
  visitEveryTrader: number;
  hut: BuildingDef['levels'];
  /** One of the two quarries nearest to camp always has a mine under it (depths.ts). */
  sureMine?: boolean;
}
export const bedsBy = (s: Econ) => s.tune?.beds ?? ECON.beds;
export const guestEvery = (s: Econ) => s.tune?.guestEvery ?? ECON.guestEvery;
export const visitEvery = (s: Econ) => (personOn(s, 'trader') ? (s.tune?.visitEveryTrader ?? ECON.visitEveryTrader) : (s.tune?.visitEvery ?? ECON.visitEvery));

const NO_OUTING: Econ['outing'] = { turns: 0, did: {} };

export function newEcon(seed: number): Econ {
  const stores = Object.fromEntries(RES.map((r) => [r.id, (ECON.startStores as Amounts)[r.id] ?? 0])) as Record<ResId, number>;
  const { camp, open, places } = worldOf(seed);
  const people = starters(seed);
  return scout({
    seed, turn: 0, at: camp, prev: camp, explored: new Uint8Array(open.length), read: new Uint8Array(places.length), finder: {}, visited: new Uint8Array(places.length), people, lead: people[0].id, stores, owed: {}, inside: null, sites: {}, left: {}, fallen: [], wounds: {}, holdings: {}, depths: {},
    outposts: [], built: { workshop: 0, forge: 0, rack: 0, hut: 0 }, items: [], weapons: START_WEAPONS, picks: {}, armors: START_ARMOR, armor: { [people[0].id]: 'paddedHide' }, outing: NO_OUTING, goal: null, creatures: [], goods: goodsOf(), bag: goodsOf(), carry: goodsOf(),
    crafting: 0, armoring: 0, making: { crafter: null, armorer: null }, order: null, visitor: null, quiet: 0, visits: 0, tools: 100, ironTools: false, hungry: 0, waited: 0, log: [], unread: [],
  }, true);
}

/** Something happened: a line in the log, and in line to be shown if its kind is (events.ts). */
export const note = (s: Econ, kind: EventKind, text: string, about: Pick<LogEntry, 'place' | 'who'> = {}): Econ => ({
  ...s,
  log: [...s.log, { day: dayOf(s), text, kind, ...about }],
  unread: EVENTS[kind] === 'stop' || EVENTS[kind] === 'banner' ? [...s.unread, s.log.length] : s.unread,
});
/** Days are counted from 1. */
export const dayOf = (s: Econ) => Math.floor(s.turn / ECON.turnsPerDay) + 1;
export const atCamp = (s: Econ) => s.at === worldOf(s.seed).camp;
export const bases = (s: Econ) => [worldOf(s.seed).camp, ...s.outposts];
/** At camp or an outpost, and not inside the place the outpost stands at. */
export const atBase = (s: Econ) => !s.inside && (atCamp(s) || s.outposts.includes(s.at));
/** Nobody is left. The game is over. */
export const isOver = (s: Econ) => !s.people.length;
export const isCleared = (s: Econ, p: Place) => !!s.holdings[p.id];
/** The squad has something to clear there: a place that is not camp's, or a new layer of one that is. */
export const needsClearing = (s: Econ, p: Place) => !isCleared(s, p) || layerWaits(s, p);
export const placeHere = (s: Econ): Place | undefined => worldOf(s.seed).places[worldOf(s.seed).placeAt[s.at]];
/** Someone went without at the end of the last day, and nothing has come in since. */
export const isHungry = (s: Econ) => s.hungry > 0 && s.stores.food <= 0;
/** What is written once when the food runs out. */
export const HUNGER_NOTE = 'The food ran out. Until there is more, the squad hits weaker and your Keepers add nothing.';
export const beds = (s: Econ) => bedsBy(s)[s.built.hut];
export const capOf = (s: Econ, id: ResId) => (id === 'food' ? ECON.foodCap[s.built.rack] : ECON.materialCap[s.built.workshop]);
export const isWorn = (s: Econ) => s.tools < ECON.wornAt;

// ---- people ----

/** Who goes out, the leader first. */
export const squadOf = (s: Econ): Person[] => s.people.filter((x) => x.job === 'trip').sort((a, b) => Number(b.id === s.lead) - Number(a.id === s.lead));
export const personOn = (s: Econ, job: Job): Person | undefined => s.people.find((x) => x.job === job);
/** The sharpest eye in the squad, who sizes up what it finds. With nobody in it yet, the sharpest at camp. */
export const sharpest = (s: Econ): Person => {
  const squad = squadOf(s);
  return (squad.length ? squad : s.people).reduce((a, b) => (b.attributes.wits > a.attributes.wits ? b : a));
};
/** How well someone sizes up a place, and reads what waits at an entrance, from 1 to 3 by their Wits. */
export const eyeOf = (who: Person): number => 1 + ECON.eyeAt.filter((n) => who.attributes.wits >= n).length;

/** What each of the squad carries: what the player picked for them, or else the strongest left, the leader choosing first. */
export function loadsOf(s: Econ, squad = squadOf(s)): { who: Person; load: WeaponDef[] }[] {
  const picked = (x: Person) => (s.picks[x.id] ?? []).filter((id) => s.weapons.includes(id));
  let owned = s.weapons.filter((id) => !squad.some((x) => picked(x).includes(id)));
  return squad.map((who) => {
    const load = s.picks[who.id] ? picked(who).map(weaponDef) : bestLoad(owned);
    owned = owned.filter((id) => !load.some((w) => w.id === id));
    return { who, load };
  });
}
/** What one person carries, or would carry if they went along. */
export const loadOf = (s: Econ, who: Person): WeaponDef[] => loadsOf(s, who.job === 'trip' ? squadOf(s) : [...squadOf(s), who]).find((x) => x.who.id === who.id)!.load;

/** Why someone's gear cannot be changed now, or null when it can. Only the squad is ever out of reach of the stores. */
export function gearBlock(s: Econ, id: string): string | null {
  const who = s.people.find((x) => x.id === id);
  if (!who) return 'Nobody by that name is here.';
  return who.job !== 'trip' || atBase(s) ? null : 'The squad can change gear at camp or an outpost.';
}
/** Whether taking from `holder` for `id` would reach someone who is away from camp. */
const outOfReach = (s: Econ, id: string, holder: Person | undefined) => !!holder && holder.id !== id && holder.job === 'trip' && !atCamp(s) && s.people.find((x) => x.id === id)?.job !== 'trip';
/** Why someone cannot take a weapon now, or null when they can. */
export function weaponBlock(s: Econ, id: string, weapon: string): string | null {
  const holder = loadsOf(s).find((x) => x.load.some((w) => w.id === weapon))?.who;
  return gearBlock(s, id) ?? (outOfReach(s, id, holder) ? `${holder!.name} carries it, and is away.` : null);
}
/** Why someone cannot wear an armor (null: plain clothes) now, or null when they can. */
export function armorBlock(s: Econ, id: string, armor: string | null): string | null {
  const giver = armor ? giverOf(s, id, armor) : undefined;
  return gearBlock(s, id) ?? (outOfReach(s, id, giver) ? `${giver!.name} wears it, and is away.` : null);
}

/** Puts a weapon in someone's hand. A two-handed one empties both, and whoever had it picks again from what is left. */
export function pickWeapon(s: Econ, id: string, weapon: string): Econ {
  const who = s.people.find((x) => x.id === id);
  const w = weaponDef(weapon);
  if (!who || weaponBlock(s, id, weapon) || !s.weapons.includes(weapon)) return s;
  const kept = loadOf(s, who).filter((x) => w.hand !== 'two' && x.hand !== 'two' && x.hand !== w.hand && x.id !== weapon);
  const picks = Object.fromEntries(Object.entries(s.picks).filter(([, ids]) => !ids.includes(weapon)));
  return { ...s, picks: { ...picks, [id]: [...kept.map((x) => x.id), weapon] } };
}
/** Back to the strongest camp owns. */
export function pickStrongest(s: Econ, id: string): Econ {
  const { [id]: _, ...picks } = s.picks;
  return gearBlock(s, id) ? s : { ...s, picks };
}
/** Everything someone could hold in one hand, what camp owns first. */
export const choicesFor = (s: Econ, hand: 'melee' | 'ranged'): WeaponDef[] =>
  WEAPONS.filter((w) => fits(w, hand)).sort((a, b) => Number(s.weapons.includes(b.id)) - Number(s.weapons.includes(a.id)));

/** Armor camp has that nobody wears. */
export const spareArmor = (s: Econ, armor: string) => (s.armors[armor] ?? 0) - Object.values(s.armor).filter((a) => a === armor).length;
/** Whoever has to go without so that someone else can wear this: nobody while there is one to spare, and someone at camp before the squad. */
export const giverOf = (s: Econ, id: string, armor: string): Person | undefined =>
  s.armor[id] === armor || spareArmor(s, armor) > 0 ? undefined : s.people.filter((x) => x.id !== id && s.armor[x.id] === armor).sort((a, b) => Number(a.job === 'trip') - Number(b.job === 'trip'))[0];
/** Puts an armor on someone. With none to spare whoever wore one goes without. Null: plain clothes. */
export function wear(s: Econ, id: string, armor: string | null): Econ {
  if (armorBlock(s, id, armor) || (armor && !s.armors[armor])) return s;
  const giver = armor && giverOf(s, id, armor);
  const others = Object.fromEntries(Object.entries(s.armor).filter(([who]) => who !== id && who !== (giver && giver.id)));
  return { ...s, armor: armor ? { ...others, [id]: armor } : others };
}

export const hasSkill = (who: Person, id: SkillId) => who.skills.includes(id);
/** The skills someone has earned a choice between: both of an attribute that has come far enough, until they know one of them. */
export function skillsFor(who: Person): SkillDef[] {
  const ready = ATTRIBUTE_IDS.filter((a) => who.attributes[a] >= START.skillAt && !who.skills.some((k) => skillDef(k).attribute === a));
  return SKILLS.filter((k) => ready.includes(k.attribute));
}
/** Someone learns a skill, for good. It takes no turns and works from anywhere but inside a place. */
export function learnSkill(s: Econ, id: string, skill: SkillId): Econ {
  const who = s.people.find((x) => x.id === id);
  if (!who || s.inside || !skillsFor(who).some((k) => k.id === skill)) return s;
  return note({ ...s, people: s.people.map((x) => (x === who ? { ...x, skills: [...x.skills, skill] } : x)) }, 'learned', `${who.name} learned a skill: ${skillDef(skill).name}.`, { who: id });
}

/** Health in a fight, when whole: the same for everyone, and what Strength, armor and skill add, and the charm for all. */
export const healthOf = (s: Econ, who: Person) =>
  ECON.baseHealth +
  who.attributes.strength * ECON.strengthHealth +
  armorById(s.armor[who.id] ?? null).hpBonus +
  (hasSkill(who, 'hardy') ? SKILL.hardy : 0) +
  (s.items.includes('charm') ? ECON.charmHealth : 0);
/** Health as it stands. */
export const healthNow = (s: Econ, who: Person) => Math.max(1, healthOf(s, who) - (s.wounds[who.id] ?? 0));

/** The squad is as strong as the weapons it carries. */
export const strengthOf = (s: Econ) => loadsOf(s).reduce((n, x) => n + loadPower(x.load), 0);

const AWAY = 'Who goes out can only be changed at camp.';

/** Why someone cannot be given a job now, or null when they can. */
export function jobBlock(s: Econ, id: string, job: Job): string | null {
  const who = s.people.find((x) => x.id === id);
  if (!who) return 'Nobody by that name is here.';
  const squad = squadOf(s);
  if (who.job === 'trip' || job === 'trip') {
    if (!atCamp(s)) return AWAY;
    if (job !== 'trip' && squad.length === 1) return 'Someone has to go out.';
    if (job === 'trip' && who.job !== 'trip' && squad.length >= ECON.squadMost) return `The squad is full: ${ECON.squadMost} is the most.`;
  }
  if (typeof job === 'number' && !s.holdings[job]) return 'There is no work there.';
  return null;
}

/** Gives someone a job. Whoever had it is free. */
export function giveJob(s: Econ, id: string, job: Job): Econ {
  if (jobBlock(s, id, job)) return s;
  const one = job !== 'trip' && job !== 'free';
  const people = s.people.map((x) => (x.id === id ? { ...x, job } : one && x.job === job ? { ...x, job: 'free' as const } : x));
  const next = { ...s, people };
  return squadOf(next).some((x) => x.id === s.lead) ? next : { ...next, lead: squadOf(next)[0]?.id ?? next.lead };
}

/** Puts the squad in this order, whoever stands first leading. The order is kept among the places its members have in the list of people. */
export function lineUp(s: Econ, ids: string[]): Econ {
  const line = ids.map((id) => s.people.find((x) => x.id === id)!);
  let n = 0;
  return { ...s, lead: ids[0] ?? s.lead, people: s.people.map((x) => (x.job === 'trip' ? line[n++] : x)) };
}

/** Who has the spot a move goes to: the one dropped onto, or else whoever has a job only one can have. */
function onSpot(s: Econ, id: string, job: Job, onto?: string): Person | undefined {
  const other = onto ? s.people.find((x) => x.id === onto && x.job === job) : job === 'trip' || job === 'free' ? undefined : personOn(s, job);
  return other && other.id !== id ? other : undefined;
}

/** Why someone cannot be moved to a job now, or null when they can. A filled spot swaps the two people. */
export function moveBlock(s: Econ, id: string, job: Job, onto?: string): string | null {
  const who = s.people.find((x) => x.id === id);
  if (!who) return jobBlock(s, id, job);
  // Changing places within the squad only changes who stands where.
  if (who.job === 'trip' && job === 'trip') return null;
  // A swap leaves the squad the size it was, so neither of the limits on its size applies.
  if (onSpot(s, id, job, onto) && (who.job === 'trip' || job === 'trip')) return atCamp(s) ? null : AWAY;
  return jobBlock(s, id, job);
}

/**
 * Moves someone to a job. Whoever had the spot takes the mover's old job. In the squad a newcomer stands last, a
 * swap trades places, and a member dropped on no one goes to the back.
 */
export function movePerson(s: Econ, id: string, job: Job, onto?: string): Econ {
  const who = s.people.find((x) => x.id === id);
  if (!who || onto === id || moveBlock(s, id, job, onto)) return s;
  const other = onSpot(s, id, job, onto);
  if (who.job === job && !other && job !== 'trip') return s;
  const people = s.people.map((x) => (x.id === id ? { ...x, job } : x.id === other?.id ? { ...x, job: who.job } : x));
  const line = squadOf(s).map((x) => x.id);
  const trade = (x: string) => (x === id ? (other?.id ?? id) : x === other?.id ? id : x);
  let order = line;
  if (who.job === 'trip' && job === 'trip') order = other ? line.map(trade) : [...line.filter((x) => x !== id), id];
  else if (job === 'trip') order = other ? line.map(trade) : [...line, id];
  else if (who.job === 'trip') order = other ? line.map(trade) : line.filter((x) => x !== id);
  return lineUp({ ...s, people }, order);
}

/** Cleared places, those a Keeper could add the most to first. Who keeps what does not change the order. */
export const rankedPlaces = (s: Econ): Place[] => clearedPlaces(s).sort((a, b) => worthOf(s, b) - worthOf(s, a));
/** Those with neither a Keeper nor an outpost's crew. */
export function emptyPlaces(s: Econ): Place[] {
  const kept = keepersOf({ ...s, hungry: 0 });
  return rankedPlaces(s).filter((p) => !kept.has(p.id));
}
/** Makes everyone who is free a Keeper, each time the one and the place that add the most together. */
export function fillPlaces(s: Econ): Econ {
  let empty = emptyPlaces(s);
  let free = s.people.filter((x) => x.job === 'free');
  let next = s;
  while (empty.length && free.length) {
    const pairs = free.flatMap((who) => empty.map((p) => ({ who, p, adds: worthOf(s, p, who) })));
    const best = pairs.reduce((a, b) => (b.adds > a.adds + EPS ? b : a));
    next = giveJob(next, best.who.id, best.p.id);
    empty = empty.filter((p) => p !== best.p);
    free = free.filter((x) => x !== best.who);
  }
  return next;
}

// ---- giants: which one lies where ----

const draws = new Map<number, GiantDef[]>();
/** The giants of a game, by corpse number. They are dealt six at a time, so the six corpses nearest home are all different. */
export function giantsOf(seed: number): GiantDef[] {
  let out = draws.get(seed);
  if (!out) {
    const rng = createRng(seed);
    out = [];
    while (out.length < worldOf(seed).corpses.length) {
      const deck = [...GIANTS];
      while (deck.length) out.push(deck.splice(Math.floor(rng() * deck.length), 1)[0]);
    }
    draws.set(seed, out);
  }
  return out;
}

export const giantAt = (s: Econ, p: Place): GiantDef | undefined => (p.corpse === undefined ? undefined : giantsOf(s.seed)[p.corpse]);
export const nameOf = (s: Econ, p: Place): string => giantAt(s, p)?.name ?? nameAt(p, knownLayers(s, p));
/** What a layer of an ordinary place is called: Quarry, then Mine. */
export const nameAt = (p: Place, layer: number): string => (layer > 1 ? depthDef(p)! : spotDef(p.spot!)).name;

// ---- seeing and walking ----

/** The squad sees everything within its sight. */
function look(s: Econ): Econ {
  const sight = ECON.sight + (s.items.includes('lamp') ? 1 : 0);
  let explored: Uint8Array | null = null;
  let ring = [s.at];
  const met = new Set(ring);
  for (let d = 0; d <= sight; d++) {
    const next: number[] = [];
    for (const i of ring) {
      if (!s.explored[i]) (explored ??= s.explored.slice())[i] = 1;
      for (const n of nearOf(i)) if (n >= 0 && !met.has(n)) next.push((met.add(n), n));
    }
    ring = next;
  }
  // Only what it saw: the walk above stops one ring past that.
  const next = explored ?? s.explored;
  return sizeUp(explored ? { ...s, explored } : s, [...met].filter((i) => next[i]));
}

/** The sharpest in the squad sizes up the places on these hexes. A sharper look than the last one replaces it. */
function sizeUp(s: Econ, hexes: number[], first = false): Econ {
  const { placeAt } = worldOf(s.seed);
  const eye = sharpest(s);
  const level = first ? 3 : eyeOf(eye);
  const found = hexes.map((i) => placeAt[i]).filter((id) => id >= 0 && s.read[id] < level);
  if (!found.length) return s;
  const read = s.read.slice();
  const finder = { ...s.finder };
  for (const id of found) {
    read[id] = level;
    if (!first) finder[id] = eye.name;
  }
  return { ...s, read, finder };
}

/** Steps out from a base that its scouts cover: half of what can be walked in the time they have. */
export const SCOUT_STEPS = Math.floor((ECON.scoutDays * ECON.turnsPerDay) / ECON.hexTurns / 2);

/** Scouts go out from the base the squad is at: every place they can walk to and back in a day is found, and the ground on the way is seen. `first`: around camp, which everyone knows well. */
function scout(s: Econ, first = false): Econ {
  const { open } = worldOf(s.seed);
  const explored = s.explored.slice();
  const steps = new Map([[s.at, 0]]);
  for (const [i, d] of steps) {
    explored[i] = 1;
    for (const n of nearOf(i)) {
      if (n < 0) continue;
      explored[n] = 1;
      if (open[n] && d < SCOUT_STEPS && !blocks(s, i) && !steps.has(n)) steps.set(n, d + 1);
    }
  }
  // A place just past the last step has been seen, not sized up.
  return sizeUp({ ...s, explored }, [...steps.keys()], first);
}

/** An uncleared corpse can be walked up to but not through. */
function blocks(s: Econ, i: number): boolean {
  const p = worldOf(s.seed).places[worldOf(s.seed).placeAt[i]];
  return !!p && p.corpse !== undefined && !isCleared(s, p);
}

/** Whether a hex is on the side of the corpse the squad stands on that it came from. */
function sameSide(s: Econ, to: number): boolean {
  const beyond = placeHere(s)?.beyond;
  return beyond === undefined || (to === beyond) === (s.prev === beyond);
}

export interface Field {
  /** Steps from the nearest start, or -1. */
  dist: Int16Array;
  /** The hex one step nearer to it, or -1. */
  from: Int16Array;
}

/** Steps from some hexes to every hex the squad knows a way to. */
export function field(s: Econ, starts: number[]): Field {
  const { open } = worldOf(s.seed);
  const dist = new Int16Array(open.length).fill(-1);
  const from = new Int16Array(open.length).fill(-1);
  const queue = [...starts];
  for (const i of starts) dist[i] = 0;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const stuck = blocks(s, i);
    // Off a corpse the squad can only step back to the side it came from.
    if (stuck && !(i === s.at && q === 0)) continue;
    for (const n of nearOf(i)) {
      if (n < 0 || dist[n] >= 0 || !open[n] || !s.explored[n]) continue;
      if (stuck && !sameSide(s, n)) continue;
      dist[n] = dist[i] + 1;
      from[n] = i;
      queue.push(n);
    }
  }
  return { dist, from };
}

const homes = new WeakMap<Econ, Field>();
/** Steps from every known hex back to the nearest camp or outpost. */
export function homeField(s: Econ): Field {
  let f = homes.get(s);
  if (!f) homes.set(s, (f = field(s, bases(s))));
  return f;
}

const hexTurns = (s: Econ) => (s.items.includes('oilskin') ? ECON.oilskinHexTurns : ECON.hexTurns);
const EPS = 1e-6;

/** The squad takes along what the bag holds on leaving a base. Away from one it has it already. */
export function packBag(s: Econ): Econ {
  return atBase(s) ? { ...s, carry: inBag(s) } : s;
}

/** One step to a neighboring hex. The same state when the ground is closed or nobody has seen it. */
export function step(s: Econ, to: number): Econ {
  if (!nearOf(s.at).includes(to) || !worldOf(s.seed).open[to] || !s.explored[to]) return s;
  if (blocks(s, s.at) && !sameSide(s, to)) return s;
  const walked = elapse({ ...packBag(s), prev: s.at }, hexTurns(s), true);
  const there = worldOf(s.seed).placeAt[to];
  const visited = there < 0 || s.visited[there] ? s.visited : s.visited.slice();
  if (there >= 0) visited[there] = 1;
  return look(settle({ ...walked, at: to, visited }));
}

/** At a base everyone is made whole, and has learned from the way there. */
export function settle(s: Econ): Econ {
  return atBase(s) ? learnOut({ ...s, wounds: {} }) : s;
}

function pathIn(f: Field, to: number): number[] {
  const out: number[] = [];
  for (let i = to; i >= 0 && f.dist[i] > 0; i = f.from[i]) out.unshift(i);
  return out;
}

/** The shortest way to a hex over ground the squad knows, or null when there is none. */
export function route(s: Econ, to: number): number[] | null {
  const here = field(s, [s.at]);
  return here.dist[to] < 0 ? null : pathIn(here, to);
}

/** Dirt roads: from each cleared place and each outpost to the nearest base, joined up on the way. Lists of hexes. */
export function roads(s: Econ): number[][] {
  const near = homeField(s);
  const out = worldOf(s.seed).places.filter((p) => isCleared(s, p) && near.dist[p.at] > 0).map((p) => [near.from[p.at], p.at, near] as const);
  const camp = s.outposts.length ? field({ ...s, at: worldOf(s.seed).camp }, [worldOf(s.seed).camp]) : near;
  const lines = [...out, ...s.outposts.map((i) => [camp.from[i], i, camp] as const)];
  const drawn = new Set<string>();
  const found: number[][] = [];
  for (const [, end, f] of lines) {
    const line = [end];
    for (let i = end; f.from[i] >= 0; i = f.from[i]) {
      const key = `${Math.min(i, f.from[i])}-${Math.max(i, f.from[i])}`;
      line.push(f.from[i]);
      if (drawn.has(key)) break;
      drawn.add(key);
    }
    if (line.length > 1) found.push(line);
  }
  return found;
}

// ---- what cleared places pay ----

/** Amounts for an ordinary place of its size, rounded to whole units or to parts of one. */
const scaled = (amounts: Amounts, p: Place, parts: number): Amounts =>
  Object.fromEntries((Object.entries(amounts) as [ResId, number][]).map(([r, n]) => [r, Math.max(1, Math.round(n * SIZES[p.size].pays * parts)) / parts]));

/** A giant's own part and its silk, which are the same thing for one that gives silk. */
const withSilk = (own: ResId, n: { own: number; silk: number }): Amounts => (own === 'silk' ? { silk: n.own + n.silk } : { [own]: n.own, silk: n.silk });

/** Each amount changed by a rule of its own. */
const mapped = (a: Amounts, to: (r: ResId, n: number) => number): Amounts => Object.fromEntries((Object.entries(a) as [ResId, number][]).map(([r, n]) => [r, to(r, n)]));

/** The drift bladder makes food places give more. */
const fed = (s: Econ, a: Amounts): Amounts => (s.items.includes('bladder') && a.food ? { ...a, food: a.food * ECON.bladderFood } : a);

/** What a place gives a day with nobody there, before it thins. */
export function dailyOf(s: Econ, p: Place): Amounts {
  const g = giantAt(s, p);
  if (g) return withSilk(g.gives, ECON.corpseDaily);
  return fed(s, scaled(workedLayers(s, p) > 1 ? depthDef(p)!.daily[workedLayers(s, p) - 1] : spotDef(p.spot!).daily, p, 4));
}
/** What it would give with the best Keeper there could be, before it thins. */
export function mostOf(s: Econ, p: Place): Amounts {
  const most = p.spot && spotDef(p.spot).most;
  return most ? fed(s, scaled(most, p, 4)) : mapped(dailyOf(s, p), (_, n) => n * ECON.keeperMost);
}

/** Amounts put together, leaving out what there is none of. */
export function sum(...all: Amounts[]): Amounts {
  const out: Amounts = {};
  for (const a of all) for (const [r, n] of Object.entries(a) as [ResId, number][]) if (n) out[r] = (out[r] ?? 0) + n;
  return out;
}

/** Some orchards have flax or the like lying in them, the same ones each time for the same game. */
const hasFiber = (seed: number, p: Place) => p.spot === 'orchard' && createRng(seed * 31 + p.id * 101)() * ECON.fiberOrchards < 1;

/** Everything there is to carry out of a place nobody has touched, or of one layer of it: by default the one to clear. Its map (inside.ts) holds exactly this. */
export function holdsOf(s: Econ, p: Place, layer = layerToClear(s, p)): Amounts {
  const g = giantAt(s, p);
  if (layer > 1) return sum(scaled(depthDef(p)!.holds[layer - 1], p, 1), (layer === DEEPEST && depthOf(s, p).haul) || {});
  if (!g) return sum(scaled(spotDef(p.spot!).holds, p, 1), siteExtra(p.spot!, p.size, p.danger), hasFiber(s.seed, p) ? { fiber: ECON.orchardFiber } : {});
  return sum(withSilk(g.gives, ECON.corpseHolds), g.oddity ? { [g.oddity]: 1 } : {}, { [g.gives]: (ECON.corpseLying[g.gives] ?? 0) + ECON.extraDrop }, ECON.corpseAlways);
}
/** What is still in one layer of it, after what the squad took and what was lost with those who fell. */
export const leftAt = (s: Econ, p: Place, layer = layerToClear(s, p)): Amounts => s.left[layerKey(p, layer)] ?? holdsOf(s, p, layer);
/** The same for all of a place camp holds, but for a new layer nobody knows yet. Of any other, down to the layer to clear. */
export const leftIn = (s: Econ, p: Place): Amounts => sum(...Array.from({ length: workedLayers(s, p) }, (_, i) => leftAt(s, p, i + 1)));
export const hasLeft = (s: Econ, p: Place) => Object.keys(leftIn(s, p)).length > 0;

/** How rich a giant still is in one thing, from 1 down to its floor. Ordinary places never thin. */
export function richness(s: Econ, p: Place, res: ResId): number {
  return p.corpse === undefined ? 1 : Math.max(ECON.floor, 0.5 ** ((s.holdings[p.id]?.worked[res] ?? 0) / ECON.halfLife));
}

export const clearedPlaces = (s: Econ) => worldOf(s.seed).places.filter((p) => isCleared(s, p));

/** Someone camp sent, or an outpost's crew. */
export type Keeper = Person | 'crew';

/** The attribute one thing asks of its Keeper. */
export const attributeFor = (r: ResId): Attribute => RES.find((x) => x.id === r)!.attribute;
/** The share of the best bonus a Keeper brings, from 0 to 1. */
const keeperShare = (k: Keeper, r: ResId) => shareOf(k, attributeFor(r));
/** One of a Keeper's attributes as a share of the most there is. */
export const shareOf = (k: Keeper, a: Attribute) => (k === 'crew' ? ECON.crewShare : k.attributes[a] / ECON.attributeTop);

// ---- training ----

/** The attributes someone's work uses. Out with the squad it is the leader's Wits, and what they have done in fights since they last learned from it. */
export function usedBy(s: Econ, who: Person): Attribute[] {
  if (who.job === 'trip') return [...new Set([...(who.id === s.lead ? (['wits'] as const) : []), ...(s.outing.did[who.id] ?? [])])];
  if (who.job === 'free') return [];
  if (typeof who.job !== 'number') return [CAMP_JOB_USES[who.job]];
  const p = worldOf(s.seed).places[who.job];
  if (!isCleared(s, p)) return [];
  const busy = busyWith(s, p);
  if (busy !== 'yield') return [busy === 'explore' ? 'agility' : 'strength'];
  return [...new Set((Object.keys(dailyOf(s, p)) as ResId[]).map(attributeFor))];
}

/** Days toward the next point of an attribute and how many it takes, or null at the top. */
export function practiceOf(who: Person, a: Attribute): { days: number; of: number } | null {
  const { gained, days } = who.training?.[a] ?? { gained: 0, days: 0 };
  return who.attributes[a] < ECON.attributeTop ? { days, of: ECON.trainDays + gained * ECON.trainMore } : null;
}

/** Everyone in `who` has done this many days of what they do. A hungry camp learns nothing. */
function train(s: Econ, days: number, learns: (who: Person) => boolean): Econ {
  if (isHungry(s) || !days) return s;
  const better: { who: string; text: string; skill: boolean }[] = [];
  const people = s.people.map((who) => {
    const used = learns(who) ? usedBy(s, who) : [];
    let next = who;
    for (const a of used) {
      const now = practiceOf(next, a);
      if (!now) continue;
      const gained = next.training?.[a]?.gained ?? 0;
      const done = tidy(now.days + days / used.length);
      const up = done >= now.of;
      const chose = skillsFor(next).length;
      next = {
        ...next,
        attributes: up ? { ...next.attributes, [a]: next.attributes[a] + 1 } : next.attributes,
        training: { ...next.training, [a]: up ? { gained: gained + 1, days: tidy(done - now.of) } : { gained, days: done } },
      };
      const skill = skillsFor(next).length > chose;
      if (up) better.push({ who: who.id, skill, text: `${who.name}'s ${ATTRIBUTES[a]} is ${next.attributes[a]} now.${skill ? ` ${who.name} can learn a skill.` : ''}` });
    }
    return next;
  });
  return better.reduce((n, { who, skill, text }) => note(n, skill ? 'skill' : 'trained', text, { who }), { ...s, people } as Econ);
}

/** The squad learns from the time it was out, as from a day of work or the part of one it was. */
const learnOut = (s: Econ): Econ => (s.outing === NO_OUTING ? s : { ...train(s, s.outing.turns / ECON.turnsPerDay, (x) => x.job === 'trip'), outing: NO_OUTING });

/** What someone did in a fight, to learn from later. */
export function practise(s: Econ, id: string, a: Attribute): Econ {
  const did = s.outing.did[id] ?? [];
  return did.includes(a) ? s : { ...s, outing: { ...s.outing, did: { ...s.outing.did, [id]: [...did, a] } } };
}

/** What someone adds a day as the Keeper of a place, before it thins. */
const bonusOf = (s: Econ, p: Place, k: Keeper): Amounts => {
  const daily = dailyOf(s, p);
  return mapped(mostOf(s, p), (r, n) => (n - daily[r]!) * keeperShare(k, r) * focusShare(s, p));
};

/** What a Keeper would add to a place a day, all told: this one, or the best there could be. Stores that are full count for nothing. */
const worthOf = (s: Econ, p: Place, who?: Person) => {
  const adds = who ? bonusOf(s, p, who) : mapped(mostOf(s, p), (r, n) => n - dailyOf(s, p)[r]!);
  return (Object.entries(adds) as [ResId, number][]).reduce((n, [r, v]) => n + (s.stores[r] < capOf(s, r) ? v * richness(s, p, r) : 0), 0);
};

/**
 * Who keeps each place, by its id: the Keepers the player chose, and for each outpost its crew at the nearest places
 * without one. The Keepers of a hungry camp add nothing, so they are left out. Outpost crews feed themselves.
 */
export function keepersOf(s: Econ): Map<number, Keeper> {
  const mine = chosen(s);
  const hired = crewed(s, mine);
  return isHungry(s) ? hired : new Map([...mine, ...hired]);
}
/** The places each outpost's crew keeps, by the hex of the outpost: the nearest without a Keeper, in the order they were built. */
function crews(s: Econ, taken: Map<number, Keeper>): Map<number, Place[]> {
  const out = new Map<number, Place[]>();
  if (!s.outposts.length) return out;
  let open = clearedPlaces(s).filter((p) => !taken.has(p.id));
  for (const o of s.outposts) {
    const near = open.sort((a, b) => hexDistance(hexOf(a.at), hexOf(o)) - hexDistance(hexOf(b.at), hexOf(o))).slice(0, ECON.outpostCrew);
    out.set(o, near);
    open = open.filter((p) => !near.includes(p));
  }
  return out;
}
const chosen = (s: Econ) => new Map<number, Keeper>(s.people.flatMap((x) => (typeof x.job === 'number' && isCleared(s, worldOf(s.seed).places[x.job]) ? [[x.job, x] as const] : [])));
const crewed = (s: Econ, taken: Map<number, Keeper>) => new Map<number, Keeper>([...crews(s, taken).values()].flat().map((p) => [p.id, 'crew']));
/** The places the crew of an outpost on this hex keeps, or would keep if one were built there now. */
export const crewPlaces = (s: Econ, at: number): Place[] => crews(s.outposts.includes(at) ? s : { ...s, outposts: [...s.outposts, at] }, chosen(s)).get(at) ?? [];

const needsTools = (p: Place) => !p.spot || !spotDef(p.spot).noTools;
/** Worn tools cut what this place gives. */
export const isSlowed = (s: Econ, p: Place) => isWorn(s) && needsTools(p);

export interface YieldRow {
  id: ResId;
  /** With nobody there, and what the Keeper adds to that. */
  base: number;
  bonus: number;
}

/** What a place gives a day as rich as it is now, before the stores' cap. */
export function yieldOf(s: Econ, p: Place, keeper: Keeper | undefined): YieldRow[] {
  const bonus = keeper ? bonusOf(s, p, keeper) : {};
  const works = isSlowed(s, p) ? ECON.wornPay : 1;
  return (Object.entries(dailyOf(s, p)) as [ResId, number][]).map(([id, n]) => {
    const rich = richness(s, p, id);
    return { id, base: n * rich * works, bonus: (bonus[id] ?? 0) * rich * works };
  });
}

/** What a cleared place pays a day right now, before the stores' cap. */
export const payOf = (s: Econ, p: Place, keepers = keepersOf(s)): Amounts =>
  isCleared(s, p) ? Object.fromEntries(yieldOf(s, p, keepers.get(p.id)).map((x) => [x.id, x.base + x.bonus])) : {};

// ---- places with layers ----

/** What the Keeper of a quarry or a thicket gives most of their time to. It can be changed from anywhere. */
export const setFocus = (s: Econ, p: Place, focus: Focus): Econ => (hasFocus(s, p) && FOCUSES.includes(focus) ? withDepth(s, p, { focus }) : s);

const knows = (k: Keeper | undefined, id: SkillId) => !!k && k !== 'crew' && hasSkill(k, id);
/** How much of the search a day with this Keeper adds. */
export const searchRate = (s: Econ, p: Place, k: Keeper | undefined): number => exploreRate(s, p, k ? shareOf(k, 'agility') : null) * (knows(k, 'tunnels') ? SKILL.tunnels : 1);
/** How much an infestation grows in a day with this Keeper, or shrinks. */
export function pestRate(s: Econ, p: Place, k: Keeper | undefined): number {
  const rate = infestRate(s, p, k ? shareOf(k, 'strength') : null);
  return rate > 0 ? rate * (1 - rangerSlows(s)) : knows(k, 'fierce') ? rate * SKILL.fierce : rate;
}

/** Someone with a camp job, while camp is not too hungry for it to do any good. */
export const working = (s: Econ, job: CampJob): Person | undefined => (isHungry(s) ? undefined : personOn(s, job));
/** The share a Ranger takes off how fast every infestation grows. */
export const rangerSlows = (s: Econ, who = working(s, 'ranger')): number => (who ? who.attributes.agility * ECON.rangerSlow : 0);
/** What a Ranger brings to camp in a day: food or fiber, whichever store is emptier for its size. */
export function forage(s: Econ, who = working(s, 'ranger')): { id: ResId; amount: number } | null {
  if (!who) return null;
  const full = (r: ResId) => s.stores[r] / capOf(s, r);
  return { id: full('fiber') < full('food') ? 'fiber' : 'food', amount: who.attributes.agility * ECON.rangerBrings };
}

/** Days until a place is searched to the end, or null when nobody searches. */
export function exploreIn(s: Econ, p: Place, k = keepersOf(s).get(p.id)): number | null {
  const rate = searchRate(s, p, k);
  return rate > 0 ? Math.ceil((1 - depthOf(s, p).explored) / rate - EPS) : null;
}
/** Days until a place is overrun as things are, or null when it never will be. */
export function overrunIn(s: Econ, p: Place, k = keepersOf(s).get(p.id)): number | null {
  const rate = pestRate(s, p, k);
  return rate > 0 ? Math.ceil((1 - depthOf(s, p).infested) / rate - EPS) : null;
}

const the = (s: Econ, p: Place) => nameOf(s, p).toLowerCase();

/** Tells of the way to a layer. The one before it is worked on. */
const tellLayer = (s: Econ, p: Place, layer: number): Econ =>
  note(s, 'layer', `${depthDef(p)!.found[layer - 2]} the ${nameAt(p, layer - 1).toLowerCase()}. ${depthDef(p)!.work} goes on, and it will yield more once the squad clears the new level.`, { place: p.id });

/** The way to the next layer is found, if there is one. The work goes on, and what builds up there does too. */
export function findLayer(s: Econ, p: Place): Econ {
  if (!isCleared(s, p) || layerWaits(s, p) || !hidesMore(s, p) || depthOf(s, p).found === DEEPEST) return s;
  const found = depthOf(s, p).found + 1;
  const giants = clearedPlaces(s).filter((x) => x.corpse !== undefined).length;
  return tellLayer(withDepth(s, p, { found, waiting: true, explored: 0, lost: 0, ...(found === DEEPEST ? prizeOf(s, p, giants) : {}) }), p, found);
}

/** The creatures take a place. Whoever kept it runs to camp, and the squad has to clear the deepest layer found, where they are about again. */
export function overrun(s: Econ, p: Place): Econ {
  if (!isCleared(s, p) || !hidesMore(s, p) || isSettled(s, p)) return s;
  const { [p.id]: _, ...holdings } = s.holdings;
  const who = personOn(s, p.id);
  const { found, lost } = depthOf(s, p);
  const key = layerKey(p, found);
  // The boss does not come back: what it left behind is taken once.
  const sites = s.sites[key] ? { ...s.sites, [key]: { ...s.sites[key], cleared: s.sites[key].cleared.filter((id) => id === bossRoomId(p, found)) } } : s.sites;
  const next = withDepth({ ...s, sites }, p, { infested: 0, lost: lost + 1 });
  return note({ ...next, holdings, people: s.people.map((x) => (x === who ? { ...x, job: 'free' as const } : x)) }, 'overrun', `The ${the(s, p)} is overrun. ${who ? `${who.name} fled to camp. ` : ''}The squad has to clear ${found > 1 ? 'its deepest level' : 'it again'}.`, { place: p.id });
}

/** So that days added up reach a whole. */
const tidy = (n: number) => Math.round(n * 1e6) / 1e6;

/** A day in the quarries and thickets: Keepers search for the next layer, and what lives there comes out. Nothing changes where the squad is inside. */
function stir(s: Econ, keepers: Map<number, Keeper>): Econ {
  let next = s;
  for (const p of clearedPlaces(s)) {
    if (!hasFocus(s, p) || s.inside?.place === p.id) continue;
    const k = keepers.get(p.id);
    const m = depthOf(s, p);
    const explored = tidy(Math.min(1, m.explored + searchRate(s, p, k)));
    const infested = tidy(Math.max(0, m.infested + pestRate(s, p, k)));
    if (explored === m.explored && infested === m.infested) continue;
    const done = explored >= 1;
    next = withDepth(next, p, { explored, infested });
    if (done && hidesMore(s, p)) next = findLayer(next, p);
    else if (done) next = note(next, 'explored', `The ${the(s, p)} is explored to the end. Nothing lies ${depthDef(p)!.from} it.`, { place: p.id });
    else if (infested >= 1) next = overrun(next, p);
    else if (infested >= ECON.depth.warnAt && m.infested < ECON.depth.warnAt) next = note(next, 'infested', `Creatures keep coming ${depthDef(p)!.from === 'below' ? 'up' : 'down'} in the ${the(s, p)}. It will be overrun if nobody guards it.`, { place: p.id });
  }
  return next;
}

/** Everything camp takes in on a day like today. */
export function income(s: Econ): Amounts {
  const keepers = keepersOf(s);
  const out: Amounts = {};
  for (const p of clearedPlaces(s)) for (const [r, n] of Object.entries(payOf(s, p, keepers)) as [ResId, number][]) out[r] = (out[r] ?? 0) + n;
  const found = forage(s);
  return found ? sum(out, { [found.id]: found.amount }) : out;
}

// ---- the clock ----

/** What the tools lose in a day. An Armorer sees to them every day. */
export const wearOf = (s: Econ) => (working(s, 'armorer') ? 0 : ECON.wearPerDay) * (s.ironTools ? ECON.ironTools.wear : 1);

/** The end of a day: places pay, camp eats, tools wear, guests come or go, and things stir in the quarries and thickets. */
function endDay(s: Econ): Econ {
  let next: Econ = { ...s, stores: { ...s.stores }, owed: { ...s.owed }, holdings: { ...s.holdings } };
  const keepers = keepersOf(s);
  for (const p of clearedPlaces(s)) {
    const worked = { ...s.holdings[p.id].worked };
    const adds = keepers.has(p.id) ? bonusOf(s, p, keepers.get(p.id)!) : {};
    for (const [r, n] of Object.entries(payOf(s, p, keepers)) as [ResId, number][]) {
      // A full store takes nothing, so nothing is dug and a giant does not thin.
      const room = capOf(s, r) - next.stores[r];
      if (room <= 0) continue;
      const key = `${p.id}:${r}`;
      const due = (next.owed[key] ?? 0) + n;
      const whole = Math.floor(due + EPS);
      next.stores[r] += Math.min(whole, room);
      next.owed[key] = due - whole;
      worked[r] = (worked[r] ?? 0) + (dailyOf(s, p)[r]! + (adds[r] ?? 0)) / mostOf(s, p)[r]!;
    }
    next.holdings[p.id] = { worked };
  }

  const found = forage(s);
  if (found) {
    const got = (next.owed.forage ?? 0) + found.amount;
    next.owed.forage = got - Math.floor(got + EPS);
    next.stores[found.id] += Math.min(Math.floor(got + EPS), Math.max(0, capOf(s, found.id) - next.stores[found.id]));
  }

  const due = Math.floor((next.owed.eat ?? 0) + EPS);
  next.owed.eat = (next.owed.eat ?? 0) - due;
  const short = next.stores.food < due;
  next.stores.food = Math.max(0, next.stores.food - due);
  next.hungry = short ? next.hungry + 1 : 0;
  if (short && next.hungry === 1) next = note(next, 'hungry', HUNGER_NOTE);
  const guest = next.people.filter((x) => !x.first && x.job !== 'trip').at(-1);
  if (next.hungry >= ECON.guestLeavesAfter && guest) next = note({ ...next, people: next.people.filter((x) => x !== guest), hungry: 1 }, 'left', `${guest.name} was hungry and left camp.`, { who: guest.id });

  next.tools = working(s, 'armorer') ? 100 : Math.max(0, s.tools - wearOf(s));
  if (isWorn(next) && !isWorn(s)) next = note(next, 'worn', `The tools are worn. Cleared places give ${ECON.wornPay}x until they are fixed.`);

  if (next.people.length < beds(next) && !short && next.stores.food >= next.people.length * ECON.eats) {
    next.waited += 1;
    if (next.waited >= guestEvery(next)) next = moveIn({ ...next, waited: 0 });
  }
  return visits(stir(train(learnOut(forgeArmor(craft(next))), 1, (x) => x.job !== 'trip'), keepers));
}

/** The next guest: the first from this game's own order who is not here already. */
function moveIn(s: Econ): Econ {
  const from = Math.floor(createRng(s.seed * 17 + 5)() * GUESTS.length);
  const who = GUESTS.map((_, i) => GUESTS[(from + i * 3) % GUESTS.length]).find((g) => !s.people.some((x) => x.id === g.id) && !s.fallen.includes(g.id));
  return who ? note({ ...s, people: [...s.people, comer(s.seed, who.id)] }, 'joined', `${comer(s.seed, who.id).name} moved into camp.`, { who: who.id }) : s;
}

/** Whether a Crafter is good enough to make something. */
export const canCraft = (who: Person, g: GoodDef) => who.attributes.knack >= (g.knack ?? 0);
/** What the Crafter makes: what the player picked, if they are good enough for it, and else null for the basic things. */
export function craftPick(s: Econ, who: Person): GoodDef | null {
  const pick = s.making.crafter && goodDef(s.making.crafter);
  return pick && canCraft(who, pick) ? pick : null;
}
/** What they work on now: that, or whichever basic thing there is least of. Undefined with enough of it, or too little to make it from. */
export function craftNext(s: Econ, who: Person): GoodDef | undefined {
  const pick = craftPick(s, who);
  return (pick ? [pick] : BASICS).filter((g) => s.goods[g.id] < ECON.goodsKept && canPay(s, goodCost(g.id, who))).sort((a, b) => s.goods[a.id] - s.goods[b.id])[0];
}
export const craftRate = (who: Person) => who.attributes.knack * ECON.craftPerKnack;
/** The Crafter's day. What a thing is made of is taken when it is done. */
function craft(s: Econ): Econ {
  const who = working(s, 'crafter');
  if (!who) return s;
  let next = s;
  let work = craftRate(who);
  // A day with nothing to make is not saved up.
  for (let what = craftNext(next, who); what && work > EPS; what = craftNext(next, who)) {
    const done = next.crafting + work;
    if (done + EPS < what.work) return { ...next, crafting: tidy(done) };
    work = done - what.work;
    next = note(addGood({ ...pay(next, goodCost(what.id, who)), crafting: 0 }, what.id), 'made', `${who.name} made a ${what.name.toLowerCase()}.`, { who: who.id });
  }
  return next;
}

type ArmorWork = (typeof ARMOR)[number];
export const canArmor = (who: Person, a: ArmorWork) => who.attributes.strength >= a.strength;
/** What the player picked for the Armorer to make, if they are strong enough for it. */
export function armorPick(s: Econ, who: Person): ArmorWork | null {
  const pick = ARMOR.find((a) => a.id === s.making.armorer);
  return pick && canArmor(who, pick) ? pick : null;
}
/** Camp has one of these for everyone. */
export const armorEnough = (s: Econ, id: string) => (s.armors[id] ?? 0) >= s.people.length;
export const armorRate = (who: Person) => who.attributes.strength / ECON.armorWork;
/** The Armorer's day at the pieces. The tools are seen to in endDay. */
function forgeArmor(s: Econ): Econ {
  const who = working(s, 'armorer');
  const what = who && armorPick(s, who);
  if (!who || !what || armorEnough(s, what.id) || !canPay(s, what.cost)) return s;
  const done = tidy(s.armoring + armorRate(who));
  if (done + EPS < 1) return { ...s, armoring: done };
  const armors = { ...s.armors, [what.id]: (s.armors[what.id] ?? 0) + 1 };
  return note({ ...pay(s, what.cost), armors, armoring: tidy(Math.max(0, done - 1)) }, 'made', `${who.name} made a piece of ${armorById(what.id).name.toLowerCase()}.`, { who: who.id });
}

/** Tells the Crafter or the Armorer what to make. Work already done counts for the new thing. It can be changed from anywhere. */
export const setCraft = (s: Econ, crafter: GoodId | null): Econ => ({ ...s, making: { ...s.making, crafter } });
export const setArmor = (s: Econ, armorer: string | null): Econ => ({ ...s, making: { ...s.making, armorer } });

/** Visitors leave and come. One who has moved in does not come again. */
function visits(s: Econ): Econ {
  if (s.visitor) return dayOf(s) >= s.visitor.leaves ? { ...s, visitor: null, quiet: 0 } : s;
  const quiet = s.quiet + 1;
  if (quiet < visitEvery(s)) return { ...s, quiet };
  const all = VISITORS.filter((v) => !s.people.some((x) => x.id === v.id) && !s.fallen.includes(v.id));
  const who = all[(Math.floor(createRng(s.seed * 13 + 7)() * VISITORS.length) + s.visits) % all.length];
  const order = s.order && canOrder(s, s.order) ? s.order : null;
  const want = who.wants.filter((r) => r !== order).sort((a, b) => s.stores[b] - s.stores[a])[0];
  const give = order ?? who.gives.filter((r) => r !== want).sort((a, b) => s.stores[a] - s.stores[b])[0];
  const artifact = artifactFor(s);
  const visitor: Visitor = { id: who.id, leaves: dayOf(s) + ECON.visitDays, want, give, done: 0, ...(artifact && { artifact }) };
  return note({ ...s, quiet, visits: s.visits + 1, visitor, order: order ? null : s.order }, 'visitor', `${who.title} came to trade${order ? `, with the ${resName(order)} you ordered` : ''}.`, { who: who.id });
}

const traderWits = (s: Econ) => personOn(s, 'trader')?.attributes.wits ?? 0;
/** What a Trader can order: any material but food and heartwood, which nobody but camp cuts, and iron and silk only once visitors sell them. */
export const ordersOf = (s: Econ): ResId[] =>
  traderWits(s) < ECON.trader.orderAt ? [] : RES.filter((r) => r.id !== 'food' && r.id !== 'heartwood' && r.kind !== 'unknown' && (!RARE.includes(r.id) || traderWits(s) >= ECON.trader.metalAt)).map((r) => r.id);
const RARE: ResId[] = ['iron', 'silk'];
export const canOrder = (s: Econ, r: ResId) => ordersOf(s).includes(r);
/** Asks the next visitor to bring something, or nothing after all. */
export const setOrder = (s: Econ, order: ResId | null): Econ => (!order || canOrder(s, order) ? { ...s, order } : s);
/** The artifact the next visitor has to sell to a Trader who is good enough, if any. */
function artifactFor(s: Econ): ItemId | undefined {
  const free = traderWits(s) >= ECON.trader.artifactAt ? freeArtifacts(s) : [];
  const rng = createRng(s.seed * 19 + s.visits * 131 + 3);
  return rng() < ECON.artifactChance ? free[Math.floor(rng() * free.length)]?.id : undefined;
}

/** Lets turns pass. Everyone eats from the one store, wherever they are. `out`: the squad is out, and learns from it. */
export function elapse(s: Econ, turns: number, out = !atBase(s)): Econ {
  let next = s;
  for (let left = Math.ceil(turns - EPS); left > 0; ) {
    const part = Math.min(left, ECON.turnsPerDay - (next.turn % ECON.turnsPerDay));
    left -= part;
    next = { ...next, turn: next.turn + part, owed: { ...next.owed, eat: (next.owed.eat ?? 0) + (part / ECON.turnsPerDay) * next.people.length * ECON.eats } };
    if (out) next = { ...next, outing: { ...next.outing, turns: next.outing.turns + part } };
    if (next.turn % ECON.turnsPerDay === 0) next = endDay(next);
  }
  return next;
}

// ---- clearing ----

/** Turns an ordinary place takes, as the camp advisor guesses. What counts is every turn inside (inside.ts). */
export const guessTurns = (s: Econ, p: Place) =>
  Math.round((spotDef(p.spot!).clearTurns * SIZES[p.size].time * (dangerOf(s, p) ? ECON.wildTime : 1) * ECON.depth.time[layerToClear(s, p) - 1] + (layerToClear(s, p) - 1) * ECON.depth.passTurns) * (s.items.includes('claw') ? ECON.clawShare : 1));

/** The one-off find a place holds, or null when it has none left to give. */
export function findOf(s: Econ, p: Place): GiantDef['item'] | null {
  const item = giantAt(s, p)?.item ?? ARTIFACTS.find((a) => a.id === depthOf(s, p).artifact);
  if (!item) return null;
  return ('id' in item ? s.items.includes(item.id) : s.weapons.includes(item.weapon)) ? null : item;
}
export const findName = (item: GiantDef['item']): { name: string; does: string } => ('id' in item ? item : weaponDef(item.weapon));

/** Puts what the squad carried out into the stores. */
export function bank(s: Econ, got: Amounts): Econ {
  const stores = { ...s.stores };
  for (const [r, n] of Object.entries(got) as [ResId, number][]) stores[r] += n;
  return { ...s, stores };
}

/** The playtest shortcut: the place the squad stands at is cleared with no time, no food and no fight, and everything in it goes to camp. The real way is to go in (inside.ts). */
export function clearNow(s: Econ): Econ {
  const p = placeHere(s);
  return !p || !needsClearing(s, p) ? s : win({ ...bank(s, leftAt(s, p)), left: { ...s.left, [layerKey(p, layerToClear(s, p))]: {} } }, p);
}

/** A place is camp's down to this layer, and it pays by the day from now on. Clearing it gives nothing else: what lies in it has to be carried out. */
export function win(s: Econ, p: Place, layer = layerToClear(s, p)): Econ {
  const item = findOf(s, p);
  const { found } = depthOf(s, p);
  let done: Econ = { ...s, holdings: { ...s.holdings, [p.id]: { worked: {} } } };
  if (goesDeeper(p) && (found > 1 || s.depths[p.id])) done = withDepth(done, p, { waiting: layer < found, infested: 0 });
  if (item && 'id' in item) done = { ...done, items: [...done.items, item.id] };
  else if (item) done = { ...done, weapons: [...done.weapons, item.weapon] };
  done = note(done, giantAt(s, p) ? 'giant' : isOverrun(s, p) ? 'wonBack' : 'cleared', `${giantAt(s, p)?.name ?? nameAt(p, layer)} ${isOverrun(s, p) ? 'won back' : 'cleared'}${item ? `. The squad found the ${findName(item).name}` : ''}.`, { place: p.id });
  // The squad has seen the way on.
  return look(!isCleared(s, p) && layer < found ? tellLayer(done, p, layer + 1) : done);
}

/** Creatures the squad has seen go in the journal. */
export const meet = (s: Econ, kinds: KindId[]): Econ => (kinds.every((k) => s.creatures.includes(k)) ? s : { ...s, creatures: [...new Set([...s.creatures, ...kinds])] });

// ---- spending ----

export const canPay = (s: Econ, cost: Cost) => (Object.entries(cost) as [ResId, number][]).every(([r, n]) => s.stores[r] >= n);

function pay(s: Econ, cost: Cost): Econ {
  const stores = { ...s.stores };
  for (const [r, n] of Object.entries(cost) as [ResId, number][]) stores[r] -= n;
  return { ...s, stores };
}

/** The next level of a building, or undefined when it is finished. */
export const nextLevel = (s: Econ, id: BuildingId) => (id === 'hut' && s.tune ? s.tune.hut : buildingDef(id).levels)[s.built[id]];
export const canBuild = (s: Econ, id: BuildingId) => atCamp(s) && !!nextLevel(s, id) && canPay(s, nextLevel(s, id)!.cost);

/** Buying takes no turns. */
export function build(s: Econ, id: BuildingId): Econ {
  if (!canBuild(s, id)) return s;
  const level = s.built[id] + 1;
  return note({ ...pay(s, nextLevel(s, id)!.cost), built: { ...s.built, [id]: level } }, 'built', `Built: ${buildingDef(id).name}${level > 1 ? `, level ${level}` : ''}.`);
}

/** Whether camp's forge is good enough for a weapon it can make. */
export const forgeMakes = (s: Econ, w: WeaponDef) => w.forge !== undefined && s.built.forge >= w.forge;
export const canMake = (s: Econ, w: WeaponDef) => atCamp(s) && forgeMakes(s, w) && !s.weapons.includes(w.id) && canPay(s, w.cost!);

/** Makes a weapon at the forge. It takes no turns. */
export function makeWeapon(s: Econ, id: string): Econ {
  const w = weaponDef(id);
  if (!canMake(s, w)) return s;
  return note({ ...pay(s, w.cost!), weapons: [...s.weapons, id], goal: s.goal === id ? null : s.goal }, 'madeByHand', `Made: ${w.name}.`);
}

/** Camp has seen iron, or heartwood, so what is made of it can be shown. */
export const knowsRes = (s: Econ, r: ResId) => s.stores[r] > 0 || Object.entries(s.depths).some(([id, m]) => m.found > 1 && r in depthDef(worldOf(s.seed).places[Number(id)])!.daily[1]);
export const knowsIron = (s: Econ) => s.ironTools || knowsRes(s, 'iron');
/** Whether a weapon can be shown: nothing in it that camp has never seen. */
export const knowsWeapon = (s: Econ, w: WeaponDef) => (!w.cost?.iron || knowsIron(s)) && (!w.cost?.heartwood || knowsRes(s, 'heartwood'));
export const canMakeTools = (s: Econ) => atCamp(s) && !s.ironTools && s.built.forge >= ECON.ironTools.forge && canPay(s, ECON.ironTools.cost);
/** Iron tools take the place of the old ones for good. */
export const makeTools = (s: Econ): Econ => (canMakeTools(s) ? note({ ...pay(s, ECON.ironTools.cost), ironTools: true, tools: 100 }, 'madeByHand', 'Made: Iron tools.') : s);

/** Sets the weapon to save for, or clears it. */
export const setGoal = (s: Econ, id: string): Econ => ({ ...s, goal: s.goal === id ? null : id });

/** Who makes things by hand: whoever needs the least for it, and of those the one with the most Knack. */
export const makerOf = (s: Econ): Person => s.people.reduce((a, b) => (Number(hasSkill(b, 'thrifty')) - Number(hasSkill(a, 'thrifty')) || b.attributes.knack - a.attributes.knack) > 0 ? b : a);
/** What someone needs to make one. A thrifty maker saves one of whatever it takes most of. */
export function goodCost(id: GoodId, by: Person): Cost {
  const { cost } = goodDef(id);
  if (!hasSkill(by, 'thrifty')) return cost;
  const [most] = (Object.entries(cost) as [ResId, number][]).reduce((a, b) => (b[1] > a[1] ? b : a));
  return Object.fromEntries((Object.entries(cost) as [ResId, number][]).map(([r, n]) => [r, r === most ? n - SKILL.thrifty : n]).filter(([, n]) => n));
}
export const canMakeGood = (s: Econ, id: GoodId) => atCamp(s) && !goodDef(id).knack && canPay(s, goodCost(id, makerOf(s)));
/** Makes one by hand. It takes no turns. */
export function makeGood(s: Econ, id: GoodId): Econ {
  if (!canMakeGood(s, id)) return s;
  return note(addGood(pay(s, goodCost(id, makerOf(s))), id), 'madeByHand', `${makerOf(s).name} made a ${goodDef(id).name.toLowerCase()}.`);
}

export const canRepair = (s: Econ) => atCamp(s) && s.tools < 100 && canPay(s, ECON.repairCost);
export const repair = (s: Econ): Econ => (canRepair(s) ? note({ ...pay(s, ECON.repairCost), tools: 100 }, 'fixed', 'The tools are fixed.') : s);

export function outpostCost(s: Econ): Cost {
  const n = s.outposts.length;
  return { wood: ECON.outpostCost.wood! + n * ECON.outpostMore.wood!, stone: ECON.outpostCost.stone! + n * ECON.outpostMore.stone! };
}

/** The cost bars say what is missing, so the card does not repeat this. */
export const OUTPOST_SHORT = 'Camp has too little to build it.';

/** What stands in the way of an outpost where the squad is, or null when it can be built. */
export function outpostBlock(s: Econ): string | null {
  const p = placeHere(s);
  if (!p || !isCleared(s, p)) return 'An outpost needs a cleared place.';
  if (bases(s).some((b) => hexDistance(hexOf(b), hexOf(s.at)) < ECON.outpostGap)) return `Too close to ${s.outposts.some((b) => hexDistance(hexOf(b), hexOf(s.at)) < ECON.outpostGap) ? 'another outpost' : 'camp'}.`;
  if (!canPay(s, outpostCost(s))) return OUTPOST_SHORT;
  return null;
}

/** Builds an outpost here, paid for from camp's stores. */
export function buildOutpost(s: Econ): Econ {
  if (outpostBlock(s)) return s;
  const done = elapse(pay(s, outpostCost(s)), ECON.outpostDays * ECON.turnsPerDay);
  const out = scout(settle({ ...done, outposts: [...done.outposts, s.at] }));
  const found = out.read.reduce((n, x, i) => n + (x && !s.read[i] ? 1 : 0), 0);
  return note(out, 'outpost', `Outpost built at the ${nameOf(s, placeHere(s)!).toLowerCase()}. Its scouts found ${found === 0 ? 'nothing new' : `${found} new ${found === 1 ? 'place' : 'places'}`}.`, { place: placeHere(s)!.id });
}

// ---- visitors and the bag ----

/** Someone has to be there to trade: the squad, or a Trader. */
export const canDeal = (s: Econ) => !!s.visitor && (atCamp(s) || !!personOn(s, 'trader'));

/** Everything the visitor sells for what they want: their own goods, and iron and silk to a Trader who is good enough. */
export const sellsOf = (s: Econ, v: Visitor): ResId[] => [...new Set([v.give, ...(traderWits(s) >= ECON.trader.metalAt ? RARE.filter((r) => r !== v.want) : [])])];
/** What the visitor takes and gives in one trade. A Trader with more Wits gets more. */
export function offerOf(s: Econ, v: Visitor, give = v.give): { take: number; get: number } {
  const kind = (r: ResId) => (RES.find((x) => x.id === r)!.kind === 'everyday' ? 'day' : 'part');
  const table = ECON.barter[`${kind(v.want)}${kind(give) === 'day' ? 'Day' : 'Part'}`];
  const [take, get] = table[Math.floor((personOn(s, 'trader')?.attributes.wits ?? 0) / 2)];
  return { take, get };
}
/** Trades the visitor still has time for. The Trader's way with people counts, or without one that of the squad at camp. */
export function tradesLeft(s: Econ): number {
  const deals = personOn(s, 'trader') ? [personOn(s, 'trader')!] : atCamp(s) ? squadOf(s) : [];
  return s.visitor ? Math.max(0, ECON.visitTrades + (deals.some((x) => hasSkill(x, 'haggler')) ? SKILL.haggler : 0) - s.visitor.done) : 0;
}
export const canTrade = (s: Econ, give = s.visitor?.give) => canDeal(s) && !!give && sellsOf(s, s.visitor!).includes(give) && tradesLeft(s) > 0 && s.stores[s.visitor!.want] >= offerOf(s, s.visitor!, give).take;

/** One trade, for the visitor's own goods or something else they sell. */
export function trade(s: Econ, give = s.visitor?.give): Econ {
  if (!give || !canTrade(s, give)) return s;
  const v = s.visitor!;
  const { take, get } = offerOf(s, v, give);
  const paid = pay(s, { [v.want]: take });
  return note({ ...paid, stores: { ...paid.stores, [give]: paid.stores[give] + get }, visitor: { ...v, done: v.done + 1 } }, 'traded', `Traded ${amountsText({ [v.want]: take })} for ${amountsText({ [give]: get })}.`);
}

/** Buying the visitor's artifact takes one of their trades. */
export const canBuyArtifact = (s: Econ) => canDeal(s) && !!s.visitor!.artifact && tradesLeft(s) > 0 && canPay(s, ECON.artifactPrice);
export function buyArtifact(s: Econ): Econ {
  if (!canBuyArtifact(s)) return s;
  const { artifact, ...v } = s.visitor!;
  const { name } = ARTIFACTS.find((a) => a.id === artifact)!;
  return note({ ...pay(s, ECON.artifactPrice), items: [...s.items, artifact!], visitor: { ...v, done: v.done + 1 } }, 'traded', `Bought the ${name} for ${amountsText(ECON.artifactPrice)}.`);
}

/** Offers the visitor a spare bed. The staying kind says yes after a trade. */
export function offerBed(s: Econ): Econ {
  const def = s.visitor && visitorDef(s.visitor.id);
  if (!def?.stays || !canDeal(s) || !s.visitor!.done || s.people.length >= beds(s)) return s;
  const who = comer(s.seed, def.id);
  return note({ ...s, visitor: null, quiet: 0, people: [...s.people, who] }, 'bedTaken', `${def.title} moved into camp, and goes by ${who.name}.`, { who: who.id });
}

/** What is in the squad's bag. At a base it is filled from camp's stock with what the player wants in it. */
export function inBag(s: Econ): Record<GoodId, number> {
  if (!atBase(s)) return s.carry;
  let room = ECON.bag;
  const out = { ...s.bag };
  for (const g of GOODS) room -= out[g.id] = Math.min(s.bag[g.id], s.goods[g.id], room);
  return out;
}

/** How many of a thing go in the bag: no more than camp has, or than the bag holds. */
export function packGood(s: Econ, id: GoodId, n: number): Econ {
  const now = inBag(s);
  const others = Object.entries(now).reduce((sum, [k, v]) => sum + (k === id ? 0 : v), 0);
  return { ...s, bag: { ...now, [id]: Math.max(0, Math.min(n, s.goods[id], ECON.bag - others)) } };
}

/** One more of a thing. It goes in the bag while there is room for it. */
function addGood(s: Econ, id: GoodId): Econ {
  const made = { ...s, goods: { ...s.goods, [id]: s.goods[id] + 1 } };
  if (!atBase(s) || Object.values(inBag(s)).reduce((a, b) => a + b, 0) >= ECON.bag) return made;
  return { ...made, bag: { ...inBag(s), [id]: inBag(s)[id] + 1 } };
}

/** Days at camp or an outpost, resting. */
export const rest = (s: Econ, days: number): Econ => (atBase(s) ? elapse(s, days * ECON.turnsPerDay) : s);

/** The playtest shortcut: every store filled to its cap. */
export const fillStores = (s: Econ): Econ => ({ ...s, stores: Object.fromEntries(RES.map((r) => [r.id, r.kind === 'unknown' ? s.stores[r.id] : Math.max(s.stores[r.id], capOf(s, r.id))])) as Econ['stores'] });
