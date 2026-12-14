# Gardener of Giants (Claude build)

You start out salvaging dead giants and end up healing living ones. Huge beasts roam the world, like Mossbacks, Burrowbacks and Titans. Each one is a walking ecosystem, closer to a moving forest than an animal.

This is the Claude Code build. The Codex build of the same game lives in `games/gardener-of-giants/`, and the two are kept separate for a head-to-head comparison.

## Planning docs

- The [MVP PRD](docs/mvp-prd.md) defines the MVP and the order of milestones for the first build.
- The [game world concept](docs/concept.md) holds the wider design.

## Run it

```bash
npm install            # once, at the repo root (it is a workspace)
cd games/gardener-of-giants-claude
npm run dev            # http://localhost:5173
npm test               # rules and input logic, no browser needed
npm run build          # static build in dist/
```

## Where it stands

Milestone 5, the overworld, is built on top of the fight engine. The game now opens at a placeholder camp. Leave camp, walk the fogged map, fight a boar and walk home. The test screens from earlier milestones are still behind the switcher: Fight is the test arena and Board is the scrolling hex board.

- **The map** is 7 by 9 hexes with camp at the south edge, your wilting garden beside it, a forest edge across the middle and the Mossback hill at the far north. Boulders and pools block the way.
- **Walking:** tap a hex you have seen and the leader walks there by the shortest path, a hex every 170 ms. Followers trail one hex behind. Tap Stop in the bottom bar to halt. The fog lifts by the leader's sight range (4, or 6 for the Spotter) and stays lifted. A Hunter leader also shows paw-print tracks of beasts just past the fog.
- **Beasts** wait at three set spots: a young boar close to camp, a young deer at the forest edge and a grown boar below the hill. Tap one to walk up and fight it; the walk stops one hex short and the fight opens on an open-field board. Heroes keep their wounds from fight to fight, and a hero who falls is gone for good.
- **Retreat** works as in milestone 4: step to the dotted rim of the fight board, plan Retreat, and the squad goes back to camp. A won fight walks the leader on into the beast's hex. Losing with nobody left shows Game over and a restart.
- **Camp** is a placeholder card for milestone 6. Walking onto the camp hex, or retreating, lands there and heals everyone. A test squad picker (any mix of Hunter, Brewer and Spotter) and a leader picker stand in for recruiting. Picking resets the squad to full health.
- **The Mossback hill** asks to enter when you step on it. Without the Brewer in the squad it says you are not ready; with the Brewer in the test squad, Enter opens a stub that sends you back out, since the corpse map is milestone 8.
- Nothing is saved yet: a reload starts a fresh run at camp (milestone 7).

Milestone 4's living terrain is still there. Tap Fight in the top bar, then Setup, then **Living terrain**, to fight on a field with roots, spore patches and vines. In short:

- **Roots** (tan, knotted): stepping onto a root hex costs 10 extra ticks, for heroes and creatures alike. **Spore patches** (yellow, dotted): anyone standing in one as the round ends takes 2. **Vines** (dark green): block sight and shots, and a hero next to them can plan **Cut** (20 ticks). The vine snake hides in vines until it strikes. **Retreat** (20 ticks) is plannable only from the rim of the board and pulls the whole squad out.

Planning works as in milestone 3: each hero has a 60-tick lane, ghosts show where heroes end up, a hero and a foe heading for the same hex both stop one hex short, and Go plays every lane at once. Milestone 3's kits and creatures are unchanged apart from Cut and Retreat joining each hero's kit and the snake's hiding.

- Desktop: Enter plays the round (and goes on after a replay), Escape drops the armed tool, the target or the last action, 1 to 3 pick heroes. In the replay Space pauses, . and , step, R plays again.
- Milestone 1's scrolling test board is still there under Board in the top bar.

## Code map

- `src/hex/hex.ts`: axial hex math, pointy-top like Sightline, so milestone 2 can build the fight engine on the same grid.
- `src/input/`: tap, drag and long-press detection and the scroll limits, kept pure so they are tested without a browser.
- `src/ui/HexBoard.tsx`: draws a board in SVG and turns pointer, wheel and right-click input into hex taps.
- `src/theme.ts`: every color, font and board size. `src/art/`: placeholder sprites as SVG paths.
- `src/board/`: the board model and the placeholder test board. Ground types carry the three fight properties (blocks moving, blocks sight, cover) and the living ones: drag, hurts, hides, and what a Cut turns them into.
- `src/fight/`: the fight engine, pure TypeScript with no DOM. `rules.ts` holds every fight number (heroes, creatures, actions, AI tunables), `plan.ts` the lanes and ghost planning, `resolve.ts` plays a round tick by tick, `sight.ts` sight lines, fog and shots, `ai.ts` the creatures' plans and what a Hunter can read of them, `playback.ts` what a replay shows at any tick, `testFight.ts` the test arenas (open meadow and the living field) and their setup. `autoplay.ts` is a plain hero planner the tests use to play whole fights.
- `src/overworld/`: `map.ts` holds the overworld layout, landmarks, beasts and tunables (`OVERWORLD`); `world.ts` holds the walking, fog, squad and fight-result rules, pure TypeScript with no DOM.
- `src/ui/OverworldScreen.tsx` and `OverworldOverlay.tsx`: the overworld screen, its camp, hill and game over cards, and what it draws over the hexes. `FightScreen` takes an optional `session` so the overworld can run a fight in it.
- `src/ui/FightScreen.tsx`, `FightOverlay.tsx`, `Lanes.tsx` and `ArenaSetup.tsx`: the fight screen, what it draws over the board, the lanes, and the setup card.

## Open questions

- A lone Hunter is weaker than the two-hero squad the fight numbers were first tried on. A full-grown boar (10 HP) beats a Hunter who only stands and shoots, so the boar by camp (7 HP) and the deer (6 HP) are young and weaker; the boar below the hill is full grown. If playtests find the first fights too easy or too hard, `youngBoarHp` and `youngDeerHp` in `src/overworld/map.ts` are the dials. A lone Hunter against the full boar is a real risk and Retreat is the way out.
- On a retreat the squad rests and heals fully at camp, and camp also heals on every return. If that makes wounds meaningless, the real camp (milestone 6) can charge for healing.
- The squad starts on the middle of the fight board's south side, so a single Hunter needs one Step to reach the rim before Retreat works (35 ticks). That is probably right, but it makes retreat a plan for the next round when a fight turns bad.
- Pinch zoom is not in yet. Phone hexes are fixed at about 47 px wide so they stay above the 44 px tap minimum. The arena is 7 hexes wide, so it fits a phone with room to spare.
- Every number is a first guess. With a plain computer planner that never dodges (and bombs and salves by simple rules), the Hunter and the Brewer beat the boar and the deer every time, losing about 9 of their 24 HP. A person reading wind-ups should do at least as well, so early fights are probably too easy. Real balance waits until the creatures sit inside the overworld and the Mossback.
- A Bomb lands after moves on a hex chosen in advance, so it misses a foe that dashes away on the same tick. The Hunter does not reveal where foes will move, only when they attack. If bombs feel like guesses, showing a foe's end hex when a Hunter is alive is the likely fix.
- Living terrain numbers are first guesses (root drag 10, spore damage 2, snake hide bonus 4), all in `rules.ts`. Spores hit only at the end of the round, so a hero can cross them freely; if that makes them toothless, damage on entry is the likely change. Retreat is available from turn one to any hero starting on the rim, as the two heroes of the default arenas do; the overworld may want fights that start further in.
- Aim is exact, with no random spread, so fights turn on reading and dodging rather than luck. Sightline's accuracy cones and back hits were left out on purpose; they are easy to bring back if fights feel too predictable.
