import { RES } from '../../econ/data';
import { worldOf } from '../../econ/world';
import { Face } from '../../ui/EconPeople';
import { Glyph } from '../../ui/EconIcons';
import { Lines, type Line } from '../../ui/Stats';
import { GiantBars } from './Bits';
import { Figure } from './Figure';
import { RUN, WAY_WORDS, carriedKinds, foeOf, isFriends, natureOf, partsOwned, type RunEcon } from './giant';
import { Mark } from './Mark';
import { WAYS, partDef } from './parts';
import { isCleared, nameOf } from './rules';

/** How a run ended, and what would go on to the next chapter. That chapter is not here yet, so it is only shown. */
export function EndScreen({ s, onNew }: { s: RunEcon; onNew(): void }) {
  const over = s.run.over!;
  const { name } = natureOf(s);
  const { places } = worldOf(s.seed);
  const kept = places.filter((p) => isCleared(s, p));
  const steered = over.how === 'steered';
  const awake = s.run.woke !== undefined;
  const lost = !over.won;
  const title = lost ? (over.camp ? 'The camp is lost' : 'The camp stands empty') : steered ? `${name} walks with you` : `${name} is down`;
  const words = lost
    ? over.camp
      ? `${name} walked over the huts, and did not look down.`
      : 'Everyone went out, and nobody came back. The moss will have the huts by spring.'
    : steered
      ? `It stood still for a long time. Then it turned round${over.camp ? ' among the huts, and set its feet down with care' : ', a long way from camp'}. In the next chapter it walks on your side.`
      : `It lay down ${over.camp ? 'right beside the huts' : 'a long way from camp'}, and the ground shook for the last time. In the next chapter there is a whole giant to explore here.`;
  // What the defenses did, as shares of its bars like the rest.
  const { harm, calm } = s.run.held ?? { harm: 0, calm: 0 };
  const outposts = harm / RUN.health + calm / RUN.need;
  const pairs = s.people.flatMap((a, i) => s.people.slice(i + 1).filter((b) => isFriends(s, a.id, b.id)).map((b) => `${a.name} and ${b.name}`));
  const stores = RES.filter((r) => s.stores[r.id] >= 1).map((r): Line => ({ glyph: r.id, name: r.name, value: Math.floor(s.stores[r.id]) }));
  const total = WAYS.reduce((n, w) => n + s.run.by[w], outposts);
  return (
    <section className="cs run-end" role="dialog" aria-label={title}>
      <div className="cs-page">
        <div className="cs-body">
          {awake && (
            <div className={`run-stage${lost ? '' : steered ? ' is-steered' : ' is-down'}`}>
              <Figure kind={s.run.kind} unit={56} pose={{ steered, side: steered ? 'us' : 'none', walking: lost }} still={!lost && !steered} />
            </div>
          )}
          <h2>{title}</h2>
          <p>{words}</p>
          {lost && awake && <GiantBars foe={foeOf(s)} />}
          <Lines
            title="This run"
            lines={[
              { glyph: 'sun', name: 'Days', value: over.day },
              ...(over.won ? [{ glyph: 'tabCamp', name: 'Stopped at', value: over.camp ? 'Camp' : over.outposts ? 'The outposts, by their defenses' : 'An outpost' } as Line] : []),
              ...(total > 0 ? WAYS.filter((w) => s.run.by[w] > 0).map((w): Line => ({ glyph: w === 'fight' ? 'claws' : w === 'silk' ? 'silk' : 'tools', name: `${WAY_WORDS[w]} did`, value: `${Math.round((s.run.by[w] / total) * 100)}%` })) : []),
              ...(outposts > 0 ? [{ glyph: 'tabCamp', name: 'Outpost defenses did', value: `${Math.round((outposts / total) * 100)}%` } as Line] : []),
              { glyph: 'person', name: 'People who fell', value: s.fallen.length },
            ]}
          />
          {!lost && (
            <>
              <h3>What you would carry forward</h3>
              <div className="cs-card">
                <Lines
                  lines={[
                    ...(steered ? [{ glyph: 'giant', name: `${name}, on your side` } as Line] : []),
                    { glyph: 'garden', name: 'Places that still stand', value: kept.length },
                    { glyph: 'tabCamp', name: 'Outposts', value: s.outposts.length },
                    { glyph: 'claws', name: 'Places it flattened', value: s.run.trampled.length },
                  ]}
                />
                {kept.length > 0 && <p className="cs-soft">{[...new Set(kept.map((p) => nameOf(s, p)))].join(', ')}</p>}
              </div>
              <div className="cs-card">
                <Lines title="Stores" lines={stores} />
              </div>
              <div className="cs-card">
                <div className="run-more">
                  {s.people.map((x) => (
                    <span key={x.id} className="cs-line">
                      <Face who={x} size={24} /> {x.name}
                    </span>
                  ))}
                </div>
                {pairs.map((p) => (
                  <small key={p}>
                    <Glyph id="heart" size={14} /> {p} are friends
                  </small>
                ))}
              </div>
              <div className="cs-card run-more">
                {carriedKinds(s).map((id) => (
                  <span key={id} className="cs-line">
                    <Mark id={id} size={28} /> {partDef(id).name} <b>{partsOwned(s, id)}</b>
                  </span>
                ))}
              </div>
            </>
          )}
          {lost && <p className="cs-soft">Nothing goes on from here. The next run is a new map, with other parts in it.</p>}
        </div>
        <div className="cs-foot cs-buttons">
          <button type="button" className="cs-amber" onClick={onNew}>
            New run
          </button>
        </div>
      </div>
    </section>
  );
}
