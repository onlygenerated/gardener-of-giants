import { ACTIONS, FIGHT, TURNS } from './rules';
import type { Frame } from './resolve';
import { called, type FightState } from './state';

// Log lines for what happened on one tick of a replay, in plain words.

export function frameLines(frame: Frame, s: FightState): string[] {
  const unit = (id: string) => s.units.find((u) => u.id === id) ?? { name: id };
  const the = (id: string) => called(unit(id));
  const The = (id: string) => called(unit(id), true);
  const out: string[] = [];
  for (const m of frame.moves) if (m.clash) out.push(`${The(m.id)} runs into a foe and stops short.`);
  for (const w of frame.windups) {
    const strike = ACTIONS[w.type].strike;
    out.push(`${The(w.by)} winds up a ${strike ? ACTIONS[strike].name : 'strike'} at ${the(w.target)}. The marked hexes get hit ${s.turns ? 'when its turn comes up again' : 'as next round starts'}.`);
  }
  for (const m of frame.marks) {
    if (m.ok) out.push(`${The(m.by)} marks ${the(m.target)}. Every hero hit on it does more ${s.turns ? `for ${TURNS.markTicks} ticks` : 'this round'}.`);
    else out.push(`${The(m.by)}'s Mark finds nothing in reach.`);
  }
  for (const h of frame.heals) {
    if (h.by === h.target && s.units.find((u) => u.id === h.by)?.kind === 'orchid') {
      out.push(h.ok ? (h.amount > 0 ? `${The(h.by)} feeds from the heart through its roots and heals ${h.amount}.` : `${The(h.by)} feeds, but it is already whole.`) : `${The(h.by)} reaches for the heart, but its roots are cut. Nothing comes.`);
      continue;
    }
    if (!h.ok) out.push(`${The(h.by)}'s Salve finds nobody in reach.`);
    else if (h.amount > 0) out.push(`${The(h.by)}'s Salve restores ${h.amount} to ${the(h.target)}.`);
  }
  const burnt = frame.cuts.find((c) => c.burnt);
  if (burnt) out.push(`${The(burnt.by)}'s torch burns the vines away.`);
  for (const c of frame.cuts.filter((x) => !x.burnt)) out.push(c.ok ? `${The(c.by)} Cuts down the vines.` : `${The(c.by)}'s Cut finds no vines in reach.`);
  for (const sh of frame.shots) {
    const act = ACTIONS[sh.type].name;
    if (sh.hit) out.push(`${The(sh.by)}'s ${act} hits ${the(sh.hit)} for ${sh.damage}${sh.cover ? ', halved by cover' : ''}.`);
    else out.push(`${The(sh.by)}'s ${act} misses.`);
  }
  for (const st of frame.strikes) {
    const act = ACTIONS[st.type].name;
    // A torch thrown for the vines alone.
    if (burnt && !st.hits.length) continue;
    if (ACTIONS[st.type].splash) {
      out.push(`It splashes ${st.hits.map((h) => `${the(h.id)} for ${h.damage}`).join(' and ')}.`);
      continue;
    }
    if (st.type === 'bomb') {
      out.push(st.hits.length ? `${The(st.by)}'s Bomb bursts and hits ${st.hits.map((h) => `${the(h.id)} for ${h.damage}`).join(' and ')}.` : `${The(st.by)}'s Bomb bursts and hits nothing.`);
      continue;
    }
    if (st.hits.length) out.push(`${The(st.by)}'s ${act} hits ${st.hits.map((h) => `${the(h.id)} for ${h.damage}`).join(' and ')}.`);
    else out.push(`${The(st.by)}'s ${act} hits nothing.`);
  }
  for (const id of frame.slowed ?? []) out.push(`${The(id)} is full of burrs and slows down.`);
  for (const id of frame.lit) out.push(`${The(id)} catches fire.`);
  for (const b of frame.burns) out.push(`${The(b.id)} burns for ${b.damage}.`);
  for (const sp of frame.spores) out.push(`${The(sp.id)} breathes in the spores for ${sp.damage}.`);
  for (const id of frame.fell) out.push(`${The(id)} falls.`);
  for (const r of frame.retreats) out.push(r.ok ? `${The(r.by)} reaches the edge. Retreat! The squad pulls out.` : `${The(r.by)}'s Retreat fails.`);
  return out;
}

export function outcomeLine(s: FightState): string {
  if (s.turns && s.phase === 'won') return `Won at tick ${s.turns.time}. Every creature is down.`;
  if (s.phase === 'won') return `Won in ${s.round} round${s.round === 1 ? '' : 's'}. Every creature is down.`;
  if (s.phase === 'lost') return `Lost in round ${s.round}. Every hero is down.`;
  if (s.phase === 'retreated') return `Retreated in round ${s.round}. The squad pulls out and every hero still standing gets away.`;
  if (s.phase === 'draw') return `Called off after ${s.round} rounds. Both sides back away.`;
  return '';
}

/** The intro's line about the leader striking first (milestone 8). `leader` starts the sentence: "The Hunter", or someone's name. */
export function firstStrikeLine(leader: string): string {
  return `${leader} leads and strikes first: +${FIGHT.leaderFirstStrike} on its first hit. `;
}
