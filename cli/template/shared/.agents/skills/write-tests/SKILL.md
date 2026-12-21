---
name: write-tests
description: Write or run this game's tests. Use when adding a spec, an end-to-end test or an engine spec, when fixing a bug, when a test fails, or when choosing between r-engine and real Studio.
---

# Write tests

<!-- when: starter=true -->
Every test runs in one of two engines:

- **r-engine**, an emulated Roblox engine: `mise run test`, a few seconds, offline. `mise run check` runs it.
  `mise run test <regex>` runs only the specs and end-to-end tests whose path matches; `mise run test -t <regex>` runs the tests whose name matches.
- **A real Roblox engine** through jest-roblox: `mise run test:engine`, about twenty seconds, in Studio or Open Cloud, for files named `<Name>.engine.spec.luau`, which r-engine skips ([engine-specs.md](engine-specs.md)). <!-- when: language=luau -->
- **A real Roblox engine** through jest-roblox: `mise run test:engine`, about twenty seconds, in Studio or Open Cloud, for files named `<name>.engine.spec.ts`, which r-engine skips ([engine-specs.md](engine-specs.md)). <!-- when: language=typescript -->

When the two disagree, the real engine is right.
<!-- end -->
<!-- when: starter=false -->
Tests run in **r-engine**, an emulated Roblox engine: `mise run test`, a few seconds, offline; `mise run check` runs it. `mise run test <regex>` runs only the specs whose path matches; `mise run test -t <regex>` runs the tests whose name matches.
<!-- end -->

## Running in r-engine

- **Time is simulated.** A wait costs no real time: `task.wait(10)` returns at once, and a test that passes quickly may still have waited minutes. Jest's 5-second timeout counts simulated time too, and jest-lua has no `jest.setTimeout`. <!-- when: starter=true -->
- **Time is simulated.** A wait costs no real time: `task.wait(10)` returns at once. Jest's 5-second timeout counts simulated time too, and jest-lua has no `jest.setTimeout`. <!-- when: starter=false -->
- **r-engine doesn't emulate all of Roblox.** It answers a call to a member it doesn't emulate with a stand-in of the right type (`false`, `0`, an empty table), never Roblox's answer, so `mise run test` fails any run that reaches one and names the member and where the game first used it. A behaviour it doesn't simulate shows up as a wait that never ends: the test runs out of its simulated time. <!-- when: starter=true -->
- **r-engine doesn't emulate all of Roblox.** It answers a call to a member it doesn't emulate with a stand-in of the right type (`false`, `0`, an empty table), never Roblox's answer, so `mise run test` fails any run that reaches one and names the member and where the project first used it. A behaviour it doesn't simulate shows up as a wait that never ends: the test runs out of its simulated time. <!-- when: starter=false -->
- **When a test fails or times out only in r-engine,** run it with `mise run test:engine`: if the real engine passes, it is an emulation gap, so make it an engine spec and tell the user. <!-- when: starter=true -->
- What r-engine covers changes with each release: for the latest, see its parity by area at https://oss.vanguards.gg/r-engine/ (the game's version is r-engine's pin in `mise.toml`).

## Specs

<!-- when: starter=true -->
Jest tests, `<Name>.spec.luau` beside the code, with `describe`, `it`, `expect` and `jest` from `ReplicatedStorage.DevPackages.JestGlobals`. A module keeps its state between tests: to start each test fresh, call `jest.resetModules()` and require it again. <!-- when: language=luau -->
Jest tests, `<name>.spec.ts` beside the code, written with `@rbxts/jest-globals`. A Flamework service is a class: a spec constructs it with `new`, passing what its constructor takes, and calls its methods. <!-- when: language=typescript -->
<!-- end -->
<!-- when: starter=false -->
Jest tests, `<Name>.spec.luau` beside the code, with `describe`, `it`, `expect` and `jest` from the project's JestGlobals package: require them the way its existing specs do. A module keeps its state between tests: to start each test fresh, call `jest.resetModules()` and require it again. <!-- when: language=luau -->
Jest tests, `<name>.spec.ts` beside the code, written with the project's Jest package (`@rbxts/jest` and its globals): import them the way its existing specs do. <!-- when: language=typescript -->
<!-- end -->

jest-lua follows Jest's API with Luau names: `expect(x).toBe(y)`, `toEqual`, `toBeNil`, `toThrow`, `jest.fn()`. Its docs: https://jsdotlua.github.io/jest-lua/. <!-- when: language=luau -->
A module keeps its state between tests: to start each test fresh, call `jest.resetModules()` in `beforeEach` and require the module again through its instance, `require(script.Parent!.FindFirstChild("counter") as ModuleScript) as typeof import("./counter")`; an `import` is loaded once. <!-- when: language=typescript -->
 <!-- when: language=typescript -->
`@rbxts/jest` is jest-lua with types: Jest's API with Luau names where they differ, such as `expect(x).never.toBe(y)` for `.not` and `toBeNil`. Its docs: https://jsdotlua.github.io/jest-lua/. <!-- when: language=typescript -->

<!-- when: starter=true -->
## End-to-end tests

`tests/e2e/<name>.luau` runs the server and one player's client in one process; `mise run test` runs every file there. `tests/e2e/coins.luau` is a complete one: copy it to start. <!-- when: language=luau -->
`tests/e2e/<name>.luau`, written in Luau, runs the server and one player's client in one process; `mise run test` runs every file there. `tests/e2e/coins.luau` is a complete one: copy it to start. <!-- when: language=typescript -->

- The file returns `{ Server = function(Context) ... end, Client = function() ... end }`.
- r-engine runs none of the game's scripts by itself. `Server` runs the ones the test needs from their source with `boot`, each by its path in the game: copy `boot` as it is. <!-- when: language=luau -->
- r-engine runs none of the game's scripts by itself. `Server` runs the game's server runtime from its source with `bootServer`: copy it as it is. <!-- when: language=typescript -->
- The test passes when either side prints `@done`. A failed `assert`, or any script error on either side, fails it, and so does running out of time: each test gets 300 simulated seconds, then fails with `never printed "@done"`.
- `Context.Join({ identity = { userId = 2, name = "Bob" } })` joins another player, and `Context.Leave(player)` makes one leave. For the server's state, or what survives a rejoin, see [server-state.md](server-state.md).
- The client finds a remote by name: Remo creates each as a `RemoteEvent` or `RemoteFunction` named `<namespace>.<name>` (`dailyReward.claim`) under `ReplicatedStorage`. <!-- when: language=luau -->
- The client finds a remote by name: Flamework creates a network file's remotes in a folder under `ReplicatedStorage` whose name ends in `/<file>@<Network>` (`/daily-reward-network@DailyRewardNetwork`), one child per event. <!-- when: language=typescript -->
- Wait for what you expect by polling (`waitFor` in `coins.luau`), not with a fixed `task.wait`.
- To test what the player sees, require the UI root and mount it yourself, as `Ui.client.luau` does, then read the instances under `Players.LocalPlayer.PlayerGui`. <!-- when: language=luau -->
- Test a controller's logic in a spec, and the UI through its stories. <!-- when: language=typescript -->
<!-- end -->

## Fix a bug

Write the test first: one that does what the user did and expects what should happen. Run it and see it fail for the bug's own reason, then fix the code until it passes. A test that passes before the fix tests something else, and a bug you can't make fail isn't understood yet. A bug r-engine doesn't show may show in an engine spec ([engine-specs.md](engine-specs.md)); one no test can show, such as how something looks, you check by playing. <!-- when: starter=true -->
Write the test first: one that does what the user did and expects what should happen. Run it and see it fail for the bug's own reason, then fix the code until it passes. A test that passes before the fix tests something else, and a bug you can't make fail isn't understood yet. <!-- when: starter=false -->

## When a test fails

`mise run test` prints each failing run's output, with the spec and line: each frame of a trace in the game's code is followed by its file, `→ src/server/shop/ShopService.spec.luau:22`. Fix the code or the test until it passes, or tell the user why it stays failing. <!-- when: language=luau -->
`mise run test` prints each failing run's output, with the spec and line. Fix the code or the test until it passes, or tell the user why it stays failing. <!-- when: language=typescript -->
