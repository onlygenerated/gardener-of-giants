import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { sprites } from '../art/sprites';
import { cellAt, type Board } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { boardBounds, hexCorners, hexEquals, hexKey, hexToPixel, pixelToHex, type Hex, type Point } from '../hex/hex';
import { PressTracker } from '../input/press';
import { clampPan, panToCenter, screenToBoard, type Size } from '../input/view';
import { board as boardTheme, colors } from '../theme';

export interface HexBoardHandle {
  panBy(dx: number, dy: number): void;
  centerOn(h: Hex): void;
  /** Centers the whole board if it fits the view, else centers on `h`. */
  focus(h: Hex): void;
}

interface HexBoardProps {
  board: Board;
  hexSize: number;
  selected: Hex | null;
  onTap(h: Hex): void;
  onLongPress(h: Hex): void;
  /** Drawn above the hexes in board pixels (units, ghosts, fog). It scrolls with the board. */
  overlay?: ReactNode;
  /** Hide the hover highlight, for when the overlay draws its own. */
  noHover?: boolean;
  /**
   * Keep the overlay element marked `data-lead` in the middle of the view, frame by frame, wherever it is drawn: the camera
   * moves exactly with the leader's token as it slides (along an axis the whole board fits, the board stays centered). A drag looks around; the next move of the token brings the view back.
   */
  followLead?: boolean;
  ref?: Ref<HexBoardHandle>;
}

/** Corner points of hex `h` on a grid of `size`, drawn with corner radius `radius` (smaller to inset an outline). */
export function polygonPoints(h: Hex, size: number, radius: number = size): string {
  return hexCorners(hexToPixel(h, size), radius)
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(' ');
}

/**
 * Draws a hex board in SVG and handles input: tap or click picks a hex, a drag or the mouse wheel
 * scrolls the board, a long press or right click asks for details. Pan lives in a ref and is written
 * straight to the SVG so scrolling never re-renders the hexes.
 */
export function HexBoard({ board, hexSize, selected, onTap, onLongPress, overlay, noHover, followLead, ref }: HexBoardProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<SVGGElement>(null);
  const pan = useRef<Point>({ x: 0, y: 0 });
  const view = useRef<Size>({ width: 0, height: 0 });
  const dragFrom = useRef<Point>({ x: 0, y: 0 });
  const pointerId = useRef<number | null>(null);
  const holdTimer = useRef<number | undefined>(undefined);
  const tracker = useMemo(
    () => new PressTracker({ dragThreshold: boardTheme.dragThreshold, longPressMs: boardTheme.longPressMs }),
    [],
  );
  const [hover, setHover] = useState<Hex | null>(null);
  const [dragging, setDragging] = useState(false);

  // Kept while the board's extent stays the same: a board whose ground changes (a cut vine, drifting pollen) is a new
  // object, and must not send the view back to the middle.
  const rawBounds = useMemo(() => boardBounds(board.cells.map((c) => c.hex), hexSize), [board, hexSize]);
  const boundsKey = `${rawBounds.minX},${rawBounds.minY},${rawBounds.maxX},${rawBounds.maxY}`;
  const bounds = useMemo(() => rawBounds, [boundsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Latest callbacks, so the native listeners below never go stale.
  const handlers = useRef({ onTap, onLongPress });
  handlers.current = { onTap, onLongPress };

  const applyPan = (next: Point) => {
    pan.current = clampPan(next, view.current, bounds);
    layerRef.current?.setAttribute('transform', `translate(${pan.current.x} ${pan.current.y})`);
  };

  const centerOnPoint = (p: Point) => applyPan(panToCenter(p, view.current));

  // The camera glide: from where the view is now to the target, linear, so a glide started mid-glide carries on smoothly.
  const glide = useRef(0);
  const stopGlide = () => cancelAnimationFrame(glide.current);
  useEffect(() => stopGlide, []);
  const glideTo = (target: Point, ms: number) => {
    stopGlide();
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const to = clampPan(target, view.current, bounds);
    if (ms <= 0 || still) return applyPan(to);
    const from = { ...pan.current };
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      applyPan({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });
      if (k < 1) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  };

  // Following the leader's token where it is drawn now, mid-slide included.
  useEffect(() => {
    if (!followLead) return;
    let raf = 0;
    let last = '';
    let gliding = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const el = layerRef.current?.querySelector('[data-lead]');
      if (!el || now < gliding) return;
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      const key = `${m.e.toFixed(1)},${m.f.toFixed(1)}`;
      if (key === last) return;
      const first = last === '';
      last = key;
      // Per axis: a board that fits stays centered; otherwise the token stays in the middle.
      const { width, height } = view.current;
      const axis = (lo: number, hi: number, at: number, size: number) => (hi - lo <= size ? size / 2 - (lo + hi) / 2 : size / 2 - at);
      const target = { x: axis(bounds.minX, bounds.maxX, m.e, width), y: axis(bounds.minY, bounds.maxY, m.f, height) };
      const far = Math.hypot(target.x - pan.current.x, target.y - pan.current.y) > hexSize * 4;
      if (first) applyPan(target);
      else if (far) {
        // A new leader, or the token jumped: glide over rather than cut.
        glideTo(target, 320);
        gliding = now + 330;
      } else {
        stopGlide();
        applyPan(target);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [followLead, hexSize, bounds]); // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(ref, () => ({
    panBy: (dx, dy) => (stopGlide(), applyPan({ x: pan.current.x + dx, y: pan.current.y + dy })),
    centerOn: (h) => (stopGlide(), centerOnPoint(hexToPixel(h, hexSize))),
    focus: (h) => {
      stopGlide();
      // Per axis: center the board if it fits, else center on h without showing empty space past the board's edge.
      const { width, height } = view.current;
      const p = hexToPixel(h, hexSize);
      const axis = (lo: number, hi: number, at: number, size: number) => {
        if (hi - lo <= size) return size / 2 - (lo + hi) / 2;
        return Math.min(-lo, Math.max(size - hi, size / 2 - at));
      };
      applyPan({ x: axis(bounds.minX, bounds.maxX, p.x, width), y: axis(bounds.minY, bounds.maxY, p.y, height) });
    },
  }));

  // Track the box size; center the board on first layout and whenever the hex size changes.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => {
      view.current = { width: box.clientWidth, height: box.clientHeight };
    };
    measure();
    centerOnPoint({ x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 });
    const observer = new ResizeObserver(() => {
      measure();
      applyPan(pan.current);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [bounds]);

  const hexAtClient = (clientX: number, clientY: number): Hex | null => {
    const box = boxRef.current;
    if (!box) return null;
    const rect = box.getBoundingClientRect();
    const h = pixelToHex(screenToBoard({ x: clientX - rect.left, y: clientY - rect.top }, pan.current), hexSize);
    return cellAt(board, h) ? h : null;
  };

  // Wheel scrolling needs a non-passive listener so the page itself does not scroll or zoom.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopGlide();
      const scale = e.deltaMode === 1 ? 20 : 1;
      const dx = (e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX) * scale;
      const dy = (e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY) * scale;
      applyPan({ x: pan.current.x - dx, y: pan.current.y - dy });
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [bounds]);

  const clearHold = () => window.clearTimeout(holdTimer.current);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerId.current !== null) {
      // A second finger: drop the press rather than guess what it meant.
      tracker.cancel();
      clearHold();
      setDragging(false);
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    tracker.down({ x: e.clientX, y: e.clientY }, performance.now());
    stopGlide();
    dragFrom.current = { ...pan.current };
    clearHold();
    holdTimer.current = window.setTimeout(() => {
      const result = tracker.hold(performance.now());
      if (result.kind === 'longPress') {
        const h = hexAtClient(result.at.x, result.at.y);
        if (h) handlers.current.onLongPress(h);
      }
    }, boardTheme.longPressMs + 10);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId === pointerId.current && tracker.active) {
      const offset = tracker.move({ x: e.clientX, y: e.clientY });
      if (offset) {
        clearHold();
        if (!dragging) setDragging(true);
        applyPan({ x: dragFrom.current.x + offset.x, y: dragFrom.current.y + offset.y });
      }
      return;
    }
    if (e.pointerType === 'mouse' && pointerId.current === null) {
      const h = hexAtClient(e.clientX, e.clientY);
      setHover((prev) => (prev && h && hexEquals(prev, h)) || prev === h ? prev : h);
    }
  };

  const endPress = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (e.pointerId !== pointerId.current) return;
    pointerId.current = null;
    clearHold();
    setDragging(false);
    if (cancelled) {
      tracker.cancel();
      return;
    }
    const result = tracker.up(performance.now());
    if (result.kind === 'tap' || result.kind === 'longPress') {
      const h = hexAtClient(result.at.x, result.at.y);
      if (!h) return;
      if (result.kind === 'tap') handlers.current.onTap(h);
      else handlers.current.onLongPress(h);
    }
  };

  const onContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    // Right click on desktop shows details, like a long press on a phone. Touch long presses are handled above.
    if (pointerId.current !== null) return;
    const h = hexAtClient(e.clientX, e.clientY);
    if (h) handlers.current.onLongPress(h);
  };

  // The hexes only re-render when the board or hex size changes, never while scrolling.
  const cellLayer = useMemo(
    () =>
      board.cells.map((cell) => {
        const t = TERRAIN[cell.terrain];
        const c = hexToPixel(cell.hex, hexSize);
        const sprite = sprites[t.sprite];
        const s = hexSize * 0.55;
        return (
          <g key={hexKey(cell.hex)} data-cell={hexKey(cell.hex)}>
            <polygon
              className={`terrain-${cell.terrain}`}
              points={polygonPoints(cell.hex, hexSize)}
              fill={colors[t.wash]}
              stroke={colors.ink}
              strokeWidth={boardTheme.lineWidth}
              strokeLinejoin="round"
            />
            <path
              d={sprite.d}
              transform={`translate(${c.x.toFixed(2)} ${c.y.toFixed(2)}) scale(${s.toFixed(2)})`}
              fill={'fill' in sprite && sprite.fill ? colors.inkSoft : 'none'}
              stroke={colors.inkSoft}
              strokeWidth={1.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        );
      }),
    [board, hexSize],
  );

  return (
    <div
      ref={boxRef}
      className={`hexboard${dragging ? ' is-dragging' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPress(e, false)}
      onPointerCancel={(e) => endPress(e, true)}
      onPointerLeave={() => setHover(null)}
      onContextMenu={onContextMenu}
      role="application"
      aria-label="Hex board. Tap a hex to pick it, drag to scroll."
    >
      <svg width="100%" height="100%">
        <g ref={layerRef}>
          {cellLayer}
          {overlay}
          {hover && !noHover && !dragging && (!selected || !hexEquals(hover, selected)) && (
            <polygon
              className="hex-hover"
              points={polygonPoints(hover, hexSize)}
              fill={colors.amberSoft}
              fillOpacity={0.45}
              stroke={colors.ink}
              strokeWidth={boardTheme.lineWidth * 1.6}
              pointerEvents="none"
            />
          )}
          {selected && (
            <polygon
              className="hex-selected"
              data-hex={hexKey(selected)}
              points={polygonPoints(selected, hexSize, hexSize * 0.9)}
              fill={colors.amber}
              fillOpacity={0.35}
              stroke={colors.focus}
              strokeWidth={boardTheme.selectedLineWidth}
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}
        </g>
      </svg>
    </div>
  );
}
