// Every tunable number of the fight engine lives here, so balance is an edit and not a search.
// The engine is Sightline's classic simultaneous rounds (games/sightline), ported to TypeScript and
// extended with terrain sight lines, cover, fog and wind-ups that land a round later.
//
// Milestone 3 put the real kits here: the Hunter, the Brewer and the Spotter, and the six regular
// creatures (the moss-backed boar and hollow deer outside, the moss boar, vine snake, puffcap and glow
// beetle inside). The numbers are first guesses for the open test arena, not balanced yet.

export type Side = 'hero' | 'foe';

/**
 * One kind of action.
 * - move: lands on its first tick. `reach` hexes along one of the six directions.
 * - shot: aim locks on the first tick where the target stands, before moves; it lands after moves on that
 *   same tick along the locked line and hits the first foe on it (allies are passed through).
 * - windup: no damage. On its first tick it marks hexes around its target; the matching strike lands on
 *   those hexes at the first tick of the next round. So the player sees the danger a whole round ahead.
 * - strike: the landing of a wind-up. Hits every foe standing on the marked hexes after moves on its first tick.
 * - mark: on its first tick it marks one foe. Every hero hit on that foe does `bonus` more until the round ends.
 * - lob: a thrown bomb. It aims at a hex chosen when planning, and on its first tick, after moves, it hurts
 *   every foe on that hex or next to it.
 * - heal: on its first tick it restores hit points to one living hero within `range`, before any damage lands.
 * - cut: on its first tick, after moves, it hacks down the vines on one hex next to the hero (milestone 4).
 * - retreat: on its first tick, after damage, the hero pulls the whole squad out if it still stands on a board-edge hex
 *   (inside a corpse: on a doorway hex just outside the chamber, milestone 13).
 * - feed: the strangler orchid draws on the heart through its feeding roots (milestone 10). On its first tick, before any
 *   damage lands, it heals itself `heal` hit points for every feeding root still alive.
 */
export type ActionId =
  | 'step'
  | 'dash'
  | 'quick'
  | 'aimed'
  | 'mark'
  | 'bomb'
  | 'salve'
  | 'cut'
  | 'retreat'
  | 'sling'
  | 'javelin'
  | 'snap'
  | 'steady'
  | 'dart'
  | 'heavyJavelin'
  // The Ember spear (milestone 12).
  | 'emberJab'
  | 'emberThrow'
  | 'gore'
  | 'pawGround'
  | 'trample'
  | 'insects'
  | 'lash'
  | 'nip'
  | 'bite'
  // Bump to melee (step F2): a hero's blow at a creature next to it with no melee weapon in hand, inside a corpse.
  | 'hit'
  // Melee weapons (two weapon slots): used by walking into a creature, and a spear's Reach from two hexes.
  | 'knife'
  | 'spearThrust'
  | 'staffBlow'
  | 'sickle'
  | 'hatchet'
  | 'sporeBurst'
  // The moss lynx and the strangler orchid (milestone 10).
  | 'claw'
  | 'crouch'
  | 'pounce'
  | 'feed'
  | 'thorn'
  | 'drawBack'
  | 'vineLash'
  // The economy sandbox's own (docs/proposals/economy.md). No hero, creature or weapon of the campaign has these.
  | 'burrBomb'
  | 'torch'
  | 'strongSalve'
  | 'bigBurr'
  | 'heavyStone'
  | 'stoneThrust'
  | 'longQuick'
  | 'longAimed'
  | 'ironThrust'
  | 'shieldShove'
  | 'heartQuick'
  | 'heartAimed'
  | 'bolt'
  | 'fullDraw'
  | 'sparkJab'
  | 'sparkThrow'
  | 'boundBlow'
  | 'boundStones'
  | 'flailBlow'
  | 'sacThrow'
  | 'lanceThrust'
  | 'lanceThrow'
  | 'antlerBlow'
  | 'antlerStones';

export interface ActionDef {
  name: string;
  /** Fits a lane block. */
  short: string;
  cost: number;
  effect: 'move' | 'shot' | 'windup' | 'strike' | 'mark' | 'lob' | 'heal' | 'cut' | 'retreat' | 'feed';
  reach?: number;
  damage?: number;
  /** In hexes. A shot cannot be planned at, or land on, a foe farther away. */
  range?: number;
  /** windup: the strike it sets up, and the shape it marks. */
  strike?: ActionId;
  shape?: 'arc' | 'burst' | 'line';
  /** mark: extra damage on each hit against the marked foe. */
  bonus?: number;
  /** heal: hit points restored. feed: hit points restored for each feeding root still alive. */
  heal?: number;
  /** One line for the details view. */
  note?: string;
  /**
   * A melee blow (two weapon slots). The player uses it only by walking into a creature next to the hero, or, when its
   * range is longer than 1 (a spear), with the Reach button. Shots that are not melee are fired only with Fire.
   */
  melee?: boolean;
  /** Comes out of the squad's shared bag, with a button of its own (economy sandbox). */
  fromBag?: boolean;
  /** lob: whoever it hits is slowed for this many rounds, and takes twice as long over everything. */
  slows?: number;
  /** lob: how many hexes from where it lands it still strikes. 1 when missing. */
  radius?: number;
  /** lob: burns away the vines where it lands and all that hang together with them, and lights what is in them. It only strikes the hexes that burn. */
  burns?: boolean;
  /** shot: every other foe next to the one it hits takes this much. */
  splash?: number;
}

export const ACTIONS: Record<ActionId, ActionDef> = {
  step: { name: 'Step', short: 'Step', cost: 15, effect: 'move', reach: 1 },
  dash: { name: 'Dash', short: 'Dash', cost: 25, effect: 'move', reach: 2 },
  quick: { name: 'Quick shot', short: 'Quick', cost: 20, effect: 'shot', damage: 2, range: 4 },
  aimed: { name: 'Aimed shot', short: 'Aimed', cost: 40, effect: 'shot', damage: 5, range: 5 },
  mark: {
    name: 'Mark',
    short: 'Mark',
    cost: 20,
    effect: 'mark',
    range: 5,
    bonus: 2,
    note: 'Marks a weak spot. Every hero hit on that foe does 2 more until the round ends, the marking tick included.',
  },
  bomb: {
    name: 'Bomb',
    short: 'Bomb',
    cost: 30,
    effect: 'lob',
    damage: 4,
    range: 4,
    note: 'Thrown at a hex you pick. Hurts every foe on it or next to it, and no ally.',
  },
  salve: { name: 'Salve', short: 'Salve', cost: 20, effect: 'heal', heal: 4, range: 2, note: 'Restores 4 health to one living hero within 2 hexes, you included, before damage lands.' },
  cut: {
    name: 'Cut',
    short: 'Cut',
    cost: 20,
    effect: 'cut',
    note: 'Hacks down the vines on one hex next to you. Cut vines no longer block sight or shots, and nothing can hide in them.',
  },
  retreat: {
    name: 'Retreat',
    short: 'Retreat',
    cost: 20,
    effect: 'retreat',
    note: 'Only from a hex on the edge of the board, or inside a corpse from a doorway just outside the chamber. If this hero is still standing when it starts, the whole squad pulls out and the fight ends.',
  },
  sling: { name: 'Sling', short: 'Sling', cost: 20, effect: 'shot', damage: 2, range: 6 },
  javelin: { name: 'Javelin', short: 'Javelin', cost: 40, effect: 'shot', damage: 4, range: 7 },
  // Weapons chosen at camp (milestone 6) swap these in for a hero's shots. The numbers live here with every other action.
  snap: { name: 'Snap shot', short: 'Snap', cost: 15, effect: 'shot', damage: 2, range: 3 },
  steady: { name: 'Steady shot', short: 'Steady', cost: 35, effect: 'shot', damage: 4, range: 4 },
  dart: { name: 'Blowgun dart', short: 'Dart', cost: 10, effect: 'shot', damage: 1, range: 5 },
  heavyJavelin: { name: 'Heavy javelin', short: 'Heavy', cost: 50, effect: 'shot', damage: 5, range: 7 },
  // The Ember spear (milestone 12): a fire-sap tip that sets fungus and moss creatures burning (see BURN).
  emberJab: { name: 'Ember jab', short: 'Jab', cost: 20, effect: 'shot', damage: 3, range: 2, melee: true, note: 'A short, hot thrust with reach. Sets fungus and moss creatures burning.' },
  emberThrow: { name: 'Ember throw', short: 'Throw', cost: 40, effect: 'shot', damage: 5, range: 4, note: 'The spear thrown whole. Sets fungus and moss creatures burning.' },
  gore: { name: 'Gore', short: 'Gore', cost: 20, effect: 'shot', damage: 2, range: 1 },
  pawGround: { name: 'Paw the ground', short: 'Paw', cost: 20, effect: 'windup', strike: 'trample', shape: 'line' },
  trample: { name: 'Trample', short: 'Trample', cost: 15, effect: 'strike', damage: 3 },
  insects: { name: 'Insect swarm', short: 'Insects', cost: 20, effect: 'shot', damage: 2, range: 3 },
  lash: { name: 'Lash', short: 'Lash', cost: 30, effect: 'shot', damage: 2, range: 2 },
  nip: { name: 'Nip', short: 'Nip', cost: 20, effect: 'shot', damage: 1, range: 1 },
  bite: { name: 'Bite', short: 'Bite', cost: 25, effect: 'shot', damage: 1, range: 1 },
  hit: { name: 'Bare hands', short: 'Fists', cost: 20, effect: 'shot', damage: 1, range: 1, melee: true, note: 'A punch with no melee weapon in hand. Walk into a creature to strike it.' },
  // Melee weapons (two weapon slots). Walk into a creature to strike; a spear also reaches two hexes with the Reach button.
  knife: { name: 'Knife', short: 'Knife', cost: 15, effect: 'shot', damage: 2, range: 1, melee: true, note: 'A quick cut at a creature next to you.' },
  spearThrust: { name: 'Spear thrust', short: 'Thrust', cost: 20, effect: 'shot', damage: 2, range: 2, melee: true, note: 'Reaches two hexes: walk into a creature, or use Reach on one two hexes off.' },
  staffBlow: { name: 'Staff blow', short: 'Staff', cost: 20, effect: 'shot', damage: 2, range: 1, melee: true, note: 'A crack with the walking staff.' },
  sickle: { name: 'Sickle', short: 'Sickle', cost: 20, effect: 'shot', damage: 2, range: 1, melee: true, note: 'The herb sickle, sharp enough for more than herbs.' },
  hatchet: { name: 'Hatchet', short: 'Hatchet', cost: 35, effect: 'shot', damage: 3, range: 1, melee: true, note: 'A slow, heavy chop.' },
  // The moss lynx: it crouches where the squad can read it, then pounces on the hexes round its target.
  claw: { name: 'Claw', short: 'Claw', cost: 20, effect: 'shot', damage: 2, range: 1 },
  crouch: { name: 'Crouch', short: 'Crouch', cost: 20, effect: 'windup', strike: 'pounce', shape: 'burst' },
  pounce: { name: 'Pounce', short: 'Pounce', cost: 15, effect: 'strike', damage: 4 },
  // The strangler orchid: a feed that closes its wounds, thorns for anyone close, and a vine lash with a tell a round ahead.
  feed: { name: 'Feed', short: 'Feed', cost: 25, effect: 'feed', heal: 3, note: 'Heals the orchid 3 for every feeding root still alive.' },
  thorn: { name: 'Thorn', short: 'Thorn', cost: 25, effect: 'shot', damage: 2, range: 2 },
  drawBack: { name: 'Draw back', short: 'Draw', cost: 20, effect: 'windup', strike: 'vineLash', shape: 'burst' },
  vineLash: { name: 'Vine lash', short: 'Lash', cost: 15, effect: 'strike', damage: 4 },
  // Not in any kit: what a puffcap does when it dies.
  sporeBurst: { name: 'Spore burst', short: 'Burst', cost: 0, effect: 'strike', damage: 2 },
  // The economy sandbox: what the squad's bag holds, and the weapons its forge makes.
  burrBomb: { name: 'Burr bomb', short: 'Burrs', cost: 30, effect: 'lob', damage: 2, range: 4, fromBag: true, slows: 3, note: 'Bursts over a hex and those next to it. Foes caught in the burrs take twice as long over everything for 3 rounds.' },
  torch: { name: 'Resin torch', short: 'Torch', cost: 20, effect: 'lob', damage: 1, range: 3, fromBag: true, burns: true, note: 'Burns away a whole curtain of vines, and sets alight whatever is in it. Also lights a moss or fungus creature.' },
  strongSalve: { name: 'Strong salve', short: 'Strong', cost: 20, effect: 'heal', heal: 8, range: 2, fromBag: true, note: 'Restores 8 health to one living hero within 2 hexes, you included, before damage lands.' },
  bigBurr: { name: 'Big burr bomb', short: 'Big', cost: 30, effect: 'lob', damage: 4, range: 4, radius: 2, fromBag: true, slows: 3, note: 'Bursts over a hex and everything within 2 of it. Foes caught in the burrs take twice as long over everything for 3 rounds.' },
  heavyStone: { name: 'Heavy stone', short: 'Stone', cost: 40, effect: 'shot', damage: 4, range: 5 },
  stoneThrust: { name: 'Stone thrust', short: 'Thrust', cost: 20, effect: 'shot', damage: 3, range: 2, melee: true, note: 'Reaches two hexes, and hits harder than a bone point.' },
  longQuick: { name: 'Quick shot', short: 'Quick', cost: 20, effect: 'shot', damage: 3, range: 5 },
  longAimed: { name: 'Aimed shot', short: 'Aimed', cost: 40, effect: 'shot', damage: 6, range: 6 },
  ironThrust: { name: 'Iron thrust', short: 'Thrust', cost: 20, effect: 'shot', damage: 4, range: 2, melee: true, note: 'Reaches two hexes, and hits harder than a stone point.' },
  shieldShove: { name: 'Shove', short: 'Shove', cost: 20, effect: 'shot', damage: 2, range: 1, melee: true, note: 'The edge of the shield, put hard into whatever is close.' },
  heartQuick: { name: 'Light shot', short: 'Light', cost: 15, effect: 'shot', damage: 2, range: 5, note: 'Springs back at once, so the next one comes twice as soon.' },
  heartAimed: { name: 'Full draw', short: 'Full', cost: 40, effect: 'shot', damage: 6, range: 7 },
  bolt: { name: 'Light bolt', short: 'Bolt', cost: 20, effect: 'shot', damage: 4, range: 5 },
  fullDraw: { name: 'Full draw', short: 'Full', cost: 40, effect: 'shot', damage: 7, range: 6 },
  sparkJab: { name: 'Ember jab', short: 'Jab', cost: 20, effect: 'shot', damage: 4, range: 2, melee: true, note: 'A short, hot thrust with reach. Sets fungus and moss creatures burning.' },
  sparkThrow: { name: 'Ember throw', short: 'Throw', cost: 40, effect: 'shot', damage: 6, range: 4, note: 'The spear thrown whole. Sets fungus and moss creatures burning.' },
  boundBlow: { name: 'Light blow', short: 'Blow', cost: 15, effect: 'shot', damage: 2, range: 1, melee: true, note: 'Springy, so the next one comes twice as soon.' },
  boundStones: { name: 'Thrown stones', short: 'Stones', cost: 20, effect: 'shot', damage: 3, range: 4 },
  flailBlow: { name: 'Flail blow', short: 'Flail', cost: 20, effect: 'shot', damage: 5, range: 1, melee: true, splash: 2, note: 'Bursts a sac. Every other foe next to the one it hits takes 2.' },
  sacThrow: { name: 'Thrown sac', short: 'Sac', cost: 20, effect: 'shot', damage: 3, range: 4, splash: 1, note: 'Every other foe next to the one it hits takes 1.' },
  lanceThrust: { name: 'Lance thrust', short: 'Lance', cost: 20, effect: 'shot', damage: 6, range: 2, melee: true, note: 'Reaches two hexes.' },
  lanceThrow: { name: 'Lance throw', short: 'Throw', cost: 40, effect: 'shot', damage: 8, range: 4 },
  antlerBlow: { name: 'Antler blow', short: 'Antler', cost: 20, effect: 'shot', damage: 4, range: 1, melee: true, note: 'Strikes hard, and never splinters.' },
  antlerStones: { name: 'Thrown stones', short: 'Stones', cost: 20, effect: 'shot', damage: 3, range: 4 },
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
  /** Taken off every hit, to a least of 1. Applied before the Hunter's mark adds its bonus. */
  armor?: number;
  /** Extra damage on a hit while another of its kind stands next to the victim. */
  swarm?: number;
  /** Hits every hero on its hex or next to it when it dies. */
  onDeath?: ActionId;
  /** Spore patches do not hurt it. */
  sporeproof?: boolean;
  /** Hides in undergrowth: while it stands on a hex that hides, only a hero next to it can see it, until it attacks. */
  hides?: boolean;
  /** Per fight, in place of the camp supplies of a later milestone. */
  stock?: Partial<Record<ActionId, number>>;
  /** Moving gives it away: a creature that hides is seen on any round it moves, not only when it attacks. */
  movesGiveAway?: boolean;
  /** A part of a bigger creature (a feeding root): it falls the moment the creature named here does. */
  partOf?: KindId;
  /** Moss or fungus: a hit from an Ember spear sets it burning (milestone 12). */
  flammable?: boolean;
  /** Fast (step F3): in turn order its moves are quick, so it takes two steps to a hero's one. Shown with a cue on the map. */
  fast?: boolean;
}

/**
 * Traits that change sight and waking (Bigger maps and sight, from stats-and-roles). Nothing gives a hero a trait yet: these
 * are the hooks for when traits are built. Keen Eye sees farther; Light Step does not wake sleeping creatures by coming close.
 */
export type Trait = 'keenEye' | 'lightStep';

export const TRAITS = {
  /** Keen Eye adds this much to a hero's sight. */
  keenEyeSight: 2,
};

/** The people of the economy sandbox (docs/proposals/economy.md): the three who start, then those who move in. The campaign has none of them. */
export const GUEST_KINDS = ['first', 'second', 'third', 'weaver', 'mason', 'fisher', 'carver', 'forager', 'tanner', 'piper', 'mapmaker', 'potter', 'drover', 'silkPicker', 'tuskPeddler', 'lostGardener'] as const;
export type GuestKind = (typeof GUEST_KINDS)[number];

export type KindId = GuestKind | 'hunter' | 'brewer' | 'spotter' | 'boar' | 'mossBoar' | 'deer' | 'vineSnake' | 'puffcap' | 'glowBeetle' | 'mossLynx' | 'orchid' | 'feedRoot';

export const HERO_KINDS: KindId[] = ['hunter', 'brewer', 'spotter'];
/** The creatures a fight can pick. The orchid brings its feeding roots with it, so the roots are not listed. */
export const FOE_KINDS: KindId[] = ['boar', 'deer', 'mossBoar', 'vineSnake', 'puffcap', 'glowBeetle', 'mossLynx', 'orchid'];

/** Someone as frail as they come. What makes one tougher or stronger than another is added as gear, and so is their name. */
const guest: UnitKind = {
  name: 'Camper',
  side: 'hero',
  hp: 6,
  sight: 4,
  actions: ['step', 'dash', 'cut', 'retreat'],
  note: 'One of your camp, handy with any weapon.',
};

export const UNIT_KINDS: Record<KindId, UnitKind> = {
  ...(Object.fromEntries(GUEST_KINDS.map((id) => [id, guest])) as Record<GuestKind, UnitKind>),
  hunter: {
    name: 'Hunter',
    side: 'hero',
    hp: 12,
    sight: 4,
    actions: ['step', 'dash', 'quick', 'aimed', 'mark', 'cut', 'retreat'],
    note: 'Knows beasts. Mark a foe so the squad hits it harder, and read every wind-up and attack time a round early.',
  },
  brewer: {
    name: 'Brewer',
    side: 'hero',
    hp: 12,
    sight: 4,
    actions: ['step', 'dash', 'quick', 'bomb', 'salve', 'cut', 'retreat'],
    note: 'Two bombs and two salves a fight stand in for what the squad gathered.',
    stock: { bomb: 2, salve: 2 },
  },
  spotter: {
    name: 'Spotter',
    side: 'hero',
    hp: 10,
    sight: 6,
    actions: ['step', 'dash', 'sling', 'javelin', 'cut', 'retreat'],
    note: 'The range role. Sees 6 hexes and picks foes off from far away with a sling or a javelin.',
  },
  boar: {
    name: 'Moss-backed boar',
    side: 'foe',
    flammable: true,
    hp: 10,
    sight: 4,
    actions: ['step', 'dash', 'gore'],
    fast: true,
    note: 'Rushes up to two hexes in a straight line, then gores whoever stands next to it.',
  },
  deer: {
    name: 'Hollow deer',
    side: 'foe',
    hp: 8,
    sight: 5,
    actions: ['step', 'dash', 'insects'],
    note: 'Slips out of melee, then sends the insects nesting in its antlers at the weakest hero within 3 hexes.',
  },
  mossBoar: {
    name: 'Moss boar',
    side: 'foe',
    flammable: true,
    hp: 14,
    sight: 4,
    actions: ['step', 'dash', 'gore', 'pawGround', 'trample'],
    fast: true,
    armor: 1,
    note: 'A mossy, tougher cousin. Armor takes 1 off every hit. It paws the ground, then tramples the three hexes in a line in front of it.',
  },
  vineSnake: {
    name: 'Vine snake',
    side: 'foe',
    hp: 7,
    sight: 4,
    actions: ['step', 'lash'],
    hides: true,
    note: 'Stays a hex out of reach and lashes from there. It hides in vines, unseen until a hero stands next to it or it strikes.',
  },
  puffcap: {
    name: 'Puffcap',
    side: 'foe',
    flammable: true,
    hp: 5,
    sight: 3,
    actions: ['step', 'nip'],
    onDeath: 'sporeBurst',
    sporeproof: true,
    note: 'A slow walking mushroom. When it dies it bursts and hurts every hero on its hex or next to it, so kill it from afar.',
  },
  glowBeetle: {
    name: 'Glow beetle',
    side: 'foe',
    hp: 3,
    sight: 4,
    actions: ['step', 'dash', 'bite'],
    swarm: 1,
    note: 'Weak alone. Its bite does 1 more while another beetle stands next to the victim. A bomb is the answer.',
  },
  mossLynx: {
    name: 'Moss lynx',
    side: 'foe',
    flammable: true,
    hp: 16,
    sight: 5,
    actions: ['step', 'dash', 'claw', 'crouch', 'pounce'],
    fast: true,
    hides: true,
    movesGiveAway: true,
    note: 'Stalks the squad hidden in moss, seen only on a round it moves. It crouches a round before it pounces on the hexes round its target, then closes in to claw. Step clear of the marked hexes.',
  },
  orchid: {
    name: 'Strangler orchid',
    side: 'foe',
    hp: 26,
    sight: 6,
    actions: ['feed', 'thorn', 'drawBack', 'vineLash'],
    note: 'Rooted, it never moves. A vine draws back a round before it lashes the hexes round its target, and pollen drifts across the floor. It feeds from the heart and heals while any feeding root lives: cut the roots first.',
  },
  feedRoot: {
    name: 'Feeding root',
    side: 'foe',
    hp: 5,
    sight: 2,
    actions: [],
    partOf: 'orchid',
    note: 'A thick root from the heart to the orchid. Each one still alive lets the orchid heal 3 when it feeds. Shoot them down. They wither when the orchid falls.',
  },
};

export function unitKind(id: KindId): UnitKind {
  return UNIT_KINDS[id];
}

/** Living terrain (milestone 4). Every number the roots, spores and vines use. */
export const LIVING = {
  /** Roots: each root hex a move enters adds this many ticks to the move's cost, for heroes and creatures alike. */
  rootDrag: 10,
  /** Spore patches: a unit standing in one as the round ends takes this much, heroes and creatures alike. */
  sporeDamage: 2,
  /** Pollen clouds (milestone 10): they hurt like spores, and drift this many hexes along the wind each round. */
  pollenDamage: 2,
  pollenDrift: 1,
};

/** Burning (milestone 12): an Ember spear hit sets a moss or fungus creature alight. Hits while it burns start the count again. */
export const BURN = {
  /** Rounds a creature burns, counting the round it was lit. */
  rounds: 3,
  /** Taken as each of those rounds ends. */
  damage: 2,
};

/** Slowed by burrs (economy sandbox): every turn a creature takes costs this many times as much on the clock. */
export const SLOWED = 2;

export const FIGHT = {
  /** Every unit's lane is this many ticks long. Unused time is Wait. */
  roundTicks: 60,
  /** The fight is called off as a draw if both sides still stand after this many rounds. */
  maxRounds: 20,
  /** A unit in cover takes this share of ranged damage from farther than one hex. */
  coverFactor: 0.5,
  /** How wide a unit is to a shot, in hex sizes (center to corner is 1, neighbors are about 1.73 apart). */
  unitRadius: 0.6,
  /** The leader's first hit in a fight does this much more (milestone 8). */
  leaderFirstStrike: 2,
  /** Replay speed. 60 ticks at 55 ms is a little over 3 seconds a round. */
  replayTickMs: 55,
};

/** Automatic fights (milestone 9). */
export const AUTO = {
  /** A health warning shows when a hero is at or below this share of its hit points. */
  warnShare: 0.4,
  /** A salve is worth a round once an ally is missing this many hit points. Careful heroes heal sooner. */
  salveMissing: { aggressive: 4, careful: 3 },
  /** A careful hero steps back when a foe is this close or closer, and does not walk up to a foe closer than this. */
  carefulSpace: 2,
  /** How long the planned round stays on the board before Go is pressed for the player, in ms. */
  planMs: 1200,
  /** How long a finished replay stays before the next round is planned, in ms. */
  restMs: 700,
};

/**
 * The turn-order battle system (the tick clock from Sightline), an alternative to the simultaneous rounds. Every unit has its
 * own clock; the lowest clock acts next and takes one action, whose usual cost goes on its clock. See src/fight/turns.ts.
 */
/** Step F3: in turn order every action is quick, normal or slow, and costs this many ticks on the clock. */
export type Speed = 'quick' | 'normal' | 'slow';
export const SPEEDS: Record<Speed, number> = { quick: 10, normal: 20, slow: 40 };

/**
 * How long each action takes in turn order (step F3). The `cost` in ACTIONS still sizes the 60-tick lanes of the round
 * system in the test arena. A Wait is quick. A move into roots is slow, and a fast creature's moves are one speed quicker.
 */
export const SPEED: Record<ActionId, Speed> = {
  step: 'normal',
  dash: 'slow',
  quick: 'normal',
  aimed: 'slow',
  mark: 'normal',
  bomb: 'slow',
  salve: 'normal',
  cut: 'normal',
  retreat: 'normal',
  sling: 'normal',
  javelin: 'slow',
  snap: 'quick',
  steady: 'slow',
  dart: 'quick',
  heavyJavelin: 'slow',
  emberJab: 'normal',
  emberThrow: 'slow',
  gore: 'normal',
  pawGround: 'normal',
  trample: 'quick',
  insects: 'normal',
  lash: 'normal',
  nip: 'normal',
  bite: 'normal',
  hit: 'normal',
  knife: 'quick',
  spearThrust: 'normal',
  staffBlow: 'normal',
  sickle: 'normal',
  hatchet: 'slow',
  claw: 'normal',
  crouch: 'normal',
  pounce: 'quick',
  feed: 'normal',
  thorn: 'normal',
  drawBack: 'normal',
  vineLash: 'quick',
  sporeBurst: 'quick',
  burrBomb: 'slow',
  torch: 'normal',
  strongSalve: 'normal',
  bigBurr: 'slow',
  heavyStone: 'slow',
  stoneThrust: 'normal',
  longQuick: 'normal',
  longAimed: 'slow',
  ironThrust: 'normal',
  shieldShove: 'normal',
  heartQuick: 'quick',
  heartAimed: 'slow',
  bolt: 'normal',
  fullDraw: 'slow',
  sparkJab: 'normal',
  sparkThrow: 'slow',
  boundBlow: 'quick',
  boundStones: 'normal',
  flailBlow: 'normal',
  sacThrow: 'normal',
  lanceThrust: 'normal',
  lanceThrow: 'slow',
  antlerBlow: 'normal',
  antlerStones: 'normal',
};

export const TURNS = {
  /** What a Wait costs: for a unit with nothing useful to do. Quick (step F3). */
  waitCost: SPEEDS.quick,
  /**
   * A wind-up takes at least this many ticks on the clock. Its strike lands when that unit's clock comes up again, so the
   * squad gets the ticks in between to step off the marked hexes. Since step F3 it is as long as the slowest action and ties
   * go to heroes, so every hero gets a turn to see the warning before the strike lands.
   */
  windupTicks: SPEEDS.slow,
  /** After a strike lands, the creature does not wind up again for this many ticks (rounds give a quiet round between lashes). */
  windupRest: 60,
  /** How long the Hunter's mark lasts on the clock, from the tick it lands. */
  markTicks: 60,
  /** How many turns ahead the turn order shows. */
  orderShown: 6,
  /** Pauses so a phone can follow the fight, in ms: before a creature acts, before an automatic hero acts, and after a turn's replay. */
  foeDelayMs: 380,
  heroDelayMs: 450,
  restMs: 160,
  /** Replay ticks a turn's effects stay on the board. */
  linger: 12,
};

/** The open test arena: a hexagon this many hexes from the middle to the edge (radius 3 is 37 hexes). */
export const ARENA = {
  radius: 3,
  /** Glow beetles always come as a swarm. */
  swarmSize: 3,
  /** The orchid always comes with this many feeding roots (milestone 10). */
  rootCount: 3,
  /** How many pollen clouds the heart hollow starts with. */
  pollenClouds: 3,
};

/** Creature AI tunables. Chances are per round. */
export const AI = {
  boar: {
    /** Most movement actions it plans in one round: two rushes cover 4 hexes. */
    maxMoves: 2,
  },
  mossBoar: {
    /** Chance to end a round adjacent to its target by pawing the ground instead of goring again. */
    windupChance: 0.5,
    maxMoves: 2,
  },
  deer: {
    /** It likes to stand this many hexes from its target. */
    standOff: 3,
    maxMoves: 2,
  },
  vineSnake: {
    standOff: 2,
    maxMoves: 2,
  },
  /** How much a hiding creature likes lashing from vines: taken off a hex's score, so it will give up this much of a perfect stand-off. */
  hideBonus: 4,
  puffcap: {
    /** Two steps a round makes it slow. */
    maxMoves: 2,
  },
  glowBeetle: {
    maxMoves: 2,
  },
  mossLynx: {
    /** It stalks to about this many hexes from its target and no closer, until it crouches. */
    stalkDistance: 3,
    /** Chance, once it is within stalk distance, to crouch this round instead of holding still in the moss. */
    crouchChance: 0.6,
    /** Chance, when it is next to its target, to end the round crouching instead of clawing again. */
    meleeCrouchChance: 0.3,
    maxMoves: 2,
  },
  orchid: {
    /** It only draws a vine back at a hero this close (a lash reaches across most of the hollow). */
    lashRange: 6,
    /** It feeds once it is missing this many hit points, as long as a root lives. */
    feedMissing: 4,
    /** It thorns a hero this close, as often as its lane has room. */
    thornRange: 2,
  },
  /** With two or more heroes alive, chance to pick a random one instead of the nearest. */
  spread: 0.25,
};
