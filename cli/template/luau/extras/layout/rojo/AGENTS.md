## Where code goes

Code in `src/` sits in three folders, one for the side it runs on, and Rojo mounts each on its service, so a file's path under its folder is its path in the game (`mise run where <file>` prints it):

- `src/server/`: only on the server, never sent to clients: `ServerScriptService`. Rules, validation and secrets go here.
- `src/client/`: only on the player's device: `StarterPlayerScripts`, copied into each player.
- `src/shared/`: both: `ReplicatedStorage.Shared`. It can't require `src/server/` or `src/client/` code: the server's folders are empty on clients, and the check fails on client-visible code that reaches for `ServerScriptService` or `ServerStorage`.

`default.project.json` is written by hand and maps these folders and the packages; Rojo leaves alone the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts`, but where the map is in `world/`, syncing Studio's edits back stops on one, since syncback would drop it: move it into `src/server/` or `src/client/`. Each side folder holds the same four layers, and a module requires only down: `app`, then `features`, then `game`, then `platform`. The check reads every `require` through `sourcemap.json` and fails on anything else.

- `app/`: the entry scripts: `src/server/app/Main.server.luau` starts every service, a module named `…Service` anywhere in `src/server/`, and `src/client/app/Start.luau` (which `Main.client.luau` runs) every controller, a module named `…Controller` anywhere in `src/client/`, each by calling its `start` function: lower layers first (`platform`, then `game`, then `features`). They find them by name (`platform/loader`), so a new one starts without being listed. It may require every layer. `src/client/app/App.luau` is the UI root, which `Start.luau` mounts; a screen goes in it (`.agents/skills/build-ui/SKILL.md`).
- `features/<feature>/`: what the game could ship without: a shop, quests, a season. Its service is `src/server/features/<feature>/<Name>Service.luau`, its controller `src/client/features/<feature>/<Name>Controller.luau` and its remotes `src/shared/features/<feature>/<Name>Network.luau`, each service and controller a module with a `start` function. It may require `game`, `platform` and other features, but the features never require each other in a cycle.
- `game/<system>/`: the always-on systems: platform singletons (the one `ProcessReceipt`, the player's saved data), what features build on (currency, teams) and concepts several features write. It never requires a feature or `app`. A system is a folder in each side that has code for it, as a feature is: the coins are `src/server/game/coins/CoinsService.luau`, `src/shared/game/coins/CoinsNetwork.luau` (what both sides require) and `src/client/game/coins/CoinsCounter.luau`.
- `platform/<module>/`: game-agnostic Roblox code that would move unchanged to another game: network middleware, sound playback, UI primitives. It requires none of the other layers.

A feature or a system? Delete the folder: if the game still works, it's a feature; if other code breaks, it belongs in `game/`.

A feature is a folder of the same name in each side that has code for it: `src/server/features/shop/`, `src/client/features/shop/` and `src/shared/features/shop/`, a lowercase name since it is part of the require path. Code goes in the folder of the side it runs on, and a `server`, `client` or `shared` folder inside one is refused. Name each file after what it holds: `InventoryService.luau`.

Require by instance path, which is the file's path under its side folder: `require(ReplicatedStorage.Shared.features.shop.ShopNetwork)` is `src/shared/features/shop/ShopNetwork.luau`, and `require(ReplicatedStorage.Shared.game.coins.CoinsNetwork)` is `src/shared/game/coins/CoinsNetwork.luau`.

Code meets in three ways. Require directly by default: a feature requires the service it needs. When one owner has many contributors, put a registry in `game/`: the one `ProcessReceipt` handler lives there, and each feature registers its product handlers with it, so `game/` never requires a feature. For a fact that others react to, the emitter exports a typed signal that listeners subscribe to, made with the `Signal` package: `changed = Signal.new() :: Signal.Signal<Player, number>`. Never a string-keyed event bus.
