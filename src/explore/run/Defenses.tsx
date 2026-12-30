import { useEffect, useRef, useState } from 'react';
import { RES, type ResId } from '../../econ/data';
import { hexOf, worldOf } from '../../econ/world';
import { hexDistance } from '../../hex/hex';
import type { GlyphId } from '../../ui/EconIcons';
import { CostRows, Lines, Tag, type Line } from '../../ui/Stats';
import { days } from './Bits';
import { DEFENSES, DEFENSE_ROOM, defenseDef, type DefenseDef } from './defenses';
import { RUN, buildRate, canDefend, defend, defenseRoom, defensesOf, giantHex, isAwake, nearsIn, takeDown, walksOverIn, type RunEcon } from './giant';
import { Ink } from './Mark';
import { nameOf, personOn } from './rules';

// The Outposts part of the Giant page: which outpost, how the giant's way runs past it, what stands there, and what its crew
// can build. Orders reach an outpost from anywhere.

export const outpostName = (s: RunEcon, at: number) => {
  const { places, placeAt } = worldOf(s.seed);
  return nameOf(s, places[placeAt[at]]);
};
/** What a defense does each day the giant is in reach. */
export const defenseLines = (d: Pick<DefenseDef, 'harm' | 'calm' | 'silk'>): Line[] => [
  ...(d.harm ? [{ glyph: 'claws', name: 'Harm a day', value: d.harm } as Line] : []),
  ...(d.calm ? [{ glyph: 'silk', name: 'Calm a day', value: d.calm } as Line] : []),
  ...(d.silk ? [{ glyph: 'silk', name: 'Silk a day', value: d.silk } as Line] : []),
];

/** How the giant's way runs past an outpost, as far as anyone knows. */
export function wayLines(s: RunEcon, at: number): Line[] {
  if (!isAwake(s)) return [];
  const near = nearsIn(s, at);
  const over = walksOverIn(s, at);
  return [
    { glyph: 'giant', name: near === null ? 'Not on its way, as far as anyone can see' : near === 0 ? 'In reach now' : 'Comes in reach in', value: near ? days(near) : undefined },
    ...(over !== null ? [{ glyph: 'claws', name: 'It walks over this outpost in', value: days(over) } as Line] : []),
  ];
}

/** What stands at an outpost, one line for each. */
const Standing = ({ s, at, onChange }: { s: RunEcon; at: number; onChange?(next: RunEcon): void }) => (
  <>
    {defensesOf(s, at).map((d, i) => (
      <div key={i} className="cs-slot run-defense">
        <Ink id={d.id} size={32} />
        <span className="cs-slot-text">
          <strong>{defenseDef(d.id).name}</strong>
        </span>
        <Tag tone={d.left ? '' : 'good'}>{d.left ? days(d.left / buildRate(s)) : 'Ready'}</Tag>
        {onChange && (
          <button type="button" className="cs-plain" onClick={() => onChange(takeDown(s, d))}>
            Take down
          </button>
        )}
      </div>
    ))}
  </>
);

/** On an outpost's own card. */
export function OutpostDefenses({ s, at, onOpen }: { s: RunEcon; at: number; onOpen(): void }) {
  return (
    <div className="st-block is-wide">
      <div className="st-head">
        <h3>Defenses</h3>
        <Tag>
          {defensesOf(s, at).length} of {DEFENSE_ROOM}
        </Tag>
        <button type="button" className="st-fix" onClick={onOpen}>
          Choose
        </button>
      </div>
      <Standing s={s} at={at} />
      <Lines lines={wayLines(s, at)} />
    </div>
  );
}

export function Defenses({ s, first, onChange }: { s: RunEcon; /** The outpost it was opened for. */ first: number | null; onChange(next: RunEcon): void }) {
  const [picked, setPicked] = useState<number | null>(first);
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (first !== null) top.current?.scrollIntoView({ block: 'start' });
  }, [first]);
  const { held } = s.run;
  const at = picked !== null && s.outposts.includes(picked) ? picked : ([...s.outposts].sort((a, b) => (nearsIn(s, a) ?? 99) - (nearsIn(s, b) ?? 99) || (isAwake(s) ? hexDistance(hexOf(giantHex(s)), hexOf(a)) - hexDistance(hexOf(giantHex(s)), hexOf(b)) : 0))[0] ?? null);
  return (
    <>
      <h3 ref={top}>Outpost defenses</h3>
      <p className="cs-soft">They work by themselves every day the giant is within {RUN.reach} hexes, until it walks over them.</p>
      {held && (
        <div className="cs-card">
          <Lines
            title="Done so far"
            lines={[
              { glyph: 'claws', name: 'Harm', value: held.harm },
              { glyph: 'silk', name: 'Calm', value: held.calm },
              ...(held.silk ? [{ glyph: 'silk', name: 'Silk gathered', value: held.silk } as Line] : []),
            ]}
          />
        </div>
      )}
      {at === null ? (
        <p className="cs-soft">Camp has no outpost. Build one at a cleared place near its way.</p>
      ) : (
        <>
          <div className="run-outposts" role="group" aria-label="Which outpost">
            {s.outposts.map((o) => (
              <button key={o} type="button" aria-pressed={o === at} onClick={() => setPicked(o)}>
                {outpostName(s, o)}
                <small>
                  {defensesOf(s, o).length} of {DEFENSE_ROOM}
                </small>
              </button>
            ))}
          </div>
          <div className="cs-card">
            <Lines title={outpostName(s, at)} lines={wayLines(s, at)} />
            {isAwake(s) && nearsIn(s, at) === null && !personOn(s, 'ranger') && <p className="cs-soft">A Ranger would see where it goes.</p>}
            <Standing s={s} at={at} onChange={defenseRoom(s, at) ? undefined : onChange} />
            {!defenseRoom(s, at) && <p className="cs-soft">This outpost is full.</p>}
          </div>
          {defenseRoom(s, at) > 0 &&
            DEFENSES.map((d) => (
              <div key={d.id} className="cs-card cs-build">
                <div className="cs-line">
                  <Ink id={d.id} size={32} />
                  <strong>
                    {d.name}: {days(d.days / buildRate(s))}
                  </strong>
                  <button type="button" className="cs-go" disabled={!canDefend(s, d.id, at)} aria-label={`Build ${d.name.toLowerCase()} at the ${outpostName(s, at).toLowerCase()}`} onClick={() => (setPicked(at), onChange(defend(s, d.id, at)))}>
                    Build
                  </button>
                </div>
                <small>{d.note}</small>
                <Lines lines={defenseLines(d)} />
                <CostRows rows={(Object.entries(d.cost) as [ResId, number][]).map(([r, need]) => ({ glyph: r as GlyphId, name: RES.find((x) => x.id === r)!.name, have: s.stores[r], need }))} />
              </div>
            ))}
        </>
      )}
    </>
  );
}
