// What a giant is made of, with one drawing for each that works on the page and on the canvas.

export type Good = 'food' | 'hide' | 'bone' | 'silk' | 'quill' | 'pearl' | 'heart' | 'resin' | 'spore';

interface Look {
  name: string;
  /** What one is worth when crews are compared. */
  value: number;
  color: string;
  shapes: { d: string; fill: string }[];
}

const INK = '#2b2620';
export const GOODS: Record<Good, Look> = {
  food: {
    name: 'Food', value: 1, color: '#c4553f',
    shapes: [
      { d: 'M14 3c5 0 7 4 6 8s-6 7-10 6-5-5-3-8 4-6 7-6z', fill: '#c4553f' },
      { d: 'M14 6c3 0 4 2 3 5s-4 4-6 3-2-3-1-5 2-3 4-3z', fill: '#e58f74' },
      { d: 'M8 14l2 2-4 4a2 2 0 1 1-3-1 2 2 0 1 1 1-2z', fill: '#f0e4c8' },
    ],
  },
  hide: {
    name: 'Hide', value: 1, color: '#3f8a74',
    shapes: [
      { d: 'M5 3l4 2h6l4-2 2 5-3 3 1 5 2 4-5 1-4-2-4 2-5-1 2-4 1-5-3-3z', fill: '#3f8a74' },
      { d: 'M9 8h6v6h-4v-3h2v1h-1v1h2V9h-4v6H9z', fill: '#ecc462' },
    ],
  },
  bone: {
    name: 'Bone', value: 2, color: '#d9caa2',
    shapes: [
      { d: 'M4 17a3 3 0 0 1 2-5l7-7a3 3 0 1 1 5-1 3 3 0 1 1-1 5l-7 7a3 3 0 1 1-5 4 3 3 0 0 1-1-3z', fill: INK },
      { d: 'M5.5 16.500a2 2 0 0 1 1.5-3l7-7.200a2 2 0 1 1 3.2-1 2 2 0 1 1-1 3.200l-7 7a2 2 0 1 1-3.2 3 2 2 0 0 1-.5-2z', fill: '#f3e9cf' },
    ],
  },
  silk: {
    name: 'Silk', value: 4, color: '#7fb9c9',
    shapes: [
      { d: 'M5 3h14v3H5zM5 18h14v3H5z', fill: '#8a6338' },
      { d: 'M7 6h10v12H7z', fill: '#a9dbe4' },
      { d: 'M7 8l10 2v1.500L7 9.500zM7 12l10 2v1.500L7 13.500z', fill: '#5a9fb3' },
    ],
  },
  quill: {
    name: 'Curled quill', value: 3, color: '#b3702f',
    shapes: [
      { d: 'M4 21C4 11 9 4 16 4c4 0 6 4 4 7s-6 2-6-1 4-2 3 0c2-2 1-4-1-4-5 0-9 7-9 15z', fill: INK },
      { d: 'M5 20C6 11 10 5 16 5c3 0 5 3 3.5 5.300s-4 1.5-4.2-.6', fill: '#d18a3e' },
    ],
  },
  pearl: {
    name: 'Eye pearl', value: 6, color: '#8f79c9',
    shapes: [
      { d: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z', fill: '#5d4a96' },
      { d: 'M12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14z', fill: '#b6a4ea' },
      { d: 'M9 7a3 2 0 0 1 4 1 3 2 0 0 1-5 2z', fill: '#ffffff' },
    ],
  },
  heart: {
    name: 'Giant heart', value: 15, color: '#d8342f',
    shapes: [
      { d: 'M12 21C4 15 2 11 3 7s6-5 9-1c3-4 8-3 9 1s-1 8-9 14z', fill: '#8f1f26' },
      { d: 'M12 18.500C6 14 4.5 11 5 8s4.5-3.5 7 .5c2.5-4 6.5-3 7-.5s-1 6-7 10.500z', fill: '#e8473c' },
      { d: 'M8 8h4v5h-3v-2h1v1h1V9H8z', fill: '#ffd27a' },
    ],
  },
  resin: {
    name: 'Amber resin', value: 3, color: '#dc9a2b',
    shapes: [
      { d: 'M12 2c4 6 7 9 7 13a7 7 0 0 1-14 0c0-4 3-7 7-13z', fill: '#a86613' },
      { d: 'M12 5c3 5 5 7 5 10a5 5 0 0 1-10 0c0-3 2-5 5-10z', fill: '#f0b240' },
      { d: 'M10 11c1 0 1 5-1 5s-1-3 1-5z', fill: '#fff0bd' },
    ],
  },
  spore: {
    name: 'Spore sac', value: 3, color: '#8a9a2e',
    shapes: [
      { d: 'M8 9a5 5 0 1 1 0 10A5 5 0 0 1 8 9zM16 4a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM17 14a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z', fill: '#5f6d17' },
      { d: 'M8 10.500a3.3 3.3 0 1 1 0 6.6 3.3 3.3 0 0 1 0-6.600zM16 5.500a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM17 15.300a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.400z', fill: '#c9d94e' },
    ],
  },
};
export const GOOD_LIST = Object.keys(GOODS) as Good[];
export type Stock = Partial<Record<Good, number>>;
export const worth = (s: Stock) => GOOD_LIST.reduce((n, g) => n + (s[g] ?? 0) * GOODS[g].value, 0);

export function GoodIcon({ good, size = 20 }: { good: Good; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
      {GOODS[good].shapes.map((s, i) => (
        <path key={i} d={s.d} fill={s.fill} />
      ))}
    </svg>
  );
}

const paths = new Map<string, Path2D>();
export function drawGood(ctx: CanvasRenderingContext2D, good: Good, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  for (const s of GOODS[good].shapes) {
    let p = paths.get(s.d);
    if (!p) paths.set(s.d, (p = new Path2D(s.d)));
    ctx.fillStyle = s.fill;
    ctx.fill(p);
  }
  ctx.restore();
}

export function GoodLines({ stock, empty }: { stock: Stock; empty?: string }) {
  const list = GOOD_LIST.filter((g) => (stock[g] ?? 0) > 0);
  if (!list.length) return <p className="corpses-soft">{empty ?? 'Nothing'}</p>;
  return (
    <ul className="corpses-goods">
      {list.map((g) => (
        <li key={g}>
          <GoodIcon good={g} />
          <span>{GOODS[g].name}</span>
          <b>{stock[g]}</b>
        </li>
      ))}
    </ul>
  );
}
