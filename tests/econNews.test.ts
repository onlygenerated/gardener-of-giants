import { describe, expect, it } from 'vitest';
import { needsOf } from '../src/econ/advisor';
import { RES, type ResId } from '../src/econ/data';
import { hidesMore, withDepth } from '../src/econ/depths';
import { clearNow, findLayer, newEcon, note, overrun, rest, type Econ } from '../src/econ/economy';
import { EVENTS, rankOf, type EventKind } from '../src/econ/events';
import { nextNews, resultLines, tellNews, waitDays } from '../src/econ/news';
import { worldOf } from '../src/econ/world';
import { decodeGame, encodeGame } from '../src/save/game';
import { FIRST_ORDERS } from '../src/econ/squad';
import { at } from './econAt';

// Every event has one place where it is told, and what waits is told one at a time, the most serious first.

const KINDS = Object.keys(EVENTS) as EventKind[];
/** The rules' own source, by file. */
const SOURCE = import.meta.glob<string>('../src/econ/*.ts', { query: '?raw', import: 'default', eager: true });
const full = (n: number) => Object.fromEntries(RES.map((r) => [r.id, n])) as Record<ResId, number>;

/** What the second argument of each note() call in the rules can be. */
function written(): { where: string; kinds: string[] }[] {
  return Object.entries(SOURCE).flatMap(([f, raw]) => {
    const text = raw.replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
    return [...text.matchAll(/\bnote\(/g)].map((m) => {
      const args = [''];
      let deep = 0;
      for (let i = m.index + m[0].length; args.length < 3 && deep >= 0; i++) {
        const c = text[i];
        if ('([{'.includes(c)) deep++;
        if (')]}'.includes(c)) deep--;
        if (c === ',' && !deep) args.push('');
        else args[args.length - 1] += c;
      }
      return { where: `${f}: ${args.join(',').slice(0, 80)}`, kinds: [...(args[1] ?? '').matchAll(/'(\w+)'/g)].map((k) => k[1]) };
    });
  });
}

describe('events', () => {
  it('every line written to the log has a set place, and every kind is used', () => {
    const calls = written();
    expect(calls.length).toBeGreaterThan(20);
    for (const { where, kinds } of calls) {
      expect(kinds.length, where).toBeGreaterThan(0);
      for (const k of kinds) expect(['stop', 'banner', 'result', 'journal'], `${where} has no place for "${k}" in src/econ/events.ts`).toContain(EVENTS[k as EventKind]);
    }
    expect(new Set(calls.flatMap((c) => c.kinds))).toEqual(new Set(KINDS));
  });

  it('nothing writes to the log but note()', () => {
    const lines = Object.values(SOURCE).flatMap((raw) => raw.split('\n').filter((l) => /\blog: \[[^\]]|\.log\.push/.test(l)));
    expect(lines).toHaveLength(1);
  });

  it('what stops the game is more serious than any banner', () => {
    const ranks = (where: string) => KINDS.filter((k) => EVENTS[k] === where).map(rankOf);
    expect(Math.max(...ranks('stop'))).toBeLessThan(Math.min(...ranks('banner')));
  });
});

describe('news', () => {
  const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((n) => worldOf(n).places.some((p) => p.spot === 'quarry' && hidesMore(newEcon(n), p)))!;
  const quarry = worldOf(seed).places.find((p) => p.spot === 'quarry' && hidesMore(newEcon(seed), p))!;
  const held = (): Econ => ({ ...newEcon(seed), stores: full(20), holdings: { [quarry.id]: { worked: {} } } });
  const told = (s: Econ) => {
    const out: string[] = [];
    for (let n = nextNews(s); n; n = nextNews(s)) {
      out.push(n.title);
      s = tellNews(s, n);
    }
    return out;
  };

  it('comes one at a time, the most serious first, and once for the same thing', () => {
    let s = held();
    s = note(s, 'made', 'Ana made a salve.');
    s = note({ ...s, tools: 0 }, 'worn', 'The tools are worn.');
    s = note(s, 'built', 'Built: Guest hut.');
    s = overrun(note(s, 'made', 'Ana made a salve.'), quarry);
    expect(told(s)).toEqual(['Quarry overrun', 'The tools are worn', 'Ana made a salve (2x)']);
    expect(nextNews(s)!.lines).toEqual(['The squad has to clear it again.']);
    // All of it stays in the Journal.
    expect(s.log).toHaveLength(5);
  });

  it('leaves out what was settled before it could be told', () => {
    const found = findLayer(held(), quarry);
    expect(told(found)).toEqual([expect.stringMatching(/ found$/)]);
    expect(told(withDepth(found, quarry, { waiting: false }))).toEqual([]);
    const hungry = note({ ...held(), stores: { ...full(20), food: 0 }, hungry: 1 }, 'hungry', 'The food ran out.');
    expect(told(hungry)).toEqual(['The food ran out']);
    expect(needsOf(hungry)[0].id).toBe('hungry');
    expect(told({ ...hungry, stores: full(20) })).toEqual([]);
  });

  it('a wait stops for a stop card, and goes on to the same end', () => {
    const near = withDepth(held(), quarry, { infested: 0.9999 });
    const first = waitDays(near, 3);
    expect([nextNews(first.s)!.kind, first.left]).toEqual(['overrun', 2]);
    const second = waitDays(tellNews(first.s, nextNews(first.s)!), first.left);
    const straight = rest(near, 3);
    expect(second.left).toBe(0);
    expect([second.s.turn, second.s.stores, second.s.log]).toEqual([straight.turn, straight.stores, straight.log]);
  });

  it('a giant has a stop card, and any other place only its result card', () => {
    const giant = worldOf(seed).places.find((p) => p.corpse !== undefined)!;
    const won = clearNow(at(seed, giant));
    expect([nextNews(won)!.kind, nextNews(won)!.lines[0]]).toEqual(['giant', expect.stringMatching(/^It was a /)]);
    expect(told(clearNow(at(seed, quarry)))).toEqual([]);
  });

  it('a result card only says who the visit cost', () => {
    let s = newEcon(seed);
    for (const k of KINDS) s = note(s, k, k);
    expect(resultLines(s, 0, false)).toEqual(['lost', 'fell']);
    expect(resultLines(s, 0, true)).toEqual(['lost']);
    expect(KINDS.filter((k) => EVENTS[k] === 'result')).toEqual(expect.arrayContaining(['lost', 'fell']));
  });

  it('what was not told yet is saved, and an older save has nothing waiting', () => {
    const s = overrun(held(), quarry);
    const back = decodeGame(encodeGame({ s, orders: FIRST_ORDERS, told: [] }))!.s;
    expect(nextNews(back)!.title).toBe('Quarry overrun');
    const { unread: _, ...old } = { ...s, log: s.log.map(({ day, text }) => ({ day, text })) };
    expect(nextNews(decodeGame(encodeGame({ s: old as Econ, orders: FIRST_ORDERS, told: [] }))!.s)).toBeNull();
  });

  it('a long game never leaves an event without a place', () => {
    let s: Econ = { ...held(), stores: full(3) };
    for (let i = 0; i < 40; i++) s = rest(s, 1);
    expect(s.log.length).toBeGreaterThan(5);
    for (const e of s.log) expect(EVENTS[e.kind!], e.text).toBeDefined();
  });
});
