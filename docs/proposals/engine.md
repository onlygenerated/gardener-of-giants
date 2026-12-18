# Engine: a faster board

Status: accepted (Dec 18, 2026)

Folded into [mvp-prd.md](../mvp-prd.md), section "Engine: a faster board". Phil tried the canvas spike on his phone on Dec 18 and found it smooth, so the drawing choice is a plain canvas (Canvas 2D). PixiJS is dropped unless a later phone test stutters.

Asked Dec 18 by Phil: now that the scale and mechanics are known, how would the engine be built again? The Mossback heart hollow feels slow on a phone, and Unfolding feels quick. This is the plan and the measurements behind it; the design doc holds the decision.

**Short answer:** keep the rules, the map generator and the tests. Replace how the board is drawn (SVG shapes driven by React become one canvas drawn by a small render loop) and how the board is stored (string keys and copied boards become flat numbered arrays changed in place). Do it in steps that each leave the game playable.

## What was measured

The heart hollow on the flat-top Mossback (PR 24, 31x56, 1,736 hexes), squad of Hunter and Brewer inside, the orchid and its roots awake and pollen drifting (6 hexes of drifted ground). Chromium at phone size (390x844, 3x pixels, touch). "Slowed" is the CPU run 4 times slower, the usual stand-in for a mid-range phone. Medians of 5 runs slowed, 3 at full speed.

Main thread time is JavaScript plus style and layout work, which is what a phone feels as stutter. A frame should take 17 ms (60 a second); 33 ms is 30 a second.

| Action, slowed CPU | Main thread busy | Longest stall | Typical / slow frame | Frames over 33 ms |
|---|---|---|---|---|
| Standing still, 2 s | 979 ms (half the time) | 0 | 17 / 33 ms | 1 of 101 |
| One step (leader moves, others play) | 1,251 ms | 166 ms | 33 / 200 ms | 8 of 23 |
| Wait | 886 ms | 207 ms | 17 / 183 ms | 4 of 33 |
| Drag the board 300 px | 4,229 of 4,494 ms | 77 ms | 33 / 50 ms | 34 of 140 |
| Pinch, 1 s (see note) | 3,413 of 3,410 ms | 69 ms | 50 / 67 ms | 58 of 72 |
| Hex size change (a settled zoom) | 515 ms | 254 ms | | |

At full speed everything holds 60 frames a second except a step (one 33 ms frame) and a hex size change (one 56 ms stall). So a fast laptop hides it and a phone does not.

The game has no zoom yet. "Pinch" scales today's board layer every frame for a second, which is what a pinch on the SVG board would cost: Chromium lays out about 7,000 SVG nodes each frame (455 ms of layout), giving 20 frames a second slowed. "Hex size change" is the phone size to the desktop size, which redraws all 5,211 changed SVG attributes at once.

### Where a step's time goes

A profile of one step at full speed (about 150 ms of JavaScript):

- 85 ms React rendering the corpse screen. Of that, 37 ms is sight worked out again from scratch, 12 ms the fog layer, 10 ms the hex layer.
- 24 ms the camera follow loop.
- 22 ms planning the companions' turns, 17 ms playing the turns (the rules themselves).
- 15 ms building a new board for the turn.

### The suspected causes, checked

1. **A new board every turn: confirmed, and worse than thought.** `dungeonBoard()` in `src/corpse/dungeon.ts` copies all 1,736 cells into a new board whenever the ground has changed (drifted pollen, cut vines). That breaks the `cellLayer` memo in `src/ui/HexBoard.tsx`, so React builds 3,472 hex elements again. React then finds them unchanged, so only 9 SVG nodes actually change: the cost is JavaScript, not drawing. The bigger cost is hidden: the sight cache in `src/fight/sight.ts` is keyed by the board object, so a new board throws every sight line away and they are all traced again. `corpseBoard()` does the same once the orchid falls (one full copy per settled pollen hex).
2. **Fog rebuilt every replay frame: partly.** The fog is one polygon per hidden hex, about 1,400. During a shown turn the whole corpse screen renders every 55 ms, and the fog's polygon text is worked out again for every hidden hex. React then leaves the DOM alone, so it is wasted JavaScript (12 ms a step), not repainting.
3. **Sight ray-stepped per hero: confirmed.** Each line is walked in steps of a twentieth of a hex, turning each point into a hex and a text key. Cheap once cached; expensive because of cause 1.
4. **Not suspected: the camera follow loop.** `HexBoard` looks up the leader's token and reads its computed style every frame, forever, even when nothing moves. That alone keeps a slowed CPU half busy standing still, and it forces style work during a drag.
5. **Not suspected: SVG scales badly for zoom.** Any zoom on the SVG board means laying out or redrawing thousands of nodes.

### A canvas board of the same map

To check the direction, `tools/perf/canvas-spike/` draws the real Mossback the proposed way (not in the game): terrain rasterized once per zoom level, only on-screen hexes drawn (about 250 of 1,736), one soft fog mask, drag and pinch as camera moves, drawing only when something changed. Same actions, slowed CPU:

| Action, slowed CPU | SVG board today: JavaScript + style + layout | Canvas spike |
|---|---|---|
| Standing still, 2 s | 287 ms | 10 ms |
| Drag | 690 ms over 140 frames (4.9 ms a frame) | 137 ms over 66 frames (2.1 ms a frame) |
| Pinch | 673 ms over 72 frames (9.3 ms a frame) | 128 ms over 63 frames (2.0 ms a frame) |
| A step's drawing (hex layer, fog, tokens) | about 33 ms at full speed, so about 130 ms slowed | under 1 ms |

Caveat: this container has no graphics chip, so Chromium paints canvas pixels in software. At 3x pixels that painting dominates (the spike shows 130 ms frames slowed, but a steady 17 ms at 1x pixels with the same code). On a phone the canvas is painted by the graphics chip, so these frame times say nothing about a phone. The JavaScript numbers above are fair. **The deciding test was Phil's phone**: on Dec 18 he found the spike smooth.

## Unfolding, for comparison

Unfolding (`games/unfolding/src/ui/render.ts` in game-experiments) uses a plain canvas 2D context, no library:

- Its floor is flat number lists (`tiles: number[]`, `explored: number[]`, `visible: Set<number>`, index `y * w + x`).
- Each frame draws only the tiles in view, and actors slide in the draw loop (`STEP_MS` 120).
- Light and fog are one canvas of one pixel per tile, scaled up with smoothing, which is why its fog looks soft.
- Sprites are drawn once into small canvases and copied.
- The DOM only holds the HUD.

That is close to this plan. Its boards are smaller than the Mossback, and it is square, not hex, but the same pieces apply.

## The plan

### Drawing: one canvas, a render loop, React for the HUD only

- **One `<canvas>` for the board**, sized to the screen at the device's pixel ratio. React keeps everything around it: top line, dock, cards, bag, log (`MapShell` stays).
- **Canvas 2D (decided Dec 18 after the phone test).** Canvas 2D needs no new dependency, is what Unfolding uses, and the spike's JavaScript per frame is about 2 ms slowed. PixiJS (WebGL, v8.23 today) is dropped unless a later phone test stutters filling the screen, or the art comes to need many layers, glows or a full-screen color filter. Keep the board behind a small `BoardRenderer` interface (draw a frame, hex under a point, camera) so swapping is one module.
- **Draw only what is on screen.** The camera knows which hexes are in view; the frame loops over those (about 250 at phone size).
- **Terrain rasterized, art stays vector.** Each terrain's hex (fill, ink outline, glyph) is drawn from its vector path once per zoom level into a small image, then copied per hex. While a pinch is under way the images are stretched; when it settles they are made again at the new size, so the look picked in the visual style proposal (PR 23) is kept. Creatures and props the same way, per pose.
- **Big tiles for terrain**, if the phone test shows per-hex copying is too slow: the terrain painted once into tiles of 512 px that slide when scrolling. The spike suggests per-hex copying is enough; tiles are the fallback.
- **Draw on demand.** No frame is drawn unless the camera moved, something slides or a mark animates. Standing still costs nothing.
- **Camera in the render loop.** Follow the leader's drawn position from the same numbers that draw it, never by reading the DOM. Pinch, wheel and drag only change the camera.
- **Tap hit testing** stays `pixelToHex` on the camera's numbers, as today.

### Fog: one soft mask

- A small canvas with a few pixels per hex, hidden hexes painted, blurred, scaled up over the board. Seen-before and never-seen keep their two strengths.
- Made again only when what the squad sees changes, not each frame. During a shown turn it updates at each step of the replay, not each tick.
- Looks more like real fog: soft edges instead of hard hex outlines.

### The color journey

- The muted-to-Technicolor shift (visual style proposal) is baked into the terrain images when they are made: the palette for the current depth is picked, the images drawn with it. Changing depth makes them again once. It costs nothing per frame and works on every browser.
- With PixiJS it could instead be one color matrix filter over the scene, which allows sliding it live. Not needed for a shift that follows run depth.

### Game state: flat arrays, changed in place

- **Hex numbers.** Each board gives every hex a number (row by row, as `rectangleHexes` lists them). Terrain is a `Uint8Array` by hex number; units, explored and seen are numbers or bit sets, not text keys.
- **Neighbors worked out once:** an `Int32Array` of six per hex (-1 off the board). Pathing, sight and wake checks use it.
- **One board, changed in place.** A cut vine or drifted pollen writes one array entry and bumps the board's version. Nothing copies 1,736 cells.
- **Sight cached by version,** not by object, and dropped only when terrain that blocks sight changes. Sight lines can also be traced once per pair on the grid as exact hex lines, without the twentieth-of-a-hex stepping.
- **Saves stay as they are.** The save keeps its current JSON shape; flat arrays are built when loading.
- **Rules keep their API at first.** `cellAt`, `terrainAt`, `neighbors`, `hexKey` stay as thin wrappers over the arrays so the 443 tests run unchanged, then move to numbers file by file.

### Animation: the replay in the draw loop

- A shown turn today is React state set every 55 ms, rendering the whole corpse screen each time. Instead the replay frames go to the renderer, which slides tokens, flashes hits and draws shots itself, and tells React once when the turn has finished (for the log and the dock).

## What stays

- Rules and turns: `src/fight/` (rules, resolve, ai, plan, turns, autoplay, sight's logic), `src/corpse/` (dungeon, corpse, Mossback map), `src/gen/`, `src/camp/`, `src/story/`, `src/log/`, `src/save/`, `src/lab/`.
- All 443 tests. They are logic tests with no browser, so a new renderer does not touch them.
- The HUD: `MapShell`, round buttons, cards, bag, log.
- Hex math (`src/hex/hex.ts`), input press tracking (`src/input/`).

What goes: `src/ui/HexBoard.tsx`, `src/ui/FightOverlay.tsx`, and the board drawing parts of `CorpseScreen`, `OverworldScreen` and `FightScreen`.

## Order to move over

Each step is one PR and leaves the game playable.

1. **Board state.** Flat arrays, hex numbers, neighbors, in-place changes with a version, sight cached by version. Same API, so tests pass unchanged. This alone should remove most of a step's cost (the new-board and sight work). Also stop the camera loop reading the DOM. Time the heart hollow again with `tools/perf`.
2. **Canvas board for the Mossback, behind a switch** (like the battle-mode toggle once was): terrain, fog mask, tokens, camera with drag, pinch and wheel zoom, taps. Overlays still missing are drawn by the old SVG on top, kept small.
3. **Overlays onto the canvas:** target marks, paths, wind-up marks, ghosts, shot lines, flashes, the replay in the draw loop.
4. **Overland and the test arena onto the same renderer.** Remove the switch and the SVG board.
5. **Art and color journey** once the visual style proposal is accepted: creature images per pose, depth palette baked into the images.

## Risks

- **Phone painting.** Phil's phone ran the spike smoothly (Dec 18). A slower phone or richer art may not; PixiJS is the fallback.
- **Accessibility.** SVG hexes were in the page; a canvas is one picture. Keep a short text description of what is under the selected hex (the hint already does this) and keyboard keys for the dock.
- **iPhone canvas limits.** Safari caps canvas memory. Use small images per terrain or 512 px tiles, never one canvas of the whole map at 3x.
- **Two boards during the move.** Steps 2 and 3 carry both renderers for a while. Keep the switch short-lived.
- **Crisp ink at any zoom.** Stretched images blur during a pinch; they are made again when it settles. Thin lines need checking at 2x and 3x screens.
- **Test helpers that read the DOM.** Headless checks that look for SVG polygons or `data-lead` need the renderer to expose positions instead.

## Measuring again

`tools/perf/` holds the measurement, so each step can be timed against these numbers:

- `heart-save.ts` writes the heart hollow save (`npx vite-node tools/perf/heart-save.ts > /tmp/heart-save.json`).
- `time-board.cjs` times standing still, a step, a wait, a drag, a pinch and a hex size change, against a built game served by `vite preview` (`node tools/perf/time-board.cjs /tmp/heart-save.json 4 5`). With `SPIKE=1` it times the canvas spike instead.
- `canvas-spike/` is the throwaway canvas board (`npx vite --config tools/perf/canvas-spike/vite.config.ts`).

They use the Playwright installed in the build container and are not part of `npm test`.
