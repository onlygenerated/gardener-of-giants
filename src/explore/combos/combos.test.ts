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

describe('finds and parts that change the game', () => {
  const find = (id: camp.FindId, y: number, uid = 1) => ({ uid, id, y });
  it('doubles a hermit only when nothing is beside it', () => {
    expect(camp.dawn({ '0,-1': find('hermit', 3) }).total).toBe(6);
    expect(camp.dawn({ '0,-1': find('hermit', 3), '1,-1': find('comb', 0, 2) }).total).toBe(3);
  });
  it('feeds the rot heap 3x what you throw out', () => {
    const run = { ...camp.newCamp(1), cells: { '0,-1': find('heap', 3), '0,1': find('grubs', 10, 2) } };
    expect(camp.drop(run, '0,1').cells).toEqual({ '0,-1': find('heap', 33) });
  });
  it('never offers what a world does not have', () => {
    for (let seed = 1; seed < 40; seed++) {
      expect(camp.newCamp(seed).offer!.some((id) => camp.missing(seed).includes(id))).toBe(false);
      expect(weapon.newArms(seed).offer!.some((id) => weapon.missing(seed).includes(id))).toBe(false);
    }
  });
  it('counts empty slots for a light shaft, and quiets a numbed creature', () => {
    const foes: weapon.Foe[] = [{ uid: 1, cell: '0,0', hp: 100, max: 100, name: 'x', kind: 'boar', poison: 0, hide: 0, hit: 3 }];
    const run = { ...weapon.newArms(1), foes, slots: ['light', 'numb', 'point', null, null] as weapon.ArmsRun['slots'] };
    const s = weapon.strike(run, 1);
    expect(s.total).toBe(11);
    expect(weapon.incoming(run, s.foes)).toBe(0);
  });
  it('counts a row with the carver, and people alone with the forager', () => {
    const run = band.newBand(1);
    const who = (id: band.WhoId, cell: string): band.Person => ({ id, cell, hp: 9, more: 0 });
    const row = { ...run, people: [who('carver', '2,1'), who('hunter', '2,2'), who('brewer', '2,3'), who('forager', '0,0')] };
    expect(band.worth(row, row.people[1]!).times).toBe(8);
    expect(band.worth(row, row.people[3]!).times).toBe(5);
  });
});

describe('what asks for a plan', () => {
  it('leaves poison off a clean creature', () => {
    const foes: weapon.Foe[] = [{ uid: 1, cell: '0,0', hp: 100, max: 100, name: 'x', kind: 'puffcap', poison: 0, hide: 0, hit: 1, clean: true }];
    expect(weapon.strike({ ...weapon.newArms(1), foes, slots: ['spore'] }, 1).total).toBe(0);
  });
  it('leaves four people out of each world, never the first four', () => {
    for (let seed = 1; seed < 40; seed++) {
      const gone = band.missing(seed);
      expect(new Set(gone).size).toBe(4);
      expect(gone.some((id) => band.newBand(seed).people.some((p) => p.id === id))).toBe(false);
    }
  });
});
