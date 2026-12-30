# Gardener of Giants: MVP PRD

Dec 13, 2026 · @Phil

> **This is the game's design doc.** It describes the game as it should be now. Build PRs name the section they build and update it when a build changes how something works. What is built today is listed in [status.md](status.md). Ideas not yet agreed live in [proposals/](proposals/README.md); the wider world is in [concept.md](concept.md).

## The game

Phil approved this on Dec 26, 2026: the camp, people and big map tried out in the Lab's sandbox are the game. This section says what it is. The rules, numbers and what was measured are in [the economy plan](proposals/economy.md), and every screen that shows a number follows [showing-stats.md](showing-stats.md).

**Everything after this section describes the old campaign,** the first version of the game. It is played from the Lab. The new game still uses its fights ([open dungeon, one leader](#rules-from-milestone-16-open-dungeon-one-leader)), its board, camera and look, and the playtest notes. Where the two differ, this section wins.

### The loop

1. **Camp** opens with three people. Everyone has a job: out with the squad, Keeper of a cleared place, or one of four camp jobs.
2. **The big map** lies under fog. The squad walks to a place and the entrance card says what is known of it.
3. **Inside,** the player steers the leader turn by turn, or gives orders and watches the squad. Camp gets what the squad carries out.
4. **A cleared place** pays every day, more with a Keeper. Some quarries hide mines and some thickets great trees, which can be overrun and won back. [Details](#mines-and-great-trees)
5. **Camp grows:** buildings, weapons, armor, guests and visitors, outposts that reach farther out.
6. **Giants** are the dangerous places, with the rare materials and the finds.

### What must hold

- [ ] The page opens the game, on a phone and on a desktop, with no test tools in sight.
- [ ] Each new game has new land, new people and giants dealt at random.
- [ ] People have names and four attributes from 1 to 10, trained by what they do, and learn a skill at 6. Nobody has a type or a level. [Details](proposals/economy.md#the-people)
- [ ] The four camp jobs each have things only they can do. [Details](proposals/economy.md#the-camp-jobs)
- [ ] Nothing stops the squad at an entrance. The card warns and the player decides.
- [ ] Only places on ground that has been seen are sized up.
- [ ] Every turn inside counts on the day clock, 200 to a day.
- [ ] Whoever falls is gone for good.
- [ ] A place without a Keeper gives its normal yield, never shown as a loss.

### The living giant

Phil chose this on Dec 30, 2026, after playing it in the Lab. The numbers are in `src/explore/run/`, the board in `src/explore/giant-fights/`.

- [ ] Partway through the run a living giant wakes and walks to camp. The run ends when it is stopped, when camp falls, or when nobody is left.
- [ ] It is faced at an outpost near its way, with the squad and 3 strikes a try, or at camp, with everyone and 5 strikes. Harm and calm stay between tries, and so does the turn of its attacks.
- [ ] The fight is on **the rings board**, 19 hexes, 5 wide. Each person takes one hex and carries two parts, and a machine takes a hex of its own. A part or machine works from the front hexes only or from any hex, as its card says.
- [ ] **What you bring** is what the run made: the people there, the parts in the stores, and the machines built at that base. All 24 pieces can be made in the run. Machines whose plan has not been found take 2x as many days.
- [ ] Parts and machines are locked once the fight starts. People can still move. Leaving before the first strike costs nothing.
- [ ] The player picks the order in which pieces go off: by column or row, from the left or right, from the top or bottom. The order is kept for the next fight.
- [ ] The giant has five attacks, each once in every five: stomp, sweep, roar, lob and scatter. The next one is always shown on the hexes it hits.
- [ ] A machine has 15 health. A broken one is gone for good, and a damaged one is repaired before the next try.
- [ ] **Dragging is the only way to place, move, swap or put back a piece. A tap only shows what it is.** (Phil, Dec 30, 2026.)

### Friends

- [ ] The run counts who works with whom from the first day: 1 for clearing a place together, for each deeper level of a mine or great tree, and for facing the giant together, and 0.5 for a day in the same role. At 5 they are friends.
- [ ] Friends side by side against the giant make each other's parts do 1.25x.
- [ ] Each person's page shows who they have worked with, the closest first, and how far each pair is from being friends.

### Telling what happened

A card only talks about what is in its title. Everything else that happened gets a message of its own. (Phil, Dec 27, 2026.)

- [ ] **A stop card** pauses the game for one event, with a button that goes to the place: a place overrun, someone leaving camp. A giant's is its reveal (below). A walk or a wait it cut into goes on after "Carry on".
- [ ] **A banner** is a picture and a few words at the top of the screen, and a tap opens what it is about: hunger, creatures building up, worn tools, a new level, a visitor, a skill to choose, someone moving in, a place explored to the end, a finished item.
- [ ] **Needs you** at camp keeps whatever is unsettled, with a count on the camp button.
- [ ] **The Journal** has everything, by day.
- [ ] News from inside a place waits until the result card closes. Then it shows one at a time, the most serious first. News while walking or waiting shows right away. What was settled in the meantime is only in the Journal.
- [ ] Every event has one set place, in `src/econ/events.ts`. A new one without a place fails the tests.

### The giant reveal

Clearing a giant ends with seeing what it was.

- [ ] When the heart creature falls, the squad says a few lines, then the view slowly zooms out (4 seconds) until the whole giant shows, with its name. A tap goes on at each step. Then the squad is back inside, to pick up what is left and walk out.
- [ ] It plays for every giant, also when the squad goes by itself. The first one gets the longest talk, and later ones a line or two that suit that giant.

### Mines and great trees

They work like a dungeon with stairs. (Phil, Dec 27, 2026.) [Rules and numbers](proposals/economy.md#mines-under-quarries)

- [ ] Three levels at most, with the boss in the last. Each level keeps its own map.
- [ ] A new level adds a stairs tile to the level before it. The squad goes in and out through the main entrance, and one "Walk out" button takes it back through cleared levels. The turns count.
- [ ] Work goes on when a new level is found. Clearing that level raises the yield.
- [ ] Creatures keep building up while a new level waits. Work stops only when they overrun the place. Then the squad clears the deepest level it had opened.
- [ ] About 1 in 4 of the large ones far from camp start with two levels.
- [ ] The squad can do all of this by itself too.
- [ ] Overruns stay at about 8 a game without a Ranger.

### Saving

- [ ] One game, autosave only, kept in the browser. It has its own save. The older game without the living giant and the old campaign are in the Lab, and each keeps its own.
- [ ] It is saved at every change at camp and on the map, on going into a place, at each room entered or cleared, when someone falls, on coming out, and when the page is hidden or closed.
- [ ] A reload brings the player back to where they were, in the middle of a fight too. It cannot undo a death.
- [ ] Every level of every place is kept. A save that this version cannot open is not dropped in silence: a card says so.
- [ ] New game asks once more, then replaces the old one.

### Story and journal

- [ ] Short cards at a few moments, each once a game: a new camp and the first giant. The people who are there speak, by name.
- [ ] The Journal lists what happened by day, the places found and the creatures seen, with the field notes of the old campaign.
- **Open:** where the rest of the campaign's story goes: the first sightings inside a giant, the lookout's reveal, and an end to the first chapter.

### The end

- [ ] The run is won when the living giant is stopped or calmed, and lost when camp falls or nobody is left. A page says how it went and what would carry on into the next chapter, and starts a new run.

### Test tools

- [ ] Exact numbers, hidden names, shortcuts and the other screens are behind Test tools in the menu, off by default. The Note button is off by default too.
- [ ] **Fast-forward to the giant** is in the menu, without Test tools. It plays the present game on by itself, as a careful player would, until the living giant stands on ground camp has explored. It asks once more first, because the days in between cannot be played again. When camp does not live that long, nothing changes.
- [ ] The Lab has the room lab, the older game without the living giant, a copy of it that saves nothing, and the old campaign.

## Goal and player experience

> From here on this is the old campaign, played from the Lab. See [The game](#the-game).

The MVP plays the whole loop once in about 30 minutes: leave camp, find the first corpse, clear it, come home, and spend what you found on the first garden upgrade. It ends when the guest hut, a camp building paid for with garden resin, brings in the Spotter. Its job is to show whether exploring inside a giant, fighting in simultaneous turns, and growing camp from loot are fun together on a phone.

Source of truth for the world and the decisions behind this doc: the concept doc "Gardener of Giants: game world concept" (Dec 13). Where this PRD picks something the concept doc leaves open, it is marked **Default** and repeated under Defaults and open questions.

What the player should feel:

- **Discovery:** the first jungle looks ordinary, and clues build until the player realizes it was a body.
- **Outsmarting, not luck:** wind-ups and ghost planning let the player read and beat enemies. Early fights are won 80 to 90% of the time.
- **Real stakes, short losses:** a dead hero is gone for good, but a full restart costs minutes, not an hour.
- **Strategy over operating:** the interesting choices are who leads, what to bring, and what to build. Moving and small fights stay light.
- **A squad with voices:** the Hunter and the Brewer react to what they see in short lines of banter.

## Core loop

The MVP is one straight run through these beats, played once. Later builds repeat the middle with more corpses.

1. **Camp:** the game opens in your base with only the Hunter. You see the stockpile and the Hunter's loadout.
2. **Overworld:** leave camp with the Hunter. The garden and the Mossback are marked on the map. Walk to the garden and enter at the gate.
3. **The hook:** follow tracks through the wilting garden and clear three encounters. The Brewer traces the sickness uphill and joins you on the way home.
4. **Prepare:** back at camp you pick a leader and loadouts for the Hunter and the Brewer.
5. **The Mossback:** follow a continuous trail through a fogged body. Collect raw materials and survive the creatures living among the roots.
6. **The heart:** beat the strangler orchid in the chest for resin and tough fibres. This is the last fight.
7. **The reveal:** follow the quiet neck to the head, find a rare reward and climb the hill between the horns. From there the squad can see the giant beneath the jungle and a pale patch spreading toward home.
8. **Home:** loot goes to the shared stockpile, heroes level up, and the cleared Mossback produces amber resin.
9. **Build:** you spend the harvest on the first garden upgrade, then spend garden resin on the guest hut. You can also craft the one weapon.
10. **End:** the Spotter walks into camp, the squad trades a few lines, and an end screen closes the first chapter.

## Features and acceptance criteria

Each feature below lists what it must do in the MVP. The boxes can be ticked off as each build is checked on a phone.

### Camp

Camp is the home screen: heroes, loadouts, the shared stockpile, and what you can build.

- [ ] The game opens at camp with only the Hunter on the first launch.
- [ ] Each hero shows level, chosen path, weapon, armor and item slots.
- [ ] Before leaving, each hero picks a weapon and armor from what the stockpile holds, and the Brewer picks a kit.
- [ ] The stockpile lists every resource and artifact found, with counts, shared by all heroes.
- [ ] A crafting goal can be pinned: the game shows the one craftable weapon and what it still needs.
- [ ] A build menu shows the guest hut, its cost, and whether you can afford it.
- [ ] Leaving camp goes to the overworld; returning from the overworld always lands here.

### Overworld

A small hex map round camp. Since milestone 19 nothing on it fights.

- [ ] Camp, your wilting garden and the Mossback sit on one hex map of about 60 hexes (**Default**). Each is one hex.
- [ ] Every hex with something to do is clearly marked, so it stands apart from plain ground. A place asking for a visit (the garden until it is restored) is marked more strongly still.
- [ ] Tapping a hex walks the squad there by the shortest path. The squad is one token.
- [ ] No beasts roam the map and nothing on it fights. Roaming surface beasts return later with the unwoven giants, on maps at a bigger scale; the hex map code is kept general for that.
- [ ] Stepping onto the Mossback asks to enter, then opens the corpse map.

### The hook and the Brewer joining

- [ ] Enter the wilting garden from its overland hex. The Brewer scene plays once all three encounters are clear.
- [ ] The Brewer appears, names the sickness, points to the hill, and joins the squad at level 1.
- [ ] The Mossback cannot be entered until the Brewer has joined.

### Corpse map and fog

The Mossback has a continuous floor. Its eleven internal regions organize encounters and resource distributions. Keep their names and boundaries out of gameplay text. Only describe a detail when the squad first encounters it.

- [ ] Reveal individual hexes by sight. Use broad, irregular openings between patches of growth.
- [ ] Use seeded clusters of roots and moss in varying proportions. Ordinary floor stays dominant. Vary deposit locations by run and keep them stable on return.
- [x] In the Garden and corpse maps each living hero sees up to eight hexes, including the first blocking wall. Brightness is continuous across tiles. Keep full light through four hexes, fade to explored darkness by eight, and follow the sliding sprites. Share vision, keep unknown ground hidden, and preserve the full lookout panorama. Weapon reach and wake ranges remain independent.
- [ ] The Garden introduces slowing roots. The Mossback adds moss that hides the lynx. The orchid releases pollen during the fight. Save vents, bloom gambles, memory cards and other terrain rules for later.
- [ ] Each hero has 3 item slots (**Default**). Finds beyond that go to a run pack that is lost if the whole crew falls.
- [ ] The squad can walk back out the belly at any time and keep what it carries. Cleared chambers stay cleared.

### Mossback silhouette and final climb

[Target concept art](proposals/visual-style/mossback-silhouette.png) · Reconstructed from the approved screenshot. Use it for the silhouette and route. Individual hex placements and decorative details are illustrative.

The [Mossback route](concept.md#the-mossback-zone-by-zone) should read as a jungle at walking scale and a fallen, horned grazer when the player zooms out at the end. Use the existing hexes, walls and gaps in the canopy to draw the animal.

- **Lower body.** Break up the hindquarters with irregular growth, branching trails and buried ridges. Avoid a clean outline of legs or a tail. The first stretch should look like ordinary wilderness even when viewed from above.
- **Chest.** Let curved walls gradually resolve into ribs beneath a broad shoulder hump. The heart vine (the strangler orchid) guards the route onward. Defeating it ends combat and leaves the player in control.
- **Neck and head.** Continue along a walkable, enemy-free stretch. The head and two curved horns give the clearest clues to the silhouette. Place one rare resource or artifact near the snout, separate from the boss drops and the lookout. Sun amber yields four resin when carried out.
- **Lookout.** Give the squad a hill to stand on between the horns. From there the player can pinch out and recognize the ground already explored as a single beast. Give the player time to see it before the characters explain it.

Each run rolls the entrance, clearings, winding connections and harvests below the ribs. Vary the shoulder height, flank, breastbone and rib curves more gently. Leave at least one crossing intact and shorten others at either end to change the routes through the chest. Keep the head walls and horns fixed. Scatter moss and roots and vary floor colors by seed all the way up. Returning to the same corpse preserves the layout. The lookout briefly shows the full silhouette before dialogue, leaving exploration memory unchanged. To compare layouts in the Lab, open `?lab=mossback&seed=5&overview=1` and change the seed. Choose **Explore from entrance** to play that layout.

For the first pass, prioritize the outline, route and order of discoveries with the current tile set. Detailed cliffs, ruins, elevated scenery and bespoke reward art can wait. Keep the existing fog rules. This direction supersedes earlier references to a lookout on the hump.

### Leader and followers

- [ ] Before each outing you choose a leader. Inside a corpse you steer only the leader (on the overland the squad is one token).
- [ ] Leader perks: the Hunter shows tracks of hidden enemies near the fog edge inside a corpse, the Brewer finds extra herbs in Groves (**Default** values).
- [ ] When a fight starts, every hero spreads onto their own hex, and the leader gets a small fight bonus, such as acting first on the first turn (**Default**).

### Fights

Inside corpses this section is superseded by the fight redesign below (milestone 16 on, and steps F1 to F3 from Dec 17). Fights use Sightline's classic simultaneous rounds. Each hero queues actions in an independent 60-tick lane. The Go button plays all lanes together. Unused time counts as waiting.

- [ ] Everyone plans, then all moves resolve at once.
- [ ] Each planned move shows a ghost where the hero will end up. Later heroes plan around ghosts: a hex being left is open, a claimed hex is blocked, and allies can swap or step forward in a line.
- [ ] If a hero and an enemy aim for the same hex, both stop one hex short facing each other. No two units end a turn on one hex.
- [ ] Kept from Sightline: hex sight lines and cover, fog by each hero's sight range, wind-ups shown a turn ahead, no friendly fire.
- [ ] Living terrain: roots that slow, spore patches that hurt, vines that block sight and can be cut.
- [ ] Retreat inside a corpse means leaving the fight chamber by a doorway (milestone 13; it used to pull the squad back one chamber). See the fight redesign.
- [ ] Small, easy skirmishes run on their own. Bigger fights are manual, and so is any fight that introduces a new environment or game mechanic. In the MVP, the first overworld fight, the first Thicket, the moss lynx and the boss are manual; later Thickets run on their own (**Default**).
- [ ] Automatic fights: you set a stance (aggressive or careful) and watch. You can step in to use an item, pull a hero back, retreat, or switch to manual at any time. A health warning offers to switch to manual.
- [ ] Enemies in the MVP: moss boar, vine snake, puffcap and glow beetles inside; moss-backed boar and hollow deer outside; the moss lynx; the strangler orchid.

### The strangler orchid

- [ ] A rooted boss in the heart hollow; it never moves.
- [ ] Vine lash with a readable tell a turn ahead; drifting pollen clouds that move each turn; a feed action that heals it from the heart.
- [ ] Its feeding roots are separate targets. Cutting all of them stops the healing.
- [ ] Once the roots are cut, a fair fight ends within a few rounds.
- [ ] Winning yields three resin and two sinew from orchid fibres.

### Heroes and leveling

- [ ] Three heroes exist: Hunter (marks a weak spot so the squad hits harder, reads wind-ups a turn early), Brewer (bombs and salves from what the squad gathers), Spotter (range and extra sight; joins at the end).
- [ ] Heroes earn experience from fights and finds. Each can reach level 2 in one normal run (**Default**).
- [ ] Each hero has one level-up path: Hunter as Tracker, Brewer as Salvemaker, Spotter as Lookout (**Default** names). Choosing it at camp gives a clear, visible bonus.

### Stockpile, loadout and crafting

- [ ] Resources in the MVP: amber resin, spore sacs, sinew, bone and moss (**Default** list).
- [ ] The Brewer's bombs and salves are made from resin and spore sacs, so what you gather is what the Brewer throws.
- [ ] One craftable weapon: an Ember spear for the Hunter that sets fungus and moss creatures burning (**Default**). The crafting screen shows its recipe and what is missing.
- [ ] There is no sorting, dropping or selling of loot piles.

### Garden and the guest hut

- [ ] After the heart is cleared, the Mossback becomes a garden that shows a development level of 0.
- [ ] The garden yields resin each time the squad comes home (**Default**: one yield per return, not real time).
- [ ] Raising the garden to level 1 raises its resin yield (**Default**: the exact yield). The guest hut is a separate camp building in the build menu, paid for with garden resin.
- [ ] Building the guest hut brings the Spotter into camp right away (**Default**: no waiting for days in the MVP).

### Recruiting, permadeath and game over

- [ ] A hero who dies is gone for good; the fight goes on with whoever is left.
- [ ] Items a dead hero carried are lost.
- [ ] If every fielded hero dies and nobody waits at camp, the game is over and offers a quick restart.
- [ ] If one hero dies inside the Mossback, the survivor can push on alone and finish the run, though fights are balanced for two heroes (**decided**). A lone survivor can also build the guest hut and reach the end screen.

### Story moments

- [ ] The game pauses briefly on key discoveries: warm ground, moving moss, the rib ridge, the heartbeat and the view from between the horns.
- [ ] Lines come from the heroes, not a narrator, and depend on who is in the squad.
- [ ] About 10 to 15 lines in total, each dismissed with one tap (**Default**).
- [ ] A simple bestiary journal gets an entry the first time each creature is seen.

### Saving

- [ ] Autosave only, one save slot, no manual saves.
- [ ] Saves happen at camp and each time the squad enters a new chamber in a corpse.
- [ ] On the overland, saves happen when you leave camp and when the garden scene ends (**Default**). Walking is not saved.
- [ ] Closing the game mid-fight returns you to the start of that fight on reload.
- [ ] A death is saved at once, so reloading cannot undo it.

## Platform and controls

One mobile-first web build that also plays in a desktop browser from the same link.

- [ ] Runs as a static web page with no server, hosted like Sightline on GitHub Pages (**Default**).
- [ ] The save lives in the browser on that device (**Default**: no accounts and no cloud sync).
- [ ] Phone: portrait layout, hex board on top, controls in a bar at the bottom within thumb reach. Tap targets are at least 44 pixels.
- [ ] Desktop: wider layout with a side panel for squad, plan and log.
- [ ] Phone input is taps only: tap a hero, tap a hex to plan, tap a button to end the turn. Long-press shows details.
- [ ] Desktop input is mouse plus a few keys: Enter ends a turn, Escape cancels targeting or undoes the last action, number keys pick heroes.
- [ ] A first load on a mid-range phone takes under 5 seconds (**Default**).
- [ ] The game survives the phone locking or the tab closing at any point, as Saving describes.

### Playtest notes

A tool for testing, asked for by Phil on Dec 23, 2026, so many remarks can be collected in play and worked on in one batch.

- A small **Note** button sits on the right edge of every screen. Tap it, tap the spot you mean if there is one, and write or dictate. The game stands still meanwhile. The menus and the notes list have a switch that hides the button.
- Each note keeps the build, the screen and open cards, the map seed, day and turn, the squad's health and gear, the stores, the last 20 things that happened, any error, and the whole state of the game. It keeps no picture, and nothing about the player or their device but the page's size. Nothing is sent anywhere.
- The list can edit, delete and reopen notes, copy them all as text, save them as a file and open such a file.
- Reopening a note puts the game back as it was, standing still. A walk under way is dropped, and a turn being shown starts over. Nothing done there is saved, and **Back to my game** returns to the real game where it was left. The test arena and the test board are not put back.
- Notes are kept in the browser, apart from the saved game. A PR preview has no storage of its own, so the page around it keeps the notes made there. The released game lists those too, so they outlast the preview.

## Look and feel

The target is a botanical field guide: ink lines and watercolor washes, like a naturalist's sketchbook. The MVP gets there only in spirit and stays cheap to change.

- [ ] Placeholder art: simple shapes, a paper-colored background, dark ink outlines and a few muted watercolor greens, ambers and bone whites.
- [ ] All colors, fonts and sprites live in one theme file and one art folder, so a later art pass touches nothing else.
- [ ] Each creature has a distinct silhouette or icon, readable at phone size without color.
- [ ] Wind-ups, ghosts, fog and pollen clouds are clear at a glance on a small screen.
- [ ] The bestiary journal uses the field guide look in its simplest form: a sketch slot, a name and one or two notes.
- [ ] No sound in the MVP.

## Engine: a faster board

Accepted Dec 18 ([proposals/engine.md](proposals/engine.md) has the measurements). The rules, map generator and tests stay; how the board is stored and drawn changes, in five steps that each leave the game playable.

- **Drawing:** one plain canvas (Canvas 2D) for the board, drawing only hexes on screen, drawn only when something changed. Terrain and creature art stays vector, rasterized once per zoom level. Fog is one soft mask, made again only when sight changes. The depth color journey is baked into the terrain images. React keeps the HUD only. PixiJS only if a later phone test stutters.
- **Board state:** every hex has a number; terrain is a numbered list; neighbors are worked out once; a change of ground copies only the terrain list instead of rebuilding the board; saved sight lines are kept until ground that blocks sight changes. Saves keep their shape.
- **Camera and replay:** the camera follows the leader from the numbers that draw it, never by reading the page. The camera and moving tokens sample the same animation frame. Keep a 64-pixel margin of scenery and terrain for short dungeon pans. A shown turn plays in the draw loop. Reuse terrain changes on quiet turns and update exploration when a hero moves or the board changes.

Steps, each its own PR:

1. Board state as above, with the same functions for the rules, so tests are unchanged. Stop the camera reading the page every frame. No drawing changes.
2. Canvas board for the Mossback behind a switch: terrain, fog mask, tokens, camera with drag, pinch and wheel zoom, taps.
3. Overlays onto the canvas: marks, paths, ghosts, shots, flashes, the replay.
4. Overland and the test arena onto the same board; remove the switch and the SVG board.
5. Mossback art and color by chamber zone. See [step 5](#engine-step-5-art-and-color-inside-the-mossback).

### Engine step 1 built defaults

- `src/board/board.ts`: a `Layout` per map (hex numbers, a grid from (q, r) to number, six neighbor numbers per hex, rim flags) shared by every board of the map. A `Board` is the layout plus a `Uint8Array` of terrain codes (`TERRAIN_IDS`). `cells` and `byKey` still exist but are made once per board, only when asked for. `terrainOf` and `hexIndex` read the list without making cells.
- Boards are still never changed after they are made, not changed in place: a turn's replay draws the board as it was before the turn, and the rules and tests rely on a turn leaving its input as it was. `withGround` copies the terrain list (a byte a hex, 1,736 bytes on the Mossback) and shares the layout, and returns the same board when nothing changes.
- The same ground gives the same board object: `corpseBoard` and the dungeon's board are kept per settled pollen and per dungeon ground, so the hex layer is not rebuilt and sight lines are not traced again each turn.
- Sight lines are kept per map and per pattern of sight-blocking hexes (`Board.sightKey`), up to 16 patterns, so drifting pollen keeps them and cutting a vine starts a new set.
- `distanceField` walks hex numbers and the neighbor list.
- During exploration the camera averages the previous, current and next hex centers, giving the current one double weight. The next two queued steps guide its direction through a bend. Carry velocity between glides and brake to center on arrival or interruption. It no longer reads the page every frame.
- Heart hollow, phone-sized Chromium, CPU slowed 4x: a step's JavaScript went from 573 to 247 ms, its longest stall from 161 to 77 ms and its worst frame from 217 to 117 ms; a wait's JavaScript from 405 to 124 ms. Drag and pinch are unchanged (that is drawing, step 2). Found: the heart floor's pulse (a CSS animation on about 90 hexes) costs most of the heart hollow's idle and drag time while it shows.

### Engine step 2 built defaults

- The Mossback board is three canvases with the SVG between them. Bottom: the heart floor's fill. Middle: terrain, then the fog mask. SVG: the overlays not yet moved (marks, paths, ghosts, shots, flashes). Top: the tokens, which slide in the draw loop. The overland and test arena kept the SVG board until step 4, which also moved the overlays onto the canvas (step 3).
- Until step 4 the menu had a switch between the canvas and the old SVG board.
- Terrain is painted once per zoom level into one image per terrain, and again 160 ms after a zoom settles. Only hexes on screen are drawn, and only when the camera, the board, sight or the explored hexes change.
- Fog is one mask at a quarter of the board's pixels, made again only when sight or the explored hexes change, and drawn smoothed so its edges are soft.
- The heart floor's pulse: its fill sits on the bottom canvas, and that whole canvas beats by opacity (the same 1.6 s beat as before), so the pulse never redraws anything. It stops with reduced motion.
- Zoom: pinch, ctrl or cmd plus wheel, and trackpad pinch, from 0.6 to 2.2 on standard boards. The Garden and Mossback allow zooming farther out to center the entire map between the controls. Refit the overview on rotation or camera changes. Keep fog intact. At small scales use gold for the leader, mint for companions and red diamonds for visible foes. Taps, drag and the camera follow all work at any zoom.
- Heart hollow, phone-sized Chromium, CPU slowed 4x, drawn at 1x pixels (this container has no graphics chip, so 3x canvas painting can't be judged here): idle work went from about 960 to 560 ms per 2 s with no slow frames, a step's work from about 470 to 175 ms with its worst frame from about 130 to 17 ms, and a wait's from about 1,020 to 490 ms. Style and layout work while dragging fell from about 400 to 80 ms; the drag's remaining cost is painting, which a phone does on its graphics chip.

### Engine step 3 built defaults

- On the canvas board the Mossback draws no SVG at all. With the terrain, under the fog: chamber features, finds and tracks. On the top canvas, under the tokens: the walk ahead, wind-up marks (hatched, with the damage), what a pressed button can go at (pulsing), every hero's target, links of a shown turn and strike flashes. Over the tokens: shot lines and the numbers that float up. They look as the SVG drew them. The Mossback has no plan paths or ghosts, so neither is drawn.
- Flashes (380 ms) and floating numbers (700 ms) fade from the first frame that draws them, as the SVG's CSS animations did.
- A shown turn plays in the canvas board's draw loop: the tick comes from the clock (`FIGHT.replayTickMs`), and each new tick draws the turn as it stands then, ground cut so far included. The screen hears only when the caption changes and when the turn is over, instead of drawing itself again every tick. (The old SVG board, removed in step 4, played it as before.)
- The fog mask is made again only when the hexes in sight or seen really change, not each time sight is worked out.
- A fight in the Fern hollow (`tools/perf/fight-save.ts`), phone-sized Chromium, CPU slowed 4x, 1x pixels: a wait whose creature turns are shown went from about 450 to 235 ms of JavaScript, its longest stall from about 135 to 80 ms, and layout from about 26 to 9 ms. A wait in the heart hollow: JavaScript from about 240 to 130 ms. Steps, idle, drag and pinch are unchanged.

### Engine step 4 built defaults

- Every board is the canvas board: the Mossback, the overland, the test arena and the test board. The SVG board, its overlays (`FightOverlay`, `CorpseOverlay`, `OverworldOverlay`) and the menu switch are gone. What a screen asks the board to draw is plain data (`src/ui/canvas/views.ts`); everything but the board, the hex size and the tokens can be left out, and a board with no `vision` has no fog.
- The overland's places (amber hex, glyph, name) are drawn with the terrain; a place that asks for a visit gets its pulsing ring and dot on top. The squad is one token with every hero's glyph and a thin health bar each.
- The test arena draws its rim, move targets, plan paths and ghosts, bombs, cuts, drift and spore costs on the canvas. Its replay still steps through React, because its Back and Step buttons move the tick; the board draws each tick.
- The hover highlight and the picked hex are drawn on the canvas too. Every board zooms (pinch, ctrl or cmd plus wheel, trackpad).
- Timings, same setup as before: the Mossback is unchanged (it had no SVG left after step 3), except that layout work while dragging and pinching falls to about zero. On the overland, style and layout work while walking and dragging fall from about 60 to 5 ms, but this container paints canvas in software, so its total there rises; how it feels needs a phone.

### Engine step 5: art and color inside the Mossback

[Accepted art direction and references](proposals/engine-art.md). Keep the ¾ default, optional overhead camera and flat-top hexes. Dense impassable growth beyond the walls moves and scales with the board.

Use the following as color references along a continuous path. Each tile keeps its own colors. No palette switches on crossing boundaries, winning fights or backtracking.

| Zone | Open ground | Growth and landmarks |
|---|---|---|
| Belly | Faded straw and warm stone | Moss, fern and amber. A rib looks like a ridge under moss. |
| Flank | Sage and pale limestone | Deeper greens, golden sap and the first touches of jade. |
| Ribs and Hump | Cool grey-green | Turquoise shadows against ivory bone. Carry these accents toward the horns. |
| Heart | Pale jade | Saturated turquoise leaves, magenta veins and gold details. Keep the existing heart pulse. |

Mix quiet variations of ordinary ground with increasing odds of vivid markings as travel distance toward the finale increases. Neighboring areas overlap in appearance. Reserve strong contrast for obstacles, functional terrain and interactive objects.

#### Readability

Use broad vector shapes with soft edges. Keep open ground quiet. Put stepped markings on rocks, fallen logs, plants and creature masks. At the smallest zoom the boar's tusks, lynx's ears and glow beetle's split shell should still separate them. Keep the heroes' adult proportions and distinct weapon shapes. Drop interior detail before shrinking a silhouette.

Keep team markers, health bars, target outlines, damage numbers, wind-up hatching and fog independent of the terrain palette. Check danger marks over the magenta veins and pale jade heart floor. A player should still be able to count the threatened hexes without relying on red.

Cache the floor variants in the canvas atlas. Cache creature images by pose and settled zoom. Reuse images during drags, replay ticks and idle frames. Keep pinch stretching and reduced motion working.

**Done when** panning, backtracking and reloading preserve the same terrain details in both camera views. Mobile players should be able to distinguish plain floor, roots, moss and walls at a glance.

#### Step 5 built defaults

The Mossback and Lab use per-hex artwork in `src/art/terrain.ts`. The heart floor pulses pale jade, with magenta markings and golden pollen. Each of the three heroes and nine enemy kinds has one pose in `src/art/portraits.ts`. Slides move the whole token. The painter drops small details below a token diameter of 24 CSS pixels. The overland and test boards retain their original symbols.

### Optional three-quarter camera experiment

Maps open in three-quarter view. Tap **Top** for overhead and **Tilt** to return to three-quarter. The choice lasts while the page is open. Try `?lab=camera&view=3q` to start a disposable Lab run on the hand-drawn Mossback beside Lynx run. Entering the garden or leaving camp in Game still uses the campaign save.

- The flat-top grid projects to 68% of its height. Widening the hex radius by 40% keeps a phone hex about 45 CSS pixels tall at normal zoom. Follow, fog, paths, aim and replay use the same projection. Tap and long press use the inverse projection of the ground.
- Figures stand on gold (leader), mint (companion) or red (enemy) bases. Enemy bases are diamonds. Health bars, figures and labels stay upright. Open ground keeps its center visible. Unexplored ground shows the canopy.
- This experiment uses the [board](proposals/visual-style/board-flat-top-muted.png), [creature sheet](proposals/visual-style/creature-sheet.png) and [landscape](proposals/visual-style/mossback-zoomed-out.png) from PR #23. The camera test leaves the other proposed UI and motion changes undecided.
- Compare the same spot in both views after a drag or pinch. Check whether you can select a creature behind a wall and read the next attack on a phone.

## Balance targets

Early fights should be won 80 to 90% of the time, and a Mossback run should take about 15 minutes.

| Target | Value |
| --- | --- |
| Fight win rate, early game | 80 to 90% |
| First Hunter-only fight | won nearly every time, close to 100% (**Default**) |
| Mossback run, entry to lookout | about 15 minutes |
| Whole MVP, first launch to end screen | about 30 minutes (**Default**) |
| Strangler orchid, roots cut | ends within a few rounds |
| Fights per Mossback run | 4 or 5, including the boss (**Default**) |
| Resources from one run | enough for the first garden upgrade, with the garden's first resin paying for the guest hut and the Ember spear needing a little more (**Default**) |

To check these, the build keeps a simple local log of each fight's result and each run's length, viewable from a debug screen.

## Build order

Twelve MVP milestones (a fight redesign adds 13 to 23 after the list, and steps F1 to F3 before milestone 20), each small enough to be one coding prompt and each playable on a phone when done. Each one names what it needs from earlier milestones, so it can be handed over on its own.

1. **Shell and hex board:** an empty web page with the adaptive phone and desktop layout, a hex board that draws and scrolls, tap and mouse input, and the theme file with placeholder colors. Done when a hex can be tapped on a phone and on a desktop.
2. **Fight engine:** bring over Sightline's classic simultaneous turns, with ghost planning, ally swaps and chains, clashes that stop one hex short, sight lines, cover, fog by sight range, wind-ups and no friendly fire. Uses 1. Done when a test fight of two heroes against two enemies plays start to finish.
3. **Heroes and creatures:** data and actions for the Hunter, Brewer and Spotter, and for the six regular creatures. Permadeath inside a fight. Uses 2. Done when each creature can be fought in a test arena.
4. **Living terrain and retreat:** roots, spore patches, cuttable vines, and retreat from a fight. Uses 2. Done when a test board shows all three terrain types working.
5. **Overworld:** the fogged map around camp, leader and followers, set encounters that open fights, retreat to camp. Uses 1 to 3. Done when the Hunter can walk out, fight a boar and walk home.
6. **Camp:** heroes, loadouts, Brewer kit, the shared stockpile and the build menu, all with placeholder screens. Uses 3. Done when loadouts chosen at camp show up in the next fight.
7. **Saving and game over:** autosave at camp, on overworld fights and on chamber entry, restart of an interrupted fight, death saved at once, game over and quick restart. Uses 5 and 6. Done when closing the tab at each point and reopening puts you where the rules say.
8. **The Mossback map:** the single corpse map with about 10 chambers in five zones, fog and reveal, room types, item slots, run pack and walking back out. Uses 5 and 7. Done when the squad can explore every chamber and leave.
9. **Automatic fights:** stances, watching, stepping in, switching to manual, the health warning, and the manual-or-auto rule for each fight. Uses 2 and 8. Done when a later Thicket plays itself and can be taken over mid-fight.
10. **The strangler orchid and the moss lynx:** both set-piece fights, including the orchid's feeding roots and healing. Uses 2 to 4. Done when the orchid can be beaten by cutting its roots first and the lynx stalks along the flank.
11. **Story and hook:** the wilting garden scene, the Brewer joining, the banter lines, story pauses, the head lookout reveal, and the bestiary journal. Uses 5, 8 and 10. Done when a full run shows every story moment once.
12. **After the run and the ending:** experience and level-up paths, the Mossback garden and its yield, the Ember spear recipe, the guest hut, the Spotter arriving, the end screen, and the balance log. Uses 6 to 11. Done when a fresh start reaches the end screen in about 30 minutes.

## Not in the MVP

- Giants that fill a whole overland tile and the bigger battle board they need (the fight redesign keeps battle-room size a setting so this can follow).
- Other giant species and garden strains, the age dial, and any corpse besides the Mossback.
- Unwoven and freed giants on the surface, the Titan reveal, and beasts fighting beside the squad.
- Cuttings as a mechanic or unique story item.
- Spindlings and memory nodes.
- The story turn from parasites to keepers.
- Cutter, Grafter and Listener heroes, and leadership trained as its own skill.
- Keeper's nooks, Root gates, and farm security upkeep.
- Newcomers arriving every few days, and rescued travelers inside corpses.
- Sound, manual saves, accounts and cloud sync.
- Any link to Unfolding or its portals.

## Defaults and open questions

These are the calls this PRD made where the concept doc was silent or pulled two ways. Each can be changed before the milestone that depends on it.

1. **The guest hut (decided):** a separate camp building paid for with garden resin, not the garden's own upgrade. Raising the Mossback garden to level 1 raises its resin yield (**Default**). Milestone 12.
2. **Manual or automatic fights (decided):** small, easy skirmishes run on their own; bigger fights are manual, and so is any fight that introduces a new environment or game mechanic. Milestone 9.
3. **One hero left (decided):** if one hero dies inside the Mossback, the survivor can push on alone and finish the run. Milestone 7.
4. **When the Brewer joins:** after the Hunter's first win, on the way back toward camp. Milestone 11.
5. **Time at camp:** the garden yields once per return home, and the Spotter arrives as soon as the hut is built, with no waiting for days. Milestone 12.
6. **Overworld saves:** on leaving camp and after each fight. Milestone 7.
7. **Corpse size:** about 10 chambers in five zones, with 4 or 5 fights per run. Milestone 8.
8. **Area types:** use weighted mixes of ordinary floor, roots and moss. Keep encounters and harvests on open terrain.
9. **Item slots:** 3 per hero, with a run pack lost if the whole crew falls. Milestone 8.
10. **Leveling:** level 2 reachable in one run; paths named Tracker, Salvemaker and Lookout. Milestone 12.
11. **The craftable weapon:** an Ember spear for the Hunter, fire against fungus and moss. Milestone 12.
12. **Resources:** amber resin, spore sacs, sinew, bone and moss. Milestone 6.
13. **Hosting and saves:** a static page on GitHub Pages, saved in the browser on one device. Milestone 1.
14. **Where the code lives:** the self-contained `games/gardener-of-giants/` workspace in game-experiments, beside Sightline. Milestone 1.
15. **What Sightline code carries over:** Milestone 2 adapts the classic hex math, ghost reservations from PR 169 and simultaneous movement in a standalone TypeScript arena. Prototype hero costs are Step 15, Dash 25, Quick shot 20 and Aimed shot 40 ticks. At each action start, shots lock aim before simultaneous movement and land afterward. The first Milestone 3 playtest pairs Hunter and Brewer against moss-backed boar and hollow deer.

### Milestone 2 fight defaults

- The test fight is the Hunter and the Brewer, both with the prototype Step, Dash, Quick shot and Aimed shot, against two placeholder creatures: a Thornback (gore, and a rear-up that slams the three hexes in front of it) and a Spitter (spit from range, and a swell that bursts on a hero's hex and the six round it). Milestone 3 replaces all four.
- Aim is exact: no accuracy cones and no back-hit bonus, so outsmarting beats luck. Shots hit the first foe on the locked line and pass through allies.
- Boulders block moving, sight and shots; pools block moving only; ferns are cover, halving ranged damage (rounded up) from farther than one hex.
- A wind-up marks its hexes when it starts. The strike lands on those hexes at tick 0 of the next round, after moves, so the player plans a whole round with the marks in view and a Step at tick 0 escapes.
- Fog is per round: hexes no hero sees are fogged, foes there are hidden and cannot be aimed at. Terrain once seen stays drawn under lighter fog. Heroes see 4 hexes; creatures ignore fog in this milestone.
- A fight still standing after 20 rounds is called off as a draw.

### Milestone 3 arena defaults

- Use an open field for this playtest. All 37 hexes are visible, with no rocks or fog. Keep attack ranges and unit collisions.
- Group simultaneous actions by tick during playback. Show movement, targets and health changes on the board. Allow pause, stepping and replay before the next planning phase.

- The 60-tick planner stays in place. Arena allows either hero, either foe or both on each side. Fallen heroes stay down until a fresh fight.
- Hunter has Quick, Aimed and Mark. Mark costs 20 ticks and adds 2 damage per hit on one foe for the squad through the end of the round, including hits on the marking tick. A living Hunter reveals later attack times during planning. Without Hunter only immediate attacks are shown.
- Brewer has Quick, Bomb (30 ticks, 4 damage to enemies on or adjacent to a chosen hex) and Salve (20 ticks, restore 4 HP to one living hero before damage). Two bombs and two salves per fight stand in for camp supplies.
- The moss-backed boar rushes up to two hexes in a straight line and strikes adjacent heroes. The hollow deer tries to leave melee and sends insects at the weakest hero within three hexes.

### Milestone 3 built defaults

These are the calls milestone 3 made where the PRD left numbers open. All live in `src/fight/rules.ts`.

- Open arena: a hexagon of 37 meadow hexes, no rocks, no fog. Heroes start on the south edge, creatures five hexes off to the north (since flat-top hexes, the lower left and upper right edges). The setup card picks any heroes and any of the six creatures; glow beetles always come as a swarm of three.
- Heroes: Hunter 12 HP, Brewer 12 HP, Spotter 10 HP with sight 6. The Spotter has a Sling (20 ticks, 2 damage, range 6) and a Javelin (40 ticks, 4 damage, range 7). Mark has range 5. Bomb range is 4 and lands after moves on its tick, like every action, so a foe that moves out of the blast on that tick escapes. Salve reaches 2 hexes, itself included, and a salve on a hero who has moved out of reach by its tick finds nobody.
- Hits are worked out in this order: cover halves a ranged hit (rounded up), armor takes its share off (to a least of 1), a beetle swarm adds its bonus, and the Hunter's mark adds 2 to any hero hit on the marked foe.
- Creatures (attack damage eased after playtests; hit points unchanged): moss-backed boar 10 HP (rush and gore for 2), hollow deer 8 HP (insects for 2 from up to 3 hexes), moss boar 14 HP with armor 1 (gore for 2, then paws the ground and tramples a line of three hexes for 3 a round later), vine snake 7 HP (lash for 2 from up to 2 hexes), puffcap 5 HP (nip for 1, bursts for 2 on its hex and the six round it when it dies), glow beetle 3 HP (bite for 1, 2 while another beetle stands next to the victim).
- The Hunter reveals every foe attack and its tick in the foe's lane while he lives. Foe moves stay hidden. Without him only attacks starting at tick 0 show.
- The vine snake did not hide in milestone 3; milestone 4 added that (below).

### Milestone 4 built defaults

The calls milestone 4 made where the PRD left numbers and rules open. The numbers live in `src/fight/rules.ts` (`LIVING` and `AI.hideBonus`).

- Roots: entering a root hex costs 10 extra ticks, for heroes and creatures. A Dash pays for each root hex it crosses. The move still lands on its first tick and the drag is paid after it.
- Spore patches: a unit standing in one as the round ends takes 2, heroes and creatures alike. Passing through is free. Puffcaps are immune. Creatures avoid ending a round in a patch.
- Vines: block sight and shots but not walking. Every hero's kit gets Cut (20 ticks): hack down the vines on an adjacent hex, which become open cut vines for the rest of the fight. A Cut works on its tick, after moves and before shots land.
- The vine snake hides: while it stands in vines only a hero on a neighboring hex can see it, so it cannot be aimed at. Striking exposes it until a round passes without it attacking, and cut vines expose it at once. The Hunter still reads its attacks in its lane. It prefers to lash from vines within range.
- Retreat (20 ticks, every hero's kit): plannable only from a hex on the board's rim (inside a corpse, since milestone 13, from a doorway hex). If the hero is still standing on its first tick, the whole squad pulls out and the fight ends as retreated. A hero felled on that tick does not get away, and a fight won on that tick stays won. The fight only reports the outcome; the overworld (back to camp) and the corpse map (out of the chamber) decide where the squad goes.
- Test field: the setup card offers a living-terrain field of the same 37 hexes, with roots up the left, spores in the middle and a vine thicket on the right that hides the snake in the second creature slot.

### Milestone 5 built defaults

The calls milestone 5 made where the PRD left numbers and rules open. The map and its numbers live in `src/overworld/map.ts` (`OVERWORLD` and the text layout); the walking and fight rules in `src/overworld/world.ts`.

- The map is 7 hexes wide and 9 tall, 63 hexes, drawn as text in `map.ts`. Camp is on the south edge, the Mossback hill on the north edge, your wilting garden to one side and a forest edge across the middle. Boulders and pools block walking; everything else is open.
- Fog lifts by a plain circle of the leader's sight range (Hunter and Brewer 4, Spotter 6) and stays lifted. The leader can walk only over hexes it has seen. There are no sight lines on the overworld.
- Tapping a seen hex walks the leader there along the shortest path, one hex every 170 ms. Followers stand on the leader's trail, one more hex back each. A tap on the fog says so and does nothing. Paths go round beasts that are still there; a beast is walked into only when it is the tapped hex, and the walk stops one hex short and the fight starts.
- Three beasts wait at set spots: a young moss-backed boar near camp (7 HP), a young hollow deer at the forest edge (6 HP) and a full-grown boar below the hill (10 HP). The two young ones are weaker so a lone Hunter who only stands and shoots Aimed then Quick wins; the first fight is the first Hunter-only fight and the PRD wants it near a sure win.
- A fight is an open 37-hex field, as in the test arena, with the whole squad. Heroes keep their wounds from fight to fight. A hero who falls is out of the squad for good. When the leader falls the next hero in the squad leads.
- Retreat from a fight sends the squad to camp and the beast stays. A fight called off after 20 rounds leaves the squad where it stood and the beast waiting. Losing with nobody left ends the run with a Game over card and a restart.
- Camp is a placeholder card until milestone 6. Walking onto the camp hex, or a retreat, lands there and heals everyone fully; the game opens there too. It has a test squad picker (any mix of the three heroes) and, for more than one hero, a leader picker. Picking either resets the squad to full health. The picker stands in for hero recruiting and goes when camp is built.
- A Hunter leader shows paw-print tracks on beasts that are hiding up to 2 hexes past the edge of the fog. Other leader perks wait for the Mossback map.
- The Mossback hill asks to enter when the leader steps onto it. Without the Brewer in the squad the prompt only says the squad is not ready. With the Brewer it offers Enter, which for now opens a stub card that sends the squad back out; the corpse map is milestone 8. The wilting garden is a landmark with a line of text; the hook scene is milestone 11.
- Nothing was saved in this milestone; saving came in milestone 7 (below).

### Milestone 6 built defaults

The calls milestone 6 made where the PRD left numbers and rules open. The numbers live in `src/camp/items.ts` (`CAMP`, `WEAPONS`, `ARMORS`) and the weapon shots in `src/fight/rules.ts`.

- Camp is its own screen, and the game opens there with only the Hunter. The squad leaves from it and every way home lands back on it: walking onto the camp hex, the Camp button there, a retreat, or a lost fight. Everyone heals fully on arrival.
- The starting stockpile is 4 amber resin, 3 spore sacs, 2 sinew, 2 bone and 3 moss, with every piece of gear below. No artifacts yet.
- Weapons swap a hero's shots and belong to one hero. Hunter: Hunting bow (Quick, Aimed) or Short bow (Snap 15 ticks, 2 damage, range 3; Steady 35 ticks, 4 damage, range 4). Brewer: Gnarled staff (Quick) or Blowgun (Dart 10 ticks, 1 damage, range 5). Spotter: Sling and javelins, or Heavy javelins (one throw, 50 ticks, 5 damage, range 7). Since Dec 17 each hero holds a melee and a ranged weapon: see "Two weapon slots and targeting".
- Armor is shared stock, worn by one hero at a time. Field clothes are always there (no bonus). Padded hide adds 2 hit points. Bark plate takes 1 off every hit (to a least of 1) and takes 2 hit points away.
- The Brewer's kit is up to 4 flasks. A bomb uses 1 spore sac and a salve 1 amber resin, taken from the stockpile when the squad leaves. Flasks not used come back as resources when the squad gets home, and they carry from fight to fight on the overworld.
- Each hero can go out or stay, and one of those going leads (at least one hero always goes). Level shows as 1, the path as none yet, and the three item slots as empty until milestones 8 and 12 fill them.
- The crafting goal is the Ember spear: 3 sinew, 2 bone, 2 moss and 2 amber resin. It can be pinned, and camp shows what is missing. The guest hut cost 8 amber resin (milestone 12 made it 12). Both buttons stayed off until milestone 12.
- A fallen hero leaves the roster for good and their armor goes back to the stockpile. If every hero who went out falls and nobody waits at camp, the game is over with a restart. Test recruit buttons add the Brewer and Spotter until milestones 11 and 12 replace them.

### Milestone 7 built defaults

The calls milestone 7 made where the PRD left rules open. The save lives in `src/save/save.ts`; `src/App.tsx` writes it.

- One slot in the browser's local storage under `gardener-of-giants-claude/save`. The save is the whole game as plain JSON: camp, the overworld (squad, wounds, fog, beaten beasts), whether the squad is out and whether a fight is waiting. A save that cannot be read, or has another version number, is ignored and the game starts fresh. If storage is blocked the game plays on without saving.
- Save points: every change at camp, every return to camp, the moment the squad leaves camp, the moment a fight starts and the end of each fight. Walking itself is not a save point, so closing the tab on the map puts the squad back where it was at the last one. Chamber entry in a corpse is a save point too, but the corpse map is milestone 8; it will call the same save.
- A fight is never saved halfway. The save written when it starts says that fight is waiting, with its beast and seed, so closing the tab at any point inside it brings you back to the start of that fight, with the same wounds, flasks and foes, and the same seed so it plays out the same way.
- A death is saved the moment the round that causes it is worked out, before its replay plays. The fallen hero leaves the squad and the roster, their armor goes back to the stockpile, and a reload starts the waiting fight again without them. If everyone who went out has fallen, the save is rewritten as the squad being at camp with no fight waiting, with whoever stayed at camp still on the roster. If nobody is left at all the save holds an empty roster and a reload shows Game over.
- Game over and its restart come from milestone 6. Start again now erases the save. Camp also has a New game button, with a second tap to confirm, so a tester can start over without losing everyone first.

### Milestone 8 built defaults

The calls milestone 8 made where the PRD left numbers and rules open. The map and its numbers live in `src/corpse/mossback.ts` (`MOSSBACK`, the two text grids, the chambers and the finds); the rules in `src/corpse/corpse.ts`.

- The Mossback is one map, 13 hexes wide and 25 tall, drawn as two text grids: one gives each hex its chamber, the other its ground. Walls are dense growth at the belly, flank and hump, rib ridges across the ribs and glistening flesh round the heart, so the body shows itself as the fog lifts. Floors go from meadow, fern and moss at the belly to vein tunnels and a beating floor (it pulses) at the heart.
- 11 chambers in the five zones, laid out as a tree, so each fight has to be passed to go deeper. Belly: Belly mouth (the entry and the way out), Fern hollow (Thicket), Sap seep (Grove, a dead end). Flank: Log slope (Thicket), Moss shelf (Bloom), Lynx run (Thicket). Ribs: Rib ridge (Memory node), Vent gap (Spore vent). Heart: Vein tunnels (Grove), Heart hollow. Hump: Hump lookout. The lookout can only be reached through the heart hollow.
- Fog follows clear sightlines from the whole squad. Entering an area never reveals it wholesale.
- Fights start the moment the leader walks into a chamber where something waits. Fern hollow: a moss boar. Log slope: a puffcap and a swarm of glow beetles. Lynx run and Heart hollow shipped with stand-ins (a vine snake and a moss boar with a puffcap); milestone 10 replaced them with the moss lynx and the strangler orchid. Only Log slope is automatic (milestone 9). A win clears the chamber for good and stows its loot. A retreat, or a fight called off as a draw, pulls the squad back to the last hex it stood on outside that chamber, and the creatures wait.
- The leader strikes first in every fight, on the overworld too: its first hit of the fight does 2 more (`FIGHT.leaderFirstStrike`). This stands in for "acting first on the first turn", which simultaneous rounds have no clean way to do.
- Leader perks inside: a Hunter leader sees paw prints on chambers where something waits, up to 2 hexes past its sight. A Brewer leader finds 1 more of a Grove's herb (the resin in the Sap seep and the moss in the Vein tunnels).
- Walk onto a deposit to collect it. Resin, sap, moss, bone, spores and luminous fungus all convert into usable supplies. A carried fungus extends tracking range.
- Each hero has 3 item slots. A find goes to the leader's first free slot, then the other heroes', then the run pack. From the Items sheet (a side panel on desktop) any find can be handed to a hero with a free slot or put in the pack. Only slotted items work: sweet sap heals its carrier 4 when used, and a glowing fungus lights the way. Items a fallen hero carried are lost; if the whole crew falls, the pack is lost too.
- The current terrain rules under Corpse map and fog supersede the original vent, bloom and memory encounters.

- The lookout retains the discovery of the giant.
- Walking out: step onto the belly mouth (or tap Walk out, which walks there) and confirm. Everything carried goes into the stockpile at once, resources as counts and story items (the bone tool, the glowing fungus) as artifacts, and the squad stands on the hill on the overworld. Cleared chambers, taken finds and the fog stay as they are for the next visit, which starts at the mouth with empty slots. A squad that has been inside can go back in without the Brewer, so a lone survivor can still finish.
- Saving inside: on walking in, on entering any chamber, when a fight starts, after each fight, and on walking out. Walking inside a chamber is not saved. The save keeps the corpse beside the overworld, and a save from milestone 7 still loads.

### Milestone 9 built defaults

The calls milestone 9 made where the PRD left numbers and rules open. The numbers live in `AUTO` in `src/fight/rules.ts`; the planner and the warning rule in `src/fight/autoplay.ts`; the screen in `src/ui/FightScreen.tsx`.

- Which fights run on their own is a flag on the fight (`auto` in `ChamberFight`). Only the Log slope Thicket has it. The first Thicket (Fern hollow), the lynx run and the heart hollow are manual, and so is every overworld fight, including the later beasts. Flipping one is a one-word edit. A save that comes back inside an automatic fight starts it again as automatic, even if the player had taken it over.
- An automatic fight plans every round for the heroes, leaves that plan on the board for 1.2 seconds (with its ghosts and lanes visible, or press Play now), plays the round, rests 0.7 seconds and plans the next. The player cannot edit the plan while it runs; they can inspect hexes as usual.
- Two stances. Aggressive is the milestone 3 to 8 test planner: it walks up to the foes, uses the whole kit, and salves when an ally is missing 4 or more. Careful keeps space: a hero steps back (up to twice) when a foe is within 2 hexes, never walks up to a foe within 2 hexes, avoids spore patches and salves at 3 or more missing. Aggressive is the default. Careful wins more often (a lone Hunter beats the Fern hollow boar every time instead of half the time), so the stance is a real choice about how much risk to take, not only a name.
- Pull back, per hero: the hero keeps clear of the foes (steps away from them) and only salves; it never shoots. Retreat: every hero heads for the nearest hex on the board edge and retreats as soon as one stands on it. The fight reports the usual retreated outcome, so a corpse fight walks the squad out of the chamber (milestone 13: inside a corpse the nearest hex is a doorway).
- Step in holds the next planned round for the player: the plan is filled in as a starting point, the full manual kit shows (so a flask can be thrown), and after Go the fight goes back to automatic. Use item means the Brewer's flasks in this way; sweet sap is still used from the Items sheet outside fights. Manual takes the fight over for good, keeping any plan on the board. A fight that started automatic offers an Auto button to hand it back.
- The health warning stops the fight before a round is planned when a living hero is at or below 40% of their hit points (`AUTO.warnShare`), or when a hero has just fallen. It offers Keep watching, Pull back (only for a hurt hero, and only with someone else still standing) and Take over. One answer covers every hero in trouble at that moment, and a hero is warned about once as hurt and once if they fall anyway. A squad that arrives at an automatic fight already hurt gets the warning before round 1.
- Balance: with the plain planner on either stance, the Hunter and the Brewer win Log slope at least 90% of the time from full health or from half, and a lone Hunter or Brewer does too (checked over 60 seeds each in `tests/auto.test.ts`). The fight is easy by design, a small skirmish a later Thicket can hand to the squad.
- The test arena's setup card has an Automatic fight tick, so any field and any mix of heroes and creatures can be watched.

### Milestone 10 built defaults

The calls milestone 10 made where the PRD left numbers and rules open. The creatures and every number are in `src/fight/rules.ts` (`UNIT_KINDS`, `ACTIONS`, `AI`, `LIVING`, `ARENA`); the creature plans in `src/fight/ai.ts`; the two fields in `src/fight/testFight.ts`; the chambers in `src/corpse/mossback.ts`.

- Both fights are manual, and the Lynx run and Heart hollow stand-ins are gone. They are real chambers of the corpse and also fields in the test arena (Moss run and Heart hollow in the setup card, with a preset each).
- **The moss lynx** has 16 hit points and sees 5. It lies in moss (a moss bank now hides a creature that hides, the way vines do) and is seen only when it moves, when it attacks or crouches, or when a hero stands next to it. It stalks: from far off it creeps toward its target, preferring moss, and holds about 3 hexes out. Each round within that distance it crouches with a 60% chance. The crouch is a wind-up the squad can read a round ahead: it marks the hex of its target and every hex round it. Next round the pounce lands on the marked hexes for 4, after moves, so a Dash out of them is enough. After the pounce it closes in and claws for 2, and next to a hero it may crouch again (30% a round). The Hunter's lane shows its crouch a round early, like any wind-up. The Lynx run drops lynx sinew and a lynx claw (1 sinew, 1 bone).
- **The strangler orchid** has 26 hit points, never moves and has no armor. Each round it plans, in order: the lash it drew back last round lands first (4 damage, on the hexes round the hero it drew back at); it feeds if it is missing 4 or more and any root lives; it thorns the nearest hero within 2 hexes (2 damage, as often as its lane has room); and it draws a vine back at the nearest hero within 6 hexes, unless a lash is landing this round. So the squad gets a quiet round between lashes. A Dash out of the marked hexes dodges a lash; a Step does not.
- **Feeding roots** are three separate units of 5 hit points that never act. Shots, bombs and the Hunter's mark can all target them. The orchid's Feed heals it 3 for every root that still lives, once a round at most, so with all three roots up it heals 9 and shooting the orchid alone does not keep up. With every root cut it never feeds. The roots wither the moment the orchid falls, so the fight ends when the orchid does (`partOf` in `UNIT_KINDS`).
- **Pollen** is three clouds on the beating floor. Anyone in a cloud as a round ends takes 2, heroes and the orchid's roots alike, the same way as a spore patch. The clouds drift one hex east at the end of each round and come back in at the west edge of their row, so the clouds on the board while the squad plans are the clouds that hurt at the end of that round. A dashed amber outline shows where they will be a round later (`pollenNext`). The wind and the clouds are set by the fight board (`wind` on the fight state), so no other fight drifts anything.
- Winning stows three resin and fibres worth two sinew.
- The heroes' automatic planner learned three things for these fights, so the plain-planner test still has a fair opponent: it dodges a marked hex with a Dash when a Step cannot get clear, it only marks a foe when a shot fits after the mark, and while any feeding root is in sight it shoots the nearest root before anything else (and walks toward one it cannot reach). It still does not choose when to dodge, so it is a gentler opponent than a person who skips dodges to keep shooting. Since Dec 29, 2026, the squad on its own and its companions hold to roots first too: with a root in sight they shoot or go for it, pulling out included, and take a root with a clear line first, since a shot through the orchid hits the orchid. The squad goes round living creatures and strikes through one only when there is no other way. A companion still hits the orchid when it can get at no root from where it stands or a step away.
- Balance, over 100 seeds with the plain planner: the Hunter and the Brewer win the Lynx run every time from full health in about 2.5 rounds, losing about 3 of their 24 hit points; a lone Hunter or Brewer wins 58% of the time and loses the hero the rest. They win the heart hollow every time in about 5 rounds with the planner dodging every lash and losing about 2 hit points. With the dodges turned off the pair still wins but loses about 16 of its 24 hit points, and a lone Hunter dies every time, so ignoring the tell is what costs. A lone survivor who dodges well can win it in about 13 rounds. With all three heroes it ends in about 3 rounds. After the last root falls the planner finishes the orchid within 5 rounds.
- The test arena can fight either creature on any field. The orchid always brings its three roots, as the glow beetles always come in a swarm of three, and the arena has room for 15 creature starts.

### Milestone 11 built defaults

The calls milestone 11 made where the PRD left rules and numbers open. Every line and the journal's text are in `src/story/story.ts` (`MOMENTS`, `FIELD_NOTES`); where each pause fires is on the chambers in `src/corpse/mossback.ts` (`enterMoment`, `winMoment`, `featureMoment`); the screens are `StoryCard.tsx`, `Journal.tsx`, `OverworldScreen.tsx` and `CorpseScreen.tsx`.

- The hook is due once any overworld beast has been beaten and the Brewer is not on the roster. It then sends the first walk to camp by the wilting garden: tapping camp (or any path to it) walks the squad to the garden hex first. Stepping onto the garden hex with the hook due, from any direction, plays the scene. A retreat after the first win goes straight home and skips the scene, which waits for the next walk home. A save that already has the Brewer on the roster never plays it.
- The scene is one card with three lines (Brewer, Hunter, Brewer) and one button. The Brewer then joins the roster, the squad on the map (full health, level 1, with camp's gear handed out on the next outing) and the going list, so camp has the pair ready to equip. The squad carries on home, and camp's welcome line says so. The game is saved at that moment.
- The Brewer's Test recruit button is gone. The Spotter's stays until milestone 12.
- A present hero can make a short first-time observation while exploring. The log keeps it without opening a dialogue. Keep the lookout reveal and the Brewer recruitment scene.

- Pauses inside the Mossback are remembered in the corpse's `done` list (`moment:<id>`; the lookout keeps its old chamber-id mark so a milestone 8 save does not replay it). The hook and the warm ground are remembered in the new `story` part of the save. Entering a chamber is already a save point, so a pause is saved with it.
- The journal is a modal sheet opened from the top bar's Journal button on every game screen except inside a fight. It lists eight creatures in order: the boar, the deer, then the moss boar, vine snake, puffcap, glow beetle, moss lynx and strangler orchid. Each entry has a sketch slot (the creature's sprite), name, hit points, where it lives, a field note and the tactic from `UNIT_KINDS`. A feeding root is written up with the orchid.
- A creature enters the journal the first time the squad sees it: a beast on the overworld when its hex leaves the fog, a foe in a fight once it passes the same sight and hiding rule the board uses (so the lynx is written up only when it moves, attacks, crouches or a hero is next to it). The test arena writes no entries. A short notice names each new entry. The journal is saved with the next save point.
- Saves: a new `story` field holds `seen` (moments shown on the map) and `bestiary` (kinds in order seen). A save without it loads with an empty story, and a damaged one keeps only what it can read, so the save version did not change.

### Milestone 12 built defaults

The calls milestone 12 made where the PRD left numbers and rules open. Experience, levels and paths are in `src/camp/levels.ts` (`XP`, `PATHS`); the garden, hut and spear numbers in `CAMP` in `src/camp/items.ts`; burning in `BURN` in `src/fight/rules.ts`; the log targets in `src/log/log.ts`.

- **Experience:** a won fight pays every hero still standing for each foe that fell: boar 2, hollow deer 2, moss boar 4, vine snake 3, puffcap 2, glow beetle 1, moss lynx 6, strangler orchid 10 (its feeding roots give nothing). A hero who walks out of the Mossback with the squad earns 1 for each find or drop carried out. Heroes at camp earn nothing. At 15 experience a hero can level up at camp, which is also when they choose their one path. Level 2 is the top level. A hero who falls is gone, experience and all. A full clear gives the Hunter about 30 from fights and 16 from carrying out, so level 2 comes around the Log slope Thicket (Hunter) and the lynx (Brewer, who joins after the first win).
- **Paths:** Tracker (Hunter) +2 hit points and Mark adds 1 more to every hit on the marked foe. Salvemaker (Brewer) salves restore 2 more and the flask cap is 5. Lookout (Spotter) sees 2 farther on the maps when leading and every shot does 1 more. Fights have no fog, so sight only matters on the overworld and in the Mossback.
- **The garden:** it sleeps until the heart is cleared and the squad has walked out, then shows development level 0. It yields amber resin once each time the squad comes home (2 at level 0, 4 at level 1), added to the stockpile and named in camp's welcome line. The first upgrade costs 2 moss, 2 bone and 1 sinew. Level 1 is the top for the MVP. A trip home counts even when the squad only stepped out of camp and back, which is the PRD's default (one yield per return, not real time).
- **The guest hut:** costs 12 amber resin (it was 8 until now) and needs the awake garden. Built, it puts the Spotter on the roster and in the going list at once, level 1, with the sling and javelins and no armor. The cost is set so that a full run brings about 10 resin (the start has 4), the hut waits for the garden's first yield, and the Ember spear's 2 resin after it takes one more trip home.
- **The Ember spear:** crafted at camp from 3 sinew, 2 bone, 2 moss and 2 amber resin into the stockpile's gear, one only, a Hunter weapon the player equips like any other. Ember jab is 20 ticks, 3 damage, range 2. Ember throw is 40 ticks, 5 damage, range 4. A hit that does not kill a moss or fungus creature (moss-backed boar, moss boar, puffcap, moss lynx) sets it burning: it takes 2 as each of the next 3 rounds ends, starting with the round it was lit. Another hit while it burns starts the count again, and the damage does not stack. Burning shows as a flame on the token and a line in the log. A creature killed by fire does not burst (a puffcap that burns to death does not hurt anyone); a hit's own kill still does. It does nothing to the deer, snake, beetle or orchid.
- **The Spotter arrives:** when the hut is built a card shows four lines (the Spotter first, then the Hunter, the Brewer and the Spotter again). Only heroes who are alive speak, and the Spotter's two lines always show. The card is remembered in the story part of the save, so a reload mid-scene shows it again and a reload after it does not.
- **The end screen:** after the arrival card, once, camp shows the end screen: the heroes and their levels, time played, fights won and the last Mossback run's length. Keep playing at camp carries on (the game stays playable and the save keeps `ending` in the story); New game erases the save and starts again.
- **The balance log:** every fight except in the test arena is logged with where it was, the creatures, the heroes who went in, the result, rounds, whether it was automatic, how many heroes fell and the hit points left. A Mossback run is the time from walking in to walking out (or the squad being lost), with the play time and chambers entered. Play time only counts while the page is showing. The log lives in its own storage key (`gardener-of-giants-claude/log`), so a restart keeps it, and it holds the newest 400 fights and runs. The debug screen compares time played with 30 minutes, the first six fights of the game with 80 to 90% and each run with 15 minutes. A save from before this milestone loads with everyone at level 1, a sleeping garden and no hut.

### After the MVP: turn order

Phil asked for Sightline's tick clock as an alternate battle system (Dec 15). It sits beside simultaneous rounds, which stay the default, and is switched on or off at camp or at the start of any fight. Built defaults: lowest clock acts next, ties to heroes; one action a turn at its usual cost; a wind-up takes at least 30 ticks and strikes when its clock comes up again, then the creature rests 60 ticks before the next; the mark lasts 60 ticks; round effects (spores, pollen, burning, the 20-round draw) still come every 60 ticks of clock time. The README's Turn order section has the details.

## Fight redesign

Phil asked for this on Dec 15, after turn order was built. It changes where and how fights are played, in milestones 13 to 23 that follow the original twelve. Milestones 13 to 17 are built (their defaults are below). On Dec 16 Phil changed the plan again: fights become an open dungeon with one leader and a turn strip. The old milestone 16 is replaced by milestones 16 to 23 below, which are still the plan. On Dec 17, after playing milestones 16 to 18, Phil asked for one fight mode with simpler controls: steps F1 to F3 below come before milestone 20.

### Rules as built in milestones 13 to 15

These describe the game as it stood after milestone 15. Milestone 16 replaced rules 1 and 2 (see "Rules from milestone 16").

1. **Fights play in place inside corpses** (later dungeons and gardens too). There is no separate arena board. Entering a chamber that holds creatures starts the fight with the heroes where they stand and the fog already lifted. The fight area is that chamber plus its doorway hexes. Leaving the chamber is the retreat. Creatures in neighboring chambers do not join.
2. **Turn order is the only fight system inside corpses** (`src/fight/turns.ts`). The simultaneous-rounds and turn-order toggle stays only for overland battles.
3. **Fight chambers get bigger; corridors stay narrow.** In the Mossback the fern hollow, log slope, lynx run and heart hollow grow, while the vein tunnels and the rib ridge stay narrow. The lynx's moss and the orchid's pollen live on the corpse map itself.
4. **Overland, the party is one token on one tile.** Meeting a beast opens a close-up battle room built from that tile's terrain plus one battle modifier from a small starting set (for example fog, mud, high grass).
5. **Later, not in the MVP:** a giant fills a whole overland tile and its battles use a bigger board. Battle-room size is a setting, not a constant.

### Rules from milestone 16 (open dungeon, one leader)

Phil asked for these on Dec 16, before more balance work. They replace rules 1 and 2 above. Rules 3 and 5 stay.

1. **Open dungeon, no fight mode.** Inside corpses there is no fight lock and no separate battle state. Creatures roam the same map, and a fight starts when they meet the party. Chambers, doorways and corridors stay as terrain only.
2. **One leader.** The player controls one lead hero. Time advances only when the leader acts, and each action costs ticks as now. Every other hero and creature acts when its ticks come up.
3. **Turn strip.** A row of portraits shows who acts next. Choosing an action previews where the leader lands in the strip before confirming.
4. **AI companions.** Other heroes are AI-controlled with a stance: follow, guard leader, hang back and shoot, or hold position.
5. **Aiming.** Tapping an enemy sets the leader's target. One-tap orders let the player give a companion a target ("focus this one") or a spot ("go here") without taking control of it. Every hero's current target is visible on the map.
6. **Swap leader.** The player can make any living hero the leader at any time, and the old leader returns to AI.
7. **Overland.** Meeting a beast overland still opens a battle room with its ground and modifier, but the room uses these same rules by default. The rounds and turn-order modes stay reachable as a test-only setting for now and are removed before the final version (milestone 23). Superseded on Dec 16: milestone 19 makes the overland a hex map with marked places and no battle rooms, so this rule is not built.

### Milestone 13: in-place turn-order fights on the current map

Uses 8, 9 and the turn-order work. Done when entering any current Mossback chamber with creatures starts a turn-order fight on the corpse map itself, and walking out of the chamber retreats.

- Fight start: heroes stay on their hexes, fog is lifted over the fight area, the fight area is the chamber plus its doorway hexes, and neighbors' creatures stay put.
- Fights inside corpses always use turn order; the toggle (camp card, in-fight button) applies to overland only and is hidden or disabled inside. Since milestone 19 nothing fights overland, so the toggle only reaches the test arena.
- Retreat is leaving the chamber, which replaces "pull back one chamber". The cleared state, run pack, saves on chamber entry and the interrupted-fight restart all follow the new in-place fight.
- The current chamber shapes stay as they are; only the test arena presets are left alone until milestone 16.
- **Tests that will need rewriting:** `corpse.test.ts` (fight start, retreat and cleared-chamber cases, which assume an arena board), `setpieces.test.ts` (lynx and orchid set-pieces started from the arena), `auto.test.ts` (automatic fights and stance, now on the corpse board), `save.test.ts` (interrupted-fight restart and save on chamber entry), `story.test.ts` (fight-triggered story moments), `turns.test.ts` (corpse cases must drop the toggle and run on the corpse board), and the corpse parts of `growth.test.ts` (experience and log after a fight).

### Milestone 13 built defaults

The calls milestone 13 made where the plan left them open. The rules are in `src/corpse/corpse.ts` (`fightArea`, `startChamberFight`, `beginChamberFight`, `applyChamberFight`).

- **The fight area** is the chamber's floor plus its doorway hexes: floor just outside the chamber, next to it, in a chamber the squad has already walked into and that holds no waiting creatures. A doorway into a chamber where creatures wait, or one the squad has never entered, is left out, so a retreat never drops the squad into another fight or past one. Any hex outside the chamber where a hero already stands (a follower further back on the trail) joins the area too. The fight's board is those hexes, with the corpse's own ground, walled in by the growth round them; open floor beyond is off the board, so nobody shoots or walks out past the doorways.
- **Start:** heroes start on their hexes on the map. Followers bunched on one hex (just inside the mouth the trail is short) spread to the nearest free hex of the area, outside the chamber when they can. Creatures start round the chamber's feature hex, not next to a hero where there is room, and a creature that hides starts on ground that hides it (the lynx lies in the run's vines until milestone 14 brings its moss). The orchid grips the feature itself, its roots on the floor next to it. The heart hollow lays its three pollen clouds on the beating floor two hexes from the orchid, clear of the heroes, and they drift east a hex a round, wrapping within the floor of their row. Fog over the whole area lifts for good as the fight starts and is saved with it.
- **Turn order only:** every chamber fight starts in turn order, and the Turn order button is hidden. Camp's Battles card says it is for fights on the land. Automatic fights (the Log slope) play turn by turn with the automatic planner.
- **Retreat:** a hero standing on a doorway hex (drawn with a dotted outline) can Retreat; inside the chamber the button says Not at a door. The squad then stands outside: the leader on that doorway (the leader's own when it stands on one, otherwise the first hero's in squad order who does), heroes already outside where they are, and heroes still inside on the nearest open floor beyond it. A fight called off after 20 rounds also walks the squad out, by the doorway nearest the leader. The creatures wait at full health, and walking back in starts the fight again.
- **After a win** the squad stands where the fight left it, and the chamber it is in counts as where it is. Loot, experience, the balance log, story moments and saves work as before.
- **Saves:** the save on walking in holds the squad where it stood and the lifted fog, so a reload starts the very same fight again (same squad, same places, same seed), minus anyone who fell before the reload.
- **Balance seen while building (for milestone 16):** with the computer playing, Hunter and Brewer win every chamber fight in place about as often as before (27 or more of 30 seeds each). A lone hero is weaker in turn order than in rounds: a lone Hunter loses the Log slope swarm almost every time, and the lynx and the orchid need the careful stance alone. The rounds-only tests that a lone survivor wins those were rewritten to check that the fight ends, or to play it carefully.

### Milestone 14: reshape the Mossback; lynx ambush and orchid pollen on the map

Uses 13. Done when the Mossback has bigger fight chambers and narrow corridors, and the lynx ambush and pollen work with no arena setup.

- Enlarge the fern hollow, log slope, lynx run and heart hollow (`src/corpse/mossback.ts`); keep the vein tunnels and rib ridge narrow. Chamber counts, zones and room types stay as the PRD says.
- Put the lynx's moss (its hiding cover) and the orchid's pollen clouds and feeding roots on the corpse map as terrain.
- Recheck fog and sight lines across the new shapes, and the doorway hexes of every fight chamber.
- **Tests that will need rewriting:** `corpse.test.ts` (chamber layout, counts, reveal and path checks), `setpieces.test.ts` (lynx ambush and orchid pollen, roots and healing), `living.test.ts` (terrain cases that set hazards up on the arena), `fight.test.ts` (sight and cover on the new shapes), `story.test.ts` (chamber ids the story keys on) and `save.test.ts` (saved chamber state).

### Milestone 14 built defaults

The calls milestone 14 made where the plan left them open. The map is in `src/corpse/mossback.ts` (two text grids), the rules that read it in `src/corpse/corpse.ts`.

- **The map** grew from 13 by 25 hexes to 19 by 41. The fight chambers are wide rooms: fern hollow 25 open hexes (was 9), log slope 29 (was 8), lynx run 35 (was 7) and heart hollow 49 (was 24). The vein tunnels are a winding path one hex wide (6 hexes) and the rib ridge stays 11 hexes, three rows deep. The other chambers keep about their old size. Chamber ids, names, zones, room types, fights, loot and story moments are unchanged, and so is the order the squad meets them.
- **Transitions** now have broad openings. Earlier single-hex curtains are retired from campaign maps.
- **Moss** grows in patches. The lynx starts on moss.
- **The orchid** grips nearby roots and releases drifting pollen when it wakes.
- **Saves** now note which drawing of the map they were made on (`MOSSBACK.shape`, 2). A corpse saved on the old map keeps everything it remembers by chamber (entered, cleared, finds taken, things done, slots and pack) and is moved onto the new map: the squad stands at the mouth, the fog is lifted over every chamber it had walked into, and a chamber fight that was waiting is dropped (walking back in starts it again).
- **Balance seen while building (for milestone 16),** 30 seeds a fight with the automatic planner. Hunter and Brewer still win all four fights every time, now losing about 0 to 1.5 hit points a fight (1.6 to 2.3 before): creatures start farther off, so the squad gets shots in first. A lone Hunter does better in the big rooms: careful, it wins the fern hollow 30 of 30 (16 before), the lynx 30 of 30 and the orchid 30 of 30 in about 11 rounds (17 before); aggressive, it wins the lynx 24 of 30 (8 before) and the orchid 21 of 30 (0 before). It still loses the Log slope swarm every time.

### Milestone 15: overland one-tile party and battle rooms with modifiers

Uses 13. Done when the party is a single token on the overland map and meeting a beast opens a battle room built from the tile's terrain and one modifier.

- One overland token for the whole squad; leader and followers apply only inside corpses and rooms.
- Battle room builder: terrain by tile type plus one modifier from a small starting set (fog, mud, high grass; **Default**). Room size is a setting.
- The simultaneous/turn-order toggle still applies here.
- **Tests that will need rewriting:** `overworld.test.ts` (leader and followers, encounters, retreat), `auto.test.ts` and `camp.test.ts` (setups that use the old overworld party), `save.test.ts` (overworld party and fight saves), `story.test.ts` (overworld story triggers) and `board.test.ts` (any board size assumptions).

### Milestone 15 built defaults

The calls milestone 15 made where the plan left them open. The rooms are built in `src/overworld/room.ts` (`ROOM`, `roomFor`, `newRoomFight`); the overworld rules are in `src/overworld/world.ts`.

- **One token.** The overworld state keeps only where the squad stands (the trail is gone, and a save from before drops it on load). The token draws the squad's heroes side by side, the leader first. The squad sees as far as its farthest-sighted hero (gear included), and any Hunter in it reads tracks, whoever leads. The leader is still picked at camp: it leads inside the Mossback and strikes first in every fight, a room included.
- **Battle rooms** are a hexagon of radius 3 (37 hexes, the size of the old open field). Room size is `ROOM.radius`, and a beast can carry its own size (`Encounter.roomRadius`) for the giants later. Heroes start along the south edge and the beast across the north, as on the old field. Retreat is from the rim.
- **Terrain by tile:** a meadow tile gives a meadow room with two single fern hexes and one boulder; a fern tile gives two fern brakes (a hex and its neighbors) and a boulder; a moss tile gives three moss banks and two boulders. Boulders never land on or next to a start hex, and every open hex stays reachable. The ground under the beasts changed to show this off: the deer by the forest edge stands in ferns and the boar below the hill on moss; the boar by camp stays on meadow.
- **Modifiers** (one per room, rolled from the fight's own seed on a separate random stream, so a fight started again from a save is the same room): **fog** turns fight fog on and caps every hero's sight at 2 hexes (`FightState.sightCap`); **mud** lays two patches across the middle rows, each step into mud costing 10 extra ticks (`LIVING.mudDrag`), like roots; **high grass** lays three patches that give cover (half damage from shots fired from farther than a hex) and that a hiding creature could lie in. A beast can carry a fixed modifier: the boar by camp always fights in mud, which slows its charge, so a lone Hunter's first fight stays near a sure win. The fight's first line names the tile and the modifier.
- **The battle toggle** applies to rooms as it did to the open field: rounds by default, turn order from camp's Battles card or the button at the start of the fight.
- **Balance seen while building (for milestone 16),** 30 seeds a room with the automatic planner, aggressive. The Hunter and the Brewer win every room against all three beasts in both systems. A lone Hunter wins every room against the young boar and the deer except the deer in fog in rounds (27 of 30); against the full-grown boar below the hill it wins every room in turn order, and in rounds every room but fog (16 of 30, losing about 8 hit points a win). Fog is the hard modifier.

### Milestone 16: open dungeon and leader time in the Mossback, with the turn strip

Uses 13 to 15. Done when you walk the Mossback with one leader, the other heroes follow as AI companions, time moves only when the leader acts, creatures roam and a fight begins when they meet the party (no fight lock, no chamber fight state), and a turn strip shows who acts next with a preview of where the leader lands before confirming.

- Replace the chamber fight state (`startChamberFight`, `beginChamberFight`, `applyChamberFight`, `fightArea` and the exits and left outcome) with open-map play. Creatures get their own ticks and start from their chamber positions; sleeping or hiding ones still wait until the party comes near (**Default**).
- Companions use "follow" as the only stance in this milestone.
- **Tests that will need rewriting:** `corpse.test.ts`, `turns.test.ts`, `setpieces.test.ts`, `mossbackWalk.ts` (`reachFight`, `walk`), `growth.test.ts` (balance log checks that read fight results) and `camp.test.ts` where it enters a chamber fight. Add a test file for the turn strip preview.

### Milestone 16 built defaults

The calls milestone 16 made where the plan left them open. The rules are in `src/corpse/dungeon.ts` (`DUNGEON` holds the numbers), the screen in `src/ui/CorpseScreen.tsx`.

- **One clock for the whole map.** Inside a corpse every hero and every creature sits on one turn-order clock (`src/fight/turns.ts`), kept in the corpse's save as plain data (`CorpseState.dungeon`). It is made fresh each time the squad walks in, with every creature of a chamber not yet cleared at its place and at full health. Spore vents sting a hero who steps onto one (1 damage, never below 1, as before) instead of every round; pollen still hurts each round. A chamber's creatures carry ids like `b:mossBoar`.
- **Leader time.** The dungeon waits on the leader's turn. Tapping a hex walks the leader a step at a time; after each step everyone else plays their turns, in clock order, until the leader's comes up again. Out of a fight this runs at walking speed; in a fight each creature and companion turn shows for a moment so a phone can follow it. The leader can step onto a companion's hex and they swap places.
- **Companions follow.** Away from a fight the first companion keeps next to the leader, the second within two hexes, and so on. In a fight a companion plays by the automatic planner against the creatures that are awake, but walks back toward the leader once it is more than 4 hexes away (`DUNGEON.leash`).
- **Creatures roam and wake.** The moss boar and the glow beetles wander their own chamber (a step on 30% of their turns); the puffcaps, the lynx and the orchid lie still and take no turns. A chamber's creatures wake together, which is the fight starting: when a hero walks into their chamber, when one sees a hero (a wanderer by its sight, a sleeper only 2 hexes off with a clear line), or when one is hurt. On waking their clocks come up no sooner than the leader's, so the leader always acts first, and the leader strikes first (+2) in a fight that starts while no other is under way.
- **No fight lock.** Awake creatures hunt by their usual AI but follow the squad at most 3 hexes out of their chamber (`DUNGEON.chase`). There is no Retreat button: walking away is the retreat. Once none of a chamber's creatures has seen a hero for 120 ticks (`DUNGEON.loseTicks`) they give up, go back to their places at full health and sleep, and the orchid's pollen goes back to where the map has it. When the last creature of a chamber falls the chamber is cleared and its loot stowed, as before. Two chambers can be awake at once.
- **The turn strip** shows the next six turns of the heroes and of any creature that is awake (creatures asleep elsewhere are left off), each with its portrait, the leader outlined. Picking an action previews the strip after it: the leader's next turn is marked "you land here", the strip scrolls to it and runs past six turns when it has to, and the hint says how many turns come before it. Tapping the action again, or Go, confirms. Enter confirms and Escape clears on a keyboard. The leader's own landing tick is exact; the turns of others after the first are a guess, as in turn order before.
- **Automatic fights.** The Log slope still plays itself: the leader's turns go to the automatic planner until the player taps Take over. The health warning hands control back as before.
- **Saves** happen on walking into a chamber, a fight starting, a fight ending (won or got away) and a death. A reload carries on from that point with every creature where it was; a waiting chamber fight from an older save is dropped. The dungeon is dropped when the squad walks out.
- **Companions have permadeath** (Phil, Dec 16): a companion who falls is gone, with what it carried. If the leader falls, the lead passes to the next hero.
- **Balance seen while building (for milestone 22),** 12 corpse seeds a fight, the automatic planner leading, walking in from the mouth with the earlier fights won at once. Hunter and Brewer win all four fights every time, losing about 0.3 hit points at the fern hollow and log slope, 2.2 at the lynx run and 1.7 at the heart hollow. A lone Hunter wins the fern hollow 12 of 12 (losing about 8.5), the log slope 2 of 12, the lynx run 3 of 12 and the heart hollow 9 of 12. In a full run the companion's planner sometimes wastes its shots on doorway vines and spends its bombs early; a lone Hunter in the vein tunnels cannot see the orchid's roots behind it, so the set-piece test that a lone survivor wins the orchid now checks only that the fight ends.

### Milestone 17: aiming and one-tap orders

Uses 16. Done when tapping an enemy sets the leader's target, a companion can be given a target ("focus this one") or a spot ("go here") with one tap and without taking control, and every hero's current target is drawn on the map.

- **Tests that will need rewriting:** `turns.test.ts`, `kits.test.ts` and `living.test.ts` (target choice in actions); new tests for orders and the target overlay.

### Milestone 17 built defaults

The calls milestone 17 made where the plan left them open. The rules are in `src/corpse/dungeon.ts` (`setAim`, `sendTo`, `clearOrders`, `orderOf`, `heroTargets`), the planner's part in `src/fight/autoplay.ts` (`AutoOptions.focus` and `hold`).

- **Aims and spots are saved with the dungeon** (`DungeonState.aims`, hero id to creature id, and `spots`, hero id to hex). The leader's target is its aim, so a leader swap in milestone 18 carries it over. A companion has an aim or a spot, never both: giving one replaces the other. Orders cost no ticks and can be given on anyone's turn.
- **Tapping a creature** the squad can see aims the leader at it (tap it again to clear, or Escape). Shots and marks go there while it is in reach; out of reach the nearest one in reach is hit, as before. In an automatic fight the planner leading the squad goes for the aim too.
- **One-tap orders:** tap a companion, then a creature ("focus this one") or a seen open hex ("go here"); tap the companion again to call it back. With a focus the companion's planner marks that creature, throws only bombs that catch it, shoots only it, and walks toward it when no shot reaches. A focus ignores the leash and works on a sleeping creature too, so a companion can open a fight. Sent to a spot, a companion walks there (ignoring the leash) and, in a fight, holds it: it shoots, marks, bombs and salves from there and steps only to get off a hex marked for a strike.
- **When orders end:** an aim when its creature falls or its chamber gives up and goes home; a spot when the companion reaches it with no fight under way, or when the last fight under way ends; everything a hero was told when it falls.
- **Every hero's target on the map:** a bold dashed line from the hero to the creature the player picked for it, or to a flag on its spot. In a fight, a hero without an aim gets a faint dotted line to its own pick: the leader's is the creature its first shot would hit (the nearest in reach), a companion's the creature its planner would shoot or mark next. Creatures the squad cannot see get no line. The companion being given an order has a dashed ring.
- **Tapping a companion** no longer swaps places with it (a walked path through it still does).

### Milestone 18: companion AI stances and leader swap

Uses 16 and 17. Done when each companion can be set to follow, guard leader, hang back and shoot, or hold position and behaves that way in a fight, and any living hero can be made leader at any time with the old leader returning to AI.

- **Tests that will need rewriting:** `turns.test.ts` (auto heroes now follow stances), `setpieces.test.ts`, `camp.test.ts` (leader choice before an outing), and the automatic-fight tests in `fight.test.ts` that assume the old autopilot.

### Milestone 18 built defaults

The calls milestone 18 made where the plan left them open. The rules are in `src/corpse/dungeon.ts` (`COMPANION_STANCES`, `setStance`, `stanceOf`, `makeLeader`, `DUNGEON.guardLeash`), the planner's part in `src/fight/autoplay.ts` (`AutoOptions.stances`, one stance per hero).

- **Stances are saved with the dungeon** (`DungeonState.stances`, hero id to stance, and `posts`, hero id to the hex a holder holds). A companion with none follows. Like aims and spots they last while the squad is inside; walking out and back in starts everyone on "follow" again.
- **Follow** is milestone 16's companion: close behind the leader, in a fight the automatic planner, aggressive, back toward the leader once more than 4 hexes off.
- **Guard leader** keeps next to the leader (`DUNGEON.guardLeash`, 1 hex) in a fight and out of one. In a fight it stands its ground like a hero sent to a spot and shoots the creature it sees nearest to the leader first; when no shot reaches that one it shoots whatever it can reach, and when nothing is in reach it walks back next to the leader.
- **Hang back and shoot** trails a hex farther than "follow" away from a fight. In a fight it plays the careful stance: it never walks up closer than 2 hexes to a creature, steps back when one comes that close, and heals sooner.
- **Hold position** stays on the hex it stood on when told, while the leader walks on. In a fight it shoots, marks, bombs and salves from there, steps off only to dodge a strike, and walks back once nothing needs doing.
- **Orders still come first.** A focus or a spot (milestone 17) runs over the stance; once it ends the companion goes back to its stance. Picking a stance drops the companion's order, so the new stance shows at once. A companion told to focus while hanging back stays careful.
- **The panel.** Tapping a companion (on the map, or its row in the squad list) opens a row under the hint: the four stances, the current one lit, then Lead and a close button. A tap on a creature or a hex still gives the order, as in milestone 17. Stances cost no time and work on anyone's turn. On a phone the squad list hides while the row is open, so the board keeps the squad in view.
- **Leader swap.** Lead makes that companion the leader at once, on anyone's turn and at no cost in time; the player steers it when its own turn comes up. The old leader goes back to AI with its own stance ("follow" unless it was given another; a holder holds where it stands). Aims stay with the hero that had them: the old leader goes on with its target as a focus, and the new leader keeps a focus it had as its target. A spot the new leader was sent to is dropped. The squad's place moves to the new leader: its chamber counts as entered, and a find or a feature under it counts as stepped on (standing on the mouth does not ask to walk out). The new leader stays the leader after the squad walks out, until camp picks one for the next outing. The swap is saved at the next save point, like an order.
- **What stayed:** the leader first-strike bonus still goes to whoever leads when a fight starts. The leader choice at camp, battle rooms and the automatic fight on the Log slope are unchanged, so the tests named above did not need rewriting; the new tests are in `tests/stances.test.ts`.

### Milestone 19: overland with marked places and no fights

Phil's idea, Dec 16, replacing the old milestone 19 (overland battle rooms on the new rules). Reworked on Dec 17 after Phil played a waypoint-graph build: the overland stays a hex map. Uses 15 to 18. Done when the overland is a hex map with its places clearly marked, you can walk it, and nothing on it fights you.

- The overland stays a hex map at the normal hex size. No beasts roam it and no battle rooms open there. The party is still one token, and tapping a hex walks it there.
- The wilting garden is one hex. Every hex with something to do (camp, the garden, the Mossback) is highlighted so it reads apart from plain terrain. The hill is the Mossback and is labelled so. The forest edge is gone: it had nothing to do.
- Later stages bring battles and exploration at the scale of giants and megafauna, and the hex scale may one day hint at that. Nothing about scale is built now, but the hex map code stays general so a bigger map can reuse it.
- The Mossback still asks to enter, and it stays locked until the Brewer has joined (the hook moves, see milestone 20).
- The overland battle rooms (`src/overworld/room.ts`, battle modifiers, the overland retreat) are deleted in this milestone (Phil, Dec 16: remove the old overland code as soon as nothing depends on it). If something else still imports a piece of it, such as the test arena or the room lab, that piece stays until milestone 21 moves those tools to the new presets, and the milestone says which. The rounds and turn-order fight modes are separate and stay until milestone 23.
- The hook: the first overland win no longer exists. Phil's decision, Dec 16: it is replaced by the garden win, which gives you the party member (milestone 20). Until milestone 20 lands, use the smallest stand-in (**Default**: the scene plays on the first walk to the wilting garden hex, and milestone 20 replaces it).
- **Tests that will need rewriting:** `overworld.test.ts` and `room.test.ts`, the hook tests, and the save tests that hold overland fog and beaten beasts.

### Milestone 19 built defaults

The calls milestone 19 made where the plan left them open. The map is in `src/overworld/map.ts` (`OVERWORLD`, the text layout, `buildHexMap`), the rules in `src/overworld/world.ts`, the screen in `src/ui/OverworldScreen.tsx` and `OverworldOverlay.tsx`.

- **The map** is the milestone 5 map, 7 by 9 hexes, with the beasts and the forest edge turned into plain ground. Places are letters in the text layout (`C` camp, `G` the garden, `M` the Mossback). `buildHexMap(layout, cols, rows, places)` builds any layout with any places, so a later map can reuse it.
- **Marked places.** A place hex is drawn in amber with a thick ink outline, its sketch in the middle and its name under it. The garden, while its scene is due, also gets a pulsing dashed ring and a dot (no pulse with reduced motion).
- **No fog.** Fog only hid where beasts were and where to go. With nothing to find on the overland, the whole map is shown from the start.
- **Using a place.** Arriving on one, or tapping the hex the squad stands on, uses it: camp goes home, the Mossback opens its card, the garden plays the scene while it is due. A long press on any hex says what it is.
- **The hook stand-in.** The scene is due from the start of a new game until the Brewer joins, and the first hint says to go and look at the garden. A walk that passes over the garden also stops there for the scene. After it, the pair walks home together.
- **The overland state** is only the squad, its leader and the hex it stands on. Fog, beaten beasts and the waiting overland fight are gone from the save. A save from before this milestone loads where the squad stood; a fight that was waiting there is dropped. The fight counter stays in the save because it still seeds the Mossback.
- **What was deleted:** the battle rooms (`src/overworld/room.ts`), their modifiers (the mud and high grass ground, mud's drag and the fog sight cap), the overland's beasts, tracks and fog, the overland fight and retreat, and the fight screen's hand-over mode that only the overland used. Nothing the test arena or the room lab imports had to stay, so nothing is left for milestone 21 from this list. The arena's rounds and turn-order modes stay until milestone 23.
- **The journal** can no longer show the boar or the hollow deer, since nothing outside fights. Milestone 20's garden is where easy creatures come back.
- **Tests:** `room.test.ts` is gone; `overworld.test.ts` now checks the map, its places, walking and the hill rule. The camp loadout tests build their fight in the test arena, and the save tests check older saves.

### One fight mode: steps F1 to F3 (Phil, Dec 17)

Phil played milestones 16 to 18 and found fights close to unplayable. His companion stayed outside the room and never attacked. The screen switched between a walking mode and a fight mode, and walking into a chamber revealed its whole floor at once. He asked for one consistent interface in the spirit of Shattered Pixel Dungeon: bump to attack, buttons that are always there, no Go button, simple and fast first. Ticks stay, but as a mechanic behind the scenes rather than something the player manages.

Steps F1 to F3 come next, in order, before the garden (milestone 20). Each is its own PR and leaves the game playable. They replace parts of "Rules from milestone 16" and the milestone 16 to 18 defaults where those say otherwise.

**The rules after F3:**

1. **One mode.** There is no wake or fight switch. The screen, the taps and the buttons are the same whether or not something hunts the squad.
2. **Each creature on its own.** Every creature is asleep, wandering or hunting. It starts hunting when it sees a hero (a sleeper only up close) or is hurt, and it gives up on its own once it has not seen a hero for a while. A chamber no longer wakes as one.
3. **Sight only.** The fog lifts only where a hero can see. Walking into a chamber does not reveal its whole floor.
4. **Companions keep up.** They stay close to the leader, swap places when the leader walks into them, and attack any hunting creature in reach.
5. **Tap to walk, everywhere.** Tapping a seen hex walks there. Walking stops when a creature comes into view.
6. **Bump to melee.** Stepping into a creature attacks it.
7. **A fixed bar:** Wait, the leader's shot or special (lit when a target is in range), flask, and Swap (the lead passes to the next hero, **Default**). Nothing else comes and goes.
8. **Every tap acts at once.** No preview and no Go button.
9. **Time costs are quick, normal or slow.** Fast creatures get two moves, with a small cue on the map.
10. **The turn strip lives only in the Lab**, as a test tool.
11. **Wind-ups stay** as visible warnings on the map.

### F1: one mode, creatures that notice you, sight-only fog, companions that keep up

Uses 16 to 19. Done when nothing on screen switches when creatures start or stop hunting, each creature notices the squad and gives up on its own, the fog lifts only by sight, and a companion walks into a chamber behind the leader and attacks what hunts the squad.

- Rules 1 to 5 above. The leader's shots, specials, flask and Wait keep their current pick-then-confirm buttons until F2.
- Automatic fights go: with no fight to start or end there is nothing to hand over, so the Log slope is played like the rest (**Default**). The engine's automatic planner stays for tests and the Lab.
- Stances and orders (milestones 17 and 18) stay as they are. "Follow" becomes the simple companion of rule 4. Whether the fixed bar keeps stances and orders is decided in F2.
- **Tests that will need rewriting:** tests that expect a chamber to wake as one or a chamber's whole floor to show on entry (`corpse.test.ts`, `story.test.ts`, `save.test.ts`, `orders.test.ts`, `stances.test.ts`).

### F1 built defaults

The calls step F1 made where the plan left them open. The rules are in `src/corpse/dungeon.ts` (`huntingIds`, `keepUpChoice`, `DUNGEON.keepUp`), the screen in `src/ui/CorpseScreen.tsx`.

- **Who hunts is saved with the dungeon** (`DungeonState.hunting`, creature ids). A save from before F1 has none: every creature of a fight under way counts as hunting. `awake` stays, as the chambers with any creature hunting, only so the balance log and experience still get one report per chamber fight.
- **Noticing:** a sleeper notices a hero only within 2 hexes with a clear line (`DUNGEON.noticeNear`, now `DUNGEON.wake`), a wanderer or a hunter by its sight (since Bigger maps and sight a wanderer only within 3); standing in its chamber is no longer enough. A creature that is hurt hunts. The orchid and its feeding roots notice together; creatures of one kind do not. A creature that notices the squad never acts before the leader, and the leader strikes first when nothing hunted before.
- **Giving up:** a creature that has not seen a hero for 120 ticks gives up alone, heals to full and walks back to its place (a wanderer only to its chamber) before it sleeps again. The orchid's pollen goes back when the orchid gives up. A chamber's "got away" report comes when the last of its creatures stops hunting.
- **Companions on "follow":** no planner. A companion salves a hero at half health or less in reach, else shoots a hunting creature it can see and reach (the leader's aim first, then the nearest) with the shot that does the most damage for its time. With no shot it steps to a hex at most 2 from the leader that gives it one (`DUNGEON.keepUp`), and failing that cuts a vine hex next to the leader, so it can shoot past a leader holding a doorway. Otherwise it keeps close: the first companion next to the leader. Guard, hang back and hold still use the planner.
- **The stuck companion** was the doorway: the leader stopped on a doorway's vine curtain when the fight began, the only way in, and the companion behind it could neither see nor reach the fight. The cut above fixes it.
- **The screen:** one set of buttons always (Stop, Walk out, Items, Find squad, then the leader's kit, Wait and Go). Tapping a hex always walks. A walk stops when a creature comes into view that was not in view when it began, or when one notices the squad. Others' turns pass at once unless they are worth watching (a hero acting, a hero hit, or a creature the squad can see that hunts it acting or moving). Walk out waits until nothing hunts the squad.
- **Automatic fights** no longer start in the Mossback. The planner and the arena's automatic fights stay, and the tests still use the planner.

### F2: bump, a fixed bar, and no Go button

Uses F1. Done when the leader fights by walking into creatures and by the fixed bar alone, every tap acts at once, and the turn strip shows only in the Lab.

- Rules 6 to 8 and 10 above. Heroes get a melee attack for bumping.
- Decide here whether a tap on a companion still opens stances and orders.
- **Tests that will need rewriting:** `turnStrip.test.ts` (preview goes), the kit tests that pick shots by target.

### F2 built defaults

- **Bump:** every hero gets Hit (20 ticks, 2 damage, range 1, `ACTIONS.hit`). Tapping a seen creature next to the leader hits it at once. A creature farther off is still aimed at with a tap.
- **The bar** is Wait, Shot, Special, Flask and Swap, keys 1 to 5, and each button acts at once. Shot is the leader's hardest-hitting shot that reaches the aim or, with no aim, the nearest creature the squad sees (not one hidden in moss or vines). Special is a mark or a bomb when the kit has one (Hunter: Mark, Brewer: Bomb thrown on the creature), else the quickest other shot (Spotter). Flask is the leader's salve on the most hurt hero in reach, or, for a leader with no salve, a healing find it carries (drinking takes no time). Swap passes the lead to the next living hero in squad order. Each button names its target under it, or why it is dark.
- **No preview and no Go.** Bombs, cuts and salves no longer ask for a hex or a hero: the bar picks. Cutting vines by hand is gone from the leader's bar; follow companions still cut vines next to the leader.
- **Turn strip:** only in the Lab, while something hunts the squad.
- **Companions:** a tap on a companion still opens its stances, Lead and orders (**Default**: kept until playtesting says otherwise).

### F3: quick, normal and slow

Uses F2. Done when every action costs quick, normal or slow time, fast creatures take two moves with a cue, and wind-ups still show a turn ahead.

- Rules 9 and 11 above. The tick numbers stay in `rules.ts` and the turn-order clock stays underneath.
- **Tests that will need rewriting:** tests that pin tick costs (`turns.test.ts`, `kits.test.ts`) and the balance checks in `growth.test.ts`.

### F3 built defaults

- **Three speeds:** quick 10 ticks, normal 20, slow 40 (`SPEEDS` in `rules.ts`), and each action has one (`SPEED`). Normal: a step, a quick shot, Hit, Mark, Salve, Cut, the Sling and most creature attacks and wind-ups. Slow: Dash, the Aimed shot, Bomb, the Javelin and the heavier camp weapons. Quick: Wait, the Snap shot, the Dart and every strike that lands a wind-up. A step into roots is slow.
- The `cost` numbers in `ACTIONS` stay: they still size the 60-tick lanes of the round system in the test arena.
- **Fast creatures:** the moss boar, the moss lynx and the overland boar (**Default**). Their moves are one speed quicker (a step is quick, a dash normal), so they take two steps to a hero's one. A small double chevron on the token marks them. Their attacks are not faster.
- **Wind-ups:** `TURNS.windupTicks` is now as long as a slow action (40), and ties go to heroes, so every hero gets a turn to see the warning and step off before the strike lands, whatever it did last.
- The bar's buttons name the speed in their tooltip; Wait shows "quick". (Since the UI cleanup the bar is the dock of round icon buttons.)

### UI cleanup: the map fills the screen (Phil, Dec 17)

Phil asked for this before milestone 20, from a mockup he picked (layout A, a bottom dock): more room for the map, buttons easy to tap in a fight, less repeated information, and walking as smooth as in Unfolding. It changes the overland and the Mossback (the Lab's run too), not camp or the test arena.

- **The map fills the screen** on phones and desktops alike. No side panel and no bottom panel.
- **A thin top line** over the map: a leaf, the place and how many chambers have been entered ("Fern hollow · 3 of 11"), and one menu button. The menu holds Items, the screens (Game, Fight, Board, Lab, Log), the Journal, what happened lately, a short how-to, and in the Lab the seed.
- **The dock:** round icon buttons in one row along the bottom edge, with no panel behind them: Wait (hourglass), the leader's shot (target), its special (crosshair for Mark, a bomb for Bomb, an arrow for a second shot), Flask (with how many are left) and Swap (arrows). Icons only; the name, target and speed are in the hover text and read aloud. Keys 1 to 5 still press them. A button that cannot be used now is hidden, not greyed (since "Two weapon slots and targeting" attack buttons are greyed instead, and Swap is gone). While the others take their turns the row stays as it was, dimmed, so it does not jump about. Stop shows only while walking, Walk out only when nothing hunts the squad. On the overland the dock holds Stop and Go home.
- **No turn strip anywhere**, the Lab and the test arena included. The amber ring on the leader and the ring on whoever acts in a shown turn say whose turn it is.
- **Health only on the tokens:** thin bars under each token, and on the overland one bar per hero under the squad token. The squad list is gone; tap a companion on the map for its stances and the lead (they float above the dock).
- **Hints** show as a small pill under the top line that fades after a few seconds. Plain walking says nothing.
- **The camera follows the leader** near the center, allowing small deviations during exploration so alternating steps do not shake the view. Combat retains precise tracking. Drag to look around; the next step brings the view back. Along an axis the whole board fits (the overland), the board stays centered instead. Tapping the map while a turn is shown plays it to the end (the Skip button is gone).
- **Smooth walking, after Unfolding:** tokens slide from hex to hex at a steady, linear pace (`stepMs` 150, each slide 40 ms longer so a token never stops between steps), steps keep a steady beat, and a tap mid-walk changes course from where the leader is without a pause.

### Two weapon slots and targeting (Phil, Dec 17)

Phil asked for heroes who carry a melee weapon and a ranged weapon, melee that only happens by bumping, a target prompt for every targeted button, and greyed attack buttons. It replaces the F2 bar's Swap and Shot rules and the UI cleanup's "hidden, not greyed" rule for attacks. The weapons are in `src/camp/items.ts` (`WEAPONS`, `START_WEAPONS`, `kitWith`), the actions in `src/fight/rules.ts` (`ActionDef.melee`), the dock's targets in `src/corpse/dungeon.ts` (`barTargets`).

- **Two hands.** Each hero holds a melee weapon and a ranged weapon, picked at camp in two rows. A two-handed weapon fills both. A hero with no melee weapon fights up close with bare hands (1 damage). A hero with no ranged weapon has no Fire.
- **Starting pairs:** Hunter: Bone spear and Hunting bow. Brewer: Gnarled staff (two-handed: Staff blow and the Quick shot of stones). Spotter: Hatchet and Sling and javelins. Also in the stockpile: Hunting knife (Hunter), Herb sickle (Brewer), and the Short bow, Blowgun and Heavy javelins as before. Heavy javelins and the crafted Ember spear are two-handed; the Ember jab is the spear's melee with reach 2 and the throw its ranged attack. A save from before this keeps its weapon in its hand and gets the starting weapon in the other.
- **Melee numbers:** Knife 2 damage, quick. Spear thrust 2, normal, reach 2. Staff blow 2, normal. Sickle 2, normal. Hatchet 3, slow. Bare hands 1, normal.
- **Bump is melee only.** Walking into a creature next to the leader always strikes with the melee weapon, never a ranged one.
- **Fire** is the only way to make a ranged attack. It uses the hardest-hitting ranged shot that reaches the picked creature.
- **Reach:** a melee weapon with reach (the Bone spear, the Ember spear) strikes a creature two hexes off only through the Reach button, which shows in the dock only while a creature is in reach (Phil's words: it appears when in range). A creature next to the leader is still struck by walking into it.
- **Pick a target.** Fire, Reach, the special (Mark, Bomb, or a second shot) and the Brewer's Flask highlight what they can go at, and the next tap picks one: a creature, or for the Flask a hurt hero. Pressing the same button again uses the first one (the leader's aim, else the nearest). Tapping anything else, or Escape, puts the button away.
- **Grey out, do not hide:** Fire, the special and the Flask stay in the dock, greyed, when nothing is in reach; pressing one says why. Stop, Walk out and Reach still show only when they apply. Keys: 1 Wait, 2 Fire, 3 special, 4 Flask, 5 Reach.
- **Swap is gone from the dock.** Tap a companion and pick Take lead.
- **Companions** use their melee blows and shots as before, by their own judgment, and may use reach.

### The bag and the message log (Phil, Dec 17)

Second half of Phil's Dec 17 ask, after "Two weapon slots and targeting". The bag's rules are in `src/corpse/dungeon.ts` (`bagOf`, `equip`, `equipCosts`), the log's lines in `src/corpse/messages.ts`, the screen in `src/ui/CorpseScreen.tsx`.

- **The bag** opens from a bag button in the top line, by the menu (the dock is full in a fight), from Bag in the menu, or with B. It shows each hero's two hands and the spare weapons it carries, then the finds in the item slots and the run pack as before.
- **What the bag holds (Default):** each hero carries every other weapon of its own that the stockpile holds (for a new game: the Hunter's Short bow and Hunting knife, the Brewer's Herb sickle and Blowgun, the Spotter's Heavy javelins). There is no packing step at camp.
- **Equip in the dungeon:** Equip on a spare weapon puts it in hand and the old one in the bag (a two-handed weapon frees or fills both hands). Free while nothing hunts the squad. While anything hunts it, only on the leader's turn, and it takes that turn, as long as a normal action. A change made inside lasts for the run only: back at camp the loadout is what camp says.
- **The message log:** every turn the squad watches adds its lines (hits, misses, heals, wind-ups, falls) to a log, with what the corpse says (rooms entered, finds, rooms cleared). The last two lines sit just above the dock; tap them, pick Message log in the menu, or press L for the whole log, newest at the bottom. It keeps the last 200 lines and is not saved.
- **Floating text, after Unfolding:** a creature slain, a hero down, a wind-up, a find and a room cleared also float over the map for about 4 seconds, three at most at once. Kills and finds are green, a hero down and wind-ups red.

### Milestone 20: the wilting garden as the first place to explore

The Hunter starts alone. Entering the garden opens a short generated map with sight fog, the usual movement and fight controls, and a path back to the gate. Tracks mark up to two explored steps toward the next encounter.

- **Wilted beds.** A young moss-backed boar (4 HP) introduces Fire and close attacks.
- **Drying pond.** A hollow deer (5 HP) teaches the Hunter to shoot from beyond its three-hex range.
- **Tangled spring.** A larger boar (8 HP) guards the water among roots that slow movement.

Each win marks the cleared bed with a flower. Walking out preserves the layout, fog and victories. Return home to heal. A fallen Hunter follows the existing game-over rule.

Clearing all three encounters triggers the Brewer's three-line scene. The pair returns to camp together. The farm yields one moss immediately and on each surviving return home. Visiting the hill with the Brewer opens the Mossback. Its resin harvest and the Spotter's guest hut remain separate rewards.

A save with the Brewer, the completed joining scene or an existing Mossback already has a restored farm. The garden saves its seed and dungeon until the pair comes home, then releases that slot for the Mossback.

### Milestone 21: test presets rewritten for the new rules

Uses 16 to 20. Done when no test fight depends on the old arena presets.

- The room lab (`src/lab/lab.ts`, Lab in the switcher, added early at Phil's request on Dec 16) is the first slice: a chosen squad, leader and levels dropped into the Mossback at the mouth or beside any fight chamber, never saved. Grow it here rather than starting a second tool.
- Replace `src/fight/testFight.ts` and the arena setup screen (`ArenaSetup.tsx`) with presets that build a stretch of corpse map or a battle room with a leader and companions.
- **Tests that will need rewriting:** almost every test that calls `testFight`: `fight.test.ts`, `kits.test.ts`, `living.test.ts`, `setpieces.test.ts`, `turns.test.ts`, `camp.test.ts`, `corpse.test.ts` and `growth.test.ts`.

### Milestone 22: rebalance

Uses 16 to 21. Done when the balance targets hold again: 80 to 90% wins, early runs around 15 minutes, the whole game around 30 (**Default**: re-measure; no new numbers fixed here).

- Balance notes carried over from the old milestone 16: bigger milestone 14 rooms made fights easier (a pair loses 0 to 1.5 hit points a fight, and a lone Hunter wins the lynx and orchid far more often); lone heroes are weak in turn order (a lone Hunter loses the Log slope swarm nearly every time); fog is the hardest milestone 15 modifier (a lone Hunter against the hill boar in rounds won 16 of 30).
- Open dungeons change these numbers, since creatures can now reach the party from several sides and companions act on their own. Re-measure all of them.
- **Tests that will need rewriting:** the balance-log checks in `growth.test.ts` and any test that pins win counts or hit points lost.

### Decisions for the fight redesign (Phil, Dec 16)

- AI-controlled companions have permadeath, the same as any hero. There is no "down unless the leader falls" state.
- The rounds and turn-order fight modes stay reachable as a test-only setting for now. They are removed before the final version, which has one fight style only (see milestone 23).

### Milestone 23: remove the old fight modes (later)

Uses 16 to 22. Done when the rounds and turn-order modes, their toggle and their code are gone and the game has one fight style. Not started until Phil says so, and after the rebalance in milestone 22 settles on the new rules.

- **Tests that will need rewriting:** tests that still exercise rounds or turn order directly (`fight.test.ts`, `turns.test.ts`, `kits.test.ts`, `living.test.ts`, `auto.test.ts`) and the settings tests.

## Speed, loot, camp, party, stats and sight (accepted Dec 17)

Phil accepted these six proposals on Dec 17. The camp economy, party and stats parts were replaced by [The game](#the-game) on Dec 26. The order to build it is in [status.md](status.md). Each build PR names the subsection it builds. Open questions stay marked **Open**.

### Speed scale and weapons

Replaces the three speeds of F3 (quick, normal, slow) when it is built. Source: [speed-and-weapons](proposals/speed-and-weapons.md).

- Every creature and every action has one speed from 1 to 5. 3 is normal, the pace of a hero taking a step. Against a speed 3 hero: 5 gets two actions for each of the hero's; 4 gets one extra action every other turn on the same beat; 2 gives the hero one extra action every other turn; 1 is half speed.
- No randomness. Every pattern is fixed, so a 4 always takes its extra move on the same beat. The red double arrow lights up the turn before a speed 4 creature's extra move. Wind-ups stay: every hero gets a turn to step off a warning before a strike lands.
- A hero's own speed sets how fast they walk. A weapon nudges the holder's speed for attacks only: fast +1, normal 0, slow -1. Walking speed never changes with the weapon held. Agility also nudges speed (see Stats). Total speed is clamped 1 to 5.
- A weapon has four dials: speed, reach, damage and one optional tag. The weapon catalog (twenty candidates) is in the proposal and is the starting list.
- First step: the scale and the weapon modifiers with fixed hero speeds. The garden has mostly speed 3, 2 and 1 creatures, one moss boar near the end as the first speed 4, and no lynx.

### Loot and items

Source: [loot-and-items](proposals/loot-and-items.md).

- A fresh giant's loot comes only from its own body. An old corpse can also hold leftovers from earlier diggers. Giants are huge, so usable loot is small parts: quills, hairs, bristles. Mossback is an old boar giant: bristles, thick hide, a mossy back and bark plates. Moss is a crafting material.
- Four kinds: practical parts, fungible stuff (liquids, split into amounts), mystery items (use unknown until the story reveals it) and rare uniques (some from one monster only). Every giant also holds old Spindling silk, frayed in old giants and maybe fresher deeper down.
- Usable items: salves and poultices from moss (heal, cure poison); throwables (burr bomb slows, spore puff blinds); corpse tools (resin torch burns vine curtains, bristle rope climbs a rib wall). Spindling silk patches a frayed web in a garden and helps win on the overland.
- First run: one each of moss salve, burr bomb and resin torch. Torch parts (resin and dry bristle) are found in the garden and the torch burns through vines in the Mossback when no tool can cut them. Vines never block the only way through (a shortcut or a treasure room). If one could, the Brewer can make one torch at camp from brought-back resin, so nobody gets stuck.
- Later: weapons big enough to hurt a living giant, found, stolen from beasts, crafted at home, bought or pillaged. Dungeon scale comes first.

### The Unweaving (world lore)

Source: [world-lore](proposals/world-lore.md).

- The collapse is the Unweaving. Spindlings, small worm-like silk spinners, kept the web between each giant and its garden in repair, like fungal networks linking tree roots. They vanished, the webs frayed and the giants came apart.
- Mystery items and the silk are the same thread as the story.
- **Open:** why the Spindlings vanished, and whether a living colony exists as hope of a cure.

### Camp economy

Replaced by [The game](#the-game) and [the economy plan](proposals/economy.md), Dec 26.

Source: [camp-and-party](proposals/camp-and-party.md).

- After clearing, the garden and the Mossback both become ongoing farming or mining operations that feed resources to camp each trip. Bigger amounts let you craft useful things.
- Visitors buy your goods (credits). More visitors means new recipes and new uses for materials (a trader recognises old silk). Later, exploring finds other camps to learn from, buy from and trade with.
- First version: a cleared Mossback gives a trickle of moss and bristle each trip, and one visitor trades.
- Visitors are somewhat random. Examples: Silk Picker (buys silk, tells what strange items do, high Wits), Tusk Peddler (sells odd weapons, high Charm), Lost Gardener (trades seeds, teaches a farming recipe, may stay, high Knack).

### Party

Replaced by [The game](#the-game), Dec 26.

- The party cap is three for now. Camp holds more (for example five beds); extra people work camp (farm, craft, trade stall). A great fighter or someone who keeps the farm running is a real choice. Turned-away visitors may wander to another camp and be met again later.
- Party members can be swapped any time the squad is back at camp. A retreat is a real choice: the cost is the trip, and the dungeon may shift or refill a bit.
- Ways to join: the Spotter at the guest hut, a garden win, visitors who stay, and rescues (someone trapped inside a corpse). Companions have permadeath.

### Stats, traits and roles

Replaced by [The game](#the-game), Dec 26: four attributes and skills, and no roles.

Source: [stats-and-roles](proposals/stats-and-roles.md).

- Camp stats: Knack (farm yield, how much you craft per trip), Wits (recipes, figuring out mystery items), Charm (prices, nicer visitors, whether someone stays).
- Fight stats: Strength (melee damage; swing heavy things like the root club without slowing), Agility (walking speed nudge, ranged aim, maybe slipping a wind-up), Toughness (health, softens hits, heal between rooms). Plus one Trait: Keen Eye, Steady Hands, Thick Hide, Brave or Light Step.
- Roles: always a melee fighter, a ranged fighter and a dungeon expert. Hunter is melee with the bone spear and high Strength and Toughness. Spotter is ranged, gets the bow moved over from the Hunter plus the sling, with high Agility and Keen Eye. Brewer is the expert with high Wits.
- The Mossback is built so you are expected to need all three, but it is not a hard requirement. The garden is where one or two can scrape by. Each gets a moment: a tight corridor for the Hunter, a wide chamber for ranged, a poison or mystery item only the Brewer handles.
- Starting character: pick, do not build (Phil, Dec 17). For now the game starts with the Hunter. Later you choose from three options, one per fighting role (Hunter, Spotter, Brewer), and each option rolls random camp stats and random special skills (Traits).

### Bigger maps and sight

Source: [maps-and-sight](proposals/maps-and-sight.md).

- Rooms and the map are about twice as big again. No extra stuff inside rooms. **Open:** long tunnels between chambers.
- Most important: when the party enters a space, all three members can get in before a fight starts.
- No whole-room light-up on entering a door. A sight range of a few hexes reveals the map as you walk, and a smaller wake range means creatures stir only if you get close or make noise. Keen Eye stretches sight and Light Step stops waking sleepers.

### Bigger maps and sight: built defaults

Built Dec 17 (step 2 of the planned order). The map is in `src/corpse/mossback.ts`, the waking rules in `src/corpse/dungeon.ts` (`DUNGEON.wake`, `wakeRoaming`, `roamReach`, `noise`), the trait hooks in `src/fight/rules.ts` (`Trait`, `TRAITS`) and `src/fight/sight.ts` (`sightOf`).

- **The hand-made Mossback is redrawn at 27 by 64** (was 19 by 41), about twice the area, with the same eleven chambers, finds and creatures. Fight rooms: fern hollow 63 hexes, log slope 60, lynx run 73, heart hollow 99. Nothing new inside the rooms; ground comes in the same mix as before. Some doorways now sit at the end of a short neck of tunnel (two to four hexes), with the vine curtain on the hex next to the room before it. **Open** stays: long tunnels.
- **Generated rooms double too** (Phil, Dec 17: "double the current size, since we already doubled once"). G1 made rooms twice the first hand-made ones; every room recipe's size range now doubles again (about four times the first ones, twice the redrawn Mossback), with the lynx run's moss and the vent gap's spores doubled to match. The vein tunnels keep their length (long tunnels are still **Open**). The generator's board grows from 25 by 59 to 35 by 83. So switching runs to generated maps (G4) makes the Mossback bigger again.
- **The lab's planner check stays quick:** a fight the planner has not won or lost in 150 turns counts as lost (planner wins mostly take under 50), and once nothing hunts the squad the planner walks on to the room's sleeping creatures. A lone Hunter against the orchid, which the planner rarely wins, still takes about 10 seconds to check.
- **Creatures lie at the far side.** Each fight room's creatures start about 6 to 10 hexes in from the way in (boar 10, log slope 8, lynx 6, orchid 6), between the squad and the way on, so the fight still comes but only once the party is inside.
- **Exploration light** reaches the first obstacle even beyond normal hero sight. Extra sight no longer extends this lighting. The Hunter still uses the sight bonus from carried fungus when reading tracks.
- **Wake range:** a creature that is not hunting notices a hero only this close, with a clear line: a sleeper 2 hexes (`DUNGEON.wake`), a wanderer 3 (`DUNGEON.wakeRoaming`). Both are shorter than any hero's sight, so the squad always sees a creature before it stirs. A hunting creature keeps the squad in view by its full sight, as before. This replaces "a wanderer notices by its sight" in the F1 built defaults.
- **Wanderers stay near their place:** the moss boar and the glow beetles roam at most 2 hexes from where they start (`DUNGEON.roamReach`), so they do not drift to the doorway.
- **Noise:** a hero's attack (a shot, a melee blow, a bomb) wakes every creature within 4 hexes (`DUNGEON.noise`) of the hero or of the creature it hit, seen or not. Mark, Salve, Cut and walking make no noise. Being hurt still wakes a creature.
- **Traits are hooks only.** Nothing gives a hero a trait yet (that comes with Stats, traits and roles). A unit can carry `traits`: Keen Eye adds 2 to its sight (`TRAITS.keenEyeSight`), and a sleeper never notices a Light Step hero by closeness (noise still wakes it).
- **Companions keep up through a tunnel:** a companion that cannot reach the leader because another companion fills the tunnel now steps up behind it instead of waiting.
- **Measured shift for milestone 22:** in the old automatic planner (test only), a lone careful Hunter used to beat the lynx 37 of 40 times and an aggressive one 14; in the bigger lynx run it is 12 and 18.

### Flat-top hexes

Phil, Dec 18: "let's change to flat top hexes everywhere". Every hex grid in the game is flat-top: the overland, the Mossback, generated maps, the room lab and the test arenas. A column of hexes runs straight up and down the screen, so a hero can walk straight up a tunnel.

- **Same rules, turned drawing.** Hexes keep their axial numbers, so neighbors, distance, sight lines, paths, ranges and every fight rule are unchanged. Flat-top turns the drawing by 30 degrees (`src/hex/hex.ts`). Directions now run 0 south-east, 1 south, 2 south-west, 3 north-west, 4 north, 5 north-east. A wind-up's arc and line still point at the direction nearest the target.
- **Rectangular maps are columns.** A rectangle of hexes is straight columns, odd columns half a hex lower (`rectangleHexes`), still listed row by row so text grids stay easy to edit.
- **The Mossback is redrawn on 31 columns by 56 rows** (was 27 by 64 pointy-top), the same size on screen, with the same eleven chambers, finds and creatures. Fight rooms: fern hollow 70 hexes, log slope 70, lynx run 72, heart hollow 97. The vein tunnels, the necks into the fern hollow and the sap seep, and the neck between log slope and lynx run are straight columns; the rib ridge runs across as a gentle zigzag. Creatures lie 7 to 12 hexes in from the way in (boar 12, log slope 10, lynx 7, orchid 8). In the heart hollow the feeding roots grip the heart's left and lower right, and two pollen clouds lie straight in front of it, so the squad comes at it slightly from the side. A save inside the old drawing is moved to the mouth (`MOSSBACK.shape` 4).
- **Generated maps:** the generator's board is 40 columns by 72 rows (was 35 by 83), the same size on screen. Rooms heading up lean north, north-west or north-east; rooms heading sideways lean north-east or north-west, a little south-east or south-west, as there is no straight east or west.
- **The overland** keeps its 7 by 9 text layout on flat-top columns, so it reads a little taller and narrower. A save standing on a hex that is no longer open ground goes back to camp, as before.
- **The test arena** keeps its 37 hexes, so its big hexagon now has a point at top and bottom and the squad starts on its lower left edge.
- **Phones:** hex size 27 gives hexes 54 px wide and about 47 px tall, both above the 44 px tap minimum.

## Side track: generated maps

Phil's idea, Dec 16: the Mossback is generated fresh every run (see "Generated maps" in [concept.md](concept.md)). G1 to G3 stay in their own files, so they can run alongside milestones 17 to 21. When a milestone PR and a G PR touch the same file, the milestone PR goes first. G4 waits for milestone 18 (and covers the garden too, see milestone 20) and comes before milestone 22, so the rebalance measures the generated map.

### G1: generator

Done when a new `src/gen/` turns a seed and a list of room recipes into a corpse map shaped like `MOSSBACK_MAP`, and the same seed always gives the same map.

- The current rooms (fern hollow, log slope, lynx run, orchid hollow) become recipes. The orchid is a landmark rule: deep in the Mossback there is always an orchid spot, never in the same place twice.
- Nothing outside `src/gen/` and its tests changes.
- **Tests:** same seed gives the same map; different seeds give different maps; every map is connected from the mouth to the orchid spot; doorways stay one hex wide; each recipe's size, terrain and creature limits hold; the orchid spot is always deep and moves between seeds.

### G2: lab

Done when the room lab starts from a generated map, with a reroll button and the seed shown on screen, one to three heroes, and a recipe picker.

- Only `src/lab/` and `LabScreen` change. Still never saved or logged.
- **Built:** the lab opens on a random seed and shows it on the setup card and in the top bar during a run. Reroll map picks the next seed, and a seed can be typed back in. The seed is both the map seed and the run seed. The recipe picker is the "start beside" list, with the same recipe ids on every seed. `CorpseScreen` takes an optional `map` prop (default the hand-made map) so the lab can play a generated one.
- **Tests:** a lab start from a seed is reproducible; reroll changes the seed and the map.

### G3: fairness check

Done when every fight room is played with the automatic planner before the player reaches it, failures are rerolled, and the lab reports how often rooms had to be rerolled.

- Target: wins near 80 to 90 percent. The check is a gate on generation, not a metrics project; keep it as small as it can be.
- **Tests:** a room the planner cannot win is rerolled; a reroll limit stops an endless loop; the check is deterministic for a seed.
- **Built:** `src/gen/fair.ts` (`fairCorpse(seed, player)`) and `rerollRoom` in `generate.ts`. A reroll keeps the room's place, doorways, feature and finds, and rolls only its ground and creature counts. The planner plays each fight room up to 4 times and the room passes at 3 wins (`GEN.fairPlays`, `GEN.fairWins`). After 8 rerolls (`GEN.fairRerolls`) the roll the planner did best in stays, and the report says the room never passed. Who plays is passed in: the lab plays with its own squad, starting beside the room (`plannerWins` in `src/lab/lab.ts`), so the same seed with a different squad can give different rooms. The lab runs the check when the squad goes in and shows the rerolls in the top bar and on the setup card afterwards.
- **What it showed (20 seeds):** Hunter and Brewer at level 1 never needed a reroll. A lone Hunter needed one in 32 of 80 rooms, and 13 rooms never passed, mostly the heart hollow and the log slope: rerolling ground and counts cannot make one orchid or one lynx easier. That is for the milestone 21 rebalance. The check takes about a second on desktop for a pair and about four for a lone hero.

### G4: switch over

Done when new runs use a generated Mossback instead of `MOSSBACK_MAP`, and the garden from milestone 20 uses the generator too if it did not already. Starts only after milestone 18 merges, and finishes before milestone 22.

- **Tests that will need rewriting:** `mossbackWalk.ts` helpers and any test that pins hex positions in the hand-made map (`corpse.test.ts`, `setpieces.test.ts`, `dungeon` tests).

### Open questions

- How many recipes does the Mossback need?
- Do old saves keep the hand-made map?
