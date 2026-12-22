---
"create-baseplate": minor
---

An end-to-end test starts the whole game with `Context.StartGame()` and waits with `Context.WaitFor("the coins", check)`, and ends when its `Server` and `Client` have returned. A test no longer carries thirty lines that start scripts from their source, and its client runs the game's own client scripts, so it can check what the player's screen shows. Tests that start the scripts themselves and print `@done` keep working.
