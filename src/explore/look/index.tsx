import { useEffect, useRef, useState } from 'react';
import { LEVELS } from './gen';
import { PLACES, placeById, type PlaceId, type Style } from './places';
import { Scene, thumbnail, type View } from './scene';
import './look.css';

const STYLES: { id: Style; name: string }[] = [
  { id: 'guide', name: 'A: Field guide' },
  { id: 'paper', name: 'B: Paper cut' },
  { id: 'stage', name: 'C: Paper stage' },
];

function Thumb({ place, style, w }: { place: PlaceId; style: Style; w: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => thumbnail(ref.current!, place, style, w), [place, style, w]);
  return <canvas ref={ref} width={300} height={190} aria-hidden="true" />;
}

export default function Look() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const [style, setStyle] = useState<Style>('guide');
  const [view, setView] = useState<View | null>(null);
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState(1);

  useEffect(() => {
    const s = new Scene(canvas.current!);
    scene.current = s;
    s.onView = setView;
    const fit = () => {
      const r = box.current!.getBoundingClientRect();
      const wide = r.width >= 900;
      s.inset = wide ? { top: 0, bottom: 0, left: 320, right: 0 } : { top: top.current!.offsetHeight + 12, bottom: bar.current!.offsetHeight + 8, left: 0, right: 0 };
      s.resize(r.width, r.height);
    };
    const watch = new ResizeObserver(fit);
    watch.observe(box.current!);
    watch.observe(bar.current!);
    fit();
    s.restart(1);
    return () => {
      watch.disconnect();
      s.destroy();
    };
  }, []);

  const pickStyle = (next: Style) => {
    setStyle(next);
    scene.current?.setStyle(next);
  };
  const inside = view?.kind === 'inside' ? view : null;
  const place = inside?.place ? placeById(inside.place) : null;
  const go = (id: PlaceId, n: number) => {
    setOpen(false);
    scene.current?.enter(id, n);
  };

  return (
    <div className="look" ref={box}>
      <canvas ref={canvas} className="look-canvas" />
      <div className="look-side">
        <div className="look-plate look-top" ref={top}>
          <h1>{place ? place.name : 'The map'}</h1>
          <p>{place && inside ? `Level ${inside.level} of ${LEVELS}: ${place.levels[inside.level - 1]}` : 'Tap a place to walk there and go in'}</p>
          {inside && (
            <p className="look-finds">
              Finds {inside.found} of {inside.total}
            </p>
          )}
        </div>
        <div className="look-bar" ref={bar}>
          <p className="look-plate look-text" aria-live="polite">
            {view?.text}
          </p>
          <div className="look-row look-styles" role="group" aria-label="Style">
            {STYLES.map((s) => (
              <button key={s.id} type="button" aria-pressed={style === s.id} onClick={() => pickStyle(s.id)}>
                {s.name}
              </button>
            ))}
          </div>
          <div className="look-row">
            <button type="button" disabled={!inside} onClick={() => scene.current?.toMap()}>
              Map
            </button>
            <button type="button" onClick={() => setOpen(true)}>
              Places
            </button>
            <button type="button" disabled={!inside || inside.level === LEVELS} onClick={() => inside?.place && go(inside.place, inside.level + 1)}>
              Deeper
            </button>
            <button type="button" onClick={() => scene.current?.restart(1 + Math.floor(Math.random() * 99999))}>
              Restart
            </button>
          </div>
        </div>
      </div>
      {open && (
        <div className="look-sheet" role="dialog" aria-label="Places">
          <div className="look-sheet-head">
            <h2>Go straight to a place</h2>
            <button type="button" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          <div className="look-levels" role="group" aria-label="Level">
            <span>Level</span>
            {Array.from({ length: LEVELS }, (_, i) => (
              <button key={i} type="button" aria-pressed={level === i + 1} onClick={() => setLevel(i + 1)}>
                {i + 1}
              </button>
            ))}
          </div>
          <div className="look-grid">
            {PLACES.map((p) => (
              <button key={p.id} type="button" className="look-card" onClick={() => go(p.id, level)}>
                <Thumb place={p.id} style={style} w={(level - 1) / (LEVELS - 1)} />
                <span>
                  {p.name}
                  {p.isNew && <em> new</em>}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
