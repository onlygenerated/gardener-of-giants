# Camp economy: days, upkeep and expansion

Status: draft (Dec 22, 2026, fifth version)

Builds on "Camp economy" and "Party" in the [design doc](../mvp-prd.md#camp-economy). There is a sandbox in the Lab (`?lab=economy`) where places are cleared without a fight. The campaign does not use any of this. All numbers are starting guesses and live in `src/econ/data.ts`.

**What would change in the design doc:** cleared places pay per day, not per trip; camp costs something to run; the overland becomes one large map under fog, with no regions. Scouts and a camp advisor tell the player roughly what lies near a base.

## The idea

Ordinary places give the practical things a camp is built from. Giants' corpses give the strange materials and the unique items. Camp lives off the ordinary places while it gets strong enough for a corpse. Nothing stops a weak squad from going in, but it will probably come out with less than it had. Clearing a corpse can open the way to more land.

## Decided by Phil

- **One big map, no regions.** What matters about a place is its distance from the starting camp. The land is new each game, and its edges cannot be crossed.
- Corpses are dealt out at random each game. This fits the roadmap, which draws the first corpse from six species.
- The first corpse takes less than a day to clear.
- **No kits.** Gear comes later, when corpses have features that call for it.
- **No gates at an entrance.** The entrance card warns, and the player decides.
- **No clear time for a corpse,** anywhere the player can see.
- Places within a day there and back of the starting camp start scouted. Building an outpost scouts the same ring around it.
- Corpses in a ring are only "bigger and more dangerous", never how much.
- A camp advisor makes rough guesses about ordinary places: size, danger and time.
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
- **Danger grows with distance.** A corpse has danger 4 near camp and 1 more for about every 9 steps, up to 11. An ordinary place near camp is quiet. Far out it can have danger 3 or a little more.
- **Ordinary places come in three sizes:** small, fair-sized and large. A large one pays half as much again and takes twice as long. The far ones tend to be larger.
- The squad sees 3 hexes around it.

| Place | Reward | Pays a day |
|---|---|---|
| Garden (one, by camp) | 6 food, 2 fiber | 7 food, 1 fiber, with no hands and no tools |
| Orchard | 8 food | 5 food |
| Stream | 4 food, 2 fiber | 3 food, 1.5 fiber |
| Thicket | 6 wood | 5 wood |
| Reed bed | 6 fiber | 4 fiber |
| Quarry | 5 stone | 3.5 stone |
| Ruins | 8 wood, 8 stone, 1 silk | 1 wood, 1 stone |

These are for a fair-sized place. It takes a quarter of a day to clear, ruins half a day. Ordinary places never thin.

## The materials

| Kind | Materials | Where from |
|---|---|---|
| Everyday | food, wood, stone, fiber | Ordinary places |
| Giant parts | amber resin, moss, spore sacs, bone, silk | Giants. Silk comes from all of them |
| Still unknown | curled quill, bog pearl | One in each Mossback, one in each Mireback |

Sinew counts as bone, dry bristle as fiber and sun amber as amber resin. Heartwood, shell plate, drift spores and sky oil are gone. Nothing asks for the two unknown ones yet, and the stores screen says so.

## The giants

Each gives 6 of its own part and 3 silk when cleared, then 3 and 1 a day. A giant pays half as much after 4 days of full work, down to a tenth. The first of each kind also gives a unique find.

| Giant | Part | Unique find |
|---|---|---|
| Mossback | amber resin, and a curled quill | Resin lamp: see 1 hex farther |
| Rootstag | bone | Antler staff: a weapon for the Brewer |
| Mireback | moss, and a bog pearl | Pearl charm: a failed expedition costs no one |
| Burrowback | bone | Digging claw: clearing takes a quarter less time |
| Puffwarden | spore sacs | Drift bladder: pack holds 5 more |
| Skywhale | more silk | Oilskin boots: walking takes a fifth less time |

## The weapons

The squad's strength is the power of what it carries: one weapon in each hand, or a two-handed one. Making one takes no time and needs a forge of the right level. The squad picks up the strongest camp owns.

| Weapon | Who | Hand | Power | Forge | Cost |
|---|---|---|---|---|---|
| Bone spear, Hunting bow | Hunter | one each | 1 each | none | at the start |
| Gnarled staff | Brewer | two | 1 | none | at the start |
| Stone spear | Hunter | melee | 2 | 1 | 3 wood, 4 stone |
| Long bow | Hunter | ranged | 2 | 1 | 4 wood, 4 fiber |
| Ember spear | Hunter | two | 5 | 2 | 3 amber resin, 3 bone |
| Silk-bound staff | Brewer | two | 2 | 2 | 4 wood, 3 silk |
| Spore flail | Brewer | two | 4 | 3 | 6 wood, 5 spore sacs, 4 silk |
| Rib lance | Hunter | two | 7 | 4 | 10 bone, 6 amber resin, 6 silk |
| Antler staff | Brewer | two | 3 | none | found in a Rootstag |

## What the player knows

| The place is | Ordinary place | Corpse |
|---|---|---|
| Under fog | Nothing | Nothing |
| Seen from afar | "Unknown place" | "Unknown place" |
| In a scouted ring | Kind, rough size, danger and time | "Something huge": bigger and more dangerous than the rest |
| Visited | The same, with what it gives | "Unknown giant", with the danger next to your strength |
| Cleared | What it pays | Its name, and what it pays |

- **The ring** is half a day's walk out, 10 steps over open ground, so ridges and water shorten it. The scouts also uncover that ground.
- **The entrance card** has five parts: what you get, what it costs, whether you are ready, what you lose if it fails, and anything to watch out for. For a corpse it says that nobody can tell how long it takes.
- **The playtest view** is the Test button in the sandbox. It names every place on the whole map with its exact danger and time, adds the sums behind each card and store, and has shortcuts to clear a place, rest and fill the stores. Everything it adds is dashed blue with a TEST tag. The player view is the default.

## Going in unprepared

- **Too weak:** the squad starts with strength 3. The best weapons of each forge level bring it to 5, 7, 9 and 11. Each point of danger over strength is a 35% chance of failing, 95% at most. Failing costs half the spare rations and, at a corpse, one person.
- **Too little food:** the squad turns back with nothing when only the food for the walk home is left.
- The squad of two always comes home.

## The clock

- 100 turns make a day. A hex takes 5 turns, so 20 hexes are a day's walk.
- A corpse takes a third of a day plus a tenth for each point of danger: 0.7 days for the first, 1.4 for the last. The player is never told.
- Resting passes days, at camp or at an outpost. Camp menus take no turns.

## Reach

- Everyone eats 2 food a day. The squad of two eats from its pack, which holds 5 rations at first and 20 with a full drying rack.
- The squad can only step where the pack still gets it back to camp or an outpost, so it is never stranded. Ground out of reach is hazy on the map.
- **Outposts** go up on a cleared place at least 6 hexes from any other base, for 10 wood and 8 stone, 2 more of each every time. They take a quarter of a day. The pack is filled there from camp's stores, the crew tends the two nearest places, and its scouts cover the ring around it.
- **Later:** vehicles or pack animals, for ground too far for outposts alone.

## Upkeep

- **Hands:** each person at camp tends one place, the best paying first. A place nobody tends pays half.
- **Tools** lose 5 points a day. Under 50% cleared places pay half. Fixing costs 3 wood and 2 stone.
- **Hunger:** a hungry camp tends nothing. After two hungry days guests start to leave, but never the first three people.
- **Caps:** camp holds 30 food and 20 of each material at first. A full store takes nothing more, and a giant does not thin then.
- **The garden** feeds the first three people forever, so a bare camp cannot die.

## The stores

- **Camp home** opens whenever the squad comes home. It starts with what needs you: food running low, tools wearing, a store about to be full. Under that is a shelf for each store: a bar filled against its cap, tomorrow's gain in a paler green, an amber end when it is nearly full, and a dashed person marked "half" when nobody is on a place that feeds it.
- **Stores** opens from a shelf. One shelf at a time shows what comes in and what goes out. A short line appears only when something needs attention.
- **Rest** shows tomorrow on the same bars, with what is used up in stripes, and rests one day or three.
- **On the map** a slim strip shows food, wood, stone, fiber and the pack. A tap opens the shelves.

## Buildings

The first level of each costs only wood, stone and fiber. The later ones need giant parts. Each card shows what there is now, what the next level adds in dashes, and one bar for each material filling toward its cost.

| Building | Levels | What it does | Later levels need |
|---|---|---|---|
| Guest hut | 3 | Beds 5, 7, 10, with a guest every 2 days | silk |
| Drying rack | 3 | Pack 9, 14, 20. Food cap 50, 75, 100 | moss, silk |
| Workshop | 3 | Material cap 30, 45, 60 | bone, silk |
| Forge | 4 | Makes better weapons | silk, bone |

## How it expands

Days are from 48 random maps by a scripted player that knows the exact numbers and waits until a corpse is safe. It finished every one. A person will take a different path.

1. **Around camp.** Ordinary places first, then the first building between days 1 and 7.
2. **The first corpse,** most often between days 7 and 13. The earliest was day 5 and the latest day 17.
3. **Spreading out.** Every building is finished between days 34 and 96.
4. **The far lands.** Everything is cleared between days 86 and 118, with 15 to 27 outposts.

## Open questions

- Is about 10 days of ordinary places before a safe first corpse the right amount of grind?
- Each giant part comes from one or two kinds of giant, so an unlucky deal can hold up the Ember spear or the drying rack for weeks. Is that a good reason to explore, or should visitors trade parts?
- Without kits the workshop only makes room for materials. Is that enough until there is gear?
- Do the warnings say enough to make going in early a real choice?
- About 22 outposts is a lot. Should each reach farther, so there are fewer?
- After about day 50 materials pile up with nothing to buy. Vehicles, weapons, trade and visitors could use them.
- Should you choose who tends what?
- Some maps start slower than others. Is that good variety, or should the maps be more even?
