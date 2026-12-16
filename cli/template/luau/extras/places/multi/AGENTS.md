## Where code goes

This game has several places: each place is a folder in `projects/`, and the code they share is `projects/common/src`.

- `projects/common/src/`: what several places use, laid out as one place's `src/` is: `server/`, `client/` and `shared/`. Rojo mounts them in every place, `ReplicatedStorage.Shared` among them.
- `projects/<place>/src/`: what only that place has, in the same three folders. Its UI root, `client/App.luau`, and the script that mounts it, `client/Ui.client.luau`, are each place's own.
- Each place's `default.project.json` is written by hand, from the place's folder. It mounts `../common/src/server`, `client` and `shared` on `ServerScriptService`, `StarterPlayer.StarterPlayerScripts` and `ReplicatedStorage.Shared`, and the place's own `src/server`, `client` and `shared` as a child named `Place` of each: `StarterPlayerScripts.Place.App`. It also holds the packages, as paths from the place's folder (`../../Packages`). A new mount or package goes in every place's file.
- Each place's folder holds the rest of it: `world/` (its map), `tests/e2e/`, its forge and jest-roblox configs, and what the tasks write for the place (`game.project.json`, `sourcemap.json`, `build/`).
- The shared code's specs run in the `game` place only: every other place's project file leaves them out with `globIgnorePaths`, so each runs once. Put an end-to-end test of shared code in `projects/game/tests/e2e/`, and a test of one place's own code in that place.
- To send players to another place, teleport them by its name on the server: `Places.teleport({ player }, "lobby")`, from `ServerScriptService.Places` (`projects/common/src/server/Places.luau`), which retries a failed teleport as Roblox advises; `Places.idOf("lobby")` gives a place's ID. Never write an ID down: each place has another ID in dev, stable and prod, and the module looks it up in the experience. A place's name there must be its folder's name in `projects/`, in every experience the game is published to; the user sets it in the place's settings on the Creator Hub when adding the place, and the lookup fails, naming the places the experience has, until they match. r-engine emulates neither `AssetService` nor `TeleportService`: a spec of code that teleports gives the module fakes with `Places.useRoblox`, as its own spec does.

A place may require the shared code; the shared code never requires a place, and a place never requires another.

In each source root, the folder a file sits in decides where it runs:

- `server/`: only on the server, never sent to clients. Rules, validation and secrets go here.
- `client/`: only on the player's device.
- `shared/`: both: `ReplicatedStorage.Shared`. It can't require `server/` or `client/` code: the server's folders are empty on clients, and the check fails on client-visible code that reaches for `ServerScriptService` or `ServerStorage`.

Require by instance path, which is the file's path under its side folder: `require(ReplicatedStorage.Shared.playerdata.PlayerData)` is `projects/common/src/shared/playerdata/PlayerData.luau`. A place's own client code is one folder below the shared client code, so it reaches that with `script.Parent.Parent`: `require(script.Parent.Parent.coins.Coins)` from the place's `src/client/App.luau`. Shared code can't require what only one place has: the other places don't have it.

`mise run check` builds, type-checks and tests every place; Studio commands name one: `mise run dev lobby`, `mise run save lobby`. luau-lsp types each place against its own sourcemap in the check; your editor types them all at once from `sourcemap.json` at the root, which merges every place's.

A new place: copy `projects/lobby` to `projects/<place>`, and in the copy change `name` in `default.project.json` and the place's own folders. `mise run check` then builds and tests it too.
