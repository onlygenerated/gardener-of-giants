// Times a turn, a scroll and a zoom on the Mossback heart hollow in a phone-sized Chromium, for docs/proposals/engine.md.
// Needs a built game served (npm run build && npx vite preview --port 4173) and a save from heart-save.ts:
//   npx vite-node tools/perf/heart-save.ts > /tmp/heart-save.json
//   node tools/perf/time-board.cjs /tmp/heart-save.json [cpuSlowdown=4] [runs=3]   (DPR=1 for 1x pixels, default 3)
// Uses the Playwright that is installed globally in the build container; it is not a project dependency.
const { chromium } = require('playwright');
const fs = require('fs');

const save = fs.readFileSync(process.argv[2] || '/tmp/heart-save.json', 'utf8');
const slow = Number(process.argv[3] || 4);
const runs = Number(process.argv[4] || 3);
const URL = process.env.URL || 'http://localhost:4173/';
// SPIKE=1 times tools/perf/canvas-spike instead (served at URL), the same actions driven through window.spike.
const SPIKE = !!process.env.SPIKE;

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const pct = (xs, p) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];

async function setup(b) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DPR || 3), hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await p.goto(URL);
  if (!SPIKE) {
    await p.evaluate((s) => localStorage.setItem('gardener-of-giants-claude/save', s), save);
    await p.reload();
    await p.waitForSelector('.hexboard');
    await p.waitForSelector('button[aria-label^="Wait"]');
  }
  await p.waitForTimeout(800);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  // Frame clock and long tasks, read back per measurement.
  await p.evaluate(() => {
    const w = window;
    w.__frames = [];
    w.__long = [];
    w.__muts = 0;
    let last = performance.now();
    const tick = (t) => {
      w.__frames.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__long.push(e.duration))).observe({ type: 'longtask', buffered: false });
    // On the canvas board this counts only the SVG marks left over the canvas.
    const svg = document.querySelector('.hexboard > svg');
    if (svg) new MutationObserver((ms) => (w.__muts += ms.length)).observe(svg, { subtree: true, childList: true, attributes: true });
  });
  return { p, cdp };
}

async function metrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

async function measure(p, cdp, act) {
  await p.evaluate(() => ((window.__frames = []), (window.__long = []), (window.__muts = 0)));
  const m0 = await metrics(cdp);
  const t0 = Date.now();
  await act();
  const wall = Date.now() - t0;
  const m1 = await metrics(cdp);
  const { frames, long, muts, nodes } = await p.evaluate(() => ({ frames: window.__frames.slice(1), long: window.__long, muts: window.__muts, nodes: window.spike ? window.spike.drawn() : document.querySelectorAll('.hexboard > svg *').length }));
  const d = (k) => Math.round((m1[k] - m0[k]) * 1000);
  return {
    wallMs: wall,
    scriptMs: d('ScriptDuration'),
    styleMs: d('RecalcStyleDuration'),
    layoutMs: d('LayoutDuration'),
    taskMs: d('TaskDuration'),
    frames: frames.length,
    p50Frame: Math.round(pct(frames, 0.5)),
    p95Frame: Math.round(pct(frames, 0.95)),
    worstFrame: Math.round(Math.max(0, ...frames)),
    janky: frames.filter((f) => f > 34).length,
    longTasks: long.length,
    longestTask: Math.round(Math.max(0, ...long)),
    svgMutations: muts,
    svgNodes: nodes,
  };
}

// A turn: the leader takes one step (a tap on the hex up and to the right of its token), then everyone else's turns
// play out until the buttons are live again. With `wait`, the Wait button instead of a step.
async function turn(p, wait = false) {
  if (SPIKE) {
    await p.evaluate(() => window.spike.turn());
    return p.waitForTimeout(550);
  }
  const ready = () => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') || '').startsWith('Wait'));
    return !!b && !b.getAttribute('aria-disabled') && !b.classList.contains('is-busy');
  };
  if (wait) await p.getByRole('button', { name: /^Wait/ }).click();
  else {
    // The camera keeps the leader in the middle of the board, on the SVG board and the canvas board alike.
    const box = await p.locator('.hexboard').boundingBox();
    await p.mouse.click(box.x + box.width / 2 + 40, box.y + box.height / 2 - 23);
  }
  // Ready again, and still ready a moment later (not the gap between two shown turns).
  for (;;) {
    await p.waitForFunction(ready, null, { timeout: 60000, polling: 50 });
    await p.waitForTimeout(400);
    if (await p.evaluate(ready)) return;
  }
}

// A scroll: one finger drags 300 px up the board over about a second.
async function scroll(p, cdp) {
  if (SPIKE) {
    for (let i = 1; i <= 60; i++) {
      await p.evaluate(() => window.spike.pan(0, 5));
      await p.waitForTimeout(16);
    }
    return p.waitForTimeout(200);
  }
  const x = 195, y0 = 600;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 60; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 - i * 5 }] });
    await p.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(200);
}

// A zoom. On the canvas board (engine step 2) a real two-finger pinch. The SVG board has no zoom, so there "pinch"
// scales the whole SVG layer every frame for a second, which is what a pinch on it would cost.
async function pinch(p) {
  if (SPIKE) {
    await p.evaluate(async () => {
      for (let i = 0; i <= 60; i++) {
        window.spike.zoom(1 + 0.6 * Math.sin((i / 60) * Math.PI));
        await new Promise((r) => requestAnimationFrame(r));
      }
      window.spike.settle();
    });
    return p.waitForTimeout(200);
  }
  if (await p.locator('.hexboard.is-canvas').count()) {
    // The canvas board zooms for real: two fingers spread and close again over about a second.
    const cdp = await p.context().newCDPSession(p);
    const at = (i) => {
      const d = 40 + 60 * Math.sin((i / 60) * Math.PI);
      return [{ x: 195 - d, y: 422 - d, id: 1 }, { x: 195 + d, y: 422 + d, id: 2 }];
    };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= 60; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
      await p.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return p.waitForTimeout(200);
  }
  await p.evaluate(async () => {
    const g = document.querySelector('.hexboard > svg > g');
    const base = g.getAttribute('transform') || '';
    for (let i = 0; i <= 60; i++) {
      const s = 1 + 0.6 * Math.sin((i / 60) * Math.PI);
      g.setAttribute('transform', `${base} translate(195 422) scale(${s}) translate(-195 -422)`);
      await new Promise((r) => requestAnimationFrame(r));
    }
    g.setAttribute('transform', base);
  });
  await p.waitForTimeout(200);
}

(async () => {
  const b = await chromium.launch();
  const out = { cpuSlowdown: slow, idle: [], step: [], wait: [], scroll: [], pinch: [], resize: [] };
  for (let r = 0; r < runs; r++) {
    const { p, cdp } = await setup(b);
    // Idle: two seconds with nothing happening, for what the board costs just standing there.
    out.idle.push(await measure(p, cdp, () => p.waitForTimeout(2000)));
    out.scroll.push(await measure(p, cdp, () => scroll(p, cdp)));
    out.pinch.push(await measure(p, cdp, () => pinch(p)));
    out.step.push(await measure(p, cdp, () => turn(p)));
    out.wait.push(await measure(p, cdp, () => turn(p, true)));
    // "resize": a hex size change, the phone size to the desktop one, as a settled zoom would redraw every hex at the new size.
    out.resize.push(await measure(p, cdp, async () => {
      if (SPIKE) await p.evaluate(() => (window.spike.zoom(32 / 27), window.spike.settle()));
      else await p.setViewportSize({ width: 1280, height: 844 });
      await p.waitForTimeout(600);
    }));
    await p.context().close();
  }
  const sum = {};
  for (const k of ['idle', 'step', 'wait', 'scroll', 'pinch', 'resize']) {
    sum[k] = Object.fromEntries(Object.keys(out[k][0]).map((f) => [f, median(out[k].map((x) => x[f]))]));
  }
  console.log(JSON.stringify({ cpuSlowdown: slow, runs, median: sum }, null, 1));
  await b.close();
})();
