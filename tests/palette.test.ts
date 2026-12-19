import { expect, it } from 'vitest';
import { groundColor, paletteFor } from '../src/art/mossback';
import { arrive, chamberById, enterCorpse, newCorpse, walkable } from '../src/corpse/corpse';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { newOverworld } from '../src/overworld/world';
import { decode, encode, freshSnapshot } from '../src/save/save';
import { generateCorpse } from '../src/gen/generate';

for (const [name, map] of [['Mossback', MOSSBACK_MAP], ['Lab', generateCorpse(42)]] as const) {
  it(`restores ${name} colors from the chamber alone, including on the way back`, () => {
    const route = ['belly', 'flank', 'ribs', 'heart', 'hump', 'flank', 'belly'];
    const world = newOverworld();
    let corpse = enterCorpse(world, newCorpse(42, map), map);
    const palettes = route.map(zone => {
      const chamber = map.chambers.find(c => c.zone === zone)!;
      const at = chamber.hexes.find(h => walkable(h, map))!;
      corpse = arrive({ world, corpse }, at, map).inside.corpse;
      return paletteFor(chamberById(corpse.chamber, map)?.zone);
    });
    expect(palettes).toEqual(['belly', 'flank', 'ribs', 'heart', 'ribs', 'flank', 'belly']);
    expect(new Set(palettes.map(p => groundColor('meadow', p))).size).toBe(4);
    expect(paletteFor(chamberById('unknown', map)?.zone)).toBe('belly');
  });
}

it('recovers Heart colors from a reloaded campaign without saving a palette', () => {
  const snap = freshSnapshot();
  const world = newOverworld();
  const corpse = enterCorpse(world, newCorpse(1));
  const heart = MOSSBACK_MAP.chambers.find(c => c.type === 'heart')!;
  const entered = arrive({ world, corpse }, heart.at!).inside;
  const loaded = decode(encode({ ...snap, ...entered, out: true, inside: true }));
  expect(paletteFor(chamberById(loaded!.corpse!.chamber)?.zone)).toBe('heart');
});
