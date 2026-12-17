import { UNIT_KINDS, HERO_KINDS, type KindId } from '../fight/rules';
import { PATHS, canLevelUp, newProgress, pathFlasks, pathFor, pathGear, type Progress } from './levels';
import type { HeroGear } from '../fight/state';
import {
  ARMORS,
  CAMP,
  WEAPONS,
  armorById,
  costText,
  fitsHand,
  kitWith,
  startWeapons,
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

/**
 * What a hero wears and holds (two weapon slots, Dec 17). A two-handed weapon is named in both hands. null: an empty hand,
 * or field clothes.
 */
export interface Loadout {
  melee: WeaponId | null;
  ranged: WeaponId | null;
  armor: ArmorId | null;
}

/** A save from before two weapon slots held one `weapon`. */
type OldLoadout = { weapon?: WeaponId; armor?: ArmorId | null };

function startLoadout(hero: KindId): Loadout {
  return { ...startWeapons(hero), armor: null };
}

/** A loadout as kept in any save: one from before two weapon slots puts its weapon in its hand and the start weapon in the other. */
export function readLoadout(hero: KindId, lo: Partial<Loadout> & OldLoadout): Loadout {
  const armor = lo.armor ?? null;
  if ('melee' in lo || 'ranged' in lo) return { melee: lo.melee ?? null, ranged: lo.ranged ?? null, armor };
  const start = startLoadout(hero);
  const old = lo.weapon ? WEAPONS.find((w) => w.id === lo.weapon) : undefined;
  if (!old) return { ...start, armor };
  if (old.hand === 'two') return { melee: old.id, ranged: old.id, armor };
  const other = old.hand === 'melee' ? start.ranged : start.melee;
  const otherTwo = !!other && weaponById(other).hand === 'two';
  return old.hand === 'melee' ? { melee: old.id, ranged: otherTwo ? null : other, armor } : { melee: otherTwo ? null : other, ranged: old.id, armor };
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
  /** Experience, level and path for each hero (milestone 12). A hero with no entry is at level 1 with nothing earned. */
  heroes: Partial<Record<KindId, Progress>>;
  /** The Mossback garden: asleep until the heart is cleared, then it yields resin each time the squad comes home. */
  garden: { awake: boolean; level: number };
  /** The guest hut is built, so the Spotter has come. */
  hutBuilt: boolean;
}

export function newCamp(): CampState {
  const loadouts: Partial<Record<KindId, Loadout>> = {};
  for (const k of HERO_KINDS) loadouts[k] = startLoadout(k);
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
    heroes: {},
    garden: { awake: false, level: 0 },
    hutBuilt: false,
  };
}

export function progressOf(c: CampState, hero: KindId): Progress {
  return c.heroes?.[hero] ?? newProgress();
}

export function loadoutOf(c: CampState, hero: KindId): Loadout {
  const lo = c.loadouts[hero];
  return lo ? readLoadout(hero, lo) : startLoadout(hero);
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

/** Weapons in the stockpile this hero can hold, all of them or only those that fit one slot (two-handed ones fit both). */
export function weaponOptions(c: CampState, hero: KindId, slot?: 'melee' | 'ranged'): WeaponDef[] {
  return weaponsFor(hero).filter((w) => c.gear.includes(w.id) && (!slot || fitsHand(w, slot)));
}

/** A loadout with a weapon taken in hand: a two-handed one fills both hands, and a one-handed one frees a two-handed one. */
export function holdWeapon(lo: Loadout, weapon: WeaponDef): Loadout {
  if (weapon.hand === 'two') return { ...lo, melee: weapon.id, ranged: weapon.id };
  const two = (id: WeaponId | null) => !!id && weaponById(id).hand === 'two';
  if (weapon.hand === 'melee') return { ...lo, melee: weapon.id, ranged: two(lo.ranged) ? null : lo.ranged };
  return { ...lo, ranged: weapon.id, melee: two(lo.melee) ? null : lo.melee };
}

/** A loadout with one hand emptied. A two-handed weapon leaves both. */
export function emptyHand(lo: Loadout, slot: 'melee' | 'ranged'): Loadout {
  const id = lo[slot];
  if (id && weaponById(id).hand === 'two') return { ...lo, melee: null, ranged: null };
  return { ...lo, [slot]: null };
}

export function setWeapon(c: CampState, hero: KindId, weapon: WeaponId): CampState {
  const w = weaponOptions(c, hero).find((x) => x.id === weapon);
  if (!w) return c;
  return { ...c, loadouts: { ...c.loadouts, [hero]: holdWeapon(loadoutOf(c, hero), w) } };
}

/** Empties one of a hero's hands at camp. */
export function clearWeapon(c: CampState, hero: KindId, slot: 'melee' | 'ranged'): CampState {
  return { ...c, loadouts: { ...c.loadouts, [hero]: emptyHand(loadoutOf(c, hero), slot) } };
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

/** Most flasks the Brewer can carry out: the usual cap, and 1 more on the Salvemaker path. */
export function flaskCap(c: CampState): number {
  return CAMP.flaskCap + pathFlasks(progressOf(c, 'brewer').path);
}

/** Clamps a kit to what the stockpile can make and the Brewer can carry. */
export function clampKit(c: CampState, kit: Kit): Kit {
  const cap = flaskCap(c);
  const bombs = Math.max(0, Math.min(kit.bombs, bombsAffordable(c), cap));
  const salves = Math.max(0, Math.min(kit.salves, salvesAffordable(c), cap - bombs));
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

/** Adds a hero to the roster. The Brewer joins at the wilting garden (milestone 11) and the Spotter comes with the guest hut (milestone 12). */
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
  const melee = lo.melee ? weaponById(lo.melee) : null;
  const ranged = lo.ranged ? weaponById(lo.ranged) : null;
  const path = pathGear(hero, progressOf(c, hero).path);
  // The hero's other weapons from the stockpile go in the bag, to change into on the way (Dec 17).
  const spares = weaponOptions(c, hero).filter((w) => w.id !== lo.melee && w.id !== lo.ranged).map((w) => w.id);
  const gear: HeroGear = { kit: kitWith(hero, melee, ranged), armor: armor.armor, hpBonus: armor.hpBonus + (path.hpBonus ?? 0), melee: lo.melee, ranged: lo.ranged, spares };
  if (melee?.ignites || ranged?.ignites) gear.ignites = true;
  if (path.shotBonus) gear.shotBonus = path.shotBonus;
  if (path.markBonus) gear.markBonus = path.markBonus;
  if (path.healBonus) gear.healBonus = path.healBonus;
  if (path.sightBonus) gear.sightBonus = path.sightBonus;
  if (hero === 'brewer') gear.stock = { bomb: kit.bombs, salve: kit.salves };
  return gear;
}

/** A hero's most hit points at camp: the kind's own, armor and path included. */
export function campMaxHp(c: CampState, hero: KindId): number {
  return Math.max(1, UNIT_KINDS[hero].hp + (heroGear(c, hero).hpBonus ?? 0));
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

// ---- experience and paths (milestone 12) ----

/** Adds experience to each of these heroes who is on the roster. */
export function addXp(c: CampState, heroes: KindId[], amount: number): CampState {
  if (amount <= 0) return c;
  const next = { ...c.heroes };
  let changed = false;
  for (const h of new Set(heroes)) {
    if (!c.roster.includes(h)) continue;
    const p = progressOf(c, h);
    next[h] = { ...p, xp: p.xp + amount };
    changed = true;
  }
  return changed ? { ...c, heroes: next } : c;
}

/** Takes the next level and the hero's one path. Does nothing until the hero has earned it. */
export function levelUp(c: CampState, hero: KindId): CampState {
  const p = progressOf(c, hero);
  const path = pathFor(hero);
  if (!c.roster.includes(hero) || !path || !canLevelUp(p)) return c;
  const next = { ...c, heroes: { ...c.heroes, [hero]: { ...p, level: p.level + 1, path: path.id } } };
  return { ...next, kit: clampKit(next, next.kit) };
}

export function pathName(c: CampState, hero: KindId): string | null {
  const id = progressOf(c, hero).path;
  return id ? (PATHS[id]?.name ?? null) : null;
}

// ---- garden, hut and crafting (milestone 12) ----

/** The Mossback becomes a garden once its heart is cleared. */
export function wakeGarden(c: CampState): CampState {
  return c.garden.awake ? c : { ...c, garden: { ...c.garden, awake: true } };
}

/** Resin the garden yields on each return home. 0 while it sleeps. */
export function gardenYield(c: CampState): number {
  return c.garden.awake ? CAMP.garden.yield[Math.min(c.garden.level, CAMP.garden.maxLevel)] : 0;
}

/** The squad is home: the garden yields its resin. */
export function harvest(c: CampState): { camp: CampState; resin: number } {
  const resin = gardenYield(c);
  if (!resin) return { camp: c, resin: 0 };
  return { camp: { ...c, resources: { ...c.resources, resin: c.resources.resin + resin } }, resin };
}

function pay(c: CampState, cost: Cost): CampState {
  const resources = { ...c.resources };
  for (const [id, n] of Object.entries(cost) as [ResourceId, number][]) resources[id] -= n;
  return { ...c, resources };
}

export function canUpgradeGarden(c: CampState): boolean {
  return c.garden.awake && c.garden.level < CAMP.garden.maxLevel && canAfford(c, CAMP.garden.upgradeCost);
}

/** Raises the garden to level 1, paid from the stockpile. */
export function upgradeGarden(c: CampState): CampState {
  if (!canUpgradeGarden(c)) return c;
  return { ...pay(c, CAMP.garden.upgradeCost), garden: { ...c.garden, level: c.garden.level + 1 } };
}

export function canBuildHut(c: CampState): boolean {
  return c.garden.awake && !c.hutBuilt && canAfford(c, CAMP.hut.cost);
}

/** Builds the guest hut and the Spotter arrives at once, ready to go out on the next outing. */
export function buildHut(c: CampState): CampState {
  if (!canBuildHut(c)) return c;
  const paid = { ...pay(c, CAMP.hut.cost), hutBuilt: true };
  const next = recruit(paid, 'spotter');
  return next.going.includes('spotter') ? next : { ...next, going: next.roster.filter((h) => h === 'spotter' || next.going.includes(h)) };
}

export function canCraftSpear(c: CampState): boolean {
  return c.roster.includes('hunter') && !c.gear.includes('emberSpear') && canAfford(c, CAMP.emberSpear.recipe);
}

/** Crafts the Ember spear from the stockpile. The Hunter does not pick it up on his own: it goes in the stockpile with the rest of the gear. */
export function craftSpear(c: CampState): CampState {
  if (!canCraftSpear(c)) return c;
  return { ...pay(c, CAMP.emberSpear.recipe), gear: [...c.gear, 'emberSpear'], goal: c.goal === 'emberSpear' ? null : c.goal };
}
