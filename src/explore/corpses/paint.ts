// Everything that is not the giant: ground, props, people and beasts. All drawn, no image files.
import { mix } from './lib';

type Ctx = CanvasRenderingContext2D;
const rnd = (i: number) => {
  const s = Math.sin(i * 91.7 + 47.3) * 24634.6345;
  return s - Math.floor(s);
};

/** Draws once into a picture of its own and hands that back until `key` changes. */
export function makeCache() {
  let was = '';
  let pic: HTMLCanvasElement | null = null;
  return (ctx: Ctx, key: string, box: { x0: number; y0: number; x1: number; y1: number }, paint: (c: Ctx) => void, sharp = 2) => {
    if (!pic || key !== was) {
      pic ??= document.createElement('canvas');
      pic.width = Math.ceil((box.x1 - box.x0) * sharp);
      pic.height = Math.ceil((box.y1 - box.y0) * sharp);
      const c = pic.getContext('2d')!;
      c.setTransform(sharp, 0, 0, sharp, -box.x0 * sharp, -box.y0 * sharp);
      paint(c);
      was = key;
    }
    ctx.drawImage(pic, box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  };
}

export function ground(ctx: Ctx, box: { x0: number; y0: number; x1: number; y1: number }, base = '#8f9f63', dark = '#76884f', light = '#a9b577') {
  ctx.fillStyle = base;
  ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const n = Math.round((w * h) / 9000);
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = i % 2 ? dark : light;
    ctx.beginPath();
    ctx.ellipse(box.x0 + rnd(i) * w, box.y0 + rnd(i + 999) * h, 40 + rnd(i + 5) * 70, 24 + rnd(i + 6) * 40, rnd(i) * 3, 0, 7);
    ctx.fill();
  }
  for (let i = 0; i < n * 4; i++) {
    const x = box.x0 + rnd(i + 2000) * w;
    const y = box.y0 + rnd(i + 3000) * h;
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = i % 3 ? dark : mix(light, '#e9e2a0', 0.4);
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const d of [-4, 0, 4]) {
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + d * 0.4, y - 5, x + d, y - 8);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function fern(ctx: Ctx, x: number, y: number, s: number, t = 0, color = '#5d8a4a') {
  for (let i = -3; i <= 3; i++) {
    const a = -Math.PI / 2 + i * 0.42 + Math.sin(t * 1.2 + x + i) * 0.04;
    const ex = x + Math.cos(a) * s;
    const ey = y + Math.sin(a) * s * 0.85;
    ctx.strokeStyle = i % 2 ? color : mix(color, '#cfe08a', 0.3);
    ctx.lineWidth = s * 0.16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.8, ex, ey);
    ctx.stroke();
  }
}

export function rock(ctx: Ctx, x: number, y: number, s: number) {
  ctx.fillStyle = 'rgba(20,26,18,0.25)';
  ctx.beginPath();
  ctx.ellipse(x + 3, y + s * 0.45, s, s * 0.4, 0, 0, 7);
  ctx.fill();
  const face = (pts: number[], color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) ctx.lineTo(x + pts[i]! * s, y + pts[i + 1]! * s);
    ctx.fill();
  };
  face([-0.95, 0.4, -0.75, -0.3, -0.1, -0.8, 0.6, -0.55, 0.95, 0.35, 0.3, 0.6], '#5f6460');
  face([-0.75, -0.3, -0.1, -0.8, 0.6, -0.55, 0.1, -0.1], '#9ba08f');
  face([-0.95, 0.4, -0.75, -0.3, 0.1, -0.1, 0.3, 0.6], '#7c8278');
}

export function shadow(ctx: Ctx, x: number, y: number, r: number, ring?: string) {
  ctx.fillStyle = 'rgba(20,20,16,0.32)';
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.45, 0, 0, 7);
  ctx.fill();
  if (ring) {
    ctx.strokeStyle = ring;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.45, 0, 0, 7);
    ctx.stroke();
  }
}

export interface Dress {
  cloak: string;
  trim: string;
  skin: string;
  hat: 'straw' | 'hood' | 'hair' | 'helm' | 'crest';
  hair?: string;
  tool?: 'spear' | 'saw' | 'knife' | 'bow' | 'pack' | 'staff' | 'axe' | 'lantern';
  big?: number;
}

/** A person, feet at x, y. About `s` units tall. */
export function person(ctx: Ctx, x: number, y: number, s: number, d: Dress, t = 0, opts: { ring?: string; flip?: boolean; down?: boolean } = {}) {
  const k = (s * (d.big ?? 1)) / 40;
  shadow(ctx, x, y, 12 * k, opts.ring);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k * (opts.flip ? -1 : 1), k);
  if (opts.down) ctx.rotate(1.35);
  const bob = Math.sin(t * 2.4 + x) * 0.5;
  const dark = mix(d.cloak, '#1c1713', 0.45);
  const line = '#2b1f18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Boots.
  ctx.fillStyle = '#3d2b20';
  ctx.fillRect(-5, -7, 4, 7);
  ctx.fillRect(1, -7, 4, 7);
  if (d.tool === 'pack') {
    ctx.fillStyle = '#7a532f';
    ctx.strokeStyle = line;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-12, -26 + bob, 9, 14, 3);
    ctx.fill();
    ctx.stroke();
  }
  // Cloak, with one darker fold and a trim.
  ctx.beginPath();
  ctx.moveTo(-3, -28 + bob);
  ctx.quadraticCurveTo(-10, -18 + bob, -10.5, -5);
  ctx.quadraticCurveTo(0, -2, 10, -5);
  ctx.quadraticCurveTo(8, -20 + bob, 3, -28 + bob);
  ctx.closePath();
  ctx.fillStyle = d.cloak;
  ctx.fill();
  ctx.strokeStyle = line;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(1, -27 + bob);
  ctx.quadraticCurveTo(2, -14, 4, -4);
  ctx.quadraticCurveTo(8, -4, 9.5, -5.5);
  ctx.quadraticCurveTo(8, -19 + bob, 3, -27 + bob);
  ctx.fill();
  ctx.strokeStyle = d.trim;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-9.6, -8);
  ctx.quadraticCurveTo(0, -5, 9.2, -8);
  ctx.stroke();
  // Head.
  ctx.fillStyle = d.skin;
  ctx.strokeStyle = line;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, -32 + bob, 4.8, 0, 7);
  ctx.fill();
  ctx.stroke();
  const hair = d.hair ?? '#2b1f18';
  ctx.fillStyle = hair;
  if (d.hat === 'hair') {
    ctx.beginPath();
    ctx.arc(0, -33 + bob, 5.2, Math.PI * 0.95, Math.PI * 2.05);
    ctx.lineTo(-6, -26 + bob);
    ctx.fill();
  } else if (d.hat === 'hood') {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(0, -32.5 + bob, 6.3, Math.PI * 0.75, Math.PI * 2.1);
    ctx.lineTo(3, -34 + bob);
    ctx.quadraticCurveTo(-2, -35 + bob, -3, -26 + bob);
    ctx.fill();
  } else if (d.hat === 'straw') {
    ctx.fillStyle = '#e3c27b';
    ctx.beginPath();
    ctx.moveTo(-11, -34 + bob);
    ctx.quadraticCurveTo(0, -45 + bob, 11, -34 + bob);
    ctx.quadraticCurveTo(0, -31 + bob, -11, -34 + bob);
    ctx.fill();
    ctx.stroke();
  } else if (d.hat === 'helm') {
    // The colonizers' bone masks.
    ctx.fillStyle = '#ead9ae';
    ctx.beginPath();
    ctx.moveTo(-6, -38 + bob);
    ctx.lineTo(0, -41 + bob);
    ctx.lineTo(6, -38 + bob);
    ctx.lineTo(4.5, -29 + bob);
    ctx.lineTo(0, -25 + bob);
    ctx.lineTo(-4.5, -29 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7c1f1b';
    ctx.fillRect(-4, -35 + bob, 3, 2);
    ctx.fillRect(1, -35 + bob, 3, 2);
  } else {
    for (let i = -2; i <= 2; i++) {
      ctx.fillStyle = i % 2 ? d.trim : '#e4b04a';
      ctx.beginPath();
      ctx.ellipse(i * 3.2, -41 + bob + Math.abs(i) * 1.4, 1.9, 5.5, i * 0.32, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = hair;
    ctx.fillRect(-5, -37 + bob, 10, 2.5);
  }
  // What they carry.
  const tool = (x1: number, y1: number, x2: number, y2: number, w: number, color: string) => {
    ctx.strokeStyle = line;
    ctx.lineWidth = w + 1.6;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  if (d.tool === 'spear' || d.tool === 'staff') {
    tool(11, -2, 13, -40, 1.5, '#8a6338');
    ctx.fillStyle = d.tool === 'spear' ? '#d8ead0' : '#7fd0c0';
    ctx.beginPath();
    if (d.tool === 'spear') {
      ctx.moveTo(13.2, -50);
      ctx.lineTo(16, -41);
      ctx.lineTo(10.4, -41);
    } else ctx.arc(13, -42, 3.5, 0, 7);
    ctx.fill();
  } else if (d.tool === 'saw' || d.tool === 'knife') {
    tool(8, -14, 11, -17, 2, '#8a6338');
    ctx.fillStyle = '#dfe3d6';
    ctx.beginPath();
    if (d.tool === 'saw') {
      ctx.moveTo(10, -19);
      ctx.lineTo(22, -30);
      ctx.lineTo(23, -25);
      ctx.lineTo(13, -15);
    } else {
      ctx.moveTo(10, -18);
      ctx.quadraticCurveTo(18, -23, 18, -30);
      ctx.quadraticCurveTo(12, -26, 10, -18);
    }
    ctx.fill();
  } else if (d.tool === 'bow') {
    ctx.strokeStyle = '#7a4f28';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(6, -18, 12, -1.2, 1.2);
    ctx.stroke();
  } else if (d.tool === 'axe') {
    tool(9, -6, 14, -32, 2, '#6f4a2a');
    ctx.fillStyle = '#c8cbbf';
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(13, -34);
    ctx.quadraticCurveTo(22, -37, 22, -25);
    ctx.quadraticCurveTo(17, -28, 12.5, -26);
    ctx.fill();
    ctx.stroke();
  } else if (d.tool === 'lantern') {
    ctx.fillStyle = '#ffd56b';
    ctx.beginPath();
    ctx.arc(11, -14, 3.5, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}

/** A carrion beetle with a mask for a face. */
export function beetle(ctx: Ctx, x: number, y: number, s: number, a: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.scale(s / 20, s / 20);
  ctx.fillStyle = 'rgba(20,20,16,0.3)';
  ctx.beginPath();
  ctx.ellipse(1, 3, 13, 9, 0, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#1f2226';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (const side of [-1, 1])
    for (let i = -1; i <= 1; i++) {
      const w = Math.sin(t * 14 + i * 2 + side) * 2;
      ctx.beginPath();
      ctx.moveTo(i * 5, side * 5);
      ctx.lineTo(i * 6 + w, side * 13);
      ctx.stroke();
    }
  ctx.fillStyle = '#26343c';
  ctx.beginPath();
  ctx.ellipse(-2, 0, 11, 8, 0, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#d9a23a';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-7, -4.5, 4, 3.5);
  ctx.strokeRect(-7, 1, 4, 3.5);
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.lineTo(8, 0);
  ctx.stroke();
  ctx.fillStyle = '#ead6a6';
  ctx.beginPath();
  ctx.moveTo(8, -5);
  ctx.lineTo(16, 0);
  ctx.lineTo(8, 5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1f2226';
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(17, side * 6, 5, side > 0 ? Math.PI : Math.PI * 0.1, side > 0 ? Math.PI * 1.9 : Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

export function cart(ctx: Ctx, x: number, y: number, s: number, color: string, load = 0) {
  shadow(ctx, x, y + s * 0.3, s * 0.85);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 20, s / 20);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#2b1f18';
  for (let i = 0; i < Math.min(6, load); i++) {
    ctx.fillStyle = ['#c9824a', '#e6d6ab', '#8fb08a'][i % 3]!;
    ctx.beginPath();
    ctx.arc(-9 + (i % 3) * 8, -9 - Math.floor(i / 3) * 6, 5, 0, 7);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#8a6338';
  ctx.beginPath();
  ctx.moveTo(-16, -8);
  ctx.lineTo(14, -8);
  ctx.lineTo(11, 4);
  ctx.lineTo(-13, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillRect(-14, -5, 26, 4);
  ctx.beginPath();
  ctx.moveTo(13, -6);
  ctx.lineTo(24, -1);
  ctx.stroke();
  for (const wx of [-8, 7]) {
    ctx.fillStyle = '#4f3622';
    ctx.beginPath();
    ctx.arc(wx, 5, 5.5, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#c79a5c';
    ctx.beginPath();
    ctx.arc(wx, 5, 2, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}

export function fire(ctx: Ctx, x: number, y: number, s: number, t: number) {
  const glow = ctx.createRadialGradient(x, y, 2, x, y, s * 3);
  glow.addColorStop(0, 'rgba(255,186,84,0.5)');
  glow.addColorStop(1, 'rgba(255,186,84,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, s * 3, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#4a3220';
  ctx.beginPath();
  ctx.ellipse(x, y + s * 0.2, s * 0.8, s * 0.3, 0, 0, 7);
  ctx.fill();
  for (const [k, c] of [[1, '#d9562b'], [0.7, '#f09a35'], [0.4, '#ffe28a']] as const) {
    const w = Math.sin(t * 9 + k * 5) * s * 0.12;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x - s * 0.55 * k, y + s * 0.15);
    ctx.quadraticCurveTo(x - s * 0.5 * k, y - s * 0.6 * k, x + w, y - s * 1.3 * k);
    ctx.quadraticCurveTo(x + s * 0.6 * k, y - s * 0.5 * k, x + s * 0.55 * k, y + s * 0.15);
    ctx.fill();
  }
}

/** Words that float up and fade. */
export interface Float {
  x: number;
  y: number;
  text: string;
  color: string;
  born: number;
}
export function floats(ctx: Ctx, list: Float[], now: number, size = 15) {
  for (const f of list) {
    const a = (now - f.born) / 1500;
    if (a < 0 || a > 1) continue;
    ctx.globalAlpha = a < 0.7 ? 1 : (1 - a) / 0.3;
    label(ctx, f.text, f.x, f.y - 26 * (1 - (1 - a) * (1 - a)), size, f.color);
    ctx.globalAlpha = 1;
  }
}
export function label(ctx: Ctx, text: string, x: number, y: number, size: number, color = '#fff', edge = '#241b14') {
  ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = edge;
  ctx.lineWidth = size * 0.26;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
