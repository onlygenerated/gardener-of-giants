import type { ReactNode } from 'react';
import { GiantBars } from '../run/Bits';
import { Figure } from '../run/Figure';
import { MACHINE_KIND } from '../run/Land';
import { Mark } from '../run/Mark';
import { FIGHT } from '../run/fight';
import { RUN, WAY_WORDS, foeOf, natureOf, partsOwned, weakOf, weakTimes } from '../run/giant';
import { WAY_NAME, isMachine, offered, partDef, type PartId } from '../run/parts';
import { ATTACKS, boardIn, doesHere, hardness, natureHere, rangeOf, type BoardFight } from './fight';

// What the player can read during the fight: this giant, the key and the general rules.

/** A part or machine as it looks everywhere: its kind gives the color, and an arrow marks what only works in front. */
export const Chip = ({ id, size, children }: { id: PartId; size: number; children?: ReactNode }) => (
  <span className={`gf-chip is-${partDef(id).way}`} style={{ width: size, height: size }}>
    {isMachine(id) ? <span className="gf-machine"><Figure kind={MACHINE_KIND[id]} unit={size * 0.42} pose={{ side: 'us' }} still /></span> : <Mark id={id} size={Math.round(size * 0.88)} />}
    {partDef(id).way === 'fight' && <i className="gf-front">▲</i>}
    {children}
  </span>
);

/** Its kind and where it works. */
export const Kind = ({ id, quiet }: { id: PartId; quiet?: boolean }) => (
  <span className={`gf-kind${quiet ? ' is-bad' : ''}`}>
    {WAY_NAME[partDef(id).way]}, {quiet ? 'front only: too far back' : rangeOf(id).toLowerCase()}
  </span>
);

/** The next attack's reach, in a few words. */
export const reachOf = (f: BoardFight) => {
  const wide = foeOf(f.s).nature === 'wide';
  if (f.next.id === 'stomp') return wide ? '2 lanes, front to back' : '1 lane, front to back';
  if (f.next.id === 'sweep') return wide ? 'the front 2 hexes of every lane' : 'every front hex';
  return 'everyone';
};

/** This giant: always in view. */
export function GiantBox({ f, shown, blow, hit, total }: { f: BoardFight; shown: { health: number; calm: number }; blow: boolean; hit: boolean; total: ReactNode }) {
  const { s } = f;
  return (
    <section className="gf-giant" aria-label="This giant">
      <div className={`gf-stage${hit ? ' is-hit' : ''}${blow ? ' is-blow' : ''}`}>
        <Figure kind={s.run.kind} unit={33} pose={{ strike: blow ? 0.9 : 0, steered: shown.calm > RUN.need * 0.4 }} />
      </div>
      <div className="gf-about">
        <div className="gf-title">
          <h2>{natureOf(s).name}</h2>
          <span>{f.left} {f.left === 1 ? 'strike' : 'strikes'} left</span>
        </div>
        <GiantBars foe={foeOf(s)} health={shown.health} calm={shown.calm} />
        <p>
          <b>{WAY_WORDS[weakOf(s.seed)]} do {weakTimes(s)}x.</b> {natureHere(s)}.
        </p>
        {total ?? (
          <p className="gf-next">
            <b>Next: {ATTACKS[f.next.id].name}</b>, {hardness(f, 1)} health from {reachOf(f)}
          </p>
        )}
      </div>
    </section>
  );
}

const Row = ({ icon, name, tags, children }: { icon: ReactNode; name: string; tags?: ReactNode; children: ReactNode }) => (
  <li>
    <span className="gf-icon">{icon}</span>
    <span>
      <b>{name}</b> {tags}
      <br />
      {children}
    </span>
  </li>
);

/** Every part, machine and mark in this fight, and nothing else. */
export function KeyList({ f }: { f: BoardFight }) {
  const kinds = offered(f.s.seed).filter((id) => partsOwned(f.s, id) > 0);
  const all = [...kinds.filter((id) => !isMachine(id)), ...kinds.filter(isMachine)];
  return (
    <ul className="gf-key">
      {all.map((id) => (
        <Row key={id} icon={<Chip id={id} size={38} />} name={partDef(id).name} tags={<><Kind id={id} /></>}>
          {doesHere(id)}.
        </Row>
      ))}
      <Row icon={<i className="gf-front">▲</i>} name="Front only">Works on a green hex. Farther back it is faded and does nothing.</Row>
      <Row icon={<i className="gf-x">{FIGHT.setTimes}x</i>} name="Matching set">{FIGHT.set} or more touching parts of one kind, which have one color.</Row>
      <Row icon={<span className="gf-swatch is-front" />} name="Green hex">The front, next to the giant.</Row>
      <Row icon={<span className="gf-swatch is-hit" />} name="Red hex">Where its next attack lands. The red number is the health lost there.</Row>
      <Row icon={<b className="gf-num">7</b>} name="Small number">The order hexes go off in, from 1.</Row>
    </ul>
  );
}

/** The rules that hold in any fight. */
export function HowList({ f }: { f: BoardFight }) {
  const hard = (id: keyof typeof ATTACKS) => ATTACKS[id][f.camp ? 'camp' : 'outpost'];
  return (
    <ul className="gf-how">
      <li>You win when its health is 0, or its calm bar is full. The weaker it is, the less calm it takes.</li>
      <li>A strike sets off every hex once, by number: {f.board === 'rings' ? 'the middle first, then outward, clockwise' : 'lane by lane from the left, front to back'}. In one hex, the left part goes first.</li>
      <li>Fight parts only work from the {boardIn(f).lanes} green front hexes. Silk parts and machines work from any hex.</li>
      <li>{FIGHT.set} or more touching parts of one kind do {FIGHT.setTimes}x. Friends side by side do {FIGHT.friend}x.</li>
      <li>One strike takes at most {FIGHT.most * 100}% of its health, or fills {FIGHT.most * 100}% of its calm.</li>
      <li>Then the giant attacks. A stomp takes {hard('stomp')} health in one lane, a sweep {hard('sweep')} from everyone in front, and a roar {hard('roar')} from everyone.</li>
      <li>People can move between strikes. Parts and machines stay where they are once the fight starts.</li>
      <li>Attacks do not hurt machines.</li>
    </ul>
  );
}
