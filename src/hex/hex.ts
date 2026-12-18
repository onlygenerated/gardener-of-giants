// Hex grid math. Axial coordinates (q, r), flat-top hexes (since Dec 18; the game was pointy-top before). The axial
// numbers, neighbors and distances are the same in either layout: flat-top only turns the drawing by 30 degrees, so a
// column of hexes (q fixed) runs straight up and down the screen. Directions run clockwise from south-east:
// 0 south-east, 1 south, 2 south-west, 3 north-west, 4 north, 5 north-east (screen y points down).
// Pure functions only, so rules built on top can be tested without a browser.

export interface Hex {
  q: number;
  r: number;
}

export interface Point {
  x: number;
  y: number;
}

const SQRT3 = Math.sqrt(3);

export const DIRECTIONS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

export function hex(q: number, r: number): Hex {
  return { q, r };
}

/** A stable string key, for maps and sets. */
export function hexKey(h: Hex): string {
  return `${h.q},${h.r}`;
}

export function parseHexKey(key: string): Hex {
  const [q, r] = key.split(',').map(Number);
  return { q, r };
}

export function hexEquals(a: Hex, b: Hex): boolean {
  return a.q === b.q && a.r === b.r;
}

export function hexAdd(a: Hex, b: Hex): Hex {
  return { q: a.q + b.q, r: a.r + b.r };
}

export function neighbor(h: Hex, dir: number): Hex {
  return hexAdd(h, DIRECTIONS[((dir % 6) + 6) % 6]);
}

/** The direction (0 to 5, as in DIRECTIONS) nearest to a screen angle in radians. Direction d points at 30 + 60 d degrees. */
export function directionAt(angle: number): number {
  return (((Math.round((angle - Math.PI / 6) / (Math.PI / 3)) % 6) + 6) % 6);
}

export function neighbors(h: Hex): Hex[] {
  return DIRECTIONS.map((d) => hexAdd(h, d));
}

/** Steps between two hexes. */
export function hexDistance(a: Hex, b: Hex): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** Every hex within `radius` steps of `center`, in a fixed order (row by row, top to bottom). */
export function hexesInRange(center: Hex, radius: number): Hex[] {
  const out: Hex[] = [];
  for (let r = -radius; r <= radius; r++) {
    const qMin = Math.max(-radius, -r - radius);
    const qMax = Math.min(radius, -r + radius);
    for (let q = qMin; q <= qMax; q++) out.push({ q: center.q + q, r: center.r + r });
  }
  return out;
}

/** Center of a hex in pixels, with `size` the distance from center to a corner. */
export function hexToPixel(h: Hex, size: number): Point {
  return { x: size * 1.5 * h.q, y: size * SQRT3 * (h.r + h.q / 2) };
}

/** Rounds fractional axial coordinates to the hex that contains them. */
export function hexRound(q: number, r: number): Hex {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  // Normalize -0 to 0 so keys and equality stay clean.
  return { q: rq + 0, r: rr + 0 };
}

/** The hex under a pixel point, the inverse of hexToPixel. */
export function pixelToHex(p: Point, size: number): Hex {
  const q = ((2 / 3) * p.x) / size;
  const r = ((-1 / 3) * p.x + (SQRT3 / 3) * p.y) / size;
  return hexRound(q, r);
}

/** The six corners of a flat-top hex, clockwise from the right-hand corner. */
export function hexCorners(center: Point, size: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i);
    out.push({ x: center.x + size * Math.cos(angle), y: center.y + size * Math.sin(angle) });
  }
  return out;
}

/** Width and height of one flat-top hex. Tap targets on phones need the height to be 44 px or more. */
export function hexFootprint(size: number): { width: number; height: number } {
  return { width: 2 * size, height: SQRT3 * size };
}

/** Pixel bounds that contain every hex in the list. */
export function boardBounds(hexes: readonly Hex[], size: number): { minX: number; minY: number; maxX: number; maxY: number } {
  const { width, height } = hexFootprint(size);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const h of hexes) {
    const p = hexToPixel(h, size);
    minX = Math.min(minX, p.x - width / 2);
    maxX = Math.max(maxX, p.x + width / 2);
    minY = Math.min(minY, p.y - height / 2);
    maxY = Math.max(maxY, p.y + height / 2);
  }
  return { minX, minY, maxX, maxY };
}
