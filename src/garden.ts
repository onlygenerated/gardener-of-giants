import { returnHome, type CampState } from './camp/camp';
import { enterCorpse, newCorpse } from './corpse/corpse';
import { gardenCleared, gardenMap } from './gen/garden';
import { returnToCamp, withMember } from './overworld/world';
import type { Snapshot } from './save/save';
import { hookPending, joinBrewer, markSeen } from './story/story';

// Some early saves predate story flags. A visit to the Mossback also proves the garden is past.
export function gardenRestored(game: Snapshot): boolean {
  return !hookPending(game.story, game.camp.roster) || (game.corpse !== null && game.corpse.site !== 'garden');
}

// The two dungeons are sequential. Keep the garden seed, fog and victories on retreat,
// then free the dungeon slot for the Mossback when the Brewer takes the party home.
export function enterGarden(game: Snapshot, seed: number): Snapshot {
  if (!game.out || game.inside || gardenRestored(game)) return game;
  const map = gardenMap(game.corpse?.seed ?? seed);
  const state = game.corpse ?? newCorpse(seed, map);
  return { ...game, inside: true, corpse: { ...enterCorpse(game.world, state, map), site: 'garden' } };
}

export function harvestBeds(camp: CampState): CampState {
  return { ...camp, resources: { ...camp.resources, moss: camp.resources.moss + 1 } };
}

export function finishGarden(game: Snapshot): Snapshot {
  if (!game.inside || !game.corpse || !gardenCleared(game.corpse) || !game.world.squad.length) return game;
  const story = markSeen(game.story, 'hook');
  const world = returnToCamp(withMember(game.world, 'brewer'));
  const camp = returnHome(joinBrewer(game.camp), world.squad);
  return { ...game, camp: harvestBeds(camp), story, world, inside: false, out: false, corpse: null };
}
