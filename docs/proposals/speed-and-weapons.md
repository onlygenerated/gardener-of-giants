# Gardener of Giants: speed and weapon plan

Status: accepted (Dec 17, 2026)

Folded into [mvp-prd.md](../mvp-prd.md), section "Speed scale and weapons" under "Speed, loot, camp, party, stats and sight". Not built yet.

## Speed scale
Every creature and every action gets one speed from 1 to 5. 3 is normal, the pace of a hero taking a step.

| Speed | Against a speed 3 hero | Example |
|---|---|---|
| 5 | Two actions for each of the hero's | Moss lynx |
| 4 | One extra action every other turn, always on the same beat | Moss boar |
| 3 | One action per turn, even with the hero | Heroes, most creatures |
| 2 | The hero gets one extra action every other turn | Vine snake |
| 1 | Half speed: the hero gets two actions for each of its | Slow beetle, snails |

- No randomness. NetHack banks movement points and gives random bonus moves at in-between speeds; that can feel unfair. Here every pattern is fixed, so a 4 always gets its extra move on the same beat.
- Cue for the 4s: the red double arrow lights up the turn before a speed 4 creature takes its extra move.
- What each speed tells the player: walk away from the slow ones, plan around the 4s, stand and fight the 5s (or put a companion between them).
- Wind-ups stay: every hero still gets one turn to step off a warning before a strike lands.

## Actions and weapons on the same scale
A hero's own speed sets how fast they walk. A weapon has no speed of its own: it nudges the holder's speed for attacks only. Fast weapon +1, normal 0, slow -1. A speed 2 hero with a fast weapon attacks at 3; a speed 3 hero with a fast hatchet swings at 4, keeping pace with a moss boar. Walking speed never changes with the weapon held.

Every weapon is built from four dials:
- Speed: fast (+1), normal (0) or slow (-1), added to holder's speed for attacks. Fast keeps pace; slow hits harder but lets things get close.
- Reach: hexes away it can hit. Hatchet 1, spear 2, sling about 4-5. The slot decides use: melee attacks by bump or the Reach button for a second hex; ranged always through Fire.
- Damage.
- One optional tag, e.g. "good against armoured" or a cooldown.

Examples: spear normal, reach 2. Hatchet fast, reach 1, low damage. Club slow, hits hard.

## The garden as the first real fight
- Mostly speed 3, 2 and 1 creatures (snails, beetles, vine snake).
- One moss boar near the end, as the first speed 4, so the player meets the arrow cue once.
- No lynx in the garden.

## Weapon catalog
Twenty candidates. Damage relative 1-5. Two-handed fills both slots. * = in the game today.

| Weapon | Slot | Hands | Speed | Reach | Damage | Tag |
|---|---|---|---|---|---|---|
| Thorn knife | Melee | One | Fast | 1 | 1 | None |
| Hatchet* | Melee | One | Fast | 1 | 2 | Cuts vines: clears a vine curtain in one hit |
| Stinger rapier | Melee | One | Fast | 1 | 2 | Poison: 1 damage a turn for 3 turns |
| Bark gauntlets | Melee | Two | Fast | 1 | 1 | Flurry: each swing hits twice |
| Bone spear* | Melee | One | Normal | 2 | 2 | Brace: free hit on anything that steps into reach |
| Pruning hook | Melee | Two | Normal | 2 | 2 | Pull: drags the target one hex toward you |
| Quill pike | Melee | Two | Normal | 3 | 3 | Can't hit an adjacent target |
| Brewer's staff* | Melee | Two | Normal | 1 | 2 | Thrown flasks reach 1 hex farther |
| Root club | Melee | One | Slow | 1 | 4 | Knockback: pushes the target back a hex |
| Antler maul | Melee | Two | Slow | 1 | 5 | Stun: the target loses its next action |
| Leaf scythe | Melee | Two | Slow | 1 | 3 | Sweep: hits every adjacent enemy |
| Resin mattock | Melee | Two | Slow | 1 | 3 | Good against armoured (shell, bark) |
| Sling* | Ranged | One | Fast | 4 | 1 | None |
| Burr darts | Ranged | One | Fast | 3 | 1 | Sticky: target drops one speed for 2 turns |
| Short bow* | Ranged | One | Normal | 5 | 2 | None |
| Javelin | Ranged | One | Normal | 4 | 3 | Thrown: must be picked up again |
| Blowpipe | Ranged | One | Normal | 4 | 1 | Sleep: puts an unaware creature to sleep |
| Spore puffer | Ranged | One | Normal | 3 | 0 | Blind: target loses sight of you for 2 turns |
| Longbow | Ranged | Two | Slow | 7 | 3 | Pierce: passes through the first target |
| Seed crossbow | Ranged | Two | Slow | 6 | 4 | Reload: can't fire again next turn |

The catalog uses 14 tags, more than a new player can hold. A small first set could be the five weapons in the game now plus the root club: a fast, a normal and a slow melee weapon, plus a fast and a normal ranged one.

## Open questions
- Which speed each current creature and hero gets (e.g. is the Brewer a 2?).
- How the current quick/normal/slow action costs map onto this scale (aimed shot, stepping into roots).

## Related
- Agility as a speed modifier, clamped 1 to 5: [stats-and-roles.md](stats-and-roles.md).
- Strength lets a hero swing heavy weapons like the root club without slowing: [stats-and-roles.md](stats-and-roles.md).
- Weapons that hurt living giants, and loot sources: [loot-and-items.md](loot-and-items.md).
