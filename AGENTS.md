# Working in gardener-of-giants

- Planning docs in `docs/` are the source of truth. Read the relevant docs before starting work. When a change alters a decision, update the affected docs in the same PR.
- Build from the [MVP PRD](docs/mvp-prd.md). Complete one milestone per task, in the order the PRD gives.
- One agent per milestone. Before starting, check open PRs that touch the same files.
- Every build PR names the design doc section it builds (in [docs/mvp-prd.md](docs/mvp-prd.md)). If the build changes how something works, the same PR updates the design doc and the row in [docs/status.md](docs/status.md). Never build from a draft in `docs/proposals/`; an accepted proposal is folded into the design doc by its own docs PR first.
- Never use em dashes in docs, code comments, commit messages or UI text.
- Any screen that shows a number follows [docs/showing-stats.md](docs/showing-stats.md).
- Build mobile-first, and make it work in desktop browsers too.
- Keep changes small. Run `npm test` before opening a PR, and state in the PR what you could not check in a browser.
- For every implementation, open or update a pull request and give the user its review link before merging. Leave the PR open unless the user explicitly asks you to merge it.
- Before naming, writing, drawing or designing anything new, read the [game tropes list](https://github.com/onlygenerated/game-experiments/blob/main/docs/game-tropes.md) ([plain text](https://raw.githubusercontent.com/onlygenerated/game-experiments/main/docs/game-tropes.md)). It is the canonical copy, so don't copy it here. If something new matches it, pick something else or say in the PR why this game needs it. Don't rename anything already in the game because of it; Phil decides that.
- General guidance for all of Phil's games lives in the [game-experiments docs](https://github.com/onlygenerated/game-experiments/blob/main/docs/README.md) ([plain text](https://raw.githubusercontent.com/onlygenerated/game-experiments/main/docs/README.md)): design, development, mechanics we've tried and lessons from playtests. Read the index, then only the pages your task needs. Link to those pages, don't copy them here. Where they differ from this repo's own files, this repo's files win. When a playtest here teaches something useful for other games, say so in the PR so it can be added to the lessons page there.

## Ship something playable first

The bar for a first session on a new game is: **a human can play it in a
browser.** Ugly, unbalanced, one mode, placeholder art, half the rules missing.
Playable beats complete.

Everything else is easier after that. You find out what the game feels like,
which of your design questions were real, and which were invented. Prototypes
die from being designed for three sessions before anyone touches them, not from
shipping rough.

Then iterate in playable increments. Every commit should leave a thing you can
still open and play.

## Write the smallest spec that gets you building

The README says what the game is, how to run it, and what you are
currently unsure about. That is usually enough to start.

Write more only when you actually need it for rules genuinely too fiddly to hold
in your head, or a decision worth recording because you will otherwise re-argue
it. Planning docs in `docs/` are the source of truth.
Read them before starting work. If playtesting changes a decision, update the
docs in the same PR as the implementation.

Long design documents are a symptom worth noticing. If one is getting long
before anything is playable, stop writing and go build.

## Measure only to break a tie

Instrumentation, agents, sweeps, and metrics are a tool for answering a specific
question that playing the game could not answer, such as "Is this choice actually a
choice, or does one option always win?" They are not a deliverable and not a
prerequisite.

Build one when you are genuinely stuck on a tuning decision, make it the
smallest thing that answers that question, and stop there. Do not build a
measurement harness before there is a game to measure, and do not let a number
overrule the fact that something is fun.

Playtesting is the primary evidence. A metric is a way of checking a suspicion
you already formed by playing.

## Test what silently breaks

Rules and scoring get tests. A wrong scorer invalidates every playtest done
against it, and it fails quietly. Layout, animation and styling do not; you can
see those.

Keep game logic separable enough from rendering that you can test it without a
browser. That is the only architectural constraint here, and it is worth it.

## Practical defaults

Vite + TypeScript + React, because it
builds to a single static bundle with no backend. This is optional. If a game wants
canvas, plain TS, or something else entirely, take it.

- Seeded RNG, so a run can be replayed and a bug reproduced.
- No backend, no persistence, no accounts, unless the game is about that.
- Runs on a phone. Touch is not a port; design for it as you go.
- Tunable numbers in one place, so balance is an edit and not a search.

## Review before merging

Give the user a playable review link and the pull request link for every implementation before merging. Check the [public preview list](https://onlygenerated.github.io/gardener-of-giants/previews/) for the PR's current commit and link directly to the feature being reviewed. If the preview is unavailable, say so. Wait for merge approval.
