import { cellAt, terrainOf, withGround, type Board } from '../board/board';
import type { DungeonState } from './dungeon';
import { TERRAIN, type TerrainId } from '../board/terrain';
import type { CampState } from '../camp/camp';
import type { ResourceId } from '../camp/items';
import { createRng } from '../rng';
import { UNIT_KINDS, type KindId } from '../fight/rules';
import { lightFrom } from '../fight/sight';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../hex/hex';
import type { OverworldState } from '../overworld/world';
import type { MomentId } from '../story/story';
import { BLOOM, BLOOM_OUTCOMES, MOSSBACK, MOSSBACK_MAP, herbId, itemDef, type BloomOutcome, type Chamber, type Corpse, type Find } from './mossback';

// The rules inside a corpse (milestone 8), plain data with no drawing so they can be tested without a browser.
//
// The squad is the overworld's squad: who is alive, their wounds, their gear and who leads stay in the
// OverworldState the whole time. The corpse keeps where the squad stands, what it has seen, which chambers are
// cleared, which finds are taken, and what each hero carries. Cleared chambers, taken finds and the fog stay as
// they are between visits; what the squad carries is banked at camp's stockpile the moment it walks out.

export interface CorpseState {
  /** The garden uses this slot until the Brewer joins. Older runs belong to the Mossback. */
  site?: 'garden';
  at: Hex;
  /** Where the squad stands: the leader first (the same hex as `at`), then the other heroes in squad order. */
  trail: Hex[];
  /** Hex keys seen. Fog stays lifted. */
  explored: string[];
  /** Chamber ids the squad has walked into. */
  entered: string[];
  /** Chamber ids whose fight is won. */
  cleared: string[];
  /** Ids of finds picked up. */
  taken: string[];
  /** One-time things that have happened: a bloom touched, a memory read, the view from the lookout. */
  done: string[];
  /** Item ids each hero carries, up to MOSSBACK.itemSlots each. */
  slots: Partial<Record<KindId, string[]>>;
  /** Item ids that did not fit in anyone's slots. Lost if the whole crew falls. */
  pack: string[];
  /** The chamber the leader stands in. */
  chamber: string;
  /** The chamber the squad came from. Kept in the save; since milestone 13 a retreat walks out by a doorway instead of back here. */
  prev: string | null;
  /** Seeds the bloom, so a run plays the same way again. */
  seed: number;
  /** The drawing of the map the hexes above belong to (MOSSBACK.shape). Saves from before milestone 14 have none. */
  shape?: number;
  /**
   * The open dungeon (milestone 16): every hero and creature on the map, on one turn-order clock. Only while the squad is
   * inside; made fresh each time it walks in (src/corpse/dungeon.ts).
   */
  dungeon?: DungeonState;
}

/** The overworld squad and the corpse together: everything a step inside can change. */
export interface Inside {
  world: OverworldState;
  corpse: CorpseState;
}

export function chamberAt(h: Hex, map: Corpse = MOSSBACK_MAP): Chamber | undefined {
  const id = map.chamberOf.get(hexKey(h));
  return id ? map.chambers.find((c) => c.id === id) : undefined;
}

export function chamberById(id: string, map: Corpse = MOSSBACK_MAP): Chamber | undefined {
  return map.chambers.find((c) => c.id === id);
}

// ---- items ----

export function slotsOf(c: CorpseState, hero: KindId): string[] {
  return c.slots[hero] ?? [];
}

/** Everything the squad carries, slots and pack. */
export function carried(c: CorpseState): string[] {
  return [...Object.values(c.slots).flatMap((l) => l ?? []), ...c.pack];
}

/** How much farther the leader sees for what is carried in slots (a glowing fungus). The pack does not count. */
export function sightBonus(c: CorpseState): number {
  return Math.max(0, ...Object.values(c.slots).flatMap((l) => (l ?? []).map((id) => itemDef(id).sight ?? 0)));
}

export function corpseSight(world: OverworldState, c: CorpseState): number {
  return UNIT_KINDS[world.leader].sight + sightBonus(c) + (world.squad.find((m) => m.kind === world.leader)?.gear?.sightBonus ?? 0);
}

/**
 * A find goes to the first free slot: the leader's, then each other hero's in squad order. When every slot is
 * full it goes in the run pack. Returns where it went: a hero, or 'pack'.
 */
export function stow(world: OverworldState, c: CorpseState, item: string): { corpse: CorpseState; to: KindId | 'pack' } {
  const order = [world.leader, ...world.squad.map((m) => m.kind).filter((k) => k !== world.leader)];
  for (const k of order) {
    const list = slotsOf(c, k);
    if (list.length < MOSSBACK.itemSlots) return { corpse: { ...c, slots: { ...c.slots, [k]: [...list, item] } }, to: k };
  }
  return { corpse: { ...c, pack: [...c.pack, item] }, to: 'pack' };
}

/** Where an item is now: a hero, the pack, or nowhere. */
export function holderOf(c: CorpseState, item: string): KindId | 'pack' | null {
  if (c.pack.includes(item)) return 'pack';
  for (const [k, list] of Object.entries(c.slots)) if (list?.includes(item)) return k as KindId;
  return null;
}

/** Moves an item to a hero with a free slot, or to the pack. Anything else leaves things as they were. */
export function moveItem(world: OverworldState, c: CorpseState, item: string, to: KindId | 'pack'): CorpseState {
  const from = holderOf(c, item);
  if (!from || from === to) return c;
  if (to !== 'pack' && (!world.squad.some((m) => m.kind === to) || slotsOf(c, to).length >= MOSSBACK.itemSlots)) return c;
  const slots = { ...c.slots };
  let pack = c.pack;
  if (from === 'pack') pack = pack.filter((i) => i !== item);
  else slots[from] = slotsOf(c, from).filter((i) => i !== item);
  if (to === 'pack') pack = [...pack, item];
  else slots[to] = [...slotsOf(c, to), item];
  return { ...c, slots, pack };
}

/** Uses an item from a hero's slot: sweet sap heals the hero carrying it. Items in the pack cannot be used. */
export function applyItem(inside: Inside, item: string): Inside {
  const { world, corpse } = inside;
  const holder = holderOf(corpse, item);
  const heal = itemDef(item).heal;
  if (!heal || !holder || holder === 'pack') return inside;
  const squad = world.squad.map((m) => (m.kind === holder ? { ...m, hp: Math.min(m.maxHp, m.hp + heal) } : m));
  return { world: { ...world, squad }, corpse: { ...corpse, slots: { ...corpse.slots, [holder]: slotsOf(corpse, holder).filter((i) => i !== item) } } };
}

/** The stockpile after the squad walks out with what it carries: resources added, story items kept as artifacts. */
export function bank(camp: CampState, items: string[]): CampState {
  const resources = { ...camp.resources };
  const artifacts = [...camp.artifacts];
  for (const id of items) {
    const def = itemDef(id);
    for (const [r, n] of Object.entries(def.gives ?? {}) as [ResourceId, number][]) resources[r] += n;
    if (def.artifact && !artifacts.includes(def.artifact)) artifacts.push(def.artifact);
  }
  return { ...camp, resources, artifacts };
}

// ---- fog and sight ----

/** Lifts fog: everything the leader sees from where it stands. */
export function reveal(inside: Inside, map: Corpse): CorpseState {
  const c = inside.corpse;
  const seen = new Set(c.explored);
  // Sight only (step F1): walking into a chamber no longer shows its whole floor, only what the leader can see.
  for (const key of lightFrom(corpseBoard(c, map), c.at)) seen.add(key);
  return seen.size === c.explored.length ? c : { ...c, explored: [...seen] };
}

export function isSeen(c: CorpseState, h: Hex): boolean {
  return c.explored.includes(hexKey(h));
}

/** Chambers with at least one hex seen. Their names show on the map. */
export function knownChambers(c: CorpseState, map: Corpse = MOSSBACK_MAP): Chamber[] {
  const seen = new Set(c.explored);
  return map.chambers.filter((ch) => ch.hexes.some((h) => seen.has(hexKey(h))));
}

/** A chamber whose fight has not been won yet. */
export function fightWaits(c: CorpseState, ch: Chamber | undefined): boolean {
  return !!ch?.fight && !c.cleared.includes(ch.id);
}

/** A Hunter leader reads tracks of creatures waiting just past what it can see: the hexes where tracks show. */
export function corpseTracks(world: OverworldState, c: CorpseState, map: Corpse = MOSSBACK_MAP): Hex[] {
  if (world.leader !== 'hunter') return [];
  const reach = corpseSight(world, c) + MOSSBACK.trackReach;
  return map.chambers.filter((ch) => fightWaits(c, ch) && ch.at && !isSeen(c, ch.at) && hexDistance(c.at, ch.at) <= reach).map((ch) => ch.at!);
}

/** Finds still lying where the squad can see them. */
export function visibleFinds(c: CorpseState, map: Corpse = MOSSBACK_MAP): Find[] {
  return map.finds.filter((f) => !c.taken.includes(f.id) && isSeen(c, f.hex));
}

// ---- going in and walking ----

/** A corpse nobody has been inside yet. */
export function newCorpse(seed: number, map: Corpse = MOSSBACK_MAP): CorpseState {
  return { at: map.mouth, trail: [map.mouth], explored: [], entered: [], cleared: [], taken: [], done: [], slots: {}, pack: [], chamber: chamberAt(map.mouth, map)!.id, prev: null, seed, shape: MOSSBACK.shape };
}

/**
 * A corpse saved on an older drawing of the map (milestone 14 reshaped it): what it remembers by chamber is kept (chambers
 * walked into and cleared, finds taken, things done, what the squad carries), and the hexes are made over for this map.
 * The squad stands at the mouth and the fog is lifted over every chamber it had walked into. Anything else is returned as it is.
 */
export function reshapeCorpse(c: CorpseState, map: Corpse = MOSSBACK_MAP): CorpseState {
  if (c.shape === MOSSBACK.shape) return c;
  const known = new Set(map.chambers.map((ch) => ch.id));
  const entered = c.entered.filter((id) => known.has(id));
  const seen = new Set<string>();
  for (const id of entered) for (const h of chamberById(id, map)!.hexes) for (const n of [h, ...neighbors(h)]) if (cellAt(map.board, n) && (hexEquals(n, h) || !map.chamberOf.has(hexKey(n)))) seen.add(hexKey(n));
  const entry = chamberAt(map.mouth, map)!.id;
  return { ...c, at: map.mouth, trail: [map.mouth], explored: [...seen], entered, cleared: c.cleared.filter((id) => known.has(id)), chamber: entry, prev: null, shape: MOSSBACK.shape, dungeon: undefined };
}

/**
 * The squad walks in at the mouth. What the corpse remembers (fog, cleared chambers, finds taken) is kept; nobody carries
 * anything yet. The open dungeon is made when the squad starts walking (ensureDungeon in src/corpse/dungeon.ts). `at`: where
 * it comes in, when that is not the mouth.
 */
export function enterCorpse(world: OverworldState, c: CorpseState, map: Corpse = MOSSBACK_MAP, at = map.mouth): CorpseState {
  const entry = chamberAt(at, map)!.id;
  const fresh: CorpseState = { ...c, at, trail: [at], slots: {}, pack: [], chamber: entry, prev: null, entered: c.entered.includes(entry) ? c.entered : [...c.entered, entry], dungeon: undefined };
  return reveal({ world, corpse: fresh }, map);
}

export function walkable(h: Hex, map: Corpse = MOSSBACK_MAP): boolean {
  const cell = cellAt(map.board, h);
  return !!cell && !TERRAIN[cell.terrain].blocksMove;
}

/**
 * The ground on a hex as the squad finds it now. The map is fixed, except that pollen settles once the creature that
 * shed it is beaten: in a cleared chamber a pollen hex is plain beating floor (milestone 14).
 */
export function groundAt(c: CorpseState, h: Hex, map: Corpse = MOSSBACK_MAP): TerrainId | undefined {
  const t = terrainOf(map.board, h);
  if (t === 'pollen' && c.cleared.includes(map.chamberOf.get(hexKey(h)) ?? '')) return 'heartFloor';
  return t;
}

/** The corpse's board with the ground as the squad finds it now (see groundAt), for drawing the map. */
export function corpseBoard(c: CorpseState, map: Corpse = MOSSBACK_MAP): Board {
  if (map.sealed && !c.cleared.includes('j')) return map.sealed;
  let pollen = pollenOf.get(map);
  if (!pollen) pollenOf.set(map, (pollen = map.board.cells.filter((cell) => cell.terrain === 'pollen').map((cell) => cell.hex)));
  const settled = pollen.filter((h) => groundAt(c, h, map) !== 'pollen');
  if (!settled.length) return map.board;
  // The same settled ground gives the same board object, so what is worked out from a board (sight lines, the drawn
  // hexes) is kept from one turn to the next (engine step 1).
  let boards = settledBoards.get(map);
  if (!boards) settledBoards.set(map, (boards = new Map()));
  const key = settled.map(hexKey).join(' ');
  let board = boards.get(key);
  if (!board) boards.set(key, (board = withGround(map.board, settled.map((h) => [h, 'heartFloor'] as const))));
  return board;
}

const pollenOf = new WeakMap<Corpse, Hex[]>();
const settledBoards = new WeakMap<Corpse, Map<string, Board>>();

export function isVent(c: CorpseState, h: Hex, map: Corpse = MOSSBACK_MAP): boolean {
  return !!TERRAIN[groundAt(c, h, map) ?? 'meadow'].hurts;
}

/**
 * The cheapest walk from the leader to `to`, not counting where it stands now, or null if there is none. It
 * crosses only hexes the squad has seen. Spore vents count extra, so the squad goes round them when it can.
 */
export function corpsePath(c: CorpseState, to: Hex, map: Corpse = MOSSBACK_MAP): Hex[] | null {
  const board = corpseBoard(c, map);
  const openFloor = (h: Hex) => {
    const t = terrainOf(board, h);
    return t && !TERRAIN[t].blocksMove;
  };
  if (hexEquals(c.at, to) || !openFloor(to) || !isSeen(c, to)) return null;
  const explored = new Set(c.explored);
  const cost = new Map<string, number>([[hexKey(c.at), 0]]);
  const from = new Map<string, Hex | null>([[hexKey(c.at), null]]);
  const open: Hex[] = [c.at];
  while (open.length) {
    // Small map: a plain scan for the cheapest open hex is fast enough.
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (cost.get(hexKey(open[i]))! < cost.get(hexKey(open[bi]))!) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (hexEquals(cur, to)) break;
    const base = cost.get(hexKey(cur))!;
    for (const n of neighbors(cur)) {
      const k = hexKey(n);
      if (!explored.has(k) || !openFloor(n)) continue;
      const step = base + (isVent(c, n, map) ? MOSSBACK.ventPathCost : 1);
      if (cost.has(k) && cost.get(k)! <= step) continue;
      cost.set(k, step);
      from.set(k, cur);
      open.push(n);
    }
  }
  if (!from.has(hexKey(to))) return null;
  const path: Hex[] = [];
  for (let h: Hex | null | undefined = to; h && !hexEquals(h, c.at); h = from.get(hexKey(h))) path.unshift(h);
  return path;
}

/** Something that happened on a step, for the screen to show. */
export type StepEvent =
  | { kind: 'enter'; chamber: Chamber; first: boolean }
  | { kind: 'find'; item: string; to: KindId | 'pack' }
  | { kind: 'vent'; damage: number }
  | { kind: 'card'; chamber: Chamber }
  | { kind: 'moment'; moment: MomentId; chamber: Chamber }
  | { kind: 'bloom'; chamber: Chamber }
  | { kind: 'mouth' }
  | { kind: 'stairs' };

/** The mark in a corpse's `done` list that a story pause has been shown. */
export function momentFlag(id: MomentId): string {
  return `moment:${id}`;
}

/**
 * The leader has stepped onto `h` (the open dungeon moved it there). In order: walking into a new chamber (its story pause
 * shows the first time), the fog lifting, a find picked up, and a feature underfoot (a memory node shows its card, the
 * lookout its view, a bloom asks to be touched, the mouth leads out). Fights are the dungeon's business.
 */
export function arrive(inside: Inside, h: Hex, map: Corpse = MOSSBACK_MAP): { inside: Inside; events: StepEvent[] } {
  const { world } = inside;
  let c = inside.corpse;
  const events: StepEvent[] = [];
  c = { ...c, at: h };
  const ch = chamberAt(h, map);
  if (ch && ch.id !== c.chamber) {
    const first = !c.entered.includes(ch.id);
    c = { ...c, prev: c.chamber, chamber: ch.id, entered: first ? [...c.entered, ch.id] : c.entered };
    events.push({ kind: 'enter', chamber: ch, first });
    if (ch.enterMoment && !c.done.includes(momentFlag(ch.enterMoment))) {
      c = { ...c, done: [...c.done, momentFlag(ch.enterMoment)] };
      events.push({ kind: 'moment', moment: ch.enterMoment, chamber: ch });
    }
  }
  c = reveal({ world, corpse: c }, map);
  const find = map.finds.find((f) => hexEquals(f.hex, h) && !c.taken.includes(f.id));
  if (find) {
    c = { ...c, taken: [...c.taken, find.id] };
    const items = [find.id, ...(find.herb && world.leader === 'brewer' ? [herbId(find.id)] : [])];
    for (const item of items) {
      const r = stow(world, c, item);
      c = r.corpse;
      events.push({ kind: 'find', item, to: r.to });
    }
  }
  if (ch?.at && hexEquals(ch.at, h)) {
    if (ch.featureMoment && !c.done.includes(ch.id)) {
      c = { ...c, done: [...c.done, ch.id] };
      events.push({ kind: 'moment', moment: ch.featureMoment, chamber: ch });
    } else if (ch.card && !c.done.includes(ch.id)) {
      c = { ...c, done: [...c.done, ch.id] };
      events.push({ kind: 'card', chamber: ch });
    } else if (ch.type === 'bloom' && !c.done.includes(ch.id)) events.push({ kind: 'bloom', chamber: ch });
    else if (ch.type === 'entry') events.push({ kind: 'mouth' });
  }
  if (map.stairs && hexEquals(map.stairs, h)) events.push({ kind: 'stairs' });
  return { inside: { world, corpse: c }, events };
}

/** The path back to the mouth, for the Walk out button, or [] when the squad stands on it. */
export function pathOut(c: CorpseState, map: Corpse = MOSSBACK_MAP): Hex[] | null {
  if (hexEquals(c.at, map.mouth)) return [];
  return corpsePath(c, map.mouth, map);
}

// ---- the bloom ----

/** What this corpse's bloom does, picked once by the run's seed so a reload gives the same answer. */
export function bloomOutcome(c: CorpseState, chamber: string): BloomOutcome {
  const rng = createRng((c.seed * 31 + chamber.charCodeAt(0)) >>> 0);
  return BLOOM_OUTCOMES[Math.floor(rng() * BLOOM_OUTCOMES.length)];
}

/** Touches the bloom in this chamber. It works once. */
export function touchBloom(inside: Inside, chamber: string, map: Corpse = MOSSBACK_MAP): { inside: Inside; outcome: BloomOutcome; events: StepEvent[] } {
  let { world, corpse: c } = inside;
  const outcome = bloomOutcome(c, chamber);
  const events: StepEvent[] = [];
  if (c.done.includes(chamber)) return { inside, outcome, events };
  c = { ...c, done: [...c.done, chamber] };
  if (outcome.id === 'nectar') world = { ...world, squad: world.squad.map((m) => ({ ...m, hp: Math.min(m.maxHp, m.hp + BLOOM.nectarHeal) })) };
  if (outcome.id === 'sting') world = { ...world, squad: world.squad.map((m) => ({ ...m, hp: Math.max(1, m.hp - BLOOM.stingDamage) })) };
  if (outcome.id === 'seeds') {
    const r = stow(world, c, 'e-seeds');
    c = r.corpse;
    events.push({ kind: 'find', item: 'e-seeds', to: r.to });
  }
  if (outcome.id === 'glow') {
    // The light shows the next two chambers up the body.
    const order = map.chambers.map((ch) => ch.id);
    const i = order.indexOf(chamber);
    const seen = new Set(c.explored);
    for (const id of order.slice(i + 1, i + 3)) for (const h of chamberById(id, map)?.hexes ?? []) seen.add(hexKey(h));
    c = { ...c, explored: [...seen] };
  }
  return { inside: { world, corpse: c }, outcome, events };
}

// ---- fights ----

export function fightId(chamber: string): string {
  return `mossback:${chamber}`;
}

/** True when this chamber's fight runs on its own and the player only watches, steps in or takes over. */
export function fightIsAuto(ch: Chamber | undefined): boolean {
  return !!ch?.fight?.auto;
}

// Fights (milestone 16) play in the open dungeon: src/corpse/dungeon.ts. The creatures of a chamber start round its feature.

/**
 * Where each creature starts, in lane order: round the chamber's feature, not next to a hero when there is room, a
 * creature that hides on ground that hides it (the lynx in its moss), and a part of a bigger creature (a feeding root)
 * on the roots ground drawn for it round the heart.
 */
export function foePlaces(ch: Chamber, roster: { kind: KindId }[], heroes: Hex[], leader: Hex | undefined, map: Corpse): Hex[] {
  const anchor = ch.at ?? ch.hexes[0];
  const free = ch.hexes.filter((h) => walkable(h, map) && !heroes.some((x) => hexEquals(x, h)));
  const out: Hex[] = [];
  for (const r of roster) {
    const hider = !!UNIT_KINDS[r.kind].hides;
    const part = !!UNIT_KINDS[r.kind].partOf;
    const score = (h: Hex) => [
      hider && !TERRAIN[cellAt(map.board, h)!.terrain].hides ? 1 : 0,
      part && cellAt(map.board, h)!.terrain !== 'roots' ? 1 : 0,
      heroes.some((x) => hexDistance(x, h) <= 1) ? 1 : 0,
      hexDistance(h, anchor),
      leader ? -hexDistance(h, leader) : 0,
    ];
    const options = free.filter((h) => !out.some((o) => hexEquals(o, h)));
    options.sort((a, b) => {
      const sa = score(a);
      const sb = score(b);
      for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sa[i] - sb[i];
      return 0;
    });
    // A chamber too small for the roster stacks the rest on the feature; the fight rules keep units apart from then on.
    out.push(options[0] ?? anchor);
  }
  return out;
}

/** The way pollen drifts inside a corpse: south-east (east before flat-top hexes), a hex a round. */
export const POLLEN_WIND: Hex = { q: 1, r: 0 };

/** Slots of heroes who are no longer in the squad are emptied: what a fallen hero carried is gone. */
export function dropFallen(c: CorpseState, alive: KindId[]): CorpseState {
  const gone = (Object.keys(c.slots) as KindId[]).filter((k) => !alive.includes(k));
  if (!gone.length) return c;
  const slots = { ...c.slots };
  for (const k of gone) delete slots[k];
  return { ...c, slots };
}

// ---- walking out ----

/** The squad walks out of the belly: it stands on the hill on the overworld, and what it carried goes to the stockpile. */
export function walkOut(world: OverworldState, c: CorpseState, camp: CampState, hill: Hex): { world: OverworldState; corpse: CorpseState; camp: CampState; items: string[] } {
  const items = carried(c);
  return {
    world: { ...world, at: hill },
    corpse: { ...c, slots: {}, pack: [], dungeon: undefined },
    camp: bank(camp, items),
    items,
  };
}

/** Every chamber has been walked into. */
export function allEntered(c: CorpseState, map: Corpse = MOSSBACK_MAP): boolean {
  return map.chambers.every((ch) => c.entered.includes(ch.id));
}

/** One hero on the corpse map. Inside, the squad walks as a leader and companions; on the overland it is one token (milestone 15). */
export interface Token {
  kind: KindId;
  hp: number;
  hex: Hex;
  leader: boolean;
}

/** Where each hero stands inside, from the corpse's trail: the leader first, then the others in squad order. */
export function corpseTokens(world: OverworldState, c: CorpseState): Token[] {
  const lead = world.squad.find((m) => m.kind === world.leader);
  const rest = world.squad.filter((m) => m !== lead);
  const at = (i: number) => c.trail[Math.min(i, c.trail.length - 1)];
  return [
    ...(lead ? [{ kind: lead.kind, hp: lead.hp, hex: c.at, leader: true }] : []),
    ...rest.map((m, i) => ({ kind: m.kind, hp: m.hp, hex: at(i + 1), leader: false })),
  ];
}
