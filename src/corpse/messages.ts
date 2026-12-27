import { frameLines } from '../fight/describe';
import { ACTIONS, UNIT_KINDS, type KindId } from '../fight/rules';
import { called, type FightState } from '../fight/state';
import type { DungeonEvent, Played } from './dungeon';
import { itemDef } from './mossback';

// The message log and the floating text inside a corpse (Dec 17, after Unfolding). Every turn the squad watches adds plain
// lines to a scrolling log. The few that matter most (a creature falls, a hero falls, a wind-up, a find, a room cleared)
// also float over the map for a moment. Plain data, so it can be tested without a browser.

export type Tone = 'plain' | 'good' | 'bad' | 'warn';

export interface Message {
  text: string;
  tone: Tone;
  /** A short line to float over the map. Only on the messages that matter most. */
  float?: string;
}

/** What one turn says: a line for each thing that happened, with the kills, falls and wind-ups floated. */
export function turnMessages(before: FightState, played: Played): Message[] {
  const unit = (id: string) => before.units.find((u) => u.id === id);
  const The = (id: string, none = id) => called(unit(id) ?? { name: none }, true);
  const out: Message[] = [];
  for (const f of played.turn.frames) {
    const fell = new Set(f.fell);
    for (const text of frameLines(f, before)) {
      // The fall lines are added below with their float, so they are not said twice.
      if ([...fell].some((id) => text === `${The(id)} falls.`)) continue;
      out.push({ text, tone: 'plain' });
    }
    for (const w of f.windups) {
      const strike = ACTIONS[w.type].strike;
      const last = out.findIndex((m) => m.text.startsWith(`${The(w.by)} winds up`));
      const float = `${The(w.by, 'creature')} winds up${strike ? ` a ${ACTIONS[strike].name}` : ''}!`;
      if (last >= 0) out[last] = { ...out[last], tone: 'warn', float };
    }
    for (const id of f.fell) {
      const u = unit(id);
      if (!u) continue;
      const hero = u.side === 'hero';
      out.push({ text: `${The(id)} falls.`, tone: hero ? 'bad' : 'good', float: hero ? `${The(id)} is down!` : `${u.name} slain` });
    }
  }
  return out;
}

/**
 * What the corpse's own events say that the turn lines do not: finds, rooms cleared, creatures giving up. `gain` says what
 * an item is worth ("+3 Food") where that matters more than its name (the economy sandbox), and what the squad does not
 * split between its heroes goes in a bag there. `nameOf` says who took it.
 */
function findText(item: string, gain?: (item: string) => string): string {
  const { name } = itemDef(item);
  if (!gain) return `Found ${name}`;
  // "+3 Snap peas" has said its name already.
  const worth = gain(item);
  return worth.endsWith(name) ? worth : `${worth}: ${name}`;
}

export function eventMessages(events: DungeonEvent[], gain?: (item: string) => string, nameOf: (who: KindId) => string = (who) => `the ${UNIT_KINDS[who].name}`): Message[] {
  const out: Message[] = [];
  for (const e of events) {
    if (e.kind === 'find') out.push({ text: `${findText(e.item, gain)}. It goes to ${e.to === 'pack' ? (gain ? 'the bag' : 'the run pack') : nameOf(e.to)}.`, tone: 'good', float: gain ? gain(e.item) : `Found ${itemDef(e.item).name}` });
    if (e.kind === 'won') {
      const loot = e.loot.map((l) => (gain ? gain(l.item) : itemDef(l.item).name));
      out.push({ text: `The last foe falls.${loot.length ? ` Taken: ${loot.join(', ')}.` : ''}`, tone: 'good', float: `Fight won${loot.length ? `: ${loot.join(', ')}` : ''}` });
    }
    if (e.kind === 'left') out.push({ text: `The creatures lost the squad and go back.`, tone: 'plain' });
  }
  return out;
}
