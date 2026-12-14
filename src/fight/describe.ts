import { ACTIONS } from './rules';
import type { Frame } from './resolve';
import type { FightState } from './state';

// Log lines for what happened on one tick of a replay, in plain words.

export function frameLines(frame: Frame, s: FightState): string[] {
  const name = (id: string) => s.units.find((u) => u.id === id)?.name ?? id;
  const The = (id: string) => `The ${name(id)}`;
  const out: string[] = [];
  for (const m of frame.moves) if (m.clash) out.push(`${The(m.id)} runs into a foe and stops short.`);
  for (const w of frame.windups) {
    const strike = ACTIONS[w.type].strike;
    out.push(`${The(w.by)} winds up a ${strike ? ACTIONS[strike].name : 'strike'} at the ${name(w.target)}. The marked hexes get hit as next round starts.`);
  }
  for (const sh of frame.shots) {
    const act = ACTIONS[sh.type].name;
    if (sh.hit) out.push(`${The(sh.by)}'s ${act} hits the ${name(sh.hit)} for ${sh.damage}${sh.cover ? ', halved by cover' : ''}.`);
    else out.push(`${The(sh.by)}'s ${act} misses.`);
  }
  for (const st of frame.strikes) {
    const act = ACTIONS[st.type].name;
    if (st.hits.length) out.push(`${The(st.by)}'s ${act} hits ${st.hits.map((h) => `the ${name(h.id)} for ${h.damage}`).join(' and ')}.`);
    else out.push(`${The(st.by)}'s ${act} hits nothing.`);
  }
  for (const id of frame.fell) out.push(`The ${name(id)} falls.`);
  return out;
}

export function outcomeLine(s: FightState): string {
  if (s.phase === 'won') return `Won in ${s.round} rounds. Both creatures are down.`;
  if (s.phase === 'lost') return `Lost in round ${s.round}. The squad is down.`;
  if (s.phase === 'draw') return `Called off after ${s.round} rounds. Both sides back away.`;
  return '';
}
