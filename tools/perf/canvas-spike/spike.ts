// A throwaway canvas board for docs/proposals/engine.md: the real Mossback (1,736 hexes) drawn the proposed way, to time
// against today's SVG board. Not part of the game. Terrain is rasterized once per zoom level into one image per terrain,
// each frame draws only the hexes on screen, fog is one small soft mask redrawn only when sight changes, and a scroll or a
// pinch is only a change of camera. Drag to scroll, wheel or pinch to zoom; window.spike drives it from tools/perf.
import { sprites } from '../../../src/art/sprites';
import { TERRAIN, type TerrainId } from '../../../src/board/terrain';
import { MOSSBACK_MAP } from '../../../src/corpse/mossback';
import { hexCorners, hexDistance, hexKey, hexToPixel, type Hex } from '../../../src/hex/hex';
import { board as boardTheme, colors, fight as fightTheme } from '../../../src/theme';

const cells = MOSSBACK_MAP.board.cells;
const canvas = document.getElementById('board') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const dpr = window.devicePixelRatio || 1;
const cam = { x: 0, y: 0, zoom: 1 };
const BASE = 27;
let W = 0;
let H = 0;

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
}

// ---- terrain: one image per terrain at the current hex size, made again only when the zoom settles ----
let atlasSize = 0;
const atlas = new Map<TerrainId, HTMLCanvasElement>();
function hexPath(c: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const pts = hexCorners({ x, y }, size);
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.closePath();
}
function buildAtlas(size: number) {
  atlasSize = size;
  const w = Math.ceil((2 * size + 4) * dpr);
  const h = Math.ceil((Math.sqrt(3) * size + 4) * dpr);
  for (const id of Object.keys(TERRAIN) as TerrainId[]) {
    const t = TERRAIN[id];
    const sp = sprites[t.sprite as keyof typeof sprites] as { d: string; fill?: boolean };
    const c = atlas.get(id) ?? document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    const cx = w / dpr / 2;
    const cy = h / dpr / 2;
    hexPath(g, cx, cy, size);
    g.fillStyle = colors[t.wash as keyof typeof colors];
    g.fill();
    g.strokeStyle = colors.ink;
    g.lineWidth = boardTheme.lineWidth;
    g.lineJoin = 'round';
    g.stroke();
    g.save();
    g.translate(cx, cy);
    g.scale(size * 0.55, size * 0.55);
    g.lineWidth = 1.4 / (size * 0.55);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = colors.inkSoft;
    const path = new Path2D(sp.d);
    if (sp.fill) {
      g.fillStyle = colors.inkSoft;
      g.fill(path);
    }
    g.stroke(path);
    g.restore();
    atlas.set(id, c);
  }
}

// ---- fog: one soft mask, a few pixels per hex, blurred, redrawn only when sight changes ----
const FOG_SCALE = 0.25;
const fog = document.createElement('canvas');
let seen = new Set<string>();
const explored = new Set<string>();
function buildFog(eye: Hex, range: number) {
  seen = new Set(cells.filter((c) => hexDistance(c.hex, eye) <= range).map((c) => hexKey(c.hex)));
  for (const k of seen) explored.add(k);
  const b = bounds(BASE);
  fog.width = Math.ceil((b.maxX - b.minX) * FOG_SCALE);
  fog.height = Math.ceil((b.maxY - b.minY) * FOG_SCALE);
  const g = fog.getContext('2d')!;
  g.filter = 'blur(2px)';
  for (const c of cells) {
    const k = hexKey(c.hex);
    if (seen.has(k)) continue;
    const p = hexToPixel(c.hex, BASE);
    hexPath(g, (p.x - b.minX) * FOG_SCALE, (p.y - b.minY) * FOG_SCALE, BASE * FOG_SCALE * 1.08);
    g.globalAlpha = explored.has(k) ? fightTheme.fogOpacity : fightTheme.fogDeepOpacity;
    g.fillStyle = explored.has(k) ? colors.fog : colors.fogDeep;
    g.fill();
  }
}
function bounds(size: number) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of cells) {
    const p = hexToPixel(c.hex, size);
    minX = Math.min(minX, p.x - size); maxX = Math.max(maxX, p.x + size);
    minY = Math.min(minY, p.y - size); maxY = Math.max(maxY, p.y + size);
  }
  return { minX, minY, maxX, maxY };
}

// ---- tokens: a few units that slide ----
const walkable = cells.filter((c) => !TERRAIN[c.terrain].blocksMove);
const units = walkable.filter((_, i) => i % 97 === 0).slice(0, 12).map((c) => ({ from: c.hex, to: c.hex, t0: 0 }));

// ---- the frame: drawn only when something changed or a token is still sliding ----
let drawn = 0;
let dirty = true;
let slidingUntil = 0;
const times: number[] = [];
let lastFrame = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  if (!dirty && now > slidingUntil) {
    lastFrame = 0;
    return;
  }
  dirty = false;
  if (lastFrame) times.push(now - lastFrame);
  lastFrame = now;
  if (times.length > 120) times.shift();
  const size = BASE * cam.zoom;
  const scale = size / atlasSize;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = colors.paperDeep;
  ctx.fillRect(0, 0, W, H);
  const aw = atlas.get('meadow')!.width / dpr;
  const ah = atlas.get('meadow')!.height / dpr;
  drawn = 0;
  for (const c of cells) {
    const p = hexToPixel(c.hex, size);
    const x = p.x - cam.x;
    const y = p.y - cam.y;
    if (x < -size * 2 || y < -size * 2 || x > W + size * 2 || y > H + size * 2) continue;
    ctx.drawImage(atlas.get(c.terrain)!, x - (aw * scale) / 2, y - (ah * scale) / 2, aw * scale, ah * scale);
    drawn++;
  }
  const b = bounds(BASE);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(fog, b.minX * cam.zoom - cam.x, b.minY * cam.zoom - cam.y, (b.maxX - b.minX) * cam.zoom, (b.maxY - b.minY) * cam.zoom);
  for (const u of units) {
    const k = Math.min(1, (now - u.t0) / 150);
    const a = hexToPixel(u.from, size);
    const z = hexToPixel(u.to, size);
    ctx.beginPath();
    ctx.arc(a.x + (z.x - a.x) * k - cam.x, a.y + (z.y - a.y) * k - cam.y, size * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = colors.panel;
    ctx.fill();
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// ---- input: drag to scroll, pinch or wheel to zoom (the atlas is made again once the zoom settles) ----
const pointers = new Map<number, { x: number; y: number }>();
let settleTimer = 0;
const settleSoon = () => {
  window.clearTimeout(settleTimer);
  settleTimer = window.setTimeout(() => (buildAtlas(BASE * cam.zoom), (dirty = true)), 150);
};
function zoomAt(z: number, sx: number, sy: number) {
  z = Math.max(0.5, Math.min(2.5, z));
  const bx = (cam.x + sx) / cam.zoom;
  const by = (cam.y + sy) / cam.zoom;
  cam.zoom = z;
  cam.x = bx * z - sx;
  cam.y = by * z - sy;
  dirty = true;
  settleSoon();
}
canvas.addEventListener('pointerdown', (e) => (canvas.setPointerCapture(e.pointerId), pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })));
canvas.addEventListener('pointerup', (e) => pointers.delete(e.pointerId));
canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
canvas.addEventListener('pointermove', (e) => {
  const old = pointers.get(e.pointerId);
  if (!old) return;
  const others = [...pointers.entries()].filter(([id]) => id !== e.pointerId).map(([, v]) => v);
  if (others.length === 1) {
    const o = others[0];
    const before = Math.hypot(old.x - o.x, old.y - o.y);
    const after = Math.hypot(e.clientX - o.x, e.clientY - o.y);
    if (before > 0) zoomAt(cam.zoom * (after / before), (e.clientX + o.x) / 2, (e.clientY + o.y) / 2);
  } else {
    cam.x -= e.clientX - old.x;
    cam.y -= e.clientY - old.y;
    dirty = true;
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomAt(cam.zoom * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
  else ((cam.x += e.deltaX), (cam.y += e.deltaY), (dirty = true));
}, { passive: false });

// ---- a readout and two buttons, so it can be judged on a phone ----
const hud = document.createElement('div');
hud.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;display:flex;gap:8px;align-items:center;font:13px system-ui;color:#2b2620;pointer-events:none';
const label = document.createElement('span');
label.style.cssText = 'flex:1;background:#f6f0e2;border:1px solid #2b2620;border-radius:8px;padding:6px 8px';
const button = (text: string, run: () => void) => {
  const b = document.createElement('button');
  b.textContent = text;
  b.style.cssText = 'pointer-events:auto;font:14px system-ui;padding:10px 12px;border-radius:999px;border:1px solid #2b2620;background:#f6f0e2';
  b.onclick = run;
  return b;
};
let rolling = 0;
hud.append(label, button('Turn', () => spike.turn()), button('Roll', () => {
  // Scrolls down and back up for four seconds, to feel and time a long scroll.
  const t0 = performance.now();
  cancelAnimationFrame(rolling);
  const go = (now: number) => {
    const k = (now - t0) / 4000;
    if (k > 1) return;
    spike.pan(0, Math.cos(k * Math.PI * 2) * 6);
    rolling = requestAnimationFrame(go);
  };
  rolling = requestAnimationFrame(go);
}));
document.body.append(hud);
window.setInterval(() => {
  const s = [...times].sort((a, b) => a - b);
  const at = (q: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(1) : '-');
  label.textContent = `Canvas board, ${cells.length} hexes, ${drawn} on screen. Frame ms while moving: typical ${at(0.5)}, slow ${at(0.95)}`;
}, 500);

resize();
buildAtlas(BASE);
const heart = cells.find((c) => c.terrain === 'heartFloor')!.hex;
buildFog(heart, 5);
const hp = hexToPixel(heart, BASE);
cam.x = hp.x - W / 2;
cam.y = hp.y - H / 2;
requestAnimationFrame(frame);
window.addEventListener('resize', () => (resize(), (dirty = true)));

// Hooks for tools/perf/time-board.cjs: a turn moves every token one hex and lifts the fog around the first.
const spike = {
  pan(dx: number, dy: number) { cam.x += dx; cam.y += dy; dirty = true; },
  zoom(z: number) { zoomAt(z, W / 2, H / 2); },
  settle() { window.clearTimeout(settleTimer); buildAtlas(BASE * cam.zoom); dirty = true; },
  turn() {
    const now = performance.now();
    for (const u of units) {
      const next = walkable.find((c) => hexDistance(c.hex, u.to) === 1);
      if (next) Object.assign(u, { from: u.to, to: next.hex, t0: now });
    }
    buildFog(units[0].to, 5);
    slidingUntil = now + 200;
    dirty = true;
  },
  drawn: () => drawn,
};
(window as unknown as { spike: typeof spike }).spike = spike;
