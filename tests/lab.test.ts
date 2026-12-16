import { describe, expect, it } from 'vitest';
import { chamberAt, chamberById } from '../src/corpse/corpse';
import { inFight, leaderTurn } from '../src/corpse/dungeon';
import { MOSSBACK_MAP } from '../src/corpse/mossback';
import { DEFAULT_LAB, labStart, labStarts } from '../src/lab/lab';
import { UNIT_KINDS } from '../src/fight/rules';
import { hexEquals } from '../src/hex/hex';
import { walk } from './mossbackWalk';

// The room lab: a chosen squad dropped straight into the Mossback's open dungeon, with nothing saved.

const heroesIn = (i: ReturnType<typeof labStart>) => i.corpse.dungeon!.units.filter((u) => u.side === 'hero' && u.alive).map((u) => u.kind).sort();

describe('room lab', () => {
  it('starts the Mossback at the mouth with the default squad, Hunter leading', () => {
    const i = labStart(DEFAULT_LAB);
    expect(i.world.squad.map((m) => m.kind)).toEqual(['hunter', 'brewer']);
    expect(i.world.leader).toBe('hunter');
    expect(hexEquals(i.corpse.at, MOSSBACK_MAP.mouth)).toBe(true);
    expect(heroesIn(i)).toEqual(['brewer', 'hunter']);
    expect(inFight(i.corpse)).toBe(false);
    expect(leaderTurn(i)).toBe(true);
  });

  it('starts with the chosen squad, leader and levels', () => {
    const i = labStart({ ...DEFAULT_LAB, heroes: ['hunter', 'brewer', 'spotter'], leader: 'spotter', level2: ['hunter'] });
    expect(heroesIn(i)).toEqual(['brewer', 'hunter', 'spotter']);
    expect(i.world.leader).toBe('spotter');
    const hunter = i.world.squad.find((m) => m.kind === 'hunter')!;
    expect(hunter.maxHp).toBe(UNIT_KINDS.hunter.hp + 2);
    expect(hunter.hp).toBe(hunter.maxHp);
    const lone = labStart({ ...DEFAULT_LAB, heroes: ['brewer'], leader: 'hunter' });
    expect(lone.world.squad.map((m) => m.kind)).toEqual(['brewer']);
    expect(lone.world.leader).toBe('brewer');
  });

  it('can start beside any fight chamber, with the way behind cleared, and the fight there still waits', () => {
    const starts = labStarts();
    expect(starts.map((s) => s.id)).toEqual(['a', 'b', 'd', 'f', 'j']);
    for (const s of starts.slice(1)) {
      const i = labStart({ ...DEFAULT_LAB, start: s.id });
      expect(i.corpse.cleared).not.toContain(s.id);
      expect(chamberAt(i.corpse.at)?.id).not.toBe(s.id);
      expect(inFight(i.corpse), s.id).toBe(false);
      // Walk in: the chamber's creatures wake.
      const target = chamberById(s.id)!;
      const r = walk(i, target.at ?? target.hexes[0]);
      expect(r.events.some((e) => e.kind === 'wake'), s.id).toBe(true);
    }
  });
});
