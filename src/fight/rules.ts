// Every tunable number of the fight engine lives here, so balance is an edit and not a search.
// The engine is Sightline's classic simultaneous rounds (games/sightline), ported to TypeScript and
// extended with terrain sight lines, cover, fog and wind-ups that land a round later.
//
// The heroes and creatures below are milestone 2 placeholders for the test fight. Milestone 3 brings
// the real Hunter, Brewer and Spotter kits and the six creatures.

export type Side = 'hero' | 'foe';

/**
 * One kind of action.
 * - move: lands on its first tick. `reach` hexes along one of the six directions.
 * - shot: aim locks on the first tick where the target stands, before moves; it lands after moves on that
 *   same tick along the locked line and hits the first foe on it (allies are passed through).
 * - windup: no damage. On its first tick it marks hexes around its target; the matching strike lands on
 *   those hexes at the first tick of the next round. So the player sees the danger a whole round ahead.
 * - strike: the landing of a wind-up. Hits every foe standing on the marked hexes after moves on its first tick.
 */
export type ActionId = 'step' | 'dash' | 'quick' | 'aimed' | 'gore' | 'rearUp' | 'slam' | 'spit' | 'swell' | 'burst';

export interface ActionDef {
  name: string;
  /** Fits a lane block. */
  short: string;
  cost: number;
  effect: 'move' | 'shot' | 'windup' | 'strike';
  reach?: number;
  damage?: number;
  /** In hexes. A shot cannot be planned at, or land on, a foe farther away. */
  range?: number;
  /** windup: the strike it sets up, and the shape it marks. */
  strike?: ActionId;
  shape?: 'arc' | 'burst';
}

export const ACTIONS: Record<ActionId, ActionDef> = {
  step: { name: 'Step', short: 'Step', cost: 15, effect: 'move', reach: 1 },
  dash: { name: 'Dash', short: 'Dash', cost: 25, effect: 'move', reach: 2 },
  quick: { name: 'Quick shot', short: 'Quick', cost: 20, effect: 'shot', damage: 2, range: 4 },
  aimed: { name: 'Aimed shot', short: 'Aimed', cost: 40, effect: 'shot', damage: 5, range: 5 },
  gore: { name: 'Gore', short: 'Gore', cost: 20, effect: 'shot', damage: 2, range: 1 },
  rearUp: { name: 'Rear up', short: 'Rear', cost: 20, effect: 'windup', strike: 'slam', shape: 'arc' },
  slam: { name: 'Slam', short: 'Slam', cost: 15, effect: 'strike', damage: 5 },
  spit: { name: 'Spit', short: 'Spit', cost: 20, effect: 'shot', damage: 2, range: 4 },
  swell: { name: 'Swell', short: 'Swell', cost: 25, effect: 'windup', strike: 'burst', shape: 'burst' },
  burst: { name: 'Spore burst', short: 'Burst', cost: 10, effect: 'strike', damage: 3 },
};

export function actionDef(id: ActionId): ActionDef {
  return ACTIONS[id];
}

export interface UnitKind {
  name: string;
  side: Side;
  hp: number;
  /** Hexes it sees, before terrain blocks the view. */
  sight: number;
  /** Actions the player can plan (heroes) or the AI uses (creatures). */
  actions: ActionId[];
  /** One line for the details view. */
  note: string;
}

export type KindId = 'hunter' | 'brewer' | 'thornback' | 'spitter';

export const UNIT_KINDS: Record<KindId, UnitKind> = {
  hunter: {
    name: 'Hunter',
    side: 'hero',
    hp: 12,
    sight: 4,
    actions: ['step', 'dash', 'quick', 'aimed'],
    note: 'Prototype kit: Step, Dash, Quick shot, Aimed shot.',
  },
  brewer: {
    name: 'Brewer',
    side: 'hero',
    hp: 12,
    sight: 4,
    actions: ['step', 'dash', 'quick', 'aimed'],
    note: 'Prototype kit for now. Bombs and salves come in milestone 3.',
  },
  thornback: {
    name: 'Thornback',
    side: 'foe',
    hp: 14,
    sight: 4,
    actions: ['step', 'dash', 'gore', 'rearUp', 'slam'],
    note: 'Test brute. Gores up close, rears up to slam the three hexes in front of it.',
  },
  spitter: {
    name: 'Spitter',
    side: 'foe',
    hp: 8,
    sight: 5,
    actions: ['step', 'spit', 'swell', 'burst'],
    note: 'Test sniper. Spits from range, swells up to burst spores over a hero and the hexes round them.',
  },
};

export function unitKind(id: KindId): UnitKind {
  return UNIT_KINDS[id];
}

export const FIGHT = {
  /** Every unit's lane is this many ticks long. Unused time is Wait. */
  roundTicks: 60,
  /** The fight is called off as a draw if both sides still stand after this many rounds. */
  maxRounds: 20,
  /** A unit in cover takes this share of ranged damage from farther than one hex. */
  coverFactor: 0.5,
  /** How wide a unit is to a shot, in hex sizes (center to corner is 1, neighbors are about 1.73 apart). */
  unitRadius: 0.6,
  /** Replay speed. 60 ticks at 55 ms is a little over 3 seconds a round. */
  replayTickMs: 55,
};

/** Creature AI tunables. Chances are per round. */
export const AI = {
  thornback: {
    /** Chance to end a round adjacent to its target by rearing up instead of goring again. */
    windupChance: 0.5,
    /** Most movement actions it plans in one round. */
    maxMoves: 2,
  },
  spitter: {
    windupChance: 0.4,
    /** It likes to stand this many hexes from its target. */
    standOff: 3,
    maxMoves: 2,
  },
  /** With two heroes alive, chance to pick a random one instead of the nearest. */
  spread: 0.25,
};
