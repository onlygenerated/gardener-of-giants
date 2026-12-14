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

Milestone 4, living terrain and retreat, is built on top of milestone 3's test arena. Tap Setup (top left of the board), then **Living terrain**, to fight on a field with all three new ground types. The default living fight is the Hunter and the Brewer against a moss-backed boar and a vine snake that starts hidden in the vines. The open meadow field from milestone 3 is still there.

- **Roots** (tan, knotted): stepping onto a root hex costs 10 extra ticks, for heroes and creatures alike. A Dash pays for each root hex it crosses. The move still lands on its first tick; the drag is paid after it, so the lane shows a longer block and the next action starts later. Lit move hexes on roots show a `+10`.
- **Spore patches** (yellow, dotted): anyone standing in one as the round ends takes 2, friend and foe. Passing through costs nothing. Puffcaps are unharmed. A red `-2` badge marks a hero who is planned to end the round in spores, and creatures keep out of patches unless they already stand in one.
- **Vines** (dark green): block sight and shots but not walking. A hero next to vines can plan **Cut** (20 ticks, tap a lit vine hex). On its tick the vines become cut vines, which block nothing, and shots landing on that tick already see through. A foe hidden behind vines cannot be aimed at, so cut this round and shoot next round.
- **The vine snake now hides.** While it stands in vines it is unseen by any hero who is not next to it, and cannot be targeted. It is given away by striking: after a lash it stays visible through the next planning phase, and it hides again after a round in which it did not attack. The Hunter still reads its attacks in its lane. Cutting the vines it stands in exposes it at once. It prefers to lash from vines within range of its target.
- **Retreat** (20 ticks, in every hero's kit): only plannable from a hex on the rim of the board, which is drawn as a dotted green edge while planning. When it starts, if that hero is still standing, the whole squad pulls out and the fight ends as **Retreated**. A hero who falls on that same tick does not get away, and a fight won on that tick stays won. What follows later in the lane never happens. Where the squad goes (camp from the overworld, one chamber back inside a corpse) is for the overworld and corpse milestones; the fight only reports `retreated`.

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
- `src/ui/FightScreen.tsx`, `FightOverlay.tsx`, `Lanes.tsx` and `ArenaSetup.tsx`: the fight screen, what it draws over the board, the lanes, and the setup card.

## Open questions

- Pinch zoom is not in yet. Phone hexes are fixed at about 47 px wide so they stay above the 44 px tap minimum. The arena is 7 hexes wide, so it fits a phone with room to spare.
- Every number is a first guess. With a plain computer planner that never dodges (and bombs and salves by simple rules), the Hunter and the Brewer beat the boar and the deer every time, losing about 9 of their 24 HP. A person reading wind-ups should do at least as well, so early fights are probably too easy. Real balance waits until the creatures sit inside the overworld and the Mossback.
- A Bomb lands after moves on a hex chosen in advance, so it misses a foe that dashes away on the same tick. The Hunter does not reveal where foes will move, only when they attack. If bombs feel like guesses, showing a foe's end hex when a Hunter is alive is the likely fix.
- Living terrain numbers are first guesses (root drag 10, spore damage 2, snake hide bonus 4), all in `rules.ts`. Spores hit only at the end of the round, so a hero can cross them freely; if that makes them toothless, damage on entry is the likely change. Retreat is available from turn one to any hero starting on the rim, as the two heroes of the default arenas do; the overworld may want fights that start further in.
- Aim is exact, with no random spread, so fights turn on reading and dodging rather than luck. Sightline's accuracy cones and back hits were left out on purpose; they are easy to bring back if fights feel too predictable.
