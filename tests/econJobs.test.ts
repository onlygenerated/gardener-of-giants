import { describe, expect, it } from 'vitest';
import { ARMORS, armorById } from '../src/camp/items';
import { withTerrain } from '../src/board/board';
import { barTargets, playTurn } from '../src/corpse/dungeon';
import { shelvesOf } from '../src/econ/advisor';
import { ARTIFACTS, ECON, RES, type ResId } from '../src/econ/data';
import {
  armorEnough, buyArtifact, canBuyArtifact, canMakeGood, canTrade, craftPick, forage, giveJob, healthOf, homeField, income, offerOf, ordersOf, overrunIn, personOn, rangerSlows, rest, sellsOf, setArmor, setCraft, setOrder, spareArmor, trade,
  usedBy, wear, wearOf, newEcon, type Econ, type Visitor,
} from '../src/econ/economy';
import { canHone, enter, gearOf, goOn, hone, leave, mapOf } from '../src/econ/inside';
import { ARMOR } from '../src/econ/gear';
import { hidesMore, prizeOf } from '../src/econ/depths';
import { CAMP_JOB_USES, GOODS, goodDef, goodsOf, type Attribute, type CampJob, type Person } from '../src/econ/people';
import { nearOf, worldOf } from '../src/econ/world';
import { salveFor } from '../src/fight/plan';
import { shotDamage } from '../src/fight/resolve';
import { ACTIONS, type KindId } from '../src/fight/rules';
import { unitById, type FightState } from '../src/fight/state';
import { newArena } from '../src/fight/testFight';
import { startTurns, takeTurn } from '../src/fight/turns';
import type { Hex } from '../src/hex/hex';
import { START_PEOPLE, guest, withA } from './econCast';

// The four camp jobs of the economy sandbox: what each makes possible, and what is made at them in a fight.

const full = (n: number) => Object.fromEntries(RES.map((r) => [r.id, n])) as Record<ResId, number>;
const SEED = Array.from({ length: 50 }, (_, i) => i + 1).find((seed) => worldOf(seed).places.some((p) => p.spot === 'quarry' && !p.danger && hidesMore(newEcon(seed), p)))!;
const W = worldOf(SEED);
const mine = W.places.find((p) => p.spot === 'quarry' && !p.danger && hidesMore(newEcon(SEED), p))!;
/** A rich camp with someone of this much of what the job asks for at work, who learns nothing new for a long time. */
function camp(job: CampJob, n: number, over: Partial<Econ> = {}): Econ {
  const a: Attribute = CAMP_JOB_USES[job];
  const who: Person = { ...withA(guest('fisher', job), { [a]: n }), skills: [], training: { [a]: { gained: 90, days: 0 } } };
  return { ...newEcon(SEED), people: [...START_PEOPLE.slice(0, 2), who], stores: full(30), ...over };
}
const worker = (s: Econ) => s.people[2];
/** Days at camp, with the stores filled up again each day. */
function days(s: Econ, n: number, fill = 30): Econ {
  for (let i = 0; i < n; i++) s = rest({ ...s, stores: full(fill) }, 1);
  return s;
}

describe('the camp jobs', () => {
  it('are one for each attribute, held by one person each, and train it', () => {
    expect(Object.values(CAMP_JOB_USES).sort()).toEqual(['agility', 'knack', 'strength', 'wits']);
    for (const job of Object.keys(CAMP_JOB_USES) as CampJob[]) {
      const s = giveJob({ ...newEcon(SEED), people: START_PEOPLE }, 'third', job);
      expect(personOn(s, job)?.id).toBe('third');
      expect(usedBy(s, personOn(s, job)!)).toEqual([CAMP_JOB_USES[job]]);
      const other = giveJob({ ...s, people: [...s.people, guest('mason')] }, 'mason', job);
      expect([personOn(other, job)!.id, other.people[2].job]).toEqual(['mason', 'free']);
      expect(rest(s, 1).people[2].training?.[CAMP_JOB_USES[job]]?.days).toBe(1);
    }
  });
});

describe('the Crafter', () => {
  const specials = GOODS.filter((g) => g.knack);

  it('makes what the player picks, with enough Knack, in twice the time of a basic thing', () => {
    expect(specials.map((g) => [g.id, g.knack])).toEqual([['strongSalve', 4], ['bigBomb', 6], ['whetstone', 8]]);
    for (const g of specials) {
      const s = setCraft(camp('crafter', g.knack!), g.id);
      const time = 2 / (g.knack! * ECON.craftPerKnack);
      const made = days(s, Math.ceil(time));
      expect(made.goods[g.id], g.id).toBe(1);
      expect(days(s, Math.ceil(time) - 1).goods[g.id], g.id).toBe(0);
      expect(craftPick(setCraft(camp('crafter', g.knack! - 1), g.id), camp('crafter', g.knack! - 1).people[2])).toBeNull();
      // Nobody makes these by hand.
      expect(canMakeGood(s, g.id)).toBe(false);
    }
    expect(canMakeGood(camp('crafter', 2), 'salve')).toBe(true);
  });

  it('pays when the thing is done, waits while camp is short, and stops at a few', () => {
    const s = setCraft(camp('crafter', 8), 'strongSalve');
    const made = rest(s, 1);
    expect([made.stores.moss, made.stores.silk]).toEqual([27, 29]);
    const short = rest({ ...s, crafting: 1, stores: { ...full(30), silk: 0 } }, 2);
    expect([short.goods.strongSalve, short.crafting, short.stores.moss]).toEqual([0, 1, 30]);
    expect(days(s, 12).goods).toEqual(goodsOf({ strongSalve: ECON.goodsKept }));
  });
});

describe('the Armorer', () => {
  it('makes any of the three with enough Strength, four days apiece at 6, and one for everyone', () => {
    expect(ARMOR.map((a) => [a.id, a.strength])).toEqual([['paddedHide', 4], ['barkPlate', 6], ['boneMail', 8]]);
    const s = setArmor(camp('armorer', 6), 'barkPlate');
    expect([days(s, 3).armors.barkPlate, days(s, 4).armors.barkPlate]).toEqual([1, 2]);
    const paid = [0.8, 0].map((n) => rest({ ...s, armoring: n }, 1).stores);
    expect([paid[1].wood - paid[0].wood, paid[1].resin - paid[0].resin]).toEqual([5, 2]);
    expect(days(setArmor(camp('armorer', 6), 'boneMail'), 8).armors.boneMail ?? 0).toBe(0);
    const many = days(s, 30);
    expect([many.armors.barkPlate, armorEnough(many, 'barkPlate')]).toEqual([3, true]);
  });

  it('keeps the tools whole for nothing', () => {
    const s = camp('armorer', 2, { tools: 40 });
    expect(wearOf(s)).toBe(0);
    const later = rest(s, 1);
    expect([later.tools, later.stores.wood, later.stores.stone]).toEqual([100, 30, 30]);
  });

  it('lets several wear the same, and only the last one has to be shared', () => {
    const s = camp('armorer', 8, { armor: {}, armors: { boneMail: 2 } });
    const [a, b, c] = s.people.map((x) => x.id);
    const two = wear(wear(s, a, 'boneMail'), b, 'boneMail');
    expect([two.armor, spareArmor(two, 'boneMail')]).toEqual([{ [a]: 'boneMail', [b]: 'boneMail' }, 0]);
    const third = wear(two, c, 'boneMail');
    expect(Object.keys(third.armor)).toHaveLength(2);
    expect(third.armor[c]).toBe('boneMail');
    expect(wear(s, a, 'paddedHide')).toBe(s);
  });

  it('makes armor that counts in a fight, and bone mail is not in the campaign', () => {
    const s = camp('armorer', 8, { armor: {}, armors: { paddedHide: 1, barkPlate: 1, boneMail: 1 } });
    const who = s.people[0];
    const [plain, ...worn] = [null, 'paddedHide', 'barkPlate', 'boneMail'].map((a) => {
      const n = wear(s, who.id, a);
      return [healthOf(n, who), gearOf(n, who).armor!];
    });
    expect(worn.map(([hp, armor]) => [hp - plain[0], armor - plain[1]])).toEqual([[2, 0], [-2, 1], [0, 1]]);
    expect(ARMORS.map((a) => a.id)).toEqual(['paddedHide', 'barkPlate']);
    expect(armorById('boneMail').name).toBe('Bone mail');
  });
});

describe('the Ranger', () => {
  it('slows an infestation: with Agility 8 an unguarded mine lasts 18 days in place of 10', () => {
    const held = (job: 'ranger' | 'trader', n = 8) => camp(job, n, { holdings: { [mine.id]: { worked: {} } } });
    expect(overrunIn(held('trader'), mine)).toBe(ECON.depth.overrunDays);
    expect(overrunIn(held('ranger'), mine)).toBe(18);
    const s = held('ranger');
    expect(days(s, 17).holdings[mine.id]).toBeDefined();
    expect(days(s, 18).holdings[mine.id]).toBeUndefined();
    expect(rangerSlows(held('ranger', 10))).toBeLessThan(1);
    expect(rangerSlows({ ...s, hungry: 1, stores: full(0) })).toBe(0);
  });

  it('brings a little of whichever of food and fiber camp has less of', () => {
    const s = camp('ranger', 8, { stores: { ...full(5), food: 20 } });
    expect(forage(s)).toEqual({ id: 'fiber', amount: 1 });
    expect(rest(s, 1).stores.fiber).toBe(6);
    expect(income(s)).toEqual({ fiber: 1 });
    expect(shelvesOf(s).find((x) => x.id === 'fiber')!.sources).toEqual([expect.objectContaining({ name: 'Ranger', place: null, amount: 1 })]);
    expect(forage({ ...s, stores: { ...full(5), fiber: 9, food: 3 } })!.id).toBe('food');
    // Parts of a unit add up, and a full store takes nothing.
    const slow = camp('ranger', 4, { stores: { ...full(5), food: 30 } });
    expect([rest(slow, 1).stores.fiber, rest(slow, 2).stores.fiber]).toEqual([5, 6]);
  });
});

describe('the Trader', () => {
  const visit = (wits: number, over: Partial<Visitor> = {}, more: Partial<Econ> = {}) =>
    camp('trader', wits, { visitor: { id: 'ropeSeller', leaves: 9, want: 'wood', give: 'fiber', done: 0, ...over }, ...more });

  it('orders something for the next visitor to bring, from Wits 4', () => {
    expect(ordersOf(camp('trader', 3))).toEqual([]);
    expect(ordersOf(camp('trader', 4))).not.toContain('iron');
    expect(ordersOf(camp('trader', 8))).toEqual(expect.arrayContaining(['iron', 'silk']));
    for (const order of ordersOf(camp('trader', 8))) {
      const s = rest(setOrder(camp('trader', 8), order), ECON.visitEveryTrader);
      expect([s.visitor!.give, s.order]).toEqual([order, null]);
      expect(s.visitor!.want).not.toBe(order);
    }
    const none = camp('trader', 3);
    expect(setOrder(none, 'moss')).toBe(none);
  });

  it('is sold iron and silk by every visitor from Wits 8', () => {
    expect(sellsOf(visit(7), visit(7).visitor!)).toEqual(['fiber']);
    const s = visit(8);
    expect(sellsOf(s, s.visitor!)).toEqual(['fiber', 'iron', 'silk']);
    const { take, get } = offerOf(s, s.visitor!, 'iron');
    const done = trade(s, 'iron');
    expect([done.stores.iron, done.stores.wood, done.visitor!.done]).toEqual([30 + get, 30 - take, 1]);
    expect(sellsOf(visit(8, { want: 'silk' }), visit(8, { want: 'silk' }).visitor!)).not.toContain('silk');
    expect(canTrade(visit(7), 'iron')).toBe(false);
  });

  it('is sometimes sold an artifact at 10, each once in a game, and never one a boss holds', () => {
    const comes = (wits: number, more: Partial<Econ> = {}) => Array.from({ length: 60 }, (_, i) => rest(camp('trader', wits, { visits: i, ...more }), ECON.visitEveryTrader).visitor!.artifact);
    expect(comes(9).every((a) => !a)).toBe(true);
    const some = comes(10).filter(Boolean);
    expect(some.length).toBeGreaterThan(8);
    expect(some.length).toBeLessThan(40);
    expect(new Set(some)).toEqual(new Set(ARTIFACTS.map((a) => a.id)));
    expect(comes(10, { items: ARTIFACTS.map((a) => a.id) }).every((a) => !a)).toBe(true);
    const s = visit(10, { artifact: 'bell' });
    for (let g = 0; g < 9; g++) expect(prizeOf(s, mine, g).artifact).not.toBe('bell');
    const done = buyArtifact(s);
    expect([done.items, done.stores.silk, done.stores.bone, done.visitor!.artifact]).toEqual([['bell'], 20, 20, undefined]);
    expect(canBuyArtifact(done)).toBe(false);
    expect(canBuyArtifact({ ...s, stores: full(9) })).toBe(false);
  });
});

/** The Brewer at the middle of a bare board, with these foes. */
function fight(foes: { kind: KindId; at: Hex }[]): FightState {
  const s = startTurns(newArena({ heroes: ['brewer'], foes: foes.map((f) => f.kind) }));
  let board = s.board;
  for (const c of s.board.cells) board = withTerrain(board, c.hex, 'meadow');
  const units = s.units.filter((u) => u.side === 'hero' || foes.some((f) => f.kind === u.kind)).map((u) => {
    if (u.side === 'hero') return { ...u, hex: { q: 0, r: 0 }, kit: ['salve' as const, 'strongSalve' as const, 'bigBurr' as const, 'burrBomb' as const], stock: { salve: 1, strongSalve: 1, bigBurr: 1, burrBomb: 1 }, firstStrike: 0, hp: 1, maxHp: 12 };
    return { ...u, hex: foes.find((f) => f.kind === u.kind)!.at, hp: 30, maxHp: 30, armor: 0 };
  });
  return { ...s, board, units };
}

describe('what they make, in a fight', () => {
  it('a strong salve heals 8, and is kept for whoever needs it', () => {
    const s = fight([{ kind: 'boar', at: { q: 3, r: 0 } }]);
    const { state } = takeTurn(s, { type: 'strongSalve', target: 'brewer' });
    expect([unitById(state, 'brewer')!.hp, unitById(state, 'brewer')!.stock.strongSalve]).toEqual([9, 0]);
    const me = unitById(s, 'brewer')!;
    expect([1, 6, 7, 11].map((hp) => salveFor(me, { ...me, hp }))).toEqual(['strongSalve', 'strongSalve', 'salve', 'salve']);
    expect(salveFor({ ...me, stock: { salve: 0, strongSalve: 1 } }, { ...me, hp: 11 })).toBe('strongSalve');
  });

  it('a big burr bomb reaches two hexes, hits harder and slows', () => {
    const at = { q: 1, r: 0 };
    const s = fight([{ kind: 'boar', at }, { kind: 'deer', at: { q: 3, r: 0 } }]);
    const [big, small] = (['bigBurr', 'burrBomb'] as const).map((type) => takeTurn(s, { type, at }).state);
    const hurt = (x: FightState) => ['boar', 'deer', 'brewer'].map((id) => unitById(s, id)!.hp - unitById(x, id)!.hp);
    expect(hurt(big)).toEqual([ACTIONS.bigBurr.damage, ACTIONS.bigBurr.damage, 0]);
    expect(hurt(small)).toEqual([ACTIONS.burrBomb.damage, 0, 0]);
    expect(ACTIONS.bigBurr.damage!).toBeGreaterThan(ACTIONS.burrBomb.damage!);
    expect(unitById(big, 'deer')!.slowed).toBe(ACTIONS.bigBurr.slows);
  });

  const giant = W.places.filter((p) => p.corpse !== undefined).sort((a, b) => a.danger - b.danger)[0];
  const known = new Uint8Array(W.open.length).fill(1);
  const inside = (carry: Econ['goods'], over: Partial<Econ> = {}): Econ => {
    const home: Econ = { ...newEcon(SEED), people: START_PEOPLE, explored: known };
    const prev = nearOf(giant.at).find((n) => n >= 0 && W.open[n] === 1 && homeField(home).dist[n] >= 0 && n !== giant.beyond)!;
    return enter({ ...home, at: giant.at, prev, carry, goods: carry, ...over });
  };

  it('a whetstone makes everyone hit for 1 more, once, until the squad is out', () => {
    const s = inside(goodsOf({ whetstone: 2 }));
    const heroes = (x: Econ) => x.inside!.now.corpse.dungeon!.units.filter((u) => u.side === 'hero');
    const sharp = hone(s);
    expect(heroes(sharp).map((u) => u.shotBonus ?? 0)).toEqual(heroes(s).map((u) => (u.shotBonus ?? 0) + 1));
    const foe = s.inside!.now.corpse.dungeon!.units.find((u) => u.side === 'hero')!;
    const state = fight([]);
    expect(shotDamage(state, heroes(sharp)[0], foe, 4).damage).toBe(shotDamage(state, heroes(s)[0], foe, 4).damage + 1);
    expect([sharp.carry.whetstone, sharp.goods.whetstone, canHone(sharp), hone(sharp)]).toEqual([1, 1, false, sharp]);
    // A turn begun before it was used comes in after: everyone stays sharp.
    const late = goOn(sharp, playTurn(s.inside!.now, { type: 'wait' }, mapOf(s, giant)).inside);
    expect(heroes(late).map((u) => u.shotBonus)).toEqual(heroes(sharp).map((u) => u.shotBonus));
    const again = enter(leave(sharp));
    expect(heroes(again).map((u) => u.shotBonus ?? 0)).toEqual(heroes(s).map((u) => u.shotBonus ?? 0));
    expect(canHone(again)).toBe(true);
  });

  it('are used up for the whole squad, whoever uses them', () => {
    const s = inside(goodsOf({ salve: 1, strongSalve: 1 }), { wounds: { first: 9 } });
    const map = mapOf(s, giant);
    const t = barTargets(s.inside!.now, 'flask', map);
    if ('why' in t) throw new Error(t.why);
    expect(t.options[0].choice.type).toBe('strongSalve');
    const after = goOn(s, playTurn(s.inside!.now, t.options[0].choice, map).inside);
    expect(after.goods.strongSalve).toBe(0);
    for (const u of after.inside!.now.corpse.dungeon!.units.filter((x) => x.side === 'hero')) expect(u.stock.strongSalve).toBe(0);
    expect(after.outing.did.first).toContain(CAMP_JOB_USES.crafter);
  });

  it('cost what the plan says', () => {
    expect(['strongSalve', 'bigBomb', 'whetstone'].map((id) => goodDef(id as 'whetstone').cost)).toEqual([{ moss: 3, silk: 1 }, { spores: 3, bone: 1 }, { stone: 2, resin: 1 }]);
    expect(ARMOR.map((a) => a.cost)).toEqual([{ fiber: 5 }, { wood: 5, resin: 2 }, { bone: 4, silk: 3 }]);
    expect(worker(camp('crafter', 4)).job).toBe('crafter');
  });
});
