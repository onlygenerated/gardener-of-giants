import { UNIT_KINDS, type KindId } from '../fight/rules';
import type { FightState } from '../fight/state';
import type { FightEntry } from './log';

// What a finished fight tells the game (milestone 12): who was still standing and what fell, so experience can be
// handed out and the balance log can record the result.

export interface FightInfo {
  where: string;
  inside: boolean;
  auto: boolean;
}

export interface FightReport {
  entry: Omit<FightEntry, 'game' | 'at'>;
  /** Heroes still standing when it ended. */
  standing: KindId[];
  /** Every creature kind that was in it (a feeding root counts with the orchid). */
  foes: KindId[];
}

export function reportFight(info: FightInfo, final: FightState): FightReport {
  const heroes = final.units.filter((u) => u.side === 'hero');
  const standing = heroes.filter((u) => u.alive);
  const foes = final.units.filter((u) => u.side === 'foe').map((u) => u.kind);
  const result = final.phase === 'won' || final.phase === 'lost' || final.phase === 'retreated' ? final.phase : 'draw';
  return {
    entry: {
      where: info.where,
      inside: info.inside,
      foes: [...new Set(foes)].map((k) => UNIT_KINDS[k].name),
      squad: heroes.map((u) => u.kind),
      result,
      rounds: final.round,
      auto: info.auto,
      fallen: heroes.length - standing.length,
      hpLeft: standing.reduce((n, u) => n + u.hp, 0),
      hpMax: heroes.reduce((n, u) => n + u.maxHp, 0),
    },
    standing: standing.map((u) => u.kind),
    foes,
  };
}
