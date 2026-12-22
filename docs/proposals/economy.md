# Camp economy: days, upkeep and expansion

Status: draft (Dec 22, 2026)

Builds on "Camp economy" and "Party" in the [design doc](../mvp-prd.md#camp-economy). Phil asked for a test version first, so there is a sandbox in the Lab (`?lab=economy`) where places are cleared without a fight. The campaign does not use any of this. All numbers are starting guesses and live in `src/econ/data.ts`.

**What would change in the design doc:** cleared places pay per day, not per trip, and camp starts to cost something to run.

## The idea

Each cleared giant feeds camp, then runs thin. Camp grows on what it gives, and a bigger camp eats more and can reach farther. So there is always a reason to clear the next place, and the land opens as fast as camp can support it.

## The clock

- 100 turns make a day.
- Walking one overland hex takes 20 turns. Walking through the cleared Mossback takes 50.
- Clearing takes a set number of days. Resting at camp passes days. Camp menus take no turns.

## Upkeep

- **Food:** everyone eats 1 a day. People at camp eat from the stores. The squad of two eats from its pack.
- **Pack:** filled from the stores on leaving camp, 14 rations at first. With an empty pack, walking and clearing take twice as long. Nobody starves.
- **Tools:** start at 100% and lose 2 points a day, a little more with each building. Under 50% cleared giants pay half. Fixing costs 3 bark and 3 moss.
- **Hunger:** a camp short of food tends nothing. On the third hungry day in a row a guest leaves. The first three people never leave.

## Cleared places

- A place pays its reward once, then a daily amount.
- **Hands:** each person at camp tends one giant. A giant nobody tends pays half and thins half as fast. The squad counts while it is home.
- **Thinning:** a giant pays half as much after its half-life in days of full work, down to a floor.
- **Caps:** camp holds 40 food and 20 of each material at first. A full store takes nothing more, and the giant does not thin.
- **The garden is the safety net:** 3 food and 1 moss a day forever, with no hands and no tools. That feeds the first three people exactly.

| Place | Days to clear | Reward | Pays a day at first | Half-life | Floor |
|---|---|---|---|---|---|
| Garden | 1 | 4 food, 2 moss | 3 food, 1 moss | never thins | |
| Mossback | 3 | 8 bristle, 8 bark, 2 silk | 2 bristle, 2 bark, 0.25 silk | 12 days | 20% |
| Rootstag | 3 | 6 heartwood, 6 food | 1.5 heartwood, 1 food | 14 days | 10% |
| Mireback | 4 | 6 peat, 10 food | 1.5 peat, 2 food | 20 days | 10% |
| Burrowback | 5 | 8 shell, 4 bark | 1.5 shell, 0.5 bark | 24 days | 10% |
| Puffwarden | 4 | 10 spore sacs, 4 moss | 2 spore sacs, 1 moss | 10 days | 10% |
| Skywhale | 6 | 6 sky oil, 6 silk | 1 sky oil, 0.5 silk | 30 days | 10% |

## Buildings

First levels are paid for by the Mossback. Second levels need Region 2, and between them they use all five giants.

| Building | Level 1 | Level 2 |
|---|---|---|
| Drying rack | 6 bark, 6 bristle: pack 22, food cap 70, garden +1 food | 8 peat, 4 heartwood: pack 28, food cap 100, garden +2 food |
| Guest hut | 10 bark, 8 bristle, 6 moss: 5 beds, a guest every 4 days | 8 heartwood, 4 peat, 8 moss: 7 beds |
| Workshop | 10 bark, 8 bristle, 2 silk: giants pay 25% more, material cap 30 | 8 shell, 6 spore sacs: 50% more, cap 40 |
| Outpost | 12 bark, 6 bristle, 3 silk: half travel time in Region 2, pack filled there | 6 sky oil, 4 heartwood, 4 shell: its crew tends two giants in Region 2 |

The outpost stands on the far side of the Mossback but is bought at camp.

## How it expands

Days are from a scripted run that rests only when it needs food or its first building. A person will take a different path.

1. **Bare camp, days 1 to 9.** The garden (day 2), then the Mossback (day 7). Food breaks even.
2. **Living off the Mossback, days 9 to 23.** Drying rack, guest hut, first guests. Rootstag (day 20) needs more rations than the first pack holds.
3. **Region 2, days 23 to 51.** Outpost, Mireback, Burrowback, Puffwarden, second levels. Seven people at camp.
4. **The far end, days 51 to 67.** Skywhale and the last building.
5. **After that** the giants thin. Food income settles near 5.5 a day, enough for five people, so guests come and go. A third region would answer this.

## Maps

Two placeholders in `src/econ/maps.ts`, drawn as text:

- **Home valley**, 9 by 11: camp, the garden 3 hexes away and the Mossback 8 away, closing the valley.
- **Region 2**, 13 by 13: entered at the bottom through the Mossback. Rootstag is 5 hexes in, Mireback 6, Burrowback 8, Puffwarden 9 and Skywhale 12.

## Open questions

- Does waiting at camp feel like a choice or like a chore?
- Is thinning the right push to explore, or does it feel like losing something you earned?
- Should you choose who tends what? The sandbox sends people to the best paying giants.
- Materials pile up once everything is built. Weapons, trade and visitors should use them. None are in the sandbox.
- The roadmap picks one of six species as the first corpse. This plan assumes the Mossback comes first and is the way through.
