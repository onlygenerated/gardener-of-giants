import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { sprites } from '../art/sprites';
import { cellAt, type Board } from '../board/board';
import { TERRAIN } from '../board/terrain';
import { boardBounds, hexCorners, hexEquals, hexKey, hexToPixel, pixelToHex, type Hex, type Point } from '../hex/hex';
import { PressTracker } from '../input/press';
import { BoardPainter, type CanvasScene } from './canvas/painter';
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
   * Keep this hex (the leader's) in the middle of the view. When it changes, the camera glides there over `ms` with the
   * same easing as the token's slide, so it moves with the token without ever reading the page (engine step 1). Along an
   * axis the whole board fits, the board stays centered. A drag looks around; the next move brings the view back.
   */
  follow?: Follow | null;
  /**
   * Draw the hexes, the fog, the tokens and the overlays on canvas (engine steps 2 and 3) instead of SVG, with pinch and
   * wheel zoom, and play a shown turn there. An `overlay` given as well is still drawn in SVG between the hexes and the
   * tokens. Leave out for the SVG board.
   */
  canvas?: CanvasLayers | null;
  ref?: Ref<HexBoardHandle>;
}

/** What the canvas board draws besides the hexes: the scene without the board and hex size, which the board passes. */
export type CanvasLayers = Omit<CanvasScene, 'board' | 'hexSize'>;

/** The hex the camera follows, and how its token slides there. */
export interface Follow {
  hex: Hex;
  ms: number;
  ease: 'linear' | 'ease-out';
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
export function HexBoard({ board, hexSize, selected, onTap, onLongPress, overlay, noHover, follow, canvas, ref }: HexBoardProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<SVGGElement>(null);
  const heartRef = useRef<HTMLCanvasElement>(null);
  const groundRef = useRef<HTMLCanvasElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const painter = useRef<BoardPainter | null>(null);
  const pan = useRef<Point>({ x: 0, y: 0 });
  /** Board pixels to screen pixels. Only the canvas board zooms; the SVG board stays at 1. */
  const zoom = useRef(1);
  /** Fingers down, for a pinch. */
  const fingers = useRef(new Map<number, Point>());
  const pinch = useRef<{ dist: number; zoom: number; at: Point } | null>(null);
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
  const rawBounds = useMemo(() => boardBounds(board.layout.hexes, hexSize), [board.layout, hexSize]);
  const boundsKey = `${rawBounds.minX},${rawBounds.minY},${rawBounds.maxX},${rawBounds.maxY}`;
  const bounds = useMemo(() => rawBounds, [boundsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Latest callbacks, so the native listeners below never go stale.
  const handlers = useRef({ onTap, onLongPress });
  handlers.current = { onTap, onLongPress };

  /** The board's extent on screen at the current zoom. */
  const zoomed = () => {
    const z = zoom.current;
    return { minX: bounds.minX * z, minY: bounds.minY * z, maxX: bounds.maxX * z, maxY: bounds.maxY * z };
  };

  const applyPan = (next: Point) => {
    pan.current = clampPan(next, view.current, zoomed());
    const z = zoom.current;
    layerRef.current?.setAttribute('transform', z === 1 ? `translate(${pan.current.x} ${pan.current.y})` : `translate(${pan.current.x} ${pan.current.y}) scale(${z})`);
    painter.current?.setCamera({ pan: pan.current, zoom: z });
  };

  /** Zooms about a point on screen, keeping the board point under it in place. */
  const zoomAt = (next: number, at: Point) => {
    if (!canvas) return;
    const z = Math.min(boardTheme.zoomMax, Math.max(boardTheme.zoomMin, next));
    const bx = (at.x - pan.current.x) / zoom.current;
    const by = (at.y - pan.current.y) / zoom.current;
    zoom.current = z;
    applyPan({ x: at.x - bx * z, y: at.y - by * z });
  };

  const centerOnPoint = (p: Point) => applyPan(panToCenter({ x: p.x * zoom.current, y: p.y * zoom.current }, view.current));

  // The camera glide: from where the view is now to the target, linear, so a glide started mid-glide carries on smoothly.
  const glide = useRef(0);
  const stopGlide = () => cancelAnimationFrame(glide.current);
  useEffect(() => stopGlide, []);
  const glideTo = (target: Point, ms: number, ease: Follow['ease'] = 'linear') => {
    stopGlide();
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const to = clampPan(target, view.current, zoomed());
    if (ms <= 0 || still) return applyPan(to);
    const from = { ...pan.current };
    // Timed from the start of this frame, as CSS transitions are, so the camera keeps step with a token sliding on one.
    const frame = document.timeline?.currentTime;
    const t0 = typeof frame === 'number' ? frame : performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      // Close to CSS ease-out, the curve the tokens slide on in a fight replay.
      const k = ease === 'ease-out' ? 1 - (1 - t) * (1 - t) : t;
      applyPan({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });
      if (k < 1) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  };

  useImperativeHandle(ref, () => ({
    panBy: (dx, dy) => (stopGlide(), applyPan({ x: pan.current.x + dx, y: pan.current.y + dy })),
    centerOn: (h) => (stopGlide(), centerOnPoint(hexToPixel(h, hexSize))),
    focus: (h) => {
      stopGlide();
      // Per axis: center the board if it fits, else center on h without showing empty space past the board's edge.
      const { width, height } = view.current;
      const z = zoom.current;
      const p = hexToPixel(h, hexSize);
      const b = zoomed();
      const axis = (lo: number, hi: number, at: number, size: number) => {
        if (hi - lo <= size) return size / 2 - (lo + hi) / 2;
        return Math.min(-lo, Math.max(size - hi, size / 2 - at));
      };
      applyPan({ x: axis(b.minX, b.maxX, p.x * z, width), y: axis(b.minY, b.maxY, p.y * z, height) });
    },
  }));

  // Track the box size; center the board on first layout and whenever the hex size changes.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => {
      view.current = { width: box.clientWidth, height: box.clientHeight };
      painter.current?.resize(box.clientWidth, box.clientHeight);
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

  // Following the leader: a glide each time its hex changes, and nothing at all in between (engine step 1). The old way
  // read the token's drawn position from the page every frame, which kept a phone busy even standing still.
  const followed = useRef<{ key: string; size: number; bounds: typeof bounds } | null>(null);
  const followKey = follow ? hexKey(follow.hex) : '';
  // A layout effect, so the glide starts in the same frame as the token's slide; after the one above, which measures the
  // view and centers the board when it first shows.
  useLayoutEffect(() => {
    if (!follow) {
      followed.current = null;
      return;
    }
    const z = zoom.current;
    const p = hexToPixel(follow.hex, hexSize);
    // Per axis: a board that fits stays centered; otherwise the token stays in the middle.
    const { width, height } = view.current;
    const b = zoomed();
    const axis = (lo: number, hi: number, at: number, size: number) => (hi - lo <= size ? size / 2 - (lo + hi) / 2 : size / 2 - at);
    const target = { x: axis(b.minX, b.maxX, p.x * z, width), y: axis(b.minY, b.maxY, p.y * z, height) };
    const was = followed.current;
    followed.current = { key: followKey, size: hexSize, bounds };
    if (!was || was.size !== hexSize || was.bounds !== bounds) {
      stopGlide();
      applyPan(target);
    } else if (Math.hypot(target.x - pan.current.x, target.y - pan.current.y) > hexSize * 4) {
      // A new leader, or the token jumped: glide over rather than cut.
      glideTo(target, 320);
    } else glideTo(target, follow.ms, follow.ease);
  }, [followKey, hexSize, bounds]); // eslint-disable-line react-hooks/exhaustive-deps

  const hexAtClient = (clientX: number, clientY: number): Hex | null => {
    const box = boxRef.current;
    if (!box) return null;
    const rect = box.getBoundingClientRect();
    const at = screenToBoard({ x: clientX - rect.left, y: clientY - rect.top }, pan.current);
    const h = pixelToHex({ x: at.x / zoom.current, y: at.y / zoom.current }, hexSize);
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
      if (canvas && (e.ctrlKey || e.metaKey)) {
        // A trackpad pinch arrives as the wheel with ctrl held.
        const rect = box.getBoundingClientRect();
        zoomAt(zoom.current * Math.exp(-e.deltaY * scale * boardTheme.wheelZoom), { x: e.clientX - rect.left, y: e.clientY - rect.top });
        return;
      }
      const dx = (e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX) * scale;
      const dy = (e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY) * scale;
      applyPan({ x: pan.current.x - dx, y: pan.current.y - dy });
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [bounds, !!canvas]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearHold = () => window.clearTimeout(holdTimer.current);

  const local = (e: { clientX: number; clientY: number }): Point => {
    const rect = boxRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  /** Two fingers on the canvas board: their distance and middle, in screen px. */
  const twoFingers = () => {
    const [a, b] = [...fingers.current.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') fingers.current.set(e.pointerId, local(e));
    if (pointerId.current !== null || pinch.current) {
      // A second finger: drop the press rather than guess what it meant. On the canvas board, two fingers pinch.
      tracker.cancel();
      clearHold();
      setDragging(false);
      if (canvas && fingers.current.size === 2) {
        e.currentTarget.setPointerCapture(e.pointerId);
        stopGlide();
        const { dist, mid } = twoFingers();
        pinch.current = { dist, zoom: zoom.current, at: { x: (mid.x - pan.current.x) / zoom.current, y: (mid.y - pan.current.y) / zoom.current } };
      }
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
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, local(e));
    if (pinch.current) {
      if (fingers.current.size < 2) return;
      // The board point that was under the fingers' middle stays under it, at the new zoom.
      const { dist, mid } = twoFingers();
      const p = pinch.current;
      const z = Math.min(boardTheme.zoomMax, Math.max(boardTheme.zoomMin, p.zoom * (dist / Math.max(1, p.dist))));
      zoom.current = z;
      applyPan({ x: mid.x - p.at.x * z, y: mid.y - p.at.y * z });
      return;
    }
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
    fingers.current.delete(e.pointerId);
    if (pinch.current) {
      // A pinch ends when the last finger lifts; nothing it did was a tap.
      if (!fingers.current.size) {
        pinch.current = null;
        pointerId.current = null;
      }
      return;
    }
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

  // The canvas board: made once, handed the scene whenever it changes; it draws only when something did.
  useLayoutEffect(() => {
    if (!canvas || !heartRef.current || !groundRef.current || !topRef.current) return;
    const p = new BoardPainter(heartRef.current, groundRef.current, topRef.current);
    painter.current = p;
    const box = boxRef.current;
    if (box) p.resize(box.clientWidth, box.clientHeight);
    p.setCamera({ pan: pan.current, zoom: zoom.current });
    (window as unknown as { __boardPainter?: BoardPainter }).__boardPainter = p;
    return () => {
      p.dispose();
      painter.current = null;
    };
  }, [!!canvas]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (canvas) painter.current?.setScene({ ...canvas, board, hexSize });
  });
  useEffect(() => {
    if (!canvas) zoom.current = 1;
  }, [!!canvas]); // eslint-disable-line react-hooks/exhaustive-deps

  // The hexes only re-render when the board or hex size changes, never while scrolling. Not on the canvas board.
  const cellLayer = useMemo(
    () =>
      canvas ? null : board.cells.map((cell) => {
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
    [board, hexSize, !!canvas], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <div
      ref={boxRef}
      className={`hexboard${dragging ? ' is-dragging' : ''}${canvas ? ' is-canvas' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPress(e, false)}
      onPointerCancel={(e) => endPress(e, true)}
      onPointerLeave={() => setHover(null)}
      onContextMenu={onContextMenu}
      role="application"
      aria-label="Hex board. Tap a hex to pick it, drag to scroll."
    >
      {canvas && <canvas ref={heartRef} className="board-canvas board-heart" aria-hidden="true" />}
      {canvas && <canvas ref={groundRef} className="board-canvas" aria-hidden="true" />}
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
      {canvas && <canvas ref={topRef} className="board-canvas" aria-hidden="true" />}
    </div>
  );
}
