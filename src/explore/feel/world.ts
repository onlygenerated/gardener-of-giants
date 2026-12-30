import { useCallback, useState } from 'react';
import { hexDistance, hexKey, hexesInRange, hexToPixel, neighbors, parseHexKey, type Hex, type Point } from '../../hex/hex';
import { drawFigure } from './art';
import { AREAS, FOES, HEROES, type AreaKind, type FoeKind, type HeroKind } from './data';
import { newFight, seeded, type Fight } from './rules';
import { hexPath, type Backdrop } from './stage';

// A small camp and eight guarded places: enough to feel both ways of moving between screens. Both ways share this, so
// only the screens differ.

export type Good = 'food' | 'wood' | 'stone' | 'fiber' | 'amber';
export const GOODS: { id: Good; name: string }[] = [
  { id: 'food', name: 'Food' },
  { id: 'wood', name: 'Wood' },
  { id: 'stone', name: 'Stone' },
  { id: 'fiber', name: 'Fiber' },
  { id: 'amber', name: 'Amber' },
];

export interface Place {
  id: string;
  name: string;
  area: AreaKind;
  at: Hex;
  foes: FoeKind[];
  good: Good;
  /** A day's yield without a Keeper. */
  yield: number;
  cleared: boolean;
}

export interface Person {
  id: string;
  name: string;
  color: string;
  /** What a Keeper adds each day at each kind of place. */
  skill: Record<Good, number>;
  /** A place id, or null for resting at camp. */
  keeps: string | null;
}

export interface Build {
  id: string;
  name: string;
  line: string;
  cost: Partial<Record<Good, number>>;
}

export const BUILDS: Build[] = [
  { id: 'racks', name: 'Drying racks', line: 'Health back each day 4 → 8', cost: { wood: 6 } },
  { id: 'padding', name: 'Reed padding', line: 'Squad health 12 → 16', cost: { fiber: 6, wood: 3 } },
  { id: 'grindstone', name: 'Grindstone', line: 'Every blow and shot +1 damage', cost: { stone: 6, wood: 4 } },
  { id: 'cabin', name: 'Guest cabin', line: 'A new person joins', cost: { wood: 8, stone: 4 } },
];

export interface World {
  seed: number;
  day: number;
  stores: Record<Good, number>;
  places: Place[];
  people: Person[];
  squadAt: string;
  health: Record<HeroKind, number>;
  built: string[];
  land: Map<string, AreaKind>;
}

const CAMP: Hex = { q: 0, r: 0 };
export const START_HEALTH = 12;

const SITES: Omit<Place, 'at' | 'cleared'>[] = [
  { id: 'orchard', name: 'Old Orchard', area: 'orchard', foes: ['beetle', 'moth'], good: 'food', yield: 3 },
  { id: 'reeds', name: 'Drum Reeds', area: 'reeds', foes: ['toad', 'toad'], good: 'fiber', yield: 2 },
  { id: 'thicket', name: 'Dusk Thicket', area: 'thicket', foes: ['moth', 'moth'], good: 'wood', yield: 3 },
  { id: 'quarry', name: 'Split Quarry', area: 'quarry', foes: ['beetle', 'mole'], good: 'stone', yield: 2 },
  { id: 'stream', name: 'Stilt Shallows', area: 'stream', foes: ['heron', 'heron'], good: 'food', yield: 3 },
  { id: 'meadow', name: 'Sunken Meadow', area: 'meadow', foes: ['mole', 'moth'], good: 'fiber', yield: 2 },
  { id: 'ruins', name: 'Echo Ruins', area: 'ruins', foes: ['hare', 'heron', 'hare'], good: 'amber', yield: 1 },
  { id: 'hollow', name: 'Hollow of Masks', area: 'hollow', foes: ['beetle', 'heron', 'toad', 'hare'], good: 'amber', yield: 2 },
];

const FOLK: Omit<Person, 'keeps'>[] = [
  { id: 'wren', name: 'Wren', color: '#a8633c', skill: { food: 2, wood: 1, stone: 0, fiber: 1, amber: 0 } },
  { id: 'moss', name: 'Moss', color: '#6d8a4a', skill: { food: 1, wood: 0, stone: 1, fiber: 2, amber: 1 } },
  { id: 'tarn', name: 'Tarn', color: '#47788a', skill: { food: 0, wood: 2, stone: 2, fiber: 0, amber: 0 } },
  { id: 'ivy', name: 'Ivy', color: '#8a5688', skill: { food: 1, wood: 1, stone: 1, fiber: 1, amber: 2 } },
];

export function newWorld(seed: number): World {
  const rng = seeded(seed);
  const land = new Map<string, AreaKind>();
  const spots: Hex[] = [];
  const turn = rng() * Math.PI * 2;
  SITES.forEach((_, i) => {
    // Rings outward from camp, spread around it, no two closer than 2.
    const ring = i < 3 ? 2 : i < 6 ? 3 : i === 6 ? 4 : 5;
    const want = turn + i * 2.4;
    const pick = hexesInRange(CAMP, ring)
      .filter((h) => hexDistance(h, CAMP) === ring && spots.every((s) => hexDistance(s, h) >= 2) && Math.abs(hexToPixel(h, 1).x) < 7.6)
      .map((h) => {
        const p = hexToPixel(h, 1);
        const d = Math.abs(((Math.atan2(p.y, p.x) - want + Math.PI * 5) % (Math.PI * 2)) - Math.PI);
        return { h, d: d + rng() * 0.3 };
      })
      .sort((a, b) => a.d - b.d)[0];
    spots.push(pick.h);
  });
  const places = SITES.map((s, i) => ({ ...s, at: spots[i], cleared: false }));
  // Each hex takes the look of its nearest place, with ragged edges.
  for (const h of hexesInRange(CAMP, 12)) {
    let best: AreaKind = 'orchard';
    let score = hexDistance(h, CAMP) + 0.6;
    for (const p of places) {
      const d = hexDistance(h, p.at) + rng() * 1.3;
      if (d < score) {
        score = d;
        best = p.area;
      }
    }
    land.set(hexKey(h), best);
  }
  return {
    seed,
    day: 1,
    stores: { food: 18, wood: 5, stone: 2, fiber: 2, amber: 0 },
    places,
    people: FOLK.slice(0, 3).map((p) => ({ ...p, keeps: null })),
    squadAt: 'camp',
    health: { finch: START_HEALTH, sage: START_HEALTH, bramble: START_HEALTH },
    built: [],
    land,
  };
}

export const placeOf = (w: World, id: string | null) => w.places.find((p) => p.id === id);
export const keeperOf = (w: World, id: string) => w.people.find((p) => p.keeps === id);
export const maxHealth = (w: World) => START_HEALTH + (w.built.includes('padding') ? 4 : 0);
export const daily = (w: World, p: Place) => (p.cleared ? p.yield + (keeperOf(w, p.id)?.skill[p.good] ?? 0) : 0);
export const eaten = (w: World) => w.people.length + 3;
export function perDay(w: World, good: Good): number {
  return w.places.filter((p) => p.good === good).reduce((n, p) => n + daily(w, p), 0) + (good === 'food' ? 4 - eaten(w) : 0);
}
export const canPay = (w: World, b: Build) => Object.entries(b.cost).every(([g, n]) => w.stores[g as Good] >= n);
export const at = (w: World, id: string): Hex => placeOf(w, id)?.at ?? CAMP;
/** Days to walk there: 0.5 for each 2 hexes, so everything rounds to a half. */
export const walkDays = (w: World, id: string) => Math.max(0.5, Math.round(hexDistance(at(w, w.squadAt), at(w, id)) / 2) / 2);
export const squadHurt = (w: World) => Object.values(w.health).some((h) => h < maxHealth(w));

/** The open hexes between the squad and somewhere, for drawing and walking the road. */
export function road(w: World, from: string, to: string): Hex[] {
  const goal = hexKey(at(w, to));
  const start = at(w, from);
  const prev = new Map<string, string | null>([[hexKey(start), null]]);
  const line = [start];
  const others = new Set(w.places.filter((p) => p.id !== to && p.id !== from).map((p) => hexKey(p.at)));
  while (line.length) {
    const h = line.shift()!;
    if (hexKey(h) === goal) break;
    const g = hexToPixel(at(w, to), 1);
    const near = neighbors(h).sort((a, b) => Math.hypot(hexToPixel(a, 1).x - g.x, hexToPixel(a, 1).y - g.y) - Math.hypot(hexToPixel(b, 1).x - g.x, hexToPixel(b, 1).y - g.y));
    for (const n of near) {
      const k = hexKey(n);
      if (prev.has(k) || !w.land.has(k) || others.has(k)) continue;
      prev.set(k, hexKey(h));
      line.push(n);
    }
  }
  const out: Hex[] = [];
  let k: string | null | undefined = goal;
  while (k) {
    out.unshift(parseHexKey(k));
    k = prev.get(k);
  }
  return out;
}

export function useWorld(seed: number) {
  const [w, set] = useState(() => newWorld(seed));

  /** Passes days one half at a time, so income and healing add up. */
  const pass = (s: World, days: number): World => {
    const before = Math.floor(s.day + 1e-6);
    const day = s.day + days;
    const nights = Math.floor(day + 1e-6) - before;
    let next = { ...s, day };
    for (let i = 0; i < nights; i++) {
      const stores = { ...next.stores };
      for (const g of GOODS) stores[g.id] = Math.max(0, stores[g.id] + perDay(next, g.id));
      const heal = stores.food > 0 ? (next.built.includes('racks') ? 8 : 4) : 0;
      const max = maxHealth(next);
      next = { ...next, stores, health: { finch: Math.min(max, next.health.finch + heal), sage: Math.min(max, next.health.sage + heal), bramble: Math.min(max, next.health.bramble + heal) } };
    }
    return next;
  };

  const keep = useCallback((person: string, place: string | null) => {
    set((s) => ({ ...s, people: s.people.map((p) => (p.id === person ? { ...p, keeps: place } : p.keeps === place && place ? { ...p, keeps: null } : p)) }));
  }, []);
  const build = useCallback((b: Build) => {
    set((s) => {
      if (s.built.includes(b.id) || !canPay(s, b)) return s;
      const stores = { ...s.stores };
      for (const [g, n] of Object.entries(b.cost)) stores[g as Good] -= n;
      const health = b.id === 'padding' ? { finch: s.health.finch + 4, sage: s.health.sage + 4, bramble: s.health.bramble + 4 } : s.health;
      const people = b.id === 'cabin' ? [...s.people, { ...FOLK[3], keeps: null }] : s.people;
      return { ...s, stores, health, people, built: [...s.built, b.id] };
    });
  }, []);
  const rest = useCallback(() => set((s) => pass(s, 1)), []);
  const travel = useCallback((to: string) => set((s) => ({ ...pass(s, walkDays(s, to)), squadAt: to })), []);
  /** What the squad brought out, or a day lost carrying them home. */
  const finish = useCallback((place: string, win: boolean, health: Record<HeroKind, number>) => {
    set((s) => {
      if (!win) return { ...pass(s, 1), squadAt: 'camp', health: { finch: 6, sage: 6, bramble: 6 } };
      const p = placeOf(s, place)!;
      const stores = { ...s.stores };
      for (const [g, n] of Object.entries(haul(p))) stores[g as Good] += n;
      return { ...s, stores, health: { finch: Math.max(3, health.finch), sage: Math.max(3, health.sage), bramble: Math.max(3, health.bramble) }, places: s.places.map((x) => (x.id === place ? { ...x, cleared: true } : x)) };
    });
  }, []);
  const fight = useCallback((place: Place): Fight => newFight({ seed: w.seed * 31 + Math.round(w.day * 10), area: place.area, foes: place.foes, health: w.health, maxHealth: maxHealth(w), bonus: w.built.includes('grindstone') ? 1 : 0 }), [w]);
  return { w, keep, build, rest, travel, finish, fight };
}
export type Game = ReturnType<typeof useWorld>;

export const haul = (p: Place): Partial<Record<Good, number>> => {
  const h: Partial<Record<Good, number>> = { wood: 2, stone: 2 };
  h[p.good] = (h[p.good] ?? 0) + p.yield * 3;
  return h;
};

// ---------- Drawing the overland ----------

export class LandView implements Backdrop {
  world: World;
  /** The place under a dragged person, or the one whose sheet is open. */
  hot: string | null = null;
  chosen: string | null = null;
  route: Hex[] = [];
  squad: Point;
  /** 0 to 1 while the squad walks. */
  private walking: { path: Point[]; at: number; done(): void } | null = null;
  private look = 1;
  private pops = new Map<string, number>();
  private time = 0;
  private roads = new Map<string, Hex[]>();
  /** A place whose own art steps aside while the camera is inside it. */
  hide: string | null = null;

  constructor(world: World) {
    this.world = world;
    this.squad = hexToPixel(at(world, world.squadAt), 1);
  }

  set(world: World) {
    for (const p of world.places) if (p.cleared && !placeOf(this.world, p.id)?.cleared) this.pops.set(p.id, this.time);
    const moved = world.squadAt !== this.world.squadAt;
    this.world = world;
    if (moved && !this.walking) this.squad = hexToPixel(at(world, world.squadAt), 1);
  }

  walk(path: Hex[], done: () => void) {
    this.walking = { path: path.map((h) => hexToPixel(h, 1)), at: 0, done };
  }

  update(dt: number) {
    this.time += dt;
    const w = this.walking;
    if (!w) return;
    w.at += dt * 4.6;
    const last = w.path.length - 1;
    const i = Math.min(last, Math.floor(w.at));
    const a = w.path[i];
    const b = w.path[Math.min(last, i + 1)];
    const k = Math.min(1, w.at - i);
    this.squad = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    if (Math.abs(b.x - a.x) > 0.1) this.look = b.x < a.x ? 1 : -1;
    if (w.at >= last) {
      this.squad = w.path[last];
      this.walking = null;
      w.done();
    }
  }

  draw(c: CanvasRenderingContext2D, t: number, z: number) {
    const w = this.world;
    const far = z > 100;
    // Only what is on the screen gets drawn.
    const m = c.getTransform().inverse();
    const a = m.transformPoint({ x: 0, y: 0 });
    const b = m.transformPoint({ x: c.canvas.width, y: c.canvas.height });
    const seen = (p: Point) => p.x > a.x - 1.2 && p.x < b.x + 1.2 && p.y > a.y - 1.2 && p.y < b.y + 1.2;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    for (const [k, area] of w.land) {
      const h = parseHexKey(k);
      const p = hexToPixel(h, 1);
      if (!seen(p)) continue;
      const look = AREAS[area];
      const odd = (((h.q * 5 + h.r * 11) % 7) + 7) % 7;
      hexPath(c, p.x, p.y, 1.005);
      c.fillStyle = odd < 3 ? look.b : odd === 3 ? look.grass : look.a;
      c.fill();
      c.strokeStyle = 'rgba(50,38,22,.16)';
      c.lineWidth = 0.03;
      c.stroke();
    }
    if (!far) {
      const roads = w.places.filter((p) => p.cleared);
      for (const p of roads) {
        if (!this.roads.has(p.id)) this.roads.set(p.id, road(w, 'camp', p.id));
        this.line(c, this.roads.get(p.id)!, '#a98a5c', 0.17, []);
      }
      if (this.route.length) this.line(c, this.route, '#2a231c', 0.11, [0.25, 0.22], -t * 0.8);
      const taken = new Set([hexKey(CAMP), ...w.places.map((p) => hexKey(p.at))]);
      for (const [k, area] of w.land) {
        const h = parseHexKey(k);
        if (!taken.has(k) && seen(hexToPixel(h, 1))) this.dress(c, h, area, t);
      }
    }
    for (const p of w.places) if (p.id !== this.hide || z < 60) this.place(c, p, t);
    if (z > 70) return;
    this.camp(c, t);
    this.party(c, t);
  }

  private line(c: CanvasRenderingContext2D, hexes: Hex[], color: string, width: number, dash: number[], offset = 0) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.setLineDash(dash);
    c.lineDashOffset = offset;
    c.beginPath();
    hexes.forEach((h, i) => {
      const p = hexToPixel(h, 1);
      if (i) c.lineTo(p.x, p.y);
      else c.moveTo(p.x, p.y);
    });
    c.stroke();
    c.setLineDash([]);
  }

  private dress(c: CanvasRenderingContext2D, h: Hex, area: AreaKind, t: number) {
    const p = hexToPixel(h, 1);
    const look = AREAS[area];
    const n = Math.abs((h.q * 73856093) ^ (h.r * 19349663));
    if (n % 3 === 0) return;
    for (let i = 0; i < 1 + (n % 3); i++) {
      const x = p.x - 0.45 + (((n >> (i * 3)) % 10) / 10) * 0.95;
      const y = p.y - 0.25 + (((n >> (i * 4 + 2)) % 10) / 10) * 0.6;
      const s = 0.8 + ((n >> i) % 5) * 0.08;
      const sway = Math.sin(t * 1.2 + x * 2) * 0.03;
      c.strokeStyle = 'rgba(42,35,28,.75)';
      c.lineWidth = 0.035;
      if (area === 'orchard' || area === 'thicket' || area === 'hollow') {
        c.fillStyle = look.rock;
        c.fillRect(x - 0.03, y - 0.12, 0.06, 0.2);
        c.fillStyle = look.blade;
        c.beginPath();
        if (area === 'orchard') c.arc(x + sway, y - 0.26 * s, 0.2 * s, 0, 7);
        else {
          c.moveTo(x + sway * 2, y - 0.62 * s);
          c.lineTo(x + 0.2 * s, y - 0.06);
          c.lineTo(x - 0.2 * s, y - 0.06);
          c.closePath();
        }
        c.fill();
        c.stroke();
      } else if (area === 'quarry' || area === 'ruins') {
        c.fillStyle = look.rockTop;
        c.beginPath();
        if (area === 'ruins' && i === 0) c.rect(x - 0.1, y - 0.38 * s, 0.2, 0.42 * s);
        else {
          c.moveTo(x - 0.2 * s, y + 0.05);
          c.lineTo(x - 0.12 * s, y - 0.2 * s);
          c.lineTo(x + 0.1 * s, y - 0.24 * s);
          c.lineTo(x + 0.2 * s, y + 0.05);
          c.closePath();
        }
        c.fill();
        c.stroke();
      } else if (area === 'stream' && i === 0) {
        c.strokeStyle = look.water;
        c.lineWidth = 0.14;
        c.beginPath();
        c.moveTo(p.x - 0.55, y);
        c.quadraticCurveTo(p.x, y - 0.25 + sway * 3, p.x + 0.55, y);
        c.stroke();
      } else {
        c.strokeStyle = look.blade;
        c.lineWidth = 0.05;
        c.beginPath();
        for (let j = -1; j < 2; j++) {
          c.moveTo(x + j * 0.08, y);
          c.lineTo(x + j * 0.13 + sway * 1.5, y - 0.3 * s + Math.abs(j) * 0.06);
        }
        c.stroke();
      }
    }
  }

  private place(c: CanvasRenderingContext2D, p: Place, t: number) {
    const o = hexToPixel(p.at, 1);
    const hot = this.hot === p.id;
    const on = this.chosen === p.id;
    const since = this.time - (this.pops.get(p.id) ?? -9);
    const pop = since < 0.5 ? Math.sin((since / 0.5) * Math.PI) * 0.35 : 0;
    const s = (hot ? 1.16 : on ? 1.06 + Math.sin(t * 4) * 0.02 : 1) + pop;
    c.save();
    c.translate(o.x, o.y);
    c.fillStyle = 'rgba(30,22,14,.25)';
    hexPath(c, 0.03, 0.16, 0.93 * s);
    c.fill();
    c.fillStyle = p.cleared ? '#f3ecdc' : AREAS[p.area].rock;
    hexPath(c, 0, 0, 0.9 * s);
    c.fill();
    c.strokeStyle = '#2a231c';
    c.lineWidth = on || hot ? 0.13 : 0.075;
    c.stroke();
    c.scale(s, s);
    if (p.cleared) {
      c.save();
      c.scale(0.052, 0.052);
      c.translate(-12, -14);
      c.strokeStyle = '#2a231c';
      c.lineWidth = 2;
      c.stroke(new Path2D(GOOD_PATH[p.good]));
      c.restore();
      const k = keeperOf(this.world, p.id);
      if (k) {
        c.fillStyle = k.color;
        c.beginPath();
        c.arc(0.55, 0.5, 0.3, 0, 7);
        c.fill();
        c.lineWidth = 0.05;
        c.stroke();
        this.word(c, k.name[0], 0.55, 0.52, 0.34, '#fff');
      }
    } else {
      const foes = [...new Set(p.foes)].slice(0, 2);
      foes.forEach((f, i) => {
        c.save();
        c.translate(foes.length > 1 ? (i ? 0.3 : -0.28) : 0, 0.5 + i * 0.08);
        const q = foes.length > 1 ? 0.0095 : 0.0115;
        c.scale(i ? -q : q, q);
        drawFigure(c, f, { t: t + i * 2 + o.x, go: 0, hit: 0, extra: 0, glyph: FOES[f].glyph });
        c.restore();
      });
    }
    this.word(c, p.name, 0, 1.12, 0.3, '#2a231c', '#f3ecdc');
    c.restore();
    if (hot) {
      c.strokeStyle = '#2a231c';
      c.lineWidth = 0.06;
      hexPath(c, o.x, o.y, 1.25 + Math.sin(t * 8) * 0.05);
      c.stroke();
    }
  }

  private word(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, halo = '') {
    c.save();
    c.translate(x, y);
    c.scale(size / 20, size / 20);
    c.font = '700 20px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (halo) {
      c.strokeStyle = halo;
      c.lineWidth = 6;
      c.strokeText(s, 0, 0);
    }
    c.fillStyle = color;
    c.fillText(s, 0, 0);
    c.restore();
  }

  private camp(c: CanvasRenderingContext2D, t: number) {
    const tent = (x: number, y: number, s: number, color: string) => {
      c.strokeStyle = '#2a231c';
      c.lineWidth = 0.06;
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(x, y - 0.75 * s);
      c.lineTo(x + 0.55 * s, y);
      c.lineTo(x - 0.55 * s, y);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#4a3826';
      c.beginPath();
      c.moveTo(x, y - 0.4 * s);
      c.lineTo(x + 0.17 * s, y);
      c.lineTo(x - 0.17 * s, y);
      c.fill();
    };
    c.fillStyle = '#e8d9b4';
    hexPath(c, 0, 0, 0.95);
    c.fill();
    c.strokeStyle = '#2a231c';
    c.lineWidth = this.chosen === 'camp' ? 0.14 : 0.08;
    c.stroke();
    tent(-0.42, 0.05, 0.75, '#c98a4c');
    tent(0.4, 0.0, 0.75, '#8fa77a');
    tent(0, 0.45, 0.95, '#e9d6a8');
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.35 + i / 3) % 1;
      c.fillStyle = `rgba(90,80,70,${0.28 * (1 - k)})`;
      c.beginPath();
      c.arc(0.62 + Math.sin(k * 5 + i) * 0.1, -0.1 - k * 1.1, 0.08 + k * 0.16, 0, 7);
      c.fill();
    }
    this.word(c, 'Camp', 0, 1.12, 0.3, '#2a231c', '#f3ecdc');
  }

  private party(c: CanvasRenderingContext2D, t: number) {
    const go = this.walking ? (this.walking.at * 1) % 1 : 0;
    const s = this.squad;
    const idle = !this.walking;
    (['sage', 'bramble', 'finch'] as HeroKind[]).forEach((k, i) => {
      const x = s.x + (idle ? 0.5 : 0) + (i - 1) * 0.34;
      const y = s.y + (idle ? -0.45 : 0.1) + (i === 2 ? 0.12 : 0);
      c.fillStyle = 'rgba(30,22,14,.3)';
      c.beginPath();
      c.ellipse(x, y, 0.2, 0.08, 0, 0, 7);
      c.fill();
      c.save();
      c.translate(x, y);
      c.scale(0.0088 * this.look, 0.0088);
      drawFigure(c, k, { t: t + i, go, hit: 0, extra: 0, glyph: '' }, HEROES[k].coat, HEROES[k].mark);
      c.restore();
    });
  }
}

const GOOD_PATH: Record<Good, string> = {
  food: 'M12 8c-5-3-8 1-7 6 1 4 4 7 7 5 3 2 6-1 7-5 1-5-2-9-7-6zM12 8c0-3 1-4 3-5',
  wood: 'M4 9h13a3 3 0 0 1 0 6H4zM17 9a3 3 0 0 0 0 6M7 12h5',
  stone: 'M4 17l2-8 6-4 6 3 2 9zM6 9l6 2 6-3M12 11v6',
  fiber: 'M7 20c8-3 1-8 6-11 3-2 4-3 4-6M12 20c4-3 2-5 5-8',
  amber: 'M12 3l6 6-3 11H9L6 9zM6 9h12M12 3v17',
};
