import { useState, type ReactNode } from 'react';
import { ECON, amountsText, type ResId } from '../econ/data';
import { atBase, beds, isWorn, packNow, packSize, peopleAtCamp, reachLeft, strengthOf, type Econ } from '../econ/economy';
import { perDay, shelvesOf, type Shelf } from '../econ/advisor';

// Camp's stores in the economy sandbox: a slim strip on the map and shelves on the camp screen. Everything the player
// is not meant to see goes in a TestBox, dashed blue with a tag, and only while the playtest view is on.

const ICONS: Record<ResId | 'pack' | 'tools', string> = {
  food: 'M12 21c-4 0-7-3-7-7s3-7 7-7 7 3 7 7-3 7-7 7zM12 7c0-2 1-4 3-4',
  wood: 'M4 9h13a3 3 0 0 1 0 6H4M4 9a3 3 0 0 0 0 6',
  stone: 'M4 18l2-8 6-4 6 4 2 8z',
  fiber: 'M8 3c8 2 8 6 0 9s-8 7 0 9',
  silk: 'M12 3v18M3 12h18M6 6l12 12M18 6 6 18',
  amber: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z',
  heartwood: 'M12 4a8 8 0 1 0 .01 0M12 8a4 4 0 1 0 .01 0M12 11.5v1',
  pearl: 'M12 5a7 7 0 1 0 .01 0M9 11c.5-1.5 1.5-2.5 3-3',
  shell: 'M12 20C6 18 4 12 5 7l7-3 7 3c1 5-1 11-7 13zM12 4v16M5 7l7 8 7-8',
  drift: 'M7 8a2 2 0 1 0 .01 0M15 5a2.5 2.5 0 1 0 .01 0M14 14a3 3 0 1 0 .01 0M6 16v3',
  skyOil: 'M12 4c3 4 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9zM4 20c3-2 5 2 8 0s5 2 8 0',
  pack: 'M7 8h10l1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  tools: 'M14 5l5 5-2 2-5-5zM12 9l-8 8 2 2 8-8',
};

const Glyph = ({ id, size = 16 }: { id: keyof typeof ICONS; size?: number }) => (
  <svg className="econ-glyph" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[id]} />
  </svg>
);

/** Playtest-only things: dashed blue, with a tag. */
export const TestBox = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`econ-test ${className}`}>
    <span className="econ-tag">TEST</span>
    {children}
  </div>
);

const exact = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}`;
const rateTone = (x: Shelf) => (x.net < -0.05 ? 'is-bad' : x.tone === 'warn' ? 'is-warn' : 'is-good');

interface Props {
  s: Econ;
  test: boolean;
}

/** The map's strip: the four practical stores with tomorrow's change, and the pack. A tap opens the shelves. */
export function StoresStrip({ s, test, onOpen }: Props & { onOpen(): void }) {
  const shelves = shelvesOf(s);
  const main = shelves.filter((x) => ['food', 'wood', 'stone', 'fiber'].includes(x.id));
  return (
    <div className="econ-strip">
      <button type="button" className="econ-chips" aria-label="Open the camp stores" onClick={onOpen}>
        {main.map((x) => (
          <span key={x.id} className="econ-chip" title={x.name}>
            <Glyph id={x.id} />
            {x.have}
            <small className={rateTone(x)}>{Math.round(x.net) ? perDay(x.net) : ''}</small>
          </span>
        ))}
        <span className="econ-chip" title="Pack">
          <Glyph id="pack" />
          {Math.floor(packNow(s))}
          <small className={!atBase(s) && reachLeft(s) < 2 ? 'is-bad' : ''}>{reachLeft(s)} hex</small>
        </span>
        {isWorn(s) && (
          <span className="econ-chip" title="Tools">
            <Glyph id="tools" />
            <small className="is-bad">worn</small>
          </span>
        )}
      </button>
      {test && (
        <TestBox className="econ-mono">
          {shelves.map((x) => `${x.name.toLowerCase()} ${x.have}/${x.cap} ${exact(x.net)}`).join(' · ')}
          <br />
          pack {packNow(s).toFixed(1)}/{packSize(s)} · people {s.people}/{beds(s)} · strength {strengthOf(s)} · tools {Math.round(s.tools)} · turn {s.turn} · seed {s.seed}
        </TestBox>
      )}
    </div>
  );
}

function ShelfRow({ x, test }: { x: Shelf; test: boolean }) {
  const [open, setOpen] = useState(false);
  const share = (n: number) => `${Math.max(0, Math.min(100, (n / x.cap) * 100))}%`;
  const next = Math.max(0, Math.min(Math.max(x.cap, x.have), x.have + x.net));
  const kept = Math.min(x.have, next);
  return (
    <div className="econ-shelf">
      <button type="button" className="econ-shelf-top" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Glyph id={x.id} size={20} />
        <span className="econ-shelf-name">
          {x.name} <b>{x.have}</b> <small>of {x.cap}</small>
        </span>
        <span className={`econ-rate ${rateTone(x)}`}>{perDay(x.net)} a day</span>
        <span className="econ-bar" role="img" aria-label={`${x.have} of ${x.cap}, about ${Math.round(next)} tomorrow`}>
          <i style={{ width: share(kept) }} />
          <i className={x.net < 0 ? 'is-loss' : 'is-next'} style={{ left: share(kept), width: `calc(${share(Math.max(x.have, next))} - ${share(kept)})` }} />
        </span>
        <small className={`econ-note is-${x.tone}`}>{x.note}</small>
      </button>
      {open && (
        <ul className="econ-from">
          {x.sources.map((f, i) => (
            <li key={i}>
              <span>
                {f.name}
                {f.why && <small> {f.why}</small>}
              </span>
              <b>{perDay(f.amount)}</b>
            </li>
          ))}
          {x.eaten > 0 && (
            <li>
              <span>Eaten</span>
              <b>-{x.eaten}</b>
            </li>
          )}
          {!x.sources.length && !x.eaten && <li>Nothing comes in.</li>}
        </ul>
      )}
      {test && (
        <TestBox className="econ-mono">
          {exact(x.net)}
          {x.sources.map((f) => ` · ${f.name} ${f.sum}`).join('')}
          {x.eaten > 0 && ` · eaten ${x.eaten}`}
        </TestBox>
      )}
    </div>
  );
}

/** The camp screen's shelves, and a line on the people, the tools and the pack. */
export function StoreShelves({ s, test }: Props) {
  const wearDays = Math.ceil((s.tools - ECON.wornAt + 0.01) / ECON.wearPerDay);
  return (
    <>
      <p className="setup-lead">The pale end of each bar is what tomorrow adds. Tap a shelf to see where it comes from.</p>
      {shelvesOf(s).map((x) => (
        <ShelfRow key={x.id} x={x} test={test} />
      ))}
      <div className="econ-camp">
        <div>
          <span className="econ-dots" aria-hidden="true">
            {Array.from({ length: beds(s) }, (_, i) => (
              <i key={i} className={i < s.people ? 'is-on' : ''} />
            ))}
          </span>
          {s.people} people, {beds(s)} beds
        </div>
        <div>
          <span className="econ-bar" aria-hidden="true">
            <i style={{ width: `${s.tools}%` }} />
            <b style={{ left: `${ECON.wornAt}%` }} />
          </span>
          <span className={isWorn(s) ? 'is-bad' : wearDays <= 3 ? 'is-warn' : ''}>{isWorn(s) ? 'Tools are worn' : `Tools worn ${wearDays <= 1 ? 'tomorrow' : `in ${wearDays} days`}`}</span>
        </div>
        <div>
          <span className="econ-dots is-square" aria-hidden="true">
            {Array.from({ length: Math.min(12, packSize(s)) }, (_, i) => (
              <i key={i} className={i < (packNow(s) / packSize(s)) * Math.min(12, packSize(s)) ? 'is-on' : ''} />
            ))}
          </span>
          Pack {Math.floor(packNow(s))} of {packSize(s)}
        </div>
      </div>
      <p className="setup-lead">
        Strength {strengthOf(s)}. {peopleAtCamp(s)} at camp, and each tends one cleared place.
        {s.hungry > 0 && ' Camp is hungry, so nobody from camp tends anything.'}
      </p>
      {test && (
        <TestBox className="econ-mono">
          turn {s.turn} · seed {s.seed} · tools {s.tools.toFixed(0)}, -{ECON.wearPerDay}/day, x{ECON.wornPay} pay under {ECON.wornAt} (fix {amountsText(ECON.repairCost)}) · hungry {s.hungry} · next guest {s.people < beds(s) ? `in ${ECON.guestEvery - s.waited} days` : 'needs a bed'} · giants halve every {ECON.halfLife} days, floor {ECON.floor * 100}%
        </TestBox>
      )}
    </>
  );
}
