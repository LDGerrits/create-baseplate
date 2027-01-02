---
name: write-tests
description: Write or run this game's tests. Use when deciding whether a change needs a test, when adding a spec, an end-to-end test or an engine spec, when a test fails, or when choosing between r-engine and real Studio.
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

## Which tests to keep

Most changes need no new test, and that is a normal outcome. Showing that a change works is something else: do that the quickest way, with `mise run play`, `mise run render`, a story's picture or a throwaway spec, and delete the spec. For a bug, see it happen before you fix it, and see it gone after. <!-- when: starter=true -->
Most changes need no new test, and that is a normal outcome. Showing that a change works is something else: do that the quickest way, with `mise run play` or a throwaway spec, and delete the spec. For a bug, see it happen before you fix it, and see it gone after. <!-- when: starter=false -->

Keep a new test, for new code or a bug, only when both hold:

1. It catches a mistake someone could really make, and that the types, the linters and the tests there are would miss.
2. Players would notice, and you would drop other work to fix it. Or it guards something serious: saved data, purchases and currency, trades, what the server must refuse, what other players may see.

Extend before you add: first a case in the test that already covers the code, then a new `it`, and a new file last. Test it at one level, the lowest that fails.

Leave out:

- Looks, wording and order, and the timing and thresholds of how something feels.
- What the types guarantee, and that a pure function gives the same answer twice.
- More rows that take the same branch. A check over a whole catalogue, such as every part or every model, is worth keeping: new content is what breaks it.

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

Jest here is Roblox's port, which follows Jest's API with Luau names: `expect(x).toBe(y)`, `toEqual`, `toBeNil`, `toThrow`, `jest.fn()`. Its docs: https://roblox.github.io/jest-roblox/. <!-- when: language=luau -->
A module keeps its state between tests: to start each test fresh, call `jest.resetModules()` in `beforeEach` and require the module again through its instance, `require(script.Parent!.FindFirstChild("counter") as ModuleScript) as typeof import("./counter")`; an `import` is loaded once. <!-- when: language=typescript -->
 <!-- when: language=typescript -->
`@rbxts/jest` is Roblox's port of Jest with types: Jest's API with Luau names where they differ, such as `expect(x).never.toBe(y)` for `.not` and `toBeNil`. Its docs: https://roblox.github.io/jest-roblox/. <!-- when: language=typescript -->

<!-- when: starter=true -->
## End-to-end tests

`tests/e2e/<name>.luau` runs the server and one player's client in one process; `mise run test` runs every file there. `tests/e2e/coins.luau` is a complete one: copy it to start. <!-- when: language=luau -->
`tests/e2e/<name>.luau`, written in Luau, runs the server and one player's client in one process; `mise run test` runs every file there. `tests/e2e/coins.luau` is a complete one: copy it to start. <!-- when: language=typescript -->

- The file returns `{ Server = function(Context) ... end, Client = function(Context) ... end }`, either of which can be left out. The test passes when both have returned; a failed `assert`, or any script error on either side, fails it, and so does running for 300 simulated seconds.
- `Context.StartGame()` starts the game's own scripts on the side that calls it, as Roblox does. Before it, `Server` can prepare the world.
- `Context.WaitFor(what, check, seconds?)` polls `check` until it returns something and returns that, or fails naming `what` after 5 simulated seconds. Use it rather than a fixed `task.wait`.
- The client is the player `Tester`. `Context.Join({ identity = { userId = 2, name = "Bob" } })` joins another player, without a client, and returns it. To test what is saved, `Context.Leave(player)`, wait until the server's state no longer holds the player's data, and join the same identity again.
- The client finds a remote by name: Remo creates each as a `RemoteEvent` or `RemoteFunction` named `<namespace>.<name>` inside its own package, so search for it: `ReplicatedStorage:FindFirstChild("dailyReward.claim", true)`. <!-- when: language=luau -->
- The client finds a remote by name: Flamework creates a network file's remotes in a folder under `ReplicatedStorage` whose name ends in `/<file>@<Network>` (`/daily-reward-network@DailyRewardNetwork`), one child per event. <!-- when: language=typescript -->
<!-- end -->

## When a test fails

`mise run test` prints each failing run's output, with the spec and line: each frame of a trace in the game's code is followed by its file, `→ src/server/shop/ShopService.spec.luau:22`. Fix the code or the test until it passes, or tell the user why it stays failing. <!-- when: language=luau -->
`mise run test` prints each failing run's output, with the spec and line. Fix the code or the test until it passes, or tell the user why it stays failing. <!-- when: language=typescript -->
