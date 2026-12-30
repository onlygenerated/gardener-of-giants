# Build status

**The page opens the new game** (job approved by Phil on Dec 26, 2026): [The game](mvp-prd.md#the-game) in the design doc, with its rules in the [economy plan](proposals/economy.md), saved by itself. The old campaign, which most of this page is about, is played from the Lab and keeps its own save.

| The game | State |
|---|---|
| Opens on the page, new game, game over when nobody is left | Built |
| Saves by itself and comes back after a reload, inside places too | Built. `src/save/game.ts` |
| Story cards: a new camp, the first giant | Built. `src/econ/story.ts` |
| [The giant reveal](mvp-prd.md#the-giant-reveal): the squad talks, then the view zooms out to the whole giant | Built. `src/ui/GiantReveal.tsx`, `?reveal` shows all six |
| [Telling what happened](mvp-prd.md#telling-what-happened): stop cards, banners, Needs you, the Journal by day | Built. `src/econ/events.ts` has where each event shows |
| Test tools in the menu, off by default | Built |
| From the old campaign, no place yet | First sightings inside a giant (moving moss, rib ridge, heartbeat), the lookout's reveal and panorama, the garden's opening fights, the Brewer and the Spotter joining, the end of the first chapter, the balance log |

Current implementation of the [design doc](mvp-prd.md). Update the affected rows with each change.

- **Built:** playable in the browser as the section describes.
- **In progress:** partly built, or built but the design doc says it changes.
- **On paper:** in the design doc only, no code.

## Campaign roadmap

**Next up is random corpse selection.** As of [PR #44](https://github.com/onlygenerated/gardener-of-giants/pull/44), the campaign uses Mossback. The other five species are playable in the Lab. See the [species lore](concept.md#the-beasts) and [15 seeded map renderings](proposals/corpse-atlas/README.md).

### 1. Choose one corpse per new game

The agreed direction is to draw one of **Mossback, Rootstag, Mireback, Burrowback, Puffwarden or Skywhale** at the start of a new game. This supersedes the earlier assumption that the first corpse is always Mossback. Keep the Garden opening and reuse the current encounters and rewards for this first pass.

- Record the selection rule in the [campaign design](mvp-prd.md#corpse-map-and-fog) when implementing it. Start with the existing [Lab selection](../src/ui/LabScreen.tsx) and [campaign map loading](../src/App.tsx).
- Save the species and layout seed together. Returning from camp or reloading a save must restore the same paths, explored ground, cleared fights and collected deposits. Only a new game rolls again.
- Check map labels and dialogue for Mossback-specific references. Keep the Heart Vine as the last fight, then allow a quiet climb to the rare resource and lookout. Let players see the silhouette before dialogue.
- Verify all six species can be selected and completed. Keep explicit species and seed selection in the Lab for repeatable comparisons.

### Suggested follow-ups

2. **Encounter distribution.** Vary monster placement and spacing across seeds. Check what the party can see from the entrance and how often neighboring groups wake together. Leave room to explore between fights.
3. **Species-specific environments.** Give each corpse a subtle palette and terrain mix inspired by its anatomy. Preserve gradual color progression, readable gameplay tiles and the transition from unpredictable entrances to recognizable final landmarks. Introduce new mechanics one at a time.
4. **Combat and progression.** Compare difficulty, equipment choices, resource yields and replayability across the six layouts before tuning the economy.

Keep the approved ¾ default, overhead option, fading shared sight and smoothed camera. Leave character movement on hex centers unless further playtesting calls for a change. For each implementation, share a public playable preview without a login and wait for approval before merging.

## Feature sections

| Design doc section | State | Note |
|---|---|---|
| Camp | Built | Heroes, loadouts, stockpile, crafting goal, build menu. |
| Overworld | Built | Milestone 19: small hex map with marked places, one squad token, no fights. |
| The hook and the Brewer joining | Built | Clearing the three garden encounters recruits the Brewer and restores the farm. |
| Corpse map and fog | Built | Branching paths on the 43 by 78 Mossback, shared eight-hex sight with continuous falloff and darker explored ground in both dungeons, seeded deposits and patches of roots and moss. Garden introduces roots. The fully generated Mossback remains in the Lab. |
| [Mossback silhouette and final climb](mvp-prd.md#mossback-silhouette-and-final-climb) | Built | Seeded lower trails converge on a chest with shifting ribs and crossings. The orchid unlocks the climb to Sun amber and a panoramic lookout between fixed horns. |
| Leader and followers | Built | Milestones 16 to 18: open dungeon, orders, stances, take the lead. |
| Fights | Built | Open dungeon with F1 to F3, two weapon slots, bump, Fire, Reach, bag and message log. The rounds and turn-order modes and automatic fights are still in the code, test arena only (milestone 23 removes them). |
| The strangler orchid | Built | |
| Heroes and leveling | Built | Experience and level 2 paths. |
| Stockpile, loadout and crafting | Built | Including the Ember spear. |
| Garden and the guest hut | Built | The cleared Mossback garden and the hut that brings the Spotter. |
| Recruiting, permadeath and game over | Built | |
| Story moments | Built | Short first-time observations, the lookout and journal. Bloom, memory node and unique story finds deferred. |
| Saving | Built | |
| Platform and controls, Look and feel | Built | Pinch to fit the Garden or Mossback in both camera views, world-anchored growth around the edges and stable tile details that intensify with depth. |
| [Playtest notes](mvp-prd.md#playtest-notes) | Built | On every screen, for testing. The Note button is off until switched on in the menu. Code in `src/notes/` and `src/ui/Notes.tsx`. |
| Balance targets | In progress | Not re-measured since the fight redesign (milestone 22). |

## Milestones after the first twelve

| Item | State |
|---|---|
| Milestones 1 to 12 | Built |
| Milestones 13 to 19 | Built |
| One fight mode, F1 to F3 | Built |
| UI cleanup, two weapon slots, bag and message log | Built |
| Milestone 20, the wilting garden as the first place to explore | Built |
| Milestone 21, test presets rewritten | In progress (the room lab exists, old arena presets remain) |
| Milestone 22, rebalance | On paper |
| Milestone 23, remove old fight modes | On paper |
| Side track G1 to G3, generator, lab, fairness check | Built |
| Side track G4, switch the Mossback to generated maps | On paper |

## Earlier planned order

This list preserves the earlier milestone plan. For the current priority, see the [campaign roadmap](#campaign-roadmap).

1. Accept the proposals. Done Dec 17: all six are accepted and folded into the design doc.
2. Sight range and a smaller wake range, and maps about twice as big, so the party gets into a room before a fight ([maps-and-sight](proposals/maps-and-sight.md)). Built Dec 17.
3. The wilting garden as the first place to explore (milestone 20). Built.
4. Switch the Mossback to generated maps (G4).
5. The 1 to 5 speed scale and weapon speed modifiers, with fixed hero speeds for now ([speed-and-weapons](proposals/speed-and-weapons.md)).
6. Roles and fight stats: the bow moves to the Spotter; Strength, Agility, Toughness plus one Trait ([stats-and-roles](proposals/stats-and-roles.md)).
7. First items: moss salve, burr bomb, resin torch, and loot from the giant's body. Torch parts come from the garden and the torch burns vines in the Mossback ([loot-and-items](proposals/loot-and-items.md)).
8. A Mossback built so you need all three heroes.
9. Test presets (milestone 21), then the rebalance (milestone 22).
10. Small camp version: party of three, five beds, swap at camp, a trickle of moss and bristle, one trading visitor ([camp-and-party](proposals/camp-and-party.md)).

Milestone 23 (remove old fight modes) waits for Phil's say-so after the rebalance.

Later: camp stats, more visitors, choosing a starter, the silk story.

## Accepted Dec 17

All of these are in the design doc under "Speed, loot, camp, party, stats and sight". Only Bigger maps and sight is built so far. The order is in Planned order above.

| Design doc section | State |
|---|---|
| Speed scale and weapons | On paper |
| Loot and items | On paper |
| The Unweaving (world lore) | On paper |
| Camp economy | Built. The full run below is built on the [economy plan](proposals/economy.md). The older game that is only this, without the living giant, is in the Lab with its own save (`?lab=older`), beside a copy that saves nothing, with real fights inside giants and ordinary places (some places near camp harder, and one extra creature in a side room of every giant), its own weapons, and salves, bombs and torches that work (`?lab=economy`), a day of 200 turns, pay only for what the squad carries out, Keepers who add to a place's default yield, one food store with no pack or travel limit, named food, no squad or weapon score on screen, people with random names, attributes from 1 to 10, skills in place of types and levels, who learn from work and trips, moved by dragging or tapping with one page for each, a squad that can clear a place by itself on three orders, mines under some quarries with infestations, tunnels, a boss and iron, great trees in some thickets by the same rules with heartwood, levels joined by stairs that each keep their map while work goes on above, and four camp jobs (Crafter, Armorer, Ranger and Trader) with things only each can make or do, yields shown as one number with no max, gear changes for anyone at home while the squad is away, place names that open their place, outposts marked with a hut, "Wait a day", gear lists that show only what camp has, infested places first on the People page, and a squad sent to take everything that hunts down the creatures still alive in a won giant. The old campaign does not use it. |
| The living giant and Friends (the full run) | Built. This is the game that opens on the page. The living giant is fought on the rings board, at an outpost or at camp, with the run's own people, parts and machines, and all 24 pieces can be made in the run. Pieces move by dragging only. Who works with whom is counted all run. The menu can fast-forward a game to the day the giant comes into sight. The same board with a dealt set of pieces is in the Lab (`?try=giant-fights`). Outposts can build two defenses each, ordered from anywhere, that work every day the living giant is within 5 hexes: stakes and iron jaws do harm, a heartwood horn and silk lines calm it, and a comb gathers silk. One of the two quarries nearest camp always hides a mine, and when the giant wakes with no mine known off its way, a quarry the squad can walk to splits open. |
| Party | Replaced by the game's people and squad |
| Stats, traits and roles | Replaced by the game's attributes and skills |
| Bigger maps and sight | Built (traits are hooks only until Stats, traits and roles) |

## Engine (accepted Dec 18)

Design doc section "Engine: a faster board". Plain canvas decided after Phil's phone test of the spike.

| Step | State |
|---|---|
| 1. Board state | Built (Dec 18) |
| 2. Canvas board for the Mossback | Built (Dec 18) |
| 3. Overlays onto the canvas | Built (Dec 19) |
| 4. Overland and test arena, SVG board removed | Built (Dec 19, PR #29) |
| 5. Art and color journey | Built. [Gradual tile variation](mvp-prd.md#engine-step-5-art-and-color-inside-the-mossback) and illustrated tokens. |

The [three-quarter camera](mvp-prd.md#optional-three-quarter-camera-experiment) is the default. Tap **Top** for the overhead view.

## Showing numbers

[showing-stats.md](showing-stats.md) says how every screen shows a number. The shared pieces are in `src/ui/Stats.tsx`.

| Screens | State |
|---|---|
| Cost bars on Build, Crafting and Fix the tools (sandbox) | Built |
| Place cards, the result card and the Journal's places (sandbox) | Built |
| People, gear, visitors and stores (sandbox) | Built. Jobs are given by dragging or tapping, and each person has one page with their attributes and skills |
| Yield bars with a default, a Keeper's bonus and a max (sandbox) | Built |
| Fights, the bag, and the campaign's camp | Built |

## Proposals

See the [proposal index](proposals/README.md) for design decisions and the tables above for implementation status.

## Walking performance plan

Compare the same tap from the Rootstag entrance on seed 5 between builds. Check long walks through explored areas, opening fog, companions crossing walls, and the full panorama. Include the Garden, ¾ and overhead views. Aim for steady 60 fps, at least 30 on slower phones, and no stalls above 50 ms during ordinary walking.

1. **Rendering and lighting.** Limit party sight to eight hexes. Cache explored ground and sight shapes, skip transparent unknown fog, and move a low-resolution neutral gradient with each sprite. Test a lower canvas pixel density. Keep the first four hexes bright. Review edge softness and any need for subtle irregularity on a phone.
2. **Camera and mobile rendering.** Dungeon terrain, heart and foliage layers reuse a 64-pixel margin on short pans. Zoom, tilt, resizing or crossing the margin triggers a fresh view. Keep the approved 1.5 pixel ratio cap.
3. **Simulation.** Quiet turns reuse saved terrain changes and skip redundant exploration work. Keep turn order, creature movement and random draws intact.
4. **Motion.** The camera and tokens share a draw loop and frame timestamp. The camera smooths exploration paths using the next two steps and recenters on stops. Tokens still visit each hex center. Drag or pinch cancels following. Resume on the next step.

In two Rootstag seed 5 walks in Chromium at 4x CPU throttling, the same tap reached the boar with 7 and 8 terrain redraws, down from 12 each. The longest frame gaps were 96 and 112 ms. Repeat on a physical phone before judging the 50 ms target.
