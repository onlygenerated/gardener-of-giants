# Visual style and camera

Status: draft

Phil's picks for the look of the game (Dec 17, 2026), with concept images and more decisions added Dec 18. Nothing here is built into the game yet. A test page, not part of the game, compares the two camera views on one Mossback room (see "Test page" below).

## Style

- Refined vector art: clean shapes, soft edges, no hard ink outlines around everything. Atmospheric and soft, with light fog and gentle depth.
- A muted paperback palette by default: bone, moss, fern, amber and stone, like the cover of an old field guide.

## Color grows with the run

- The palette grows wilder and more saturated the deeper you go in a run, until it looks like a Technicolor jungle drawn by ancient Maya artists: jade, turquoise, magenta, gold.
- Progress across runs pushes it further, so a seasoned player starts a little more vivid than a new one.
- Color is the one thing that changes with depth. Shapes and layout stay readable at every step.
- Readability rule for the wild end: glyph patterns go on rocks, logs, plants and creatures. Most open hexes stay plainer, so characters stand out against them.

## Camera

- **Try first:** a three-quarter view. The ground is tilted away from you, walls and growth stand up with visible front faces, and creatures and heroes stand upright.
- **Fallback:** straight down, as the game draws it today.
- **Pinch to zoom**, as in Unfolding, plus the mouse wheel on desktop. Zooming out lets the player see the whole body of a giant, which is how you spot the shape of an old one like the Mossback.

## Hexes

- Hexes are flat-top on every screen (overland, Mossback, fights), so a hero walks straight up and down a column. Today the game draws pointy-top hexes, so this changes every board.

## Creatures

- Mask-like, stylized faces.
- Maya-style glyph markings on their bodies.
- Heroes use grown-up proportions, as in the board images below, not chibi or big-headed.

## Motion

- Gentle idle motion everywhere: breathing creatures, swaying moss and ferns, drifting spores and fog.
- Attacks are short and snappy, so they read against the slow idle.

## Buttons and menus

- Quiet and minimal, so the map stays the picture.
- Small glyph accents on corners of panels and buttons.
- On a phone held upright: top bars (health, time of day), the map, then the message panel and a row of round buttons at the bottom.
- On a desktop or any screen wider than tall, the map stays the same and the bars, message panel and round buttons move to side columns. The mouse wheel zooms.

## Giants and corpse age

How clearly the ground reads as a body depends on how long the giant has been dead.

- **Old corpses** (the Mossback): mostly ordinary land with hints. A rib shows as a ridge under moss, the outline of the body is soft and only reads when you zoom out.
- **Recent corpses:** body parts are plain to see: bone, flesh and the outline of the limbs.
- Roughly, on a scale where 1 is "land with hints" and 2 is "clearly a body", the Mossback is near 1 and newer corpses are closer to 2.

## Test page

`src/look/camera.html` (dev: `npm run dev`, then open `/src/look/camera.html`). It draws the hand-made Mossback in both views side by side, starting on the lynx run, with:

- a flat-top or pointy-top switch for the hexes, in both views,
- pinch or mouse wheel to zoom and drag to pan, with the two views linked or apart,
- a game screen mode that shows one view with mock bars, message panel and round buttons, laid out for a tall screen or, when the window is wider than tall, with side columns,
- a run depth slider that moves the palette from muted to wild,
- an old or recent switch for corpse age.

The body outline on that page is a test-only trick: every hex more than two steps from walkable ground is drawn as forest outside the giant, so the body shape shows when zoomed out. The flat-top Mossback there is also a trick: each flat hex takes the ground of the pointy hex under it, so some walls look ragged. A real flat-top Mossback would be redrawn.

## References

Concept images made with ChatGPT (Dec 18). They are targets for look and layout, not art to ship.

**Board, muted start of a run.** Target layout and style for the game screen: flat-top hexes, grown-up heroes, props on the hexes, top bars and bottom buttons.

![Board, muted](visual-style/board-flat-top-muted.png)

**Board, deep in a run.** The same screen at the Technicolor end. Target layout and style for the game screen.

![Board, deep Technicolor](visual-style/board-deep-technicolor.png)

**Color journey.** How one board shifts from muted paperback to Maya-mural Technicolor as a run goes deeper. Note that the open hexes stay plain while rocks, logs and plants take the glyphs.

![Color journey](visual-style/color-journey.png)

**Creature sheet.** Target look for the boar, lynx, vine snake, beetle and moth: mask faces, bold glyph markings, flat color.

![Creature sheet](visual-style/creature-sheet.png)

**UI kit.** Target for the round buttons (bag, journal, map, wait, attack), the health bar and the message panel, with stepped glyph corners.

![UI kit](visual-style/ui-kit.png)

**Zoomed-out Mossback.** Mood reference for pinch-zoom on an old giant: the body reads only as the shape of the land. Painted, not to be copied line for line.

![Zoomed-out Mossback](visual-style/mossback-zoomed-out.png)

## Open questions

- Does the three-quarter view keep every hex easy to tap on a phone, or do tall walls hide the hex behind them?
- How far should zoom go out in play: the whole giant, or a zone at a time?
- How fast does color move with depth, and how much does progress across runs add?
