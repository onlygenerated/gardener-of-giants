import { describe, expect, it } from 'vitest';
import { withTerrain } from '../src/board/board';
import { TERRAIN } from '../src/board/terrain';
import { leaveCamp } from '../src/camp/camp';
import { walkOut, type Inside } from '../src/corpse/corpse';
import { autoLeaderChoice, ensureDungeon, inFight, leaderTurn, playTurn, stepInside } from '../src/corpse/dungeon';
import { lineOfSight } from '../src/fight/sight';
import { enterGarden, finishGarden, gardenRestored, harvestBeds } from '../src/garden';
import { gardenCleared, gardenMap, gardenTracks } from '../src/gen/garden';
import { walkFrom } from '../src/gen/generate';
import { hexDistance, hexKey, neighbors } from '../src/hex/hex';
import { WORLD } from '../src/overworld/map';
import { canEnterHill, withHeroes } from '../src/overworld/world';
import { buryFallen, decode, encode, freshSnapshot } from '../src/save/save';
import { joinBrewer } from '../src/story/story';

function start(seed: number) {
  const game = freshSnapshot();
  const { camp, heroes, leader } = leaveCamp(game.camp);
  const at = WORLD.places.find((p) => p.id === 'garden')!.hex;
  const world = { ...withHeroes(game.world, heroes, leader), at };
  return enterGarden({ ...game, out: true, world, camp }, seed);
}

// Use the real turn clock and initial gear, walking up to each creature between fights.
function playGarden(seed: number, defend = true) {
  const game = start(seed);
  const map = gardenMap(seed);
  let i: Inside = ensureDungeon({ world: game.world, corpse: game.corpse! }, map);
  for (let turn = 0; turn < 200 && i.world.squad.length && !gardenCleared(i.corpse); turn++) {
    if (!leaderTurn(i, map)) i = playTurn(i, undefined, map).inside;
    else if (inFight(i.corpse)) i = playTurn(i, defend ? autoLeaderChoice(i, map) : { type: 'wait' }, map).inside;
    else {
      const foe = i.corpse.dungeon!.units.find((u) => u.side === 'foe' && u.alive)!;
      const distances = walkFrom(foe.hex, map.board);
      const distance = distances.get(hexKey(i.corpse.at))!;
      const step = neighbors(i.corpse.at).find((h) => distances.get(hexKey(h)) === distance - 1)!;
      i = stepInside(i, step, map).inside;
    }
  }
  return { ...game, ...i };
}

describe('the wilting garden', () => {
  it('lights up to eight hexes from the gate and stops at hedges', () => {
    const map = gardenMap(7);
    const expected = map.board.layout.hexes.filter(h => hexDistance(map.mouth,h) <= 8 && lineOfSight(map.board, map.mouth, h));
    expect(new Set(start(7).corpse!.explored)).toEqual(new Set(expected.map(hexKey)));
  });

  it('has wide and connected approaches with rooted patches and open ground across seeds', () => {
    for (const seed of [1, 7, 29, 42, 81, 101, 871, 9953]) {
      const map = gardenMap(seed);
      expect(gardenMap(seed).board.terrain).toEqual(map.board.terrain);
      expect(new Set(map.board.cells.map((cell) => cell.terrain))).toEqual(new Set(['meadow', 'roots', 'thicket']));
      const open = map.board.cells.filter((cell) => !TERRAIN[cell.terrain].blocksMove);
      expect(walkFrom(map.mouth, map.board).size).toBe(open.length);
      for (const door of map.doors) {
        const reach = walkFrom(map.mouth, withTerrain(map.board, door, 'thicket'));
        for (const chamber of map.chambers) expect(reach.has(hexKey(chamber.at!)), `${seed} ${chamber.id}`).toBe(true);
      }
    }
  });

  it('marks only explored steps and restores the same map and creatures on reload', () => {
    const game = start(42);
    const map = gardenMap(42);
    const inside = ensureDungeon({ world: game.world, corpse: game.corpse! }, map);
    const tracks = gardenTracks(inside.corpse, map);
    expect(tracks.length).toBeGreaterThan(0);
    for (const h of tracks) expect(inside.corpse.explored).toContain(hexKey(h));
    const saved = decode(encode({ ...game, ...inside }))!;
    expect(gardenTracks(saved.corpse!, gardenMap(saved.corpse!.seed))).toEqual(tracks);
    expect(saved.corpse!.dungeon?.units).toEqual(inside.corpse.dungeon!.units);
  });

  it('keeps the gate, fog and victories through retreat and reload without unlocking the hill', () => {
    const game = start(7);
    const c = game.corpse!;
    expect(c.entered).toEqual(['gate']);
    expect(canEnterHill(game.world)).toBe(false);
    expect(finishGarden(game)).toBe(game);
    expect(gardenRestored(game)).toBe(false);
    const back = walkOut(game.world, { ...c, cleared: ['beds'] }, game.camp, game.world.at);
    const saved = decode(encode({ ...game, inside: false, corpse: back.corpse }))!;
    const again = enterGarden(saved, 91);
    expect(again.corpse).toMatchObject({ seed: 7, site: 'garden', at: c.at, explored: c.explored, cleared: ['beds'] });
    expect(again.camp.roster).toEqual(['hunter']);
  });

  it('allows a solo Hunter to win and restores the farm and Brewer once, including after a reload', () => {
    for (const seed of [1, 7, 29]) {
      const win = decode(encode(playGarden(seed)))!;
      expect(win.corpse?.cleared, String(seed)).toEqual(['beds', 'pond', 'spring']);
      const home = finishGarden(win);
      expect(home.camp.going).toEqual(['hunter', 'brewer']);
      expect(home.world.at).toEqual(WORLD.camp);
      expect(home.corpse).toBeNull();
      expect(home.story.seen).toContain('hook');
      expect(home.camp.resources.moss).toBe(win.camp.resources.moss + 1);
      expect(home.camp.garden.awake).toBe(false);
      expect(finishGarden(home)).toBe(home);
      expect(canEnterHill(home.world)).toBe(true);
    }
  });

  it('gives no reward for defeat and resets the garden on a new game', () => {
    const defeat = playGarden(7, false);
    expect(defeat.world.squad).toHaveLength(0);
    const lost = buryFallen(defeat, ['hunter']);
    expect(lost.world.squad).toHaveLength(0);
    expect(finishGarden(lost)).toBe(lost);
    expect(start(8).corpse?.cleared).toEqual([]);
  });

  it('honors saves that already recruited the Brewer', () => {
    const old = freshSnapshot();
    const game = decode(encode({ ...old, camp: joinBrewer(old.camp), out: true }))!;
    expect(enterGarden(game, 5)).toBe(game);
    expect(gardenRestored(game)).toBe(true);
    expect(harvestBeds(game.camp).resources.moss).toBe(game.camp.resources.moss + 1);
  });
});
