# Showing game stats

A player should find any number without reading a sentence. Every screen that shows a number follows these rules, in the campaign and in the economy sandbox. The shared pieces are in `src/ui/Stats.tsx`: use them before drawing a new one.

Rules 1 to 4 come from Phil's own feedback. Rules 5 to 10 were suggested to go with them, and he approved them on Dec 23, 2026.

## The rules

1. **One fact, one line.** Put a heading first, then one line for each thing. A number the player plans with never sits inside a sentence.
2. **Costs are bars, stacked.** One bar for each material, one under another, all starting at the same left edge and the same length. Never two bars side by side.
3. **Show it before you say it.** Use a bar, slots, dots or a list where one fits, and words only for what a picture cannot say.
4. **A picture keeps its word.** An icon, dot or bar has its name next to it. Rest can lean on pictures more, because Phil approved it that way. A Build card has one icon, a label and numbers ("Beds 3 → 5"), with the level in words.
5. **The heading carries the time.** "Harvestable Resources" is what you take now. "Expected Daily Yield" is what comes every day. Never mix the two on one line.
6. **Same order on every line:** picture, name, number. Numbers line up in a column.
7. **State is a short tag, with its fix.** For example "Tools wearing" and a button to fix them. What is normal gets no tag: a place without a Keeper is not a loss. Red is a loss now, amber is a loss soon, green is fine. The tag's words say it too, so color is never the only sign.
8. **Say it once.** If a bar shows what is missing, no line repeats it. Rules of the game, like how many turns are in a day, live in How camp works and not on every card.
9. **One word and one rounding.** It is always health, not HP or hit points. Daily amounts round to the nearest half everywhere, and very small ones show 0.25. Numbers are written as decimals, never as fractions: "1.5", not "1½". Distances read "0.5 days", "1 day", "1.5 days", and time to clear "About 0.3 days".
10. **A guess looks like a guess.** Show "Unknown" or a dashed shape in the same row the number will fill later. Never show a number the player has not earned.
11. **Plain numbers for how many times.** Write "1.5x" or "0.75x" in all game text. Never "half as fast again", "twice as long" or "a quarter less". Dialogue is exempt. A multiple under 1 only ever lowers something: what adds to a number is written as the number it gets to ("2.75x with 1 Silk weaver"), never as "0.75x more".
12. **A yield has no max.** A daily yield is one line with its number, "Stone 2.5", with no max and no bar. When choosing a Keeper it reads "2.5 → 4 (1.6x)": now, then with them, then how many times that is. Bonuses multiply and have no cap.

Rules 11 and 12 come from Phil, Dec 27, 2026, and the second half of rule 11 from Phil, Dec 30, 2026.

## Which form to use

| What you are showing | Form |
|---|---|
| What you get or pay | A heading and one line for each resource |
| A cost you are saving for | Stacked bars, with have/need at the end |
| An amount against a limit | One bar, with the number beside it |
| A daily yield | One line for each resource: "Stone 2.5" |
| What a new Keeper would change | One line for each resource: "Stone 2.5 → 4 (1.6x)" |
| Up to about 20 whole things, like rations or beds | Slots: solid for what you have, dashed for what you could have |
| A rating, like Wits or Reach | Dots, with the name |
| Two things to weigh up, like danger and your strength | Two lines, one under the other, starting at the same edge |
| What a weapon does | A small table: attack, damage, reach, speed |
| Something is wrong | A tag and the button that fixes it |

## Buttons

Anything that can be tapped looks the same, in the campaign and the sandbox. This is Phil's rule from Dec 23, 2026.

- **Available:** a black outline and black words. No amber or green fills, and no dashes.
- **Unavailable:** a grey outline, grey words and a flat tan fill. A button that can say why (Fire, Flask) still does when tapped.
- Selected buttons and tabs keep their own looks.

## What stays a sentence

- Story, dialogue, a place's one-line description and a creature's notes.
- The message log, which tells what happened in order.
- One instruction, such as what to tap next.
- A warning about something that cannot be undone.

The room lab, the test arena, the balance log and the blue TEST boxes are for testing. These rules do not cover them.

## Check before a screen is done

- Cover the sentences. Can you still find every number?
- Do the numbers line up, and do bars that belong together start at the same edge?
- Does every picture have its word?
- Is anything said twice?
