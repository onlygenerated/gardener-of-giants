import type { ReactNode } from 'react';
import { GiantBars } from '../run/Bits';
import { Figure } from '../run/Figure';
import { Mark } from '../run/Mark';
import { Glyph } from '../../ui/EconIcons';
import { FIGHT } from '../run/fight';
import { RUN, WAY_WORDS, WEAK_TO, foeOf, hintOf, knowsWeak, natureOf, partsOwned, weakOf, weakTimes } from '../run/giant';
import { isMachine, offered } from '../run/parts';
import { orderText } from './board';
import { ATTACKS, MACHINE, SCATTER, boardIn, counterOf, natureHere, type AttackId, type BoardFight } from './fight';
import { kindOf, pieceDef, rangeOf, type MachineKind, type PieceId } from './pieces';

// What the player can read during the fight: this giant, the key and the general rules.

/** A piece as it looks everywhere: its kind gives the color, a thick edge says machine, and an arrow marks what only works in front. */
export const Chip = ({ id, size, children }: { id: PieceId; size: number; children?: ReactNode }) => (
  <span className={`gf-chip is-${pieceDef(id).kind}${isMachine(id) ? ' is-fixed' : ''}`} style={{ width: size, height: size }}>
    <Mark id={id} size={Math.round(size * 0.86)} />
    {pieceDef(id).rows === 1 && <i className="gf-front">▲</i>}
    {children}
  </span>
);
/** Its kind and where it works. */
export const Kind = ({ id, quiet }: { id: PieceId; quiet?: boolean }) => (
  <span className={`gf-kind${quiet ? ' is-bad' : ''}`}>
    {kindOf(id)}, {rangeOf(id).toLowerCase()}{quiet && ': too far back'}
  </span>
);

/** What an attack does, with its numbers. */
export function attackWords(f: BoardFight, id: AttackId): string {
  const wide = foeOf(f.s).nature === 'wide';
  const where = f.camp ? 'camp' : 'outpost';
  const half = (x: number) => Math.round(x * counterOf(f));
  const n = half(ATTACKS[id][where]);
  return {
    stomp: `${n} health in ${wide ? '2 columns' : '1 column'}, front to back`,
    sweep: `${n} health from ${wide ? 'the front 2 hexes of every column' : 'every front hex'}`,
    roar: `${n} health from everyone`,
    lob: `${n} health on one hex, ${half(ATTACKS.lob.around![where])} on each hex around it`,
    scatter: `${n} health on each of ${SCATTER} random hexes`,
  }[id];
}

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
          {knowsWeak(s) ? <b>{WEAK_TO[weakOf(s.seed)]} do {weakTimes(s)}x.</b> : <>Weak to {hintOf(s.seed).map((w) => WAY_WORDS[w].toLowerCase()).join(' or ')}, nobody knows which.</>} {natureHere(s)}.
          {foeOf(s).poison > 0 && ` Poison: ${foeOf(s).poison}.`}
        </p>
        {total ?? (
          <p className="gf-next">
            <b>Next: {ATTACKS[f.next.id].name}</b>, {attackWords(f, f.next.id)}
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
  const parts = offered(f.s.seed).filter((id) => !isMachine(id) && partsOwned(f.s, id) > 0);
  const kinds: MachineKind[] = f.machines.filter((k) => !f.begun || k in f.at).map((k) => f.kinds[k]);
  const all: PieceId[] = [...parts, ...kinds];
  return (
    <ul className="gf-key">
      {all.map((id) => (
        <Row key={id} icon={<Chip id={id} size={38} />} name={pieceDef(id).name} tags={<><Kind id={id} /></>}>
          {pieceDef(id).does}.
        </Row>
      ))}
      <Row icon={<i className="gf-front">▲</i>} name="Front only">Works on a green hex. Farther back it is faded and does nothing. Without the arrow it works on any hex.</Row>
      <Row icon={<i className="gf-x">{FIGHT.setTimes}x</i>} name="Matching set">{FIGHT.set} or more touching pieces of one kind. Fight is orange and silk is purple.</Row>
      <Row icon={<span className="gf-chip is-fixed gf-blank" />} name="Thick edge">A machine. It cannot move once the fight starts.</Row>
      <Row icon={<span className="gf-swatch is-front" />} name="Green hex">The front, next to the giant.</Row>
      <Row icon={<span className="gf-swatch is-hit" />} name="Red hex">Where its next attack lands. The red number is the health it takes there.</Row>
      <Row icon={<Glyph id="heart" size={18} className="is-bad" />} name="Health">At 0 a person falls, and a machine is gone for good.</Row>
      <Row icon={<b className="gf-num">7</b>} name="Small number">The order hexes go off in, from 1.</Row>
    </ul>
  );
}

/** The rules that hold in any fight. */
export function HowList({ f }: { f: BoardFight }) {
  return (
    <ul className="gf-how">
      <li>You win when its health is 0, or its calm bar is full. The weaker it is, the less calm it takes.</li>
      <li>A strike sets off every hex once, by number: {orderText(f.order)}. In one hex, the left part goes first.</li>
      <li>You choose that order with the three switches above the board, before any strike.</li>
      <li>Pieces with an arrow only work from the {boardIn(f).lanes} green front hexes. The rest work from any hex.</li>
      <li>Machines count as fight or silk too, by their color.</li>
      <li>{FIGHT.set} or more touching pieces of one kind do {FIGHT.setTimes}x. Friends side by side do {FIGHT.friend}x.</li>
      <li>One strike takes at most {FIGHT.most * 100}% of its health, or fills {FIGHT.most * 100}% of its calm.</li>
      <li>
        Then the giant attacks. It uses all five attacks once before it repeats one, and goes on where it stopped in the last fight:
        <ul>
          {(Object.keys(ATTACKS) as AttackId[]).map((id) => <li key={id}>{ATTACKS[id].name}: {attackWords(f, id)}.</li>)}
        </ul>
      </li>
      <li>People can move between strikes. Parts and machines stay where they are once the fight starts.</li>
      <li>Attacks hurt machines like people. A machine has {MACHINE.health} health, and is gone for good at 0. Other damage is repaired before the next fight. A giant with long arms does {MACHINE.longArms}x to them.</li>
    </ul>
  );
}
