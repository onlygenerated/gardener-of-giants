import type { ReactNode } from 'react';
import { GiantBars } from '../run/Bits';
import { Figure } from '../run/Figure';
import { Mark } from '../run/Mark';
import { Glyph } from '../../ui/EconIcons';
import { FIGHT } from '../run/fight';
import { RUN, foeOf, natureOf, partsOwned, weakOf, weakTimes } from '../run/giant';
import { isMachine, offered, type PartId } from '../run/parts';
import { orderText } from './board';
import { ATTACKS, MACHINE, SCATTER, boardIn, natureHere, type AttackId, type BoardFight } from './fight';
import { WEAK_WORDS, kindOf, pieceDef, rangeOf, type MachineKind, type PieceId } from './pieces';

// What the player can read during the fight: this giant, the key and the general rules.

const [A, B, P, S, K] = ['#e0ab49', '#f7efdb', '#8d7aa8', '#bdb3a0', '#2b2620'];
/** The four new machines, drawn like the full run's Mark: a fill and a path on a 48 by 48 grid, "-" for a line only. */
const ART: Partial<Record<PieceId, [string, string][]>> = {
  ram: [['-', 'M10 20V7h20v13M20 7v13'], [A, 'M4 19h30v11H4z'], [B, 'M34 15l11 9.5L34 34z'], [S, 'M7 38a5 5 0 1 0 10 0 5 5 0 1 0-10 0M23 38a5 5 0 1 0 10 0 5 5 0 1 0-10 0']],
  pot: [[P, 'M24 3a7 7 0 1 1-.01 0M12 9a5 5 0 1 1-.01 0M36 8a5 5 0 1 1-.01 0'], [A, 'M9 23h30c3 12-4 21-15 21S6 35 9 23z'], ['-', 'M6 23h36M16 31l4 5M26 31l4 5']],
  gong: [['-', 'M7 44V5h34v39M3 44h9M36 44h9M17 5v8M31 5v8'], [A, 'M24 11a13 13 0 1 1-.01 0'], [B, 'M24 19a5 5 0 1 1-.01 0']],
  loom: [[B, 'M10 12h28v21H10z'], [A, 'M5 5h6v38H5zM37 5h6v38h-6z'], ['-', 'M11 8h26M16 12v21M21 12v21M27 12v21M32 12v21M11 19h26M11 26h26M11 39h26']],
};
export const PieceMark = ({ id, size }: { id: PieceId; size: number }) =>
  ART[id] ? (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="run-mark">
      {ART[id].map(([fill, d], i) => (
        <path key={i} d={d} fill={fill === '-' ? 'none' : fill} stroke={K} strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" />
      ))}
    </svg>
  ) : (
    <Mark id={id as PartId} size={size} />
  );

/** A piece as it looks everywhere: its kind gives the color, a thick edge says machine, and an arrow marks what only works in front. */
export const Chip = ({ id, size, children }: { id: PieceId; size: number; children?: ReactNode }) => (
  <span className={`gf-chip is-${pieceDef(id).kind}${pieceDef(id).machine ? ' is-fixed' : ''}`} style={{ width: size, height: size }}>
    <PieceMark id={id} size={Math.round(size * 0.86)} />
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
  const n = ATTACKS[id][where];
  return {
    stomp: `${n} health in ${wide ? '2 columns' : '1 column'}, front to back`,
    sweep: `${n} health from ${wide ? 'the front 2 hexes of every column' : 'every front hex'}`,
    roar: `${n} health from everyone`,
    lob: `${n} health on one hex, ${ATTACKS.lob.around![where]} on each hex around it`,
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
          <b>{WEAK_WORDS[weakOf(s.seed)]} {weakTimes(s)}x.</b> {natureHere(s)}.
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
      <Row icon={<Glyph id="heart" size={18} className="is-bad" />} name="Health">At 0 a person falls, and a machine is gone for this fight.</Row>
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
        Then the giant attacks. It uses all five attacks once before it repeats one:
        <ul>
          {(Object.keys(ATTACKS) as AttackId[]).map((id) => <li key={id}>{ATTACKS[id].name}: {attackWords(f, id)}.</li>)}
        </ul>
      </li>
      <li>People can move between strikes. Parts and machines stay where they are once the fight starts.</li>
      <li>Attacks hurt machines like people. A machine has {MACHINE.health} health, and is gone for this fight at 0. A giant with long arms does {MACHINE.longArms}x to them.</li>
    </ul>
  );
}
