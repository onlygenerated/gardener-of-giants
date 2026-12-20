import type { TerrainId } from '../board/terrain';
import { hexKey, neighbors, type Hex } from '../hex/hex';
import { createRng } from '../rng';

/** Fraction of open interior covered by each terrain. The remaining ground stays plain. */
export type TerrainMix = Partial<Record<TerrainId, number>>;

/** Rank neighboring cells by blended seeded values, then fill the region's terrain quotas in patches. */
export function terrainPatches(
  seed: number,
  hexes: readonly Hex[],
  mix: TerrainMix,
): ReadonlyMap<string, TerrainId> {
  const rng = createRng(seed);
  const samples = new Map(hexes.map((hex) => [hexKey(hex), rng()]));
  const ranked = hexes.map((hex) => {
    const key = hexKey(hex);
    const nearby = neighbors(hex).flatMap((neighbor) => {
      const sample = samples.get(hexKey(neighbor));
      return sample === undefined ? [] : [sample];
    });
    const score = (samples.get(key)! + nearby.reduce((sum, sample) => sum + sample, 0)) / (nearby.length + 1);
    return { key, score };
  }).sort((a, b) => b.score - a.score);
  const result = new Map<string, TerrainId>();
  for (const [terrain, fraction] of Object.entries(mix) as [TerrainId, number][]) {
    const count = Math.round(hexes.length * fraction);
    for (const { key } of ranked.splice(0, count)) result.set(key, terrain);
    ranked.reverse();
  }
  return result;
}
