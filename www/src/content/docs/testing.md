---
title: Testing
description: Specs, end-to-end tests and engine specs, offline in r-engine or in real Roblox.
---

`mise run test` runs the tests offline in r-engine, an emulated Roblox engine, in a few seconds. `mise run check` runs them too.

| What you test | Kind | File |
| --- | --- | --- |
| A service's rules and decisions | Spec | `<name>.spec.ts` beside the code (Luau: `<Name>.spec.luau`) |
| A client's request through the real server and remotes | End-to-end test | `tests/e2e/<feature>.luau`, in either language |
| What r-engine doesn't emulate, such as pathfinding | Engine spec | `<name>.engine.spec.ts` (Luau: `<Name>.engine.spec.luau`) |

An end-to-end test runs on simulated time, so a wait costs no real time, and gets 300 simulated seconds: test a longer timer in a spec that takes the time as a parameter. Specs and end-to-end tests run r-engine's physics, as `mise run play` does, so a part that falls or a touch that fires in one does in the other. Test a touch or a fall in an end-to-end test: `mise run test:engine` runs every spec in Roblox too, and through Open Cloud a spec that waits on physics fails.

`mise run test:engine` runs every spec, engine specs included, in real Roblox: in Studio, or through Open Cloud. When a test reaches a member r-engine doesn't emulate, it fails and names it; a behaviour it doesn't simulate shows up as a wait that never ends. When a test fails or times out only in r-engine and passes here, it is an emulation gap, and the test becomes an engine spec. What r-engine covers changes with each release: see its [parity by area](https://oss.vanguards.gg/r-engine/). `mise run test --engine-specs` runs the engine specs offline instead, each alone, and says which pass there now and what the others still reach; it fails none. One that passes can become a plain spec, which every check runs. In the game's CI, once the Open Cloud key and test place are set, the engine job runs on main before it publishes to dev, and when you run CI by hand; pull requests get the faster check in r-engine.

## Playing the game

`mise run play` plays the whole game offline, in [r-interface](https://github.com/Anime-Vanguards/r-interface): its server and one player's client, with the world and the UI, without Studio. It saves a picture to `build/play/end.png` and reports every script error with the file and line. An agent uses it to see its own change working:

```sh
mise run play                                  # start the game, wait 3 s, save a picture
mise run play "key W 2" "shot walked"       # walk forward for 2 s, then look
mise run play "click Buy" "server return game.Players:GetPlayers()[1].Name"
mise run play --window                      # play it yourself
```

### Who plays, and when

Your agent plays most of the time, with no window, after each change it makes: it checks that the game starts, that a click opens the screen it should and that the server's state changes as it should, and it reads the errors and looks at the picture. It takes seconds and you see none of it. What has to keep working belongs in an end-to-end test instead, which the check runs every time; `play` is a look at one moment.

You play, in the window or in Studio, for what an emulated engine can't tell anyone: how movement, the camera, physics and animation feel, and anything between several players, since `play` has one. When you see something wrong, flag it, and your agent takes over from that moment.

### Show your agent a bug

While you play in the window, press F8 when something is wrong, type a few words and press Enter. Then tell your agent "look at my flag". It runs `mise run play --flag`, which shows it your screen and your note and replays your inputs up to that moment, frame for frame, so it can look at the game's state right there. After a fix, the same replay shows whether the bug is gone.

A flag is a recording of your session up to the moment you pressed F8: every input from its first frame, the picture on screen, your note and the last 15 seconds of output, in a folder under `build/flags`.

On WSL the window is a Windows one, so it runs on your GPU: the first time, it downloads the renderer's Windows build into `AppData\Local\baseplate`. Your agent keeps working in WSL.

Each argument is one action, done in order: `wait <seconds>`, `key <KeyCode> <seconds>`, `click <name or text>` or `click <x>,<y>`, `touch <part>`, `type <text>`, `shot <name>`, and `server <code>` or `client <code>` to run Luau and print what it returns. A game with several places takes the place's name first: `mise run play lobby`. With Roblox Studio installed, its fonts, player scripts and built-in textures are used; without it, the pictures have no text and the character can't walk.

Roblox sends private assets, such as your game's own images and meshes and the default character's head, only with a key, so without one they're missing from the pictures, and `play` lists what it couldn't draw. Set `ROBLOX_ASSET_DELIVERY_API_KEY` in `.env` to have them drawn ([environment variables](/environment/)).

The check does the first part by itself: its `boot` step starts the game, runs it for five seconds of game time and fails on any script error, so code that type-checks but breaks on startup doesn't pass. A game whose world stays in Studio has no `boot`, since its code may need that world to start, and `play` shows only what the code makes. An adopted project has `play`, and no `boot` for the same reason.
