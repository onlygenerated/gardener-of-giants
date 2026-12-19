# Engine step 5: color inside the Mossback
Status: accepted

Folded into [Engine step 5: art and color inside the Mossback](../mvp-prd.md#engine-step-5-art-and-color-inside-the-mossback). Approval covers art and color only.

[Engine plan](../mvp-prd.md#engine-a-faster-board) · [Original visual proposal and camera study](https://github.com/onlygenerated/gardener-of-giants/pull/23)

## Accepted direction

Keep the current overhead camera, flat-top hexes, zoom range and controls. Borrow the art direction from PR #23 for the Mossback. Let the player tell roughly where the squad is by the color of the ground, even with the place name covered.

[Compare the same board at three depths](https://github.com/onlygenerated/gardener-of-giants/blob/fd6bfd94b348aaa08745e9ade798fab6c90f9918/docs/proposals/visual-style/color-journey.png) · [Creature silhouettes and markings](https://github.com/onlygenerated/gardener-of-giants/blob/fd6bfd94b348aaa08745e9ade798fab6c90f9918/docs/proposals/visual-style/creature-sheet.png)

## What changes as you walk

Use the leader's current chamber zone. Both the hand-drawn Mossback and the Lab have these zones. The whole board takes one palette at a time, so an unseen chamber never gives itself away by color.

| Zone | Open ground | Growth and landmarks |
|---|---|---|
| Belly | Faded straw and warm stone | Moss, fern and amber. A rib looks like a ridge under moss. |
| Flank | Sage and pale limestone | Deeper greens, golden sap and the first touches of jade. |
| Ribs and Hump | Cool grey-green | Turquoise shadows against ivory bone. The lookout shares this palette so a side trip never looks like the heart. |
| Heart | Pale jade | Saturated turquoise leaves, magenta veins and gold details. Keep the existing heart pulse. |

Change palette when a move into another zone finishes. Walking back restores the shallower colors. Reloading uses the saved chamber. Use Belly at the entrance and as a fallback. No new save fields. Leave color changes across runs, camera tilt, new idle animations and menu layout for separate decisions.

## What stays readable

Use broad vector shapes with soft edges. Keep open ground quiet. Put stepped markings on rocks, fallen logs, plants and creature masks. At the smallest zoom the boar's tusks, lynx's ears and moth's wings should still separate them. Keep the heroes' adult proportions and distinct weapon shapes. Drop interior detail before shrinking a silhouette.

Keep team markers, health bars, target outlines, damage numbers, wind-up hatching and fog independent of the terrain palette. Check a magenta heart tile with a danger mark on it. A player should still be able to count the threatened hexes without relying on red.

## Implementation checks

- Start with the same Fern hollow encounter in the Belly and Heart palettes. Compare phone-sized captures at normal and minimum zoom before extending the art to the other zones.
- Bake terrain colors into the existing canvas atlas. Cache creature images by pose and settled zoom. Dragging, replay ticks and idle frames should reuse images. Keep pinch stretching and reduced motion working.
- Test zone selection, backtracking and reload on both map types. Walk from Belly to Flank, return, then reload. Check that the palette matches the place name and the same taps still reach the same hexes.
- Check a fight on a phone and desktop. Identify the leader, enemies, walkable route, target and incoming attack before acting. Replay the turn and verify fog, damage and health bars. Compare against step 4 with the same save and zoom.
