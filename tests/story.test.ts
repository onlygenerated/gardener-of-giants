import { describe, expect, it } from 'vitest';
import { newCamp } from '../src/camp/camp';
import { arrive, chamberAt, chamberById, enterCorpse, momentFlag, newCorpse, walkable, type Inside } from '../src/corpse/corpse';
import { ensureDungeon, inFight, playOthers, playTurn, stepInside } from '../src/corpse/dungeon';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { HERO_KINDS, UNIT_KINDS, type KindId } from '../src/fight/rules';
import { hexDistance, hexEquals, hexKey, neighbors } from '../src/hex/hex';
import { goIn as walkIn, reachFight, walk, winNow } from './mossbackWalk';
import { WORLD } from '../src/overworld/map';
import { findPath, newOverworld, withMember } from '../src/overworld/world';
import { decode, encode, freshSnapshot, loadGame, memoryStore, saveGame } from '../src/save/save';
import { ENTRY_KINDS, FIELD_NOTES, MOMENTS, addToBestiary, hookPending, joinBrewer, linesFor, markSeen, newStory, type MomentId } from '../src/story/story';

const ids = Object.keys(MOMENTS) as MomentId[];

describe('the lines', () => {
  it('come from the heroes, never a narrator, with no em dashes', () => {
    for (const id of ids) {
      const m = MOMENTS[id];
      expect(m.title.length).toBeGreaterThan(0);
      for (const l of m.lines) {
        expect(HERO_KINDS, id).toContain(l.who);
        expect(l.text.length).toBeGreaterThan(10);
        expect(l.text + m.title).not.toMatch(/[\u2014\u2013]/);
      }
    }
  });

  it('only the heroes in the squad speak', () => {
    expect(linesFor('warm', ['hunter']).map((l) => l.who)).toEqual(['hunter']);
    expect(linesFor('warm', ['hunter', 'brewer']).map((l) => l.who)).toEqual(['hunter', 'brewer']);
    expect(linesFor('warm', ['brewer', 'spotter']).map((l) => l.who)).toEqual(['brewer', 'spotter']);
    // Every moment has something to say for each hero, so a lone survivor is never met with silence.
    for (const id of ids) {
      if (id === 'hook') continue;
      for (const k of HERO_KINDS) {
        if (id === 'hillWait' && k === 'brewer') continue;
        expect(linesFor(id, [k]).length, `${id} for ${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('a run with the Hunter and the Brewer shows 15 lines in all', () => {
    const run: MomentId[] = ['hook', 'warm', 'moss', 'ribs', 'heartbeat', 'seed', 'hump'];
    const squad: KindId[] = ['hunter', 'brewer'];
    expect(run.flatMap((id) => linesFor(id, squad)).length).toBe(15);
  });
});

describe('the hook', () => {
  const story = newStory();

  it('is due from the start of a new game, with no fight needed first (milestone 19)', () => {
    expect(hookPending(story, ['hunter'])).toBe(true);
  });

  it('is not due once it has been seen, or when the Brewer is already there', () => {
    expect(hookPending(markSeen(story, 'hook'), ['hunter'])).toBe(false);
    expect(hookPending(story, ['hunter', 'brewer'])).toBe(false);
  });

  it('has the garden a short walk from camp, and a walk home from it', () => {
    const garden = WORLD.places.find((p) => p.id === 'garden')!.hex;
    expect(findPath(WORLD.camp, garden)!.length).toBeLessThanOrEqual(4);
    expect(findPath(garden, WORLD.camp)).not.toBeNull();
  });

  it('the Brewer joins the roster, the squad and the next outing at level 1', () => {
    const camp = joinBrewer(newCamp());
    expect(camp.roster).toEqual(['hunter', 'brewer']);
    expect(camp.going).toEqual(['hunter', 'brewer']);
    expect(camp.leader).toBe('hunter');
    const world = withMember(newOverworld(['hunter']), 'brewer');
    expect(world.squad.map((m) => m.kind)).toEqual(['hunter', 'brewer']);
    const brewer = world.squad[1];
    expect(brewer.hp).toBe(UNIT_KINDS.brewer.hp);
    expect(withMember(world, 'brewer')).toBe(world);
    // Joining twice changes nothing.
    expect(joinBrewer(camp)).toEqual(camp);
  });
});

describe('the pauses in the Mossback', () => {
  function goIn(kinds: KindId[] = ['hunter', 'brewer']): Inside {
    const world = newOverworld(kinds);
    return { world, corpse: enterCorpse(world, newCorpse(5)) };
  }

  it('the lynx run, the rib ridge and the vein tunnels each pause the first time the squad walks in', () => {
    for (const [chamber, moment] of [['f', 'moss'], ['g', 'ribs'], ['i', 'heartbeat']] as const) {
      const ch = chamberById(chamber)!;
      const i = goIn();
      // The leader arrives on the chamber's first hex from outside it; the pause is on the enter, not the walk.
      const r = arrive({ ...i, corpse: { ...i.corpse, chamber: 'a' } }, ch.hexes[0]);
      expect(r.events.filter((e) => e.kind === 'moment').map((e) => (e.kind === 'moment' ? e.moment : ''))).toEqual([moment]);
      expect(r.inside.corpse.done).toContain(momentFlag(moment));
      // And only once.
      const again = arrive({ ...r.inside, corpse: { ...r.inside.corpse, chamber: 'a' } }, ch.hexes[0]);
      expect(again.events.some((e) => e.kind === 'moment')).toBe(false);
    }
  });

  it('the pause comes before the lynx wakes', () => {
    const ch = chamberById('f')!;
    // The leader stands in the doorway hex just outside the lynx run, with the fights before it won.
    const inside = ch.hexes.filter((h) => walkable(h)).flatMap((h) => neighbors(h).filter((n) => walkable(n) && chamberAt(n)?.id !== 'f').map((n) => [h, n] as const));
    const [step, door] = inside.sort((a, b) => hexDistance(b[0], ch.at!) - hexDistance(a[0], ch.at!))[0];
    const i = walkIn();
    const at = ensureDungeon({ ...i, corpse: { ...i.corpse, at: door, trail: [door], chamber: chamberAt(door)!.id, entered: ['a', 'b', 'd', 'e'], cleared: ['b', 'd'], explored: MOSSBACK_MAP.board.cells.map((c) => hexKey(c.hex)), dungeon: undefined } });
    const kinds = stepInside(at, step).events.map((e) => e.kind);
    expect(kinds.indexOf('moment')).toBeGreaterThan(-1);
    // Since step F1 the lynx notices the squad only up close, so it may not wake on this step at all.
    if (kinds.includes('wake')) expect(kinds.indexOf('moment')).toBeLessThan(kinds.indexOf('wake'));
  });

  it('winning the heart hollow pauses once for the seed, and getting away from it does not', () => {
    const ch = chamberById('j')!;
    const i = reachFight('j');
    const r = winNow(i);
    const won = r.events.find((e) => e.kind === 'won');
    expect(won && won.kind === 'won' && won.moments).toEqual(['seed']);
    expect(r.inside.corpse.done).toContain(momentFlag('seed'));
    // Got away instead: the orchid goes back to sleep with no pause, and walking back in wakes it again, with no pause either.
    const far = chamberById('h')!.hexes.filter((h) => walkable(h))[0];
    const d = i.corpse.dungeon!;
    let away: Inside = playOthers({ ...i, corpse: { ...i.corpse, at: far, trail: [far], chamber: 'h', dungeon: { ...d, units: d.units.map((u) => (u.side === 'hero' ? { ...u, hex: u.id === i.world.leader ? far : chamberById('h')!.hexes.filter((h) => walkable(h))[1] } : u)) } } }).inside;
    const events: string[] = [];
    for (let n = 0; n < 60 && inFight(away.corpse); n++) {
      const t = playTurn(away, { type: 'wait' });
      const o = playOthers(t.inside);
      away = o.inside;
      events.push(...[...t.events, ...o.events].map((e) => e.kind));
    }
    expect(events).toContain('left');
    expect(events).not.toContain('moment');
    const back = walk(away, ch.at!);
    expect(back.events.map((e) => e.kind)).toContain('wake');
    expect(back.events.some((e) => e.kind === 'moment')).toBe(false);
  });

  it('the lookout shows the view once, and a save that already saw it does not show it again', () => {
    const k = chamberById('k')!;
    const i = goIn();
    const at = { ...i, corpse: { ...i.corpse, chamber: 'j', done: [] } };
    const first = arrive(at, k.at!);
    expect(first.events.some((e) => e.kind === 'moment' && e.moment === 'hump')).toBe(true);
    const old = arrive({ ...at, corpse: { ...at.corpse, done: ['k'] } }, k.at!);
    expect(old.events.some((e) => e.kind === 'moment')).toBe(false);
  });

  it('keys on the same chambers after the reshape, and they come in story order on the walk in (milestone 14)', () => {
    const keyed = MOSSBACK_MAP.chambers.flatMap((ch) => [ch.enterMoment, ch.winMoment, ch.featureMoment].filter(Boolean).map((m) => `${ch.id}:${m}`));
    expect(keyed).toEqual(['f:moss', 'g:ribs', 'i:heartbeat', 'j:seed', 'k:hump']);
    expect(['f', 'g', 'i', 'j', 'k'].map((id) => chamberById(id)!.name)).toEqual(['Lynx run', 'Rib ridge', 'Vein tunnels', 'Heart hollow', 'Hump lookout']);
    // Walk in from the mouth, chamber by chamber, winning each fight: every pause comes once, in this order.
    let i: Inside = walkIn();
    const seen: string[] = [];
    for (const ch of MOSSBACK_MAP.chambers.slice(1)) {
      const target = ch.at ?? ch.hexes[0];
      for (let guard = 0; guard < 8 && !hexEquals(i.corpse.at, target); guard++) {
        const r = walk(i, target);
        i = r.inside;
        for (const e of r.events) {
          if (e.kind === 'moment') seen.push(`${e.chamber.id}:${e.moment}`);
        }
        if (inFight(i.corpse)) {
          const w = winNow(i);
          i = w.inside;
          for (const e of w.events) if (e.kind === 'won') seen.push(...e.moments.map((m) => `${e.chamber.id}:${m}`));
        }
      }
    }
    expect(seen).toEqual(keyed);
  });

  it('every moment a chamber names exists', () => {
    for (const ch of MOSSBACK_MAP.chambers) for (const m of [ch.enterMoment, ch.winMoment, ch.featureMoment]) if (m) expect(MOMENTS[m]).toBeDefined();
  });
});

describe('the bestiary', () => {
  it('has an entry for every creature a fight can pick and a field note for each', () => {
    for (const k of ENTRY_KINDS) {
      expect(UNIT_KINDS[k].side).toBe('foe');
      expect(FIELD_NOTES[k], k).toBeDefined();
      expect(FIELD_NOTES[k].note).not.toMatch(/[\u2014\u2013]/);
    }
    expect(ENTRY_KINDS.length).toBe(8);
  });

  it('adds a creature the first time it is seen, in order, and never twice', () => {
    let s = newStory();
    s = addToBestiary(s, ['boar']);
    expect(s.bestiary).toEqual(['boar']);
    expect(addToBestiary(s, ['boar'])).toBe(s);
    s = addToBestiary(s, ['mossLynx', 'boar', 'deer']);
    expect(s.bestiary).toEqual(['boar', 'mossLynx', 'deer']);
  });

  it('writes a feeding root up with the orchid, and ignores heroes', () => {
    expect(addToBestiary(newStory(), ['feedRoot']).bestiary).toEqual(['orchid']);
    const none = newStory();
    expect(addToBestiary(none, ['hunter', 'brewer'])).toBe(none);
  });
});

describe('saving the story', () => {
  it('keeps the story and the journal across a reload', () => {
    const snap = freshSnapshot();
    snap.story = addToBestiary(markSeen(newStory(), 'hook'), ['boar', 'mossLynx']);
    const store = memoryStore();
    saveGame(store, snap);
    expect(loadGame(store)?.story).toEqual(snap.story);
  });

  it('loads a save from before milestone 11 with an empty story', () => {
    const old = JSON.parse(encode(freshSnapshot())) as Record<string, unknown>;
    delete old.story;
    const back = decode(JSON.stringify(old));
    expect(back).not.toBeNull();
    expect(back?.story).toEqual(newStory());
  });

  it('keeps only what it can read from a damaged story', () => {
    const snap = JSON.parse(encode(freshSnapshot())) as Record<string, unknown>;
    snap.story = { seen: ['hook', 3], bestiary: ['boar', 'dragon', 'boar', 'hunter'] };
    const back = decode(JSON.stringify(snap));
    expect(back?.story).toEqual({ seen: [], bestiary: ['boar'] });
  });
});
