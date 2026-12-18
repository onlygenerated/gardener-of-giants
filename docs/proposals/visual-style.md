# Visual style and camera

Status: draft

Phil's picks for the look of the game (Dec 17, 2026). Nothing here is built into the game yet. A test page, not part of the game, compares the two camera views on one Mossback room (see "Test page" below).

## Style

- Refined vector art: clean shapes, soft edges, no hard ink outlines around everything. Atmospheric and soft, with light fog and gentle depth.
- A muted paperback palette by default: bone, moss, fern, amber and stone, like the cover of an old field guide.

## Color grows with the run

- The palette grows wilder and more saturated the deeper you go in a run, until it looks like a Technicolor jungle drawn by ancient Maya artists: jade, turquoise, magenta, gold.
- Progress across runs pushes it further, so a seasoned player starts a little more vivid than a new one.
- Color is the one thing that changes with depth. Shapes and layout stay readable at every step.

## Camera

- **Try first:** a three-quarter view. The ground is tilted away from you, walls and growth stand up with visible front faces, and creatures and heroes stand upright.
- **Fallback:** straight down, as the game draws it today.
- **Pinch to zoom**, as in Unfolding, plus the mouse wheel on desktop. Zooming out lets the player see the whole body of a giant, which is how you spot the shape of an old one like the Mossback.

## Creatures

- Mask-like, stylized faces.
- Maya-style glyph markings on their bodies.

## Motion

- Gentle idle motion everywhere: breathing creatures, swaying moss and ferns, drifting spores and fog.
- Attacks are short and snappy, so they read against the slow idle.

## Buttons and menus

- Quiet and minimal, so the map stays the picture.
- Small glyph accents on corners of panels and buttons.

## Giants and corpse age

How clearly the ground reads as a body depends on how long the giant has been dead.

- **Old corpses** (the Mossback): mostly ordinary land with hints. A rib shows as a ridge under moss, the outline of the body is soft and only reads when you zoom out.
- **Recent corpses:** body parts are plain to see: bone, flesh and the outline of the limbs.
- Roughly, on a scale where 1 is "land with hints" and 2 is "clearly a body", the Mossback is near 1 and newer corpses are closer to 2.

## Test page

`src/look/camera.html` (dev: `npm run dev`, then open `/src/look/camera.html`). It draws the hand-made Mossback in both views side by side, starting on the lynx run, with:

- pinch to zoom and drag to pan, with the two views linked or apart,
- a run depth slider that moves the palette from muted to wild,
- an old or recent switch for corpse age.

The body outline on that page is a test-only trick: every hex more than two steps from walkable ground is drawn as forest outside the giant, so the body shape shows when zoomed out.

## Open questions

- Does the three-quarter view keep every hex easy to tap on a phone, or do tall walls hide the hex behind them?
- How far should zoom go out in play: the whole giant, or a zone at a time?
- How fast does color move with depth, and how much does progress across runs add?
