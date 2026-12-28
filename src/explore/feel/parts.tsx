import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Face, Icon, Roll } from './bits';
import { FOES } from './data';
import { BUILDS, GOODS, canPay, daily, haul, keeperOf, perDay, placeOf, walkDays, type Build, type Good, type Person, type Place, type World } from './world';

// Pieces both ways of moving between screens use, so only the movement differs.

const goodName = (g: string) => GOODS.find((x) => x.id === g)!.name;
export const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export function StoreStrip({ w, short }: { w: World; short?: boolean }) {
  return (
    <div className="feel-strip">
      <b>Day {Math.floor(w.day)}</b>
      {GOODS.map((g) => (
        <span key={g.id} title={g.name}>
          <Icon name={g.id} size={18} />
          <Roll value={w.stores[g.id]} />
          {!short && <small>{g.name}</small>}
        </span>
      ))}
    </div>
  );
}

export function Badge({ p, size = 36 }: { p: Person; size?: number }) {
  return (
    <span className="feel-badge" style={{ background: p.color, width: size, height: size, fontSize: size * 0.45 }}>
      {p.name[0]}
    </span>
  );
}

export function CostBars({ w, b }: { w: World; b: Build }) {
  return (
    <span className="feel-costs">
      {Object.entries(b.cost).map(([g, n]) => (
        <span key={g}>
          <Icon name={g} size={16} />
          <span>{goodName(g)}</span>
          <i className="feel-bar">
            <i style={{ width: `${Math.min(100, (100 * w.stores[g as Good]) / n)}%` }} />
          </i>
          <span>
            {Math.min(n, w.stores[g as Good])}/{n}
          </span>
        </span>
      ))}
    </span>
  );
}

export function BuildCard({ w, b, onBuild }: { w: World; b: Build; onBuild(b: Build): void }) {
  const done = w.built.includes(b.id);
  return (
    <div className={`feel-build${done ? ' is-done' : ''}`}>
      <b>{b.name}</b>
      <small>{b.line}</small>
      {done ? <em>Built</em> : <CostBars w={w} b={b} />}
      {!done && (
        <button type="button" disabled={!canPay(w, b)} onClick={() => onBuild(b)}>
          Build
        </button>
      )}
    </div>
  );
}

/** Each creature kind waiting there, with how many. */
export function Guards({ p, full }: { p: Place; full?: boolean }) {
  return (
    <div className={`feel-guards${full ? ' is-full' : ''}`}>
      {[...new Set(p.foes)].map((k) => (
        <span key={k}>
          <Face kind={k} size={58} />
          <b>{FOES[k].name}</b>
          <small>x{p.foes.filter((f) => f === k).length}</small>
          {full && <em>{FOES[k].does}</em>}
        </span>
      ))}
    </div>
  );
}

export function Haul({ p }: { p: Place }) {
  return (
    <div className="feel-haul">
      {Object.entries(haul(p)).map(([g, n], i) => (
        <span key={g} style={{ animationDelay: `${120 + i * 90}ms` }}>
          <Icon name={g} size={18} />
          {goodName(g)} <b>{n}</b>
        </span>
      ))}
    </div>
  );
}

/** One bar: the place's own yield, then what its Keeper adds. */
export function YieldBar({ w, p }: { w: World; p: Place }) {
  const k = keeperOf(w, p.id);
  const all = daily(w, p);
  const max = p.yield + 2;
  return (
    <div className="feel-yield">
      <Icon name={p.good} size={18} />
      <span>{goodName(p.good)}</span>
      <i className="feel-bar">
        <i style={{ width: `${(100 * p.yield) / max}%` }} />
        <i className="is-keeper" style={{ width: `${(100 * (all - p.yield)) / max}%` }} />
      </i>
      <b>
        <Roll value={all} /> a day
      </b>
      {k && all > p.yield && (
        <small>
          {k.name} adds {all - p.yield}
        </small>
      )}
    </div>
  );
}

/** Who could look after a place, each with what they would add. One tap settles it. */
export function KeeperPick({ w, p, onPick }: { w: World; p: Place; onPick(person: string, place: string | null): void }) {
  return (
    <div className="feel-keepers">
      {w.people.map((x) => {
        const here = x.keeps === p.id;
        const other = !here && placeOf(w, x.keeps);
        return (
          <button type="button" key={x.id} aria-pressed={here} onClick={() => onPick(x.id, here ? null : p.id)}>
            <Badge p={x} size={30} />
            <span>
              <b>{x.name}</b>
              <small>{here ? 'Keeper here' : other ? `At ${other.name}` : 'At camp'}</small>
            </span>
            <b>+{x.skill[p.good]}</b>
          </button>
        );
      })}
    </div>
  );
}

export function Flow({ w }: { w: World }) {
  return (
    <div className="feel-flow">
      {GOODS.map((g) => {
        const n = perDay(w, g.id);
        return (
          <span key={g.id}>
            <Icon name={g.id} size={20} />
            <span>{g.name}</span>
            <b>
              <Roll value={w.stores[g.id]} />
            </b>
            <i className="feel-bar">
              <i style={{ width: `${Math.min(100, w.stores[g.id] * 3)}%` }} />
            </i>
            <small className={n < 0 ? 'is-down' : ''}>
              {n >= 0 ? '+' : '−'}
              {Math.abs(n)}/day
            </small>
          </span>
        );
      })}
    </div>
  );
}

export const wayThere = (w: World, p: Place) => days(walkDays(w, p.id));

/** When the children of a list change place, they slide there instead of jumping. */
export function Slide({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const was = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const next = new Map<string, { x: number; y: number }>();
    for (const el of ref.current!.querySelectorAll<HTMLElement>('[data-slide]')) {
      const id = el.dataset.slide!;
      let x = 0;
      let y = 0;
      // Offsets, not the drawn box, so a page that is itself moving does not count.
      for (let n: HTMLElement | null = el; n && n !== ref.current; n = n.offsetParent as HTMLElement | null) {
        x += n.offsetLeft;
        y += n.offsetTop;
      }
      next.set(id, { x, y });
      const old = was.current.get(id);
      if (old && (Math.abs(old.x - x) > 1 || Math.abs(old.y - y) > 1)) {
        el.animate([{ transform: `translate(${old.x - x}px, ${old.y - y}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.22, 1.12, 0.36, 1)' });
      }
    }
    was.current = next;
  });
  return (
    <div ref={ref} className={className} style={{ position: 'relative' }}>
      {children}
    </div>
  );
}

export const openBuilds = (w: World) => BUILDS.filter((b) => !w.built.includes(b.id));
