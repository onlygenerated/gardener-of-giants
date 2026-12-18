// Writes a save with the squad inside the Mossback heart hollow, the orchid awake and its pollen drifting, for the
// engine timings in docs/proposals/engine.md. Run: npx vite-node tools/perf/heart-save.ts > /tmp/heart-save.json
import { heroGear, newCamp, recruit } from '../../src/camp/camp';
import { chamberById, enterCorpse, newCorpse, walkable } from '../../src/corpse/corpse';
import { ensureDungeon, leaderTurn, playOthers, playTurn, dungeonVision } from '../../src/corpse/dungeon';
import { MOSSBACK_MAP } from '../../src/corpse/mossback';
import { hexDistance, hexKey } from '../../src/hex/hex';
import { newOverworld, withHeroes } from '../../src/overworld/world';
import { SAVE_VERSION, encode, type Snapshot } from '../../src/save/save';
import { newStory } from '../../src/story/story';

const map = MOSSBACK_MAP;
let camp = recruit(recruit(newCamp(), 'brewer'), 'spotter');
camp = { ...camp, going: ['hunter', 'brewer'], leader: 'hunter' };
const w = withHeroes(newOverworld(['hunter']), (['hunter', 'brewer'] as const).map((kind) => ({ kind, gear: heroGear(camp, kind) })), 'hunter');
const world = w;
let inside = ensureDungeon({ world, corpse: enterCorpse(world, newCorpse(5)) });

// Everything before the heart is walked and won: its creatures are gone, its hexes seen.
const heart = chamberById('j')!;
const before = map.chambers.filter((c) => c.id < 'j');
const orchid = inside.corpse.dungeon!.units.find((u) => u.kind === 'orchid')!;
const tunnel = chamberById('i')!;
const near = heart.hexes.filter((h) => walkable(h)).sort((a, b) => Math.min(...tunnel.hexes.map((t) => hexDistance(a, t))) - Math.min(...tunnel.hexes.map((t) => hexDistance(b, t))));
const spots = near.filter((h) => hexDistance(h, orchid.hex) >= 4).slice(0, 2);
const d = inside.corpse.dungeon!;
inside = {
  ...inside,
  corpse: {
    ...inside.corpse,
    at: spots[0],
    trail: spots,
    chamber: 'j',
    prev: 'i',
    entered: [...before.map((c) => c.id), 'j'],
    cleared: before.filter((c) => c.fight).map((c) => c.id),
    explored: [...new Set([...before.flatMap((c) => c.hexes.map(hexKey)), ...inside.corpse.explored])],
    dungeon: {
      ...d,
      units: d.units.map((u) => {
        if (u.id === 'hunter') return { ...u, hex: spots[0] };
        if (u.id === 'brewer') return { ...u, hex: spots[1] };
        if (u.side === 'foe' && !u.id.startsWith('j:')) return { ...u, alive: false };
        // Wake the orchid the way a first arrow would.
        if (u.id.startsWith('j:feedRoot') && u.id.endsWith('1')) return { ...u, hp: u.hp - 1 };
        return u;
      }),
    },
  },
};
for (let n = 0; n < 12 && Object.keys(inside.corpse.dungeon!.ground).length < 3; n++) {
  inside = playTurn(inside, leaderTurn(inside) ? { type: 'wait' } : undefined).inside;
  inside = playOthers(inside).inside;
}
inside = { ...inside, corpse: { ...inside.corpse, explored: [...new Set([...inside.corpse.explored, ...dungeonVision(inside)])] } };
const snap: Snapshot = { version: SAVE_VERSION, camp, world: inside.world, out: true, fights: 0, inside: true, corpse: inside.corpse, story: newStory() };
console.error(`ground changes ${Object.keys(inside.corpse.dungeon!.ground).length}, hunting ${inside.corpse.dungeon!.hunting?.length ?? 0}, leader turn ${leaderTurn(inside)}, board ${map.board.cells.length} hexes`);
console.log(encode(snap));
