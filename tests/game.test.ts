import { describe, expect, it } from 'vitest';
import { clearedLayers, hidesMore, layerWaits, withDepth } from '../src/econ/depths';
import { clearNow, findLayer, holdsOf, leftAt, newEcon, rest, isOver, type Econ, type Stay } from '../src/econ/economy';
import { enter, goOn, leave, mapOf, placeInside, takeStairs } from '../src/econ/inside';
import { FIRST_ORDERS, runOn, sendIn } from '../src/econ/squad';
import { STORY, linesOf, storyDue, type StoryId } from '../src/econ/story';
import { worldOf } from '../src/econ/world';
import { autoLeaderChoice, leaderTurn, playTurn } from '../src/corpse/dungeon';
import { readNote } from '../src/notes/note';
import { GAME_KEY, GAME_VERSION, decodeGame, encodeGame, gameStore, isUnreadable, loadGame, saveGame, savePoint, type SavedGame } from '../src/save/game';
import { SAVE_KEY, freshSnapshot, encode, memoryStore } from '../src/save/save';
import { at } from './econAt';

// The game on the front page: what is saved, when, and what a reload brings back, and its story cards.

const SEED = 5;
const game = (s: Econ, over: Partial<SavedGame> = {}): SavedGame => ({ s, orders: FIRST_ORDERS, told: [], ...over });
const play = (s: Econ, turns: number): Econ => {
  const map = mapOf(s, placeInside(s));
  for (let i = 0; i < turns && s.inside; i++) {
    const now = s.inside.now;
    s = goOn(s, playTurn(now, leaderTurn(now, map) ? autoLeaderChoice(now, map) : undefined, map).inside);
  }
  return s;
};
const near = worldOf(SEED).places[0];
const giant = worldOf(SEED).places.find((p) => p.corpse !== undefined)!;
/** The squad inside is gone, and with it whoever is not at camp. */
const fall = (s: Econ): Econ => goOn(s, { ...s.inside!.now, world: { ...s.inside!.now.world, squad: [] } });

describe('the saved game', () => {
  it('comes back the same from camp and from inside a place, and plays on the same', () => {
    const store = memoryStore();
    const camp = game(rest(newEcon(SEED), 2), { orders: { fight: 'aggressive', take: 'goal', leave: 'never' }, told: ['opening'] });
    saveGame(store, camp);
    expect(loadGame(store)).toEqual(camp);
    const inside = play(enter({ ...camp.s, at: near.at }), 30);
    expect(inside.inside).not.toBeNull();
    saveGame(store, game(inside));
    const back = loadGame(store)!.s;
    expect(back).toEqual(inside);
    expect(play(back, 40)).toEqual(play(inside, 40));
  });

  it('comes back in the middle of a visit by a squad on its own, wherever it is', () => {
    let s = sendIn(enter(at(SEED, giant, { turn: 300 })), { fight: 'aggressive', take: 'all', leave: 'never' });
    for (let n = 0; n < 25 && s.inside; n++) {
      expect(decodeGame(encodeGame(game(s)))!.s).toEqual(s);
      let turns = 0;
      const r = runOn(s, () => ++turns > 8);
      if (r.stop === 'out' || r.stop === 'lost' || r.s === s) break;
      s = r.s;
    }
    expect(s.inside!.acts).toBeGreaterThan(5);
  });

  it('keeps every level of a mine, also from the middle of a visit', () => {
    const s0 = newEcon(SEED);
    const mine = worldOf(SEED).places.find((p) => p.spot === 'quarry' && hidesMore(s0, p))!;
    const held = findLayer(clearNow(at(SEED, mine)), mine);
    const s = play(takeStairs(play(enter(held), 6), 1), 12);
    expect(s.inside!.level).toBe(2);
    expect(Object.keys(s.sites)).toContain(`${mine.id}`);
    const back = decodeGame(encodeGame(game(s)))!.s;
    expect(back).toEqual(s);
    expect(play(back, 10)).toEqual(play(s, 10));
    const home = leave(takeStairs(s, -1));
    const later = decodeGame(encodeGame(game(home)))!.s;
    expect(Object.keys(later.sites).sort()).toEqual([`${mine.id}`, `${mine.id}-2`].sort());
    expect(takeStairs(enter({ ...later, at: mine.at }), 1).inside!.now.corpse.explored).toEqual(expect.arrayContaining(home.sites[`${mine.id}-2`].explored));
    expect(savePoint(s)).not.toBe(savePoint(takeStairs(s, -1)));
  });

  it('opens a save from before levels had maps of their own, with what was clear still clear', () => {
    const s0 = newEcon(SEED);
    const mine = worldOf(SEED).places.find((p) => p.spot === 'quarry' && hidesMore(s0, p))!;
    const old = (s: Econ) => decodeGame(encodeGame(game(s)).replace(`"version":${GAME_VERSION}`, '"version":1'))!.s;
    const site = { ...enter(at(SEED, mine)).inside!.now.corpse, dungeon: undefined };
    const base = { ...withDepth(clearNow(at(SEED, mine)), mine, { found: 2, waiting: true }), sites: { [mine.id]: site }, left: { [mine.id]: { stone: 1 } } };
    const s = old(base);
    expect([s.sites, s.left, clearedLayers(s, mine), layerWaits(s, mine)]).toEqual([{}, { [mine.id]: {} }, 1, true]);
    expect(enter(s).inside!.level).toBe(1);
    expect(leftAt(takeStairs(enter(s), 1), mine, 2)).toEqual(holdsOf(s, mine, 2));
    // Those inside such a place stand at its entrance. Anyone else is where they were.
    const inside = enter(base);
    const { level: _, ...stay } = inside.inside!;
    expect(old({ ...inside, inside: stay as Stay }).inside).toBeNull();
    const elsewhere = enter({ ...base, at: near.at });
    const { level: _l, ...other } = elsewhere.inside!;
    expect(old({ ...elsewhere, inside: other as Stay }).inside).toEqual(elsewhere.inside);
  });

  it('says so when there is a save it cannot open', () => {
    const store = memoryStore();
    expect(isUnreadable(store)).toBe(false);
    saveGame(store, game(newEcon(SEED)));
    expect(isUnreadable(store)).toBe(false);
    store.write(encodeGame(game(newEcon(SEED))).replace(`"version":${GAME_VERSION}`, '"version":99'));
    expect([loadGame(store), isUnreadable(store)]).toEqual([null, true]);
  });

  it('remembers that everyone is gone', () => {
    const s = newEcon(SEED);
    const all = fall(enter({ ...s, at: near.at, people: s.people.filter((x) => x.job === 'trip') }));
    expect(isOver(all)).toBe(true);
    expect(isOver(decodeGame(encodeGame(game(all)))!.s)).toBe(true);
  });

  it('gives nothing for what it cannot play on', () => {
    const text = encodeGame(game(newEcon(SEED)));
    const broken = (change: (raw: any) => void) => {
      const raw = JSON.parse(text);
      change(raw);
      return decodeGame(JSON.stringify(raw));
    };
    expect(decodeGame(text)).not.toBeNull();
    expect(decodeGame(null)).toBeNull();
    expect(decodeGame('not json')).toBeNull();
    expect(decodeGame('null')).toBeNull();
    expect(decodeGame(encode(freshSnapshot()))).toBeNull();
    expect(broken((r) => (r.version = 0))).toBeNull();
    expect(broken((r) => delete r.s.seed)).toBeNull();
    expect(broken((r) => (r.s.explored = { $bytes: 'AAAA' }))).toBeNull();
    expect(broken((r) => (r.s.people = [{ id: 'nobody', job: 'trip' }]))).toBeNull();
    // Added since the save was made.
    expect(broken((r) => delete r.s.order)!.s.order).toBeNull();
  });

  it('is kept apart from the old campaign, and is no note', () => {
    expect(GAME_KEY).not.toBe(SAVE_KEY);
    expect(readNote({ id: 'saved-game', text: encodeGame(game(newEcon(SEED))) })).toBeNull();
  });

  it('goes on while the page is open when the browser keeps nothing', () => {
    const store = gameStore({ read: () => null, write: () => {}, erase: () => {} }, false);
    saveGame(store, game(newEcon(SEED)));
    expect(loadGame(store)!.s.seed).toBe(SEED);
    store.erase();
    expect(loadGame(store)).toBeNull();
  });
});

describe('when the game is saved', () => {
  it('counts every change outside a place', () => {
    const s = newEcon(SEED);
    expect(savePoint(s)).toBe(s);
  });

  it('counts going in, each room entered or cleared, and each death, but not every turn', () => {
    let s = enter({ ...newEcon(SEED), at: near.at });
    const first = savePoint(s);
    expect(savePoint(play(s, 1))).toBe(first);
    const with_ = (over: object) => ({ ...s, inside: { ...s.inside!, now: { ...s.inside!.now, corpse: { ...s.inside!.now.corpse, ...over } } } });
    expect(savePoint(with_({ entered: ['a', 'b'] }))).not.toBe(first);
    expect(savePoint(with_({ cleared: ['a', 'b', 'c'] }))).not.toBe(first);
    const one = goOn(s, { ...s.inside!.now, world: { ...s.inside!.now.world, squad: s.inside!.now.world.squad.slice(0, 1) } });
    expect(one.people).toHaveLength(2);
    expect(savePoint(one)).not.toBe(first);
  });
});

describe('the story cards', () => {
  const told: StoryId[] = [];
  it('open the game, come at the start and at the first giant, each once', () => {
    const s = newEcon(SEED);
    expect(storyDue(s, told)).toBe('opening');
    expect(linesOf(s, 'opening').map((l) => l.who.name)).toEqual(s.people.map((x) => x.name));
    expect(storyDue(s, ['opening'])).toBeNull();
    const there = at(SEED, giant, { turn: 300 });
    expect(storyDue(there, ['opening'])).toBe('warm');
    expect(linesOf(there, 'warm')).toHaveLength(2);
    expect(storyDue(there, ['opening', 'warm'])).toBeNull();
    expect(storyDue(enter(there), ['opening'])).toBeNull();
    const won = clearNow(there);
    // What is said once it is beaten is said by the heart (reveal.ts).
    expect(storyDue(won, ['opening', 'warm'])).toBeNull();
  });

  it('says nothing at an ordinary place or to an empty camp', () => {
    expect(storyDue(at(SEED, near, { turn: 300 }), [])).toBeNull();
    expect(storyDue({ ...newEcon(SEED), people: [] }, [])).toBeNull();
  });

  it('has a line for each of three people', () => {
    for (const m of Object.values(STORY)) expect(m.lines).toHaveLength(3);
  });
});
