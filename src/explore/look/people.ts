import { alpha, shade } from './color';
import { TAU, dot, fret, groundShadow, leaf, line, lit, poly, soft, steps, type Ctx, type P2 } from './kit';
import type { Pal, PlaceId, Style } from './places';

// The walker and one animal for each kind of place. Feet at 0, 0. Every style uses the same figures:
// A shades them, B lays them on round tokens, C stands them up as cards.

function piece(g: Ctx, style: Style, pts: readonly P2[], color: string, round = false): void {
  if (round) soft(g, pts);
  else poly(g, pts);
  if (style === 'guide') {
    const ys = pts.map((q) => q[1]);
    g.fillStyle = lit(g, -0.3, Math.min(...ys), 0.3, Math.max(...ys), color, 0.07, 0.09);
  } else g.fillStyle = color;
  g.fill();
}

/** Everything drawn by `body` gets a pale rim, so it stands out on any ground. */
export function rimmed(g: Ctx, rim: string, width: number, body: (g: Ctx) => void, card?: string): void {
  const k = g.getTransform();
  const c = document.createElement('canvas');
  c.width = g.canvas.width;
  c.height = g.canvas.height;
  const h = c.getContext('2d')!;
  h.setTransform(k);
  body(h);
  const flat = document.createElement('canvas');
  flat.width = c.width;
  flat.height = c.height;
  const f = flat.getContext('2d')!;
  f.drawImage(c, 0, 0);
  f.globalCompositeOperation = 'source-in';
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const d = width * k.a;
  if (card) {
    // The thickness of the card, seen from its left.
    f.fillStyle = card;
    f.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 16; i++) g.drawImage(flat, Math.cos((i / 16) * TAU) * d + d * 1.5, Math.sin((i / 16) * TAU) * d + d * 0.5);
  }
  f.fillStyle = rim;
  f.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 16; i++) g.drawImage(flat, Math.cos((i / 16) * TAU) * d, Math.sin((i / 16) * TAU) * d);
  g.drawImage(c, 0, 0);
  g.restore();
}

/** In paper cut, figures lie flat on a round sheet, like a piece in a board game. */
export function token(g: Ctx, p: Pal, rim: string, face: string): void {
  const k = g.getTransform().a;
  const ring = (r: number, n: number, fill: string, lift: number) => {
    g.save();
    g.shadowColor = alpha(p.shadow, 0.75);
    g.shadowBlur = lift * k * 1.3;
    g.shadowOffsetY = lift * k;
    g.fillStyle = fill;
    g.beginPath();
    for (let i = 0; i <= n * 2; i++) {
      const a = (i / (n * 2)) * TAU;
      const d = i % 2 ? r * 0.93 : r;
      g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    g.fill();
    g.restore();
  };
  ring(0.84, 24, rim, 0.09);
  ring(0.7, 40, face, 0.02);
  for (let i = 0; i < 16; i++) dot(g, Math.cos((i / 16) * TAU) * 0.62, Math.sin((i / 16) * TAU) * 0.62, 0.025, rim);
}

/** The round foot a standing card is slotted into. */
function stand(g: Ctx, p: Pal, rim: string): void {
  groundShadow(g, 0.14, 0.1, 0.72, 0.36, p.shadow, 0.6);
  dot(g, 0, 0.07, 0.54, shade(rim, -0.16), 0.52);
  dot(g, 0, 0, 0.54, rim, 0.52);
  dot(g, 0, 0, 0.42, p.w > 0.5 ? p.ink : p.line, 0.52);
}

export function heroBase(g: Ctx, style: Style, p: Pal): void {
  if (style === 'paper') return token(g, p, p.accent, p.w > 0.5 ? p.ink : p.line);
  if (style === 'stage') return stand(g, p, p.accent);
  const sq = 0.5;
  groundShadow(g, 0.05, 0.06, 0.62, 0.32, p.shadow, 0.6);
  dot(g, 0, 0, 0.5, p.accent, sq);
  dot(g, 0, 0, 0.42, shade(p.ground, -0.12), sq);
}

export function hero(g: Ctx, style: Style, p: Pal, step: number): void {
  const cape = '#d79a36';
  const s = Math.sin(step * Math.PI);
  const swing = step ? s * 0.12 : 0;
  rimmed(g, '#fff3cf', 0.035, (h) => {
    // Spear behind.
    line(h, [[0.36, 0.02], [0.4, -1.42]], '#6b4a30', 0.045);
    leaf(h, 0.4, -1.36, -Math.PI / 2, 0.36, 0.1, style === 'guide' ? shade(p.leaf, 0.12) : p.accent2);
    line(h, [[0.4, -1.36], [0.4, -1.64]], alpha('#fff3cf', 0.6), 0.02);
    piece(h, style, [[0.36, -1.2], [0.5, -1.02], [0.42, -0.98], [0.36, -1.12]], '#c8452e');
    // Cape.
    piece(h, style, [[-0.1, -1.02], [0.16, -1.02], [0.24, -0.5], [0.12, -0.28], [-0.24, -0.16 + swing * 0.3], [-0.58, -0.2 - swing], [-0.42, -0.6]], cape);
    if (style === 'guide') for (let i = 0; i < 3; i++) line(h, [[-0.06 + i * 0.03, -0.9], [-0.42 + i * 0.16, -0.24]], alpha('#8a5518', 0.5), 0.022);
    fret(h, -0.33, -0.34, 0.15, '#fff0c0');
    fret(h, -0.13, -0.32, 0.13, '#fff0c0');
    // Legs, tunic, belt.
    piece(h, style, [[-0.1, -0.5], [0.05, -0.5], [0.0 - swing, -0.02], [-0.13 - swing, -0.02]], '#54432f');
    piece(h, style, [[0.03, -0.5], [0.19, -0.5], [0.2 + swing, 0.02], [0.07 + swing, 0.02]], '#66513a');
    piece(h, style, [[-0.17 - swing, -0.05], [0.0 - swing, -0.09], [0.04 - swing, 0.03], [-0.15 - swing, 0.04]], '#3a2b20');
    piece(h, style, [[0.05 + swing, -0.02], [0.2 + swing, -0.05], [0.27 + swing, 0.06], [0.05 + swing, 0.07]], '#3a2b20');
    piece(h, style, [[-0.1, -1.0], [0.17, -1.0], [0.21, -0.45], [-0.13, -0.42]], '#e9dcbc');
    line(h, [[-0.12, -0.64], [0.19, -0.66]], '#8f3d2a', 0.055);
    line(h, [[0.12, -0.92], [0.24, -0.74], [0.37, -0.82]], '#b47a52', 0.075);
    // Head and hair.
    piece(h, style, [[-0.24, -1.3], [-0.12, -1.46], [0.08, -1.47], [0.13, -1.3], [0.02, -1.12], [-0.16, -1.05], [-0.32, -0.94], [-0.26, -1.12]], '#33251f', true);
    piece(h, style, [[0.0, -1.34], [0.14, -1.35], [0.19, -1.24], [0.16, -1.1], [0.05, -1.04], [-0.02, -1.14]], '#b9805a', true);
    dot(h, 0.12, -1.23, 0.018, '#241a16');
    line(h, [[-0.08, -1.36], [0.14, -1.32]], '#c8452e', 0.045);
  }, style === 'stage' ? '#a5835a' : undefined);
}

type Beast = 'boar' | 'otter' | 'lynx' | 'heron' | 'goat' | 'lizard' | 'crab' | 'moth' | 'beetle';
const BEASTS: Record<PlaceId, Beast> = { orchard: 'boar', stream: 'otter', thicket: 'lynx', reeds: 'heron', quarry: 'goat', ruins: 'lizard', springs: 'crab', silk: 'moth', hive: 'beetle' };
export const BEAST_NAMES: Record<PlaceId, string> = {
  orchard: 'A masked boar, rooting for windfalls',
  stream: 'A masked otter, watching the water',
  thicket: 'A masked lynx, waiting',
  reeds: 'A masked heron, standing on one leg',
  quarry: 'A masked goat, up where it should not be',
  ruins: 'A masked lizard, sunning on a wall',
  springs: 'A masked crab, pink from the heat',
  silk: 'A masked moth, big as a door',
  hive: 'A masked beetle, sticky to the knees',
};
export const flies = (id: PlaceId) => id === 'silk';

function mask(g: Ctx, style: Style, p: Pal, x: number, y: number, s: number): void {
  piece(g, style, [[x - 0.24 * s, y - 0.3 * s], [x, y - 0.42 * s], [x + 0.24 * s, y - 0.3 * s], [x + 0.16 * s, y + 0.12 * s], [x, y + 0.48 * s], [x - 0.16 * s, y + 0.12 * s]], p.bone);
  for (const d of [-1, 1]) {
    poly(g, [[x + d * 0.04 * s, y], [x + d * 0.17 * s, y - 0.12 * s], [x + d * 0.15 * s, y + 0.04 * s]]);
    g.fillStyle = p.ink;
    g.fill();
  }
  line(g, [[x, y - 0.3 * s], [x, y + 0.3 * s]], alpha(p.face, 0.7), 0.025 * s);
  if (p.w > 0.3) steps(g, x, y - 0.26 * s, 0.16 * s, p.accent);
}

export function beast(out: Ctx, id: PlaceId, style: Style, p: Pal, beat: number): void {
  let g = out;
  const kind = BEASTS[id];
  const hide = shade(p.w > 0.5 ? p.face : '#5c4a3c', p.w > 0.5 ? -0.08 : 0);
  const glyph = p.w > 0.3 ? p.glyph : p.accent;
  if (style === 'paper') {
    token(g, p, p.leaf, p.w > 0.5 ? shade(p.ink, 0.1) : p.bone);
    g.translate(0, 0.42);
    g.scale(0.78, 0.78);
  } else if (style === 'stage' && kind !== 'moth') stand(g, p, p.leaf);
  else if (kind !== 'moth') groundShadow(g, 0, 0.04, 0.75, 0.24, p.shadow, 0.5);
  else groundShadow(g, 0, 0.1, 0.6, 0.2, p.shadow, 0.3);
  const legs = (xs: readonly number[], h: number, wide = 0.1, color = shade(hide, -0.06)) => xs.forEach((x) => piece(g, style, [[x - wide * 0.7, -h], [x + wide * 0.7, -h], [x + wide * 0.45, 0.02], [x - wide * 0.45, 0.02]], color));
  rimmed(g, p.line, 0.026, (h) => {
    g = h;
    switch (kind) {
      case 'boar':
        legs([-0.24, -0.02, 0.38, 0.54], 0.36);
        for (let i = 0; i < 9; i++) leaf(g, -0.25 + i * 0.11, -0.72 - Math.sin(i / 2.7) * 0.12, -Math.PI / 2 + 0.55, 0.3, 0.06, shade(hide, -0.06));
        piece(g, style, [[-0.45, -0.75], [-0.05, -0.98], [0.5, -0.82], [0.72, -0.5], [0.6, -0.24], [0, -0.2], [-0.42, -0.3]], hide, true);
        fret(g, 0.16, -0.56, 0.3, glyph);
        fret(g, 0.44, -0.5, 0.2, glyph);
        mask(g, style, p, -0.42, -0.5, 0.75);
        for (const d of [-1, 1]) line(g, [[-0.42 + d * 0.08, -0.26], [-0.42 + d * 0.22, -0.28], [-0.42 + d * 0.24, -0.44]], p.bone, 0.05);
        break;
      case 'otter':
        piece(g, style, [[0.3, -0.18], [0.85, -0.1], [0.95, 0.02], [0.3, 0.02]], shade(hide, -0.05), true);
        piece(g, style, [[-0.3, -0.95], [0.02, -0.98], [0.2, -0.6], [0.5, -0.3], [0.5, 0.04], [-0.28, 0.06], [-0.28, -0.5]], hide, true);
        piece(g, style, [[-0.22, -0.6], [0.02, -0.6], [0.1, -0.1], [-0.2, -0.06]], shade(p.bone, -0.05), true);
        fret(g, 0.26, -0.25, 0.22, glyph);
        mask(g, style, p, -0.14, -0.86, 0.72);
        break;
      case 'lynx':
        legs([-0.24, -0.08, 0.36, 0.5], 0.55, 0.09);
        line(g, [[0.55, -0.62], [0.78, -0.5], [0.86, -0.72]], hide, 0.1);
        piece(g, style, [[-0.4, -0.95], [0.1, -0.86], [0.6, -0.8], [0.62, -0.42], [0, -0.42], [-0.35, -0.5]], hide, true);
        for (const d of [-0.13, 0.13]) leaf(g, -0.36 + d, -1.0, -Math.PI / 2 + d * 1.6, 0.45, 0.07, shade(hide, -0.05));
        fret(g, 0.16, -0.63, 0.22, glyph);
        fret(g, 0.42, -0.62, 0.18, glyph);
        mask(g, style, p, -0.36, -0.86, 0.68);
        break;
      case 'heron':
        line(g, [[0.05, 0], [0.05, -0.65]], p.accent, 0.045);
        line(g, [[0.18, -0.65], [0.3, -0.4], [0.08, -0.32]], p.accent, 0.045);
        piece(g, style, [[-0.18, -0.85], [0.2, -0.95], [0.7, -0.55], [0.2, -0.55], [-0.1, -0.6]], hide, true);
        for (let i = 0; i < 4; i++) leaf(g, 0.1 + i * 0.1, -0.8 + i * 0.05, 0.45, 0.45, 0.06, shade(i % 2 ? p.accent2 : hide, 0.05));
        g.beginPath();
        g.moveTo(-0.08, -0.78);
        g.bezierCurveTo(-0.55, -1, 0.1, -1.15, -0.2, -1.42);
        g.strokeStyle = hide;
        g.lineWidth = 0.12;
        g.lineCap = 'round';
        g.stroke();
        mask(g, style, p, -0.26, -1.4, 0.5);
        poly(g, [[-0.32, -1.34], [-0.72, -1.16], [-0.24, -1.24]]);
        g.fillStyle = p.accent;
        g.fill();
        break;
      case 'goat':
        legs([-0.2, -0.06, 0.32, 0.46], 0.5, 0.08);
        piece(g, style, [[-0.35, -0.9], [0.1, -0.85], [0.55, -0.85], [0.6, -0.4], [0, -0.34], [-0.3, -0.45]], shade(p.bone, -0.12), true);
        fret(g, 0.14, -0.6, 0.24, glyph);
        fret(g, 0.4, -0.6, 0.18, glyph);
        for (const d of [-1, 1]) {
          g.beginPath();
          g.moveTo(-0.34 + d * 0.08, -1.08);
          g.bezierCurveTo(-0.34 + d * 0.2, -1.5, -0.34 + d * 0.55, -1.42, -0.34 + d * 0.45, -1.06);
          g.strokeStyle = p.face;
          g.lineWidth = 0.09;
          g.stroke();
        }
        mask(g, style, p, -0.34, -0.88, 0.68);
        break;
      case 'lizard':
        g.beginPath();
        g.moveTo(0.35, -0.22);
        g.bezierCurveTo(0.9, -0.3, 1.0, 0.1, 0.6, 0.02);
        g.strokeStyle = p.leaf;
        g.lineWidth = 0.12;
        g.lineCap = 'round';
        g.stroke();
        for (const [a, b] of [[-0.25, -0.42], [0.3, 0.44]] as const) line(g, [[a, -0.2], [b, -0.12], [b + 0.02, 0.03]], shade(p.leaf, -0.08), 0.08);
        piece(g, style, [[-0.45, -0.45], [0, -0.48], [0.45, -0.32], [0.45, -0.1], [-0.05, -0.08], [-0.42, -0.2]], p.leaf, true);
        for (let i = 0; i < 6; i++) leaf(g, -0.25 + i * 0.12, -0.42 + i * 0.012, -Math.PI / 2, 0.2, 0.05, p.accent);
        fret(g, 0, -0.26, 0.18, glyph);
        fret(g, 0.24, -0.24, 0.15, glyph);
        mask(g, style, p, -0.52, -0.36, 0.62);
        break;
      case 'crab':
        for (const d of [-1, 1]) {
          for (let i = 0; i < 3; i++) line(g, [[d * 0.25, -0.24], [d * (0.5 + i * 0.07), -0.34 + i * 0.12], [d * (0.56 + i * 0.08), -0.02 + i * 0.03]], shade(p.accent, -0.08), 0.055);
          line(g, [[d * 0.3, -0.36], [d * 0.56, -0.55]], p.accent, 0.08);
          leaf(g, d * 0.5, -0.5, -Math.PI / 2 + d * 0.5, 0.42, 0.15, p.accent);
          leaf(g, d * 0.5, -0.5, -Math.PI / 2 - d * 0.35, 0.3, 0.08, shade(p.accent, 0.06));
        }
        piece(g, style, [[-0.45, -0.38], [-0.2, -0.6], [0.2, -0.6], [0.45, -0.38], [0.25, -0.08], [-0.25, -0.08]], p.accent, true);
        for (const d of [-1, 1]) fret(g, d * 0.25, -0.36, 0.15, p.ink, d < 0);
        mask(g, style, p, 0, -0.38, 0.55);
        break;
      case 'moth': {
        const f = 1 - Math.abs(beat) * 0.35;
        for (const d of [-1, 1]) {
          piece(g, style, [[d * 0.05, -0.8], [d * 0.7 * f, -1.3], [d * 1.05 * f, -1.05], [d * 0.8 * f, -0.68], [d * 0.1, -0.6]], p.w > 0.5 ? p.accent2 : shade(p.face, 0.02), true);
          piece(g, style, [[d * 0.05, -0.7], [d * 0.6 * f, -0.66], [d * 0.68 * f, -0.32], [d * 0.36 * f, -0.2], [d * 0.05, -0.5]], p.w > 0.5 ? p.face : shade(p.face, -0.06), true);
          fret(g, d * 0.58 * f, -0.97, 0.26 * f, p.w > 0.5 ? p.ink : p.line, d < 0);
          dot(g, d * 0.42 * f, -0.46, 0.09, p.accent);
          for (let i = 0; i < 4; i++) leaf(g, d * (0.05 + i * 0.05), -1.05 - i * 0.05, -Math.PI / 2 + d * (0.3 + i * 0.22), 0.16, 0.025, p.bone);
        }
        leaf(g, 0, -0.85, Math.PI / 2, 0.6, 0.12, hide);
        mask(g, style, p, 0, -0.86, 0.5);
        break;
      }
      case 'beetle':
        for (const d of [-0.3, 0, 0.3]) line(g, [[d, -0.2], [d * 1.7 + 0.04, -0.2], [d * 2 + 0.02, 0.03]], p.ink, 0.06);
        piece(g, style, [[-0.3, -0.62], [0.1, -0.8], [0.55, -0.6], [0.66, -0.28], [0.3, -0.12], [-0.3, -0.14]], p.w > 0.5 ? shade(p.leaf, -0.15) : '#3d4448', true);
        line(g, [[-0.1, -0.68], [0.28, -0.44], [0.6, -0.3]], alpha(p.line, 0.6), 0.02);
        fret(g, 0.28, -0.58, 0.2, glyph);
        fret(g, 0.12, -0.32, 0.22, glyph);
        for (const d of [-1, 1]) {
          g.beginPath();
          g.moveTo(-0.42 + d * 0.06, -0.62);
          g.bezierCurveTo(-0.42 + d * 0.42, -0.8, -0.42 + d * 0.3, -1.15, -0.42 + d * 0.08, -1.12);
          g.strokeStyle = p.w > 0.5 ? p.ink : '#3d4448';
          g.lineWidth = 0.08;
          g.stroke();
        }
        mask(g, style, p, -0.42, -0.46, 0.65);
        break;
    }
  }, style === 'stage' ? shade(p.leaf, -0.18) : undefined);
}
