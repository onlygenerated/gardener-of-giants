import { ACTIONS, UNIT_KINDS } from '../fight/rules';
import { armorById, kitWith, weaponById } from '../camp/items';
import { carried, enterCorpse, newCorpse, walkable, type CorpseState, type Inside } from '../corpse/corpse';
import { ensureDungeon } from '../corpse/dungeon';
import { CHAMBER_DEFS, itemDef, type ChamberFight, type Corpse } from '../corpse/mossback';
import type { KindId } from '../fight/rules';
import type { HeroGear } from '../fight/state';
import { giants } from '../gen/giants';
import { hornedMossback } from '../gen/horned';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../hex/hex';
import { newOverworld, withHeroes } from '../overworld/world';
import { ECON, amountsText, spotDef, type Amounts, type GiantDef, type ResId } from './data';
import { bank, elapse, giantAt, hasSkill, healthOf, hasLeft, holdsOf, inBag, isHungry, leftAt, nameAt, needsClearing, loadOf, meet, note, packBag, placeHere, practise, settle, squadOf, sum, win, type Econ } from './economy';
import { GOODS, SKILL, goodDef, type Attribute, type GoodId, type Person } from './people';
import { clearedLayers, dangerOf, depthOf, isRetaken, layerKey, layerToClear } from './depths';
import { findId, findName, findWorth, layerMap, siteMap } from './sites';
import { createRng } from '../rng';
import { worldOf, type Place } from './world';

// Inside a place (the game's economy): a giant, or an ordinary place with a small map of its own (sites.ts). The
// squad walks the map and fights in the campaign's open dungeon (src/corpse/dungeon.ts), with the health, armor, skills and weapons its people have at camp. Every turn the
// leader takes is a turn on the day clock, so camp goes on meanwhile and everyone eats.
//
// A giant is camp's once the creature at its heart is down, an ordinary place once every creature is, and the squad is
// out again. A mine or a great tree has a map for each of its layers, with stairs between them (takeStairs), and everything
// is settled once the squad is out of the first one. Camp gets only what the squad carries out: things lying about, and what creatures leave behind. The squad can
// walk out at any time, finds the rooms it cleared still clear when it comes back, and can go back into a cleared place for
// what it missed. Whoever falls is gone for good.

/** The room of a giant whose creature has to fall. */
export const HEART = 'j';

/** The first room with a fight, near the way in. */
const NEAR = 'b';

const RES_OF: Record<string, ResId> = { resin: 'resin', sporeSacs: 'spores', sinew: 'bone', bone: 'bone', moss: 'moss' };
/** What something found inside is worth to camp. */
export function worthOf(item: string): Amounts {
  const plain = findWorth(item);
  if (plain) return plain;
  const out: Amounts = {};
  for (const [r, n] of Object.entries(itemDef(item).gives ?? {})) out[RES_OF[r]] = (out[RES_OF[r]] ?? 0) + n;
  return out;
}
/** Finds that are of use on the way, so they lie in every giant: something to heal with, and a light. */
const USEFUL = ['c-sap', 'i-glow'];
/** What the other creatures leave behind. The heart's own is worked out in giantMap. */
const LOOT = ['b-bone', 'd-spores', 'f-pelt'];

/** How tough a place's creatures are against the campaign's. Danger 0 is an ordinary place near camp. */
export const foeHealth = (danger: number) => (!danger ? ECON.weakHealth : ECON.foeHealth + danger * ECON.foeHealthPerDanger);
/** The same two for an ordinary place, where the harder ones near camp have their own. */
export const siteHealth = (danger: number) => (danger === ECON.hardDanger ? ECON.hardHealth : foeHealth(danger));
export const siteHarder = (danger: number) => (danger === ECON.hardDanger ? ECON.hardBlows : foeHarder(danger));

/** What each of their blows does on top. */
export const foeHarder = (danger: number) => Math.max(0, Math.floor((danger - ECON.foeHarderFrom) * ECON.foeHarderPerDanger));

/** The rooms where the rest of a giant's own part and silk lies. */
const SIDE = ['c', 'd', 'e', 'g', 'h', 'i'];
/** Fewer hexes than this and there may be no free spot. */
const SIDE_ROOM = 20;

/** The side rooms that have no creature of their own on the Lab's map, and are off the way to the heart. */
const QUIET = ['c', 'e', 'g', 'h'];
/** Who else may live in one of them. */
const EXTRA: { foe: KindId; intro: string }[] = [
  { foe: 'mossBoar', intro: 'A moss boar charges out of cover.' },
  { foe: 'glowBeetle', intro: 'A swarm of glow beetles comes out of the ground.' },
  { foe: 'puffcap', intro: 'A mushroom gets up and walks.' },
  { foe: 'vineSnake', intro: 'One of the vines lets go of its branch, and it has eyes.' },
];

/** The hexes of the shortest way over open ground. */
function shortest(from: Hex, to: Hex, map: Corpse): Hex[] {
  const back = new Map<string, Hex>([[hexKey(from), from]]);
  const queue = [from];
  for (const h of queue) {
    if (hexEquals(h, to)) break;
    for (const n of neighbors(h)) if (!back.has(hexKey(n)) && walkable(n, map)) (back.set(hexKey(n), h), queue.push(n));
  }
  const path: Hex[] = [];
  for (let h = to; !hexEquals(h, from) && back.has(hexKey(h)); h = back.get(hexKey(h))!) path.unshift(h);
  return path;
}

/** The ways to the heart: the shortest one, and the one past the other rooms with creatures. */
function waysToHeart(map: Corpse): Hex[] {
  const [b, d, f, heart] = ['b', 'd', 'f', HEART].map((id) => map.chambers.find((ch) => ch.id === id)!.at!);
  return [map.mouth, ...shortest(map.mouth, heart, map), ...shortest(map.mouth, b, map), ...shortest(b, d, map), ...shortest(d, f, map), ...shortest(f, heart, map)];
}

/**
 * One more creature, in a quiet side room well off the way to the heart, so that way stays as hard as it was. It stands
 * where the room has the most of itself round it, and leaves some of the giant's part behind.
 */
function extraCreature(map: Corpse, gives: ResId, rng: () => number, tough: Pick<ChamberFight, 'healthScale' | 'harder'>): Corpse {
  const route = waysToHeart(map);
  const off = (h: Hex) => Math.min(...route.map((x) => hexDistance(x, h)));
  const rooms = map.chambers
    .filter((ch) => QUIET.includes(ch.id))
    .map((ch) => {
      const own = new Set(ch.hexes.map(hexKey));
      const round = (h: Hex) => neighbors(h).filter((n) => own.has(hexKey(n))).length;
      const spots = ch.hexes.filter((h) => walkable(h, map) && !map.finds.some((f) => hexEquals(f.hex, h))).map((h) => ({ h, far: off(h), round: round(h) }));
      spots.sort((a, b) => Number(b.far >= ECON.extraOff) - Number(a.far >= ECON.extraOff) || b.round - a.round || b.far - a.far);
      return { ch, spot: spots[0] };
    });
  const clear = rooms.filter((x) => x.spot.far >= ECON.extraOff);
  const from = clear.length ? clear : [rooms.sort((a, b) => b.spot.far - a.spot.far)[0]];
  const { ch, spot } = from[Math.floor(rng() * from.length)];
  const { foe, intro } = EXTRA[Math.floor(rng() * EXTRA.length)];
  const fight: ChamberFight = { ...tough, foes: [foe], intro, loot: [findId(gives, ECON.extraDrop, 5)] };
  // Creatures start at the first hex of a room with no feature.
  const chambers = map.chambers.map((x) => (x === ch ? { ...x, fight, hexes: [spot.h, ...x.hexes.filter((h) => !hexEquals(h, spot.h))] } : x));
  return { ...map, chambers };
}

/** A giant's map from the Lab, with its creatures as tough as it is dangerous. Much of its own part and silk drops from the one at its heart, and the rest lies in two of the side rooms. */
function giantMap(giant: GiantDef, seed: number, tough: Pick<ChamberFight, 'healthScale' | 'harder'>): Corpse {
  const { corpseHolds: all, heartHolds: heart } = ECON;
  const drops = [findId(giant.gives, heart.own, 1), findId('silk', heart.silk, 2), ...(giant.oddity ? [findId(giant.oddity, 1, 1)] : [])];
  const rooms = CHAMBER_DEFS.map((d) => ({
    ...d,
    enterMoment: undefined,
    winMoment: undefined,
    fight: d.fight && { ...d.fight, ...(d.id === NEAR ? giant.resident : undefined), ...tough, loot: d.id === HEART ? drops : d.fight.loot.filter((x) => LOOT.includes(x)) },
  }));
  const drawn = hornedMossback(seed, rooms, giants.find((x) => x.toLowerCase() === giant.id));
  const finds = drawn.finds.filter((f) => USEFUL.includes(f.id) || worthOf(f.id)[giant.gives]);
  const rng = createRng(seed ^ 0x2f6e2b);
  const taken = [...drawn.finds.map((f) => f.hex), ...drawn.chambers.flatMap((ch) => ch.at ?? [])];
  const side = drawn.chambers.filter((ch) => SIDE.includes(ch.id) && ch.hexes.length > SIDE_ROOM);
  for (const id of [findId(giant.gives, all.own - heart.own, 3), findId('silk', all.silk - heart.silk, 4)]) {
    const [ch] = side.splice(Math.floor(rng() * side.length), 1);
    const spots = ch.hexes.filter((h) => !taken.some((x) => hexDistance(x, h) < 2));
    const hex = spots[Math.floor(rng() * spots.length)];
    finds.push({ id, hex, chamber: ch.id, at: [0, 0] });
  }
  return extraCreature({ ...drawn, finds }, giant.gives, createRng(seed ^ 0x3c6ef3), tough);
}

/** Amounts with others taken off. */
const less = (all: Amounts, off: Amounts): Amounts => Object.fromEntries((Object.entries(all) as [ResId, number][]).map(([r, n]) => [r, n - (off[r] ?? 0)]).filter(([, n]) => n));

const maps = new Map<string, Corpse>();
const MAPS_KEPT = 6;
/** The layer the squad is on in there, or else the one it would have to clear. */
const layerNow = (s: Econ, p: Place) => (s.inside?.place === p.id ? s.inside.level : layerToClear(s, p));

/** The map of one layer of a place: the same every time the squad comes back to it, but for the stairs, which come with the next layer, and what lives there. */
export function mapOf(s: Econ, p: Place, layer = layerNow(s, p)): Corpse {
  const { found, haul = {} } = depthOf(s, p);
  const retaken = isRetaken(s, p);
  const key = [s.seed, p.id, layer, found > layer, retaken, layer > 2 ? JSON.stringify(haul) : ''].join(':');
  let map = maps.get(key);
  if (!map) {
    const seed = (s.seed * 1009 + p.id * 7919 + (layer - 1) * 104729) >>> 0;
    const danger = dangerOf(s, p, layer);
    const tough = { healthScale: siteHealth(danger), harder: siteHarder(danger) };
    map = p.spot
      ? layer > 1
        ? layerMap(p.spot, layer, p.size, danger, seed, layer > 2 ? less(holdsOf(s, p, layer), haul) : holdsOf(s, p, layer), tough, haul)
        : siteMap(p.spot, p.size, p.danger, seed, holdsOf(s, p, 1), tough, retaken ? danger : undefined)
      : giantMap(giantAt(s, p)!, seed, { healthScale: foeHealth(p.danger), harder: foeHarder(p.danger) });
    if (p.spot && found <= layer) map = { ...map, stairs: undefined };
    if (maps.size >= MAPS_KEPT) maps.delete(maps.keys().next().value!);
    maps.set(key, map);
  }
  return map;
}

export const kindOf = (who: Person) => who.id as KindId;

/** The things in the bag that are used in a fight. */
const USED = GOODS.flatMap((g) => (g.use ? [{ id: g.id, use: g.use }] : []));
const stockOf = (bag: Record<GoodId, number>) => Object.fromEntries(USED.map((g) => [g.use, bag[g.id]]));

/** What is taken off every hit on someone, by what they wear and by a shield. */
export const armorOf = (s: Econ, who: Person) => armorById(s.armor[who.id] ?? null).armor + loadOf(s, who).reduce((n, w) => n + (w.armor ?? 0), 0);
/** What someone brings into a fight. */
export function gearOf(s: Econ, who: Person): HeroGear {
  const load = loadOf(s, who);
  const held = load.map((w) => weaponById(w.fights ?? w.id));
  const melee = held.find((w) => w.hand !== 'ranged') ?? null;
  const ranged = held.find((w) => w.hand !== 'melee') ?? null;
  const { agility, knack } = who.attributes;
  const deft = knack >= ECON.deftAt;
  return {
    name: who.name,
    // What is in the bag is for anyone.
    kit: [...kitWith(kindOf(who), melee, ranged), ...(hasSkill(who, 'mark') ? (['mark'] as const) : []), ...USED.map((g) => g.use)],
    armor: armorOf(s, who),
    // A fight starts from the campaign's health for their kind.
    hpBonus: healthOf(s, who) - UNIT_KINDS[kindOf(who)].hp,
    melee: melee?.id ?? null,
    ranged: ranged?.id ?? null,
    spares: [],
    ignites: held.some((w) => w.ignites),
    shotBonus: strongHits(who),
    aimBonus: hasSkill(who, 'sharpshot') ? SKILL.sharpshot : 0,
    sightBonus: agility >= ECON.keenAt ? 1 : 0,
    healBonus: (hasSkill(who, 'healer') ? SKILL.healer : 0) + (deft ? ECON.deftHeal : 0),
    slowBonus: deft ? ECON.deftSlow : 0,
    weak: isHungry(s) ? ECON.hungryWeak : 0,
    stock: stockOf(inBag(s)),
  };
}

/** The rooms of a map with creatures. */
const fightRooms = (map: Corpse) => map.chambers.filter((ch) => ch.fight).map((ch) => ch.id);

/** How the squad finds a layer: as it left it, and in a clear one with nobody about and the way through known. */
function siteOf(s: Econ, p: Place, layer: number): CorpseState {
  const map = mapOf(s, p, layer);
  const key = layerKey(p, layer);
  // One that was emptied with nobody in it (clearNow, or a save from before layers had maps of their own).
  const c = s.sites[key] ?? { ...newCorpse(map.board.layout.size + p.id, map), taken: s.left[key] ? map.finds.map((f) => f.id) : [] };
  if (!p.spot || layer > clearedLayers(s, p)) return c;
  const open = layer < depthOf(s, p).found ? map.board.layout.hexes.filter((h) => walkable(h, map)) : [];
  return { ...c, cleared: fightRooms(map), explored: open.length ? [...new Set([...c.explored, ...open.flatMap((h) => [h, ...neighbors(h).filter((n) => map.board.byKey.has(hexKey(n)))]).map(hexKey)])] : c.explored };
}

/** The squad goes into the place it stands at. A cleared one opens only while something is left in it. */
export function enter(from: Econ): Econ {
  const p = placeHere(from);
  if (!p || from.inside || (!needsClearing(from, p) && !hasLeft(from, p))) return from;
  // At an outpost it fills the bag first, as it does for the road.
  const s = packBag(from);
  const map = mapOf(s, p, 1);
  const squad = squadOf(s);
  const fresh = withHeroes(newOverworld([kindOf(squad[0])]), squad.map((x) => ({ kind: kindOf(x), gear: gearOf(s, x) })), kindOf(squad[0]));
  const world = { ...fresh, squad: fresh.squad.map((m) => ({ ...m, hp: Math.max(1, m.maxHp - (s.wounds[m.kind] ?? 0)) })) };
  const now = ensureDungeon({ world, corpse: enterCorpse(world, siteOf(s, p, 1), map) }, map);
  return { ...s, inside: { place: p.id, level: 1, now, part: 0, acts: 0, since: { turn: s.turn, log: s.log.length, people: s.people } } };
}

export const placeInside = (s: Econ): Place => worldOf(s.seed).places[s.inside!.place];
/** The rooms whose creatures have to fall: the heart of a giant, all of an ordinary place or of the layer the squad is on. */
export const roomsToWin = (s: Econ): string[] => (placeInside(s).spot ? fightRooms(mapOf(s, placeInside(s))) : [HEART]);
/** Whether creatures may still be about: in any place not cleared, and in the side rooms of a cleared giant. */
export const foesLeft = (s: Econ, p: Place) => needsClearing(s, p) || (!p.spot && mapOf(s, p).chambers.some((ch) => ch.fight && !s.sites[p.id]?.cleared.includes(ch.id)));
/** Whether the place the squad is inside is won, once it is out, or the layer it is on. */
export const isWon = (s: Econ) => roomsToWin(s).every((id) => s.inside!.now.corpse.cleared.includes(id));
/** How many layers of the place the squad is inside are clear, counting what it has done on this visit. */
function layersWon(s: Econ): number {
  const p = placeInside(s);
  const { level } = s.inside!;
  // Nobody goes on to a layer before the one above it is clear.
  let n = Math.max(clearedLayers(s, p), level - 1, isWon(s) ? level : 0);
  const isClear = (layer: number) => fightRooms(mapOf(s, p, layer)).every((id) => s.sites[layerKey(p, layer)]?.cleared.includes(id));
  while (p.spot && n < depthOf(s, p).found && n + 1 !== level && isClear(n + 1)) n++;
  return n;
}
/** Whether the squad has won something on this visit that is not camp's yet: the place, or a new layer of it. */
export const hasWon = (s: Econ) => layersWon(s) > clearedLayers(s, placeInside(s));
/** Whether there is something for the squad to do past the stairs of the layer it is on: `fetch` counts what it left there too. */
export function moreBeyond(s: Econ, fetch: boolean): boolean {
  const p = placeInside(s);
  const { found } = depthOf(s, p);
  const won = layersWon(s);
  for (let layer = s.inside!.level + 1; layer <= found; layer++) if (layer > won || (fetch && Object.keys(leftAt(s, p, layer)).length)) return true;
  return false;
}

/** The squad turns hungry, or eats again: what each of them hits with follows. */
function setWeak(now: Inside, weak: number): Inside {
  const d = now.corpse.dungeon;
  return {
    world: { ...now.world, squad: now.world.squad.map((m) => ({ ...m, gear: { ...m.gear, weak } })) },
    corpse: d ? { ...now.corpse, dungeon: { ...d, units: d.units.map((u) => (u.side === 'hero' ? { ...u, weak } : u)) } } : now.corpse,
  };
}

/** Whether a whetstone can be used now: one is in the bag, and none has been used in here. */
export const canHone = (s: Econ) => !!s.inside && !s.inside.honed && s.carry.whetstone > 0;
const strongHits = (who?: Person) => (who && who.attributes.strength >= ECON.strongAt ? 1 : 0);
/** Everyone in there hits with a sharpened weapon. The same again when they already do. */
function sharpened(s: Econ, now: Inside): Inside {
  const hits = (id: string) => strongHits(s.people.find((x) => x.id === id)) + ECON.whetstone;
  const d = now.corpse.dungeon;
  if (now.world.squad.every((m) => m.gear?.shotBonus === hits(m.kind)) && (!d || d.units.every((u) => u.side !== 'hero' || u.shotBonus === hits(u.kind)))) return now;
  return {
    world: { ...now.world, squad: now.world.squad.map((m) => ({ ...m, gear: { ...m.gear, shotBonus: hits(m.kind) } })) },
    corpse: d ? { ...now.corpse, dungeon: { ...d, units: d.units.map((u) => (u.side === 'hero' ? { ...u, shotBonus: hits(u.kind) } : u)) } } : now.corpse,
  };
}
/** Sharpens everyone's weapons: they hit for 1 more until the squad is out. It takes no time. */
export function hone(s: Econ): Econ {
  if (!canHone(s)) return s;
  const used = (all: Econ['goods']) => ({ ...all, whetstone: all.whetstone - 1 });
  return note({ ...s, carry: used(s.carry), goods: used(s.goods), inside: { ...s.inside!, honed: true, now: sharpened(s, s.inside!.now) } }, 'honed', `The squad used a ${goodDef('whetstone').name.toLowerCase()}.`);
}

/** The bag is shared: what one of them used is gone for all. */
function share(s: Econ, now: Inside): { s: Econ; now: Inside } {
  const before = s.inside!.now.corpse.dungeon;
  const d = now.corpse.dungeon;
  if (!before || !d) return { s, now };
  const left = { ...s.carry };
  const goods = { ...s.goods };
  for (const g of USED) {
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

/** What each action teaches: blows Strength, shots Agility, and what comes out of the bag Knack. */
const TEACHES = (Object.keys(ACTIONS) as (keyof typeof ACTIONS)[]).reduce<Partial<Record<string, Attribute>>>((all, a) => {
  const { effect, melee } = ACTIONS[a];
  const teaches = GOODS.some((g) => g.use === a) ? 'knack' : effect !== 'shot' ? undefined : melee ? 'strength' : 'agility';
  return teaches ? { ...all, [a]: teaches } : all;
}, {});

/** Notes what everyone did since the squad was at `before`, for them to learn from. */
function practised(s: Econ, before: Inside, now: Inside): Econ {
  const used = now.corpse.dungeon?.turns.used ?? {};
  const had = before.corpse.dungeon?.turns.used ?? {};
  if (used === had) return s;
  for (const [id, acts] of Object.entries(used)) {
    if (acts === had[id]) continue;
    for (const [a, n] of Object.entries(acts)) if (TEACHES[a] && n > (had[id]?.[a as keyof typeof acts] ?? 0)) s = practise(s, id, TEACHES[a]);
  }
  return s;
}

/** The dungeon moved on to `now`: the clock and camp follow, and whoever fell is gone. */
export function goOn(s: Econ, now: Inside): Econ {
  if (!s.inside || s.inside.now === now) return s;
  ({ s, now } = share(s, now));
  // A turn that was under way when the whetstone came out does not undo it.
  if (s.inside!.honed) now = sharpened(s, now);
  const stay = s.inside!;
  s = practised(s, stay.now, now);
  // The leader's own turns count. After the lead has passed on, those of whoever has it now.
  const lead = now.world.squad.length ? now.world.leader : stay.now.world.leader;
  const acts = (i: Inside) => i.corpse.dungeon?.turns.acts[lead] ?? 0;
  const took = Math.max(0, acts(now) - acts(stay.now));
  const due = stay.part + took * (s.items.includes('claw') ? ECON.clawShare : 1);
  let next = elapse(s, Math.floor(due));
  const hungry = isHungry(next);
  next = { ...next, inside: { ...stay, acts: stay.acts + took, part: due - Math.floor(due), now: hungry !== isHungry(s) ? setWeak(now, hungry ? ECON.hungryWeak : 0) : now } };
  const fell = squadOf(s).filter((x) => !now.world.squad.some((m) => m.kind === x.id));
  if (fell.length) next = bury(next, fell);
  return now.world.squad.length ? { ...next, lead: now.world.leader } : lose(next);
}

function bury(s: Econ, fell: Person[]): Econ {
  const gone = (id: string) => fell.some((x) => x.id === id);
  const keep = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([id]) => !gone(id)));
  // Their weapons and armor are carried home.
  return fell.reduce((n, x) => note(n, 'fell', `${x.name} fell.`, { who: x.id }), { ...s, fallen: [...s.fallen, ...fell.map((x) => x.id)], people: s.people.filter((x) => !gone(x.id)), picks: keep(s.picks), armor: keep(s.armor), wounds: keep(s.wounds) });
}

/** What can still be carried out of a place: finds nobody took, and what the creatures left alive would leave behind. */
export const stillIn = (map: Corpse, c: CorpseState): Amounts =>
  sum(...map.finds.filter((f) => !c.taken.includes(f.id)).map((f) => worthOf(f.id)), ...map.chambers.filter((ch) => !c.cleared.includes(ch.id)).flatMap((ch) => (ch.fight?.loot ?? []).map(worthOf)));

/** What a place remembers of the layer the squad is on once it is out of it. */
function kept(s: Econ): Pick<Econ, 'sites' | 'left'> {
  const { level, now } = s.inside!;
  const key = layerKey(placeInside(s), level);
  return {
    sites: { ...s.sites, [key]: { ...now.corpse, slots: {}, pack: [], dungeon: undefined } },
    left: { ...s.left, [key]: stillIn(mapOf(s, placeInside(s)), now.corpse) },
  };
}

/** The place on the squad's way: 1 on to the next layer, -1 back to the one before. */
export type Way = 1 | -1;
/** Why the squad cannot take the stairs on, or null when it can. The way back is always open. */
export const stairsBlock = (s: Econ): string | null => (isWon(s) ? null : 'Creatures are still about. Clear this level first.');

/**
 * The squad takes the stairs to another layer, with everything it carries. It takes no turn: the step onto them was one.
 * A creature that hunted it stays behind, whole again, as when the squad walks out of a place.
 */
export function takeStairs(s: Econ, way: Way): Econ {
  const stay = s.inside;
  if (!stay) return s;
  const p = placeInside(s);
  const level = stay.level + way;
  if (level < 1 || level > depthOf(s, p).found || (way > 0 && stairsBlock(s))) return s;
  const left: Econ = { ...s, ...kept(s) };
  const map = mapOf(s, p, level);
  const { world, corpse } = stay.now;
  const { slots, pack, dungeon } = corpse;
  const next = ensureDungeon({ world, corpse: { ...enterCorpse(world, siteOf(left, p, level), map, way > 0 ? map.mouth : map.stairs), slots, pack } }, map);
  // Everyone keeps the stance they had. A post was a spot on the other layer.
  const stances = Object.fromEntries(Object.entries(dungeon?.stances ?? {}).filter(([, x]) => x !== 'hold'));
  const now = { ...next, corpse: { ...next.corpse, dungeon: { ...next.corpse.dungeon!, stances } } };
  // What a squad on its own remembers of the ground was of the other layer.
  const auto = stay.auto && { ...stay.auto, known: {}, searched: [], asked: stay.auto.asked.filter((x) => x.startsWith('hurt:')), fetch: null, goal: null, quiet: 0, mark: '', low: Infinity };
  return { ...left, inside: { ...stay, level, now, ...(auto && { auto }) } };
}

/** Everyone who went in fell. Whoever is left at camp goes on, one of the first three before the others. */
function lose(s: Econ): Econ {
  const { camp } = worldOf(s.seed);
  const next = s.people.find((x) => x.first) ?? s.people[0];
  return {
    ...note(s, 'lost', next ? `Nobody came back. ${next.name} leads the squad now.` : 'Nobody came back, and nobody is left at camp.'),
    inside: null,
    ...kept(s),
    at: camp,
    prev: camp,
    goods: Object.fromEntries(GOODS.map((g) => [g.id, s.goods[g.id] - s.carry[g.id]])) as Econ['goods'],
    people: s.people.map((x) => (x === next ? { ...x, job: 'trip' as const } : x)),
    lead: next?.id ?? '',
    outing: { turns: 0, did: {} },
  };
}

/** What the squad carries out, by material. */
export const haul = (now: Inside): Amounts => sum(...carried(now.corpse).map(worthOf));
/** The names of the food among these things, each once. */
export const foodNames = (items: string[]): string[] => [...new Set(items.filter((id) => worthOf(id).food).flatMap((id) => findName(id) ?? []))];
/** The food still lying in a place, by name. Only its first layer has any. */
export const foodLeft = (s: Econ, p: Place): string[] => foodNames(mapOf(s, p, 1).finds.filter((f) => !s.sites[p.id]?.taken.includes(f.id)).map((f) => f.id));

/** What to call a place in a sentence, giving nothing away. */
export const plainName = (p: Place) => (!p.spot ? 'giant' : p.spot === 'garden' ? 'garden' : spotDef(p.spot).name.toLowerCase());

/** The squad walks out the way it came, and what it carries goes to camp. If it won, the place is camp's. */
export function leave(s: Econ): Econ {
  const stay = s.inside;
  if (!stay) return s;
  const p = placeInside(s);
  const got = haul(stay.now);
  const wounds = Object.fromEntries(squadOf(s).map((x) => [x.id, healthOf(s, x) - (stay.now.world.squad.find((m) => m.kind === x.id)?.hp ?? 1)]));
  const out: Econ = settle({
    ...bank(s, got),
    inside: null,
    wounds,
    ...kept(s),
  });
  const deepest = Math.max(stay.level, layerToClear(s, p));
  const found = Object.keys(got).length ? `The squad carried out ${amountsText(got)}.` : '';
  if (hasWon(s)) return win(found ? note(out, 'carried', found) : out, p, layersWon(s));
  return note(out, 'walkedOut', `The squad walked out of the ${deepest > 1 ? nameAt(p, deepest).toLowerCase() : plainName(p)}. ${found || 'It carried nothing out.'}`);
}

/** Creatures seen inside go in the journal. */
export const see = (s: Econ, kinds: KindId[]): Econ => meet(s, kinds.map((k) => (k === 'feedRoot' ? 'orchid' : k)));

/** What a find is worth to camp, for the bag. */
export const worthLine = (item: string) => amountsText(worthOf(item));
