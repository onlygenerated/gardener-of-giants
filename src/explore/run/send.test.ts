import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { needsOf } from '../../econ/advisor';
import { FIRST_ORDERS } from '../../econ/squad';
import { worldOf } from '../../econ/world';
import { follow, newRun, openRun, type RunEcon } from './giant';
import { PlaceCard } from './Places';
import { movePerson, rest, squadOf } from './rules';
import { asksAtEntrance, dressed, gearDue, markGeared, warningsOf } from './send';
import { read, write } from './store';

const [a, b, c] = ['first', 'second', 'third'];
const give = (s: RunEcon, id: string, job: Parameters<typeof movePerson>[2]) => follow(movePerson(s, id, job));

describe('the jobs at the start', () => {
  it('start with nobody in one, on the same land sized up the same way', () => {
    const s = openRun(3);
    expect(s.people.map((x) => x.job)).toEqual(['free', 'free', 'free']);
    expect(s.jobless).toEqual([a, b, c]);
    expect(needsOf(s)[0]).toMatchObject({ id: 'jobs', title: '3 people need a job' });
    expect([s.explored, s.read]).toEqual([newRun(3).explored, newRun(3).read]);
    // Days can pass with nobody in the squad.
    expect(() => follow(rest(s, 3))).not.toThrow();
  });
  it('stay on the list until all three have one', () => {
    let s = give(openRun(3), a, 'trip');
    expect(s.jobless).toEqual([b, c]);
    s = give(s, b, 'crafter');
    expect(needsOf(s)[0]).toMatchObject({ id: 'jobs', title: '1 person needs a job' });
    s = give(s, c, 'trader');
    expect(s.jobless).toEqual([]);
    expect(needsOf(s).map((n) => n.id)).not.toContain('jobs');
  });
});

describe('what someone carries and wears', () => {
  it('is asked the first time they join the squad, and not again', () => {
    let s = give(openRun(3), a, 'trip');
    expect(gearDue(s)?.id).toBe(a);
    s = markGeared(s, a);
    expect(gearDue(s)).toBeUndefined();
    s = give(s, b, 'trip');
    expect(gearDue(s)?.id).toBe(b);
    s = markGeared(s, b);
    s = give(give(s, b, 'free'), b, 'trip');
    expect(gearDue(s)).toBeUndefined();
  });
  it('comes with armor already picked, from what is to spare', () => {
    const s = give(give(openRun(3), a, 'trip'), b, 'trip');
    expect(dressed(s, a).armor[a]).toBe('paddedHide');
    expect(dressed(s, b).armor).toEqual({ [a]: 'paddedHide', [b]: 'barkPlate' });
  });
  it('is not asked of those already out in a run saved before', () => {
    const old = newRun(3);
    const back = read(write({ s: old, orders: FIRST_ORDERS, told: [] }))!.s;
    expect(gearDue(back)).toBeUndefined();
    expect(back.jobless).toBeUndefined();
    const fresh = read(write({ s: openRun(3), orders: FIRST_ORDERS, told: [] }))!.s;
    expect(fresh.jobless).toEqual([a, b, c]);
  });
});

describe('send', () => {
  const card = (s: RunEcon, id: number, way = true) =>
    renderToStaticMarkup(
      createElement(PlaceCard, {
        s, p: worldOf(s.seed).places[id], test: false, fromCamp: 3, way, orders: FIRST_ORDERS,
        onClose() {}, onGo() {}, onClear() {}, onChange() {}, onOrders() {}, onSend() {}, onOutpost() {}, onRest() {}, onPeople() {}, onDefend() {},
      }),
    );
  const sendButton = (html: string) => html.match(/<button[^>]*>Send<\/button>/)?.[0];
  const known = (s: RunEcon) => worldOf(s.seed).places.find((p) => p.corpse === undefined && s.read[p.id] === 3 && p.at !== s.at)!;

  it('is on the card of a place far off, with the squad, the bag and the orders', () => {
    const s = give(openRun(3), a, 'trip');
    const html = card(s, known(s).id);
    expect(sendButton(html)).not.toContain('disabled');
    for (const part of ['Squad', s.people[0].name, 'Bag', 'Fight', 'Take', 'Leave']) expect(html).toContain(part);
  });
  it('waits for someone to be in the squad, and for a way there', () => {
    const none = openRun(3);
    expect(sendButton(card(none, known(none).id))).toContain('disabled');
    const s = give(none, a, 'trip');
    expect(card(s, known(s).id, false)).toMatch(/disabled="">No way yet<\/button>/);
  });
  it('walks straight in where the size and danger are known, and asks where they are not', () => {
    const s = openRun(3);
    expect(asksAtEntrance(s, known(s))).toBe(false);
    const { places } = worldOf(s.seed);
    expect(asksAtEntrance(s, places.find((p) => p.corpse !== undefined)!)).toBe(true);
    expect(asksAtEntrance(s, places.find((p) => p.corpse === undefined && !s.read[p.id])!)).toBe(true);
  });
  it('warns of the hurt, the hungry and a free person, and of nothing else', () => {
    let s = give(give(give(openRun(3), a, 'trip'), b, 'crafter'), c, 'trader');
    expect(warningsOf(s)).toEqual([]);
    s = give(s, c, 'free');
    expect(warningsOf(s)).toEqual([`${s.people[2].name} is free and could go too.`]);
    s = { ...s, wounds: { [a]: 99 }, hungry: 1, stores: { ...s.stores, food: 0 }, tools: 0 };
    expect(warningsOf(s)).toHaveLength(3);
    expect(squadOf(s)).toHaveLength(1);
  });
});
