import { describe, expect, it } from 'vitest';
import { walkable } from '../src/corpse/corpse';
import type { Corpse } from '../src/corpse/mossback';
import { huntingIds, leaderTurn, playTurn } from '../src/corpse/dungeon';
import { newEcon, step, type Econ } from '../src/econ/economy';
import { HEART, enter, mapOf } from '../src/econ/inside';
import { FIRST_ORDERS, drive, sendIn } from '../src/econ/squad';
import { nearOf, worldOf } from '../src/econ/world';
import { angleBetween, castShot } from '../src/fight/sight';
import type { FightState, Unit } from '../src/fight/state';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';
import { at } from './econAt';
import { wayTo } from './econWalk';
import { START_PEOPLE } from './econCast';

const giant = worldOf(1).places.filter((p) => p.corpse !== undefined).sort((a, b) => a.danger - b.danger)[0];

/** A squad inside a giant with the orchid and its roots hunting it, each standing where `place` says. */
function atOrchid(place: (spot: (h: Hex) => boolean, map: Corpse, orchid: Hex) => { heroes: Hex[]; orchid?: Hex; roots?: Hex[] }) {
  const people = START_PEOPLE.map((x) => ({ ...x, job: 'trip' as const }));
  const s = sendIn(enter(at(1, giant, { people })), FIRST_ORDERS);
  const map = mapOf(s, giant);
  const { now } = s.inside!;
  const d = now.corpse.dungeon!;
  const orchid = d.units.find((u) => u.kind === 'orchid')!;
  const hunting = d.units.filter((u) => u.id.startsWith(`${HEART}:`)).map((u) => u.id);
  const room = map.chambers.find((c) => c.id === HEART)!.hexes;
  /** Open floor of the heart's room. */
  const spot = (h: Hex) => room.some((x) => hexEquals(x, h)) && walkable(h, map);
  const to = place(spot, map, orchid.hex);
  let hero = 0;
  let root = 0;
  const units = d.units.map((u) => {
    if (u.side === 'hero') return { ...u, hex: to.heroes[hero++] };
    if (u.kind === 'orchid') return { ...u, hex: to.orchid ?? u.hex };
    if (u.kind !== 'feedRoot' || !to.roots) return u;
    // Only the roots placed are left.
    const hex = to.roots[root++];
    return hex ? { ...u, hex } : { ...u, hp: 0, alive: false };
  });
  const corpse = { ...now.corpse, at: to.heroes[0], explored: map.board.layout.hexes.map((h) => hexKey(h)), dungeon: { ...d, units, hunting, awake: [HEART] } };
  const inside = { ...s.inside!, now: { ...now, corpse } };
  return { s: { ...s, inside } as Econ, map, orchid };
}

/** Every hex within `n` of one. */
const around = (o: Hex, n: number): Hex[] => (n ? [...new Map(around(o, n - 1).flatMap((h) => [h, ...neighbors(h)]).map((h) => [hexKey(h), h])).values()] : [o]);

describe('the orchid and its roots', () => {
  it('is gone round on the way out, not struck', () => {
    // The orchid stands on the straight way out, in the middle of open floor, so there is a way round it.
    const { s, map, orchid } = atOrchid((spot, map, o) => {
      const open = around(o, 4).filter(spot);
      const lead = open.find((h) => {
        const way = wayTo(h, map.mouth, map);
        return way.length > 2 && neighbors(way[0]).filter(spot).length === 6;
      })!;
      const on = wayTo(lead, map.mouth, map)[0];
      const others = neighbors(lead).filter((h) => spot(h) && !hexEquals(h, on));
      return { heroes: [lead, others[0], others[1]], orchid: on };
    });
    let now: Econ = { ...s, inside: { ...s.inside!, auto: { ...s.inside!.auto!, out: 'told' } } };
    for (let turn = 0; turn < 6; turn++) {
      const r = drive(now);
      expect(r.do).toBe('turn');
      if (r.do !== 'turn') return;
      expect((r.choice as { target?: string }).target).not.toBe(orchid.id);
      now = { ...r.s, inside: { ...r.s.inside!, now: playTurn(r.s.inside!.now, r.choice, map).inside } };
      while (!leaderTurn(now.inside!.now, map)) now = { ...now, inside: { ...now.inside!, now: playTurn(now.inside!.now, undefined, map).inside } };
    }
  });

  it.each([
    ['the whole squad', false],
    ['the companions, when the leader stands by', true],
  ])('has its roots shot first by %s', (_, standsBy) => {
    // The orchid stands nearer to all of them than any root does, and in no one's line to it.
    const { s, map, orchid } = atOrchid((spot, map, o) => {
      const inLine = (from: Hex, to: Hex) => {
        const s = { board: map.board, units: [{ side: 'foe', alive: true, hex: o }] } as unknown as FightState;
        return !!castShot(s, { side: 'hero', hex: from } as Unit, angleBetween(from, to), 9).hit;
      };
      const beside = around(o, 2).filter((h) => !hexEquals(h, o) && spot(h));
      const from = (r: Hex) => beside.filter((x) => hexDistance(x, r) > hexDistance(x, o) && hexDistance(x, r) <= 4 && !inLine(x, r)).slice(0, 3);
      const root = beside.find((r) => from(r).length === 3)!;
      const [heroes, roots] = [from(root), [root]];
      expect(root).toBeDefined();
      return { heroes, roots };
    });
    let now = s;
    let shots = 0;
    for (let turn = 0; turn < 60 && now.inside!.now.corpse.dungeon!.units.some((u) => u.kind === 'feedRoot' && u.alive); turn++) {
      const leads = leaderTurn(now.inside!.now, map);
      const r = leads && !standsBy ? drive(now) : null;
      if (r && r.do !== 'turn') break;
      const from = r ? r.s : now;
      const next = playTurn(from.inside!.now, r?.do === 'turn' ? r.choice : leads ? { type: 'wait' } : undefined, map).inside;
      const hp = (x: typeof next, id: string) => x.corpse.dungeon!.units.find((u) => u.id === id)!.hp;
      // A shot lands some turns after it is loosed, so the orchid is looked at after every turn.
      expect(hp(next, orchid.id), `turn ${turn}`).toBe(orchid.hp);
      if (next.corpse.dungeon!.units.some((u) => u.kind === 'feedRoot' && u.hp < hp(from.inside!.now, u.id))) shots++;
      expect(huntingIds(next.corpse.dungeon!)).toContain(orchid.id);
      now = { ...from, inside: { ...from.inside!, now: next } };
    }
    expect(shots).toBeGreaterThan(0);
  });
});

describe('a look from a hex', () => {
  it('sizes up only places on ground it saw', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const w = worldOf(seed);
      let s = newEcon(seed);
      for (let n = 0; n < 12; n++) {
        const before = s;
        const to = nearOf(s.at).filter((n) => n >= 0 && w.open[n] === 1 && s.explored[n]).find((n) => (s = step(before, n)) !== before);
        if (to === undefined) break;
        for (const p of w.places) if (s.read[p.id]) expect(s.explored[p.at], `seed ${seed}, place ${p.id}`).toBe(1);
      }
    }
  });
});
