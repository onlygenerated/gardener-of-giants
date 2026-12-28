// The board all three battles are drawn on: one canvas, a camera (drag, pinch, wheel), smooth walking, and battle effects.
import { useEffect, useRef } from 'react';
import { hexToPixel, hexRound, neighbors } from '../../hex/hex';
import { createRng, groundAt, hexKey, rowOf, type Ground, type Hex, type Land, type Mood, type PartId, type Side } from './kit';
import { drawFigure, GIANTS, heightOf, partSpot, teamColor, type Kind } from './art';

export interface Actor {
  id: string;
  kind: Kind;
  side: Side | 'none';
  at: Hex;
  /** Facing 0 to 5, for units that have a front. */
  face?: number;
  hp?: number;
  broken?: PartId[];
  steered?: boolean;
  built?: number;
  /** Drawn faded: it has done its turn. */
  done?: boolean;
  picked?: boolean;
  /** A small word over its head. */
  tag?: string;
  /** What it is about to lose, shown in warning colors under its feet. */
  threat?: string;
  /** Stands on the ground under other figures: places, pits, walls. */
  flat?: boolean;
  /** Seconds to cross one hex. */
  pace?: number;
  size?: number;
  mirror?: boolean;
  /** Body parts that can be aimed at, drawn as rings on the figure. */
  rings?: PartId[];
  aim?: PartId | null;
}
export interface Tint {
  at: Hex;
  fill?: string;
  line?: string;
  /** A sign drawn in the hex: danger, a spot to walk to. */
  sign?: 'danger' | 'dot' | 'cross';
  tap?: boolean;
}
export interface Trail {
  path: Hex[];
  color: string;
  dash?: boolean;
  arrow?: boolean;
}
export interface Scene {
  land: Land;
  actors: Actor[];
  tints: Tint[];
  trails: Trail[];
}

type ShotKind = 'bolt' | 'rock' | 'harpoon' | 'dust' | 'silk' | 'fire';
interface Bit {
  born: number;
  life: number;
  draw(c: CanvasRenderingContext2D, k: number, s: number): void;
}
const XY = (h: Hex) => hexToPixel(h, 1);

/** Effects are fire and forget: the game says what happened, and they play out. */
export class Fx {
  bits: Bit[] = [];
  strikes = new Map<string, number>();
  shake = 0;
  /** A big moment: the camera leans in, the edges go dark and the game holds its breath. */
  scene: { at: Hex; words: string; sub: string; color: string; born: number; life: number } | null = null;
  moment(at: Hex, words: string, sub: string, big: boolean) {
    const now = performance.now();
    // A fall is never cut short by a smaller moment.
    if (this.scene && now < this.scene.born + this.scene.life && this.scene.life > 1200 && !big) return 0;
    const life = big ? 1900 : 950;
    this.scene = { at, words, sub, color: big ? '#ffd98a' : '#ff8a5c', born: now, life };
    this.shake = Math.max(this.shake, big ? 2.4 : 1.3);
    this.shards(at, big ? 34 : 16, big ? 1.5 : 1);
    if (big) {
      for (const [d, r] of [[0, 2], [180, 3.2], [380, 4.6]]) setTimeout(() => this.ring(at, r, '#fff3d6'), d);
      this.dust(at, 3);
      setTimeout(() => (this.dust(at, 3.4), this.quake(2.2)), 420);
    }
    return life;
  }
  /** True while a big moment plays, so a battle in real time can wait for it. */
  get holding() {
    return !!this.scene && performance.now() < this.scene.born + this.scene.life * 0.8;
  }
  shards(at: Hex, count: number, big: number) {
    const p = XY(at);
    const seeds = Array.from({ length: count }, () => ({ a: -Math.PI * Math.random(), v: 1.2 + Math.random() * 2.2, z: 0.1 + Math.random() * 0.16, w: Math.random() * 20 - 10, bone: Math.random() > 0.35 }));
    this.add(1100, (c, k, s) => {
      c.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
      for (const q of seeds) {
        const x = (p.x + Math.cos(q.a) * q.v * k * big) * s;
        const y = (p.y - 0.9 + (Math.sin(q.a) * q.v * k + k * k * 2.6) * big) * s;
        c.save();
        c.translate(x, y);
        c.rotate(q.w * k);
        c.beginPath();
        c.moveTo(-q.z * s, -q.z * 0.5 * s);
        c.lineTo(q.z * s, -q.z * 0.3 * s);
        c.lineTo(q.z * 0.2 * s, q.z * 0.8 * s);
        c.closePath();
        c.fillStyle = q.bone ? '#ecdcb4' : '#a8432a';
        c.fill();
        c.lineWidth = Math.max(1, 0.035 * s);
        c.strokeStyle = '#221c18';
        c.stroke();
        c.restore();
      }
      c.globalAlpha = 1;
    });
  }
  private add(life: number, draw: Bit['draw'], delay = 0) {
    this.bits.push({ born: performance.now() + delay, life, draw });
  }
  strike(id: string) {
    this.strikes.set(id, performance.now());
  }
  shoot(from: Hex, to: Hex, kind: ShotKind, ms = 320) {
    const a = XY(from);
    const b = XY(to);
    const high = kind === 'rock' || kind === 'fire' ? 2.2 : kind === 'dust' ? 0.8 : 0.25;
    this.add(ms, (c, k, s) => {
      const at = (q: number) => ({ x: a.x + (b.x - a.x) * q, y: a.y - 0.7 + (b.y - a.y + 0.1) * q - Math.sin(q * Math.PI) * high });
      const p = at(k);
      const p0 = at(Math.max(0, k - 0.12));
      c.lineCap = 'round';
      if (kind === 'harpoon' || kind === 'silk') {
        c.strokeStyle = kind === 'silk' ? '#fff3d6' : '#d9c49a';
        c.lineWidth = 0.05 * s;
        c.beginPath();
        c.moveTo(a.x * s, (a.y - 0.6) * s);
        c.lineTo(p.x * s, p.y * s);
        c.stroke();
      }
      if (kind === 'rock' || kind === 'fire') {
        c.fillStyle = kind === 'fire' ? '#ff8a3c' : '#8d8371';
        c.strokeStyle = '#221c18';
        c.lineWidth = 0.05 * s;
        c.beginPath();
        c.arc(p.x * s, p.y * s, 0.2 * s, 0, 7);
        c.fill();
        c.stroke();
      } else if (kind === 'dust') {
        c.globalAlpha = 0.6;
        c.fillStyle = '#ffe08a';
        for (let i = 0; i < 7; i++) {
          c.beginPath();
          c.arc((p.x + Math.sin(i * 9) * 0.3) * s, (p.y + Math.cos(i * 7) * 0.3) * s, 0.09 * s, 0, 7);
          c.fill();
        }
        c.globalAlpha = 1;
      } else {
        c.strokeStyle = '#221c18';
        c.lineWidth = 0.14 * s;
        c.beginPath();
        c.moveTo(p0.x * s, p0.y * s);
        c.lineTo(p.x * s, p.y * s);
        c.stroke();
        c.strokeStyle = '#fff0c4';
        c.lineWidth = 0.07 * s;
        c.stroke();
      }
    });
    return ms;
  }
  burst(at: Hex, color = '#ffb35c', big = 1, delay = 0) {
    const p = XY(at);
    const seeds = Array.from({ length: Math.round(10 * big) }, () => [Math.random() * 6.3, 0.4 + Math.random() * 0.8, Math.random()]);
    this.add(520, (c, k, s) => {
      c.globalAlpha = 1 - k;
      c.strokeStyle = '#fff3d6';
      c.lineWidth = 0.09 * s * (1 - k);
      c.beginPath();
      c.arc(p.x * s, (p.y - 0.5) * s, (0.2 + k * 0.9 * big) * s, 0, 7);
      c.stroke();
      for (const [a, d, z] of seeds) {
        c.fillStyle = z > 0.6 ? '#fff0c4' : color;
        const r = (0.12 + z * 0.08) * (1 - k * 0.7);
        c.beginPath();
        c.arc((p.x + Math.cos(a) * d * k * big) * s, (p.y - 0.5 + Math.sin(a) * d * k * big + k * k * 0.5) * s, r * s, 0, 7);
        c.fill();
      }
      c.globalAlpha = 1;
    }, delay);
  }
  dust(at: Hex, big = 1) {
    const p = XY(at);
    const seeds = Array.from({ length: Math.round(9 * big) }, (_, i) => [i * 0.7 + Math.random(), 0.6 + Math.random() * 0.6]);
    this.add(900, (c, k, s) => {
      c.globalAlpha = 0.5 * (1 - k);
      c.fillStyle = '#d9c9a0';
      for (const [a, d] of seeds) {
        c.beginPath();
        c.arc((p.x + Math.cos(a) * d * Math.sqrt(k) * big) * s, (p.y + Math.sin(a) * d * 0.5 * Math.sqrt(k) * big - k * 0.3) * s, (0.14 + k * 0.28) * s, 0, 7);
        c.fill();
      }
      c.globalAlpha = 1;
    });
  }
  /** A ring that rolls out over the land. */
  ring(at: Hex, radius: number, color: string) {
    const p = XY(at);
    this.add(650, (c, k, s) => {
      c.globalAlpha = 1 - k;
      c.strokeStyle = color;
      c.lineWidth = 0.22 * s * (1 - k) + 1;
      c.beginPath();
      c.ellipse(p.x * s, p.y * s, radius * 1.7 * k * s, radius * 1.5 * k * s, 0, 0, 7);
      c.stroke();
      c.globalAlpha = 1;
    });
  }
  silk(at: Hex, color = '#fff3d6') {
    const p = XY(at);
    const seeds = Array.from({ length: 14 }, () => [Math.random() * 6.3, 0.6 + Math.random() * 1.4, Math.random() * 2 - 1]);
    this.add(1400, (c, k, s) => {
      c.globalAlpha = 1 - k;
      c.strokeStyle = color;
      c.lineWidth = 0.05 * s;
      for (const [a, d, w] of seeds) {
        const x = (p.x + Math.cos(a) * d * Math.sqrt(k)) * s;
        const y = (p.y - 1.4 + Math.sin(a) * d * 0.6 * Math.sqrt(k) + k * k * 1.4) * s;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + w * 0.3 * s, y - 0.2 * s, x + 0.3 * s, y + w * 0.3 * s);
        c.stroke();
      }
      c.globalAlpha = 1;
    });
  }
  text(at: Hex, words: string, color = '#fff3d6', delay = 0, high = 1.1) {
    const p = XY(at);
    this.add(1150, (c, k, s) => {
      c.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
      const size = Math.max(13, 0.5 * s) * (k < 0.12 ? 0.7 + (k / 0.12) * 0.5 : 1.2 - Math.min(0.2, k - 0.12));
      c.font = `800 ${size}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.lineJoin = 'round';
      c.lineWidth = size * 0.28;
      c.strokeStyle = '#1b1512';
      const y = (p.y - high - k * 0.7) * s;
      c.strokeText(words, p.x * s, y);
      c.fillStyle = color;
      c.fillText(words, p.x * s, y);
      c.globalAlpha = 1;
    }, delay);
  }
  quake(power: number) {
    this.shake = Math.max(this.shake, power);
  }
}

interface Shown {
  x: number;
  y: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  start: number;
  flip: number;
  last: Actor;
  gone: number;
}

/** Room kept free above the board for the chips that sit there. */
const HEAD = 30;
const HEX = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)]);
function hexPath(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.beginPath();
  HEX.forEach(([a, b], i) => (i ? c.lineTo(x + a * s, y + b * s) : c.moveTo(x + a * s, y + b * s)));
  c.closePath();
}

interface Paint {
  ground: Record<Ground, readonly [number, number, number]>;
  tree: [string, string, string];
  grass: string;
  hill: string;
  rock: [string, string];
  shore: string;
  skirt: string;
}
const MOODS: Record<Mood, Paint> = {
  meadow: {
    ground: { plain: [84, 108, 58], wood: [58, 88, 52], hill: [112, 116, 66], peak: [96, 96, 84], water: [44, 96, 104], bog: [78, 88, 66] },
    tree: ['#3f6d3c', '#4d7b3b', 'rgba(190,214,110,.55)'], grass: 'rgba(182,200,104,.65)', hill: '#8f9450', rock: ['#7c776a', '#b8b09a'], shore: '#c9b67a', skirt: '#1c2a22',
  },
  dusk: {
    ground: { plain: [46, 92, 98], wood: [34, 72, 86], hill: [86, 104, 112], peak: [70, 78, 98], water: [40, 52, 108], bog: [58, 80, 84] },
    tree: ['#2c6a72', '#3f8a78', 'rgba(255,170,190,.5)'], grass: 'rgba(130,226,200,.55)', hill: '#5d8a8c', rock: ['#59607c', '#a9a6c4'], shore: '#e0b7a0', skirt: '#141f2c',
  },
  ember: {
    ground: { plain: [142, 52, 54], wood: [104, 38, 60], hill: [176, 86, 52], peak: [104, 60, 64], water: [24, 104, 112], bog: [104, 62, 50] },
    tree: ['#1f8076', '#d9782f', 'rgba(255,214,110,.6)'], grass: 'rgba(255,178,84,.55)', hill: '#c9773a', rock: ['#74474a', '#e0a878'], shore: '#ffd27a', skirt: '#2c1118',
  },
  marsh: {
    ground: { plain: [104, 104, 62], wood: [74, 84, 50], hill: [134, 118, 72], peak: [98, 90, 76], water: [62, 92, 84], bog: [74, 82, 58] },
    tree: ['#6d7a35', '#a8892f', 'rgba(255,226,130,.5)'], grass: 'rgba(226,206,120,.6)', hill: '#a8955a', rock: ['#7a6f5c', '#c6b48c'], shore: '#d9c58a', skirt: '#23231a',
  },
};

/** The land is drawn once, at a fixed size, and then only moved and scaled. */
function paintLand(land: Land): { img: HTMLCanvasElement; s: number; ox: number; oy: number } {
  const s = 56;
  const pad = 1.6;
  const w = (land.cols * 1.5 + 0.5 + pad * 2) * s;
  const h = ((land.rows + 0.5) * Math.sqrt(3) + pad * 2) * s;
  const img = document.createElement('canvas');
  img.width = Math.ceil(w);
  img.height = Math.ceil(h);
  const c = img.getContext('2d')!;
  const ox = (1 + pad) * s;
  const oy = (Math.sqrt(3) / 2 + pad) * s;
  c.translate(ox, oy);
  const rng = createRng(land.seed + 77);
  const look = MOODS[land.mood];
  const at = (q: Hex) => {
    const p = hexToPixel(q, s);
    return [p.x, p.y] as const;
  };
  // A soft dark skirt, so the land sits in the page and not on it.
  c.fillStyle = look.skirt;
  for (const q of land.list) {
    const [x, y] = at(q);
    hexPath(c, x, y + s * 0.16, s * 1.1);
    c.fill();
  }
  const base = look.ground;
  for (const q of land.list) {
    const [x, y] = at(q);
    const g = groundAt(land, q);
    const n = (rng() - 0.5) * 12 - (rowOf(q) / land.rows - 0.5) * 10;
    const [r, gg, b] = base[g];
    c.fillStyle = `rgb(${r + n},${gg + n},${b + n * 0.6})`;
    hexPath(c, x, y, s * 1.01);
    c.fill();
  }
  // Mottled ground.
  for (const q of land.list) {
    const [x, y] = at(q);
    const g = groundAt(land, q);
    if (g === 'water') continue;
    for (let i = 0; i < 9; i++) {
      const a = rng() * 6.3;
      const d = Math.sqrt(rng()) * s * 0.85;
      c.fillStyle = rng() > 0.5 ? 'rgba(214,214,130,.09)' : 'rgba(20,40,20,.10)';
      c.beginPath();
      c.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, s * (0.08 + rng() * 0.16), s * (0.05 + rng() * 0.08), 0, 0, 7);
      c.fill();
    }
  }
  // Shores.
  for (const q of land.list) {
    if (groundAt(land, q) !== 'water') continue;
    const [x, y] = at(q);
    neighbors(q).forEach((n, d) => {
      if (land.cells.get(hexKey(n)) === 'water') return;
      const [ax, ay] = HEX[d];
      const [bx, by] = HEX[(d + 1) % 6];
      c.lineCap = 'round';
      c.strokeStyle = look.shore;
      c.lineWidth = s * 0.16;
      c.beginPath();
      c.moveTo(x + ax * s, y + ay * s);
      c.lineTo(x + bx * s, y + by * s);
      c.stroke();
      c.strokeStyle = 'rgba(190,235,225,.55)';
      c.lineWidth = s * 0.05;
      c.beginPath();
      c.moveTo(x + ax * s * 0.86, y + ay * s * 0.86);
      c.lineTo(x + bx * s * 0.86, y + by * s * 0.86);
      c.stroke();
    });
    c.strokeStyle = 'rgba(190,235,225,.4)';
    c.lineWidth = s * 0.04;
    for (let i = 0; i < 2; i++) {
      const px = x + (rng() - 0.5) * s * 0.7;
      const py = y + (rng() - 0.5) * s * 0.7;
      c.beginPath();
      c.moveTo(px - s * 0.2, py);
      c.quadraticCurveTo(px, py - s * 0.08, px + s * 0.2, py);
      c.stroke();
    }
  }
  c.strokeStyle = 'rgba(18,28,18,.28)';
  c.lineWidth = 1.6;
  for (const q of land.list) {
    const [x, y] = at(q);
    hexPath(c, x, y, s);
    c.stroke();
  }
  const ink = '#1f2a1c';
  for (const q of [...land.list].sort((a, b) => at(a)[1] - at(b)[1])) {
    const [x, y] = at(q);
    const g = groundAt(land, q);
    if (g === 'wood') {
      const spots = Array.from({ length: 5 }, () => [(rng() - 0.5) * 1.25, (rng() - 0.5) * 1.05]).sort((a, b) => a[1] - b[1]);
      for (const [dx, dy] of spots) {
        const tx = x + dx * s;
        const ty = y + dy * s;
        const r = s * (0.2 + rng() * 0.08);
        c.fillStyle = 'rgba(10,20,10,.3)';
        c.beginPath();
        c.ellipse(tx, ty, r, r * 0.4, 0, 0, 7);
        c.fill();
        c.fillStyle = rng() > 0.4 ? look.tree[0] : look.tree[1];
        c.strokeStyle = ink;
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(tx, ty - r * 0.9, r * 0.85, r, 0, 0, 7);
        c.fill();
        c.stroke();
        c.fillStyle = look.tree[2];
        c.beginPath();
        c.ellipse(tx - r * 0.22, ty - r * 1.3, r * 0.42, r * 0.34, 0, 0, 7);
        c.fill();
      }
    } else if (g === 'hill') {
      for (const [dx, dy, w] of [[-0.25, 0.05, 0.5], [0.28, 0.32, 0.45]]) {
        c.fillStyle = look.hill;
        c.strokeStyle = ink;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x + (dx - w) * s, y + dy * s);
        c.quadraticCurveTo(x + dx * s, y + (dy - w * 1.3) * s, x + (dx + w) * s, y + dy * s);
        c.fill();
        c.stroke();
        c.strokeStyle = 'rgba(230,226,150,.6)';
        c.beginPath();
        c.moveTo(x + (dx - w * 0.5) * s, y + (dy - w * 0.42) * s);
        c.quadraticCurveTo(x + (dx - 0.05) * s, y + (dy - w * 0.72) * s, x + (dx + 0.12) * s, y + (dy - w * 0.6) * s);
        c.stroke();
      }
    } else if (g === 'peak') {
      for (const [dx, dy, w, h] of [[-0.3, 0.15, 0.42, 0.9], [0.3, 0.25, 0.4, 0.75], [0, 0.5, 0.45, 0.85]]) {
        c.fillStyle = look.rock[0];
        c.strokeStyle = ink;
        c.lineWidth = 2.4;
        c.beginPath();
        c.moveTo(x + (dx - w) * s, y + dy * s);
        c.lineTo(x + dx * s, y + (dy - h) * s);
        c.lineTo(x + (dx + w) * s, y + dy * s);
        c.closePath();
        c.fill();
        c.stroke();
        c.fillStyle = look.rock[1];
        c.beginPath();
        c.moveTo(x + (dx - w * 0.6) * s, y + (dy - h * 0.35) * s);
        c.lineTo(x + dx * s, y + (dy - h * 0.95) * s);
        c.lineTo(x + (dx + 0.04) * s, y + (dy - h * 0.4) * s);
        c.fill();
      }
    } else if (g === 'bog') {
      for (let i = 0; i < 6; i++) {
        const px = x + (rng() - 0.5) * s * 1.2;
        const py = y + (rng() - 0.5) * s;
        c.fillStyle = 'rgba(40,70,66,.7)';
        c.beginPath();
        c.ellipse(px, py, s * 0.2, s * 0.08, 0, 0, 7);
        c.fill();
        c.strokeStyle = '#aab567';
        c.lineWidth = 2.4;
        for (const k of [-0.07, 0, 0.07]) {
          c.beginPath();
          c.moveTo(px + k * s, py);
          c.lineTo(px + k * 1.7 * s, py - s * 0.26);
          c.stroke();
        }
      }
    } else if (g === 'plain') {
      for (let i = 0; i < 2; i++) {
        if (rng() > 0.55) continue;
        const px = x + (rng() - 0.5) * s * 1.2;
        const py = y + (rng() - 0.5) * s * 1.1;
        c.strokeStyle = look.grass;
        c.lineWidth = 2;
        for (const k of [-0.06, 0, 0.06]) {
          c.beginPath();
          c.moveTo(px, py);
          c.lineTo(px + k * s, py - s * 0.12);
          c.stroke();
        }
      }
    }
  }
  return { img, s, ox, oy };
}

export function Stage({ scene, fx, onTap, speed = 1, focus }: { scene: Scene; fx: Fx; onTap?(h: Hex): void; speed?: number; focus?: Hex | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef({ scene, onTap, speed, fx });
  now.current = { scene, onTap, speed, fx };
  const cam = useRef({ x: 0, y: 0, zoom: 1, fit: 20, w: 0, h: 0, moved: false });

  useEffect(() => {
    const cv = ref.current!;
    const c = cv.getContext('2d')!;
    const shown = new Map<string, Shown>();
    let bodies: { id: string; kind: Kind; x: number; y: number; flip: number; big: number }[] = [];
    let painted: { land: Land; art: ReturnType<typeof paintLand> } | null = null;
    let raf = 0;
    /** People who ask their device for less motion get the words, without the shaking and leaning. */
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const K = cam.current;
    const mid = (l: Land) => ({ x: ((l.cols - 1) * 1.5) / 2, y: ((l.rows - 0.5) * Math.sqrt(3)) / 2 - 0.4 });
    const measure = () => {
      const box = cv.getBoundingClientRect();
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      K.w = box.width;
      K.h = box.height;
      cv.width = Math.round(box.width * dpr);
      cv.height = Math.round(box.height * dpr);
      const l = now.current.scene.land;
      K.fit = Math.max(8, Math.min(box.width / (l.cols * 1.5 + 0.9), (box.height - HEAD) / ((l.rows + 0.5) * Math.sqrt(3) + 0.9)));
      if (!K.moved) Object.assign(K, mid(l));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(cv);
    measure();

    const frame = (ms: number) => {
      raf = requestAnimationFrame(frame);
      if (!K.w) return;
      const { scene: sc, fx: f, speed: sp } = now.current;
      if (painted?.land !== sc.land) {
        painted = { land: sc.land, art: paintLand(sc.land) };
        shown.clear();
        bodies = [];
        measure();
      }
      const dpr = cv.width / K.w;
      // Lean toward a big moment, and back.
      const mo = f.scene && ms < f.scene.born + f.scene.life ? f.scene : null;
      const mk = mo ? Math.max(0, (ms - mo.born) / mo.life) : 0;
      const lean = mo && !calm ? Math.min(1, mk / 0.12) * Math.min(1, (1 - mk) / 0.25) : 0;
      const s = K.fit * K.zoom * (1 + lean * ((mo?.life ?? 0) > 1200 ? 0.55 : 0.28));
      const eye = mo ? XY(mo.at) : { x: K.x, y: K.y };
      const ex = K.x + (eye.x - K.x) * lean * 0.75;
      const ey = K.y + (eye.y - 0.6 - K.y) * lean * 0.75;
      const t = ms / 1000;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, K.w, K.h);
      f.shake *= 0.88;
      const q = calm ? 0 : f.shake * s * 0.35;
      c.translate(K.w / 2 - ex * s + Math.sin(ms * 0.09) * q, (K.h + HEAD) / 2 - ey * s + Math.cos(ms * 0.11) * q);
      const a = painted.art;
      const z = s / a.s;
      c.drawImage(a.img, -a.ox * z, -a.oy * z, a.img.width * z, a.img.height * z);

      for (const tint of sc.tints) {
        const p = hexToPixel(tint.at, s);
        hexPath(c, p.x, p.y, s * 0.94);
        if (tint.fill) {
          c.fillStyle = tint.fill;
          c.fill();
        }
        if (tint.line) {
          c.strokeStyle = tint.line;
          c.lineWidth = Math.max(1.5, s * 0.07);
          c.stroke();
        }
        if (tint.sign === 'danger') {
          c.save();
          c.clip();
          c.strokeStyle = `rgba(255,128,64,${0.6 + Math.sin(t * 4) * 0.15})`;
          c.lineWidth = s * 0.12;
          for (let i = -3; i < 4; i++) {
            const o = i * s * 0.42 + ((t * 0.25) % 1) * s * 0.42;
            c.beginPath();
            c.moveTo(p.x + o - s, p.y + s);
            c.lineTo(p.x + o + s, p.y - s);
            c.stroke();
          }
          c.restore();
        } else if (tint.sign === 'dot') {
          c.fillStyle = 'rgba(255,248,220,.8)';
          c.beginPath();
          c.arc(p.x, p.y, s * 0.12, 0, 7);
          c.fill();
        }
      }
      for (const tr of sc.trails) {
        if (tr.path.length < 2) continue;
        c.strokeStyle = tr.color;
        c.lineWidth = Math.max(2, s * 0.14);
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.setLineDash(tr.dash ? [s * 0.3, s * 0.35] : []);
        c.lineDashOffset = -t * s * 0.5;
        c.beginPath();
        tr.path.forEach((h, i) => {
          const p = hexToPixel(h, s);
          if (i) c.lineTo(p.x, p.y);
          else c.moveTo(p.x, p.y);
        });
        c.stroke();
        c.setLineDash([]);
        const e = hexToPixel(tr.path[tr.path.length - 1], s);
        const b = hexToPixel(tr.path[tr.path.length - 2], s);
        const g = Math.atan2(e.y - b.y, e.x - b.x);
        c.fillStyle = tr.color;
        c.beginPath();
        for (const o of [0, 2.5, -2.5]) c.lineTo(e.x + Math.cos(g + o) * s * 0.34, e.y + Math.sin(g + o) * s * 0.34);
        c.fill();
      }

      // Fallen giants stay where they dropped, and the grass takes them.
      for (const d of bodies) {
        c.save();
        c.translate(d.x * s, (d.y + 0.34) * s);
        c.fillStyle = 'rgba(12,16,10,.4)';
        c.beginPath();
        c.ellipse(-0.5 * d.flip * s, 0, 1.15 * s, 0.4 * s, 0, 0, 7);
        c.fill();
        c.scale(d.big * s * d.flip, d.big * s);
        c.globalAlpha = 0.8;
        c.rotate(-1.35);
        drawFigure(c, d.kind, { t: 0, walking: false, strike: 0, broken: ['head', 'arms', 'back'], side: 'none', steered: false });
        c.restore();
      }

      const live = new Set<string>();
      for (const u of sc.actors) {
        live.add(u.id);
        const to = XY(u.at);
        let v = shown.get(u.id);
        if (!v) shown.set(u.id, (v = { ...to, from: to, to, start: ms, flip: u.mirror ? -1 : 1, last: u, gone: 0 }));
        if (v.to.x !== to.x || v.to.y !== to.y) {
          v.from = { x: v.x, y: v.y };
          v.to = to;
          v.start = ms;
        }
        v.last = u;
        v.gone = 0;
        if (u.face !== undefined && u.face !== 1 && u.face !== 4) v.flip = u.face === 0 || u.face === 5 ? 1 : -1;
      }
      for (const [id, v] of shown) if (!live.has(id)) v.gone ||= ms;
      const list = [...shown.entries()];
      for (const [, v] of list) {
        const far = Math.max(0.3, Math.hypot(v.to.x - v.from.x, v.to.y - v.from.y) / Math.sqrt(3));
        const k = Math.min(1, (ms - v.start) / (((v.last.pace ?? 0.16) * 1000 * far) / sp));
        v.x = v.from.x + (v.to.x - v.from.x) * k;
        v.y = v.from.y + (v.to.y - v.from.y) * k;
      }
      list.sort((m, n) => (m[1].last.flat ? 0 : 1) - (n[1].last.flat ? 0 : 1) || m[1].y - n[1].y);
      for (const [id, v] of list) {
        const u = v.last;
        const giant = GIANTS.has(u.kind);
        const goneFor = v.gone ? (ms - v.gone) / (giant ? 1500 : 500) : 0;
        if (goneFor >= 1) {
          if (giant) bodies.push({ id, kind: u.kind, x: v.x, y: v.y, flip: v.flip, big: u.size ?? 1.18 });
          shown.delete(id);
          continue;
        }
        const big = (u.size ?? (giant ? 1.18 : u.flat ? 0.88 : 0.98)) * s;
        const x = v.x * s;
        const y = (v.y + (giant ? 0.34 : 0.26)) * s;
        if (!u.flat && u.side !== 'none') {
          c.fillStyle = 'rgba(12,16,10,.38)';
          c.beginPath();
          c.ellipse(x, y, big * (giant ? 0.78 : 0.55), big * (giant ? 0.3 : 0.2), 0, 0, 7);
          c.fill();
          c.strokeStyle = u.picked ? '#fff3d6' : teamColor(u.side);
          c.lineWidth = Math.max(1.5, s * (u.picked ? 0.11 : 0.07));
          c.stroke();
          if (u.face !== undefined && giant) {
            // The front, as a wedge on the ground.
            const g = Math.PI / 6 + (u.face * Math.PI) / 3;
            c.fillStyle = teamColor(u.side);
            c.beginPath();
            c.moveTo(x + Math.cos(g) * big * 1.02, y + Math.sin(g) * big * 0.58);
            for (const o of [-0.38, 0.38]) c.lineTo(x + Math.cos(g + o) * big * 0.78, y + Math.sin(g + o) * big * 0.36);
            c.fill();
          }
        }
        const st = f.strikes.get(id);
        const sk = st ? Math.min(1, (ms - st) / (420 / sp)) : 1;
        const moving = v.x !== v.to.x || v.y !== v.to.y;
        c.save();
        c.translate(x, y);
        c.scale(big * v.flip, big);
        if (goneFor) {
          if (giant) {
            // It sways, then drops hard.
            const g = Math.max(0, goneFor - 0.3) / 0.35;
            c.rotate(goneFor < 0.3 ? Math.sin(goneFor * 40) * 0.09 : -Math.min(1, g * g) * 1.35);
          } else {
            c.globalAlpha = goneFor > 0.6 ? (1 - goneFor) / 0.4 : 1;
            c.rotate(-Math.min(1, goneFor * 1.8) * 1.3);
          }
        } else if (u.done) c.globalAlpha = 0.62;
        drawFigure(c, u.kind, {
          t: t + (id.charCodeAt(id.length - 1) % 7),
          walking: moving,
          strike: sk < 1 ? Math.sin(sk * Math.PI) : 0,
          broken: u.broken ?? [],
          side: u.side,
          steered: !!u.steered,
          built: u.built,
        });
        if (u.rings && !v.gone)
          for (const part of u.rings) {
            const [px, py] = partSpot[u.kind][part];
            const on = part === u.aim;
            for (const [w, col] of [[on ? 0.17 : 0.1, '#1b1512'], [on ? 0.09 : 0.05, on ? '#ff5a3c' : '#ffe08a']] as const) {
              c.beginPath();
              c.arc(px, py, on ? 0.25 + Math.sin(t * 6) * 0.03 : 0.15, 0, 7);
              c.lineWidth = w;
              c.strokeStyle = col;
              c.stroke();
            }
          }
        c.restore();
        if (!v.gone) {
          const top = y - heightOf(u.kind) * big - s * 0.12;
          if (u.hp !== undefined && u.hp < 1.001 && (u.hp < 0.999 || !u.flat)) {
            const w = s * (giant ? 1.1 : 0.8);
            const h = Math.max(4, s * 0.13);
            c.fillStyle = '#1b1512';
            c.fillRect(x - w / 2 - 1, top - 1, w + 2, h + 2);
            c.fillStyle = '#5b4a3a';
            c.fillRect(x - w / 2, top, w, h);
            c.fillStyle = teamColor(u.side);
            c.fillRect(x - w / 2, top, w * Math.max(0, u.hp), h);
          }
          if (u.threat) {
            const fs = Math.max(11, s * 0.36);
            c.font = `800 ${fs}px system-ui, sans-serif`;
            c.textAlign = 'center';
            const tw = c.measureText(u.threat).width + fs * 0.6;
            const ty = y + s * 0.5;
            c.fillStyle = '#1b1512';
            c.fillRect(x - tw / 2 - 1, ty - fs * 0.92 - 1, tw + 2, fs * 1.15 + 2);
            c.fillStyle = u.side === 'foe' ? '#2f8f83' : '#e0482a';
            c.fillRect(x - tw / 2, ty - fs * 0.92, tw, fs * 1.15);
            c.fillStyle = '#fff8e6';
            c.fillText(u.threat, x, ty);
          }
          if (u.tag) {
            const fs = Math.max(10, s * 0.3);
            c.font = `700 ${fs}px system-ui, sans-serif`;
            c.textAlign = 'center';
            c.lineWidth = fs * 0.3;
            c.lineJoin = 'round';
            c.strokeStyle = '#1b1512';
            c.strokeText(u.tag, x, top - fs * 0.35);
            c.fillStyle = '#fff3d6';
            c.fillText(u.tag, x, top - fs * 0.35);
          }
        }
      }
      f.bits = f.bits.filter((b) => ms < b.born + b.life / sp);
      for (const b of f.bits) if (ms >= b.born) b.draw(c, ((ms - b.born) * sp) / b.life, s);
      if (mo) {
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        const bigOne = mo.life > 1200;
        if (bigOne && mk < 0.09 && !calm) {
          c.fillStyle = `rgba(255,244,214,${0.3 * (1 - mk / 0.09)})`;
          c.fillRect(0, 0, K.w, K.h);
        }
        const edge = c.createRadialGradient(K.w / 2, K.h / 2, Math.min(K.w, K.h) * 0.3, K.w / 2, K.h / 2, Math.max(K.w, K.h) * 0.7);
        edge.addColorStop(0, 'rgba(10,6,4,0)');
        edge.addColorStop(1, `rgba(10,6,4,${0.75 * lean})`);
        c.fillStyle = edge;
        c.fillRect(0, 0, K.w, K.h);
        const fs = Math.min(K.w / (mo.words.length * 0.56), bigOne ? 54 : 38) * (mk < 0.1 ? 1.5 - mk * 5 : 1);
        const y = K.h * 0.86;
        c.globalAlpha = Math.min(1, mk / 0.12) * Math.min(1, (1 - mk) / 0.25);
        c.fillStyle = 'rgba(14,9,7,.78)';
        c.fillRect(0, y - fs * 1.05, K.w, fs * (mo.sub ? 1.95 : 1.45));
        c.textAlign = 'center';
        c.fillStyle = mo.color;
        c.font = `800 ${fs}px Georgia, serif`;
        c.fillText(mo.words, K.w / 2, y);
        if (mo.sub) {
          c.fillStyle = '#fff3d6';
          c.font = `650 ${Math.min(15, K.w / (mo.sub.length * 0.52))}px system-ui, sans-serif`;
          c.fillText(mo.sub, K.w / 2, y + fs * 0.2 + 16);
        }
        c.globalAlpha = 1;
      }
    };
    raf = requestAnimationFrame(frame);

    // Camera and taps.
    const down = new Map<number, { x: number; y: number }>();
    let start = { x: 0, y: 0 };
    let far = false;
    let pinch = 0;
    const clampCam = () => {
      const l = now.current.scene.land;
      K.x = Math.max(0, Math.min((l.cols - 1) * 1.5, K.x));
      K.y = Math.max(0, Math.min(l.rows * Math.sqrt(3), K.y));
    };
    const zoomAt = (px: number, py: number, by: number) => {
      const box = cv.getBoundingClientRect();
      const dx = px - box.left - K.w / 2;
      const dy = py - box.top - (K.h + HEAD) / 2;
      const old = K.fit * K.zoom;
      K.zoom = Math.max(1, Math.min(3.5, K.zoom * by));
      const s = K.fit * K.zoom;
      K.x += dx / old - dx / s;
      K.y += dy / old - dy / s;
      K.moved = K.zoom > 1.01;
      if (!K.moved) Object.assign(K, mid(now.current.scene.land));
      clampCam();
    };
    const onDown = (e: PointerEvent) => {
      if (down.size === 0) {
        start = { x: e.clientX, y: e.clientY };
        far = false;
      } else far = true;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = 0;
      try {
        cv.setPointerCapture(e.pointerId);
      } catch {
        // A synthetic pointer cannot be captured.
      }
    };
    const onMove = (e: PointerEvent) => {
      const old = down.get(e.pointerId);
      if (!old) return;
      const s = K.fit * K.zoom;
      if (down.size === 1) {
        if (!far && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 9) far = true;
        if (far && K.zoom > 1.01) {
          K.x -= (e.clientX - old.x) / s;
          K.y -= (e.clientY - old.y) / s;
          clampCam();
        }
      }
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 2) {
        const [m, n] = [...down.values()];
        const d = Math.hypot(m.x - n.x, m.y - n.y);
        if (pinch) zoomAt((m.x + n.x) / 2, (m.y + n.y) / 2, d / pinch);
        pinch = d;
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!down.delete(e.pointerId)) return;
      pinch = 0;
      if (far || e.type === 'pointercancel') return;
      const box = cv.getBoundingClientRect();
      const s = K.fit * K.zoom;
      const px = (e.clientX - box.left - K.w / 2) / s + K.x;
      const py = (e.clientY - box.top - (K.h + HEAD) / 2) / s + K.y;
      const qq = px / 1.5;
      let h = hexRound(qq, py / Math.sqrt(3) - qq / 2);
      const { scene: sc, onTap: tap } = now.current;
      const taken = sc.actors.some((u) => hexKey(u.at) === hexKey(h)) || sc.tints.some((n) => n.tap && hexKey(n.at) === hexKey(h));
      if (!taken) {
        // Giants stand taller than their hex, so a tap on the body counts too.
        const over = sc.actors.find((u) => {
          const p = XY(u.at);
          return !u.flat && Math.abs(px - p.x) < 0.7 && py < p.y + 0.3 && py > p.y - heightOf(u.kind);
        });
        if (over) h = over.at;
      }
      if (sc.land.cells.has(hexKey(h))) tap?.(h);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0014));
    };
    const off = new AbortController();
    const on = { signal: off.signal };
    cv.addEventListener('pointerdown', onDown, on);
    cv.addEventListener('pointermove', onMove, on);
    cv.addEventListener('pointerup', onUp, on);
    cv.addEventListener('pointercancel', onUp, on);
    cv.addEventListener('wheel', onWheel, { passive: false, signal: off.signal });
    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
      off.abort();
    };
  }, []);

  useEffect(() => {
    if (!focus || cam.current.zoom <= 1.01) return;
    const p = XY(focus);
    cam.current.x = p.x;
    cam.current.y = p.y;
  }, [focus]);

  return <canvas ref={ref} className="battle-canvas" />;
}

/** One figure drawn still, for buttons and cards. */
export function Portrait({ kind, side, size = 44, broken, steered, aim, ring }: { kind: Kind; side: Side; size?: number; broken?: PartId[]; steered?: boolean; aim?: PartId | null; ring?: PartId[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = (broken ?? []).join() + (aim ?? '') + (ring ?? []).join();
  useEffect(() => {
    const cv = ref.current!;
    const d = 2.5;
    cv.width = size * d;
    cv.height = size * d;
    const c = cv.getContext('2d')!;
    c.scale(d, d);
    const h = heightOf(kind) + 0.25;
    const s = size / Math.max(h, GIANTS.has(kind) ? 2.35 : 1.7);
    c.translate(size * (GIANTS.has(kind) ? 0.46 : 0.5), size * 0.94 - (size - h * s) * 0.3);
    c.scale(s, s);
    drawFigure(c, kind, { t: 0.4, walking: false, strike: 0, broken: broken ?? [], side, steered: !!steered });
    for (const p of ring ?? []) {
      const [x, y] = partSpot[kind][p];
      c.beginPath();
      c.arc(x, y, p === aim ? 0.24 : 0.16, 0, 7);
      c.lineWidth = p === aim ? 0.09 : 0.05;
      c.strokeStyle = p === aim ? '#fff3d6' : '#ffb35c';
      c.stroke();
    }
  }, [kind, side, size, steered, key]);
  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden="true" />;
}
