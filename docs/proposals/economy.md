# Camp economy: days, upkeep and expansion

Status: draft (Dec 23, 2026, thirteenth version)

Builds on "Camp economy" and "Party" in the [design doc](../mvp-prd.md#camp-economy). There is a sandbox in the Lab (`?lab=economy`). Every place there opens a map of its own, giants and ordinary places alike, walked and fought through with the campaign's [open dungeon fights](../mvp-prd.md#rules-from-milestone-16-open-dungeon-one-leader). The campaign does not use any of this. All numbers are starting guesses and live in `src/econ/data.ts`.

**What would change in the design doc:** cleared places pay per day, not per trip; camp costs something to run; the overland becomes one large map under fog, with no regions. People at camp have jobs the player gives them, and how well a new place is sized up depends on who found it.

## The idea

Ordinary places give the practical things a camp is built from. Giants' corpses give the strange materials and the unique items. Camp lives off the ordinary places while it gets strong enough for a corpse. Nothing stops a weak squad from going in, but it will probably come out with less than it had. Clearing a corpse can open the way to more land.

## Decided by Phil

- **One big map, no regions.** What matters about a place is its distance from the starting camp. The land is new each game, and its edges cannot be crossed.
- Corpses are dealt out at random each game. This fits the roadmap, which draws the first corpse from six species.
- **Fights count.** Going into a corpse opens its real map and the open-dungeon fights, with one leader and the others following. The result takes the place of the dice.
- **Ordinary places are fought through too,** on small random maps that suit them. Near camp there are one or two weak creatures, with more and stronger ones farther out.
- **Whoever falls is gone for good.** Health, levels, armor and weapons all count, and guests can fight.
- **Turns inside count on the day clock,** in place of a fixed time.
- **How runs feel comes first.** A run should be fun and short enough to finish one or two in a sitting on a phone. How the game describes the time comes second.
- **A move inside any place is 1 turn, and a hex on the overland is 10.** A day is about 1.5 times the average number of turns a corpse takes.
- **The squad can walk out early,** keeps what it found and can come back. A place pays by the day only once it is cleared.
- **Camp gets only what the squad carries out.** Clearing a place adds nothing by itself. What the squad misses stays there, and it can go back for it.
- **No kits.** Gear comes later, when corpses have features that call for it.
- **No gates at an entrance.** The entrance card warns, and the player decides.
- **No clear time for a corpse,** anywhere the player can see.
- Places within a day there and back of the starting camp start scouted. Building an outpost scouts the same ring around it.
- Corpses in a ring are only "bigger and more dangerous", never how much.
- **The player gives everyone a job:** out with the expedition, on a cleared place, or a camp job (Crafter, Trader).
- **A place gives its default yield with nobody there,** and that is normal, never a penalty. Whoever is sent to run it is its **Keeper**, who adds a bonus on top. Different skills give different bonuses, and the game shows the default and the most there could be.
- **Salves, bombs and torches** can be made and packed. In a fight salves heal, bombs slow and torches burn vines.
- **Visitors barter.** There is no money.
- Places near the starting camp read clearly. Later finds depend on the best Wits in the party, and the sharpest person there makes the call.
- Exact numbers are for testing and are kept apart from what the player sees.
- Camp's stores are shown as shelves, with a slim strip on the map.
- **The camp screens** follow the [13 mockups](https://claude.ai/artifact/8FMVJU3hoZHWFxeymkVee3), with tabs along the bottom. Build and Rest are led by pictures. The others balance pictures with short words.
- **Eleven materials,** listed below.
- **The forge only makes weapons,** and the squad is as strong as the weapons it carries.
- Dirt roads run to cleared places. Outposts are built on the overland and extend the range.

## The land

- One map of 52 by 52 hexes, drawn from the game's seed in `src/econ/world.ts`. Camp is near one of the corners, so there is a long way to go in one direction.
- The outer edge is closed by ridges and water. Inside, ridges and waters wander across the land. Some have a gap, and some have a corpse lying across the only way through.
- **Every map promises:** a garden, a thicket, a quarry, a stream and an orchard within 9 steps of camp, and a corpse within 10. Between a fifth and just over half of the land can be reached before any corpse is cleared, and all of it in the end.
- There are 58 to 66 ordinary places and 20 to 24 corpses. The six corpses nearest camp are always six different giants.
- **Danger grows with distance.** A corpse has danger 4 near camp and 1 more for about every 9 steps, up to 11. An ordinary place near camp has danger 0. Far out it can have danger 3 or a little more.
- **Ordinary places come in three sizes:** small, fair-sized and large. A large one holds and pays half as much again and takes about half as long again. The far ones tend to be larger.
- The squad sees 3 hexes around it.

| Place | Holds | Default yield a day | Max with a Keeper |
|---|---|---|---|
| Garden (one, by camp) | 6 food, 2 fiber | 7 food, 1 fiber, even with worn tools | 10 food, 2 fiber |
| Orchard | 8 food | 2.5 food | 5 food |
| Stream | 4 food, 2 fiber | 1.5 food, 0.75 fiber | 3 food, 1.5 fiber |
| Thicket | 6 wood | 2.5 wood | 5 wood |
| Reed bed | 6 fiber | 2 fiber | 4 fiber |
| Quarry | 5 stone | 1.75 stone | 3.5 stone |
| Ruins | 8 wood, 8 stone, 1 silk | 0.5 wood, 0.5 stone | 1 wood, 1 stone |

These are for a fair-sized place. Every place also has 2 more of its first material, and 4 more with three or four clearings (wood for the ruins). Ordinary places never thin.

## The materials

| Kind | Materials | Where from |
|---|---|---|
| Everyday | food, wood, stone, fiber | Ordinary places |
| Giant parts | amber resin, moss, spore sacs, bone, silk | Giants. Silk comes from all of them |
| Still unknown | curled quill, bog pearl | One in each Mossback, one in each Mireback |

Sinew counts as bone, dry bristle as fiber and sun amber as amber resin. Heartwood, shell plate, drift spores and sky oil are gone. Nothing asks for the two unknown ones yet, and the stores screen says so.

## The giants

Each holds 6 of its own part and 3 silk, and what the table under Inside a giant adds. Once cleared its default yield is 1.5 and 0.5 a day, and a Keeper can bring that to 3 and 1. A giant gives half as much after 4 days at its max, down to a tenth, and thins slower when it gives less. The first of each kind also gives a unique find.

| Giant | Part | Unique find |
|---|---|---|
| Mossback | amber resin, and a curled quill | Resin lamp: see 1 hex farther |
| Rootstag | bone | Antler staff: a weapon for the Brewer |
| Mireback | moss, and a bog pearl | Pearl charm: everyone in the squad has 2 more health |
| Burrowback | bone | Digging claw: each turn inside a place takes a quarter less of the day |
| Puffwarden | spore sacs | Drift bladder: pack holds 5 more |
| Skywhale | more silk | Oilskin boots: walking takes a fifth less time |

## Inside a giant

- **The map** is the one for that kind of giant in the Lab, drawn from the game's seed, so it is the same each time the squad comes back. The title stays "Unknown giant" until it is cleared.
- **It is cleared when the creature at its heart falls** and the squad is out again. The side rooms are optional.
- **Time:** a planner that knows the way takes 134 turns on average to the heart and out, mostly between 117 and 149. That is two thirds of a day. Finding the way takes a person longer.
- **Danger** makes creatures tougher: 1.2 times the campaign's health and 1 more damage at danger 4, up to 2.6 times and 3 more at danger 11.
- **What it holds** is about 17 things in all:

| Where | What |
|---|---|
| The creature at its heart | 4 of the giant's own part, 2 silk, and the curled quill or bog pearl |
| Two side rooms | 2 of its own part in one, 1 silk in the other |
| The other creatures | 2 bone and 2 spore sacs |
| Lying about in every giant | Sweet sap that heals (1 amber resin if nobody drinks it) and glowing growth to see by (1 spore sacs) |
| Lying about, more of its own part | 7 amber resin, 2 moss, 1 bone or 1 spore sacs. No more silk in a Skywhale. The Mossback's best piece lies past its heart |

- **The unique find** still comes with clearing it.

## Inside an ordinary place

- **The map** is a clearing at the way in and one to four more behind it, laid out by the campaign's map generator from the game's seed. Each kind of place has its own ground and walls.
- **It is cleared when nothing in it is left alive** and the squad is out again. What has been cleared stays clear between visits.
- **Finds:** everything the place holds lies about in its clearings, in pieces of about 3, with something in every clearing. Creatures here leave nothing behind.
- **Numbers** are in `src/econ/sites.ts`.

| | Near camp (danger 0) | Far out (danger 3 and up) |
|---|---|---|
| Clearings to clear: small, fair-sized, large | 1, 2, 2 | 2, 3, 4 |
| Creatures | One in each clearing, with half the campaign's health | One or two kinds in each clearing, with the campaign's health at danger 3 and 0.2 times more for each point |
| Turns there and back, by a planner that picks up what it sees | 33 on average, mostly 24 to 41 | 59 on average, mostly 38 to 74 |

| Place | Near camp | Also far out |
|---|---|---|
| Garden | Boar, deer | |
| Orchard | Boar, deer | Glow beetles, moss boar |
| Stream | Deer, vine snake | Boar, moss lynx |
| Thicket | Boar, vine snake | Moss boar, moss lynx |
| Reed bed | Vine snake, deer | Glow beetles, boar |
| Quarry | Boar, puffcap | Glow beetles, moss boar |
| Ruins | Puffcap, boar | Glow beetles, moss lynx |

## Inside any place

- **Time:** each turn the leader takes counts, 200 to a day. Camp goes on meanwhile.
- **Walking out** is possible whenever nothing is hunting the squad. What it carries goes to camp, and it can come back.
- **What a find is worth** shows on the map: its material's icon and its amount. Picking it up floats the same thing, such as "+3 Food", and so does what a creature drops. A line at the top counts what the squad carries, which is what the Harvested list shows at the end.
- **Going back for the rest** works in a cleared place too, as long as something is left. It is not cleared a second time, so it gives no experience and no second unique find. Creatures still alive in a giant's side rooms are still there. From an outpost the squad packs from the stores first.
- **Food:** the squad eats half rations inside and finds the rest there. A line at the top says how many turns the food lasts with the walk home set aside. With an empty pack everyone loses 1 health every 20 turns, but never the last one, and the squad can always walk home.
- **What everyone brings:** a hero has the campaign's health, level and armor. A guest has 6 health and 2 more for each point of Toughness after the first, hits 1 harder with Strength 4, and sees 1 hex farther with Agility 4. Traits do nothing yet.
- **Weapons and the bag** work as the next two sections say.
- **Wounds** last until the squad is at camp or an outpost.
- **Losses:** the weapons and armor of the fallen come home, and the lead passes on. What someone carried is lost when they fall. If nobody comes out, everything they found is lost, and what they had not picked up is still there. Someone at camp takes over. With nobody at camp the game is over.

## The weapons

The squad's strength is the power of what it carries, a rough measure for the entrance card: one weapon in each hand, or a two-handed one. Making one takes no time and needs a forge of the right level. The squad picks up the strongest camp owns, unless the player picks something else for someone. The power is this sandbox's own measure, and a weapon's reach and hands are shown next to it. What a weapon does in a fight is listed on its card.

| Weapon | Who | Hand | Power | Forge | Cost |
|---|---|---|---|---|---|
| Bone spear or Hunting knife, and Hunting bow | Hunter | one each | 1 each | none | at the start |
| Gnarled staff | Brewer | two | 1 | none | at the start |
| Stone spear | Hunter | melee | 2 | 1 | 3 wood, 4 stone |
| Long bow | Hunter | ranged | 2 | 1 | 4 wood, 4 fiber |
| Ember spear | Hunter | two | 5 | 2 | 3 amber resin, 3 bone |
| Silk-bound staff | Brewer | two | 2 | 2 | 4 wood, 3 silk |
| Spore flail | Brewer | two | 4 | 3 | 6 wood, 5 spore sacs, 4 silk |
| Rib lance | Hunter | two | 7 | 4 | 10 bone, 6 amber resin, 6 silk |
| Antler staff | Brewer | two | 3 | none | found in a Rootstag |

| In a fight | Up close | From afar |
|---|---|---|
| Bone spear | 2 damage, reach 2 | |
| Hunting knife | 2, quick | |
| Hunting bow | | 2 at range 4, or 5 at range 5, slow |
| Gnarled staff | 2 | 2 at range 4 |
| Sling | | 2 at range 6, or 4 at range 5, slow |
| Stone spear | 3, reach 2 | |
| Long bow | | 3 at range 5, or 6 at range 6, slow |
| Ember spear | 4, reach 2, burns | 6 at range 4, slow, burns |
| Silk-bound staff | 2, quick | 3 at range 4 |
| Spore flail | 5, and 2 to every other foe next to the one it hits | 3 at range 4, and 1 to those |
| Rib lance | 6, reach 2 | 8 at range 4, slow |
| Antler staff | 4 | 3 at range 4 |

A quick action takes half as long as a normal one, and a slow one twice as long. The numbers are in `src/fight/rules.ts`.

The Spotter starts with a Sling (power 1) and takes any bow the Hunter leaves. Someone who is no hero takes whatever is left.

## Heroes and gear

- **A person's page** shows their level, health, fight stats and trait, camp stats, and what they carry. A tap on a slot opens the picker for it.
- **Levels** are the campaign's: 15 experience for level 2, which only heroes can take, at camp. Everyone who goes gains 1 for an ordinary place and 5 for a corpse.
- **Armor** is the campaign's Padded hide and Bark plate, one of each.
- **A goal** is one weapon to save for. Camp home says when it can be made.
- **By hand,** the Brewer makes salves (2 moss), bombs (2 spore sacs) and torches (1 amber resin, 1 fiber). Without a Brewer, whoever has the most Knack does. It takes no time. What is made goes in the bag while there is room.
- **Creatures** in the journal are the campaign's eight. The boar and the deer turn up in the garden, and the orchid only at a giant's heart. The others live in giants and in ordinary places. Each goes in once the squad has seen it.

## The bag

The squad shares one bag. Whoever leads can use what is in it, and what one uses is gone for all.

| Thing | In a fight |
|---|---|
| Moss salve | Heals 4, for anyone within 2 hexes. A companion uses one by itself on someone at half health or less |
| Burr bomb | 2 damage to every foe on a hex or next to it, up to 4 hexes away. For 3 rounds they take twice as long over everything |
| Resin torch | Burns away a whole curtain of vines, up to 3 hexes away. Whatever is in the vines catches fire, and so does a moss or fungus creature in the open: 2 damage a round for 3 rounds |

- **None of them hurts the squad.** Companions never throw a bomb or a torch by themselves.
- **It holds 4 things,** and 5 with a Salvemaker in the squad. It is filled at camp and at outposts from what camp has.
- **If nobody comes back,** what was in it is lost.

## The people

Camp starts with the Hunter, the Brewer and the Spotter. Guests move in while there are beds and food. Everyone has three stats from 1 to 3.

| Stat | What it does | Best at the start |
|---|---|---|
| Knack | A Crafter makes half a thing a day for each point | Brewer, 2 |
| Wits | Sizes up new places | Brewer, 3 |
| Charm | A Trader gets better trades | Hunter, 2 |

- **The expedition** is one to three people, chosen at camp. More people are stronger and eat more, so they reach less far. One of them leads.
- **A Keeper** runs one cleared place and adds a bonus to its default yield. The next table says how much.
- **An outpost's crew** counts as an average Keeper, with half the bonus, for the two nearest places without one.
- **The Crafter** makes salves, bombs and torches from what camp has, up to 3 of each.
- **The Trader** brings a visitor every 3 days in place of 5, gets better trades, and can trade while the expedition is out.
- People at camp can be given a new job from anywhere. Someone new is free until they get one.

| The place gives | The Keeper needs | Share of the bonus for each point | The best there are now |
|---|---|---|---|
| Wood, stone | Strength, 1 to 5 | a fifth | 4: Mason, Drover |
| Food, fiber | Agility, 1 to 5 | a fifth | 4: Spotter, Forager |
| Giant parts | Knack, 1 to 3 | a third | 3: Weaver, Carver, Lost Gardener |

The bonus is what lies between the default and the max, so a thicket that gives 2.5 wood gives 4.5 with the Mason. Nobody has 5 yet, so for now ordinary places top out at four fifths of the bonus. "Send to the best places" matches everyone who is free to where they add the most.

## The visitors

A visitor stays 2 days and trades up to 3 times. They ask for what camp has most of, out of what they take, and offer what it has least of. Three may stay for good if there is a spare bed and they have traded once.

| Visitor | Takes | Gives | Best stat | Stays |
|---|---|---|---|---|
| Silk Picker | silk, fiber | bone, amber resin | Wits | yes |
| Tusk Peddler | wood, stone, silk | amber resin, spore sacs, bone | Charm | yes |
| Lost Gardener | food, fiber | moss, spore sacs | Knack | yes |
| Rope Seller | wood, stone, fiber, bone, moss | wood, stone, fiber | none | no |

| Trade | No Trader | Charm 1 | Charm 2 | Charm 3 |
|---|---|---|---|---|
| Giant part for giant part | 3 for 2 | 2 for 2 | 2 for 2 | 2 for 3 |
| Everyday for giant part | 6 for 1 | 5 for 1 | 4 for 1 | 3 for 1 |
| Giant part for everyday | 1 for 3 | 1 for 4 | 1 for 5 | 1 for 6 |
| Everyday for everyday | 4 for 2 | 3 for 2 | 2 for 2 | 2 for 3 |

Any of them can be asked about a curled quill or a bog pearl. None of them knows what it is for.

## What the player knows

| The place is | Ordinary place | Corpse |
|---|---|---|
| Under fog | Nothing | Nothing |
| Found, best Wits 1: Vague | What it gives, without amounts | "Something huge": bigger and more dangerous than the rest |
| Found, best Wits 2: Rough | Also its size and how long it takes | The same |
| Found, best Wits 3: Clear | Also its danger, how much is in it and what it pays | The same |
| Visited | All of it | "Unknown giant", with the danger next to your strength |
| Cleared | What it pays, and what is still inside | Its name, what it pays, and what is still inside |

- **The ring** around the starting camp is half a day's walk out, 10 steps over open ground, so ridges and water shorten it. Everything in it reads clearly. A new outpost finds the same ring, read by whoever in the party has the best Wits.
- **On a trip** places are sized up as they come into sight. A sharper look later replaces a duller one.
- **The Journal** lists the places near camp, those found on trips with who found them, and the cleared ones.
- **The entrance card** has a list of everything there is to carry out, less what the squad already took, and a list of the expected daily yield, the time inside, and the rations line by line: in the pack, inside, walk home, left over. Danger and your strength stand in two rows with one word for the match. Under Heads up are health bars for the wounded and worn tools. For a corpse the unknown lines say so. The rules of going in are in How camp works, and only "Whoever falls is gone for good" is on the card.
- **The result card** has one Harvested list of what the squad carried out, then what is still inside, any unique find, and the expected daily yield. After an early walk out of a giant what is still inside is unknown.
- **The playtest view** is the Test button in the sandbox. It names every place on the whole map with its exact danger, adds the sums behind each card and store, and has shortcuts to clear a place, rest and fill the stores. Clearing a place that way gives everything in it, since nobody walks it. Everything it adds is dashed blue with a TEST tag. The player view is the default.

## Going in unprepared

- **At a corpse** nothing is rolled. The squad starts with strength 3. A planner played 12 random maps for each squad below. It does not use bombs or torches.

| Squad | Danger | Won with an empty bag | With 4 salves |
|---|---|---|---|
| The first two, first weapons | 4 to 5 | 11 of 12, 2 people lost | 12 of 12, nobody lost |
| Three, first forge's weapons | 5 to 6 | 11 of 12, 2 lost | 12 of 12, nobody lost |
| Three, second forge's | 6 to 8 | 12 of 12, 4 lost | 12 of 12, nobody lost |
| Three, the best there is | 9 to 11 | 12 of 12, 4 lost | 11 of 12, 3 lost |

- **At an ordinary place** near camp the starting pair won all 50 places a planner tried, with hardly a scratch. In dangerous ones the first two forges' weapons and three people won 47 of 50 with an empty bag and lost 18 people in all. With 4 salves they won all 50 and lost 7.

## The clock

- 200 turns make a day. A hex takes 10 turns, so 20 hexes are a day's walk. With the oilskin boots a hex takes 8.
- Inside a place each move is 1 turn.
- **Where 200 comes from:** a planner went through 180 corpses on 60 random maps with a squad fit for each, and won 174 of them in 134 turns on average. One and a half times that is 201. That planner picks up nothing off its way. One that picks up what it sees takes 144, which would ask for 216. Danger hardly matters: the averages for near and far corpses are within 5 turns of each other. `tests/econDay.test.ts` measures it again.
- **To set it from real play:** the playtest view keeps the turns and minutes of every visit, and the menu there shows the average and the day it asks for.
- Resting passes days, at camp or at an outpost. Camp menus take no turns.

## Reach

- Everyone eats 2 food a day, so with the longer day a turn inside costs half the food it did, and a walk costs the same. The squad eats from its pack, which holds 5 rations at first and 20 with a full drying rack.
- The squad can only set out where the pack still gets it back to camp or an outpost. The way home is always open, even with nothing left to eat, so it is never stranded. Ground out of reach is hazy on the map.
- **Outposts** go up on a cleared place at least 6 hexes from any other base, for 10 wood and 8 stone, 2 more of each every time. They take a quarter of a day. The pack is filled there from camp's stores, the crew is an average Keeper for the two nearest places without one, and its scouts cover the ring around it.
- **Later:** vehicles or pack animals, for ground too far for outposts alone.

## Upkeep

- **Keepers:** nobody has to run a place. It gives its default yield either way.
- **Tools** lose 5 points a day. Under 50% cleared places give half, except the garden. Fixing costs 3 wood and 2 stone.
- **Hunger:** the Keepers of a hungry camp add nothing. The default yields and the outpost crews go on. After two hungry days guests at camp start to leave. The heroes never do.
- **Caps:** camp holds 30 food and 20 of each material at first. A full store takes nothing more, and a giant does not thin then.
- **The garden** feeds three people forever, so a bare camp cannot die. The best Keeper would bring it to 10 food, enough for five, so a bigger camp needs more than the garden.

## The camp screens

- **Camp home** opens whenever the squad comes home. It starts with what needs you: food running low, a visitor, tools wearing, someone free while a place has no Keeper, a store about to be full. Under that is a shelf for each store: a bar filled against its cap, tomorrow's gain in a paler green, and an amber end when it is nearly full.
- **Stores** opens from a shelf. One shelf at a time shows what comes in and what goes out. A short line appears only when something needs attention.
- **Rest** shows tomorrow on the same bars, with what is used up in stripes, and rests one day or three.
- **People** is where jobs are given. Tap a slot to fill it, or a person to move them. Each holding has one line and one bar for each thing it gives, such as "Food 2½, max 5": the default in green and the Keeper's bonus in amber. Choosing a Keeper lists what each person would add there. Place cards and the Journal use the same bars.
- **Set out** is the last look before leaving: who goes and who leads, the bag and the pack.
- **Crafting** is the other half of Build: the weapons the forge can make, and what the Brewer makes by hand.
- **The menu** has the camera, how camp works, what happened and a new game. Switches for testing are only there in the playtest view.
- **On the map** a slim strip shows food, wood, stone, fiber and the pack. A tap opens the shelves.

## Buildings

The first level of each costs only wood, stone and fiber. The later ones need giant parts. Each card shows what there is now, what the next level adds in dashes, and one bar for each material filling toward its cost, stacked so they all start at the same edge.

| Building | Levels | What it does | Later levels need |
|---|---|---|---|
| Guest hut | 3 | Beds 5, 7, 10, with a guest every 2 days | silk |
| Drying rack | 3 | Pack 9, 14, 20. Food cap 50, 75, 100 | moss, silk |
| Workshop | 3 | Material cap 30, 45, 60 | bone, silk |
| Forge | 4 | Makes better weapons | silk, bone |

## How it expands

**What a run collects.** A planner went through 119 corpses and 276 ordinary places on 40 random maps, with a squad fit for the corpses. The numbers are for the runs it won. Before means the version that paid for clearing and for finds.

| Average run | Holds | Straight to the goal and out | Picks up what it sees | Everything | Before, picking up what it saw |
|---|---|---|---|---|---|
| Ordinary place near camp | 9 | 2 | 8.5 | 9 | 9 |
| Ordinary place far out | 13 | 3 | 10 | 11 | 12 |
| Corpse | 17 | 9 | 12 | 15 | 13.5 |

Picking up what it sees adds about 10 turns to a corpse, and everything adds about 90. "Everything" falls short of the whole because sap gets drunk and what the fallen carried is lost.

Days are from 18 random maps by a scripted player that knows the exact numbers. It does not fight: it waits until its strength matches a corpse, spends 160 turns inside, wins, and carries out the share that the planner above does when it picks up what it sees. Ordinary places take the time the advisor guesses. It finished every one, and none ran short of food. A person will take a different path.

1. **Around camp.** Ordinary places first, then the first building between days 1 and 5.
2. **The first corpse,** most often around day 9. The earliest was day 4 and the latest day 15. A person can go in sooner.
3. **Spreading out.** Every building was finished between days 38 and 106, and on half of the maps by day 60.
4. **The far lands.** Everything is cleared between days 86 and 112.

**What Keepers changed,** for the same player on the same maps. It never moves a Keeper once they have a place.

| Day of | Before Keepers: median (range) | With Keepers: median (range) |
|---|---|---|
| First building | 3 (1 to 5) | 3 (1 to 5) |
| First corpse | 8.5 (4 to 15) | 8.5 (4 to 15) |
| Every building at level 1 | 15 (9 to 40) | 17 (9 to 42) |
| Second forge | 27.5 (15 to 46) | 30 (16 to 46) |
| Every building finished | 54 (37 to 70) | 59.5 (38 to 106) |
| Everything cleared | 93 (86 to 106) | 97.5 (86 to 112) |

Most maps finish building 1 to 8 days later. Four of the 18 take 23 to 46 days more.

Before that, with the old automatic payout the same player, on the same maps and spending the same turns, had its first corpse about a day sooner, its second forge two days sooner, its last building four days sooner and the last place one day sooner (medians).

## Open questions

- A day is 200 turns from a planner that knows the way. How many turns and minutes does a corpse really take a person, and should the day be longer?
- Now and then a shot that just grazes a corner is offered but always misses, for heroes and creatures alike. The campaign has the same flaw, so fixing it is a change of its own.
- Should a squad that never comes out lose everything it had picked up, now that this is all camp gets? Or should some of it lie where they fell?
- Is it worth walking all of a giant? The last quarter of what it holds takes a planner 80 more turns.
- Is losing people for good right for guests too, and in ordinary places, or should some come home hurt?
- Is about 10 days of ordinary places before a safe first corpse the right amount of grind?
- Each giant part comes from one or two kinds of giant, so an unlucky deal can hold up the Ember spear or the drying rack for weeks. Visitors now trade parts. Is that enough, or too easy a way round?
- The workshop only makes room for materials. Should things be made there, and not only by the Brewer?
- Is a bag of 4 things the right size, and should companions throw bombs by themselves?
- Levels and armor count in a fight but do not show in the strength on the entrance card. Should they?
- Do the warnings say enough to make going in early a real choice?
- About 22 outposts is a lot. Should each reach farther, so there are fewer?
- After about day 50 materials pile up with nothing to buy. Vehicles, weapons, trade and visitors could use them.
- Four of 18 maps finish building 23 days or more later with Keepers. Is that too slow, or does a person who moves Keepers around avoid it?
- Is a max nobody can reach yet right for ordinary places, or should it be what the best person in the game would bring?
- Is giving out jobs a real choice, or a chore once there are many places?
- The expedition does nothing while it rests at camp. Should its people work then?
- Some maps start slower than others. Is that good variety, or should the maps be more even?
