import { describe, expect, it } from 'vitest';
import { newCamp } from '../src/camp/camp';
import { applyChamberFight, chamberById, enterCorpse, momentFlag, newCorpse, startChamberFight, stepInside, type Inside } from '../src/corpse/corpse';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { HERO_KINDS, UNIT_KINDS, type KindId } from '../src/fight/rules';
import { WORLD } from '../src/overworld/map';
import { hexEquals, neighbors } from '../src/hex/hex';
import { goIn as walkIn, reachFight, walk, wonFight } from './mossbackWalk';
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

  it('is due after the first fight is won, before the Brewer joins', () => {
    expect(hookPending(story, ['hunter'], [])).toBe(false);
    expect(hookPending(story, ['hunter'], ['boar-camp'])).toBe(true);
  });

  it('is not due once it has been seen, or when the Brewer is already there', () => {
    expect(hookPending(markSeen(story, 'hook'), ['hunter'], ['boar-camp'])).toBe(false);
    expect(hookPending(story, ['hunter', 'brewer'], ['boar-camp'])).toBe(false);
  });

  it('has the garden and a walk from it to camp on the map', () => {
    const garden = WORLD.pois.find((p) => p.id === 'garden')!.hex;
    const at = { ...newOverworld(['hunter']), at: garden };
    expect(findPath(at, WORLD.camp)).not.toBeNull();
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
      // Step straight onto the chamber's first hex from one beside it; the pause is on the enter, not the walk.
      const r = stepInside({ ...i, corpse: { ...i.corpse, chamber: 'a' } }, ch.hexes[0]);
      expect(r.events.filter((e) => e.kind === 'moment').map((e) => (e.kind === 'moment' ? e.moment : ''))).toEqual([moment]);
      expect(r.inside.corpse.done).toContain(momentFlag(moment));
      // And only once.
      const again = stepInside({ ...r.inside, corpse: { ...r.inside.corpse, chamber: 'a' } }, ch.hexes[0]);
      expect(again.events.some((e) => e.kind === 'moment')).toBe(false);
    }
  });

  it('the pause comes before the fight waiting in the lynx run', () => {
    const ch = chamberById('f')!;
    const i = goIn();
    const kinds = stepInside({ ...i, corpse: { ...i.corpse, chamber: 'a' } }, ch.hexes[0]).events.map((e) => e.kind);
    expect(kinds.indexOf('moment')).toBeGreaterThan(-1);
    expect(kinds.indexOf('moment')).toBeLessThan(kinds.indexOf('fight'));
  });

  it('winning the heart hollow in place pauses once for the seed, and a lost or called off fight does not', () => {
    const ch = chamberById('j')!;
    const i = reachFight('j');
    const won = wonFight(i, ch);
    const r = applyChamberFight(i, ch, won);
    expect(r.moments).toEqual(['seed']);
    expect(applyChamberFight(r.inside, ch, won).moments).toEqual([]);
    const drawn = startChamberFight(i.world, i.corpse, ch, 1);
    drawn.phase = 'draw';
    const d = applyChamberFight(i, ch, drawn);
    expect(d.moments).toEqual([]);
    // Called off, the squad steps out of the hollow; walking back in starts the fight again, with no second pause.
    expect(d.inside.corpse.chamber).not.toBe('j');
    const back = stepInside(d.inside, ch.hexes.find((h) => neighbors(h).some((n) => hexEquals(n, d.inside.corpse.at)))!);
    expect(back.events.map((e) => e.kind)).toContain('fight');
    expect(back.events.some((e) => e.kind === 'moment')).toBe(false);
  });

  it('the lookout shows the view once, and a save that already saw it does not show it again', () => {
    const k = chamberById('k')!;
    const i = goIn();
    const at = { ...i, corpse: { ...i.corpse, chamber: 'k', at: k.at!, done: [] } };
    const first = stepInside(at, k.at!);
    expect(first.events.some((e) => e.kind === 'moment' && e.moment === 'hump')).toBe(true);
    const old = stepInside({ ...at, corpse: { ...at.corpse, done: ['k'] } }, k.at!);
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
          if (e.kind === 'fight') {
            const w = applyChamberFight(i, e.chamber, wonFight(i, e.chamber));
            i = w.inside;
            seen.push(...w.moments.map((m) => `${e.chamber.id}:${m}`));
          }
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
