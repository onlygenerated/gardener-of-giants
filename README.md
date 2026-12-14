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

Milestone 3, heroes and creatures, is built. The page opens on a test arena: an open field of 37 hexes with no rocks and no fog. The default fight is the first playtest the PRD names, the Hunter and the Brewer against a moss-backed boar and a hollow deer. Tap Setup (top left of the board) to pick any heroes and any of the six creatures, or one of three presets.

Planning works as in milestone 2: each hero has a 60-tick lane, ghosts show where heroes end up, a hero and a foe heading for the same hex both stop one hex short, and Go plays every lane at once. New in this milestone:

- **Hunter** (12 HP): Quick, Aimed and **Mark**. Mark costs 20 ticks and puts a reticle on one foe: every hero hit on it does 2 more until the round ends, hits on the marking tick included. A living Hunter also reveals the foes' later attack times in their lanes. Without a Hunter only the attacks that start at tick 0 are shown.
- **Brewer** (12 HP): Quick, **Bomb** and **Salve**, with two of each per fight. Tap Bomb, then a lit hex: it does 4 to every foe on or next to that hex, spares allies, and lands after moves, so a foe that moves away on the same tick escapes. Tap Salve, then a hero within 2 hexes (itself included): it restores 4 HP before damage lands.
- **Spotter** (10 HP, sees 6): Sling (range 6) and Javelin (range 7, 4 damage).
- **Moss-backed boar** rushes up to two hexes in a straight line and gores whoever it reaches. **Hollow deer** slips out of melee and sends insects at the weakest hero within 3 hexes. **Moss boar** has armor 1 and paws the ground, then tramples the three hexes in a line a round later. **Vine snake** keeps a hex between it and its target and lashes from there. **Puffcap** is slow and bursts when it dies, hurting every hero on or next to its hex, so kill it from afar. **Glow beetles** come as a swarm of three and bite for 1, or 2 while another beetle stands next to the victim.
- A fallen hero stays down for the rest of the fight, and a salve cannot raise it. The fight is lost when every hero is down.
- The replay can be paused, stepped from one tick to the next, stepped back and played again before the next planning phase. Everything that starts on one tick is stepped over together, with the words for it under the board.
- Desktop: Enter plays the round (and goes on after a replay), Escape drops the armed tool, the target or the last action, 1 to 3 pick heroes. In the replay Space pauses, . and , step, R plays again.
- Milestone 1's scrolling test board is still there under Board in the top bar.

## Code map

- `src/hex/hex.ts`: axial hex math, pointy-top like Sightline, so milestone 2 can build the fight engine on the same grid.
- `src/input/`: tap, drag and long-press detection and the scroll limits, kept pure so they are tested without a browser.
- `src/ui/HexBoard.tsx`: draws a board in SVG and turns pointer, wheel and right-click input into hex taps.
- `src/theme.ts`: every color, font and board size. `src/art/`: placeholder sprites as SVG paths.
- `src/board/`: the board model and the placeholder test board. Ground types carry the three fight properties: blocks moving, blocks sight, cover.
- `src/fight/`: the fight engine, pure TypeScript with no DOM. `rules.ts` holds every fight number (heroes, creatures, actions, AI tunables), `plan.ts` the lanes and ghost planning, `resolve.ts` plays a round tick by tick, `sight.ts` sight lines, fog and shots, `ai.ts` the creatures' plans and what a Hunter can read of them, `playback.ts` what a replay shows at any tick, `testFight.ts` the test arena and its setup. `autoplay.ts` is a plain hero planner the tests use to play whole fights.
- `src/ui/FightScreen.tsx`, `FightOverlay.tsx`, `Lanes.tsx` and `ArenaSetup.tsx`: the fight screen, what it draws over the board, the lanes, and the setup card.

## Open questions

- Pinch zoom is not in yet. Phone hexes are fixed at about 47 px wide so they stay above the 44 px tap minimum. The arena is 7 hexes wide, so it fits a phone with room to spare.
- Every number is a first guess. With a plain computer planner that never dodges (and bombs and salves by simple rules), the Hunter and the Brewer beat the boar and the deer every time, losing about 9 of their 24 HP. A person reading wind-ups should do at least as well, so early fights are probably too easy. Real balance waits until the creatures sit inside the overworld and the Mossback.
- A Bomb lands after moves on a hex chosen in advance, so it misses a foe that dashes away on the same tick. The Hunter does not reveal where foes will move, only when they attack. If bombs feel like guesses, showing a foe's end hex when a Hunter is alive is the likely fix.
- The vine snake is meant to hide in the undergrowth and cannot yet: there is no living terrain until milestone 4. Armor, swarm bonus and the puffcap burst are new engine rules, each a single number in `rules.ts`.
- Aim is exact, with no random spread, so fights turn on reading and dodging rather than luck. Sightline's accuracy cones and back hits were left out on purpose; they are easy to bring back if fights feel too predictable.
