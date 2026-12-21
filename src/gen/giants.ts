import type { Point } from './horned';

export const giants = ['Rootstag', 'Mireback', 'Burrowback', 'Puffwarden', 'Skywhale'] as const;
export type Giant = typeof giants[number];
type Brush = (id: string, radius: number, ...points: Point[]) => void;

// Lab studies. Points are column and row on a 55 by 86 staggered grid.
export function drawGiant(kind: Giant, draw: Brush, roll: (low: number, high: number) => number) {
  const heart: Point = [27,31];
  const side = roll(0,1) ? 1 : -1;
  const entry: Point = [roll(17,37),81];
  const boar: Point = [27 + side*roll(6,15),roll(69,73)];
  const log: Point = [27 - side*roll(5,13),roll(57,61)];
  const lynx: Point = [roll(24,30),49];
  const sap: Point = [27 - side*roll(14,20),roll(66,72)];
  const shelf: Point = [27 + side*roll(14,20),roll(56,61)];
  const width = () => roll(15,26)/10;
  const bend = (a: Point, b: Point): Point =>
    [(a[0]+b[0])/2 + roll(-5,5), (a[1]+b[1])/2 + roll(-3,3)];
  const path = (id: string, a: Point, b: Point) => draw(id,width(),a,bend(a,b),b);
  path('a',entry,boar);
  path('c',roll(0,1) ? entry : boar,sap);
  path('d',sap,log);
  path('e',boar,shelf);
  path('d',log,lynx);
  path('e',shelf,lynx);
  if (roll(0,1)) path('d',boar,log);
  let peak: Point = [27,6];
  let prize: Point = [27,13];
  draw('k',2.2,[27,28],[27,17]);
  for (const sign of [-1,1]) {
    const p = (x: number,y: number): Point => [27 + sign*x,y];
    const reach = roll(16,21);
    const joint = p(roll(9,14),roll(37,43));
    const outer = p(reach,roll(32,38));
    const foot = sign === side ? shelf : log;
    const join = roll(0,1) ? heart : lynx;
    switch (kind) {
      case 'Rootstag':
        // Buried roots, a divided trunk and a forked crown.
        for (const base of [foot,sign === side ? boar : sap]) {
          draw('e',width(),base,p(roll(19,23),base[1]+4),p(24,base[1]+roll(6,11)));
        }
        draw('g',width(),lynx,joint,p(roll(5,8),34),heart);
        draw('h',2,joint,outer,p(23,roll(26,30)));
        draw('i',2.1,lynx,p(roll(0,4),40),heart);
        if (join === lynx) draw('g',1.6,foot,joint);
        draw('k',3.8,[27,17],p(2,15));
        draw('k',1.6,p(3,17),p(11,20),p(14,18));
        draw('k',1.5,p(4,13),p(12,12),p(19,8),p(22,3));
        draw('k',1.2,p(11,12),p(9,7),p(10,2));
        draw('bone',1,p(16,10),p(16,4));
        draw('bone',1,p(19,8),p(24,8));
        peak = [37,3];
        prize = [5,3];
        break;
      case 'Mireback':
        // Silt islands and exposed ribs. Some ribs stop short of the shore.
        draw('c',roll(4,6),sign === side ? boar : sap);
        draw('e',roll(4,6),foot);
        draw('g',2.4,lynx,joint,outer,p(roll(12,17),28));
        draw('i',1.9,heart,p(roll(2,5),39),lynx);
        for (const y of [32,39,46]) {
          const start = y === 32 ? heart : y === 46 ? lynx : p(3,39);
          draw('h',1.6,start,p(10,y-2),p(y === 39 || roll(0,1) ? reach : 13,y+roll(0,3)));
          draw('bone',1,p(reach,y+1),p(reach+3,y-2));
        }
        draw('k',4,[27,18],p(7,17));
        draw('k',2.5,p(7,17),p(9,10),p(7,5));
        draw('bone',1.3,p(7,5),p(5,2));
        draw('k',3.3,[27,16],[27,5]);
        prize = [18,10];
        break;
      case 'Burrowback':
        // Digging tunnels climb concentric shell plates to a wedge-shaped skull.
        draw('e',2.4,foot,p(reach,53),p(24,43),outer,p(12,27),heart);
        draw('g',2.2,lynx,p(14,50),p(24,43));
        draw('h',width(),lynx,joint,p(roll(8,13),33),heart);
        draw('i',1.8,joint,roll(0,1) ? outer : join);
        draw('k',3.6,[27,18],p(6,16),[27,6]);
        draw('k',2,p(7,16),p(16,21),p(22,15),p(20,9));
        for (const x of [16,20,24]) draw('bone',1.1,p(21,15),p(x,7));
        draw('bone',1.7,[27,8],[27,2]);
        prize = [47,10];
        break;
      case 'Puffwarden':
        // Hanging filaments lead into a ring of gas sacs and a spore vent.
        draw('a',1.45,foot,p(roll(16,22),69),p(roll(12,23),roll(74,82)));
        draw('g',3.2,lynx,p(13,52),p(21,45),outer,p(16,28),p(9,29));
        draw('h',roll(42,57)/10,outer);
        draw('i',2.4,heart,joint,lynx);
        draw('h',2.1,joint,roll(0,1) ? outer : p(21,45));
        draw('k',3.4,[27,19],p(10,19),p(15,20));
        draw('k',2.5,p(10,19),p(7,12),[27,10]);
        draw('k',4,[27,7]);
        draw('bone',1,p(5,9),p(10,5));
        prize = [42,20];
        break;
      case 'Skywhale':
        // Forked flukes, collapsed bladder caves, swept fin cliffs and broad brow.
        draw('a',2.4,entry,p(roll(12,16),78),p(22,roll(69,75)));
        draw('g',width(),lynx,p(roll(5,9),42),p(8,34),heart);
        draw('h',2.8,p(8,34),p(16,38),p(24,roll(47,53)),p(21,39),p(14,31),heart);
        draw('i',2,join,p(2,40),heart);
        if (roll(0,1)) draw('g',1.6,p(7,42),p(16,38));
        draw('k',4,[27,19],p(9,17),p(9,9),p(5,6),[27,6]);
        draw('k',1.8,p(10,17),p(16,13),p(13,7));
        draw('bone',1,p(12,7),p(6,2),[27,2]);
        prize = [11,13];
        break;
    }
  }
  draw('c',3,sap);
  draw('e',3,shelf);
  draw('a',2,entry);
  draw('b',4,boar);
  draw('d',4,log);
  draw('f',4,lynx);
  draw('j',5.1,heart);
  return { features: { a: entry, b: boar, d: log, f: lynx, j: heart, k: peak }, prize };
}
