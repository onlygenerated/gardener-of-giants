import { armorById, costText, weaponById } from '../camp/items';
import { campMaxHp, loadoutOf, progressOf } from '../camp/camp';
import { chamberById, type Inside } from '../corpse/corpse';
import { MOSSBACK_MAP, itemDef } from '../corpse/mossback';
import { titleOf } from '../econ/advisor';
import { ECON, amountsText, type Amounts } from '../econ/data';
import { atCamp, dayOf, healthNow, healthOf, inBag, isHungry, loadOf, placeHere, squadOf, type Econ } from '../econ/economy';
import { GOODS, skillDef } from '../econ/people';
import { dangerOf } from '../econ/depths';
import { worldOf } from '../econ/world';
import { UNIT_KINDS } from '../fight/rules';
import { RUN, isAwake, natureOf, type RunEcon } from '../explore/run/giant';
import type { LabSetup } from '../lab/lab';
import { memberName, placeAt } from '../overworld/world';
import type { Snapshot } from '../save/save';
import type { Scene } from './scene';

// The state of the game in a few lines a person can read, for the text of a playtest note.

export interface Fact {
  name: string;
  value: string;
}

const and = (parts: (string | false | undefined | null)[]) => parts.filter(Boolean).join(', ');

/** The squad in a dungeon: health as it stands, what each one holds, and the creatures hunting them. */
function insideFacts({ world, corpse }: Inside): Fact[] {
  const d = corpse.dungeon;
  const squad = world.squad.map((m) => {
    const held = [...new Set([m.gear?.melee, m.gear?.ranged])].filter((id) => !!id).map((id) => weaponById(id!).name);
    const unit = d?.units.find((u) => u.id === m.kind);
    return and([`${memberName(world, m.kind).name}${m.kind === world.leader ? ' (leads)' : ''} ${unit?.hp ?? m.hp}/${unit?.maxHp ?? m.maxHp} health`, held.join(' and ') || 'bare hands', unit && unit.armor > 0 && `armor ${unit.armor}`]);
  });
  const finds = [...Object.values(corpse.slots).flatMap((l) => l ?? []), ...corpse.pack].map((id) => itemDef(id).name);
  const hunting = d?.units.filter((u) => u.alive && d.hunting?.includes(u.id)).map((u) => `${u.name} ${u.hp}/${u.maxHp}`) ?? [];
  return [
    { name: 'Squad', value: squad.join('; ') },
    { name: 'Hunting the squad', value: hunting.join(', ') },
    { name: 'Carrying', value: finds.join(', ') },
  ];
}

const clockOf = (i: Inside) => `leader turn ${i.corpse.dungeon?.turns.acts[i.world.leader] ?? 0}, tick ${i.corpse.dungeon?.turns.time ?? 0}`;
const standing = (i: Inside) => `hex ${i.corpse.at.q},${i.corpse.at.r}`;

function econFacts(s: Econ, view: unknown, screen: string): Fact[] {
  const p = s.inside ? worldOf(s.seed).places[s.inside.place] : placeHere(s);
  const place = p && `${titleOf(s, p)} (place ${p.id}, danger ${dangerOf(s, p)})`;
  const where = s.inside ? `inside ${place}, ${standing(s.inside.now)}` : and([typeof view === 'string' ? `camp screen "${view}"` : 'map', atCamp(s) ? 'squad at camp' : place ? `squad at ${place}` : `squad on hex number ${s.at}`]);
  const turn = s.turn % ECON.turnsPerDay;
  const squad = squadOf(s).map((x) => {
    const armor = s.armor[x.id];
    return and([`${x.name}${x.id === s.lead ? ' (leads)' : ''} ${healthNow(s, x)}/${healthOf(s, x)} health`, loadOf(s, x).map((w) => w.name).join(' and ') || 'bare hands', armor && armorById(armor).name, ...x.skills.map((k) => skillDef(k).name)]);
  });
  const bag = Object.entries(inBag(s)).filter(([, n]) => n > 0).map(([id, n]) => `${n} ${GOODS.find((g) => g.id === id)!.name.toLowerCase()}`);
  const stores = Object.fromEntries(Object.entries(s.stores).filter(([, n]) => n > 0)) as Amounts;
  return [
    { name: 'Where', value: `${screen === 'game' ? 'Game' : screen === 'older' ? 'Older game' : 'Economy sandbox'}, ${where}` },
    { name: 'When', value: and([`day ${dayOf(s)}, turn ${turn} of ${ECON.turnsPerDay}`, s.inside && `${s.inside.acts} turns inside`, s.inside && clockOf(s.inside.now)]) },
    { name: 'Map seed', value: String(s.seed) },
    ...(s.inside ? insideFacts(s.inside.now) : [{ name: 'Squad', value: squad.join('; ') }]),
    { name: 'Stores', value: Object.keys(stores).length ? amountsText(stores) : 'empty' },
    { name: 'Bag', value: bag.length ? bag.join(', ') : 'empty' },
    ...(isHungry(s) ? [{ name: 'Food', value: 'hungry' }] : []),
  ];
}

function runFacts(s: RunEcon, view: unknown): Fact[] {
  const { fight, health, calm, over, tries } = s.run;
  const giant = isAwake(s) ? and([natureOf(s).name, `health ${health}/${RUN.health}`, `calm ${calm}/${RUN.need}`, `${tries.length} tries`, fight && (fight.begun ? `in a fight, ${fight.left} strikes left` : 'setting up a fight'), over && (over.won ? 'won' : 'lost')]) : 'not awake';
  return [...econFacts(s, view, 'game'), { name: 'Giant', value: giant }];
}

function campaignFacts(g: Snapshot): Fact[] {
  const { camp, world, corpse } = g;
  const inside = g.out && g.inside && corpse ? { world, corpse } : null;
  const where = inside
    ? `inside ${corpse!.site === 'garden' ? 'the garden' : `the Mossback, ${chamberById(corpse!.chamber, MOSSBACK_MAP)?.name ?? 'between rooms'}`}, ${standing(inside)}`
    : g.out ? `the overland, ${placeAt(world.at)?.name ?? `hex ${world.at.q},${world.at.r}`}` : 'at camp';
  const home = camp.going.map((k) => {
    const lo = loadoutOf(camp, k);
    const held = [...new Set([lo.melee, lo.ranged])].filter((id) => !!id).map((id) => weaponById(id!).name);
    return and([`${UNIT_KINDS[k].name}${k === camp.leader ? ' (leads)' : ''} ${campMaxHp(camp, k)} health`, held.join(' and ') || 'bare hands', lo.armor && armorById(lo.armor).name, `level ${progressOf(camp, k).level}`]);
  });
  return [
    { name: 'Where', value: `Campaign, ${where}` },
    // The campaign has no days, only a clock inside a corpse.
    { name: 'When', value: inside ? clockOf(inside) : '' },
    { name: 'Map seed', value: corpse ? String(corpse.seed) : 'none yet' },
    ...(g.out ? insideFacts({ world, corpse: inside ? corpse! : { ...EMPTY, at: world.at } }) : [{ name: 'Squad', value: home.join('; ') }]),
    { name: 'Stores', value: Object.values(camp.resources).some((n) => n > 0) ? costText(Object.fromEntries(Object.entries(camp.resources).filter(([, n]) => n > 0))) : 'empty' },
  ];
}
/** On the overland the squad carries nothing and nothing hunts it. */
const EMPTY = { trail: [], explored: [], entered: [], cleared: [], taken: [], done: [], slots: {}, pack: [], chamber: '', prev: null, seed: 0 };

const OTHER: Record<string, string> = { fight: 'Test arena', board: 'Test board', log: 'Balance log' };

/** What a note says about the game, from everything the screens show. */
export function factsOf(scene: Scene): Fact[] {
  const screen = String(scene['app.screen'] ?? 'nothing on screen');
  const facts = (): Fact[] => {
    if (scene['run.s']) return runFacts(scene['run.s'] as RunEcon, scene['econ.view']);
    if (scene['econ.s']) return econFacts(scene['econ.s'] as Econ, scene['econ.view'], screen);
    if (scene['campaign.log']) return [{ name: 'Where', value: OTHER.log }];
    // Notes from before the old campaign moved to the Lab call it the game.
    if (screen === 'campaign' || screen === 'game') return campaignFacts(scene['app.game'] as Snapshot);
    if (screen !== 'lab') return [{ name: 'Where', value: OTHER[screen] ?? screen }];
    const inside = scene['lab.inside'] as Inside | null;
    return [
      { name: 'Where', value: inside ? `Room lab, inside, ${standing(inside)}` : 'Room lab, setup card' },
      { name: 'When', value: inside ? clockOf(inside) : '' },
      { name: 'Map seed', value: String((scene['lab.setup'] as LabSetup | undefined)?.seed ?? '') },
      ...(inside ? insideFacts(inside) : []),
    ];
  };
  return facts().filter((f) => f.value);
}
