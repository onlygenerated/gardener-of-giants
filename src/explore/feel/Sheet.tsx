import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export type Snap = 'gone' | 'peek' | 'open' | 'full';
const PEEK = 80;

/** A sheet that slides over the map and follows the finger. It rests at a peek, at the height of what it holds, or full. */
export function Sheet({ snap, onSnap, onHeight, head, view, back, children }: {
  snap: Snap;
  onSnap(s: Snap): void;
  onHeight(px: number): void;
  head: ReactNode;
  /** What it is showing. A change slides the new content in, from the right, or from the left when `back`. */
  view: string;
  back: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(700);
  const [tall, setTall] = useState(300);
  const drag = useRef<{ y: number; at: number; last: number; time: number; v: number; moved: boolean } | null>(null);
  const [pull, setPull] = useState<number | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      setRoom(box.current!.parentElement!.clientHeight);
      setTall(inner.current!.scrollHeight + PEEK);
    };
    const watch = new ResizeObserver(measure);
    watch.observe(box.current!.parentElement!);
    watch.observe(inner.current!);
    measure();
    return () => watch.disconnect();
  }, [view]);

  const full = Math.min(room - 64, Math.max(tall, PEEK));
  const open = Math.min(full, Math.max(PEEK + 60, room * 0.5));
  const heightOf = useCallback((s: Snap) => (s === 'gone' ? 0 : s === 'peek' ? PEEK : s === 'open' ? open : full), [open, full]);
  const height = pull ?? heightOf(snap);

  useEffect(() => onHeight(heightOf(snap)), [snap, heightOf, onHeight]);

  return (
    <section ref={box} className={`feel-sheet${pull === null ? '' : ' is-held'}${snap === 'gone' ? ' is-gone' : ''}`} style={{ height: full, transform: `translateY(${full - height}px)` }}>
      <div
        className="feel-grip"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, at: height, last: e.clientY, time: e.timeStamp, v: 0, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dt = Math.max(1, e.timeStamp - d.time);
          d.v = d.v * 0.6 + ((d.last - e.clientY) / dt) * 0.4;
          d.last = e.clientY;
          d.time = e.timeStamp;
          if (Math.abs(e.clientY - d.y) > 4) d.moved = true;
          const want = d.at + d.y - e.clientY;
          // Past the top it gives a little, like a real sheet would.
          if (d.moved) setPull(want > full ? full : Math.max(PEEK * 0.6, want));
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          if (!d.moved) {
            onSnap(snap === 'peek' ? 'open' : 'peek');
            return;
          }
          const land = (pull ?? height) + d.v * 180;
          const stops: Snap[] = ['peek', 'open', 'full'];
          onSnap(stops.sort((a, b) => Math.abs(heightOf(a) - land) - Math.abs(heightOf(b) - land))[0]);
          setPull(null);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setPull(null);
        }}
      >
        <i className="feel-handle" />
        <div className="feel-head">{head}</div>
      </div>
      <div className="feel-hold" style={{ height: Math.max(0, height - PEEK) }}>
        <div ref={inner} key={view} className={`feel-inner ${back ? 'is-back' : 'is-on'}`}>
          {children}
        </div>
      </div>
    </section>
  );
}
