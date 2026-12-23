---
title: Testing and playing
description: Tests that run offline in seconds, the agent playing the game, and showing it a bug.
---

## Tests

`mise run test` runs the tests offline in r-engine, an emulated Roblox engine, in seconds. The check runs them too.

| What you test | Kind | Where |
| --- | --- | --- |
| A rule or decision in your code | Spec | `<name>.spec.ts` or `<Name>.spec.luau`, next to the code |
| A player's action through the real server and remotes | End-to-end test | `tests/e2e/<feature>.luau` |
| Something r-engine can't answer, such as whether a product ID exists | Engine spec | `<name>.engine.spec.ts` or `<Name>.engine.spec.luau` |

End-to-end tests run on simulated time, so waiting a minute for a coin takes no real time.

`mise run test:engine` runs every spec in real Roblox, through Studio or Open Cloud. Once you add a test key ([Keys](/keys/)), your game's CI does it on every push to main. When a test passes in Roblox but fails offline, r-engine is missing something, and the test becomes an engine spec.

### Where the time goes

`mise run test --profile e2e/<feature>` runs an end-to-end test and writes a profile of its client and one of its server: each function by the time it took, what ran every frame, and what used memory. The times are estimates for a desktop computer. The `improve-performance` skill tells your agent how to use them.

## Playing the game

`mise run play` runs the whole game offline, its server and one player, without Studio. It saves a picture of the screen and reports every script error. Your agent uses it to see its change working:

```sh
mise run play                                   # start, wait 3 s, save a picture
mise run play "key W 2" "shot walked"           # walk for 2 s, then take a picture
mise run play "click Buy" "server return game.Players:GetPlayers()[1].Name"
```

Each argument is one action: `wait`, `key`, `click`, `drag`, `touch`, `type`, `shot`, or `server` and `client` to run code on either side. Five minutes of play take about ten seconds. After several pictures, `build/play/all.png` shows them all in one.

There is no terrain offline yet, so in a game built on it the player falls. Lay parts in its place with a `server` action first, or play it in Studio.

The check does a short version on its own: it starts the game and fails on any error in the first six seconds. With `--managed partial` it doesn't, as the files hold only the code and the map is in Studio, nor in a project you added Baseplate to.

### Who plays, and when

Your agent plays after its changes, to check that the game starts, a button opens the right screen and the server does what it should. What has to keep working belongs in an end-to-end test instead.

You play for what an emulator can't judge: how movement, the camera and physics feel, and anything with several players.

## Show your agent a bug

```sh
mise run play --window
```

Play the game yourself. When something goes wrong, press F8, type a short note and press Enter. Then tell your agent "look at my flag". It sees your screen and note, replays the game to that exact moment, and after a fix replays it again to check the bug is gone.

The replay repeats your keys and clicks. If the fix changes how you move or when things happen, they lead somewhere else, and your agent checks the fix by playing to it instead. A long session takes longer to replay: two minutes of play take a few seconds.

Flags and the window are part of [r-interface](https://github.com/Anime-Vanguards/r-interface), as are its other keys. F9 opens Roblox's Developer Console there.

Without Studio installed, pictures have no text and the character can't walk. Your game's own images and meshes need a key to be drawn: set `ROBLOX_ASSET_DELIVERY_API_KEY` ([Keys](/keys/)).
