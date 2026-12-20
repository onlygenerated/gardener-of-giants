import type { CorpseState } from '../corpse/corpse';
import type { Corpse } from '../corpse/mossback';
import { hexKey, neighbors, type Hex } from '../hex/hex';
import { generateCorpse, walkFrom } from './generate';
import type { RoomRecipe } from './recipes';

const bed = { heading: 'up', shape: 'room', wall: 'thicket', floor: 'meadow' } as const;

const gardenRooms: RoomRecipe[] = [
  {
    ...bed, id: 'gate', size: [12, 16], feature: 'mouth', ground: { meadow: 4, fern: 1 },
    definition: {
      name: 'Garden gate', type: 'entry', zone: 'belly',
      line: 'Tap the tracks to follow them. Return to the gate to leave.',
    },
  },
  {
    ...bed, id: 'beds', size: [24, 32], feature: 'center', ground: { fern: 3, meadow: 4, moss: 1 },
    definition: {
      name: 'Wilted beds', type: 'thicket', zone: 'belly',
      line: 'A trail of snapped stems leads to a young boar.',
      fight: { foes: ['boar'], healthCap: 4, intro: 'A young boar rushes out. Choose Fire, then tap the boar. Tap it directly when adjacent.', loot: [] },
    },
  },
  {
    ...bed, id: 'pond', size: [34, 42], feature: 'center', door: 'vines',
    ground: { meadow: 5, moss: 2, fern: 1, pool: 1 },
    definition: {
      name: 'Drying pond', type: 'thicket', zone: 'belly',
      line: 'Hoofprints circle the last pools. Look for a clear shot across the water.',
      fight: { foes: ['deer'], healthCap: 5, intro: 'Antlers buzz with insects. Fire from four hexes away to stay out of reach.', loot: [] },
    },
  },
  {
    ...bed, id: 'spring', size: [30, 38], feature: 'center', door: 'vines',
    ground: { roots: 3, meadow: 4, moss: 2 }, around: [{ terrain: 'roots', reach: 2, count: 4 }],
    definition: {
      name: 'Tangled spring', type: 'thicket', zone: 'belly',
      line: 'Roots choke the spring. A boar guards the last trickle of water.',
      fight: { foes: ['boar'], healthCap: 8, intro: 'The boar lowers its tusks. Keep your distance or use Reach when it closes in.', loot: [] },
    },
  },
];

export function gardenMap(seed: number) {
  return generateCorpse(seed, gardenRooms);
}

export function gardenCleared(c: CorpseState): boolean {
  return c.site === 'garden' && gardenRooms.every((room) => !room.definition?.fight || c.cleared.includes(room.id));
}

// Only mark nearby, explored steps. A bend in the hedge can hide the next doorway.
export function gardenTracks(c: CorpseState, map: Corpse): Hex[] {
  const target = map.chambers.find((ch) => ch.fight && !c.cleared.includes(ch.id))?.at;
  if (!target) return [];
  const distances = walkFrom(target, map.board);
  const trail: Hex[] = [];
  let at = c.at;
  for (let n = 0; n < 2; n++) {
    const steps = distances.get(hexKey(at));
    if (!steps || steps <= 1) break;
    const next = neighbors(at).find((h) => distances.get(hexKey(h)) === steps - 1 && c.explored.includes(hexKey(h)));
    if (!next) break;
    trail.push(next);
    at = next;
  }
  return trail;
}
