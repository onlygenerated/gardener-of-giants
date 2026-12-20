import { hexKey } from '../hex/hex';
import { createRng } from '../rng';
import type { Corpse, Find } from './mossback';
import { hexIndex } from '../board/board';

// Keep the supply budget stable, but roll the deposits once for the life of this corpse.
export function scatterFinds(map: Corpse, seed: number, cols: number): Find[] {
  const rng = createRng(seed ^ 0x51af);
  const occupied = new Set(map.chambers.flatMap(ch => ch.at ? [hexKey(ch.at)] : []));
  return map.finds.map(find => {
    const area = map.chambers.find(ch => ch.id === find.chamber)!;
    const options = area.hexes.filter(h => !occupied.has(hexKey(h)));
    const hex = options[Math.floor(rng() * options.length)];
    occupied.add(hexKey(hex));
    const index = hexIndex(map.board, hex);
    return { ...find, hex, at: [index % cols, Math.floor(index / cols)] };
  });
}
