import { INK, blob, fillPath } from './art';

// The people of the far country, drawn from their names: a cloak, a hat, a face and a tool each. 100 by 100, feet at the bottom.

type Ctx = CanvasRenderingContext2D;
const CLOAKS = ['#17917f', '#b53d45', '#3a6091', '#d98a2b', '#7a4fa3', '#5d8250', '#c25a7c', '#8a5a34', '#2f7d9c'];
const TRIMS = ['#ffbf46', '#fbeecb', '#58d6c5', '#e7576a'];
const SKINS = ['#7a4a2f', '#a86d45', '#c98f62', '#e0b088', '#5a3524'];
const HAIR = ['#20222e', '#5b2d1c', '#c9bd9f', '#9c3f22'];

function hash(name: string): number {
  let n = 7;
  for (const ch of name) n = (Math.imul(n, 33) ^ ch.charCodeAt(0)) >>> 0;
  return n;
}
/** Names in the order the game hands them out, so nobody in one camp shares a hat and a cloak. */
const ORDER = ['Ansa', 'Bram', 'Cleo', 'Dov', 'Esme', 'Finch', 'Gale', 'Hollis', 'Ivo', 'Juna', 'Kit', 'Lark', 'Moss', 'Nell', 'Odo', 'Pia', 'Quill', 'Rue'];

export function person(c: Ctx, name: string) {
  const i = Math.max(0, ORDER.indexOf(name));
  const h = hash(name);
  const cloak = CLOAKS[i % CLOAKS.length]!;
  const trim = TRIMS[(i * 3 + Math.floor(i / 4)) % TRIMS.length]!;
  const skin = SKINS[h % SKINS.length]!;
  const hair = HAIR[(h >>> 4) % HAIR.length]!;
  const hat = i % 6;
  const tool = (i + Math.floor(i / 6)) % 4;
  c.lineJoin = 'round';
  // The tool stands behind.
  if (tool === 0) { fillPath(c, 'M80 98L77 14', null, INK, 7); fillPath(c, 'M80 98L77 14', null, '#a5774a', 3.5); fillPath(c, 'M77 1L87 21L77 28L67 21Z', trim, INK, 3); }
  else if (tool === 1) { fillPath(c, 'M72 18Q104 52 74 90', null, INK, 8); fillPath(c, 'M72 18Q104 52 74 90', null, '#c89a5b', 4); fillPath(c, 'M72 18L74 90', null, '#fbeecb', 1.6); }
  else if (tool === 2) { fillPath(c, 'M80 97L76 28', null, INK, 8); fillPath(c, 'M80 97L76 28', null, '#a5774a', 4); fillPath(c, 'M64 20Q82 12 96 30Q86 40 74 38Z', '#8fa3ad', INK, 3); }
  else { fillPath(c, 'M79 97L79 40', null, INK, 7); fillPath(c, 'M79 97L79 40', null, '#a5774a', 3.5); fillPath(c, 'M70 22H88L91 40H67Z', trim, INK, 3); blob(c, 79, 31, 5, 5, '#fff4c4'); }
  // Legs, body and cloak.
  fillPath(c, 'M36 78L33 97H45L48 80Z M54 80L56 97H68L63 78Z', '#3a3140', INK, 2.6);
  fillPath(c, 'M36 44Q50 37 64 44L69 84Q50 91 31 84Z', '#e0cfa4', INK, 3);
  fillPath(c, i % 2 ? 'M35 43Q50 36 66 44L62 60L78 86Q66 82 58 88L46 58L30 90Q20 86 16 84Z' : 'M34 43Q50 36 65 43L84 84Q72 90 62 85L54 58L40 88Q26 90 17 82Z', cloak, INK, 3);
  fillPath(c, 'M35 45Q50 55 65 45', null, trim, 4.5);
  fillPath(c, i % 3 ? 'M27 78H34V72M66 78H73V72' : 'M26 80L31 74L36 80M65 79L70 73L75 79', null, trim, 2.4);
  // Head.
  if (hat === 2) fillPath(c, 'M36 27Q30 48 38 54L62 54Q70 48 64 27Z', hair, INK, 2.4);
  blob(c, 50, 30, 13, 14, skin, INK, 3);
  blob(c, 45, 32, 1.9, 2.4, INK);
  blob(c, 55, 32, 1.9, 2.4, INK);
  if (h % 3 === 0) fillPath(c, 'M40 37H46M54 37H60', null, trim, 2.4);
  if (h % 5 === 1) fillPath(c, 'M39 35Q50 55 61 35Q50 41 39 35Z', hair, INK, 2);
  if (hat === 0) fillPath(c, 'M34 36Q30 8 52 8Q70 10 66 38Q62 22 50 21Q38 22 34 36Z', cloak, INK, 3);
  else if (hat === 1) { fillPath(c, 'M24 24Q50 12 76 24Q50 33 24 24Z', '#d9b96a', INK, 3); fillPath(c, 'M38 20Q42 4 50 4Q58 4 62 20Q50 25 38 20Z', '#d9b96a', INK, 3); fillPath(c, 'M39 18Q50 23 61 18', null, cloak, 4); }
  else if (hat === 2) fillPath(c, 'M36 30Q36 13 50 13Q64 13 64 30Q56 20 36 30Z', hair, INK, 2.6);
  else if (hat === 3) { fillPath(c, 'M36 28Q36 14 50 14Q64 14 64 28Q50 21 36 28Z', hair, INK, 2.6); blob(c, 50, 9, 7, 7, hair, INK, 2.6); fillPath(c, 'M37 26Q50 19 63 26', null, trim, 4); }
  else if (hat === 4) { fillPath(c, 'M35 28Q36 11 50 11Q64 11 65 28Q50 20 35 28Z', cloak, INK, 3); fillPath(c, 'M60 14Q66 -2 78 2Q76 14 62 20Z', trim, INK, 2.6); }
  else { fillPath(c, 'M35 28Q36 12 50 12Q64 12 65 28Q50 21 35 28Z', '#fbeecb', INK, 3); fillPath(c, 'M38 17L26 5L30 1M62 17L74 5L70 1', null, INK, 6); fillPath(c, 'M38 17L26 5L30 1M62 17L74 5L70 1', null, '#fbeecb', 2.6); }
}

const drawn = new Map<string, HTMLCanvasElement>();
export function personImage(name: string): HTMLCanvasElement {
  let image = drawn.get(name);
  if (!image) {
    image = document.createElement('canvas');
    image.width = image.height = 260;
    const c = image.getContext('2d')!;
    c.scale(2.6, 2.6);
    person(c, name);
    drawn.set(name, image);
  }
  return image;
}
export function standing(c: Ctx, name: string, at: { x: number; y: number }, tall: number, flip = false) {
  c.save();
  c.translate(at.x, at.y);
  blob(c, 0, 0, tall * 0.36, tall * 0.12, 'rgba(20,16,30,.32)');
  if (flip) c.scale(-1, 1);
  c.drawImage(personImage(name), -tall / 2, -tall, tall, tall);
  c.restore();
}
