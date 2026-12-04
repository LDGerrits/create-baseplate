## Where code goes

Code in `src/` sits in three folders, one for the side it runs on, and Rojo mounts each on its service, so a file's path under its folder is its path in the game (`mise run where <file>` prints it):

- `src/server/`: only on the server, never sent to clients: `ServerScriptService`. Rules, validation and secrets go here.
- `src/client/`: only on the player's device: `StarterPlayerScripts`, copied into each player.
- `src/shared/`: both: `ReplicatedStorage.Shared`. It can't require `src/server/` or `src/client/` code: the server's folders are empty on clients, and the check fails on client-visible code that reaches for `ServerScriptService` or `ServerStorage`.

`default.project.json` is written by hand and maps these folders and the packages; Rojo leaves alone the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts`, but where the map is in `world/`, syncing Studio's edits back stops on one, since syncback would drop it: move it into `src/server/` or `src/client/`. `src/client/App.luau` is the UI root, which `Ui.client.luau` mounts.

Each system is a module and a script that starts it: a shop's `ShopService.luau` holds its state and rules and a `start` function, and `Shop.server.luau` beside it, a script Roblox runs when the server starts, calls it (`require(script.Parent.ShopService).start()`); a controller and its `.client.luau` script are the same on the client. Nothing lists them.

The game's own code sits in the side folders directly. An area of the game with several files of its own gets a folder in each side that has code for it: the UI's building blocks are in `src/client/ui/`, and a shop would be `src/server/shop/`, `src/client/shop/` and `src/shared/shop/`, a lowercase name since it is part of the require path. Keep a file flat until its area needs that; a `server`, `client` or `shared` folder inside a side folder is refused. Name each file after what it holds: `InventoryService.luau`.

Require by instance path, which is the file's path under its side folder: `require(ReplicatedStorage.Shared.PlayerData)` is `src/shared/PlayerData.luau`, and `require(ReplicatedStorage.Shared.shop.ShopNetwork)` is `src/shared/shop/ShopNetwork.luau`.

Code meets in two ways. Require directly by default: a feature requires the service it needs. For a fact that others react to, the emitter exports a typed signal that listeners subscribe to, made with the `Signal` package: `changed = Signal.new() :: Signal.Signal<Player, number>`. Never a string-keyed event bus.
