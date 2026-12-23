---
title: Testing
description: Tests that run offline in seconds, which kind to write, and where their time goes.
---

`mise run test` runs the tests offline in r-engine, an emulated Roblox engine, in seconds. The check runs them too.

| What you test | Kind | Where |
| --- | --- | --- |
| A rule or decision in your code | Spec | `<name>.spec.ts` or `<Name>.spec.luau`, next to the code |
| A player's action through the real server and remotes | End-to-end test | `tests/e2e/<feature>.luau` |
| Something r-engine can't answer, such as whether a product ID exists | Engine spec | `<name>.engine.spec.ts` or `<Name>.engine.spec.luau` |

To see a change working rather than keep it working, [play the game](/play/).

End-to-end tests run on simulated time, so waiting a minute for a coin takes no real time.

`mise run test:engine` runs every spec in real Roblox, through Studio or Open Cloud. Once you add a test key ([Keys](/keys/)), your game's CI does it on every push to main. When a test passes in Roblox but fails offline, r-engine is missing something, and the test becomes an engine spec.

## Where the time goes

`mise run test --profile e2e/<feature>` runs an end-to-end test and writes a profile of its client and one of its server: each function by the time it took, what ran every frame, and what used memory. The times are estimates for a desktop computer. The `improve-performance` skill tells your agent how to use them.
