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

Milestone 11, the story and the field journal, is built on top of the moss lynx and the strangler orchid (milestone 10), automatic fights (milestone 9), the Mossback map (milestone 8), saving (milestone 7), camp (milestone 6) and the overworld (milestone 5). The game opens at camp with only the Hunter. Pick gear, set the Brewer's kit, leave camp, walk the fogged map, fight, and come home. The test screens from earlier milestones are still behind the switcher: Fight is the test arena and Board is the scrolling hex board.

- **Camp** has three parts, as tabs on a phone and side by side on desktop. **Heroes**: each hero shows level, path (none yet), weapon, armor and three empty item slots, and a hero who is staying at camp or going out, and who leads. **Stockpile**: the five resources with counts, every piece of gear, artifacts (none yet) and a crafting goal you can pin (the Ember spear, with what it still needs). **Build**: the guest hut, its cost and whether you can afford it. Crafting and building are shown but not yet possible; they open with milestone 12.
- **Loadouts** change the next fight. A weapon swaps the hero's shots (the Hunter's Short bow has Snap and Steady in place of Quick and Aimed, the Brewer's Blowgun fires a fast dart, the Spotter's Heavy javelins give one hard throw). Armor either adds 2 hit points (Padded hide) or takes 1 off every hit for 2 fewer hit points (Bark plate). One piece of armor is worn by one hero.
- **The Brewer's kit:** choose bombs and salves, up to 4 flasks. A bomb uses a spore sac and a salve uses amber resin, drawn from the stockpile when the squad leaves. What the squad did not use goes back to the stockpile when it gets home.
- **Who goes:** every hero can go out or stay, and one of those going leads. Heroes keep their wounds and flasks from fight to fight, and everyone heals fully at camp.
- **Permadeath:** a hero who falls is gone from the roster for good. If every hero who went out falls and nobody waits at camp, the game is over with a restart.
- **The hook:** after the Hunter wins his first fight, the first walk home goes by the wilting garden. The Brewer appears, names the sickness, points at the hill and joins the squad at level 1 (and goes on the next outing by default). The Mossback hill cannot be entered until then. A game that already has the Brewer never sees the scene.
- **Story lines:** the heroes, never a narrator, talk at the warm ground on the hill, the moving moss at the Lynx run, the rib ridge, the heartbeat in the vein tunnels, the seed after the orchid falls, and the view from the hump. Only the heroes in the squad speak, so a lone survivor still gets a line. A run with the Hunter and the Brewer shows 15 lines, each dismissed with one tap. The Memory node keeps its lore card.
- **Field journal:** the Journal button in the top bar opens a bestiary with a sketch, a name, where it lives and two notes for each of the eight creatures. A creature gets its entry the first time the squad sees it (a map beast once its hex is out of the fog, a hidden lynx once it shows itself), and a small notice appears when one is added. Entries not seen yet show an empty page.
- **Test recruits:** camp has a Recruit button for the Spotter, which stands in for the guest hut (milestone 12) and goes away when that is built. The Brewer now joins in the story.
- **Walking, beasts and retreat** work as in milestone 5: tap a hex you have seen and the leader walks there, a beast starts a fight on an open field, and Retreat from the rim of the fight board sends the squad home. Walking back onto the camp hex, or the Camp button there, also goes home.
- **The Mossback hill** asks to enter when you step on it. Without the Brewer in the squad it says you are not ready (until the squad has been inside once); with the Brewer, Enter takes the squad in.
- **Inside the Mossback** is one fogged map of the body, 11 chambers in five zones: belly, flank, ribs, heart and hump lookout. Tap a hex you have seen and the leader walks there, the others trailing. Walking into a chamber reveals all of it; the leader also sees by its sight range, and walls and vines block the view. The belly looks like plain jungle; deeper in, the walls turn to rib ridges and then glistening flesh, the tunnels narrow like veins, and the heart's floor beats.
- **Rooms:** Groves hold finds, Thickets hold a fight that starts as you walk in, the Bloom is a gamble you can touch or leave, the Spore vent stings everyone who walks through it (never below 1), the Memory node and the lookout each show a short card, and the Heart hollow holds the last fight. Retreat or a draw pulls the squad back one chamber.
- **The moss lynx** (Lynx run) lies unseen in moss and is only seen when it moves, attacks or crouches, or when a hero stands next to it. It creeps up to about 3 hexes out, then crouches: a wind-up the Hunter reads a round early, marking the hexes round its target. Next round it pounces on them (a Dash gets clear) and closes in to claw. It is manual.
- **The strangler orchid** (Heart hollow) is a manual boss that never moves. A vine draws back at a hero a round before it lashes the hexes round them, and pollen clouds drift one hex east each round (a dashed amber outline shows where they go next). It thorns anyone within 2 hexes and feeds from three **feeding roots**, healing 3 for each root that still lives: shoot the roots down first, and it stops healing. The roots wither when it falls. Winning frees the glowing cutting, a story item that goes to the stockpile. In the test arena, pick the Moss run or Heart hollow field, or the Moss lynx and Strangler orchid presets.
- **Automatic fights:** the Log slope Thicket plays itself, and the first Thicket (Fern hollow), the lynx run, the heart hollow and every overworld fight stay manual. In an automatic fight the squad plans each round, shows the plan for a moment and plays it. Pick a stance (Aggressive closes in; Careful keeps its distance, steps back and heals sooner), pull a hero back (it keeps clear and only heals), call a Retreat (everyone heads for the board edge), tap **Step in** to plan one round by hand (flasks included) and then carry on, or tap **Manual** to take the fight over for good. When a hero drops to 40% of their hit points, or falls, the fight stops for a health warning that offers to keep watching, pull that hero back or take over. In the test arena, tick Automatic fight on the setup card to try it on any field.
- **Leaders:** the leader strikes first in every fight (+2 on its first hit). A Hunter leader sees tracks of what waits past the fog; a Brewer leader finds extra herbs in Groves; a Spotter sees farther.
- **Finds and slots:** walk onto a find to pick it up. Each hero has 3 slots, filled leader first, and the rest goes in the run pack. Items (a side panel on desktop) lets you read a find, use sweet sap to heal, or hand a find to someone else. A glowing fungus in a slot lets the leader see 2 farther. A fallen hero's finds are lost, and the pack is lost if everyone falls.
- **Walking out:** step back onto the belly mouth, or tap Walk out, at any time. Everything carried goes to the stockpile and the squad is back on the hill. Cleared chambers stay cleared for the next visit.
- **Saving:** the game saves by itself in this browser, one slot, no manual saves. The story (which moments were shown, which creatures are in the journal) is saved with it, and a save from before milestone 11 still loads with an empty story. It saves at camp, when the squad leaves camp, when a fight starts and after each fight, and inside the Mossback on walking in, on entering each chamber and on walking out. Closing the tab in the middle of a fight puts you back at the start of that fight. A hero's death is saved the moment it happens, so reloading cannot bring them back. If every hero is gone the game is over, and Start again (or New game at camp) erases the save.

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
- `src/fight/`: the fight engine, pure TypeScript with no DOM. `rules.ts` holds every fight number (heroes, creatures, actions, AI tunables), `plan.ts` the lanes and ghost planning, `resolve.ts` plays a round tick by tick, `sight.ts` sight lines, fog and shots, `ai.ts` the creatures' plans and what a Hunter can read of them, `playback.ts` what a replay shows at any tick, `testFight.ts` the test arenas (open meadow and the living field) and their setup. `autoplay.ts` is the hero planner behind automatic fights (stances, pulling a hero back, retreat) and the health warning rule; the tests use it to play whole fights.
- `src/overworld/`: `map.ts` holds the overworld layout, landmarks, beasts and tunables (`OVERWORLD`); `world.ts` holds the walking, fog, squad and fight-result rules, pure TypeScript with no DOM.
- `src/camp/`: `items.ts` holds camp's data and every camp number (`CAMP`: starting stockpile, flask cap, flask costs, the hut and the Ember spear), `camp.ts` the rules (loadouts, kit, who goes, leaving and coming home), pure TypeScript with no DOM.
- `src/corpse/`: `mossback.ts` holds the Mossback map as two text grids (chambers and ground), the chambers with their fights and cards, the finds and every corpse number (`MOSSBACK`); `corpse.ts` holds the rules inside (fog, walking, finds, slots and the run pack, the bloom, chamber fights, pulling back, walking out), pure TypeScript with no DOM.
- `src/ui/CorpseScreen.tsx` and `CorpseOverlay.tsx`: the Mossback screen, its cards and Items sheet, and what it draws over the hexes.
- `src/save/save.ts`: the save (what is stored, how it is read back and made consistent, deaths), pure TypeScript with the browser storage kept behind a small `Store` so tests use a plain object.
- `src/story/story.ts`: the story (every line the heroes say, who speaks when, whether the hook is due, the Brewer joining, and the journal's creatures and field notes), pure TypeScript with no DOM. `src/ui/StoryCard.tsx` and `Journal.tsx` draw a pause and the journal.
- `src/ui/CampScreen.tsx`: the camp screen. `src/App.tsx` keeps camp and the overworld and moves the squad between them.
- `src/ui/OverworldScreen.tsx` and `OverworldOverlay.tsx`: the overworld screen, its hill card, and what it draws over the hexes. `FightScreen` takes an optional `session` so the overworld can run a fight in it.
- `src/ui/FightScreen.tsx`, `FightOverlay.tsx`, `Lanes.tsx` and `ArenaSetup.tsx`: the fight screen, what it draws over the board, the lanes, and the setup card.

## Open questions

- The vine snake has an entry in the journal but no place in the Mossback yet (the lynx run replaced its stand-in), so the journal shows it only when seen in the test arena's setup, which does not write entries. If the first run should show all eight, a snake belongs in a Thicket or on the overworld.
- The hook sends the first walk home by the garden, and a retreat after the first win skips it until the next walk home. If that feels like the scene is missed, a retreat could stop at the garden too.

- The Mossback fights are still easy for a pair: with a plain computer planner the Hunter and the Brewer win all four every time from full health, in two to five rounds. The lynx and the orchid are the hard ones (the planner loses a lone hero to the lynx 4 times in 10, and without its dodges the pair loses about two thirds of its hit points to the orchid), but the planner dodges every tell, which a person will not. If playtests find the lynx too soft for a pair, its hit points (`UNIT_KINDS.mossLynx`) and its crouch chance (`AI.mossLynx`) are the dials; for the orchid, the lash, the feed and the pollen in `ACTIONS`, `AI.orchid` and `LIVING`.
- The orchid's pollen drifts east by a fixed rule so it can be read and planned around. If that feels too safe, random drift is a one-line change in `driftPollen`.
- Walking out banks every find in the stockpile at once, rather than when the squad reaches camp. That keeps the rule simple (what you carry out is yours); if the walk home should carry risk, the loot can ride with the squad instead.
- The leader's fight bonus is a first strike (+2 on its first hit), not acting first: in simultaneous rounds there is no clean "first". If it feels invisible, a head start of ticks in round one is the other option.

- A lone Hunter is weaker than the two-hero squad the fight numbers were first tried on. A full-grown boar (10 HP) beats a Hunter who only stands and shoots, so the boar by camp (7 HP) and the deer (6 HP) are young and weaker; the boar below the hill is full grown. If playtests find the first fights too easy or too hard, `youngBoarHp` and `youngDeerHp` in `src/overworld/map.ts` are the dials. A lone Hunter against the full boar is a real risk and Retreat is the way out.
- On a retreat the squad rests and heals fully at camp, and camp also heals on every return. If that makes wounds meaningless, camp can charge for healing. It is free for now.
- Gear numbers are first guesses (`src/fight/rules.ts` for the weapon shots, `src/camp/items.ts` for armor and the rest). Is Bark plate worth 2 hit points? Does the Short bow's shorter reach cost too much? Playtests will say.
- The guest hut is priced in amber resin from the one stockpile. Milestone 12 may split garden resin from the rest.
- The squad starts on the middle of the fight board's south side, so a single Hunter needs one Step to reach the rim before Retreat works (35 ticks). That is probably right, but it makes retreat a plan for the next round when a fight turns bad.
- Pinch zoom is not in yet. Phone hexes are fixed at about 47 px wide so they stay above the 44 px tap minimum. The arena is 7 hexes wide, so it fits a phone with room to spare.
- Every number is a first guess. With a plain computer planner that never dodges (and bombs and salves by simple rules), the Hunter and the Brewer beat the boar and the deer every time, losing about 9 of their 24 HP. A person reading wind-ups should do at least as well, so early fights are probably too easy. Real balance waits until the creatures sit inside the overworld and the Mossback.
- A Bomb lands after moves on a hex chosen in advance, so it misses a foe that dashes away on the same tick. The Hunter does not reveal where foes will move, only when they attack. If bombs feel like guesses, showing a foe's end hex when a Hunter is alive is the likely fix.
- Living terrain numbers are first guesses (root drag 10, spore damage 2, snake hide bonus 4), all in `rules.ts`. Spores hit only at the end of the round, so a hero can cross them freely; if that makes them toothless, damage on entry is the likely change. Retreat is available from turn one to any hero starting on the rim, as the two heroes of the default arenas do; the overworld may want fights that start further in.
- Aim is exact, with no random spread, so fights turn on reading and dodging rather than luck. Sightline's accuracy cones and back hits were left out on purpose; they are easy to bring back if fights feel too predictable.
