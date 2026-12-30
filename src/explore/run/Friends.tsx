import type { Person } from '../../econ/people';
import { Glyph } from '../../ui/EconIcons';
import { Face } from '../../ui/EconPeople';
import { Tag } from '../../ui/Stats';
import { FIGHT } from './fight';
import { RUN, bondOf, type RunEcon } from './giant';

/** On someone's page: who they have worked with, the closest first, and how far each pair is from being friends. */
export function Friends({ s, who, hushed }: { s: RunEcon; who: Person; hushed: boolean }) {
  const all = s.people.filter((x) => x.id !== who.id).map((x) => ({ x, n: bondOf(s, who.id, x.id) })).sort((a, b) => b.n - a.n);
  const close = all.filter(({ n }) => n > 0);
  const others = all.filter(({ n }) => !n).map(({ x }) => x.name);
  const { trip, role } = RUN.together;
  return (
    <>
      <h3>Friends</h3>
      <div className="cs-card">
        {close.map(({ x, n }) => (
          <div key={x.id} className="run-friend">
            <Face who={x} size={28} />
            <b>{x.name}</b>
            {n >= RUN.friendAfter ? (
              <Tag tone="good">
                <Glyph id="heart" size={12} /> Friends
              </Tag>
            ) : (
              <>
                <span className="st-bar" role="img" aria-label={`${n} of ${RUN.friendAfter} to friends`}>
                  <i style={{ width: `${(n / RUN.friendAfter) * 100}%` }} />
                </span>
                <small>
                  {n}/{RUN.friendAfter}
                </small>
              </>
            )}
          </div>
        ))}
        {others.length > 0 && <small className="cs-soft">{close.length ? 'Not yet worked with' : 'Has not worked with'} {others.join(', ')}.</small>}
        {!all.length && <small className="cs-soft">Nobody else is here.</small>}
        <small className="cs-soft">
          {hushed ? `Clearing a place together counts ${trip}. At ${RUN.friendAfter} they are friends.` : `Clearing a place or facing the giant together counts ${trip}, and a day in the same role ${role}. At ${RUN.friendAfter} they are friends, and side by side against the giant their parts do ${FIGHT.friend}x.`}
        </small>
      </div>
    </>
  );
}
