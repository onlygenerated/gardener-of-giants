import { isEdge, withGround } from '../board/board';
import type { TerrainId } from '../board/terrain';
import type { CorpseState } from '../corpse/corpse';
import type { Corpse } from '../corpse/mossback';
import { hexesInRange, hexKey, neighbors, type Hex } from '../hex/hex';
import { generateCorpse, walkFrom } from './generate';
import type { RoomRecipe } from './recipes';
import { terrainPatches } from './terrain';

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
      line: 'Hoofprints circle the last pools. Look for a clear shot across the basin.',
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

const ROOT_SHARE: Readonly<Record<string, number>> = { gate: 0, beds: 0.10, pond: 0.15, spring: 0.25 };

export function gardenMap(seed: number) {
  // Keep the seeded room locations used by saved gardens, then broaden the paths and paint the new floor.
  const map = generateCorpse(seed, gardenRooms);
  const transitions = new Map(map.doors.map((door) => [hexKey(door), door]));
  for (const door of map.doors) {
    const sides = new Set(neighbors(door).map((hex) => map.chamberOf.get(hexKey(hex))).filter(Boolean));
    // Round out the opening and let it widen into the shoulders on both sides.
    for (const hex of hexesInRange(door, 2)) {
      if (!map.board.byKey.has(hexKey(hex)) || isEdge(map.board, hex) || map.chamberOf.has(hexKey(hex))) continue;
      const surrounding = neighbors(hex).flatMap((neighbor) => map.chamberOf.get(hexKey(neighbor)) ?? []);
      if (surrounding.some((side) => sides.has(side)) && surrounding.every((side) => sides.has(side))) {
        transitions.set(hexKey(hex), hex);
      }
    }
  }
  const changes: [Hex, TerrainId][] = [...transitions.values()].map((hex) => [hex, 'meadow']);
  for (const [index, room] of map.chambers.entries()) {
    const interior = room.hexes.filter((hex) =>
      hexKey(hex) !== (room.at && hexKey(room.at)) &&
      !neighbors(hex).some((neighbor) => transitions.has(hexKey(neighbor))),
    );
    const patches = terrainPatches(seed ^ Math.imul(index + 1, 0x9e3779b1), interior, { roots: ROOT_SHARE[room.id] });
    for (const hex of room.hexes) changes.push([hex, patches.get(hexKey(hex)) ?? 'meadow']);
  }
  return { ...map, board: withGround(map.board, changes) };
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
