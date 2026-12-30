import { createRng, type Rng } from '../../rng';
import { PEOPLE, isHurt, strength, type Game, type PersonId, type PlaceKind } from './roads';

// The short fights at ordinary places in approach A: a few exchanges, with the beast's next two moves in plain sight.
// Everyone in the squad has one trick they can use once a fight, so who came along changes how it is won. Rules only.

export type Beast = 'boar' | 'crawler' | 'cat' | 'moth' | 'guard';
export const BEASTS: Record<Beast, { name: string; charge: number; curl: number; open: number }> = {
  // How likely each of its moves is.
  boar: { name: 'Moss-backed boar', charge: 0.5, curl: 0.1, open: 0.4 },
  crawler: { name: 'Stone crawler', charge: 0.3, curl: 0.45, open: 0.25 },
  cat: { name: 'Thorn cat', charge: 0.5, curl: 0.2, open: 0.3 },
  moth: { name: 'Lantern moth', charge: 0.35, curl: 0.25, open: 0.4 },
  guard: { name: 'Colonizer guards', charge: 0.45, curl: 0.35, open: 0.2 },
};
const AT: Partial<Record<PlaceKind, Beast>> = { orchard: 'boar', thicket: 'cat', quarry: 'crawler', vein: 'crawler', den: 'cat', corpse: 'moth', ruins: 'moth', traders: 'guard', wreck: 'boar', hooks: 'cat', ledge: 'moth' };

export type Mood = 'charge' | 'curl' | 'open';
export const MOODS: Record<Mood, { name: string; line: string }> = {
  charge: { name: 'Charge', line: 'Brace, or 1 hurt' },
  curl: { name: 'Guard', line: 'Hits do half' },
  open: { name: 'Off guard', line: 'Hits do 2x' },
};

/** What each person can do once a fight. Hits are a share of the squad's strength. */
export interface Trick { name: string; line: string; mult: number; safe?: boolean; pierce?: boolean; stun?: number; food?: number }
export const TRICKS: Record<PersonId, Trick> = {
  hunter: { name: 'Aimed shot', line: '2x hit', mult: 2 },
  climber: { name: 'On its back', line: '1.5x hit, through any guard', mult: 1.5, pierce: true },
  brawler: { name: 'Meet the charge', line: '1.5x hit, nobody hurt', mult: 1.5, safe: true },
  picker: { name: 'Silk over the eyes', line: 'Off guard for 2 turns', mult: 0, safe: true, stun: 2 },
  peddler: { name: 'Throw it dinner', line: '1 food. Off guard next turn', mult: 0.5, safe: true, stun: 1, food: 1 },
  runaway: { name: 'Slip behind', line: 'Full hit, nobody hurt', mult: 1, safe: true, pierce: true },
  carpenter: { name: 'Stakes', line: 'Nobody hurt. A charge hurts it 2x', mult: 0.5, safe: true },
  smith: { name: 'Hammer', line: '1.5x hit, through any guard', mult: 1.5, pierce: true },
  gunner: { name: 'Shot from afar', line: 'Full hit, nobody hurt', mult: 1, safe: true },
  lookout: { name: 'Shout a warning', line: 'Nobody hurt. Off guard next turn', mult: 0, safe: true, stun: 1 },
  gardener: { name: 'Sleepy pollen', line: 'Off guard for 2 turns', mult: 0, safe: true, stun: 2 },
};

export interface Skirmish {
  place: number; act: 'go' | 'raid'; beast: Beast; health: number; max: number; round: number; now: Mood; next: Mood; stun: number; used: PersonId[];
  last: string; hit: number; ouch: boolean; over: 'won' | 'lost' | null;
}
export const ROUNDS = 6;
const roll = (rng: Rng, b: Beast): Mood => {
  const r = rng();
  return r < BEASTS[b].charge ? 'charge' : r < BEASTS[b].charge + BEASTS[b].curl ? 'curl' : 'open';
};
export function startSkirmish(g: Game, place: number, act: 'go' | 'raid', care: boolean): Skirmish {
  const p = g.places[place];
  const beast = AT[p.kind] ?? 'boar';
  const rng = createRng(g.seed * 41 + place * 7 + g.day);
  const max = Math.round(p.danger * 2.6);
  return { place, act, beast, max, health: care ? Math.ceil(max / 2) : max, round: 1, now: roll(rng, beast), next: roll(rng, beast), stun: 0, used: [], last: care ? 'You harried it all night. It is half worn out.' : 'It has seen you.', hit: 0, ouch: false, over: null };
}

export type Blow = { t: 'strike' } | { t: 'brace' } | { t: 'trick'; who: PersonId } | { t: 'leave' };
const guard = (m: Mood, pierce = false) => (m === 'open' ? 2 : m === 'curl' && !pierce ? 0.5 : 1);
export function hitFor(g: Game, f: Skirmish, b: Blow): number {
  if (b.t === 'strike') return Math.round(strength(g) * guard(f.now));
  if (b.t !== 'trick') return 0;
  const k = TRICKS[b.who];
  const extra = b.who === 'carpenter' && f.now === 'charge' ? 4 : 1;
  return Math.round(strength(g) * k.mult * extra * guard(f.now, k.pierce));
}
export const safeWith = (b: Blow) => b.t === 'brace' || (b.t === 'trick' && !!TRICKS[b.who].safe);
export const canTrick = (g: Game, f: Skirmish, p: PersonId) => !isHurt(g, p) && !f.used.includes(p) && g.stock.food >= (TRICKS[p].food ?? 0);

/** Changes the game it is given: `hurt` hurts one person there. */
export function exchange(g: Game, b: Blow, hurt: (g: Game, rng: Rng) => PersonId | null): void {
  const f = g.skirmish;
  if (!f || f.over) return;
  const rng = createRng(g.seed * 59 + f.place * 101 + g.day * 7 + f.round);
  if (b.t === 'leave') { f.over = 'lost'; f.last = 'You back away slowly.'; return; }
  f.hit = hitFor(g, f, b);
  f.ouch = false;
  f.health = Math.max(0, f.health - f.hit);
  const words: string[] = [];
  if (b.t === 'trick') {
    f.used.push(b.who);
    g.stock.food -= TRICKS[b.who].food ?? 0;
    f.stun = Math.max(f.stun, TRICKS[b.who].stun ?? 0);
    words.push(`${PEOPLE[b.who].name}: ${TRICKS[b.who].name.toLowerCase()}.`);
  }
  if (f.hit) words.push(`${f.hit} damage.`);
  if (f.health <= 0) { f.over = 'won'; f.last = `${words.join(' ')} It is done.`; return; }
  if (f.now === 'charge') {
    if (safeWith(b)) {
      if (b.t === 'brace') { f.stun = Math.max(f.stun, 1); words.push('It breaks on your shields, and stumbles.'); }
    } else {
      const who = hurt(g, rng);
      f.ouch = true;
      words.push(who ? `It hits the ${PEOPLE[who].name}, hurt for 4 days.` : 'It hits hard.');
    }
  } else if (b.t === 'brace') words.push('Nothing came.');
  f.last = words.join(' ');
  f.round++;
  f.now = f.stun > 0 ? 'open' : f.next;
  if (f.stun > 0) f.stun--;
  else f.next = roll(rng, f.beast);
  if (f.round > ROUNDS || g.people.every((p) => isHurt(g, p))) { f.over = 'lost'; f.last += ' You have to pull back.'; }
}
