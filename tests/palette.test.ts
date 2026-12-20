import { expect, it } from 'vitest';
import { floorVariants, type DungeonArt } from '../src/art/terrain';
import { arrive, enterCorpse, newCorpse } from '../src/corpse/corpse';
import { mossbackMap } from '../src/corpse/mossback';
import { newOverworld } from '../src/overworld/world';
import { decode, encode, freshSnapshot } from '../src/save/save';
import { generateCorpse } from '../src/gen/generate';

for (const [name, make] of [['Mossback', mossbackMap], ['Lab', generateCorpse]] as const) {
  it(`restores each ${name} tile from the seed after moving and reloading`, () => {
    const map = make(42);
    const world = newOverworld();
    const corpse = enterCorpse(world, newCorpse(42, map), map);
    const end = map.chambers.find(c => c.type === 'heart')!.at!;
    const art: DungeonArt = { site: 'mossback', entry: map.mouth, end, seed: corpse.seed };
    const before = floorVariants(map.board, art);
    const entered = arrive({ world, corpse }, end, map).inside;
    const loaded = decode(encode({ ...freshSnapshot(), ...entered, out: true, inside: true }));
    const seed = loaded!.corpse!.seed;
    const rebuilt = make(seed);
    expect(floorVariants(rebuilt.board, { ...art, seed })).toEqual(before);
  });
}
