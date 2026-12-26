import { ATTRIBUTE_IDS, FIRST, GUESTS, NAMES, START, type Attribute, type Job, type Person, type SkillId } from '../src/econ/people';

// The same people in every test of the economy sandbox, where a real game deals out new ones: strong, sharp and agile to
// start with, and guests who are each good at something. Not a test file itself.

const KNOWS: Record<Attribute, SkillId> = { strength: 'hardy', agility: 'sharpshot', knack: 'healer', wits: 'mark' };
const LOOKS = [...FIRST, ...GUESTS];
function someone(id: string, strength: number, agility: number, knack: number, wits: number, job: Job): Person {
  const n = LOOKS.findIndex((x) => x.id === id);
  const attributes = { strength, agility, knack, wits };
  return { ...LOOKS[n], name: NAMES[n], ...(n < FIRST.length && { first: true }), attributes, skills: ATTRIBUTE_IDS.filter((a) => attributes[a] >= START.skillAt).map((a) => KNOWS[a]), job };
}

export const START_PEOPLE: Person[] = [someone('first', 6, 4, 2, 4, 'trip'), someone('second', 4, 4, 4, 8, 'trip'), someone('third', 4, 8, 2, 4, 'free')];
const CAMP: Person[] = [
  someone('weaver', 4, 6, 8, 2, 'free'), someone('mason', 8, 2, 4, 2, 'free'), someone('fisher', 4, 6, 2, 4, 'free'), someone('carver', 4, 6, 8, 2, 'free'), someone('forager', 4, 8, 2, 4, 'free'),
  someone('tanner', 6, 4, 4, 2, 'free'), someone('piper', 4, 6, 2, 8, 'free'), someone('mapmaker', 4, 4, 2, 8, 'free'), someone('potter', 6, 4, 4, 4, 'free'), someone('drover', 8, 4, 2, 4, 'free'),
];
export const guest = (id: string, job: Job = 'free'): Person => ({ ...CAMP.find((g) => g.id === id)!, job });
/** Someone with other attributes, and no skill for them yet. */
export const withA = (x: Person, attributes: Partial<Person['attributes']>): Person => ({ ...x, attributes: { ...x.attributes, ...attributes } });
