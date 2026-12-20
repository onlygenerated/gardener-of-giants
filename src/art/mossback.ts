import type { TerrainId } from '../board/terrain';
import type { ZoneId } from '../corpse/mossback';

export function paletteFor(zone?: ZoneId) {
  return zone === 'hump' ? 'ribs' : zone ?? 'belly';
}

export type Palette = ReturnType<typeof paletteFor>;

// Each column follows the same terrain from the mouth to the heart.
type Swatches = Record<Palette, string>;
const washes: Record<TerrainId, Swatches> = {
  meadow:     { belly: '#ebdfbe', flank: '#e1e4c8', ribs: '#d1e0d5', heart: '#c0ebcf' },
  fern:       { belly: '#b8c38c', flank: '#a3cd86', ribs: '#89c6af', heart: '#65dcac' },
  moss:       { belly: '#99ac77', flank: '#7bb67c', ribs: '#63ae98', heart: '#37c09b' },
  stone:      { belly: '#b8aa90', flank: '#b7b89f', ribs: '#9cb6b4', heart: '#6eb9b3' },
  pool:       { belly: '#83acb0', flank: '#66b5bf', ribs: '#55a5bc', heart: '#3bb8db' },
  roots:      { belly: '#d8b781', flank: '#dbb36d', ribs: '#d6b17d', heart: '#f1b260' },
  spores:     { belly: '#dacc8c', flank: '#e4d983', ribs: '#d7d788', heart: '#e9e968' },
  vines:      { belly: '#819763', flank: '#64a25b', ribs: '#449c82', heart: '#15af81' },
  thicket:    { belly: '#35483a', flank: '#204b39', ribs: '#154243', heart: '#103944' },
  rib:        { belly: '#cfc3a6', flank: '#d3cbaa', ribs: '#e3d8bc', heart: '#ffe2ae' },
  flesh:      { belly: '#b3806e', flank: '#bf796c', ribs: '#b66875', heart: '#be397a' },
  vein:       { belly: '#dbafa1', flank: '#e2a69c', ribs: '#e699a6', heart: '#f4bcc3' },
  heartFloor: { belly: '#cf9289', flank: '#dd9187', ribs: '#e78093', heart: '#a6e7c6' },
  pollen:     { belly: '#edd178', flank: '#f4d36a', ribs: '#f8d461', heart: '#ffda37' },
  cutVines:   { belly: '#cbd1a2', flank: '#badea1', ribs: '#add3bc', heart: '#9ee7ba' },
};

const foliage = {
  belly: ['#435738', '#718652', '#b8c47c', '#edbf70'],
  flank: ['#255436', '#529452', '#abd969', '#ffca46'],
  ribs:  ['#164b49', '#368e79', '#89d9af', '#f6c76b'],
  heart: ['#093c45', '#019e85', '#4ff1c9', '#ffd339'],
};

export function groundColor(id: TerrainId, palette: Palette) {
  return washes[id][palette];
}

/** Atlas art in hex radii. Return false to keep the existing terrain sign. */
export function paintGrowth(c: CanvasRenderingContext2D, id: TerrainId, palette: Palette, size: number) {
  const [shade, leaf, light, gold] = foliage[palette];
  const fill = (color: string, path: string) => {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  };
  const vein = palette === 'heart' ? '#ae2166' : '#853f49';
  switch (id) {
    case 'heartFloor':
      fill(vein, 'M-.45 .05 H-.19 L-.08 -.29 L.08 .11 L.16 -.08 L.24 .02 H.45 V.09 H.2 L.17 .06 L.07 .3 L-.07 -.08 L-.14 .12 H-.45Z');
      return true;
    case 'vein':
      fill(vein, 'M-.52 .36 Q-.37 -.07 .08 -.13 L.52 -.38 L.17 -.04 Q-.02 .03 -.15 .07 L.1 .32 L-.23 .13Z');
      return true;
    case 'flesh':
      fill('#53143361', 'M-.79 .23 Q-.52 -.58 .11 -.55 L.77 -.18 Q.57 .57 -.19 .55Z');
      fill('#ffdaca', 'M-.64 .13 Q-.22 -.49 .23 -.31 L.63 -.11 Q.08 -.28 -.23 -.1Z');
      fill('#ff94a6', 'M-.45 .29 Q.39 .13 .5 -.04 Q.41 .44 -.45 .29');
      return true;
    case 'pollen':
    case 'spores':
      c.fillStyle = id === 'pollen' ? '#824332' : shade;
      for (const [x, y, radius] of [[-.25, .16, .1], [.04, -.21, .15], [.29, .2, .08]]) {
        c.beginPath();
        c.arc(x, y, radius, 0, Math.PI * 2);
        c.fill();
      }
      if (id === 'pollen') fill('#824332', 'M-.46 -.12 Q-.23 -.57 .44 -.39 Q-.15 -.38 -.46 -.12 M-.3 .36 Q.16 .55 .49 .01 Q.38 .65 -.3 .36');
      return true;
    case 'meadow':
      return true;
    case 'fern':
    case 'thicket': {
      const wall = id === 'thicket';
      if (!wall) c.scale(0.68, 0.68);
      c.translate(0, wall ? 0.15 : 0.5);
      for (const angle of wall ? [-2.1, 2.1, -1.15, 1.15, -0.56, 0.56, 0] : [-1.12, 1.12, -0.57, 0.57, 0]) {
        c.save();
        c.rotate(angle);
        const tone = wall ? leaf : shade;
        fill(tone, 'M0 0 Q-.32 -.34 0 -.82 Q.32 -.34 0 0');
        if (size >= 16) fill(wall ? light : leaf, 'M0 -.06 Q.28 -.38 0 -.82 L.045 -.44 L0 -.37 Z');
        c.restore();
      }
      if (wall) {
        fill(shade, 'M-.25 .04 L0 -.21 L.25 .04 L0 .3Z');
        fill(gold, 'M-.1 .04 L0 -.06 L.1 .04 L0 .14Z');
      }
      return true;
    }
    case 'stone':
      fill(shade, 'M-.63 .27 L-.43 -.33 L.12 -.56 L.51 -.29 L.67 .28 L.2 .53 L-.37 .48Z');
      fill('#ffffff63', 'M-.56 .13 L-.43 -.33 L.12 -.56 L.51 -.29 L.22 .06Z');
      fill('#ffffff30', 'M.22 .06 L.51 -.29 L.67 .28 L.2 .53Z');
      if (size >= 16) fill(gold, 'M-.35 .29 V.16 H-.19 V.04 H0 V.12 H-.11 V.24 H-.27 V.29Z');
      return true;
    case 'rib':
      fill(shade, 'M-.77 .37 Q-.03 -1 .76 .18 L.56 .47 Q0 -.06 -.61 .55Z');
      fill('#fff2cd', 'M-.72 .28 Q-.06 -1.08 .76 .18 L.55 .32 Q0 -.33 -.72 .41Z');
      fill(leaf, 'M-.75 .42 Q-.6 -.19 -.24 .03 L-.36 .23 Q0 .1 .04 .38Z');
      return true;
    case 'moss':
      fill(leaf, 'M-.59 .22 Q-.54 -.09 -.31 -.05 Q-.11 -.62 .21 -.21 Q.53 -.27 .61 .18 Q.13 .44 -.59 .22');
      fill(light, 'M-.32 -.05 Q-.1 -.59 .21 -.21 Q-.09 -.32 -.32 -.05');
      return true;
    default:
      return false;
  }
}
