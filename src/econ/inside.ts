import { armorById, kitWith, weaponById } from '../camp/items';
import { pathGear } from '../camp/levels';
import { carried, enterCorpse, newCorpse, type Inside } from '../corpse/corpse';
import { ensureDungeon } from '../corpse/dungeon';
import { CHAMBER_DEFS, itemDef, type ChamberFight, type Corpse } from '../corpse/mossback';
import type { KindId } from '../fight/rules';
import type { HeroGear } from '../fight/state';
import { giants } from '../gen/giants';
import { hornedMossback } from '../gen/horned';
import { newOverworld, withHeroes } from '../overworld/world';
import { ECON, RES, amountsText, spotDef, type Amounts, type GiantDef, type ResId } from './data';
import { elapse, giantAt, growthOf, healthBonus, healthOf, hungerOf, inBag, loadOf, meet, note, packNow, placeHere, rationsFor, spareRations, squadOf, win, type Econ, type Stay } from './economy';
import { GOODS, type GoodId, type Person } from './people';
import { siteMap } from './sites';
import { worldOf, type Place } from './world';

// Inside a place (economy sandbox, test-only): a giant, or an ordinary place with a small map of its own (sites.ts). The
// squad walks the map and fights in the campaign's open dungeon (src/corpse/dungeon.ts), with the health, armor, level and weapons its people have at camp. Every turn the
// leader takes is a turn on the day clock, so camp goes on meanwhile and the squad eats from its pack.
//
// A giant is camp's once the creature at its heart is down, an ordinary place once every creature is, and the squad is
// out again. It can walk out at any time,
// keeps what it found, and finds the rooms it cleared still clear when it comes back. Whoever falls is gone for good.

/** The room of a giant whose creature has to fall. */
export const HEART = 'j';

/** The first room with a fight, near the way in. */
const NEAR = 'b';

const RES_OF: Record<string, ResId> = { resin: 'resin', sporeSacs: 'spores', sinew: 'bone', bone: 'bone', moss: 'moss' };
/** What something found inside is worth to camp. */
export function worthOf(item: string): Amounts {
  const plain = RES.find((r) => r.kind === 'everyday' && item.startsWith(`${r.id}-`));
  if (plain) return { [plain.id]: ECON.siteFind };
  const out: Amounts = {};
  for (const [r, n] of Object.entries(itemDef(item).gives ?? {})) out[RES_OF[r]] = (out[RES_OF[r]] ?? 0) + n;
  return out;
}
/** Finds that are of use on the way, so they lie in every giant: something to heal with, and a light. */
const USEFUL = ['c-sap', 'i-glow'];
/** What creatures leave behind. The heart's own is the giant's reward. */
const LOOT = ['b-bone', 'd-spores', 'f-pelt'];

/** How tough a place's creatures are against the campaign's. Danger 0 is an ordinary place near camp. */
export const foeHealth = (danger: number) => (!danger ? ECON.weakHealth : ECON.foeHealth + danger * ECON.foeHealthPerDanger);

/** What each of their blows does on top. */
export const foeHarder = (danger: number) => Math.max(0, Math.floor((danger - ECON.foeHarderFrom) * ECON.foeHarderPerDanger));

/** A giant's map from the Lab, with its creatures as tough as it is dangerous and only its own part lying about. */
function giantMap(giant: GiantDef, seed: number, tough: Pick<ChamberFight, 'healthScale' | 'harder'>): Corpse {
  const rooms = CHAMBER_DEFS.map((d) => ({
    ...d,
    enterMoment: undefined,
    winMoment: undefined,
    fight: d.fight && { ...d.fight, ...(d.id === NEAR ? giant.resident : undefined), ...tough, loot: d.fight.loot.filter((x) => LOOT.includes(x)) },
  }));
  const drawn = hornedMossback(seed, rooms, giants.find((x) => x.toLowerCase() === giant.id));
  return { ...drawn, finds: drawn.finds.filter((f) => USEFUL.includes(f.id) || worthOf(f.id)[giant.gives]) };
}

const maps = new Map<string, Corpse>();
const MAPS_KEPT = 4;
/** The place's map: the same every time the squad comes back to it. */
export function mapOf(s: Econ, p: Place): Corpse {
  const key = `${s.seed}:${p.id}`;
  let map = maps.get(key);
  if (!map) {
    const seed = (s.seed * 1009 + p.id * 7919) >>> 0;
    const tough = { healthScale: foeHealth(p.danger), harder: foeHarder(p.danger) };
    map = p.spot ? siteMap(p.spot, p.size, p.danger, seed, tough) : giantMap(giantAt(s, p)!, seed, tough);
    if (maps.size >= MAPS_KEPT) maps.delete(maps.keys().next().value!);
    maps.set(key, map);
  }
  return map;
}

export const kindOf = (who: Person) => who.id as KindId;

const stockOf = (bag: Record<GoodId, number>) => Object.fromEntries(GOODS.map((g) => [g.use, bag[g.id]]));

/** What someone brings into a fight. */
export function gearOf(s: Econ, who: Person): HeroGear {
  const load = loadOf(s, who);
  const held = load.map((w) => weaponById(w.fights ?? w.id));
  const melee = held.find((w) => w.hand !== 'ranged') ?? null;
  const ranged = held.find((w) => w.hand !== 'melee') ?? null;
  const { path } = growthOf(s, who.id);
  const learned = pathGear(kindOf(who), path);
  const [strength, agility] = who.fight;
  return {
    ...learned,
    // The campaign's Brewer brings flasks of its own. Here what is in the bag is for anyone.
    kit: [...kitWith(kindOf(who), melee, ranged).filter((a) => a !== 'bomb' && a !== 'salve'), ...GOODS.map((g) => g.use)],
    armor: armorById(s.armor[who.id] ?? null).armor,
    hpBonus: healthBonus(s, who),
    melee: melee?.id ?? null,
    ranged: ranged?.id ?? null,
    spares: [],
    ignites: held.some((w) => w.ignites),
    shotBonus: (learned.shotBonus ?? 0) + (!who.hero && strength >= ECON.guestStrong ? 1 : 0),
    sightBonus: (learned.sightBonus ?? 0) + (!who.hero && agility >= ECON.guestKeen ? 1 : 0),
    stock: stockOf(inBag(s)),
  };
}

/** The squad goes into the place it stands at. */
export function enter(s: Econ): Econ {
  const p = placeHere(s);
  if (!p || s.holdings[p.id] || s.inside) return s;
  const map = mapOf(s, p);
  const squad = squadOf(s);
  const fresh = withHeroes(newOverworld([kindOf(squad[0])]), squad.map((x) => ({ kind: kindOf(x), gear: gearOf(s, x) })), kindOf(squad[0]));
  const world = { ...fresh, squad: fresh.squad.map((m) => ({ ...m, hp: Math.max(1, m.maxHp - (s.wounds[m.kind] ?? 0)) })) };
  const now = ensureDungeon({ world, corpse: enterCorpse(world, s.sites[p.id] ?? newCorpse(map.board.layout.size + p.id, map), map) }, map);
  return { ...s, inside: { place: p.id, now, part: 0, acts: 0, since: { turn: s.turn, log: s.log.length, pack: packNow(s), people: s.people } } };
}

export const placeInside = (s: Econ): Place => worldOf(s.seed).places[s.inside!.place];
/** The rooms whose creatures have to fall: the heart of a giant, all of an ordinary place. */
export const roomsToWin = (s: Econ): string[] => (placeInside(s).spot ? mapOf(s, placeInside(s)).chambers.filter((ch) => ch.fight).map((ch) => ch.id) : [HEART]);
/** Whether the place the squad is inside is won, once it is out. */
export const isWon = (s: Econ) => roomsToWin(s).every((id) => s.inside!.now.corpse.cleared.includes(id));

/** The squad's health in the dungeon, all of it lowered by what hunger took. */
function weaken(now: Inside, by: number): Inside {
  const less = (hp: number) => Math.max(1, hp - by);
  const d = now.corpse.dungeon;
  return {
    world: { ...now.world, squad: now.world.squad.map((m) => ({ ...m, hp: less(m.hp) })) },
    corpse: d ? { ...now.corpse, dungeon: { ...d, units: d.units.map((u) => (u.side === 'hero' && u.alive ? { ...u, hp: less(u.hp) } : u)) } } : now.corpse,
  };
}

/** The bag is shared: what one of them used is gone for all. */
function share(s: Econ, now: Inside): { s: Econ; now: Inside } {
  const before = s.inside!.now.corpse.dungeon;
  const d = now.corpse.dungeon;
  if (!before || !d) return { s, now };
  const left = { ...s.carry };
  const goods = { ...s.goods };
  for (const g of GOODS) {
    for (const u of before.units) {
      const used = (u.stock[g.use] ?? 0) - (d.units.find((v) => v.id === u.id)?.stock[g.use] ?? 0);
      if (u.side !== 'hero' || used <= 0) continue;
      left[g.id] -= used;
      goods[g.id] -= used;
    }
  }
  if (GOODS.every((g) => left[g.id] === s.carry[g.id])) return { s, now };
  const stock = stockOf(left);
  return {
    s: { ...s, carry: left, goods },
    now: {
      world: { ...now.world, squad: now.world.squad.map((m) => ({ ...m, gear: { ...m.gear, stock } })) },
      corpse: { ...now.corpse, dungeon: { ...d, units: d.units.map((u) => (u.side === 'hero' ? { ...u, stock: { ...stock } } : u)) } },
    },
  };
}

/** The dungeon moved on to `now`: the clock, the pack and camp follow, and whoever fell is gone. */
export function goOn(s: Econ, now: Inside): Econ {
  if (!s.inside || s.inside.now === now) return s;
  ({ s, now } = share(s, now));
  const stay = s.inside!;
  // The leader's own turns count. After the lead has passed on, those of whoever has it now.
  const lead = now.world.squad.length ? now.world.leader : stay.now.world.leader;
  const acts = (i: Inside) => i.corpse.dungeon?.turns.acts[lead] ?? 0;
  const took = Math.max(0, acts(now) - acts(stay.now));
  const due = stay.part + took * (s.items.includes('claw') ? ECON.clawShare : 1);
  let next = elapse(s, Math.floor(due), true, ECON.insideEats);
  const hunger = hungerOf(next) - hungerOf(s);
  next = { ...next, inside: { ...stay, acts: stay.acts + took, part: due - Math.floor(due), now: hunger ? weaken(now, hunger) : now } };
  const fell = squadOf(s).filter((x) => !now.world.squad.some((m) => m.kind === x.id));
  if (fell.length) next = bury(next, fell);
  return now.world.squad.length ? { ...next, lead: now.world.leader } : lose(next);
}

function bury(s: Econ, fell: Person[]): Econ {
  const gone = (id: string) => fell.some((x) => x.id === id);
  const keep = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([id]) => !gone(id)));
  // Their weapons and armor are carried home.
  return fell.reduce((n, x) => note(n, `The ${x.name} fell.`), { ...s, fallen: [...s.fallen, ...fell.map((x) => x.id)], people: s.people.filter((x) => !gone(x.id)), picks: keep(s.picks), armor: keep(s.armor), growth: keep(s.growth), wounds: keep(s.wounds) });
}

/** What a place remembers once the squad is out of it. */
const kept = (stay: Stay) => ({ ...stay.now.corpse, slots: {}, pack: [], dungeon: undefined });

/** Everyone who went in fell. Whoever is left at camp goes on, a hero first. */
function lose(s: Econ): Econ {
  const stay = s.inside!;
  const { camp } = worldOf(s.seed);
  const next = s.people.find((x) => x.hero) ?? s.people[0];
  return {
    ...note(s, next ? `Nobody came back. The ${next.name} takes over the expedition.` : 'Nobody came back, and nobody is left at camp.'),
    inside: null,
    sites: { ...s.sites, [stay.place]: kept(stay) },
    at: camp,
    prev: camp,
    pack: 0,
    gathered: 0,
    starved: 0,
    goods: Object.fromEntries(GOODS.map((g) => [g.id, s.goods[g.id] - s.carry[g.id]])) as Econ['goods'],
    people: s.people.map((x) => (x === next ? { ...x, job: 'trip' as const } : x)),
    lead: next?.id ?? '',
  };
}

/** What the squad carries out, by material. */
export function haul(now: Inside): Amounts {
  const out: Amounts = {};
  for (const id of carried(now.corpse)) for (const [r, n] of Object.entries(worthOf(id)) as [ResId, number][]) out[r] = (out[r] ?? 0) + n;
  return out;
}

/** What to call a place in a sentence, giving nothing away. */
export const plainName = (p: Place) => (!p.spot ? 'giant' : p.spot === 'garden' ? 'garden' : spotDef(p.spot).name.toLowerCase());

/** The squad walks out the way it came, with what it found. If it won, the place is camp's. */
export function leave(s: Econ): Econ {
  const stay = s.inside;
  if (!stay) return s;
  const p = placeInside(s);
  const got = haul(stay.now);
  const stores = { ...s.stores };
  for (const [r, n] of Object.entries(got) as [ResId, number][]) stores[r] += n;
  const wounds = Object.fromEntries(squadOf(s).map((x) => [x.id, healthOf(s, x) - (stay.now.world.squad.find((m) => m.kind === x.id)?.hp ?? 1)]));
  const out: Econ = { ...s, inside: null, stores, wounds, sites: { ...s.sites, [p.id]: kept(stay) } };
  const found = Object.keys(got).length ? `The squad carried out ${amountsText(got)}.` : '';
  if (isWon(s)) return win(found ? note(out, found) : out, p);
  return note(out, `The squad walked out of the ${plainName(p)}. ${found || 'It carried nothing out.'}`);
}

/** Creatures seen inside go in the journal. */
export const see = (s: Econ, kinds: KindId[]): Econ => meet(s, kinds.map((k) => (k === 'feedRoot' ? 'orchid' : k)));

/** Turns inside until only the walk home is left in the pack. */
export const turnsLeft = (s: Econ) => Math.floor(spareRations(s) / (rationsFor(s, 1) * ECON.insideEats) + 1e-6);

/** What a find is worth to camp, for the bag. */
export const worthLine = (item: string) => amountsText(worthOf(item));
