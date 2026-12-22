# Camp economy: days, upkeep and expansion

Status: draft (Dec 22, 2026, third version)

Builds on "Camp economy" and "Party" in the [design doc](../mvp-prd.md#camp-economy). There is a sandbox in the Lab (`?lab=economy`) where places are cleared without a fight. The campaign does not use any of this. All numbers are starting guesses and live in `src/econ/data.ts`.

**What would change in the design doc:** cleared places pay per day, not per trip; camp costs something to run; the overland becomes one large map under fog.

## The idea

Ordinary places give the practical things a camp is built from. Giants' corpses give the strange materials and the unique items. Camp has to live off the ordinary places for a while before it can take on a corpse, and each corpse makes the next land reachable.

## Decided by Phil

- Corpses are dealt out at random each game. This fits the roadmap, which draws the first corpse from six species.
- A corpse has no name until it is explored. The sandbox shows names for now, with a switch in the menu.
- The first corpse takes less than a day to clear.
- Every region has ordinary places next to its one or two corpses.
- The world is 4 by 4 regions on one map, uncovered as you explore, with home in a corner. The land is new each game, and its edges cannot be crossed.
- Dirt roads run to cleared places. Outposts are built on the overland and extend the range.
- Two gates before a corpse: what the trip costs, and how dangerous it is.

## The land

- One map of 52 by 52 hexes, drawn from the game's seed in `src/econ/world.ts`: which corner is home, the kinds of land, the borders, the places and the giants.
- The outer edge is a ridge one or two hexes thick, or water along wet land.
- Between two regions runs a ridge or a water, two hexes thick. Some have an open gap, some are closed, and some have a corpse lying in them that opens the way once it is cleared.
- **Every map promises:** home has the garden, a thicket, a quarry, a stream and an orchard within 9 steps of camp, one open way out and one corpse in the way. Three to eight regions can be reached before any corpse is cleared, and all sixteen in the end.
- Each region has 3 to 5 ordinary places and 1 or 2 corpses, about 85 places in all with 19 to 26 corpses. The six corpses nearest home are always six different giants.
- The squad sees 3 hexes around it.

| Place | Reward | Pays a day |
|---|---|---|
| Garden (home only) | 6 food, 2 fiber | 7 food, 1 fiber, with no hands and no tools |
| Orchard | 8 food | 5 food |
| Stream | 4 food, 2 fiber | 3 food, 1.5 fiber |
| Thicket | 6 wood | 5 wood |
| Reed bed | 6 fiber | 4 fiber |
| Quarry | 5 stone | 3.5 stone |
| Ruins | 8 wood, 8 stone, 1 silk | 1 wood, 1 stone |

Ordinary places take a quarter of a day to clear, ruins half a day. They never thin.

## The giants

Each gives 6 of its own material and 3 silk when cleared, then 3 and 1 a day. A giant pays half as much after 4 days of full work, down to a tenth. The first of each kind also gives a unique item.

| Giant | Material | Unique item |
|---|---|---|
| Mossback | sun amber | Sun amber lamp: see 1 hex farther |
| Rootstag | heartwood | Antler staff: strength +1 |
| Mireback | bog pearl | Pearl charm: a failed expedition costs no one |
| Burrowback | shell plate | Digging claw: clearing takes a quarter less time |
| Puffwarden | drift spores | Drift bladder: pack holds 5 more |
| Skywhale | sky oil | Oilskin boots: walking takes a fifth less time |

## The two gates

- **Cost:** every corpse uses up an expedition kit (4 wood, 4 fiber, 2 stone), won or lost. Kits need a workshop. The pack must also hold the food to get there, clear it and get back.
- **Danger:** a corpse has danger 2 near home, up to 9 in the far corner. Camp's strength starts at 1 and rises with the forge to 3, 5, 7 and 9. Each point of danger over strength is a 35% chance of failing, 95% at most.
- **Failing** costs the kit, half the spare rations and one person. The squad of two always comes home.

## The clock

- 100 turns make a day. A hex takes 5 turns, so 20 hexes are a day's walk.
- A corpse takes half a day plus a tenth for each point of danger: 0.7 days for the first, 1.4 for the last.
- Resting passes days, at camp or at an outpost. Camp menus take no turns.

## Reach

- Everyone eats 2 food a day. The squad of two eats from its pack, which holds 5 rations at first and 20 with a full drying rack.
- The squad can only step where the pack still gets it back to camp or an outpost, so it is never stranded. Ground out of reach is hazy on the map.
- **Outposts** go up on a cleared place at least 6 hexes from any other base, for 10 wood and 8 stone, 2 more of each every time. They take a quarter of a day. The pack is filled there from camp's stores, and the crew tends the two nearest places.
- **Later:** vehicles or pack animals, for ground too far for outposts alone.

## Upkeep

- **Hands:** each person at camp tends one place, the best paying first. A place nobody tends pays half.
- **Tools** lose 5 points a day. Under 50% cleared places pay half. Fixing costs 3 wood and 2 stone.
- **Hunger:** a hungry camp tends nothing. After two hungry days guests start to leave, but never the first three people.
- **Caps:** camp holds 30 food and 20 of each material at first. A full store takes nothing more, and a giant does not thin then.
- **The garden** feeds the first three people forever, so a bare camp cannot die.

## Buildings

The first level of each costs only wood, stone and fiber. The later ones need giant materials of any kind.

| Building | Levels | What it does |
|---|---|---|
| Workshop | 3 | Squad carries 1, 2, 3 kits. Material cap 30, 45, 60 |
| Forge | 4 | Strength 3, 5, 7, 9 |
| Drying rack | 3 | Pack 9, 14, 20. Food cap 50, 75, 100 |
| Guest hut | 3 | Beds 5, 7, 10, with a guest every 2 days |

## How it expands

Days are from 40 random maps by a scripted player that waits until a corpse is safe. It finished every one. A person will take a different path.

1. **The valley.** Ordinary places first, then the first building between days 4 and 11.
2. **The first corpse,** most often between days 10 and 18. One map took until day 30, because the way to its first safe corpse was long.
3. **Spreading out.** Every building is finished between days 43 and 79.
4. **The far regions.** Everything is cleared between days 112 and 152, with 17 to 26 outposts.

## Open questions

- Is two weeks of ordinary places before the first corpse the right amount of grind?
- Are the two gates both felt, or does the forge do all the work?
- About 22 outposts is a lot. Should each reach farther, so there are fewer?
- After about day 50 materials pile up with nothing to buy. Vehicles, weapons, trade and visitors could use them.
- Should you choose who tends what?
- Some maps start slower than others. Is that good variety, or should the maps be more even?
