---
name: improve-performance
description: Find what makes the game slow and fix it, by measuring. Use when the game lags, drops frames or loads slowly, on a weak phone or with little memory too, when a script, a screen or the map may cost too much, or when choosing between two ways to write code that runs often.
---

# Improve performance

1. Measure what is slow, with the section below that fits.
2. Change the one thing that costs most.
3. Measure again the same way. Keep the change if the number went down enough to matter, and undo it if not: code made harder to read for nothing is a loss.

Stop when what's left is small beside a frame, which is 16.7 ms at 60 frames a second. Tell the user the numbers before and after.

The tools run offline and estimate what a real client would take. They are right about which of two things costs more, and rough about how many milliseconds: a phone takes several times as long as the desktop computer the script times are for. The same code gives the same script times on every run, so a difference comes from your change.

## Scripts

<!-- when: starter=true -->
- **What the game does:** write an end-to-end test that does the slow thing, as often as the game does (`tests/e2e/`, the `write-tests` skill), then `mise run test --profile e2e/<name>`. It prints the path of a `summary.txt` for the client and one for the server; read the slow side's. The tables on the game's code list each function by its own work, with its module and line, and `saving ms` is what you would gain without it. Further down are the handlers by the line that connected them, where work done every frame shows, and the allocations. The test's own polling is counted apart, as the harness's code. <!-- when: language=luau -->
- **What the game does:** write an end-to-end test that does the slow thing, as often as the game does (`tests/e2e/`, the `write-tests` skill), then `mise run test --profile e2e/<name>`. It prints the path of a `summary.txt` for the client and one for the server; read the slow side's. The tables on the game's code list each function by its own work, with its module and its line in the compiled Luau (`out/`), and `saving ms` is what you would gain without it. Further down are the handlers by the line that connected them, where work done every frame shows, and the allocations. The test's own polling is counted apart, as the harness's code. <!-- when: language=typescript -->
- **The server's profile** comes from the test's `Server` part, run again without the client, so what a client asks for isn't in it. To measure that, let the test's server do the work itself.
- **Before and after:** copy `build/profile/<name>` before the change, and afterwards run `mise x -- r-engine profile diff <the copy>/server build/profile/<name>/server`, or the same with `client`.
<!-- end -->
- **Two ways to write one function:** put both in a Luau file, such as `build/try/<name>.luau`, that returns `{ sizes = { 100, 1000 }, setup = function(n) ... end, variants = { { name = "loop", run = function(data) ... end }, ... }, check = true }`. `setup` makes the input for a size, and `check` fails a variant whose result differs from the first one's. `mise x -- r-engine profile try <file> --no-time --out build/try/<name>` compares them: `work` is the estimated time of a call, and it says when a difference is too small to matter. The files are Luau in a TypeScript game too, since that is what runs: write what the compiler makes of each version. <!-- when: language=typescript -->
- **Two ways to write one function:** put both in a Luau file, such as `build/try/<name>.luau`, that returns `{ sizes = { 100, 1000 }, setup = function(n) ... end, variants = { { name = "loop", run = function(data) ... end }, ... }, check = true }`. `setup` makes the input for a size, and `check` fails a variant whose result differs from the first one's. `mise x -- r-engine profile try <file> --no-time --out build/try/<name>` compares them: `work` is the estimated time of a call, and it says when a difference is too small to matter. <!-- when: language=luau -->
- Look first for work done every frame or for every player that could be done once, or only when something changes. That beats making the work itself faster.

<!-- when: starter=true -->
## UI

`mise run ui --story <path> --profile work,alloc` writes the same `summary.txt` for one story, from mounting it to its picture. Add `--actions` or `--controls` to include an update (`mise run ui --help`).

<!-- end -->
## The map

<!-- when: managed=full -->
`mise run cost` estimates what one frame of the map costs a phone to draw, from the densest spots: the objects that cost most, and numbered changes that would cut them. A later run looks from the same spots and prints the last average beside the new one. It counts only what is in the map's files. What scripts build while the game runs shows in a playtest: `game:GetService("Stats").SceneTriangleCount` on the `Client` (the `drive-studio` skill).

1. `mise run cost --try <number>` applies one of the changes to a copy in memory, and prints what it saves and pictures of how the map then looks. Open them: a saving that spoils the look is the user's choice. It takes a minute or more on a large map.
2. Make the change in Studio and save it (the `edit-world` skill), then run `mise run cost` again.

It counts drawing only: not physics, nor what scripts add when the game runs.
<!-- end -->
<!-- when: managed=partial -->
The map is in the user's place, so measure it in Studio (the `drive-studio` skill): Studio's own `rbx-scene-analysis` skill counts what a place draws and holds in memory.
<!-- end -->

## In real Studio

Physics, memory over a long session, loading, streaming and the network need the real engine. So does a result the user will act on, such as cutting a feature. Playtest with the `drive-studio` skill, and load the Roblox skill that fits from the list Studio serves: `rbx-perf-profiling` reads the MicroProfiler, `rbx-scene-analysis` finds leaks. For a phone, play on a simulated weak one first: `phones.md` in the `drive-studio` skill. That shows the graphics quality and memory of one, but the processor stays this computer's, so a real phone has the last word: ask the user to look at the game on one.
