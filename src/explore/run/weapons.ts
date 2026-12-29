import { WEAPONS, type WeaponDef } from '../../econ/gear';
import { createRng } from '../../rng';

// Which special weapons a run's forge can make. The plain ones are on every map. Of the special ones each map has some.

const SPECIAL = ['ironSpear', 'crossbow', 'heartShield', 'heartBow', 'emberSpear', 'boundStaff', 'sporeFlail', 'ribLance'];
const MOST = 4;
export function weaponsHere(seed: number): WeaponDef[] {
  const rng = createRng(seed * 53 + 7);
  const rest = [...SPECIAL];
  while (rest.length > SPECIAL.length - MOST) rest.splice(Math.floor(rng() * rest.length), 1);
  return WEAPONS.filter((w) => !rest.includes(w.id));
}
