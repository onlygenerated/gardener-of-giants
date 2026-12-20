// Writes a save with the squad three hexes from the first fight chamber's creatures (the moss boar of the Fern hollow),
// so a wait shows the creatures' turns: wind-up marks, strikes, shots and floating numbers. For the engine step 3
// timings. Run: npx vite-node tools/perf/fight-save.ts > /tmp/fight-save.json (or name a chamber id after the file).
import { heroGear, newCamp, recruit } from '../../src/camp/camp';
import { enterCorpse, newCorpse, walkable } from '../../src/corpse/corpse';
import { ensureDungeon, dungeonVision } from '../../src/corpse/dungeon';
import { MOSSBACK_MAP } from '../../src/corpse/mossback';
import { hexDistance, hexKey } from '../../src/hex/hex';
import { newOverworld, withHeroes } from '../../src/overworld/world';
import { SAVE_VERSION, encode, type Snapshot } from '../../src/save/save';
import { newStory } from '../../src/story/story';
const map = MOSSBACK_MAP;
let camp = recruit(recruit(newCamp(), 'brewer'), 'spotter');
camp = { ...camp, going: ['hunter', 'brewer'], leader: 'hunter' };
const world = withHeroes(newOverworld(['hunter']), (['hunter', 'brewer'] as const).map((kind) => ({ kind, gear: heroGear(camp, kind) })), 'hunter');
let inside = ensureDungeon({ world, corpse: enterCorpse(world, newCorpse(5)) });
const ch = map.chambers.find((c) => c.fight && process.argv.slice(2).every((a) => c.id === a))!;
const d = inside.corpse.dungeon!;
const foes = d.units.filter((u) => u.side === 'foe' && u.id.startsWith(`${ch.id}:`));
const f0 = foes[0];
const occupied = new Set(d.units.map((u) => hexKey(u.hex)));
const spots = ch.hexes.filter((h) => walkable(h) && !occupied.has(hexKey(h)) && hexDistance(h, f0.hex) === 3);
const s0 = spots[0];
const s1 = ch.hexes.filter((h) => walkable(h) && !occupied.has(hexKey(h)) && hexDistance(h, s0) === 1 && hexDistance(h, f0.hex) >= 3)[0];
const before = map.chambers.filter((c) => c.id < ch.id);
inside = { ...inside, corpse: { ...inside.corpse, at: s0, trail: [s0, s1], chamber: ch.id, entered: [...before.map((c) => c.id), ch.id], cleared: [],
  explored: [...new Set([...before.flatMap((c) => c.hexes.map(hexKey)), ...ch.hexes.map(hexKey), ...inside.corpse.explored])],
  dungeon: { ...d, units: d.units.map((u) => u.id === 'hunter' ? { ...u, hex: s0 } : u.id === 'brewer' ? { ...u, hex: s1 } : u) } } };
inside = { ...inside, corpse: { ...inside.corpse, explored: [...new Set([...inside.corpse.explored, ...dungeonVision(inside)])] } };
console.error(`chamber ${ch.id} ${ch.name}: foes ${foes.map((u) => u.kind).join(',')}`);
const snap: Snapshot = { version: SAVE_VERSION, camp, world: inside.world, out: true, fights: 0, inside: true, corpse: inside.corpse, story: newStory() };
console.log(encode(snap));
