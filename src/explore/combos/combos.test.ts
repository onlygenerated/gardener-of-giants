import { describe, expect, it } from 'vitest';
import * as band from './band';
import * as camp from './camp';
import * as weapon from './weapon';

describe('camp finds', () => {
  const at = (cells: Record<string, [camp.FindId, number]>) => Object.fromEntries(Object.entries(cells).map(([k, [id, y]], i) => [k, { uid: i, id, y }]));
  it('doubles a larva only when another find sparks it', () => {
    expect(camp.dawn(at({ '0,-1': ['larva', 5] })).total).toBe(5);
    // Fire sparks both, then the puffcap sparks the larva: 1 + 5 + 10.
    expect(camp.dawn(at({ '0,-1': ['puff', 1], '1,-1': ['larva', 5] })).total).toBe(16);
  });
  it('stops counting a yield at 500 in chapter two', () => {
    expect(camp.dawn(at({ '0,-1': ['larva', 90000] }), true).total).toBe(500);
  });
  it('gives the giant what pale silk adds in chapter two', () => {
    const d = camp.dawn(at({ '0,-1': ['spool', 2] }), true);
    expect([d.total, d.healed]).toEqual([0, 2]);
  });
});

describe('weapon parts', () => {
  const base = weapon.newArms(1);
  const foe = (uid: number, cell: string, hp: number, hide = 0): weapon.Foe => ({ uid, cell, hp, max: hp, name: 'x', kind: 'boar', poison: 0, hide, hit: 1 });
  it('doubles the next part, and echoes the one before', () => {
    expect(weapon.strike({ ...base, slots: ['amber', 'point', 'echoShell'], foes: [foe(1, '0,0', 100)] }, 1).total).toBe(15);
  });
  it('goes off again for each kill', () => {
    const s = weapon.strike({ ...base, slots: ['point', 'spring'], foes: [foe(1, '0,0', 5), foe(2, '1,0', 5), foe(3, '2,0', 50)] }, 1);
    expect(s.foes.map((f) => f.hp)).toEqual([45]);
  });
  it('takes hide off every hit', () => {
    expect(weapon.strike({ ...base, slots: ['loose', 'point'], foes: [foe(1, '0,0', 100, 4)] }, 1).total).toBe(1);
  });
  it('ends an endless weapon', () => {
    const s = weapon.strike({ ...base, slots: ['spring', 'spring', 'spring', 'point'], foes: camp.CELLS.map((c, i) => foe(i, c, 1)) }, 0);
    expect(s.foes).toEqual([]);
  });
});

describe('standing together', () => {
  const run = band.newBand(1);
  const put = (cells: string[], chapter: 1 | 2 = 1) => ({ ...run, chapter, people: run.people.map((p, i) => ({ ...p, cell: cells[i]! })) });
  it('multiplies neighbors, triangles and friends', () => {
    const r = put(['2,2', '2,3', '3,2', '0,0']);
    expect(band.worth(r, r.people[0]!).times).toBe(4);
    expect(band.worth({ ...r, time: { 'hunter|mason': 3 } }, r.people[0]!).times).toBe(8);
  });
  it('makes friends cost 2 moves to leave in chapter two', () => {
    const r = { ...put(['2,2', '2,3', '4,0', '0,0'], 2), time: { 'hunter|mason': 3 } };
    expect(band.costOf(r, r.people[0]!, '2,1')).toBe(2);
    expect(band.costOf({ ...r, chapter: 1 }, r.people[0]!, '2,1')).toBe(1);
  });
  it('never starts two on one hex', () => {
    for (const wild of [true, false]) {
      let r = band.readyBand(3, wild);
      for (const id of ['fisher', 'potter', 'weaver', 'drover', 'mapmaker'] as band.WhoId[]) if (!r.people.some((p) => p.id === id)) r = band.join(r, id);
      expect(new Set([...r.people, ...r.foes].map((x) => x.cell)).size).toBe(r.people.length + r.foes.length);
    }
  });
});

describe('carriers', () => {
  const run = weapon.newArms(1);
  const foes: weapon.Foe[] = [{ uid: 1, cell: '0,0', hp: 100, max: 100, name: 'x', kind: 'boar', poison: 0, hide: 0, hit: 1 }];
  const time = { 'hunter|mason': 2 };
  it('makes parts count more between friends', () => {
    expect(weapon.strike({ ...run, foes, slots: ['point'], time }, 1).total).toBe(8);
  });
  it('silences a grabbed carrier and the friends beside them, who cannot be parted', () => {
    let r: weapon.ArmsRun = { ...run, chapter: 2, offer: null, foes, slots: ['point', 'point', 'point', 'point'], time, strikes: 1 };
    while (weapon.grabbed(r) !== 0) r = { ...r, seed: r.seed + 1 };
    expect(weapon.silent(r)).toEqual([0, 1]);
    expect(weapon.strike(r, 1).total).toBe(10);
    expect(weapon.canSwap(r, 1, 3)).toBe(false);
    expect(weapon.canSwap(r, 2, 3)).toBe(true);
  });
});
