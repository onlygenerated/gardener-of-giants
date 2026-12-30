import type { ReactNode } from 'react';
import type { Econ } from '../econ/economy';
import { depthDef } from '../econ/depths';
import { placeInside } from '../econ/inside';
import type { Person } from '../econ/people';
import { SQUAD, answersTo, type Answer, type Orders } from '../econ/squad';
import { Face } from './EconPeople';
import { HealthBar, Lines, Tag } from './Stats';

// The economy sandbox's screens for a squad on its own (src/econ/squad.ts): its orders at the entrance, the buttons while
// the player watches, the card at a stop, and how everyone came out.

export type Speed = 1 | 4 | 'skip';

const ORDERS: { key: keyof Orders; title: string; picks: { id: string; name: string; note: string }[] }[] = [
  {
    key: 'fight',
    title: 'Fight',
    picks: [
      { id: 'aggressive', name: 'Aggressive', note: 'Walk up to whatever hunts them.' },
      { id: 'careful', name: 'Careful', note: 'Stand and shoot while it comes, and use salves sooner.' },
    ],
  },
  {
    key: 'take',
    title: 'Take',
    picks: [
      { id: 'all', name: 'Everything', note: 'Every room and every find. That is a long walk in a giant.' },
      { id: 'goal', name: 'Straight for the goal', note: 'Only what has to fall, and what lies on the way.' },
    ],
  },
  {
    key: 'leave',
    title: 'Leave',
    picks: [
      { id: 'hurt', name: 'When someone is badly hurt', note: 'Pull back, also from a fight.' },
      { id: 'never', name: 'Never', note: 'Fight on, whatever happens.' },
    ],
  },
];

interface Picks {
  orders: Orders;
  /** The place is cleared, and the squad only fetches what is left. */
  fetching: boolean;
  onChange(o: Orders): void;
}
export function OrderPicks({ orders, fetching, onChange }: Picks) {
  return (
    <>
      {ORDERS.filter((o) => !fetching || o.key !== 'take').map((o) => (
        <div key={o.key} className="squad-order" role="group" aria-label={o.title}>
          <h3>{o.title}</h3>
          <div className="cs-seg">
            {o.picks.map((x) => (
              <button key={x.id} type="button" aria-pressed={orders[o.key] === x.id} onClick={() => onChange({ ...orders, [o.key]: x.id })}>
                {x.name}
              </button>
            ))}
          </div>
          <p>{o.picks.find((x) => x.id === orders[o.key])!.note}</p>
        </div>
      ))}
    </>
  );
}

/** The orders, before the squad goes in by itself. */
export function OrdersCard({ title, orders, fetching, onChange, onClose, onSend }: { title: string; orders: Orders; /** The place is cleared, and the squad only fetches what is left. */ fetching: boolean; onChange(o: Orders): void; onClose(): void; onSend(): void }) {
  return (
    <div className="fight-end econ-card squad-orders" role="dialog" aria-label={`Orders for the ${title}`}>
      <h2>Orders for the squad</h2>
      <p className="setup-lead">{title}. You can watch, and take over at any time.</p>
      <OrderPicks orders={orders} fetching={fetching} onChange={onChange} />
      <div className="setup-go">
        <button type="button" onClick={onClose}>
          Back
        </button>
        <button type="button" className="act-go" onClick={onSend}>
          Send them in
        </button>
      </div>
    </div>
  );
}

/** In place of the action buttons while the squad is on its own. */
export function WatchBar({ speed, taking, onSpeed, onTake }: { speed: Speed; /** Pressed: the player leads from the next turn on. */ taking: boolean; onSpeed(s: Speed): void; onTake(): void }) {
  const pace = ([[1, '1x', 'Normal speed'], [4, '4x', '4x speed'], ['skip', 'Skip', 'Skip to the next choice']] as const).map(([id, name, label]) => (
    <button key={id} type="button" aria-label={label} aria-pressed={speed === id} onClick={() => onSpeed(id)}>
      {name}
    </button>
  ));
  return (
    <div className="squad-watch">
      <div className="cs-seg">{pace}</div>
      <button type="button" className="squad-take" disabled={taking} onClick={onTake}>
        Take over
      </button>
    </div>
  );
}

const PersonLine = ({ who, now, of }: { who: Person; now: number; of: number }) => (
  <div className="st-person">
    <Face who={who} size={24} />
    <span>{who.name}</span>
    {now > 0 ? <HealthBar now={now} of={of} /> : <Tag tone="bad">Fell</Tag>}
  </div>
);

/** Everyone who went, and how they are now. Nobody has any health left who fell. */
export const SquadHealth = ({ title, all }: { title: string; all: { who: Person; now: number; of: number }[] }) => (
  <div className="st-block">
    <div className="st-head">
      <h3>{title}</h3>
    </div>
    {all.map((x) => (
      <PersonLine key={x.who.id} {...x} />
    ))}
  </div>
);

const SAY: Record<Answer, string> = { on: 'Push on', rest: 'Rest', look: 'Look inside', leave: 'Leave' };

const personOf = (s: Econ, id: string) => s.people.find((x) => x.id === id)!;

/** A stop: what the squad ran into, how everyone is, and what to do about it. */
export function AskCard({ s, onAnswer, onTake }: { s: Econ; onAnswer(a: Answer): void; onTake(): void }) {
  const { auto, now } = s.inside!;
  const { why, who, room } = auto!.ask!;
  const names = who.map((id) => personOf(s, id).name);
  const said: Record<typeof why, [string, ReactNode]> = {
    hurt: [`${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} badly hurt`, 'Nothing hunts the squad right now.'],
    side: [`A side room: ${room}`, 'There is something in it to pick up.'],
    fight: [`A fight ahead: ${room}`, 'It has not noticed the squad. Not everyone is at their best.'],
    last: ['The last fight ahead', 'The creature at the heart of this giant has not noticed the squad.'],
    boss: ['The boss ahead', `The boss ${depthDef(placeInside(s))?.boss ?? ''} has not noticed the squad.`],
    stuck: ['The squad sees no way on', `It has gone round in circles in this ${placeInside(s).spot ? 'place' : 'giant'}. Someone has to lead it.`],
  };
  const [title, line] = said[why];
  const can = answersTo(s);
  return (
    <div className="fight-end econ-card" role="dialog" aria-label={title}>
      <h2>{title}</h2>
      <p>{line}</p>
      <SquadHealth title="The squad" all={now.world.squad.map((m) => ({ who: personOf(s, m.kind), now: m.hp, of: m.maxHp }))} />
      {can.includes('rest') && (
        <Lines
          title="A rest"
          lines={[
            { glyph: 'sun', name: 'Turns', value: SQUAD.restTurns },
            { glyph: 'heart', name: 'Health for each', value: `+${SQUAD.restHeals}` },
          ]}
        />
      )}
      <div className="setup-go">
        {can.filter((a) => a !== 'on').map((a) => (
          <button key={a} type="button" onClick={() => onAnswer(a)}>
            {SAY[a]}
          </button>
        ))}
        {why === 'stuck' && (
          <button type="button" onClick={onTake}>
            Take over
          </button>
        )}
        <button type="button" className="act-go" onClick={() => onAnswer('on')}>
          {why === 'stuck' ? 'Try again' : SAY.on}
        </button>
      </div>
      {why !== 'stuck' && (
        <button type="button" className="squad-take is-wide" onClick={onTake}>
          Take over
        </button>
      )}
    </div>
  );
}
