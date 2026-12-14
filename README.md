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

Milestone 2, the fight engine, is built. The page opens on a test fight: the Hunter and the Brewer against two placeholder creatures, a Thornback and a Spitter, on a small arena with boulders, ferns and a pool.

- Each hero has a 60-tick lane. Tap a hero (or its lane) to plan it. Tap a lit hex to move: solid hexes are a Step (15 ticks), ringed ones a Dash (25). Tap a foe to aim, then add a Quick shot (20) or an Aimed shot (40). Tap a block in the lane to drop it. Go plays every lane at once.
- A dotted path and a ghost show where each hero ends up. Later heroes plan around those ghosts: a hex an ally is leaving is open, a hex an ally claimed is not, so allies can swap or step forward in a line.
- A hero and a foe heading for the same hex both stop one hex short. No two units ever end on one hex.
- Boulders block moving, sight and shots. Pools block moving only. Ferns are cover: shots from farther than one hex do half, rounded up. Shots pass through allies, so there is no friendly fire.
- Fog covers what no hero sees (sight 4, blocked by boulders). Foes in the fog are hidden, and you can only aim at a foe someone sees.
- Wind-ups: the Thornback rears up and the Spitter swells. The marked hexes show hatched, with their damage, for the whole next planning phase, and get hit at tick 0 of the next round. A Step at tick 0 gets out in time.
- Desktop: Enter plays the round, Escape drops the target or the last action, 1 and 2 pick heroes, right click shows details. On a phone, long-press shows details.
- Milestone 1's scrolling test board is still there under Board in the top bar.

## Code map

- `src/hex/hex.ts`: axial hex math, pointy-top like Sightline, so milestone 2 can build the fight engine on the same grid.
- `src/input/`: tap, drag and long-press detection and the scroll limits, kept pure so they are tested without a browser.
- `src/ui/HexBoard.tsx`: draws a board in SVG and turns pointer, wheel and right-click input into hex taps.
- `src/theme.ts`: every color, font and board size. `src/art/`: placeholder sprites as SVG paths.
- `src/board/`: the board model and the placeholder test board. Ground types carry the three fight properties: blocks moving, blocks sight, cover.
- `src/fight/`: the fight engine, pure TypeScript with no DOM. `rules.ts` holds every fight number, `plan.ts` the lanes and ghost planning, `resolve.ts` plays a round tick by tick, `sight.ts` sight lines, fog and shots, `ai.ts` the placeholder creatures, `testFight.ts` the test arena. `autoplay.ts` is a plain hero planner the tests use to play whole fights.
- `src/ui/FightScreen.tsx`, `FightOverlay.tsx` and `Lanes.tsx`: the fight screen, what it draws over the board, and the lanes.

## Open questions

- Pinch zoom is not in yet. Phone hexes are fixed at about 47 px wide so they stay above the 44 px tap minimum. The fight arena is 7 hexes wide and 11 rows tall so it fits a phone's width; on short phones it scrolls a little.
- The test fight's numbers are placeholders. With a plain computer planner that never dodges a shot, the squad wins about two fights in three; a person who reads the wind-ups should do better. Real balance waits for milestone 3's heroes and creatures.
- Aim is exact, with no random spread, so fights turn on reading and dodging rather than luck. Sightline's accuracy cones and back hits were left out on purpose; they are easy to bring back if fights feel too predictable.
