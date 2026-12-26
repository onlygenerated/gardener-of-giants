import { describe, expect, it } from 'vitest';
import { freshSnapshot, type Snapshot } from '../src/save/save';
import { enter, goOn, mapOf, placeInside } from '../src/econ/inside';
import { newEcon, rest, type Econ } from '../src/econ/economy';
import { worldOf } from '../src/econ/world';
import { autoLeaderChoice, leaderTurn, playTurn } from '../src/corpse/dungeon';
import { DEFAULT_LAB, labStart } from '../src/lab/lab';
import { factsOf } from '../src/notes/brief';
import { memoryKeeper } from '../src/notes/keep';
import { notesFile, notesText, pack, readFile, readNote, unpack, type Note } from '../src/notes/note';
import { errorText, lastSteps, record } from '../src/notes/trail';

/** Through a file and back, as a reopened note goes. */
const roundTrip = <T>(x: T): T => unpack(JSON.parse(JSON.stringify(pack(x)))) as T;

const play = (s: Econ, turns: number): Econ => {
  const map = mapOf(s, placeInside(s));
  for (let i = 0; i < turns && s.inside; i++) {
    const now = s.inside.now;
    s = goOn(s, playTurn(now, leaderTurn(now, map) ? autoLeaderChoice(now, map) : undefined, map).inside);
  }
  return s;
};
/** Standing inside the nearest place, some turns in. */
const inPlace = (turns: number) => {
  const s = rest(newEcon(5), 2);
  return play(enter({ ...s, at: worldOf(5).places[0].at }), turns);
};

const note = (over: Partial<Note> = {}): Note => ({
  id: 'a-1', text: 'The bag hides Fire', at: 1_700_000_000_000, build: 'PR 61, abc1234', page: '390 x 844', spot: 'button "Fire"', pin: { x: 0.5, y: 0.9 }, open: ['Bag'],
  facts: [{ name: 'Where', value: 'Economy sandbox, map' }], steps: ['3 s before: Pressed Bag'], errors: [], scene: { 'app.screen': 'lab' }, ...over,
});

describe('the state in a note', () => {
  it('comes back the same, with its lists of bytes', () => {
    const s = inPlace(30);
    expect(s.inside).not.toBeNull();
    const back = roundTrip(s);
    expect(back).toEqual(s);
    expect(back.explored).toBeInstanceOf(Uint8Array);
  });

  it('plays on exactly as the game it came from', () => {
    const s = inPlace(30);
    expect(play(roundTrip(s), 60)).toEqual(play(s, 60));
  });

  it('refuses what a file would quietly change', () => {
    expect(() => pack({ a: new Map() })).toThrow('Map');
    expect(roundTrip([Infinity, -Infinity, 1])).toEqual([Infinity, -Infinity, 1]);
    expect(() => pack([NaN])).toThrow('NaN');
    expect(() => pack({ a: () => 1 })).toThrow('function');
  });
});

describe('what a note says', () => {
  const facts = (scene: Record<string, unknown>) => Object.fromEntries(factsOf(scene).map((f) => [f.name, f.value]));

  it('tells the sandbox by day, turn, squad and stores', () => {
    const out = facts({ 'app.screen': 'lab', 'econ.s': rest(newEcon(5), 2), 'econ.view': 'stores' });
    expect(out.Where).toBe('Economy sandbox, camp screen "stores", squad at camp');
    expect(facts({ 'app.screen': 'game', 'econ.s': newEcon(5), 'econ.view': 'home' }).Where).toBe('Game, camp screen "home", squad at camp');
    expect(out.When).toMatch(/^day 3, turn 0 of 200$/);
    expect(out['Map seed']).toBe('5');
    expect(out.Squad).toMatch(/^[A-Z][a-z]+ \(leads\) \d+\/\d+ health, .*Bone spear/);
    expect(out.Squad.startsWith(newEcon(5).people[0].name)).toBe(true);
    expect(out.Stores).toMatch(/\d+ food/);
  });

  it('tells health inside a place as it stands in the fight', () => {
    const s = inPlace(1);
    const now = s.inside!.now;
    const hurt = { ...s, inside: { ...s.inside!, now: { ...now, corpse: { ...now.corpse, dungeon: { ...now.corpse.dungeon!, units: now.corpse.dungeon!.units.map((u) => (u.id === 'first' ? { ...u, hp: 3 } : u)) } } } } };
    expect(facts({ 'econ.s': hurt }).Squad).toMatch(/^[A-Z][a-z]+ \(leads\) 3\//);
  });

  it('tells the campaign at camp, on the overland and inside', () => {
    const g = freshSnapshot();
    expect(facts({ 'app.screen': 'game', 'app.game': g })).toMatchObject({ Where: 'Campaign, at camp', 'Map seed': 'none yet' });
    expect(facts({ 'app.screen': 'campaign', 'app.game': g }).Where).toBe('Campaign, at camp');
    expect(facts({ 'app.screen': 'game', 'app.game': { ...g, out: true } }).Where).toBe('Campaign, the overland, Camp');
    const deep: Snapshot = { ...g, ...labStart(DEFAULT_LAB), out: true, inside: true };
    expect(facts({ 'app.screen': 'game', 'app.game': deep }).Where).toMatch(/^Campaign, inside the Mossback/);
    expect(facts({ 'app.screen': 'game', 'app.game': deep }).When).toMatch(/^leader turn/);
  });
});

describe('notes as text and as a file', () => {
  it('reads as a list, oldest first, with the build once', () => {
    const text = notesText([note({ id: 'b', text: 'Second', at: 1_700_000_100_000 }), note()]);
    expect(text).toContain('2 playtest notes, build PR 61, abc1234');
    expect(text.indexOf('1. The bag hides Fire')).toBeLessThan(text.indexOf('2. Second'));
    expect(text).toContain('- Spot: button "Fire" (50% across, 90% down)');
    expect(text).toContain('  - 3 s before: Pressed Bag');
  });

  it('comes back from a file, and nothing else does', () => {
    expect(readFile(notesFile([note()]))).toEqual([note()]);
    expect(readFile('{"notes":[]}')).toBeNull();
    expect(readFile('not json')).toBeNull();
    expect(readNote({ id: 'x', text: 'y' })).toBeNull();
    expect(readNote({ id: 'x', text: 'y', at: 1, facts: [3, { name: 'a' }], open: 'no' })).toMatchObject({ facts: [], open: [], scene: null });
  });

  it('lasts in memory when there is nowhere else', async () => {
    const k = memoryKeeper();
    await k.put(note());
    await k.put(note({ text: 'Changed' }));
    expect((await k.all()).map((n) => n.text)).toEqual(['Changed']);
    await k.drop('a-1');
    expect(await k.all()).toEqual([]);
  });
});

describe('what led up to a note', () => {
  it('says each thing once and how long before', () => {
    record('A boar wakes', 1000);
    record('A boar wakes', 1500);
    record('Pressed Fire', 3000);
    expect(lastSteps(2, 5000)).toEqual(['4 s before: A boar wakes', '2 s before: Pressed Fire']);
  });

  it('cuts web addresses out of an error, even the whole game as one', () => {
    const e = new Error('boom');
    e.stack = 'Error: boom\n    at x (data:text/javascript;base64,AAAA+/=:12:34)\n    at y (https://someone.example/a/b.js?c=1:5:6)';
    expect(errorText(e)).toBe('Error: boom | at x (game:12:34) | at y (game:5:6)');
  });
});
