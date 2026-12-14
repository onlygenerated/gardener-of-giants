import { UNIT_KINDS, HERO_KINDS, type KindId } from '../fight/rules';
import type { HeroGear } from '../fight/state';
import {
  ARMORS,
  CAMP,
  armorById,
  costText,
  defaultWeapon,
  kitWithWeapon,
  weaponById,
  weaponsFor,
  type ArmorDef,
  type ArmorId,
  type Cost,
  type ResourceId,
  type WeaponDef,
  type WeaponId,
} from './items';

// Camp's state and rules (milestone 6), plain data with no drawing so it can be tested without a browser.
// Camp holds the heroes you have, what each wears, the shared stockpile, the Brewer's kit, who goes out and who
// leads, and the crafting goal. The overworld takes a squad out of it and hands the survivors back.

export interface Loadout {
  weapon: WeaponId;
  /** null: field clothes. */
  armor: ArmorId | null;
}

export interface Kit {
  bombs: number;
  salves: number;
}

export interface CampState {
  /** Heroes you have, alive, at camp or out with the squad. */
  roster: KindId[];
  resources: Record<ResourceId, number>;
  /** Pieces of gear in the stockpile, whether worn or not. */
  gear: string[];
  /** Story items found in corpses. Empty until the Mossback is cleared. */
  artifacts: string[];
  loadouts: Partial<Record<KindId, Loadout>>;
  /** What the Brewer packs: bombs and salves, drawn from the stockpile when the squad leaves. */
  kit: Kit;
  /** Heroes who go on the next outing, in roster order. */
  going: KindId[];
  leader: KindId;
  /** The craftable weapon pinned as a goal. */
  goal: 'emberSpear' | null;
}

export function newCamp(): CampState {
  const loadouts: Partial<Record<KindId, Loadout>> = {};
  for (const k of HERO_KINDS) loadouts[k] = { weapon: defaultWeapon(k).id, armor: null };
  return {
    roster: ['hunter'],
    resources: { ...CAMP.startResources },
    gear: [...CAMP.startGear],
    artifacts: [],
    loadouts,
    kit: { bombs: 2, salves: 2 },
    going: ['hunter'],
    leader: 'hunter',
    goal: null,
  };
}

export function loadoutOf(c: CampState, hero: KindId): Loadout {
  return c.loadouts[hero] ?? { weapon: defaultWeapon(hero).id, armor: null };
}

// ---- stockpile ----

export function canAfford(c: CampState, cost: Cost): boolean {
  return (Object.entries(cost) as [ResourceId, number][]).every(([id, n]) => c.resources[id] >= n);
}

/** What is still missing for a cost: each resource and how many more are needed. Empty when it can be paid. */
export function missing(c: CampState, cost: Cost): Cost {
  const out: Cost = {};
  for (const [id, n] of Object.entries(cost) as [ResourceId, number][]) if (c.resources[id] < n) out[id] = n - c.resources[id];
  return out;
}

export function missingText(c: CampState, cost: Cost): string {
  const m = missing(c, cost);
  return Object.keys(m).length ? `Needs ${costText(m)} more` : 'Ready';
}

// ---- gear ----

/** Armor in the stockpile that this hero could put on: not on another hero already. */
export function armorOptions(c: CampState, hero: KindId): ArmorDef[] {
  return ARMORS.filter((a) => c.gear.includes(a.id)).filter((a) => !c.roster.some((h) => h !== hero && loadoutOf(c, h).armor === a.id));
}

/** Which hero wears this armor, if any. */
export function wornBy(c: CampState, armor: ArmorId): KindId | undefined {
  return c.roster.find((h) => loadoutOf(c, h).armor === armor);
}

export function weaponOptions(c: CampState, hero: KindId): WeaponDef[] {
  return weaponsFor(hero).filter((w) => c.gear.includes(w.id));
}

export function setWeapon(c: CampState, hero: KindId, weapon: WeaponId): CampState {
  if (!weaponOptions(c, hero).some((w) => w.id === weapon)) return c;
  return { ...c, loadouts: { ...c.loadouts, [hero]: { ...loadoutOf(c, hero), weapon } } };
}

/** Puts armor on a hero (null for field clothes). Armor worn by another hero is taken from them. */
export function setArmor(c: CampState, hero: KindId, armor: ArmorId | null): CampState {
  if (armor !== null && !c.gear.includes(armor)) return c;
  const loadouts = { ...c.loadouts };
  for (const h of HERO_KINDS) if (armor !== null && h !== hero && loadoutOf(c, h).armor === armor) loadouts[h] = { ...loadoutOf(c, h), armor: null };
  loadouts[hero] = { ...loadoutOf(c, hero), armor };
  return { ...c, loadouts };
}

// ---- the Brewer's kit ----

export function bombsAffordable(c: CampState): number {
  return Math.floor(Math.min(...(Object.entries(CAMP.bombCost) as [ResourceId, number][]).map(([id, n]) => c.resources[id] / n)));
}

export function salvesAffordable(c: CampState): number {
  return Math.floor(Math.min(...(Object.entries(CAMP.salveCost) as [ResourceId, number][]).map(([id, n]) => c.resources[id] / n)));
}

/** Clamps a kit to what the stockpile can make and the Brewer can carry. */
export function clampKit(c: CampState, kit: Kit): Kit {
  const bombs = Math.max(0, Math.min(kit.bombs, bombsAffordable(c), CAMP.flaskCap));
  const salves = Math.max(0, Math.min(kit.salves, salvesAffordable(c), CAMP.flaskCap - bombs));
  return { bombs, salves };
}

export function setKit(c: CampState, kit: Kit): CampState {
  return { ...c, kit: clampKit(c, kit) };
}

// ---- who goes ----

export function toggleGoing(c: CampState, hero: KindId): CampState {
  if (!c.roster.includes(hero)) return c;
  const on = c.going.includes(hero);
  if (on && c.going.length === 1) return c;
  const going = c.roster.filter((h) => (h === hero ? !on : c.going.includes(h)));
  return { ...c, going, leader: going.includes(c.leader) ? c.leader : going[0] };
}

export function setLeader(c: CampState, hero: KindId): CampState {
  return c.going.includes(hero) ? { ...c, leader: hero } : c;
}

/** Adds a hero to the roster. Stands in for the Brewer joining (milestone 11) and the Spotter arriving (milestone 12). */
export function recruit(c: CampState, hero: KindId): CampState {
  if (c.roster.includes(hero)) return c;
  const roster = HERO_KINDS.filter((h) => h === hero || c.roster.includes(h));
  return { ...c, roster, going: c.roster.length ? c.going : [hero] };
}

export function setGoal(c: CampState, goal: CampState['goal']): CampState {
  return { ...c, goal };
}

// ---- gear for the fight ----

/** What a hero brings into a fight: the weapon's shots, the armor's bonus and, for the Brewer, the flasks packed. */
export function heroGear(c: CampState, hero: KindId, kit: Kit = c.kit): HeroGear {
  const lo = loadoutOf(c, hero);
  const armor = armorById(lo.armor);
  const gear: HeroGear = { kit: kitWithWeapon(hero, weaponById(lo.weapon)), armor: armor.armor, hpBonus: armor.hpBonus };
  if (hero === 'brewer') gear.stock = { bomb: kit.bombs, salve: kit.salves };
  return gear;
}

export function maxHpWith(hero: KindId, gear?: HeroGear): number {
  return Math.max(1, UNIT_KINDS[hero].hp + (gear?.hpBonus ?? 0));
}

export interface Outing {
  /** Camp after the flasks are drawn from the stockpile. */
  camp: CampState;
  /** The squad to send out, leader first, each with the gear it carries. */
  heroes: { kind: KindId; gear: HeroGear }[];
  leader: KindId;
}

/** The squad leaves: gear is handed out and the Brewer's flasks are made from the stockpile. */
export function leaveCamp(c: CampState): Outing {
  const goingBrewer = c.going.includes('brewer');
  const kit = goingBrewer ? clampKit(c, c.kit) : { bombs: 0, salves: 0 };
  const resources = { ...c.resources };
  for (const [id, n] of Object.entries(CAMP.bombCost) as [ResourceId, number][]) resources[id] -= n * kit.bombs;
  for (const [id, n] of Object.entries(CAMP.salveCost) as [ResourceId, number][]) resources[id] -= n * kit.salves;
  return {
    camp: { ...c, resources },
    heroes: c.going.map((kind) => ({ kind, gear: heroGear(c, kind, kit) })),
    leader: c.going.includes(c.leader) ? c.leader : c.going[0],
  };
}

/**
 * The squad is home. Unused flasks go back into the stockpile as what they were made from, and a hero who went out
 * and did not come back is gone from the roster for good (permadeath). Heroes who waited at camp are untouched.
 */
export function returnHome(c: CampState, back: { kind: KindId; stock?: Partial<Record<string, number>> }[]): CampState {
  const alive = new Set(back.map((m) => m.kind));
  const roster = c.roster.filter((h) => !c.going.includes(h) || alive.has(h));
  const resources = { ...c.resources };
  const brewer = back.find((m) => m.kind === 'brewer');
  for (const [id, n] of Object.entries(CAMP.bombCost) as [ResourceId, number][]) resources[id] += n * (brewer?.stock?.bomb ?? 0);
  for (const [id, n] of Object.entries(CAMP.salveCost) as [ResourceId, number][]) resources[id] += n * (brewer?.stock?.salve ?? 0);
  let going = c.going.filter((h) => roster.includes(h));
  if (!going.length) going = roster.slice(0, 1);
  const loadouts = { ...c.loadouts };
  for (const h of HERO_KINDS) if (!roster.includes(h) && loadoutOf(c, h).armor) loadouts[h] = { ...loadoutOf(c, h), armor: null };
  const next: CampState = { ...c, roster, resources, going, leader: going.includes(c.leader) ? c.leader : going[0], loadouts };
  return { ...next, kit: clampKit(next, next.kit) };
}

/**
 * Heroes who fell in a fight are gone from the roster at once, before the squad is home (milestone 7), so a save
 * written mid-fight cannot bring them back. Their armor goes back to the stockpile. The squad's `going` list may
 * be left empty here; `returnHome` and the save fix that when everyone is back at camp.
 */
export function bury(c: CampState, fallen: KindId[]): CampState {
  if (!fallen.some((h) => c.roster.includes(h))) return c;
  const roster = c.roster.filter((h) => !fallen.includes(h));
  const going = c.going.filter((h) => roster.includes(h));
  const loadouts = { ...c.loadouts };
  for (const h of fallen) if (loadoutOf(c, h).armor) loadouts[h] = { ...loadoutOf(c, h), armor: null };
  const next: CampState = { ...c, roster, going, leader: going.includes(c.leader) ? c.leader : (going[0] ?? c.leader), loadouts };
  return { ...next, kit: clampKit(next, next.kit) };
}

/** Game over: every hero is dead and nobody waits at camp. */
export function isGameOver(c: CampState): boolean {
  return c.roster.length === 0;
}
