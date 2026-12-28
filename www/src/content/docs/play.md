---
title: Playing the game
description: The agent playing the game offline and taking pictures, getting it to the moment you want to see, looking at one model or effect, and showing your agent a bug.
---

`mise run play` runs the whole game offline, its server and one player, without Studio. It saves a picture of the screen and reports every script error. Your agent uses it to see its change working:

```sh
mise run play                                   # start, wait 3 s, save a picture
mise run play "key W 2" "shot walked"           # walk for 2 s, then take a picture
mise run play "click Buy" "server return game.Players:GetPlayers()[1].Name"
```

Each argument is one action: `wait`, `key`, `click`, `drag`, `press`, `move`, `release`, `touch`, `type`, `shot`, or `server` and `client` to run code on either side. `mise run play --help` says how to write each. A click or press that a player couldn't make, on something scrolled out of view or under another button, fails and says why. A game with several places takes the place's name first. Five minutes of play take about ten seconds.

Offline, players fall through terrain, and only what code fills is drawn, not terrain saved in the map. Lay parts in its place with a `server` action first, or play it in Studio.

The check does a short version on its own: it starts the game and fails on any error in the first six seconds. With `--managed partial` it doesn't, as the files hold only the code and the map is in Studio, nor in a project you added Baseplate to.

## Get to the right moment

The player, named `Player`, has joined with a new save by the time the first action runs. Code gets the game from there to what you want to see sooner than playing to it does.

**Start with a given save.** Put it in the server's state, which the client follows. Start from a copy of a new player's data and change what you need, since nothing here adds what's missing, as loading a real save does. In TypeScript, then in Luau:

```sh
mise run play "server local save = table.clone(require(game.ReplicatedStorage.shared['player-data']['player-data']).DEFAULT_PLAYER_DATA) save.coins = 900 require(game.ServerScriptService.store).store.loadPlayerData('Player', save)" "wait 0.5"
mise run play "server local save = table.clone(require(game.ReplicatedStorage.Shared.playerdata.PlayerData).DEFAULT) save.coins = 900 require(game.ServerScriptService.playerdata.PlayerDataState).set('Player', save)" "wait 0.5"
```

The paths are the starter's: `mise run where <file>` prints where yours are. A test of old saves belongs in a spec.

**Change something as the game does**, through the same modules: `server` and `client` code that requires one by the path `mise run where <file>` prints gets the module the game is using, with its live state.

```sh
mise run play "server require(game.ServerScriptService.store).store.addCoins('Player', 250)" "wait 0.5"
mise run play "wait 1" "client return require(game.Players.LocalPlayer.PlayerScripts.store).store:getState()"
```

A client's modules are in `Players.LocalPlayer.PlayerScripts`, where Roblox copies them when a player joins. `StarterPlayerScripts` holds the originals: requiring one of those would load a second module that the game never looks at, so `play` refuses it.

**Hold a finger down.** `drag` presses, moves and lets go in one go. To see the screen halfway, or to hold still, do it in steps:

```sh
mise run play "press 480,270" "move 600,270 1" "shot held" "wait 2" "release"
```

**See a movement.** Take a picture every few moments. With more than one, `build/play/all.png` shows them all in one:

```sh
mise run play "key Space" "shot jump1" "wait 0.1" "shot jump2" "wait 0.1" "shot jump3"
```

## Look at one thing

To see a model or an effect your code makes, don't play until it shows up. Write a short script that builds it, and picture that:

```sh
mise run render --script build/look.luau                # from four sides
mise run render --script build/look.luau --moments 6    # six moments of what it does in a second
```

The script puts what it builds in the Workspace or returns it, and requires the game's modules by their place in the game (`mise run where <file>` prints it): `return require(game.ReplicatedStorage.shared.tree).buildTree()`. No player has joined there, so a client module is still in `StarterPlayer.StarterPlayerScripts`. Only what it builds is in the picture. `--seconds` gives a movement more time and `--view front` takes one side. `build/` stays out of git, so the script can too.

`mise run render` by itself pictures the map: see [World and Studio](/world-and-studio/).

## Who plays, and when

Your agent plays after its changes, to check that the game starts, a button opens the right screen and the server does what it should. What has to keep working belongs in a [test](/testing/) instead, and so does a number.

You play for what an emulator can't judge: how movement, the camera and physics feel, and anything with several players.

## Show your agent a bug

```sh
mise run play --window
```

Play the game yourself. When something goes wrong, press F8, type a short note and press Enter. Then tell your agent "look at my flag". It sees your screen and note, replays the game to that exact moment, and after a fix replays it again to check the bug is gone.

The replay repeats your keys and clicks. If the fix changes how you move or when things happen, they lead somewhere else, and your agent checks the fix by playing to it instead. A long session takes longer to replay: two minutes of play take a few seconds.

Flags and the window are part of [r-interface](https://github.com/Anime-Vanguards/r-interface), as are its other keys. F9 opens Roblox's Developer Console there.

Without Studio installed, pictures have no text and the character can't walk. Your game's own images and meshes need a key to be drawn: set `ROBLOX_ASSET_DELIVERY_API_KEY` ([Keys](/keys/)).
