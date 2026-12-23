import { chamberById, visibleFinds, walkable } from '../src/corpse/corpse';
import { autoLeaderChoice, inFight, leaderTurn, playTurn, stepInside } from '../src/corpse/dungeon';
import type { Corpse } from '../src/corpse/mossback';
import type { Econ } from '../src/econ/economy';
import { goOn, roomsToWin } from '../src/econ/inside';
import { hexDistance, hexEquals, hexKey, neighbors, type Hex } from '../src/hex/hex';

// A scripted squad for the economy sandbox that knows the way: it walks to the rooms that have to be won, fights what
// hunts it, and walks out again. On the way it picks up nothing, what it sees, or everything. Not a test file itself.

/** The shortest way over open ground, fog ignored. */
export function wayTo(from: Hex, to: Hex, map: Corpse): Hex[] {
  const back = new Map<string, Hex | null>([[hexKey(from), null]]);
  const queue = [from];
  for (const h of queue) {
    if (hexEquals(h, to)) break;
    for (const n of neighbors(h)) if (!back.has(hexKey(n)) && walkable(n, map)) (back.set(hexKey(n), h), queue.push(n));
  }
  const path: Hex[] = [];
  for (let h: Hex | null | undefined = to; h && !hexEquals(h, from); h = back.get(hexKey(h))) path.unshift(h);
  return path;
}

/** One turn as a plain player takes it: fights what hunts the squad, else walks on toward `to`. */
export function playOn(s: Econ, to: Hex, map: Corpse): Econ {
  const i = s.inside!.now;
  if (inFight(i.corpse)) return goOn(s, playTurn(i, leaderTurn(i, map) ? autoLeaderChoice(i, map) : undefined, map).inside);
  const path = wayTo(i.corpse.at, to, map);
  const taken = i.corpse.dungeon!.units.some((u) => u.alive && u.side === 'foe' && path[0] && hexEquals(u.hex, path[0]));
  if (!path.length || taken) return goOn(s, playTurn(i, leaderTurn(i, map) ? { type: 'wait' } : undefined, map).inside);
  return goOn(s, stepInside(i, path[0], map).inside);
}

/** straight: only what lies on its way. normal: also what it sees within DETOUR steps. all: every room and every find. */
export type Pick = 'straight' | 'normal' | 'all';
/** Steps a plain player goes out of the way for something in sight. */
const DETOUR = 12;

/** The nearest thing worth going for now, or null. */
function wanted(s: Econ, map: Corpse, how: Pick): Hex | null {
  const { corpse } = s.inside!.now;
  if (how === 'straight' || inFight(corpse)) return null;
  const ways = visibleFinds(corpse, map).map((f) => ({ hex: f.hex, d: wayTo(corpse.at, f.hex, map).length }));
  return ways.filter((x) => x.d > 0 && x.d <= DETOUR).sort((a, b) => a.d - b.d)[0]?.hex ?? null;
}

/** Through the rooms that have to be won, and out again. */
export function throughIt(s: Econ, map: Corpse, how: Pick = 'straight'): Econ {
  // The rooms to win come first: a giant's neck only opens once its heart is won.
  const rooms = roomsToWin(s);
  if (how === 'all') rooms.push(...map.chambers.filter((ch) => ch.fight && !rooms.includes(ch.id)).map((ch) => ch.id));
  for (const room of rooms) {
    for (let n = 0; n < 1500 && s.inside && !s.inside.now.corpse.cleared.includes(room); n++) {
      const { at: here, dungeon } = s.inside.now.corpse;
      const left = dungeon!.units.filter((u) => u.alive && u.id.startsWith(`${room}:`)).sort((a, b) => hexDistance(a.hex, here) - hexDistance(b.hex, here));
      s = playOn(s, wanted(s, map, how) ?? left[0]?.hex ?? chamberById(room, map)!.at!, map);
    }
  }
  if (how === 'all') {
    const next = () => map.finds.filter((f) => !s.inside!.now.corpse.taken.includes(f.id)).map((f) => ({ hex: f.hex, d: wayTo(s.inside!.now.corpse.at, f.hex, map).length })).sort((a, b) => a.d - b.d)[0];
    for (let n = 0; n < 1500 && s.inside && next(); n++) s = playOn(s, next().hex, map);
  }
  for (let n = 0; n < 900 && s.inside && !hexEquals(s.inside.now.corpse.at, map.mouth); n++) s = playOn(s, wanted(s, map, how) ?? map.mouth, map);
  return s;
}
