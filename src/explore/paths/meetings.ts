import { PEOPLE, type Game, type PersonId, type Stock } from './roads';

// Things that happen on the way in approach A. Each one can push you toward a different road, and some have an extra
// choice only for certain people. Rules only.

export interface Choice {
  label: string;
  /** What it does, one line each. */
  gives: string[];
  /** Only with one of these people. */
  who?: PersonId[];
  pay?: Stock;
  run(g: Game): void;
}
export interface Meeting { title: string; text: string; choices: Choice[] }

const add = (g: Game, s: Stock) => { for (const [k, n] of Object.entries(s)) g.stock[k as keyof typeof g.stock] += n; };
const hurt = (g: Game) => { const p = g.people.find((x) => (g.hurt[x] ?? 0) <= g.day); if (p) g.hurt[p] = g.day + 4; };

export const MEETINGS: Meeting[] = [
  { title: 'A Spindling in the road', text: 'It is as long as your arm, soft and blind, and trailing a broken thread. It turns its face to you.', choices: [
    { label: 'Carry it with you', gives: ['+3 silk'], run: (g) => add(g, { silk: 3 }) },
    { label: 'Take it back to the colonizers', gives: ['+2 trust'], run: (g) => { if (!g.raided) g.trust += 2; } },
    { label: 'Follow where it wants to go', who: ['picker', 'runaway'], gives: ['+5 silk', 'A giant\u2019s weak spot, 1.5x'], run: (g) => { add(g, { silk: 5 }); g.weakSpot = true; } },
  ] },
  { title: 'A rider with no giant', text: 'A colonizer sits by the path with a broken leg. Their hands are still wrapped in rein silk.', choices: [
    { label: 'Carry them home', gives: ['+2 trust'], run: (g) => { if (!g.raided) g.trust += 2; } },
    { label: 'Ask how a giant is stopped', gives: ['A giant\u2019s weak spot, 1.5x'], run: (g) => { g.weakSpot = true; } },
    { label: 'Take the silk and go', gives: ['+3 silk', '-1 trust'], run: (g) => { add(g, { silk: 3 }); g.trust = Math.max(0, g.trust - 1); } },
  ] },
  { title: 'The great tree is down', text: 'The giant leaned on it in the night. It lies across the path, longer than your whole camp.', choices: [
    { label: 'Cut it up', gives: ['+7 wood'], run: (g) => add(g, { wood: 7 }) },
    { label: 'Pick it clean', gives: ['+6 food'], run: (g) => add(g, { food: 6 }) },
    { label: 'Build where it lies', who: ['carpenter', 'smith', 'gunner'], gives: ['+1 ballista'], run: (g) => { if (g.engines.length < 6) g.engines.push('ballista'); } },
  ] },
  { title: 'Tusks at the food store', text: 'A family of moss-backed boars has found your camp, and they like it.', choices: [
    { label: 'Fight them', gives: ['+4 food', 'Each person +1 strength', '1 person hurt'], run: (g) => { add(g, { food: 4 }); g.lessons++; hurt(g); } },
    { label: 'Let them eat', gives: ['-4 food'], run: (g) => { g.stock.food = Math.max(0, g.stock.food - 4); } },
    { label: 'Wrestle the big one', who: ['brawler', 'hunter'], gives: ['+4 food', 'Each person +1 strength'], run: (g) => { add(g, { food: 4 }); g.lessons++; } },
  ] },
  { title: 'An old woman with a cart', text: 'She has walked past nine giants, she says, and sold something to everyone who ran from them.', choices: [
    { label: 'Buy her iron', pay: { food: 4 }, gives: ['+4 iron'], run: (g) => add(g, { iron: 4 }) },
    { label: 'Buy her silk', pay: { wood: 4 }, gives: ['+3 silk'], run: (g) => add(g, { silk: 3 }) },
    { label: 'Out-talk her', who: ['peddler'], gives: ['+4 iron', '+3 silk'], run: (g) => add(g, { iron: 4, silk: 3 }) },
    { label: 'Wave her on', gives: ['Nothing'], run: () => undefined },
  ] },
  { title: 'A footprint like a pond', text: 'It has already filled with rain, and there are fish in it. The next one will be a day ahead.', choices: [
    { label: 'Fish it', gives: ['+6 food'], run: (g) => add(g, { food: 6 }) },
    { label: 'String a snare in the next', pay: { wood: 2 }, gives: ['+1 snare'], run: (g) => { if (g.engines.length < 6) g.engines.push('snare'); } },
    { label: 'Climb its shed bark', who: ['climber', 'lookout'], gives: ['Hooks and rope'], run: (g) => { g.hooks = true; } },
  ] },
];

/** The third meeting offers whoever is left to find: a stranger the colonizers are hunting. */
export const STRANGER: Meeting = { title: 'Somebody is following you', text: 'They step out with empty hands. The colonizers are looking for them, and they will not say why.', choices: [
  { label: 'Take them in', gives: ['+1 person', '-1 trust'], run: (g) => { const p = g.deck.shift(); if (p) g.people.push(p); g.trust = Math.max(0, g.trust - 1); } },
  { label: 'Hand them over', gives: ['+3 trust'], run: (g) => { if (!g.raided) g.trust += 3; } },
  { label: 'Point them north', gives: ['+2 iron, left on a stone'], run: (g) => add(g, { iron: 2 }) },
] };
export const meetingOf = (n: number): Meeting => (n < 0 ? STRANGER : MEETINGS[n]);
export const whoCan = (g: Game, c: Choice): PersonId | undefined => c.who?.find((p) => g.people.includes(p));
export const nameOf = (p: PersonId) => PEOPLE[p].name;
