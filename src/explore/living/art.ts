// Everything drawn for the living giant. Figures stand at (0, 0) and one unit is a hex size. Mask faces, step-fret markings.
import type { Kind } from './inside';

type G = CanvasRenderingContext2D;

export interface Palette {
  back: string;
  floor: string;
  floorAlt: string;
  line: string;
  wall: string;
  front: string;
  glyph: string;
  bile: string;
  bileLight: string;
  pit: string;
  leaf: string;
}

/** Muted at the shin, wilder with each room. */
export const PALETTES: Palette[] = [
  { back: '#4d5a40', floor: '#d6cba9', floorAlt: '#cdc19c', line: '#a89a74', wall: '#8a9a68', front: '#5b6a45', glyph: '#c6d19a', bile: '#b5a13c', bileLight: '#dccb62', pit: '#3a3428', leaf: '#a9bd8c' },
  { back: '#5a2c2a', floor: '#d9a184', floorAlt: '#d09677', line: '#ab6d56', wall: '#a8574a', front: '#743530', glyph: '#f0bd6a', bile: '#a7a51f', bileLight: '#e0dc4b', pit: '#3b1518', leaf: '#e08a4e' },
  { back: '#06333b', floor: '#46a08f', floorAlt: '#3d9585', line: '#20695f', wall: '#1a6470', front: '#0d3f4b', glyph: '#f5b52e', bile: '#c8d400', bileLight: '#f2ff57', pit: '#042028', leaf: '#ff7a3c' },
  { back: '#2a0634', floor: '#c22350', floorAlt: '#b71d49', line: '#7d0d35', wall: '#5c1470', front: '#380a49', glyph: '#1fd6bd', bile: '#e2c500', bileLight: '#fff06a', pit: '#1c0326', leaf: '#ffb01f' },
];

export function poly(g: G, pts: number[], fill?: string, stroke?: string, w = 0.05) {
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) if (i) g.lineTo(pts[i]!, pts[i + 1]!); else g.moveTo(pts[0]!, pts[1]!);
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = w;
    g.stroke();
  }
}
export function blob(g: G, x: number, y: number, rx: number, ry: number, fill: string, turn = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}
export function line(g: G, pts: number[], color: string, w: number) {
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) if (i) g.lineTo(pts[i]!, pts[i + 1]!); else g.moveTo(pts[0]!, pts[1]!);
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke();
}
export function curve(g: G, p: [number, number, number, number, number, number], color: string, w: number) {
  g.beginPath();
  g.moveTo(p[0], p[1]);
  g.quadraticCurveTo(p[2], p[3], p[4], p[5]);
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.stroke();
}

/** A square spiral, the marking everything in the giant shares. */
export function fret(g: G, x: number, y: number, s: number, color: string, flip = 1) {
  const p = (a: number, b: number) => [x + a * s * flip, y + b * s];
  line(g, [...p(-1, 0.6), ...p(-1, -0.6), ...p(0.5, -0.6), ...p(0.5, 0.35), ...p(-0.4, 0.35), ...p(-0.4, -0.1)], color, s * 0.28);
}

/** A bone mask looking out at you. Every creature wears one. */
export function mask(g: G, x: number, y: number, s: number, eye = '#2b1c12', bone = '#f0d9a4') {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  poly(g, [0, -1, 0.62, -0.62, 0.7, 0, 0.26, 0.9, 0, 1.12, -0.26, 0.9, -0.7, 0, -0.62, -0.62], bone, '#7d5c30', 0.08);
  poly(g, [0, -1, 0.62, -0.62, 0.7, 0, 0.26, 0.9, 0, 1.12], '#d9b878');
  line(g, [0, -0.7, 0, 0.75], '#8a6636', 0.07);
  poly(g, [-0.52, -0.22, -0.12, 0.08, -0.46, 0.14], eye);
  poly(g, [0.52, -0.22, 0.12, 0.08, 0.46, 0.14], eye);
  g.restore();
}

function person(g: G, t: number, cloak: string, trim: string, skin: string, hair: string) {
  const sway = Math.sin(t * 2) * 0.05;
  line(g, [-0.13, -0.42, -0.16, 0.02], '#3b2f25', 0.14);
  line(g, [0.13, -0.42, 0.17, 0.02], '#3b2f25', 0.14);
  // Cloak behind, tunic in front.
  poly(g, [-0.16, -1.12, 0.16, -1.12, 0.36, -0.3, 0.1, -0.24, -0.2, -0.22, -0.5 + sway, -0.2], cloak);
  poly(g, [-0.02, -1.08, 0.2, -1.08, 0.27, -0.36, 0, -0.34], trim);
  line(g, [-0.4 + sway, -0.34, -0.28, -0.34, -0.28, -0.46, -0.16, -0.46, -0.16, -0.34, 0, -0.34], '#fff3cf', 0.045);
  blob(g, 0.03, -1.27, 0.15, 0.17, skin);
  g.beginPath();
  g.ellipse(-0.01, -1.33, 0.18, 0.15, -0.2, Math.PI * 0.85, Math.PI * 2.05);
  g.fillStyle = hair;
  g.fill();
}

/** Draws one unit. `t` is seconds, for breathing. */
export function figure(g: G, kind: Kind, t: number, face = 1, strappedIn = false) {
  g.save();
  g.scale(face, 1);
  const breathe = 1 + Math.sin(t * 2.4) * 0.025;
  g.scale(1, breathe);
  switch (kind) {
    case 'warden':
      person(g, t, '#d99a2b', '#efe0b8', '#a86f48', '#2d1f1a');
      line(g, [0.42, 0, 0.42, -1.5], '#6b4a2a', 0.07);
      poly(g, [0.42, -1.95, 0.56, -1.6, 0.42, -1.45, 0.28, -1.6], '#5fae62', '#2f6b3b', 0.04);
      blob(g, 0.22, -0.72, 0.25, 0.32, '#7d4f2a');
      fret(g, 0.22, -0.72, 0.13, '#f3cf73');
      break;
    case 'hunter':
      person(g, t, '#b3422e', '#6d5a40', '#8f5b3c', '#7a2a20');
      g.beginPath();
      g.arc(0.2, -0.78, 0.5, -1.25, 1.25);
      g.strokeStyle = '#6b4a2a';
      g.lineWidth = 0.07;
      g.stroke();
      line(g, [0.36, -1.25, 0.36, -0.3], '#f6ecd0', 0.025);
      line(g, [-0.3, -1.3, -0.14, -0.8], '#e9c46a', 0.08);
      break;
    case 'roper':
      person(g, t, '#2b8c86', '#e4d3a0', '#c08a5c', '#d9b867');
      blob(g, 0.03, -1.4, 0.36, 0.08, '#e0c27a');
      blob(g, 0.03, -1.46, 0.17, 0.12, '#cda95c');
      g.beginPath();
      g.arc(0.36, -0.7, 0.18, 0, Math.PI * 2);
      g.strokeStyle = '#f2e3b3';
      g.lineWidth = 0.08;
      g.stroke();
      line(g, [0.5, -0.6, 0.62, -0.3, 0.5, -0.2], '#4b4038', 0.06);
      break;
    case 'mite': {
      for (const side of [-1, 1])
        for (const i of [0, 1, 2]) {
          const w = Math.sin(t * 9 + i * 2 + side) * 0.05;
          line(g, [side * 0.2, -0.3, side * (0.45 + i * 0.05), -0.52 + i * 0.16 + w, side * (0.62 - i * 0.05), -0.06 + i * 0.05], '#3a2b3f', 0.06);
        }
      blob(g, 0, -0.38, 0.42, 0.34, '#7a4a86');
      blob(g, -0.08, -0.5, 0.26, 0.16, '#9b66a6');
      fret(g, -0.02, -0.52, 0.12, '#ff9fd0');
      mask(g, 0.18, -0.24, 0.25);
      break;
    }
    case 'clinger': {
      for (const i of [0, 1, 2, 3, 4]) {
        const a = Math.PI * (0.05 + i * 0.225);
        curve(g, [0, -0.25, Math.cos(a) * 0.6, -0.1 + Math.sin(t * 2 + i) * 0.05, Math.cos(a) * 0.72, Math.sin(a) * 0.16], '#1f6f5c', 0.13);
      }
      blob(g, 0, -0.62, 0.36, 0.5, '#2f9a7c');
      blob(g, -0.1, -0.78, 0.18, 0.24, '#5cc4a0');
      line(g, [-0.22, -1.05, -0.36, -1.32], '#2f9a7c', 0.07);
      line(g, [0.2, -1.05, 0.34, -1.34], '#2f9a7c', 0.07);
      blob(g, -0.37, -1.36, 0.08, 0.08, '#f5b52e');
      blob(g, 0.35, -1.38, 0.08, 0.08, '#f5b52e');
      mask(g, 0, -0.58, 0.3);
      break;
    }
    case 'hog':
      for (const x of [-0.42, -0.2, 0.22, 0.42]) line(g, [x, -0.4, x, 0], '#3b2620', 0.16);
      blob(g, 0, -0.64, 0.68, 0.44, '#57362f');
      for (let i = 0; i < 8; i++) poly(g, [-0.6 + i * 0.14, -0.8 - Math.sin(i / 2.4) * 0.22, -0.72 + i * 0.13, -1.1 - Math.sin(i / 2.4) * 0.28, -0.46 + i * 0.14, -0.84 - Math.sin(i / 2.4) * 0.22], '#33201c');
      fret(g, -0.18, -0.62, 0.2, '#ff6a45');
      mask(g, 0.5, -0.56, 0.38);
      curve(g, [0.36, -0.26, 0.3, -0.02, 0.62, -0.02], '#fff2cf', 0.09);
      curve(g, [0.66, -0.3, 0.86, -0.2, 0.86, -0.46], '#fff2cf', 0.09);
      break;
    case 'guard':
      line(g, [0.45, 0, 0.45, -1.8], '#8a8f98', 0.06);
      poly(g, [0.45, -2.1, 0.55, -1.75, 0.35, -1.75], '#d5dbe0');
      line(g, [-0.13, -0.45, -0.15, 0], '#22252e', 0.17);
      line(g, [0.13, -0.45, 0.16, 0], '#22252e', 0.17);
      poly(g, [-0.3, -1.12, 0.3, -1.12, 0.36, -0.36, -0.36, -0.36], '#39496b');
      poly(g, [-0.3, -1.12, 0.3, -1.12, 0.24, -0.85, -0.24, -0.85], '#8a8f98');
      line(g, [0, -0.85, 0, -0.36], '#d8b04a', 0.07);
      blob(g, 0, -1.3, 0.19, 0.2, '#8a8f98');
      line(g, [-0.13, -1.3, 0.15, -1.3], '#15171d', 0.07);
      poly(g, [-0.05, -1.48, 0.06, -1.48, 0.02, -1.78, -0.2, -1.62], '#c0392b');
      break;
    case 'driver':
      if (strappedIn) {
        poly(g, [-0.62, 0.05, 0.62, 0.05, 0.5, -0.5, 0.5, -1.5, 0.36, -1.5, 0.34, -0.55, -0.34, -0.55, -0.36, -1.5, -0.5, -1.5, -0.5, -0.5], '#6f4a2c', '#3f2715', 0.05);
        for (const x of [-0.45, 0.45]) blob(g, x, -1.56, 0.12, 0.12, '#f6efff');
      }
      poly(g, [-0.26, -1.25, 0.26, -1.25, 0.46, -0.06, -0.46, -0.06], '#22182e');
      poly(g, [-0.07, -1.25, 0.1, -1.25, 0.16, -0.08, -0.12, -0.08], '#e9e4f7');
      fret(g, 0.02, -0.5, 0.11, '#7d3bd1');
      line(g, [-0.24, -1.08, -0.5, -0.72 + Math.sin(t * 3) * 0.08], '#22182e', 0.14);
      line(g, [0.24, -1.08, 0.5, -0.72 - Math.sin(t * 3) * 0.08], '#22182e', 0.14);
      mask(g, 0, -1.44, 0.3, '#7d3bd1', '#fdf6ff');
      line(g, [-0.22, -1.66, -0.42, -1.98], '#fdf6ff', 0.07);
      line(g, [0.22, -1.66, 0.42, -1.98], '#fdf6ff', 0.07);
      line(g, [0, -1.74, 0, -2.08], '#fdf6ff', 0.07);
      break;
    case 'stone':
      blob(g, 0, -0.34, 0.5, 0.42, '#8d8a4a');
      blob(g, -0.1, -0.46, 0.34, 0.24, '#b9b56a');
      fret(g, 0.05, -0.3, 0.16, '#5e5b2a');
      break;
  }
  g.restore();
}

/** The whole giant from the side, walking. (0, 0) is the ground under its middle, about 2 wide and 1.5 tall. `p` turns a full cycle each two steps. */
export function strider(g: G, p: number, wild = 0) {
  const body = wild > 0.5 ? '#2f8f7c' : '#6f8258';
  const dark = wild > 0.5 ? '#134f55' : '#46563a';
  const leg = (x: number, phase: number, color: string) => {
    const s = Math.sin(p + phase);
    const lift = Math.max(0, Math.cos(p + phase)) * 0.12;
    line(g, [x, -0.75, x + 0.1 + s * 0.08, -0.4 - lift, x + s * 0.2, -0.05 - lift], color, 0.17);
    line(g, [x + s * 0.2 - 0.06, -0.03 - lift, x + s * 0.2 + 0.12, -0.03 - lift], color, 0.1);
  };
  const bob = Math.abs(Math.sin(p)) * 0.03;
  leg(-0.5, Math.PI, dark);
  leg(0.42, 0, dark);
  g.save();
  g.translate(0, -bob);
  blob(g, 0, -0.9, 0.78, 0.36, body);
  blob(g, -0.1, -1.08, 0.5, 0.24, wild > 0.5 ? '#48b59a' : '#8fa77a');
  curve(g, [-0.7, -0.9, -1, -0.8, -1.05, -0.4], dark, 0.08);
  for (const [x, h] of [[-0.45, 0.24], [-0.2, 0.32], [0.05, 0.26], [0.25, 0.2]] as const) {
    line(g, [x, -1.2, x, -1.2 - h * 0.6], '#6b4a2a', 0.03);
    blob(g, x, -1.2 - h * 0.8, 0.1, 0.09, wild > 0.5 ? '#ff7a3c' : '#617a52');
  }
  fret(g, -0.15, -0.88, 0.14, wild > 0.5 ? '#f5b52e' : '#c6d19a');
  line(g, [0.6, -0.95, 0.95, -1.12], body, 0.24);
  mask(g, 1.05, -1.1, 0.24);
  g.restore();
  leg(-0.32, 0, body);
  leg(0.55, Math.PI, body);
}

export function hexPath(g: G, x: number, y: number, s: number) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const px = x + s * Math.cos(a);
    const py = y + s * Math.sin(a);
    if (i) g.lineTo(px, py);
    else g.moveTo(px, py);
  }
  g.closePath();
}
