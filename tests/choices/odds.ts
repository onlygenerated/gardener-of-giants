import type { Amounts, ResId } from '../../src/econ/data';
import { layerKey, layerToClear } from '../../src/econ/depths';
import { bank, elapse, healthNow, healthOf, leftAt, nameOf, note, placeHere, practise, settle, squadOf, win, type Econ } from '../../src/econ/economy';
import type { Attribute } from '../../src/econ/people';
import { worldOf } from '../../src/econ/world';
import { leavePerson } from '../../src/explore/run/rules';
import { createRng } from '../../src/rng';
import { turnsIn } from '../econBot';
import fought from './odds.json';
import { memoryOf, standing, triesAt, type Visit } from './visit';

// What a visit to a place comes to, without fighting it: one of the visits that were really fought (odds.json) by a squad
// that stood about the same. Everything about that visit counts together: whether it was won, who lost how much health, who
// fell, how long it took and what was carried out. Drawn from the map's seed, so a run goes the same way every time.

const VISITS = fought as Visit[];
/** Visits like this one to draw from: this many, and any more that are just as like it. */
const LIKE = 40;
/** How far apart two squads at an entrance are, in points of strength. */
const APART = { size: 3, fit: 3, again: 0.5 };

type Standing = ReturnType<typeof standing>;
const apart = (a: Standing, b: Visit) => Math.abs(a.over - b.over) + APART.size * Math.abs(a.size - b.size) + APART.fit * Math.abs(a.fit - b.fit) + (a.again === b.again ? 0 : APART.again);

/** The fought visits most like this one. */
export function visitsLike(now: Standing, visits = VISITS): Visit[] {
  const all = visits.filter((v) => v.kind === now.kind).map((v) => ({ v, d: apart(now, v) })).sort((a, b) => a.d - b.d);
  const last = all[Math.min(LIKE, all.length) - 1].d;
  return all.filter((x) => x.d <= last + 1e-9).map((x) => x.v);
}

const USED: Record<string, Attribute> = { s: 'strength', a: 'agility', k: 'knack', w: 'wits' };

/** Goes into the place the squad stands at and comes out again, or does not. */
export function drawHere(s: Econ): Econ {
  const p = placeHere(s)!;
  const like = visitsLike(standing(s, p));
  const rng = createRng(s.seed * 7919 + p.id * 104729 + triesAt(s, p) * 31 + memoryOf(s).luck * 15485863 + 1);
  rng();
  const v = like[Math.floor(rng() * like.length)];
  const squad = squadOf(s);
  const layer = layerToClear(s, p);
  const wounds = { ...s.wounds };
  s = elapse(s, Math.max(1, Math.round(turnsIn(s, p) * v.time)));
  // A squad of another size: each takes what someone in that one took.
  squad.forEach((x, i) => {
    const lost = v.lost[i % v.lost.length];
    for (const u of v.used[i % v.used.length]) s = practise(s, x.id, USED[u]);
    if (lost < 0) s = note(leavePerson(s, x.id), 'fell', `${x.name} fell.`, { who: x.id });
    else wounds[x.id] = Math.min(healthOf(s, x) - 1, healthOf(s, x) - healthNow(s, x) + Math.round(lost * healthOf(s, x)));
  });
  for (const x of squad) if (!s.people.some((y) => y.id === x.id)) delete wounds[x.id];
  if (!squadOf(s).length) return nobodyBack(s);
  // Parts of a unit are kept for the next place, so that the shares hold.
  const owed = { ...s.owed };
  const got: Amounts = {};
  const left: Amounts = {};
  for (const [r, n] of Object.entries(leftAt(s, p)) as [ResId, number][]) {
    const due = (owed[`carry:${r}`] ?? 0) + n * v.carried;
    got[r] = Math.min(n, Math.floor(due + 1e-6));
    owed[`carry:${r}`] = due - got[r]!;
    if (n > got[r]!) left[r] = n - got[r]!;
  }
  s = settle({ ...bank(s, got), wounds, owed, left: { ...s.left, [layerKey(p, layer)]: left } });
  return v.won ? win(s, p, layer) : note(s, 'walkedOut', `The squad walked out of ${nameOf(s, p)}.`);
}

/** Everyone who went in fell. Someone at camp goes on, as in the game. */
function nobodyBack(s: Econ): Econ {
  const { camp } = worldOf(s.seed);
  const next = s.people.find((x) => x.first) ?? s.people[0];
  return { ...note(s, 'lost', 'Nobody came back.'), at: camp, prev: camp, people: s.people.map((x) => (x === next ? { ...x, job: 'trip' as const } : x)), lead: next?.id ?? '', outing: { turns: 0, did: {} } };
}

/** The odds in words, by kind of place, by people, and by how the squad's strength stands to the danger. */
export function oddsBy(visits = VISITS): string[] {
  const line = (name: string, all: Visit[]) => {
    if (!all.length) return [];
    const share = (ok: (v: Visit) => boolean) => `${Math.round((all.filter(ok).length / all.length) * 100)}%`;
    const lived = all.flatMap((v) => v.lost.filter((x) => x >= 0));
    const hurt = lived.reduce((n, x) => n + x, 0) / Math.max(1, lived.length);
    return [`  ${name.padEnd(34)} ${String(all.length).padStart(5)} visits: failed ${share((v) => !v.won)}, someone fell ${share((v) => v.lost.includes(-1))}, nobody came back ${share((v) => v.lost.every((x) => x < 0))}, health lost ${Math.round(hurt * 100)}%`];
  };
  const NAMES: [Visit['kind'], string][] = [['near', 'easy places by camp'], ['harder', 'harder places by camp'], ['wild', 'wild places'], ['levels', 'mines and trees with levels'], ['giant', 'giants']];
  const OVER: [string, (n: number) => boolean][] = [['under the danger', (n) => n < 0], ['0 to 1 over', (n) => n >= 0 && n < 1], ['1 to 2 over', (n) => n >= 1 && n < 2], ['2 to 4 over', (n) => n >= 2 && n < 4], ['4 or more over', (n) => n >= 4]];
  return [
    ...line('all', visits),
    ...NAMES.flatMap(([kind, name]) => {
      const all = visits.filter((v) => v.kind === kind);
      return [...line(name, all), ...[1, 2, 3].flatMap((n) => line(`  with ${n}`, all.filter((v) => v.size === n))), ...OVER.flatMap(([say, ok]) => line(`  strength ${say}`, all.filter((v) => ok(v.over)))), ...line('  whole squad, 90% health or more', all.filter((v) => v.fit >= 0.9)), ...line('  hurt, under 90%', all.filter((v) => v.fit < 0.9))];
    }),
  ];
}
