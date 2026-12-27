import { describe, expect, it } from 'vitest';
import { changeOf, changeText, crewTimes } from '../src/econ/advisor';
import { armorBlock, atBase, crewPlaces, keepersOf, gearBlock, loadsOf, newEcon, pickStrongest, pickWeapon, wear, weaponBlock, type Econ } from '../src/econ/economy';
import { START_WEAPONS } from '../src/econ/gear';
import { nearOf, worldOf } from '../src/econ/world';
import { hexToPixel, pixelToHex, hexEquals } from '../src/hex/hex';
import { TILT } from '../src/input/view';
import { namedAt, nameSpot } from '../src/ui/canvas/names';
import type { PlaceView } from '../src/ui/canvas/views';
import { START_PEOPLE, guest } from './econCast';

describe('a place name on the map', () => {
  const place: PlaceView = { hex: { q: 3, r: 2 }, sprite: 'garden', label: 'Garden ✓', calling: false };
  const size = 30;

  it.each([1, TILT])('opens its place, though it stands on other ground (tilt %d)', (tilt) => {
    const spot = nameSpot(place, size, tilt !== 1);
    // The foot of the letters: past the edge of its own hex, seen either way.
    const letters = { x: spot.x, y: spot.y };
    expect(hexEquals(pixelToHex(letters, size), place.hex)).toBe(false);
    expect(namedAt([place], letters, size, tilt)).toBe(place);
  });

  it('is only where the letters are', () => {
    const c = hexToPixel(place.hex, size);
    expect(namedAt([place], { x: c.x + size * 3, y: nameSpot(place, size, false).y }, size, 1)).toBeUndefined();
    expect(namedAt([place], { x: c.x, y: c.y - size * 2 }, size, 1)).toBeUndefined();
    expect(namedAt([{ ...place, label: '' }], nameSpot(place, size, false), size, 1)).toBeUndefined();
  });
});

describe('gear with the squad away', () => {
  const home: Econ = {
    ...newEcon(1),
    people: [...START_PEOPLE.slice(0, 2), guest('mason')],
    weapons: [...START_WEAPONS, 'emberSpear'],
    armors: { paddedHide: 1 },
    armor: { first: 'paddedHide' },
  };
  const camp = worldOf(1).camp;
  const away: Econ = { ...home, at: nearOf(camp).find((n) => n >= 0 && n !== camp)! };
  const carried = (s: Econ) => loadsOf(s)[0].load.map((w) => w.id);

  it('lets those not in the squad change theirs', () => {
    expect(atBase(away)).toBe(false);
    expect(gearBlock(away, 'mason')).toBeNull();
    const free = away.weapons.find((w) => !loadsOf(away).some((x) => x.load.some((y) => y.id === w)))!;
    expect(pickWeapon(away, 'mason', free).picks.mason).toContain(free);
  });

  it('says why the squad cannot, away from camp and outposts', () => {
    expect(gearBlock(away, 'first')).toBe('The squad can change gear at camp or an outpost.');
    expect(pickWeapon(away, 'first', 'huntingKnife')).toBe(away);
    expect(pickStrongest(away, 'first')).toBe(away);
    expect(wear(away, 'first', null)).toBe(away);
  });

  it('lets the squad change at an outpost', () => {
    const out = { ...away, outposts: [away.at] };
    expect(gearBlock(out, 'first')).toBeNull();
    expect(pickWeapon(out, 'first', 'huntingKnife').picks.first).toContain('huntingKnife');
    expect(wear(out, 'first', null).armor.first).toBeUndefined();
  });

  it('never lets camp take from someone who is away, outpost or not', () => {
    for (const s of [away, { ...away, outposts: [away.at] }]) {
      const theirs = carried(s)[0];
      expect(weaponBlock(s, 'mason', theirs)).toBe(`${s.people[0].name} carries it, and is away.`);
      expect(pickWeapon(s, 'mason', theirs)).toBe(s);
      expect(armorBlock(s, 'mason', 'paddedHide')).toBe(`${s.people[0].name} wears it, and is away.`);
      expect(wear(s, 'mason', 'paddedHide')).toBe(s);
    }
    // At camp it changes hands as before.
    expect(wear(home, 'mason', 'paddedHide').armor).toEqual({ mason: 'paddedHide' });
  });
});

describe('choosing a Keeper', () => {
  it('shows what a place gives, what it would, and how many times that is', () => {
    expect(changeText({ id: 'stone', before: 2.5, after: 4 })).toBe('2.5 → 4 (1.6x)');
    expect(changeText({ id: 'stone', before: 0, after: 0 })).toBe('0 → 0');
    const w = worldOf(1);
    const quarry = w.places.find((p) => p.spot === 'quarry')!;
    const s: Econ = { ...newEcon(1), holdings: { [quarry.id]: { worked: {} } }, people: START_PEOPLE };
    const [row] = changeOf(s, quarry, guest('mason'));
    expect(row.after).toBeGreaterThan(row.before);
  });
});

describe('an outpost', () => {
  const w = worldOf(1);
  const garden = w.places.find((p) => p.spot === 'garden')!;
  const quarry = w.places.find((p) => p.spot === 'quarry')!;
  const s: Econ = { ...newEcon(1), holdings: { [garden.id]: { worked: {} }, [quarry.id]: { worked: {} } } };

  it('knows which places its crew keeps, before and after it is built', () => {
    const would = crewPlaces(s, quarry.at);
    expect(would.map((p) => p.id).sort()).toEqual([garden.id, quarry.id].sort());
    const built = { ...s, outposts: [quarry.at] };
    expect(crewPlaces(built, quarry.at)).toEqual(would);
    expect([...keepersOf(built).keys()].sort()).toEqual([garden.id, quarry.id].sort());
  });

  it('gives the figure each place really gets, which is less for food at the garden', () => {
    expect(crewTimes(s, garden)).toEqual([{ id: 'food', times: 1.2 }, { id: 'fiber', times: 1.5 }]);
    expect(crewTimes(s, quarry)[0].times).toBe(1.5);
  });
});
