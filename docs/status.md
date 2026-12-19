# Build status

What the design doc ([mvp-prd.md](mvp-prd.md)) has built, as of `main` on Dec 17, 2026 (after PR 17), plus Bigger maps and sight and flat-top hexes. Update the row in the same PR that changes it.

- **Built:** playable in the browser as the section describes.
- **In progress:** partly built, or built but the design doc says it changes.
- **On paper:** in the design doc only, no code.

## Feature sections

| Design doc section | State | Note |
|---|---|---|
| Camp | Built | Heroes, loadouts, stockpile, crafting goal, build menu. |
| Overworld | Built | Milestone 19: small hex map with marked places, one squad token, no fights. |
| The hook and the Brewer joining | In progress | Scene plays at the garden hex. Milestone 20 moves it into the garden win. |
| Corpse map and fog | Built | Hand-made Mossback, redrawn about twice as big and then on flat-top hexes (31 by 56), sight-only fog, short wake ranges. The generator (G1 to G3) exists but new runs do not use it yet (G4). |
| Leader and followers | Built | Milestones 16 to 18: open dungeon, orders, stances, take the lead. |
| Fights | Built | Open dungeon with F1 to F3, two weapon slots, bump, Fire, Reach, bag and message log. The rounds and turn-order modes and automatic fights are still in the code, test arena only (milestone 23 removes them). |
| The strangler orchid | Built | |
| Heroes and leveling | Built | Experience and level 2 paths. |
| Stockpile, loadout and crafting | Built | Including the Ember spear. |
| Garden and the guest hut | Built | The cleared Mossback garden and the hut that brings the Spotter. |
| Recruiting, permadeath and game over | Built | |
| Story moments | Built | Fifteen lines and the field journal. |
| Saving | Built | |
| Platform and controls, Look and feel | Built | Map fills the screen, dock of round buttons. Art is placeholder. |
| Balance targets | In progress | Not re-measured since the fight redesign (milestone 22). |

## Milestones after the first twelve

| Item | State |
|---|---|
| Milestones 1 to 12 | Built |
| Milestones 13 to 19 | Built |
| One fight mode, F1 to F3 | Built |
| UI cleanup, two weapon slots, bag and message log | Built |
| Milestone 20, the wilting garden as the first place to explore | On paper (next) |
| Milestone 21, test presets rewritten | In progress (the room lab exists, old arena presets remain) |
| Milestone 22, rebalance | On paper |
| Milestone 23, remove old fight modes | On paper |
| Side track G1 to G3, generator, lab, fairness check | Built |
| Side track G4, switch to generated maps | On paper |

## Planned order

The next build steps. Each is its own PR with a test build.

1. Accept the proposals. Done Dec 17: all six are accepted and folded into the design doc.
2. Sight range and a smaller wake range, and maps about twice as big, so the party gets into a room before a fight ([maps-and-sight](proposals/maps-and-sight.md)). Built Dec 17.
3. The wilting garden as the first place to explore (milestone 20).
4. Switch runs to generated maps, garden and Mossback (G4).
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
| Camp economy | On paper |
| Party | On paper |
| Stats, traits and roles | On paper |
| Bigger maps and sight | Built (traits are hooks only until Stats, traits and roles) |

## Engine (accepted Dec 18)

Design doc section "Engine: a faster board". Plain canvas decided after Phil's phone test of the spike.

| Step | State |
|---|---|
| 1. Board state | Built (Dec 18) |
| 2. Canvas board for the Mossback | Built (Dec 18) |
| 3. Overlays onto the canvas | Built (Dec 19) |
| 4. Overland and test arena, SVG board removed | Built (Dec 19, PR #29) |
| 5. Art and color journey | Built. [Four palettes and illustrated tokens](mvp-prd.md#engine-step-5-art-and-color-inside-the-mossback) in the Mossback and Lab. |

The [three-quarter camera](mvp-prd.md#optional-three-quarter-camera-experiment) is available for playtesting. Overhead remains the default.

## Proposals

See the [proposal index](proposals/README.md) for design decisions and the tables above for implementation status.
