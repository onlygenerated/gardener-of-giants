import type { ReactNode } from 'react';
import { Glyph } from '../../ui/EconIcons';
import { Chip, Kind } from '../giant-fights/Info';
import { pieceDef } from '../giant-fights/pieces';
import type { PartId } from '../run/parts';
import { PLAYS } from './ground';
import { ATTACKS, SCATTER, type Lab } from './lab';
import { P, TRICKS, type TrickId } from './strike';
import { CAMP, CHARGE, GROUND, LAB, MACHINE_TIMES, MOODS, POOL, STAGES, STAMINA, TRICK, TURN, type Size } from './versions';

// The key and the rules of a fight in the lab, in plain numbers.

export const SIZE_WORDS: Record<Size, string> = { 1: 'Small', 2: 'Medium', 3: 'Big' };
/** What a piece does, where the lab's numbers are not the game's. */
export function doesHere(_f: Lab, id: PartId): string {
  switch (id) {
    case 'thread': return `Calms ${P.thread}x the harm done so far this strike`;
    case 'ram': return `Hits for ${P.ram}`;
    case 'thrower': return `Hits for ${P.thrower}, and ${P.throwerEach} more for everything that went off before it`;
    case 'wound': return `Hits for ${P.wound}x the health your team has lost`;
    case 'ember': return `Burns it for ${P.ember}x its poison`;
    case 'rot': return `Makes the poison this strike added ${P.rot}x`;
    default: return pieceDef(id).does;
  }
}

const Row = ({ icon, name, children }: { icon: ReactNode; name: ReactNode; children: ReactNode }) => (
  <li>
    <span className="gf-icon">{icon}</span>
    <span><b>{name}</b><br />{children}</span>
  </li>
);
export function LabKey({ f }: { f: Lab }) {
  const { rules } = f.set;
  const ids = [...new Set([...(Object.keys(f.set.parts) as PartId[]), ...Object.entries(f.set.machines).filter(([k]) => !f.begun || k in f.at).map(([, id]) => id)])];
  return (
    <ul className="gf-key">
      {ids.map((id) => <Row key={id} icon={<Chip id={id} size={38} />} name={<>{pieceDef(id).name} <Kind id={id} /></>}>{doesHere(f, id)}.</Row>)}
      <Row icon={<i className="gf-front">▲</i>} name="Front only">Works on a green hex. Farther back it is faded and does nothing.</Row>
      <Row icon={<i className="gf-x">set</i>} name="Matching set">{LAB.set} or more touching pieces of one kind do 2x. Fight is orange and silk is purple.</Row>
      <Row icon={<span className="gf-swatch is-hit" />} name="Red hex">Where its next attack lands.</Row>
      <Row icon={<Glyph id="heart" size={18} className="is-bad" />} name="Health">At 0 a person falls and a machine breaks.</Row>
      {rules.recharge && <Row icon={<i className="gl-wait">2</i>} name="Recharging">Rounds until it can go off again.</Row>}
      {rules.recharge && <Row icon={<i className="gl-charge">1.5x</i>} name="Charged">It was ready and held back.</Row>}
      {rules.pool && <Row icon={<i className="gl-cost">2</i>} name="Energy">What it costs to set off.</Row>}
      {rules.stamina && <Row icon={<b className="gl-stamina">3</b>} name="Stamina">What this person can still spend this round.</Row>}
      {rules.ground && <Row icon={<span className="gl-gift is-high">2x</span>} name="High ground">Pieces there do 2x.</Row>}
      {rules.ground && <Row icon={<span className="gl-gift is-spring">+4</span>} name="Spring">Whoever stands there gets 4 health back after the attack.</Row>}
      {rules.ground && <Row icon={<span className="gl-gift is-echo">Twice</span>} name="Echo stone">Pieces there go off twice.</Row>}
    </ul>
  );
}

/** What this version adds. */
function own(f: Lab): string[] {
  const { rules, big } = f.set;
  const out: string[] = [];
  if (rules.stages) out.push(`Hide: a piece that does ${big} harm or calm in one hit cracks 1 of its ${STAGES.plates} plates, ${big * 2} cracks 2, and so on.`, `Rage: it attacks twice a round. Calm lowers the rage, harm counts ${STAGES.harmInRage}x, and everyone it misses lowers it by ${STAGES.dodge * 100}%.`, `Heart: harm and calm both count, and each piece adds ${STAGES.heartEach}x to the next. It heals ${STAGES.heals * 100}% of a round's damage.`, 'What is left of a strike goes on into the next stage.');
  if (rules.mood) out.push(...MOODS.map((m) => `${m.name}: harm ${m.harm}x, calm ${m.calm}x, its attacks ${m.blow}x.`), 'Mostly harm moves it toward furious, and mostly calm toward asleep. A strong strike moves it 2 steps. Both at once bring it back toward restless.', 'Any harm wakes it from sleep, furious.');
  if (rules.tricks) out.push(`A trick it has not seen for ${TRICK.forgets} rounds adds ${TRICK.fresh}x to the whole strike, up to ${TRICK.most}x. One you used last round takes ${-TRICK.stale}x away.`, ...(Object.keys(TRICKS) as TrickId[]).map((t) => `${TRICKS[t].name}: ${TRICKS[t].does}.`));
  if (rules.pool) out.push(`You get ${POOL.gain} energy a round and can save up to ${POOL.most}.`, `Small pieces cost 1, medium 2, big 3, machines ${POOL.machine}, and a move ${POOL.move}.`, `Spend ${POOL.allIn} or more on pieces in one round and the strike does ${POOL.allInTimes}x.`);
  if (rules.recharge) out.push('Small pieces go off every round, medium ones every 2 rounds, big ones and machines every 3.', `Each round a ready piece is held back adds ${CHARGE.each}x, up to ${CHARGE.most}x.`);
  if (rules.stamina) out.push(`Everyone starts with ${STAMINA.start} stamina, gets ${STAMINA.gain} back a round, and can hold ${STAMINA.most}. Resting gives ${STAMINA.rest} more.`, `Small pieces cost 1, medium 2, big 3, and a move ${STAMINA.move}. A machine takes 3 from someone beside it.`, `A pack has room for ${STAMINA.room}: small parts take 1, medium 2, big 3.`);
  if (rules.pool || rules.recharge || rules.stamina) out.push(`Medium parts hit 1.5x as hard and big ones 2.5x${rules.pool ? '' : `, machines ${MACHINE_TIMES[rules.recharge ? 'recharge' : 'stamina']}x`}.`);
  if (rules.turns) out.push(`Behind it pieces do ${TURN.back}x, and in front of its face ${TURN.face}x.`, `After your strike and its attack it turns toward whoever did the most, up to ${TURN.most * 30} degrees. The pale arrow shows where.`, 'The inner ring is the front.');
  if (rules.ground) out.push(`Up to ${GROUND.cracks} of the hexes it hits crack. A round later they give way: whoever stands there loses ${GROUND.fall} health and lands on the nearest hex.`, `The hole closes after ${GROUND.hole} rounds.`, `There are always ${GROUND.gifts} special hexes. Each lasts ${GROUND.lasts} rounds.`);
  if (rules.plays) out.push(...PLAYS.map((p) => `${p.name}: ${p.order.toLowerCase()}. ${p.does}.`), 'A playbook rests for 2 rounds after you use it.');
  if (rules.choose) out.push(`Tap a piece to hold it back or use it. Someone who neither strikes nor moves rests, and gets ${LAB.rest} health back.`);
  return out;
}
export function LabRules({ f }: { f: Lab }) {
  const { rules } = f.set;
  const ids = (Object.keys(ATTACKS) as (keyof typeof ATTACKS)[]).filter((id) => id !== (rules.turns ? 'scatter' : 'tail'));
  const does = { stomp: 'one column', sweep: 'every front hex', roar: 'everyone', lob: `one hex, and ${ATTACKS.lob.around} around it`, scatter: `${SCATTER} hexes`, tail: 'the hexes right behind it' };
  const doesAround = { ...does, stomp: 'the hexes in front of its face', sweep: 'the half it faces' };
  return (
    <ul className="gf-how">
      {own(f).map((x) => <li key={x}>{x}</li>)}
      <li><b>In every version:</b> there is no limit to a strike.</li>
      {!rules.stages && <li>You win when its health is 0 or its calm bar is full.</li>}
      <li>Bonuses add up: a 2x and a 1.5x make 2.5x.</li>
      <li>{LAB.set} or more touching pieces of one kind do 2x. Friends side by side do 1.25x.</li>
      {rules.moves !== undefined && <li>Up to {rules.moves} people can change hexes each round. Going back is free.</li>}
      <li>Its attack is shown a round ahead: {ids.map((id) => `${ATTACKS[id].name.toLowerCase()}, ${ATTACKS[id].takes} health from ${(rules.turns ? doesAround : does)[id]}`).join('; ')}.</li>
      <li>Every round it flattens one of the {CAMP.length} buildings at camp. Each one that still stands helps in the next chapter.</li>
      <li>You lose when camp is flat, or when nobody is left standing.</li>
    </ul>
  );
}
