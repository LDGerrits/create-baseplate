---
title: Testing
description: Specs, end-to-end tests and engine specs, offline in ree or in real Roblox.
---

`mise run test` runs the tests offline in ree, an emulated Roblox engine, in a few seconds. `mise run check` runs them too.

| What you test | Kind | File |
| --- | --- | --- |
| A service's rules and decisions | Spec | `<name>.spec.ts` beside the code (Luau: `<Name>.spec.luau`) |
| A client's request through the real server and remotes; a player's character, its damage and death | End-to-end test | `tests/e2e/<feature>.luau`, in either language |
| Physics (a character's walk or fall), `Touched`, a Humanoid that isn't a player's character, real DataStore limits | Engine spec | `<name>.engine.spec.ts` (Luau: `<Name>.engine.spec.luau`) |

An end-to-end test runs on simulated time, so a wait costs no real time, and gets 300 simulated seconds: test a longer timer in a spec that takes the time as a parameter.

`mise run test:engine` runs every spec, engine specs included, in real Roblox: in Studio, or through Open Cloud. When a test reaches something ree doesn't emulate, it fails and names it, so that behaviour moves to an engine spec. In the game's CI, once the Open Cloud key and test place are set, the engine job runs on main before it publishes to dev, and when you run CI by hand; pull requests get the faster check in ree.
