import { FIRST, GUESTS, VISITORS } from '../econ/people';
import type { KindId } from '../fight/rules';

const ink = '#202d32';
const bone = '#fff2cc';
const gold = '#ffbf46';
const jade = '#118375';
const coral = '#b53d45';

/** Cloaks of the economy sandbox's people, in each one's own color. */
const CLOAKS = new Map([...FIRST, ...GUESTS, ...VISITORS].map((x) => [x.id, x.color]));

/** One resting pose per kind. The painter moves the whole token for slides and attacks. */
export function portrait(kind: KindId, pixels: number, detail: boolean) {
  const image = document.createElement('canvas');
  image.width = image.height = Math.ceil(pixels);
  const c = image.getContext('2d')!;
  c.scale(image.width / 100, image.height / 100);
  const paint = (color: string, path: string) => {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  };
  const eyes = () => paint(gold, 'M23 40L43 46V54H32Z M77 40L57 46V54H68Z');
  const crest = () => {
    if (detail) paint(gold, 'M50 19L60 29L50 39L40 29Z');
  };
  switch (kind) {
    case 'hunter':
    case 'brewer':
    case 'spotter': {
      const cloak = kind === 'hunter' ? jade : kind === 'brewer' ? coral : '#3a6091';
      paint(ink, 'M34 27L39 10L51 6L58 18L53 29L60 34L66 46L78 44V52L60 56L54 48L60 89H49L44 62L37 91H25L34 47L19 61L14 55Z');
      paint(cloak, 'M34 27L56 30L50 52L58 72L15 78L26 51Z');
      paint(gold, 'M32 27L58 30L54 37L30 32Z');
      if (detail) paint(bone, 'M47 17H59L54 24H50Z M32 48H51V53H31Z');
      if (kind === 'hunter') {
        paint(ink, 'M62 12Q115 46 62 85Q96 46 62 12 M52 45H82V40L97 48L82 55V51H52Z');
      } else if (kind === 'brewer') {
        paint(ink, 'M67 31H85V46Q111 77 76 79Q43 77 67 46Z');
        paint(jade, 'M64 57H88Q94 73 76 73Q58 73 64 57');
        paint(gold, 'M65 31H87V38H65Z');
      } else {
        paint(ink, 'M69 89L75 32H68L82 5L89 34H82L76 89Z');
      }
      break;
    }
    case 'boar':
    case 'mossBoar':
      paint(ink, 'M8 20L28 27L50 10L72 27L92 20L82 42L88 62L63 90H37L12 62L18 42Z');
      paint(kind === 'boar' ? coral : jade, 'M19 30L50 14L81 30L58 44H42Z');
      crest();
      eyes();
      paint(bone, 'M4 48Q16 66 38 62L40 77Q9 86 4 48 M96 48Q84 66 62 62L60 77Q91 86 96 48');
      paint('#da7952', 'M31 62L50 54L69 62V79L50 84L31 79Z');
      paint(ink, 'M37 66H45V75H37Z M55 66H63V75H55Z');
      break;
    case 'mossLynx':
      paint(ink, 'M8 3L37 25H63L92 3L83 43L99 64L80 63L83 81L50 92L17 81L20 63L1 64L17 43Z');
      paint(jade, 'M18 20L38 32L26 36Z M82 20L62 32L74 36Z M50 25L61 35L50 58L39 35Z');
      eyes();
      paint(bone, 'M22 58L50 64L78 58L50 85Z');
      paint(ink, 'M39 62H61L50 72Z');
      break;
    case 'deer':
      paint(ink, 'M31 36L10 23V2L20 19L29 23L27 3L42 35H58L73 3L71 23L80 19L90 2V23L69 36L97 29L67 58L57 92H43L33 58L3 29Z');
      eyes();
      paint(bone, 'M42 55H58L50 82Z');
      break;
    case 'vineSnake':
      paint(ink, 'M12 70Q26 85 60 70Q5 60 24 38L15 24L45 6L71 24L56 47Q120 62 75 85Q24 102 12 70');
      paint(jade, 'M23 24L45 13L62 24L43 39Z M41 49L78 57L85 68Z');
      paint(gold, 'M26 25H40V32Z M59 25H46V32Z');
      break;
    case 'glowBeetle':
      paint(ink, 'M35 29L25 4L50 22L75 4L65 29L98 22L81 45L100 61L80 59L89 87L65 75L50 96L35 75L11 87L20 59L0 61L19 45L2 22Z');
      paint(jade, 'M45 34V84Q5 56 31 34Z M55 34V84Q95 56 69 34Z');
      paint(gold, 'M50 39L66 55L50 71L34 55Z');
      break;
    case 'puffcap':
      paint(ink, 'M5 59Q11 -5 69 15Q93 25 96 59L62 64L73 89H27L38 64Z');
      paint(coral, 'M13 51Q48 -16 87 51Z');
      crest();
      break;
    case 'orchid':
      paint(coral, 'M50 30Q-8 -16 16 51Q-1 91 43 75L50 98L57 75Q101 91 84 51Q108 -16 50 30');
      paint(ink, 'M50 14L80 53L50 83L20 53Z');
      eyes();
      break;
    case 'feedRoot':
      paint(ink, 'M4 90L25 48L12 12L38 39L50 1L57 52L92 14L77 66L98 88L56 74Z');
      paint(coral, 'M27 66L46 36L52 61L76 47L57 68Z');
      break;
    default:
      // Someone from the sandbox's camp: hooded, with a walking stick.
      paint(ink, 'M30 30L36 9L50 4L64 9L70 30L62 40L80 60L76 92H24L20 60L38 40Z');
      paint(CLOAKS.get(kind) ?? bone, 'M38 13L50 8L62 13L66 29L50 24L34 29Z M50 40L74 62L70 86H30L26 62Z');
      if (detail) paint(bone, 'M40 29L50 26L60 29L57 38H43Z');
      paint(ink, 'M84 20H90V94H84Z');
  }
  return image;
}
