import { describe, expect, it } from 'vitest';
import { sprites } from '../src/art/sprites';
import { UNIT_KINDS } from '../src/fight/rules';
import { MAP_SIZE, ROADS, WAYPOINTS, isWaypointId, waypoint, type WaypointId } from '../src/overworld/map';
import { canEnterHill, newOverworld, nextTo, returnToCamp, route, squadOrder, walkTo, withHeroes, withMember, withSquad, withoutFallen } from '../src/overworld/world';

// The overland as a map of waypoints (milestone 19).

describe('the waypoint map', () => {
  it('has camp, the wilting garden, the forest edge and the Mossback hill, each drawn inside the map', () => {
    expect(WAYPOINTS.map((w) => w.id).sort()).toEqual(['camp', 'forestEdge', 'garden', 'hill']);
    for (const w of WAYPOINTS) {
      expect(w.x).toBeGreaterThan(0);
      expect(w.x).toBeLessThan(MAP_SIZE.w);
      expect(w.y).toBeGreaterThan(0);
      expect(w.y).toBeLessThan(MAP_SIZE.h);
      expect(sprites[w.sprite]).toBeDefined();
    }
  });

  it('has roads only between real waypoints, with no road twice', () => {
    const keys = ROADS.map(([a, b]) => [a, b].sort().join('-'));
    expect(new Set(keys).size).toBe(ROADS.length);
    for (const [a, b] of ROADS) {
      expect(isWaypointId(a)).toBe(true);
      expect(isWaypointId(b)).toBe(true);
      expect(a).not.toBe(b);
    }
    expect(isWaypointId('nowhere')).toBe(false);
    expect(isWaypointId({ q: 0, r: 0 })).toBe(false);
  });

  it('is connected: every waypoint can be reached from every other', () => {
    for (const a of WAYPOINTS) for (const b of WAYPOINTS) if (a.id !== b.id) expect(route(a.id, b.id).at(-1)).toBe(b.id);
  });

  it('puts the hill past the forest edge, so it is not next door to camp', () => {
    expect(nextTo('camp')).not.toContain('hill');
    expect(route('camp', 'hill')).toEqual(['forestEdge', 'hill']);
  });
});

describe('walking', () => {
  it('starts at camp', () => {
    expect(newOverworld(['hunter']).at).toBe('camp');
  });

  it('goes by the fewest roads, one road at a time, and nowhere when already there', () => {
    for (const a of WAYPOINTS)
      for (const b of WAYPOINTS) {
        const path = route(a.id, b.id);
        let at: WaypointId = a.id;
        for (const w of path) {
          expect(nextTo(at)).toContain(w);
          at = w;
        }
        if (a.id === b.id) expect(path).toEqual([]);
      }
    expect(route('garden', 'camp')).toEqual(['camp']);
    expect(route('hill', 'garden')).toEqual(['forestEdge', 'garden']);
  });

  it('moves the whole squad as one token, the leader shown first, wounds and all', () => {
    let s = newOverworld(['hunter', 'brewer', 'spotter'], 'brewer');
    s = { ...s, squad: s.squad.map((m) => (m.kind === 'hunter' ? { ...m, hp: 3 } : m)) };
    for (const w of route('camp', 'hill')) s = walkTo(s, w);
    expect(s.at).toBe('hill');
    expect(squadOrder(s)).toEqual(['brewer', 'hunter', 'spotter']);
    expect(s.squad.find((m) => m.kind === 'hunter')!.hp).toBe(3);
  });

  it('heals everyone back at camp', () => {
    let s = walkTo(newOverworld(['hunter']), 'garden');
    s = { ...s, squad: [{ ...s.squad[0], hp: 2 }] };
    s = returnToCamp(s);
    expect(s.at).toBe('camp');
    expect(s.squad[0].hp).toBe(UNIT_KINDS.hunter.hp);
  });

  it('has nothing on it that fights: the state is only who is out and where they stand', () => {
    expect(Object.keys(newOverworld(['hunter'])).sort()).toEqual(['at', 'leader', 'squad']);
    for (const w of WAYPOINTS) expect(Object.keys(waypoint(w.id))).not.toContain('foes');
  });
});

describe('the squad', () => {
  it('swaps squads at camp, standing at camp', () => {
    const s = withSquad(walkTo(newOverworld(['hunter']), 'garden'), ['hunter', 'brewer'], 'brewer');
    expect(s.leader).toBe('brewer');
    expect(s.at).toBe('camp');
    expect(s.squad).toHaveLength(2);
  });

  it('carries gear from camp, with armor raising full health', () => {
    const s = withHeroes(newOverworld(['hunter']), [{ kind: 'hunter', gear: { hpBonus: 2 } }], 'hunter');
    expect(s.squad[0].maxHp).toBe(UNIT_KINDS.hunter.hp + 2);
    expect(s.squad[0].hp).toBe(s.squad[0].maxHp);
  });

  it('lets a hero join once, and a fallen leader hands over to the next in line', () => {
    let s = withMember(newOverworld(['hunter']), 'brewer');
    expect(withMember(s, 'brewer')).toBe(s);
    expect(s.squad.map((m) => m.kind)).toEqual(['hunter', 'brewer']);
    s = withoutFallen(s, ['hunter']);
    expect(s.leader).toBe('brewer');
    expect(s.squad.map((m) => m.kind)).toEqual(['brewer']);
  });
});

describe('the Mossback hill', () => {
  it('cannot be entered until the Brewer has joined, unless the squad has been inside', () => {
    expect(canEnterHill(newOverworld(['hunter']))).toBe(false);
    expect(canEnterHill(newOverworld(['hunter', 'brewer']))).toBe(true);
    expect(canEnterHill(newOverworld(['hunter']), true)).toBe(true);
  });
});
