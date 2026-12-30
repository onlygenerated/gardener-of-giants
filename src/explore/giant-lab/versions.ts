import type { PartId } from '../run/parts';

// The ten versions of the fight, and every number that tells them apart. The rules that read them are in lab.ts.

export type VersionId = 'A1' | 'A2' | 'A3' | 'B1' | 'B2' | 'B3' | 'C1' | 'C2' | 'C3' | 'D';

export interface Rules {
  /** How much the giant can take, in strikes like the best one Suggest found for this team under the shared rules. */
  size: number;
  /** People who can change hexes each round. Left out where a move costs energy or stamina. */
  moves?: number;
  /** Taps choose which pieces go off. */
  choose?: boolean;
  /** Only for sizing up a team: this giant never falls. */
  endless?: boolean;
  stages?: boolean;
  mood?: boolean;
  tricks?: boolean;
  pool?: boolean;
  recharge?: boolean;
  stamina?: boolean;
  turns?: boolean;
  ground?: boolean;
  plays?: boolean;
}
export interface Version {
  id: VersionId;
  name: string;
  /** What is different, in two lines. */
  lines: [string, string];
  rules: Rules;
}

/** True in every version. */
export const LAB = {
  camp: 12,
  moves: 3,
  rest: 3,
  /** Bonuses add up: a 2x and a 1.5x make 2.5x. */
  set: 3,
  setMore: 1,
  friendMore: 0.25,
  hide: 2,
  mends: 0.01,
  wears: 0.03,
  machines: 3,
  mostParts: 200,
};
export const STAGES = { plates: 10, rage: 1, heart: 1.3, harmInRage: 0.35, dodge: 0.06, heartEach: 0.1, heals: 0.3 };
/** A strike that takes this share of either bar moves its mood 2 steps. */
export const MOOD_BIG = 0.08;
export const MOODS = [
  { name: 'Asleep', blow: 0, harm: 3, calm: 0.5 },
  { name: 'Drowsy', blow: 0.5, harm: 1.5, calm: 0.75 },
  { name: 'Restless', blow: 1, harm: 1, calm: 1 },
  { name: 'Angry', blow: 1.5, harm: 0.9, calm: 1.5 },
  { name: 'Furious', blow: 2, harm: 0.7, calm: 2.5 },
];
/** What each trick in a strike adds to 1 or takes from it, the rounds until it forgets one, and the least that can be left. */
export const TRICK = { fresh: 0.3, stale: -0.1, forgets: 2, least: 0.25, most: 2 };
/** The pieces' numbers, where a long fight without a limit needs others than the game's. */
export const MORE_P = { thread: 0.15, ram: 65, throwerEach: 4, wound: 1, ember: 1.5 };
export const POOL = { gain: 12, most: 30, move: 1, machine: 4, allIn: 16, allInTimes: 1.75 };
export const CHARGE = { each: 0.5, most: 2 };
export const STAMINA = { gain: 2, start: 3, most: 6, rest: 2, move: 1, room: 4 };
export const TURN = { back: 2, face: 0.5, most: 4 };
export const GROUND = { cracks: 3, fall: 4, hole: 3, gifts: 3, lasts: 2, high: 2, spring: 4 };
export const PLAY = { rests: 2, first: 4, firstMore: 1, eachMore: 0.1, twice: 4, frontMore: 1.5, cover: 0.5, pathMore: 0.2, path: 8 };

/** Small, medium and big pieces, where that matters: what each costs, and how much harder it hits. */
export type Size = 1 | 2 | 3;
export const SIZE_NAME: Record<Size, string> = { 1: 'Small', 2: 'Medium', 3: 'Big' };
export const SIZE_TIMES: Record<Size, number> = { 1: 1, 2: 1.5, 3: 2.5 };
/** Machines hit hard as they are. This is what they do instead, by what they cost in each version. */
export const MACHINE_TIMES = { pool: 1, recharge: 1.75, stamina: 1.25 };
const SMALL: PartId[] = ['teeth', 'borer', 'spore', 'echo', 'cord', 'pearl', 'veil', 'quill'];
const MEDIUM: PartId[] = ['rot', 'ember', 'bell', 'amber', 'thread', 'drum', 'crank'];
export const sizeOf = (id: PartId): Size => (SMALL.includes(id) ? 1 : MEDIUM.includes(id) ? 2 : 3);

export const VERSIONS: Version[] = [
  { id: 'A1', name: 'Three stages', lines: ['Crack its hide with single big hits, then calm its rage while it attacks twice a round.', 'Last comes the heart: many pieces in one strike, because it heals part of what you do each round.'], rules: { size: 1.5, moves: 3, stages: true } },
  { id: 'A2', name: 'Moods', lines: ['Harm makes it angry and calm makes it sleepy, and each mood changes what works.', 'Put it to sleep and your next harm counts 3x, but then it wakes up furious.'], rules: { size: 5.2, moves: 3, choose: true, mood: true } },
  { id: 'A3', name: 'It learns', lines: ['Each kind of combo is a trick. Each one it has not seen for 2 rounds adds 0.3x to the strike.', 'Each one you used last round as well takes 0.1x away.'], rules: { size: 6.7, moves: 3, choose: true, tricks: true } },
  { id: 'B1', name: 'Shared energy', lines: ['Your team gets 12 energy a round. Pieces and moves cost some, and what you save carries over.', 'Big pieces cost more and hit harder. Spend 16 or more at once and the strike counts 1.75x.'], rules: { size: 4, choose: true, pool: true } },
  { id: 'B2', name: 'Recharge', lines: ['Small pieces go off every round, medium ones every 2 rounds, and big ones every 3.', 'A piece you hold back once it is ready charges up to 2x.'], rules: { size: 5, moves: 3, choose: true, recharge: true } },
  { id: 'B3', name: 'Packs and stamina', lines: ['Each person has their own stamina, and a pack that fits 4 small parts or 1 big one with a small one.', 'Machines need someone beside them to work them.'], rules: { size: 4.8, choose: true, stamina: true } },
  { id: 'C1', name: 'It turns', lines: ['Your team stands all around the giant. Behind it everything counts 2x, and in front of it 0.5x.', 'After each strike it turns toward whoever did the most.'], rules: { size: 9.5, moves: 3, turns: true } },
  { id: 'C2', name: 'Breaking ground', lines: ['Its attacks crack the ground, and a round later cracked hexes give way.', 'High ground, springs and echo stones turn up in new places, and are worth moving to.'], rules: { size: 7.2, moves: 3, ground: true } },
  { id: 'C3', name: 'Playbooks', lines: ['Each round you pick a firing order, such as middle out, zigzag or a path you draw.', 'Each has its own bonus, and rests for 2 rounds after you use it.'], rules: { size: 8.7, moves: 3, plays: true } },
  { id: 'D', name: 'Combined', lines: ['Three stages, with pieces that recharge and a playbook you pick each round.', 'Hold big pieces for the hide, take cover and calm the rage, then set off everything on the heart.'], rules: { size: 1.5, moves: 3, choose: true, stages: true, recharge: true, plays: true } },
];
export const versionOf = (id: VersionId) => VERSIONS.find((v) => v.id === id)!;

/** What stands at camp, in the order the giant flattens it, and what each building left standing is worth in the next chapter. */
export const CAMP: { name: string; gives: string }[] = [
  { name: 'Seed bed', gives: '1 rare part' },
  { name: 'Lookout', gives: 'The next giant is seen 5 days earlier' },
  { name: 'Forge', gives: '1 machine plan' },
  { name: 'Stable', gives: 'Trips take 0.75x the time' },
  { name: 'Guest hut', gives: '2 more people' },
  { name: 'Weaving shed', gives: '6 silk' },
  { name: 'Workshop', gives: '1 part of your choice' },
  { name: 'Smokehouse', gives: '20 food' },
  { name: 'Wood store', gives: '20 wood' },
  { name: 'Stone store', gives: '20 stone' },
  { name: 'Well', gives: 'Rest heals 1.25x' },
  { name: 'Hall', gives: 'Everyone keeps their levels' },
];
