// The game's board (src/ui/HexBoard.tsx) with one thing more: `over`, which is drawn on top of the land and moves with it.
import { useMapView } from '../../ui/MapView';
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { cellAt, type Board } from '../../board/board';
import { boardBounds, hexEquals, hexKey, hexToPixel, pixelToHex, type Hex, type Point } from '../../hex/hex';
import { PressTracker } from '../../input/press';
import { BoardPainter, type CanvasScene } from '../../ui/canvas/painter';
import { walkFocus, walkGlide, clampPan, overviewZoom, panToCenter, project, screenToBoard, TILT, TILTED_SCALE, unproject, type Size } from '../../input/view';
import { useStage, usePart, useWas } from '../../notes/scene';
import { record } from '../../notes/trail';
import { board as boardTheme } from '../../theme';

/** Where on the board a tap landed, in board pixels, with the hex size and tilt they are in. */
export interface TapPoint extends Point {
  size: number;
  tilt: number;
}

export interface HexBoardHandle {
  panBy(dx: number, dy: number): void;
  centerOn(h: Hex): void;
  /** Centers the whole board if it fits the view, else centers on `h`. */
  focus(h: Hex): void;
}

interface HexBoardProps {
  /** Something far off that is pointed to from the edge of the view while it is out of sight. A tap goes there. */
  beacon?: { hex: Hex; name: string } | null;
  /** A big overland: zooms out until all of it fits, as a dungeon does. */
  wide?: boolean;
  overview?: boolean;
  board: Board;
  hexSize: number;
  selected: Hex | null;
  onTap(h: Hex, at?: TapPoint): void;
  onLongPress(h: Hex, at?: TapPoint): void;
  /** What a hex holds, in words, for playtest notes. */
  describe?(h: Hex): string;
  /** Hide the hover highlight, while the board is not taking taps. */
  noHover?: boolean;
  /**
   * Keep this hex (the leader's) in the middle of the view. When it changes, the camera glides there over `ms` with the
   * same easing as the token's slide, so it moves with the token without ever reading the page (engine step 1). Along an
   * axis the whole board fits, the board stays centered. A drag looks around; the next move brings the view back.
   */
  follow?: Follow | null;
  /** A slow zoom out from one hex until all of `hexes` shows (the giant's reveal). */
  reveal?: Reveal | null;
  /** What to draw over the hexes: tokens, fog, marks, effects, a shown turn (engine steps 2 to 4). */
  scene: CanvasLayers;
  /** Drawn over the land, in board pixels: `at` gives the middle of a hex. */
  over?(at: (h: Hex) => Point, size: number): ReactNode;
  ref?: Ref<HexBoardHandle>;
}

/** What the board draws besides the hexes: the scene without the board, the hex size, the hover and the pick, which the board passes. */
export type CanvasLayers = Omit<CanvasScene, 'board' | 'hexSize' | 'hover' | 'selected'>;

export interface Reveal {
  hexes: Set<string>;
  from: Hex;
  /** 'wait' holds close on `from`, 'zoom' moves out over `ms`, and 'done' shows everything at once. */
  step: 'wait' | 'zoom' | 'done';
  ms: number;
  /** Screen pixels to keep clear above and below. */
  clear: { top: number; bottom: number };
  onDone(): void;
}

/** The hex the camera follows, and how its token slides there. */
export interface Follow {
  hex: Hex;
  route?: Hex[];
  stepMs?: number;
  ms: number;
  ease: 'linear' | 'ease-out';
}

/**
 * Draws a hex board on canvas (`canvas/painter.ts`) and handles input: tap or click picks a hex, a drag or the mouse
 * wheel scrolls the board, two fingers, ctrl or cmd and the wheel, or a trackpad pinch zoom, a long press or right click
 * asks for details. Pan and zoom live in refs and go straight to the painter, so scrolling never re-renders anything.
 */
export function HexBoard({ beacon, wide, overview, board, hexSize: baseSize, selected, onTap, onLongPress, describe, noHover, follow, reveal, scene, over, ref }: HexBoardProps) {
  const { tilted } = useMapView();
  const tilt = tilted ? TILT : 1;
  const hexSize = tilted ? baseSize * TILTED_SCALE : baseSize;
  const center = (hex: Hex) => project(hexToPixel(hex, hexSize), tilt);
  const boxRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLCanvasElement>(null);
  const heartRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLDivElement>(null);
  const groundRef = useRef<HTMLCanvasElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const painter = useRef<BoardPainter | null>(null);
  const pan = useRef<Point>({ x: 0, y: 0 });
  /** Board pixels to screen pixels. */
  const zoom = useRef(1);
  const minimum = useRef<number>(boardTheme.zoomMin);
  const dungeon = !!scene?.art || !!wide;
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
  const rawBounds = useMemo(() => {
    const b = boardBounds(board.layout.hexes, hexSize);
    return { ...b, minY: b.minY * tilt, maxY: b.maxY * tilt };
  }, [board.layout, hexSize, tilt]);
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
    // Restore free panning by twice the overview scale or normal zoom, whichever comes first.
    const min = minimum.current;
    const freedom = dungeon ? Math.min(1, (zoom.current - min) / Math.min(min, 1 - min)) : 1;
    pan.current = clampPan(next, view.current, zoomed(), freedom);
    painter.current?.setCamera({ pan: pan.current, zoom: zoom.current, tilt });
    placeOver();
  };
  const placeOver = () => {
    if (overRef.current) {
      overRef.current.style.transform = `translate(${pan.current.x}px, ${pan.current.y}px) scale(${zoom.current})`;
      overRef.current.style.setProperty('--zoom', String(zoom.current));
    }
    placeBeacon();
  };
  const beaconRef = useRef<HTMLButtonElement>(null);
  const sought = useRef(beacon);
  sought.current = beacon;
  /** Puts the pointer on the edge of the view, on the way from its middle to what it points at. */
  const placeBeacon = () => {
    const el = beaconRef.current;
    const b = sought.current;
    if (!el) return;
    const { width, height } = view.current;
    if (!b || !width || !height) return void (el.hidden = true);
    const at = center(b.hex);
    const x = pan.current.x + at.x * zoom.current - width / 2;
    const y = pan.current.y + at.y * zoom.current - height / 2;
    // Clear of the bars above and the buttons below. The pointer is out of the way once the thing itself shows.
    const across = width / 2 - 48;
    const down = Math.max(40, height / 2 - 140);
    const k = Math.max(Math.abs(x) / across, Math.abs(y) / down);
    el.hidden = k <= 1;
    if (el.hidden) return;
    el.style.transform = `translate(${width / 2 + x / k}px, ${height / 2 + y / k}px) translate(-50%, -50%)`;
    el.style.setProperty('--turn', `${Math.atan2(y, x)}rad`);
  };

  /** Zooms about a point on screen, keeping the board point under it in place. */
  const zoomAt = (next: number, at: Point) => {
    const z = Math.min(boardTheme.zoomMax, Math.max(minimum.current, next));
    const bx = (at.x - pan.current.x) / zoom.current;
    const by = (at.y - pan.current.y) / zoom.current;
    zoom.current = z;
    applyPan({ x: at.x - bx * z, y: at.y - by * z });
  };

  const centerOnPoint = (p: Point) => applyPan(panToCenter({ x: p.x * zoom.current, y: p.y * zoom.current }, view.current));

  // The camera glide: from where the view is now to the target, linear, so a glide started mid-glide carries on smoothly.
  const speed = useRef<Point>({ x: 0, y: 0 });
  const stopGlide = () => {
    speed.current = { x: 0, y: 0 };
    painter.current?.setGlide();
  };
  useEffect(() => stopGlide, []);
  const glideTo = (target: Point, ms: number, ease: Follow['ease'] = 'linear', endSpeed?: Point) => {
    const startSpeed = speed.current;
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
      if (endSpeed) {
        const sample = walkGlide(from, to, startSpeed, endSpeed, ms, t);
        speed.current = t < 1 ? sample.speed : { x: 0, y: 0 };
        applyPan(sample.pan);
        return t < 1;
      }
      // Close to CSS ease-out, the curve the tokens slide on in a fight replay.
      const k = ease === 'ease-out' ? 1 - (1 - t) * (1 - t) : t;
      applyPan({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });
      return k < 1;
    };
    painter.current?.setGlide(step);
  };

  useImperativeHandle(ref, () => ({
    panBy: (dx, dy) => (stopGlide(), applyPan({ x: pan.current.x + dx, y: pan.current.y + dy })),
    centerOn: (h) => (stopGlide(), centerOnPoint(center(h))),
    focus: (h) => {
      stopGlide();
      // Per axis: center the board if it fits, else center on h without showing empty space past the board's edge.
      const { width, height } = view.current;
      const z = zoom.current;
      const p = center(h);
      const b = zoomed();
      const axis = (lo: number, hi: number, at: number, size: number) => {
        if (hi - lo <= size) return size / 2 - (lo + hi) / 2;
        return Math.min(-lo, Math.max(size - hi, size / 2 - at));
      };
      applyPan({ x: axis(b.minX, b.maxX, p.x * z, width), y: axis(b.minY, b.maxY, p.y * z, height) });
    },
  }));

  // The reveal drives the camera by itself, from close on one hex to the fit of the hexes it shows.
  const revealAt = useRef(0);
  const revealNow = useRef(reveal);
  revealNow.current = reveal;
  const placeReveal = (t: number) => {
    const r = revealNow.current;
    const { width, height } = view.current;
    if (!r || !width || !height) return;
    revealAt.current = t;
    const points = board.layout.hexes.filter((h) => r.hexes.has(hexKey(h))).map(center);
    const span = (of: (p: Point) => number) => [Math.min(...points.map(of)) - hexSize, Math.max(...points.map(of)) + hexSize];
    const [left, right] = span((p) => p.x);
    const [top, bottom] = span((p) => p.y);
    const room = height - r.clear.top - r.clear.bottom;
    const far = Math.min(1, (width * 0.96) / (right - left), room / (bottom - top));
    const ease = t * t * (3 - 2 * t);
    // The zoom changes by the same share each moment, and the view moves with it about one fixed point.
    const z = Math.pow(far, ease);
    const k = far === 1 ? ease : (1 / z - 1) / (1 / far - 1);
    const from = center(r.from);
    const mix = (a: number, b: number) => a + (b - a) * k;
    const at = { x: mix(from.x, (left + right) / 2), y: mix(from.y, (top + bottom) / 2) };
    zoom.current = z;
    minimum.current = Math.min(minimum.current, z);
    pan.current = { x: width / 2 - at.x * z, y: mix(height / 2, r.clear.top + room / 2) - at.y * z };
    painter.current?.setCamera({ pan: pan.current, zoom: z, tilt });
  };

  const previousScale = useRef({ hexSize, tilt });
  // Track the box size; center the board on first layout and whenever the hex size changes.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => {
      view.current = { width: box.clientWidth, height: box.clientHeight };
      const wasOverview = zoom.current === minimum.current;
      minimum.current = dungeon ? overviewZoom(view.current, bounds, boardTheme.zoomMin) : boardTheme.zoomMin;
      zoom.current = wasOverview ? minimum.current : Math.max(minimum.current, zoom.current);
      painter.current?.resize(box.clientWidth, box.clientHeight);
    };
    measure();
    const prev = previousScale.current;
    previousScale.current = { hexSize, tilt };
    if (prev.tilt !== tilt) {
      // Compare the same piece of ground, even after dragging away from the leader.
      stopGlide();
      const mid = { x: view.current.width / 2, y: view.current.height / 2 };
      const p = unproject(screenToBoard(mid, pan.current), prev.tilt, zoom.current);
      centerOnPoint(project({ x: p.x * hexSize / prev.hexSize, y: p.y * hexSize / prev.hexSize }, tilt));
    } else centerOnPoint({ x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 });
    const observer = new ResizeObserver(() => {
      measure();
      if (revealNow.current) placeReveal(revealAt.current);
      else applyPan(pan.current);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [bounds, dungeon]);

  useLayoutEffect(() => {
    const r = revealNow.current;
    if (!r) return;
    stopGlide();
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (r.step !== 'zoom' || still) {
      placeReveal(r.step === 'wait' ? 0 : 1);
      if (r.step === 'zoom') r.onDone();
      return;
    }
    const t0 = performance.now();
    painter.current?.setGlide((now) => {
      const t = Math.min(1, Math.max(0, (now - t0) / r.ms));
      placeReveal(t);
      if (t === 1) window.setTimeout(() => revealNow.current?.onDone(), 0);
      return t < 1;
    });
  }, [reveal?.step, tilt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Following the leader: a glide each time its hex changes, and nothing at all in between (engine step 1). The old way
  // read the token's drawn position from the page every frame, which kept a phone busy even standing still.
  const followed = useRef<{ hex: Hex; walking: boolean; key: string; size: number; tilt: number; bounds: typeof bounds } | null>(null);
  const walking = !!follow?.route?.length;
  const followKey = follow ? hexKey(follow.hex) : '';
  // A layout effect, so the glide starts in the same frame as the token's slide; after the one above, which measures the
  // view and centers the board when it first shows.
  useLayoutEffect(() => {
    if (overview) {
      stopGlide();
      zoom.current = minimum.current;
      applyPan(pan.current);
      return;
    }
    if (!follow) {
      followed.current = null;
      return;
    }
    const z = zoom.current;
    const was = followed.current;
    // Enqueuing a destination alone must not move the camera. Clearing a
    // route mid-step must settle it even when the leader hasn't moved again.
    if (was?.key === followKey && was.bounds === bounds && was.size === hexSize && walking) return;
    const smooth = was && (walking || was.walking);
    const here = center(follow.hex);
    const next = follow.route?.[0];
    const p = smooth && next ? walkFocus(center(was.hex), here, center(next)) : here;
    // Per axis: a board that fits stays centered; otherwise the token stays in the middle.
    const { width, height } = view.current;
    const b = zoomed();
    const axis = (lo: number, hi: number, at: number, size: number) => (hi - lo <= size ? size / 2 - (lo + hi) / 2 : size / 2 - at);
    const target = { x: axis(b.minX, b.maxX, p.x * z, width), y: axis(b.minY, b.maxY, p.y * z, height) };
    followed.current = { hex: follow.hex, walking, key: followKey, size: hexSize, tilt, bounds };
    if (was && was.tilt !== tilt && was.key === followKey) return;
    if (!was || was.size !== hexSize || was.bounds !== bounds) {
      stopGlide();
      applyPan(target);
    } else if (Math.hypot(target.x - pan.current.x, target.y - pan.current.y) > hexSize * 4) {
      // A new leader, or the token jumped: glide over rather than cut.
      glideTo(target, 320);
    } else if (smooth) {
      const ms = follow.stepMs ?? follow.ms;
      const end = { x: 0, y: 0 };
      if (next) {
        // Use the next two planned steps for the outgoing direction.
        const ahead = center(follow.route?.[1] ?? next);
        const scale = z / (follow.route?.[1] ? 2 * ms : ms);
        // A large sideways tangent on a shallow bend can start the camera backwards.
        const limit = (v: number, delta: number) =>
          Math.sign(delta) * Math.min(Math.abs(delta) * 2 / follow.ms, Math.max(0, Math.sign(delta) * v));
        if (b.maxX - b.minX > width) end.x = limit((here.x - ahead.x) * scale, target.x - pan.current.x);
        if (b.maxY - b.minY > height) end.y = limit((here.y - ahead.y) * scale, target.y - pan.current.y);
      }
      glideTo(target, follow.ms, 'linear', end);
    } else glideTo(target, follow.ms, follow.ease);
  }, [followKey, walking, hexSize, bounds]); // eslint-disable-line react-hooks/exhaustive-deps

  // Playtest notes keep where the camera looks: the ground in the middle of the view, in hex sizes, and the zoom.
  const lookedAt = useWas<{ x: number; y: number; zoom: number }>('camera');
  usePart('camera', () => {
    const mid = screenToBoard({ x: view.current.width / 2, y: view.current.height / 2 }, pan.current);
    const p = unproject(mid, tilt, zoom.current);
    return { x: p.x / hexSize, y: p.y / hexSize, zoom: zoom.current };
  });
  useLayoutEffect(() => {
    if (!lookedAt || overview) return;
    zoom.current = Math.min(boardTheme.zoomMax, Math.max(minimum.current, lookedAt.zoom));
    centerOnPoint(project({ x: lookedAt.x * hexSize, y: lookedAt.y * hexSize }, tilt));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pointAtClient = (clientX: number, clientY: number): TapPoint | null => {
    const box = boxRef.current;
    if (!box) return null;
    const rect = box.getBoundingClientRect();
    const at = screenToBoard({ x: clientX - rect.left, y: clientY - rect.top }, pan.current);
    return { ...unproject(at, tilt, zoom.current), size: hexSize, tilt };
  };
  const hexAtClient = (clientX: number, clientY: number): Hex | null => {
    const at = pointAtClient(clientX, clientY);
    if (!at) return null;
    const h = pixelToHex(at, hexSize);
    return cellAt(board, h) ? h : null;
  };

  const stage = useStage();
  const spot = useRef<typeof stage.hexAt>(null);
  spot.current = (x, y) => {
    const hex = hexAtClient(x, y);
    return hex && { hex, what: describe?.(hex) ?? '' };
  };
  useEffect(() => {
    const mine: typeof stage.hexAt = (x, y) => spot.current!(x, y);
    stage.hexAt = mine;
    return () => {
      if (stage.hexAt === mine) stage.hexAt = null;
    };
  }, [stage]);

  // Wheel scrolling needs a non-passive listener so the page itself does not scroll or zoom.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopGlide();
      const scale = e.deltaMode === 1 ? 20 : 1;
      if (e.ctrlKey || e.metaKey) {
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
  }, [bounds, dungeon]); // eslint-disable-line react-hooks/exhaustive-deps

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
      // A second finger: drop the press rather than guess what it meant. Two fingers pinch.
      tracker.cancel();
      clearHold();
      setDragging(false);
      if (fingers.current.size === 2) {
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
        if (h) handlers.current.onLongPress(h, pointAtClient(result.at.x, result.at.y)!);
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
      const z = Math.min(boardTheme.zoomMax, Math.max(minimum.current, p.zoom * (dist / Math.max(1, p.dist))));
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
      record(`${result.kind === 'tap' ? 'Tapped' : 'Long press on'} hex ${h.q},${h.r}`);
      const at = pointAtClient(result.at.x, result.at.y)!;
      if (result.kind === 'tap') handlers.current.onTap(h, at);
      else handlers.current.onLongPress(h, at);
    }
  };

  const onContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    // Right click on desktop shows details, like a long press on a phone. Touch long presses are handled above.
    if (pointerId.current !== null) return;
    const h = hexAtClient(e.clientX, e.clientY);
    if (h) handlers.current.onLongPress(h, pointAtClient(e.clientX, e.clientY)!);
  };

  // The painter: made once, handed the scene on every render; it draws only when something changed.
  useLayoutEffect(() => {
    if (!backdropRef.current || !heartRef.current || !groundRef.current || !topRef.current) return;
    const p = new BoardPainter(backdropRef.current, heartRef.current, groundRef.current, topRef.current, dungeon ? 64 : 0);
    painter.current = p;
    const box = boxRef.current;
    if (box) p.resize(box.clientWidth, box.clientHeight);
    p.setCamera({ pan: pan.current, zoom: zoom.current, tilt });
    if (revealNow.current) placeReveal(revealAt.current);
    placeOver();
    (window as unknown as { __boardPainter?: BoardPainter }).__boardPainter = p;
    return () => {
      p.dispose();
      painter.current = null;
    };
  }, []);
  const shownHover = hover && !noHover && !dragging && (!selected || !hexEquals(hover, selected)) ? hover : null;
  useLayoutEffect(() => {
    placeOver();
    painter.current?.setScene({ ...scene, board, hexSize, hover: shownHover, selected });
  });
  useLayoutEffect(placeBeacon);

  return (
    <div
      ref={boxRef}
      className={`hexboard${tilted ? ' is-tilted' : ''}${dragging ? ' is-dragging' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPress(e, false)}
      onPointerCancel={(e) => endPress(e, true)}
      onPointerLeave={() => setHover(null)}
      onContextMenu={onContextMenu}
      role="application"
      aria-label="Hex board. Tap a hex to pick it, drag to scroll."
      data-selected={selected ? hexKey(selected) : undefined}
    >
      <canvas ref={backdropRef} className="board-canvas" aria-hidden="true" />
      <canvas ref={heartRef} className="board-canvas board-heart" aria-hidden="true" />
      <canvas ref={groundRef} className="board-canvas" aria-hidden="true" />
      <canvas ref={topRef} className="board-canvas" aria-hidden="true" />
      {over && (
        <div ref={overRef} className="run-over">
          {over(center, hexSize)}
        </div>
      )}
      {beacon && (
        <button
          type="button"
          ref={beaconRef}
          className="run-beacon"
          aria-label={`${beacon.name} is this way. Show it.`}
          // A press on it is not a press on the ground under it.
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={() => (stopGlide(), centerOnPoint(center(beacon.hex)))}
        >
          <span aria-hidden="true">➤</span>
          {beacon.name}
        </button>
      )}
    </div>
  );
}
