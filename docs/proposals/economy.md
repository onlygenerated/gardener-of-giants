# Camp economy: days, upkeep and expansion

Status: accepted (Dec 26, 2026, eighteenth version)

Folded into [mvp-prd.md](../mvp-prd.md#the-game), section "The game". This file keeps the rules, the numbers and what was measured.

Builds on "Camp economy" and "Party" in the [design doc](../mvp-prd.md#camp-economy). The game that opens on the page is built on it and adds [the living giant](../mvp-prd.md#the-living-giant). The Lab has the game without that giant, and a copy that saves nothing (`?lab=economy`). Every place there opens a map of its own, giants and ordinary places alike, walked and fought through with the campaign's [open dungeon fights](../mvp-prd.md#rules-from-milestone-16-open-dungeon-one-leader). The old campaign, played from the Lab, does not use any of this. All numbers are starting guesses and live in `src/econ/data.ts`.

**What changed in the design doc:** cleared places pay per day, not per trip; camp costs something to run; the overland becomes one large map under fog, with no regions. People at camp have jobs the player gives them, and how well a new place is sized up depends on who found it.

## The idea

Ordinary places give the practical things a camp is built from. Giants' corpses give the strange materials and the unique items. Camp lives off the ordinary places while it gets strong enough for a corpse. Nothing stops a weak squad from going in, but it will probably come out with less than it had. Clearing a corpse can open the way to more land.

## Decided by Phil

- **One big map, no regions.** What matters about a place is its distance from the starting camp. The land is new each game, and its edges cannot be crossed.
- Corpses are dealt out at random each game. This fits the roadmap, which draws the first corpse from six species.
- **Fights count.** Going into a corpse opens its real map and the open-dungeon fights, with one leader and the others following. The result takes the place of the dice.
- **Ordinary places are fought through too,** on small random maps that suit them. Near camp some are easy, with one or two weak creatures, and some are harder. Farther out there are more and stronger ones.
- **Whoever falls is gone for good.** Health, skills, armor and weapons all count, and anyone can fight.
- **Turns inside count on the day clock,** in place of a fixed time.
- **How runs feel comes first.** A run should be fun and short enough to finish one or two in a sitting on a phone. How the game describes the time comes second.
- **A move inside any place is 1 turn, and a hex on the overland is 10.** A day is about 1.5 times the average number of turns a corpse takes.
- **The squad can walk out early,** keeps what it found and can come back. A place pays by the day only once it is cleared.
- **One food store feeds everyone,** at camp or out. There is no pack, no rations and no limit on how far the squad goes, and no message about having enough food or being able to get somewhere. The player learns that food matters by playing.
- **Running out has clear consequences,** with a note when it happens.
- **The drying rack lets camp hold more food,** and one find makes food holdings yield more.
- **A place card says "Time to clear,"** with no line of steps, no "(guess)" and nobody named as having guessed.
- **Pickups have names,** such as "+3 Snap peas", with one food icon, and they all feed the same. Each place's mix is random, and one of them is odd.
- **No squad score on screen.** It stays hidden and decides what is said at a hard place.
- **Camp gets only what the squad carries out.** Clearing a place adds nothing by itself. What the squad misses stays there, and it can go back for it.
- **No kits.** Gear comes later, when corpses have features that call for it.
- **No gates at an entrance.** The entrance card warns, and the player decides.
- **No clear time for a corpse,** anywhere the player can see.
- Places within a day there and back of the starting camp start scouted. Building an outpost scouts the same ring around it.
- Corpses in a ring are only "bigger and more dangerous", never how much.
- **The player gives everyone a job:** out with the squad, on a cleared place, or one of four camp jobs, one for each attribute: Crafter, Armorer, Ranger and Trader. Each has things only it can do.
- **A place gives its default yield with nobody there,** and that is normal, never a penalty. Whoever is sent to run it is its **Keeper**, who adds a bonus on top. Different attributes give different bonuses, and the game shows the default and the most there could be.
- **Salves, bombs and torches** can be made and packed. In a fight salves heal, bombs slow and torches burn vines.
- **Visitors barter.** There is no money.
- Places near the starting camp read clearly. Later finds depend on the best Wits in the party, and the sharpest person there makes the call.
- **Four attributes,** all from 1 to 10: Strength, Agility, Knack and Wits. Everyone starts with 18 points, 2 to 7 in each. Work at a holding or at camp trains the one it uses, and so do trips.
- **People have names, not types.** The names are from nature and new each game. There is no Hunter, Brewer or Spotter: anyone uses any weapon, from the same base health. The first three always have different best attributes.
- **Skills take the place of levels.** With 6 in an attribute, someone learns one of its two skills. Only buildings have levels.
- Exact numbers are for testing and are kept apart from what the player sees.
- Camp's stores are shown as shelves, with a slim strip on the map.
- **The camp screens** follow the [13 mockups](https://claude.ai/artifact/8FMVJU3hoZHWFxeymkVee3), with tabs along the bottom. Rest is led by pictures. The others, Build among them, balance pictures with short words.
- **Thirteen materials,** listed below.
- **Some quarries hide a mine** with three layers and a boss in the last, and nobody can tell which. Infestations are the sign. A quarry's Keeper always mines, explores and guards a little, and picks one focus. Each layer has a map of its own, joined by stairs, and work goes on above while a new layer waits (Phil, Dec 27). Only an overrun stops it. The boss leaves an artifact or a big haul.
- **Some thickets hide a great tree** (approved Dec 26). It goes up where a mine goes down, by the same rules, and gives heartwood.
- **Each kind of holding will have three tiers of material.** For quarries: stone, then metal, then something like glowstone. Only metal is built, and heartwood for thickets.
- **The forge only makes weapons,** and the squad is as strong as the weapons it carries.
- Dirt roads run to cleared places. Outposts are built on the overland and extend the range.

## The land

- One map of 52 by 52 hexes, drawn from the game's seed in `src/econ/world.ts`. Camp is near one of the corners, so there is a long way to go in one direction.
- The outer edge is closed by ridges and water. Inside, ridges and waters wander across the land. Some have a gap, and some have a corpse lying across the only way through.
- **Every map promises:** a garden, a thicket, a quarry, a stream and an orchard within 9 steps of camp, and a corpse within 10. Between a fifth and just over half of the land can be reached before any corpse is cleared, and all of it in the end.
- There are 58 to 66 ordinary places and 20 to 24 corpses. The six corpses nearest camp are always six different giants.
- **Danger grows with distance.** A corpse has danger 4 near camp and 1 more for about every 9 steps, up to 11. An ordinary place near camp has danger 0, or 2 if it is one of the harder ones. Far out it can have danger 3 or a little more.
- **Ordinary places come in three sizes:** small, fair-sized and large. A large one holds and pays half as much again and takes about half as long again. The far ones tend to be larger.
- **Some places near camp are harder.** Half of the easy ordinary places within 10 steps of camp (rounded down, at least one) are made harder. The garden never is. So every game has both kinds near camp.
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

These are for a fair-sized place. Every place also has 2 more of its first material, and 4 more with three or four clearings (wood for the ruins). One orchard in three has 2 fiber lying in it too, on top of its food. Ordinary places never thin.

## The materials

| Kind | Materials | Where from |
|---|---|---|
| Everyday | food, wood, stone, fiber | Ordinary places |
| From the layers | iron, heartwood | The lower layers of mines, and the upper layers of great trees |
| Giant parts | amber resin, moss, spore sacs, bone, silk | Giants. Silk comes from all of them |
| Still unknown | curled quill, bog pearl | One in each Mossback, one in each Mireback |

Sinew counts as bone, dry bristle as fiber and sun amber as amber resin. Shell plate, drift spores and sky oil are gone. Nothing asks for the two unknown ones yet, and the stores screen says so.

## The giants

Each holds 6 of its own part and 3 silk, and what the table under Inside a giant adds. Once cleared its default yield is 1.5 and 0.5 a day, and the strongest Keeper makes that 3 and 1. A giant gives half as much after 4 days at that rate, down to a tenth, and thins slower when it gives less. The first of each kind also gives a unique find.

| Giant | Part | Unique find |
|---|---|---|
| Mossback | amber resin, and a curled quill | Resin lamp: see 1 hex farther |
| Rootstag | bone | Antler staff: a weapon |
| Mireback | moss, and a bog pearl | Pearl charm: everyone in the squad has 2 more health |
| Burrowback | bone | Digging claw: each turn inside a place takes a quarter less of the day |
| Puffwarden | spore sacs | Drift bladder: places give a quarter more food a day |
| Skywhale | more silk | Oilskin boots: walking takes a fifth less time |

## Inside a giant

- **The map** is the one for that kind of giant in the Lab, drawn from the game's seed, so it is the same each time the squad comes back. The title stays "Unknown giant" until it is cleared.
- **It is cleared when the creature at its heart falls** and the squad is out again. The side rooms are optional.
- **Time:** a planner that knows the way takes 134 turns on average to the heart and out, mostly between 117 and 149. That is two thirds of a day. Finding the way takes a person longer.
- **One more creature** lives in a side room: a moss boar, glow beetles, a puffcap or a vine snake, as tough as the rest of that giant's. It is at least 8 hexes off the ways to the heart, so getting there is as hard as before. It leaves 2 of the giant's own part.
- **Danger** makes creatures tougher: 1.2 times the campaign's health and 1 more damage at danger 4, up to 2.6 times and 3 more at danger 11.
- **What it holds** is about 17 things in all:

| Where | What |
|---|---|
| The creature at its heart | 4 of the giant's own part, 2 silk, and the curled quill or bog pearl |
| Two side rooms | 2 of its own part in one, 1 silk in the other |
| The other creatures | 2 bone and 2 spore sacs |
| The one in the side room | 2 more of its own part |
| Lying about in every giant | Sweet sap that heals (1 amber resin if nobody drinks it) and glowing growth to see by (1 spore sacs) |
| Lying about, more of its own part | 7 amber resin, 2 moss, 1 bone or 1 spore sacs. No more silk in a Skywhale. The Mossback's best piece lies past its heart |

- **The unique find** still comes with clearing it.

## Inside an ordinary place

- **The map** is a clearing at the way in and one to four more behind it, laid out by the campaign's map generator from the game's seed. Each kind of place has its own ground and walls.
- **It is cleared when nothing in it is left alive** and the squad is out again. What has been cleared stays clear between visits.
- **Finds:** everything the place holds lies about in its clearings, in pieces of about 3, with something in every clearing. Food comes in at least 4 pieces. Creatures here leave nothing behind. A harder place near camp has one more clearing, so a little more of its usual find lies there.
- **Names:** food and fiber lying about have names. Each food place has one piece of its odd food, and the rest is up to three of its own, picked for that place. All of them feed the same: the number is the food.

| Place | Its foods | Its odd one |
|---|---|---|
| Garden | Snap peas, squash, runner beans, beets, sweet corn, tomatoes | Moonbeans |
| Orchard | Plums, pears, figs, crabapples, walnuts, quince | Drumfruit |
| Stream | Trout, crayfish, watercress, cattail roots, duck eggs | Glass eels |

Fiber is flax, inner bark or rushes, wherever it lies.
- **Numbers** are in `src/econ/sites.ts`.

| | Near camp (danger 0) | Far out (danger 3 and up) |
|---|---|---|
| Clearings to clear: small, fair-sized, large | 1, 2, 2 | 2, 3, 4 |
| Creatures | One in each clearing, with half the campaign's health | One or two kinds in each clearing, with the campaign's health at danger 3 and 0.2 times more for each point |
| Turns there and back, by a planner that picks up what it sees | 33 on average, mostly 24 to 41 | 59 on average, mostly 38 to 74 |

**Harder places near camp** (danger 2) have one clearing more than an easy one of the same size. Only the far-out creatures of that kind of place live there (the right column below), at 0.7 of the campaign's health, each blow doing 1 more, and nearly half the clearings hold two kinds. What someone says at the entrance is the "About even" line below until the squad's weapons improve.

The starting pair wins 85% of the harder places by itself, with orders to be careful and pushing on at every stop, and loses someone for good in 22% of those visits (445 visits on 160 random maps). A script that plays them well wins 91%. Both win every easy place. Before people had attributes of their own the first number was 76%, and it was 78% with the creatures at 0.75 of the campaign's health.

| Place | Near camp | Also far out |
|---|---|---|
| Garden | Boar, deer | |
| Orchard | Boar, deer | Glow beetles, moss boar |
| Stream | Deer, vine snake | Boar, moss lynx |
| Thicket | Boar, vine snake | Moss boar, moss lynx |
| Reed bed | Vine snake, deer | Glow beetles, boar |
| Quarry | Boar, puffcap | Glow beetles, moss boar |
| Ruins | Puffcap, boar | Glow beetles, moss lynx |

## Mines under quarries

About half of all quarries hide a mine. A quarry's card and its Keeper look the same either way. The rules are in `src/econ/depths.ts`, shared with the great trees below. The numbers are `ECON.depth`, and what is particular to a mine is in `DEPTHS`.

**The Keeper's three jobs.** Every Keeper of a quarry does all three. Their focus, picked on People or the quarry's card, says which gets most of their time. An outpost's crew counts as an average Keeper here too. It can be changed from anywhere.

| Job | Attribute | As the focus | Otherwise |
|---|---|---|---|
| Yield | Strength | The whole Keeper's bonus | Half of it |
| Explore | Agility | The best explorer finds the first tunnel in 3 days and the second in 5. With Agility 8: 4 and 7 | About a third as fast |
| Guard | Strength | Holds off every infestation and drives back one that has begun | Holds off 8% of it for each point of Strength |

- **Training** follows the focus: exploring trains Agility, the other two Strength.
- **Infestation.** Over a mine creatures keep coming up. With nobody there it is overrun in 18 days. Halfway there is a banner, and it shows under Needs you with the days left. A quarry with nothing below never has one.
- **Overrun.** The yield stops, the Keeper flees to camp and is free, and the squad has to clear the deepest layer it had opened again, at danger 2 or more. The layers above stay clear. The map is the same, with only what was left lying in it, and in the first layer other creatures live there now. How far it had been explored is kept, and no tunnel is given away. A layer that waits below goes on waiting.
- **A tunnel found** stops nothing. The mining goes on, and clearing the new layer raises the yield. Creatures keep building up while it waits, and what had built up stays. The search waits for the squad, so until then a Keeper who explores brings the whole yield bonus.
- **Stairs.** Each layer keeps its own map, with what was cleared, found and left there. A new layer puts a stairs tile in the last clearing of the one before. The squad always goes in and out through the main entrance, and takes the stairs down once the layer it stands in is clear. Both ways the turns count. One "Walk out" takes it back through every clear layer and out.
- **Open from the start.** Some large quarries far from camp, at danger 3 or more, have their second layer open from the start: about 1 in 4 of them. Nothing shows it until the first layer is clear. Then the squad can go straight on down, and win both in one visit.
- **Between the second layer and the third** infestations go on as before. Once the boss is dead there are no more.
- **A plain quarry** explored to the end says that nothing lies below. After that, and after the boss, there is no focus to pick and the Keeper only mines.
- **Nothing changes** in a quarry while the squad is inside it.

| Layer | Danger | Clearings: small, fair-sized, large | Holds | Default yield a day once cleared |
|---|---|---|---|---|
| 1, the quarry | its own | its own | 5 stone | 1.75 stone |
| 2 | 1 more, at least 3 | 2, 3, 3 | 5 stone, 4 iron | 2.25 stone, 0.75 iron |
| 3, with the boss | 2 more, at least 4 | 3, 4, 4 | 4 stone, 6 iron | 2.75 stone, 1.5 iron |

A Keeper can bring each yield to double, as anywhere.

- **Who lives there:** puffcaps, glow beetles and moss lynxes in the second layer, glow beetles, moss boars and moss lynxes in the third. **The boss** is a moss boar or a moss lynx with one and a half times the others' health, alone in the last room.
- **What the boss leaves** is settled when its layer is found. The chance of an artifact is 30%, and 8% more for each giant camp has cleared, up to 80%. Each artifact comes up once in a game. Otherwise it drops a haul to carry out: 8 iron, 2 silk and 3 bone, and more for each giant.
- **Artifacts:** the Deep lantern makes the search half as fast again. The Warning bell makes infestations grow half as fast.

**Iron** shows on the build screens once camp has found a tunnel or has some.

| Made of iron | Cost | Needs | What it does |
|---|---|---|---|
| Iron tools | 4 wood, 6 iron | Forge 1 | Tools wear 2.5 points a day in place of 5, for good |
| Iron spear | 4 wood, 4 iron | Forge 2 | The best one-handed spear |
| Crossbow | 4 wood, 4 fiber, 5 iron | Forge 2 | The best bow |

**How hard it is.** Three people and a script that uses no bag, on 11 mines from 4 random maps. The bottom is the hardest fight outside the far giants.

| Squad | Won the bottom | People lost in all |
|---|---|---|
| First forge's weapons | 9 of 11 | 10 |
| Iron spear and crossbow | 10 of 11 | 6 |
| The best there is | 10 of 11 | 5 |

The same script won the second layer in all 29 mines tried with any of those weapons, losing 1 or 2 people in all, and won back all 29 overrun quarries without a loss, even with the first two people and their first weapons.

## Great trees in thickets

About half of all thickets hide a great tree, 3 or 4 in a game. Everything under Mines under quarries holds here too: the Keeper's three jobs, infestations, stairs and a map for each layer, large ones far away with a second layer open from the start, overruns, the boss and what it leaves. Quarries go down and thickets go up. This is what differs:

- **Yield** asks a thicket's Keeper for Knack, for wood and heartwood alike. Exploring still asks for Agility and guarding for Strength, and each focus trains its own attribute.
- **A plain thicket** gives what it always did. Its Keeper can explore it too, and at the end hears that nothing lies above.
- **The creatures** come from above.

| Layer | Danger | Clearings: small, fair-sized, large | Holds | Default yield a day once cleared |
|---|---|---|---|---|
| 1, the thicket | its own | its own | 6 wood | 2.5 wood |
| 2 | 1 more, at least 3 | 2, 3, 3 | 6 wood, 4 heartwood | 3.25 wood, 0.75 heartwood |
| 3, with the boss | 2 more, at least 4 | 3, 4, 4 | 5 wood, 6 heartwood | 4 wood, 1.5 heartwood |

- **Who lives there:** vine snakes, glow beetles and moss lynxes in the second layer, glow beetles, deer and moss lynxes in the third. **The boss** is a moss lynx or a moss boar, alone in the crown.
- **What the boss leaves:** one of the same artifacts as in mines, at the same odds. Otherwise a haul of 8 heartwood, 2 silk and 3 bone, and more for each giant.

**Heartwood** shows on the build screens once camp has found a great tree or has some. Only great trees give it: no visitor sells it, and a Trader cannot order it.

| Made of heartwood | Cost | Needs | What it does |
|---|---|---|---|
| Heartwood shield | 3 fiber, 5 heartwood | Forge 2 | Held in the melee hand. Hits on whoever holds it do 1 less, on top of their armor |
| Heartwood bow | 4 fiber, 6 heartwood | Forge 2 | Light shots that come twice as soon, or a slow one from farther than anything else |

**How hard it is.** The same script as for mines, on the 42 great trees of 6 random maps, three people with no bag.

| Squad | Won the crown | People lost in all |
|---|---|---|
| First weapons | 30 of 42 | 50 |
| First forge's weapons | 38 of 42 | 31 |
| Heartwood shield and bow | 39 of 42 | 22 |
| Iron spear and crossbow | 40 of 42 | 20 |
| The best there is | 41 of 42 | 11 |

It won the second layer in all of them with any weapons, and won back an overrun thicket in 251 of 252 tries. On the same maps' mines it won the bottom in 17 of 28 with first weapons and 23 of 28 with iron, so trees are a little easier.

**To give another kind of place layers,** add an entry to `DEPTHS` (`src/econ/data.ts`) for its yields, haul and words, and one to `LAYERS` (`src/econ/sites.ts`) for what its layers look like and who lives there. The rules, the cards, the Ranger, the artifacts and the squad's stop before the boss follow from that.

## Inside any place

- **Time:** each turn the leader takes counts, 200 to a day. Camp goes on meanwhile.
- **Walking out** is possible whenever nothing is hunting the squad. What it carries goes to camp, and it can come back.
- **What a find is worth** shows on the map: its material's icon and its amount. Picking it up floats the same thing with the food's or fiber's name, such as "+3 Snap peas", and so does what a creature drops. A line at the top counts what the squad carries, which is what the Harvested list shows at the end, with the names of the food in small type under its one Food line.
- **Going back for the rest** works in a cleared place too, as long as something is left. It is not cleared a second time, so it gives no second unique find. Creatures still alive in a giant's side rooms are still there. From an outpost the squad fills its bag first.
- **Food:** everyone goes on eating from camp's store while the squad is inside. A line at the top shows the store, and marks the squad Hungry when it has run out.
- **What everyone brings:** 5 health and 1 more for each point of Strength, shots and blows that hit 1 harder from Strength 8, sight 1 hex farther from Agility 8, and from Knack 8 a salve that heals 1 more and a burr bomb that slows for a round longer. Their skills count too, and so does their armor. Traits do nothing yet.
- **Weapons and the bag** work as the next two sections say.
- **Wounds** last until the squad is at camp or an outpost.
- **Losses:** the weapons and armor of the fallen come home, and the lead passes on. What someone carried is lost when they fall. If nobody comes out, everything they found is lost, and what they had not picked up is still there. Someone at camp takes over. With nobody at camp the game is over.

## The weapons

The squad's strength is the power of what it carries, a rough, hidden measure behind what the squad says at an entrance: one weapon in each hand, or a two-handed one. Making one takes no time and needs a forge of the right level. The squad picks up the strongest camp owns, unless the player picks something else for someone. The power is this sandbox's own measure, and a weapon's reach and hands are shown next to it. What a weapon does in a fight is listed on its card.

| Weapon | Hand | Power | Forge | Cost |
|---|---|---|---|---|
| Bone spear | melee | 1 | none | at the start |
| Hunting knife | melee | 0.5 | none | at the start |
| Hunting bow | ranged | 1 | none | at the start |
| Gnarled staff | two | 1 | none | at the start |
| Sling | ranged | 0.5 | none | at the start |
| Stone spear | melee | 2 | 1 | 3 wood, 4 stone |
| Long bow | ranged | 2 | 1 | 4 wood, 4 fiber |
| Iron spear | melee | 3 | 2 | 4 wood, 4 iron |
| Crossbow | ranged | 3 | 2 | 4 wood, 4 fiber, 5 iron |
| Heartwood shield | melee | 2 | 2 | 3 fiber, 5 heartwood |
| Heartwood bow | ranged | 3 | 2 | 4 fiber, 6 heartwood |
| Ember spear | two | 5 | 2 | 3 amber resin, 3 bone |
| Silk-bound staff | two | 2 | 2 | 4 wood, 3 silk |
| Spore flail | two | 4 | 3 | 6 wood, 5 spore sacs, 4 silk |
| Rib lance | two | 7 | 4 | 10 bone, 6 amber resin, 6 silk |
| Antler staff | two | 3 | none | found in a Rootstag |

| In a fight | Up close | From afar |
|---|---|---|
| Bone spear | 2 damage, reach 2 | |
| Hunting knife | 2, quick | |
| Hunting bow | | 2 at range 4, or 5 at range 5, slow |
| Gnarled staff | 2 | 2 at range 4 |
| Sling | | 2 at range 6, or 4 at range 5, slow |
| Stone spear | 3, reach 2 | |
| Long bow | | 3 at range 5, or 6 at range 6, slow |
| Iron spear | 4, reach 2 | |
| Crossbow | | 4 at range 5, or 7 at range 6, slow |
| Heartwood shield | 2, and 1 armor | |
| Heartwood bow | | 2 at range 5, quick, or 6 at range 7, slow |
| Ember spear | 4, reach 2, burns | 6 at range 4, slow, burns |
| Silk-bound staff | 2, quick | 3 at range 4 |
| Spore flail | 5, and 2 to every other foe next to the one it hits | 3 at range 4, and 1 to those |
| Rib lance | 6, reach 2 | 8 at range 4, slow |
| Antler staff | 4 | 3 at range 4 |

A quick action takes half as long as a normal one, and a slow one twice as long. The numbers are in `src/fight/rules.ts`.

Anyone can use any of them. Whoever leads takes the strongest first, then the second and the third in line take from what is left.

## A person and their gear

- **Gear** can be changed at any time by anyone not in the squad, and by the squad at camp or an outpost. Camp cannot take what someone away from camp carries or wears. A list that cannot change says why.
- **A person's page** is one tap away, on their face. It shows their health, a skill to choose when there is one, their job, what they carry and wear, every attribute once with everything it is good for, and the skills they know. A tap on the job or a gear slot opens the list to choose from. Traits are hidden until they do something in a fight.
- **Armor** is Padded hide (2 more health), Bark plate (hits do 1 less, 2 less health) and Bone mail (hits do 1 less). Camp starts with one of each of the first two, and the Armorer makes more. With none to spare, putting one on someone takes it from another, from camp before the squad.
- **A goal** is one weapon to save for. Camp home says when it can be made.
- **By hand,** whoever is Thrifty, or else has the most Knack, makes salves (2 moss), bombs (2 spore sacs) and torches (1 amber resin, 1 fiber). It takes no time. The stronger things only a Crafter makes. What is made goes in the bag while there is room.
- **Creatures** in the journal are the campaign's eight. The boar and the deer turn up in the garden, and the orchid only at a giant's heart. The others live in giants and in ordinary places. Each goes in once the squad has seen it.

## The bag

The squad shares one bag. Whoever leads can use what is in it, and what one uses is gone for all.

| Thing | In a fight |
|---|---|
| Moss salve | Heals 4, for anyone within 2 hexes. A companion uses one by itself on someone at half health or less |
| Burr bomb | 2 damage to every foe on a hex or next to it, up to 4 hexes away. For 3 rounds they take twice as long over everything |
| Resin torch | Burns away a whole curtain of vines, up to 3 hexes away. Whatever is in the vines catches fire, and so does a moss or fungus creature in the open: 2 damage a round for 3 rounds |
| Strong salve | Heals 8, for anyone within 2 hexes. It shares a button with the salve: whoever uses one takes the weaker, unless the stronger would heal at least 2 more |
| Big burr bomb | 4 damage to every foe within 2 hexes of where it lands, up to 4 hexes away, and slows like a burr bomb |
| Whetstone | Used from the bag inside a place, at no time. Every blow and shot of the squad does 1 more until it is out again. A squad that goes through a place by itself uses one in its first fight there, but not in an easy place |

- **None of them hurts the squad.** Companions never throw a bomb or a torch by themselves.
- **It holds 4 things.** It is filled at camp and at outposts from what camp has.
- **If nobody comes back,** what was in it is lost.

## The people

Three people start camp. Guests move in while there are beds and food. The rules are in `src/econ/people.ts`.

### The words

| Word | What it means |
|---|---|
| Attribute | Strength, Agility, Knack or Wits, from 1 to 10 |
| Job | What someone is sent to do: the squad, a holding (as its Keeper), Crafter, Armorer, Ranger, Trader, or Free |
| Focus | What the Keeper of a quarry or a thicket gives most of their time to: yield, explore or guard |
| Skill | One of two things someone learns with 6 in an attribute, and keeps for good |
| Trait | Something small that sets a person apart from the start. Hidden until it does something |
| Squad | The people who go out together, one to three |
| Expedition | One trip out by the squad, from leaving a base until it is back at one |
| Level | How far a building has come. People have none |

### Who they are

- **Names** come from nature, such as Rowan, Wren and Sorrel. Each game deals them out anew, and no two people share one. A visitor goes by their title until they move in.
- **Everyone starts with 18 points,** 2 to 7 in each attribute. Every way to share them out is as likely as any other. Guests and visitors are dealt the same way as the first three.
- **The first three** each have a different best attribute, with no ties. They never leave, however hungry camp gets.
- **Whoever starts with 6 or more** in an attribute already knows one of its skills, picked at random.

| Attribute | What it does |
|---|---|
| Strength | Keeps stone and iron, guards quarries and thickets, makes armor as the Armorer, adds 1 health a point, and from 8 hits 1 harder |
| Agility | Keeps fiber, explores quarries and thickets, slows infestations as the Ranger, and from 8 sees 1 hex farther |
| Knack | Keeps wood, heartwood and giant parts. A Crafter makes a quarter of a thing a day for each point. From 8, stronger salves and bombs |
| Wits | Keeps food, gets better trades as a Trader, and sizes up new places: roughly from 4, clearly from 8 |

A point counts half of what it did when attributes went to 5, and every cutoff is twice as high. So average yields stay as they were: the average person has 4.5 in each, and had the like of 4.3.

### Skills

With 6 in an attribute, someone chooses one of its two on their page. Camp home says when. The choice is for good.

| Attribute | One | Or the other |
|---|---|---|
| Strength | Fierce guard: as a Keeper, drives infestations back twice as fast | Hardy: 3 more health |
| Agility | Tunnel nose: finds new layers half as fast again | Sharp shot: 1 more damage on every shot |
| Knack | Thrifty: one less material for anything they craft | Healer: salves they use heal 2 more |
| Wits | Haggler: one more trade with each visitor | Mark: can mark a creature, so everyone hits it harder |

A Haggler counts as the Trader, or, with no Trader, in the squad while it is at camp. Thrifty saves some of what the thing takes most of.

### Work and trips train

- A Keeper trains the attribute their place asks for, a Crafter Knack, an Armorer Strength, a Ranger Agility and a Trader Wits. A place that gives two things, such as a stream, trains both, each at half the pace.
- **A day out trains as much as a day of work.** Fighting up close trains Strength, shooting Agility, using salves, bombs and torches Knack, and leading the squad Wits. The days out are shared evenly between everything someone did on the trip, and count once the squad is back at camp or at an outpost. Whoever did nothing learns nothing.
- The first point takes 5 days, and each one after it 2 days more: 5, 7, 9 and so on, up to 10 in the attribute.
- A hungry camp learns nothing.
- A person's page shows a thin bar under each attribute that is being trained or has been.

### Their jobs

- **The squad** is one to three people, chosen at camp. More people are stronger. Whoever stands first leads.
- **A Keeper** runs one cleared place and adds a bonus to its default yield. The next table says how much.
- **An outpost's crew** counts as an average Keeper, with half the bonus, for the two nearest places without one.
- **The four camp jobs** are for one person each. The next section has them.
- People at camp can be given a new job from anywhere. Someone new is free until they get one.
- **Moving someone** onto a filled spot swaps the two people. A swap between the squad and camp happens only at camp, like any change to who goes out.

| The place gives | The Keeper needs |
|---|---|
| Stone, iron | Strength |
| Fiber | Agility |
| Wood, heartwood, giant parts | Knack |
| Food | Wits |

Each point is a tenth of the bonus, which is what lies between the default and twice the default (the garden's food goes to 10), so a thicket that gives 2.5 wood gives 4.25 with a Keeper of Knack 7. Only training reaches 10. "Send to the best places" matches everyone who is free to where they add the most.

### The camp jobs

One for each attribute. Anyone can have any of them, and more of the attribute opens more. A hungry camp gets nothing from the Crafter, the Armorer or the Ranger.

| Job | Attribute | From the start | With more |
|---|---|---|---|
| Crafter | Knack | Salves, bombs and torches | Strong salve at 4, big burr bomb at 6, whetstone at 8 |
| Armorer | Strength | Keeps the tools at 100, for nothing | Padded hide at 4, bark plate at 6, bone mail at 8 |
| Ranger | Agility | Infestations grow slower everywhere, by an eighteenth for each point. Brings 0.125 food or fiber a day for each point | |
| Trader | Wits | A visitor every 3 days in place of 5, better trades, and trades while the squad is out | Orders at 4, iron and silk at 8, artifacts at 10 |

- **The player picks what the Crafter makes.** Until then they make whichever basic thing there is least of. A basic thing takes 4 days divided by their Knack, and each of the others twice that. They stop at 3 of a kind.
- **The player picks what the Armorer makes.** Until then they only see to the tools. A piece takes 24 days divided by their Strength, so 4 days at 6. They stop once there is one for everyone.
- **Materials are taken when a thing is done.** While camp has too few, the work waits and nothing is lost. A new choice keeps the work done so far.
- **The Ranger** brings whichever of food and fiber fills less of its store. With Agility 8 an unguarded mine or great tree lasts 33 days in place of 18. That counts on top of what its Keeper holds off and of the Warning bell. It does not help a Keeper to drive an infestation back.
- **An order** is for the next visitor, who brings it in place of their own goods, at the usual price. It can be any material but food and heartwood, with iron and silk only from Wits 8.
- **From Wits 8** every visitor also sells iron and silk, for the same thing they ask for.
- **With Wits 10** about one visitor in three has an artifact, for 10 silk and 10 bone and one of their trades. Only the Deep lantern and the Warning bell, each once in a game, and never one that a boss holds.

| Made by | Thing | Cost |
|---|---|---|
| Crafter | Strong salve | 3 moss, 1 silk |
| Crafter | Big burr bomb | 3 spore sacs, 1 bone |
| Crafter | Whetstone | 2 stone, 1 amber resin |
| Armorer | Padded hide | 5 fiber |
| Armorer | Bark plate | 5 wood, 2 amber resin |
| Armorer | Bone mail | 4 bone, 3 silk |

**What a Ranger changes,** for the scripted player below on the same 18 maps. With one, whoever is not in the squad and has the most Agility becomes the Ranger once camp holds a quarry, and stays it.

| | No Ranger | A Ranger |
|---|---|---|
| Quarries overrun in a game, on average | 8.5 | 5.3 |
| In the middle, and the range | 7 (3 to 25) | 4 (2 to 12) |
| Day everything is cleared, in the middle | 108 | 107 |

## The visitors

A visitor stays 2 days and trades up to 3 times. They ask for what camp has most of, out of what they take, and offer what it has least of. Three may stay for good if there is a spare bed and they have traded once.

| Visitor | Takes | Gives | Best stat | Stays |
|---|---|---|---|---|
| Silk Picker | silk, fiber | bone, amber resin | Wits | yes |
| Tusk Peddler | wood, stone, silk | amber resin, spore sacs, bone | Wits | yes |
| Lost Gardener | food, fiber | moss, spore sacs | Knack | yes |
| Rope Seller | wood, stone, fiber, bone, moss | wood, stone, fiber | none | no |

| Trade | No Trader | Wits 2 and 3 | Wits 4 to 7 | Wits 8 to 10 |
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
| Found, best Wits 2 or 3: Rough | Also its size and how long it takes | The same |
| Found, best Wits 4 or 5: Clear | Also its danger, how much is in it and what it pays | The same |
| Visited | All of it | "Unknown giant" |
| Cleared | What it pays, and what is still inside | Its name, what it pays, and what is still inside |

- **The ring** around the starting camp is half a day's walk out, 10 steps over open ground, so ridges and water shorten it. Everything in it reads clearly. A new outpost finds the same ring, read by whoever in the party has the best Wits.
- **On a trip** places are sized up as they come into sight. A sharper look later replaces a duller one.
- **The Journal** has what happened, by day. It also lists the places near camp, those found on trips, and the cleared ones. It does not say who sized a place up.
- **The entrance card** has a list of everything there is to carry out, less what the squad already took, and a list of the expected daily yield and the time to clear. In place of any score, the sharpest in the squad says what they make of it: the more Wits, the clearer they are. Under Heads up are health bars for the wounded, worn tools and hunger. For a corpse the unknown lines say so. The rules of going in are in How camp works, and only "Whoever falls is gone for good" is on the card.
- **The result card** has one Harvested list of what the squad carried out, then what is still inside, any unique find, who fell, and the expected daily yield. Other news gets a message of its own. After an early walk out of a giant what is still inside is unknown.
- **The playtest view** is Test tools in the menu, off by default. It names every place on the whole map with its exact danger, adds the sums behind each card and store, and has shortcuts to clear a place, rest and fill the stores. Clearing a place that way gives everything in it, since nobody walks it. Everything it adds is dashed blue with a TEST tag. The player view is the default.

## What the squad says at an entrance

The squad's strength against the place's danger is worked out as before and never shown. It picks one of four lines by how they compare, and the speaker's Wits picks how clear it is, in the same three steps as above. `src/econ/advisor.ts` has the words.

| Danger against strength | Wits 1 | Wits 4 or 5 |
|---|---|---|
| Well under it | "Looks all right, I think." | "Only small trouble here. We are well armed for it." |
| About even | "I am not sure about this one." | "We are about evenly matched. Salves would help." |
| A little over | "I do not like how quiet it is." | "We are out-armed here. Better weapons first would be wise." |
| Far over | "Something feels very wrong here." | "Not all of us would come out. Come back with much better weapons." |

## Going in unprepared

- **At a corpse** nothing is rolled. The squad starts with strength 3. A planner played 12 random maps for each squad below. It does not use bombs or torches.

| Squad | Danger | Won with an empty bag | With 4 salves |
|---|---|---|---|
| The first two, first weapons | 4 to 5 | 11 of 12, 2 people lost | 12 of 12, nobody lost |
| Three, first forge's weapons | 5 to 6 | 11 of 12, 2 lost | 12 of 12, nobody lost |
| Three, second forge's | 6 to 8 | 12 of 12, 4 lost | 12 of 12, nobody lost |
| Three, the best there is | 9 to 11 | 12 of 12, 4 lost | 11 of 12, 3 lost |

- **At an ordinary place** near camp the starting pair won all 50 easy places a planner tried, with hardly a scratch. In dangerous ones the first two forges' weapons and three people won 47 of 50 with an empty bag and lost 18 people in all. With 4 salves they won all 50 and lost 7.

## The squad on its own

A test Phil asked for on Dec 24, 2026: is choosing the squad, its gear and its orders more fun than steering every fight? The entrance has a second button, "Let the squad clear it". Going in by hand is unchanged, and so are the fight rules, the day clock and what a place pays. `src/econ/squad.ts` has the rules.

| Order | One way | The other way |
|---|---|---|
| Fight | Aggressive: walk up to whatever hunts them | Careful: stand and shoot while it comes, and use salves from three fifths of health down |
| Take | Everything: every room and every find | Straight for the goal: only what has to fall, and finds within 3 steps of the way |
| Leave | When someone is badly hurt: pull back, also from a fight | Never |

- **It knows only what it has seen.** It walks to the edge of the fog, to finds in sight, and to creatures it sees or remembers.
- **What everyone carries counts.** It fights with their weapons, health and skills, and uses the salves, bombs and torches in the bag.
- **Watching** is on the normal map at 1x or 4x. Skip plays on to the next stop or the end.
- **Take over** works at any time, also in a fight. The player leads from the leader's next turn, and can hand the lead back.
- **Stops:** three at the most in one visit. Someone is badly hurt (two fifths of their health or less) and nothing hunts the squad, a side room has something in it, a fight is ahead and someone is worn, or the last fight of a giant or a mine's boss is ahead. The choices are Push on, Rest or Look inside, and Leave.
- **A rest** takes 20 turns of the day and gives everyone 3 health. It ends early if something comes.
- **The result card** shows how everyone came out and who fell, what was won and what was carried out.
- **If it gets nowhere** for 110 turns it heads out. If it cannot get out either, it asks the player to take over. That has not happened in any test since it was tuned.
- These visits are not in the playtest view's list of runs, since they say nothing about how long a place takes a person.

How it does, pushing on at every stop and leaving when someone is badly hurt:

| Squad and place | Order | Won | Came out early | Nobody came back | People lost | Turns |
|---|---|---|---|---|---|---|
| First two, ordinary places near camp, everything | Careful | 368 of 368 | 0 | 0 | 0 | 38 |
| The same | Aggressive | 368 of 368 | 0 | 0 | 0 | 37 |
| First two, the nearest giant, straight for the goal | Careful | 15 of 25 | 8 | 2 | 8 | 178 |
| The same | Aggressive | 14 of 25 | 10 | 1 | 8 | 177 |
| Three with forged weapons (the first two up to danger 4), ordinary places far out, everything | Careful | 96 of 127 | 21 | 10 | 44 | 73 |
| The same | Aggressive | 91 of 127 | 23 | 13 | 58 | 68 |

The bag was empty in all of them. Taking everything out of a giant is about 430 to 470 turns, more than two days, because it does not know the way.

Those were measured before the harder places near camp, the extra creature in every giant, the four attributes and the mines. With all of them in, but before people had names and skills of their own, on the same orders:

| Squad and place | Order | Won | Came out early | Nobody came back | People lost | Turns |
|---|---|---|---|---|---|---|
| First two, easy places near camp (danger 0) | Either | 280 of 280 | 0 | 0 | 0 | 37 |
| First two, harder places near camp (danger 2) | Careful | 36 of 49 | 9 | 4 | 11 | 61 |
| The same | Aggressive | 38 of 49 | 10 | 1 | 12 | 61 |
| Three with first weapons, winning back an overrun quarry | Either | 10 of 10 | 0 | 0 | 0 | 50 to 52 |
| The same, a mine's second layer | Careful | 8 of 10 | 2 | 0 | 2 | 58 |
| The same | Aggressive | 10 of 10 | 0 | 0 | 0 | 59 |
| Three with the first forge's weapons, a mine's bottom layer | Careful | 8 of 10 | 2 | 0 | 6 | 74 |
| The same | Aggressive | 5 of 10 | 5 | 0 | 10 | 59 |
| Three with the iron spear and crossbow, the bottom layer | Careful | 6 of 10 | 4 | 0 | 8 | 68 |
| The same | Aggressive | 7 of 10 | 3 | 0 | 4 | 69 |

- **In a mine** the squad is sent into a new layer or an overrun quarry the same way as into any place. It goes in through the entrance, takes the stairs by itself, goes on down when the next layer is open too, and walks out the way it came. Nobody has read what a new layer holds, so with the order to take everything it looks into every corner.
- **Before the boss of a mine or a great tree** it stops and asks, as soon as any of the last room comes into sight (added Dec 26). It counts toward the three stops.

## The clock

- 200 turns make a day. A hex takes 10 turns, so 20 hexes are a day's walk. With the oilskin boots a hex takes 8.
- Inside a place each move is 1 turn.
- **Where 200 comes from:** a planner went through 180 corpses on 60 random maps with a squad fit for each, and won 174 of them in 134 turns on average. One and a half times that is 201. That planner picks up nothing off its way. One that picks up what it sees takes 144, which would ask for 216. Danger hardly matters: the averages for near and far corpses are within 5 turns of each other. `tests/econDay.test.ts` measures it again.
- **To set it from real play:** the playtest view keeps the turns and minutes of every visit, and the menu there shows the average and the day it asks for.
- Resting passes days, at camp or at an outpost. Camp menus take no turns.

## Food and walking

- **One store.** Everyone eats 2 food a day from it, wherever they are. A bare camp starts with 20, which is a little over three days for three people.
- **No limit on walking.** Any ground the squad knows can be walked to, though it takes days off the clock and everyone eats meanwhile.
- **Running out** is when someone goes without at the end of a day. It is written once, and a small Hungry mark stays until food comes in. While it lasts:
  - Every blow and shot of the squad does 1 less damage, never below 1. Nobody loses health.
  - Keepers add nothing. The default yields and the outpost crews go on.
  - The Crafter makes nothing.
  - After two days guests at camp start to leave, one a day. The first three never do.
- **Nothing warns** that food is running low. The store's shelf shows its amount and what a day takes.
- **Outposts** go up on a cleared place at least 6 hexes from any other base, for 10 wood and 8 stone, 2 more of each every time. They take a quarter of a day. The squad heals fully on arrival, can wait a day there, change its gear and fill its bag. The crew is an average Keeper (1.5x yield, about 1.2x for the garden's food) for the two nearest places without one, and the card shows each place's real figure when it differs, and its scouts cover the ring around it. The place keeps its name and icon, with an Outpost tag on its card and a small hut on the map.
- **Later:** vehicles or pack animals, to make long walks shorter.

## Upkeep

- **Keepers:** nobody has to run a place. It gives its default yield either way.
- **Tools** lose 5 points a day. Under 50% cleared places give half, except the garden. Fixing costs 3 wood and 2 stone. Iron tools lose 2.5. With an Armorer they lose nothing.
- **Caps:** camp holds 30 food and 20 of each material at first. A full store takes nothing more, and a giant does not thin then.
- **The garden** feeds three people forever once it is cleared, so a camp that has it cannot go hungry for long. The best Keeper would bring it to 10 food, enough for five, so a bigger camp needs more than the garden.

## The camp screens

- **Camp home** opens whenever the squad comes home. It starts with what needs you: no food, a visitor, tools wearing, someone free while a place has no Keeper, a store about to be full. The camp button shows how many there are. Under that is a shelf for each store: a bar filled against its cap, tomorrow's gain in a paler green, and an amber end when it is nearly full.
- **News** has one place for each event, set in `src/econ/events.ts`. A result card says only what the visit came to.

| Shows as | Events |
|---|---|
| Stop card | A place overrun, someone leaving camp, a giant cleared |
| Banner | The food ran out, creatures building up, worn tools, a new level, a visitor, a skill to choose, someone moving in, a place explored to the end, something the Crafter or Armorer made |
| Result card | A place cleared or won back, what was carried out, walking out, someone fallen, nobody coming back |
| Journal only | An attribute going up, a skill learned, what the player built, made, fixed or traded, an outpost, a visitor given a bed, a whetstone used |

Banners stay 6 seconds. Everything is in the Journal too, and what is unsettled stays under Needs you.
- **Stores** opens from a shelf. One shelf at a time shows what comes in and what goes out. A short line appears only when something needs attention. For food that is only once it has run out.
- **Wait a day** shows tomorrow on the same bars, with what is used up in stripes, and waits one day or three.
- **People** is where jobs are given. Hold a face and drag it onto the squad, a holding, a camp job or Free. A mouse drags at once. Or tap a spot's name to choose from a list. While someone is carried, each holding shows what they would add there, and spots they cannot take are dimmed. Each holding has one line for each thing it gives, such as "Food 2.5", with no max and no bar. Choosing a Keeper lists what each would make of it, such as "2.5 → 4 (1.6x)". Place cards and the Journal use the same lines.
- **Set out** is the last look before leaving: who goes, the leader first, and the bag.
- **Crafting** is the other half of Build: the weapons the forge can make, and what is made by hand.
- **The menu** has the camera, how camp works and a new game. At its foot are the switches for testing: the test tools, the notes and the Note button.
- **On the map** a slim strip shows food, wood, stone and fiber, and Hungry beside food when it has run out. A tap opens the shelves.

## Saving, the story and the end

- **There is one game, saved by itself** in the browser: at every change at camp and on the map, on going into a place, at each room entered or cleared, when someone falls, on coming out, and whenever the page is hidden or closed. A reload puts the player back where they were, in the middle of a fight too, so reloading undoes nothing.
- **Three story cards,** each shown once a game and spoken by whoever is there: a new camp, warm ground at the first giant, and what lay under the hill after it is cleared. They come from the old campaign's opening, its warm ground, seed and lookout. The Journal keeps the campaign's creatures and field notes.
- **A game ends when nobody is left.** A card says how many days it lasted and what was cleared, and starts a new game. Nothing else ends it.
- **A new game** is a new land with new people and giants, and takes the place of the old one.
- **Older saves.** A save from before the stairs still opens: clear layers stay clear, with nothing left in them, and a squad that was inside a mine or a great tree stands at its entrance with what it carried brought home. When a save cannot be read at all, a card says so and a new game starts.

## Buildings

The first level of each costs only wood, stone and fiber. The later ones need giant parts. Each card says its level ("Level 1 of 3"), the number now and after the next level ("Beds 3 → 5") or the weapons the forge adds, and one bar for each material filling toward its cost, stacked so they all start at the same edge.

| Building | Levels | What it does | Later levels need |
|---|---|---|---|
| Guest hut | 3 | Beds 5, 7, 10, with a guest every 2 days | silk |
| Drying rack | 3 | Food cap 50, 75, 100 | moss, silk |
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

Days are from 18 random maps by a scripted player that knows the exact numbers. It does not fight: it waits until its strength matches a corpse, spends 160 turns inside, wins, and carries out the share that the planner above does when it picks up what it sees. Ordinary places take the time the advisor guesses. It finished every one and never ran out of food, since it clears food places early. A person will take a different path: one who clears no food place goes hungry at the end of day 4.

1. **Around camp.** Ordinary places first, then the first building between days 1 and 6.
2. **The first corpse,** most often around day 6. The earliest was day 4 and the latest day 15. A person can go in sooner.
3. **Spreading out.** Every building was finished between days 37 and 75, and on half of the maps by day 57.
4. **The far lands.** Everything is cleared between days 84 and 107.

**What one food store changed,** for the same player on the same maps. Before had the pack and its travel limit, with half rations inside.

| Day of | With the pack: median (range) | With one store: median (range) |
|---|---|---|
| First building | 3 (1 to 5) | 2 (1 to 6) |
| First corpse | 8.5 (4 to 15) | 6 (4 to 15) |
| Every building at level 1 | 17 (9 to 42) | 20.5 (7 to 40) |
| Second forge | 30 (16 to 46) | 28.5 (13 to 45) |
| Every building finished | 59.5 (38 to 106) | 57 (37 to 75) |
| Everything cleared | 97.5 (86 to 112) | 95 (84 to 107) |

Keepers, added just before, had slowed the same player's buildings by a few days (median 54 to 59.5) and left its first corpse where it was.

**What four attributes and training changed** (they were called skills then, and went to 5), for the same player on the same maps, against the harder places near camp alone. That player gives out Keepers but never trades or names a Crafter, so trading is not in these days.

| Day of | Six stats: median (range) | Four that grow: median (range) |
|---|---|---|
| First building | 2.5 (1 to 6) | 2.5 (1 to 6) |
| First corpse | 7 (4 to 15) | 7 (4 to 15) |
| Every building at level 1 | 19 (7 to 44) | 19 (7 to 44) |
| Second forge | 29 (12 to 47) | 29.5 (12 to 47) |
| Every building finished | 52.5 (40 to 94) | 53 (38 to 81) |
| Everything cleared | 94 (82 to 109) | 95.5 (81 to 103) |

**What mines changed,** for the same player on the same maps, against the four attributes alone. That player has every quarry explored, and guarded once an infestation is halfway.

| Day of | Without mines: median (range) | With mines: median (range) |
|---|---|---|
| First building | 2.5 (1 to 6) | 2.5 (1 to 6) |
| First corpse | 7 (4 to 15) | 7 (4 to 15) |
| Every building at level 1 | 19 (7 to 44) | 21.5 (9 to 41) |
| Second forge | 29.5 (12 to 47) | 29 (15 to 45) |
| Every building finished | 53 (38 to 81) | 54 (39 to 87), on 17 of 18 maps |
| Every place cleared once | 95.5 (81 to 103) | 104.5 (91 to 122) |

It found a first tunnel on 15 maps, around day 42 (22 to 87), and killed a boss on 11, around day 77. Quarries were overrun 5 times a game, from 0 to 9. It ended with about 50 iron it had no use for.

**What faster mines changed.** The numbers above were measured with searches taking twice as long and an overrun after 20 days. With both halved, the same player on the same 18 maps cleared every place once around day 108.5 (92 to 126), up from 104.5. It found a first tunnel on 17 maps, around day 42 (16 to 79), and killed a boss on 16, around day 78.5 (35 to 100). Quarries were overrun 7.5 times a game at the median (1 to 16), up from 5.

**What people of their own changed.** The same player on the same 18 maps, against the version just before: a first corpse on day 7 (4 to 15) both times, every building at level 1 on day 22.5 (9 to 42) after 22, and every place cleared once on day 108.5 (96 to 123) after 110. That player does not fight, so its people learn only from their jobs and from leading.

**What great trees changed.** The same player on the same 18 maps, before and after. Everything cleared means every place, and every layer found by then. The Ranger is the one described under The camp jobs.

| | Before | With great trees |
|---|---|---|
| First corpse | day 7 (4 to 15) | day 7 (4 to 15) |
| Everything cleared, no Ranger | day 109.5 (96 to 123) | day 122 (105 to 140) |
| Everything cleared, a Ranger | day 108.5 (96 to 127) | day 115.5 (103 to 132) |
| Overruns in a game on average, no Ranger | 8.3 | 15.3, of them 8.5 in thickets |
| Overruns in a game on average, a Ranger | 5.1 | 7.6, of them 3.7 in thickets |

So clearing everything takes about 12 days longer, or 7 with a Ranger, who matters more than before. That player ends with about 100 heartwood it has no use for, as it does with iron.

**What stairs changed.** Work that goes on and creatures that build up while a layer waits, against the version just before, on 54 maps: the same 18 and 36 more. The aim was about 8 overruns a game without a Ranger. At the old 10 days the new rules gave 18.2 on the first 18 maps, so an unguarded place now lasts 18 days.

| | Before | With stairs, 18 days |
|---|---|---|
| Overruns in a game on average, no Ranger | 13.2 | 8.2 |
| Overruns in a game on average, a Ranger | 6.8 | 3.4 |
| Everything cleared, no Ranger, median of each 18 maps | day 122, 112, 121 | day 118, 114.5, 116 |
| Everything cleared, a Ranger, median of each 18 maps | day 115.5, 113.5, 109.5 | day 115.5, 114, 112 |

At 20 days it was 7.2 and 3.1. The later maps have fewer overruns than the first 18, so "Before" is lower here than in the table above.

## Open questions

- A map has 5 to 16 quarries, so a big camp may win one back every couple of weeks. Is that a story or a chore? Fewer mines or slower infestations would both ease it.
- Iron piles up once the tools and both weapons are made. Should later buildings ask for it?
- Is sending the squad in with orders more fun than steering it? At the easy places near camp the orders make no difference yet, since the first two win everything there.
- A day is 200 turns from a planner that knows the way. How many turns and minutes does a corpse really take a person, and should the day be longer?
- Should a squad that never comes out lose everything it had picked up, now that this is all camp gets? Or should some of it lie where they fell?
- Is it worth walking all of a giant? The last quarter of what it holds takes a planner 80 more turns.
- Is losing people for good right for guests too, and in ordinary places, or should some come home hurt?
- Is about 10 days of ordinary places before a safe first corpse the right amount of grind?
- Each giant part comes from one or two kinds of giant, so an unlucky deal can hold up the Ember spear or the drying rack for weeks. Visitors now trade parts. Is that enough, or too easy a way round?
- The workshop only makes room for materials. Should things be made there, and not only by hand?
- Is a bag of 4 things the right size, and should companions throw bombs by themselves?
- Skills and armor count in a fight but not in what the squad says at an entrance. Should they?
- Do the warnings say enough to make going in early a real choice?
- About 22 outposts is a lot. Should each reach farther, so there are fewer?
- After about day 50 materials pile up with nothing to buy. Vehicles, weapons, trade and visitors could use them.
- Four of 18 maps finish building 23 days or more later with Keepers. Is that too slow, or does a person who moves Keepers around avoid it?
- Is giving out jobs a real choice, or a chore once there are many places?
- The squad does nothing while it rests at camp. Should its people work then?
- Some maps start slower than others. Is that good variety, or should the maps be more even?
