## Where code goes

This game has several places, laid out as Rogen does for Luau: each place is a `<place>.rogen.json` at the root (`lobby.rogen.json`, `game.rogen.json`) with a folder in `projects/`, and the code they share is `projects/common/src`.

- `projects/common/src/`: what several places use, laid out as one place's `src/` is: a folder per feature, with `server/`, `client/` and `shared/` inside. The game starts with only `places/server/Places.luau`.
- `projects/<place>/src/`: what only that place has, laid out the same: its UI root, `app/client/App.luau`, and the script that mounts it. Each system's script starts it, in whichever source root it sits.
- Each `<place>.rogen.json` reads both: `sourcePaths` `["projects/common/src", "projects/<place>/src"]`, so a shared feature and a place's own land in the same folders of the game, and are required the same way. Rogen writes the place's code as `<place>.project.json` at the root.
- Each place's folder holds the rest of it: `world/` (its map), `tests/e2e/`, its forge and jest-roblox configs, and what the tasks write for the place (`game.project.json`, `sourcemap.json`, `build/`).
- `projects/common/world/`: the world every place shares, merged into each place's: `ReplicatedStorage/Assets` (a library of assets), `ServerStorage` (props) and `MaterialService`. A place's own assets and props go in its folders under them, `Assets.<Place>` and `ServerStorage.<Place>` (`projects/<place>/world/ReplicatedStorage/Assets/<Place>/` and `.../ServerStorage/<Place>/`); Workspace, Lighting and the other services are each place's own, since each has its own map. The two worlds never claim one key: a service or folder is mapped in one of them, or each gives it its own children, as the place folders do; `mise run generate` fails otherwise, and names the node. Studio opens a place built from both (`projects/<place>/world.project.json`, generated), and `mise run sync <place>` writes an edit to the folder of the node it is in: what Studio puts directly under `Assets`, `ServerStorage` or `MaterialService` goes to the shared world, so put a place's own in its folder.
- To send players to another place, teleport them by its name on the server: `Places.teleport({ player }, "lobby")`, from `ServerScriptService.places.Places` (`projects/common/src/places/server/Places.luau`), which retries a failed teleport as Roblox advises; `Places.idOf("lobby")` gives a place's ID. Never write an ID down: each place has another ID in dev, stable and prod, and the module looks it up in the experience. A place's name there must be its folder's name in `projects/`, in every experience the game is published to; the user sets it in the place's settings on the Creator Hub when adding the place, and the lookup fails, naming the places the experience has, until they match. ree emulates neither `AssetService` nor `TeleportService`: a spec of code that teleports gives the module fakes with `Places.useRoblox`, as its own spec does.
- The shared code's specs run in the `game` place only: every other `<place>.rogen.json` leaves them out with `globIgnorePaths`, so each runs once. Put an end-to-end test of shared code in `projects/game/tests/e2e/`, and a test of one place's own code in that place.

A place may require the shared code; the shared code never requires a place, and a place never requires another.

In each source root, the folder a file sits in decides where it runs:

- `server/`: only on the server, never sent to clients. Rules, validation and secrets go here.
- `client/`: only on the player's device.
- `shared/`: both: `ReplicatedStorage.Shared`. It can't require `server/` or `client/` code: the server's folders are empty on clients, and the check fails on client-visible code that reaches for `ServerScriptService` or `ServerStorage`.

Require by instance path, the way `rogen where <file>` prints it: `require(ReplicatedStorage.Shared.shop.ShopNetwork)` is `projects/common/src/shop/shared/ShopNetwork.luau`. Shared code can't require what only one place has: the other places don't have it.

Code meets in two ways: a direct require by default; a typed signal the emitter exports, for a fact others react to. Never a string-keyed event bus.

`mise run check` builds, type-checks and tests every place; Studio commands name one: `mise run dev lobby`, `mise run sync lobby`. luau-lsp types each place against its own sourcemap in the check; your editor types them all at once from `sourcemap.json` at the root, which merges every place's. Name each file after what it holds: `InventoryService.luau`.

Rogen's own section below applies here too; the configs are at the root. Run `rogen check` and `rogen write` from the root with no path, which covers every place, or name a place's config to work on one: `rogen write lobby`, `rogen check lobby`. `rogen where <path>` works on shared and place files alike.

A new place: copy `projects/lobby` to `projects/<place>` and `lobby.rogen.json` to `<place>.rogen.json`, and in the copy change `name` and the place's source path. `mise run check` then builds and tests it too.
