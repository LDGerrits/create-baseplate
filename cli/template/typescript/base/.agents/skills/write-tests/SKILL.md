---
name: write-tests
description: Write or run this game's tests. Use when adding a spec, an end-to-end test or an engine spec, when a test fails, or when choosing between ree and real Studio.
---

# Write tests

<!-- when: starter=true -->
Every test runs in one of two engines:

- **ree**, an emulated Roblox engine: `mise run test`, a few seconds, offline. `mise run check` runs it.
  `mise run test <regex>` runs only the specs and end-to-end tests whose path matches; `mise run test -t <regex>` runs the tests whose name matches.
- **A real Roblox engine** through jest-roblox: `mise run test:engine`, about twenty seconds, in Studio or Open Cloud, for files named `<name>.engine.spec.ts`, which ree skips ([engine-specs.md](engine-specs.md)).

When the two disagree, the real engine is right. ree answers a call to a member it doesn't emulate with a stand-in of the right type (`false`, `0`, an empty table), never Roblox's answer, so `mise run test` fails any run that reaches one and names the member and where the game first used it: prove that behaviour in an engine spec instead.
<!-- end -->
<!-- when: starter=false -->
Tests run in **ree**, an emulated Roblox engine: `mise run test`, a few seconds, offline; `mise run check` runs it. `mise run test <regex>` runs only the specs whose path matches; `mise run test -t <regex>` runs the tests whose name matches. ree answers a call to a member it doesn't emulate with a stand-in of the right type (`false`, `0`, an empty table), never Roblox's answer, so `mise run test` fails any run that reaches one and names the member and where the project first used it.
<!-- end -->

## What ree does differently

- **Time is simulated.** A wait costs no real time: `task.wait(10)` returns at once, and a test that passes quickly may still have waited minutes. Jest's 5-second timeout counts simulated time too, and jest-lua has no `jest.setTimeout`. <!-- when: starter=true -->
- **Time is simulated.** A wait costs no real time: `task.wait(10)` returns at once. Jest's 5-second timeout counts simulated time too, and jest-lua has no `jest.setTimeout`. <!-- when: starter=false -->
- **No physics.** Characters don't walk or fall, and `Touched` never fires: a test that waits for them times out. Test them in an engine spec. <!-- when: starter=true -->
- **No physics.** Characters don't walk or fall, and `Touched` never fires: a test that waits for them times out. <!-- when: starter=false -->
- **Characters exist.** In an end-to-end test each player has a character, and damaging or killing its Humanoid (`TakeDamage`, setting `Health`) fires `HealthChanged` and `Died`. A Humanoid that isn't a player's character needs an engine spec. <!-- when: starter=true -->

## Specs

<!-- when: starter=true -->
Jest tests, `<name>.spec.ts` beside the code, written with `@rbxts/jest-globals`. A Flamework service is a class: a spec constructs it with `new`, passing what its constructor takes, and calls its methods.
<!-- end -->
<!-- when: starter=false -->
Jest tests, `<name>.spec.ts` beside the code, written with the project's Jest package (`@rbxts/jest` and its globals): import them the way its existing specs do.
<!-- end -->

<!-- when: starter=true -->
## End-to-end tests

`tests/e2e/<name>.luau`, written in Luau, runs the server and one player's client in one process; `mise run test` runs every file there. `tests/e2e/coins.luau` is a complete one: copy it to start.

- The file returns `{ Server = function(Context) ... end, Client = function() ... end }`.
- ree runs none of the game's scripts by itself. `Server` runs the game's server runtime from its source with `bootServer`: copy it as it is.
- The test passes when either side prints `@done`. A failed `assert`, or any script error on either side, fails it, and so does running out of time: each test gets 300 simulated seconds, then fails with `never printed "@done"`.
- `Context.Join({ identity = { userId = 2, name = "Bob" } })` joins another player, and `Context.Leave(player)` makes one leave. For the server's state, or what survives a rejoin, see [server-state.md](server-state.md).
- The client finds a remote by name: Flamework creates a network file's remotes in a folder under `ReplicatedStorage` whose name ends in `/<file>@<Network>` (`/daily-reward-network@DailyRewardNetwork`), one child per event.
- Wait for what you expect by polling (`waitFor` in `coins.luau`), not with a fixed `task.wait`.
- The client can't run a script's source in ree, so a test can't boot `runtime.client.tsx`: test a controller's logic in a spec, and the UI through its stories.
<!-- end -->

## When a test fails

`mise run test` prints each failing run's output, with the spec and line. Fix the code or the test until it passes, or tell the user why it stays failing.
A test that fails only in ree while it passes in `mise run test:engine` is an emulation gap: make it an engine spec and tell the user. <!-- when: starter=true -->
