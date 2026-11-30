## Where code goes

Code in `src/` sits in three folders, one for the side it runs on, compiled to `out/` and mounted by Rojo on its service, so a file's path under its folder is its path in the game (`mise run where <file>` prints it):

- `src/server/`: only on the server, never sent to clients: `ServerScriptService`. Rules, validation and secrets go here.
- `src/client/`: only on the player's device: `StarterPlayerScripts`.
- `src/shared/`: both: `ReplicatedStorage.shared`. It can't import `src/server/` or `src/client/` code; ESLint enforces the sides.

`default.project.json` is written by hand and maps these folders and the packages; Rojo leaves alone the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts`, but where the map is in `world/`, syncing Studio's edits back stops on one, since syncback would drop it: move it into `src/server/` or `src/client/`. Each side folder holds the same four layers, and imports only go down: `app`, then `features`, then `game`, then `platform`. The check fails on anything else.

- `app/`: the entry scripts and the UI root. `src/server/app/main.server.ts` starts every Flamework service and component in a file named `<name>-service.ts` or `<name>-component.ts` anywhere in `src/server/`, and `src/client/app/main.client.ts` every controller and component in `src/client/` named `<name>-controller.ts` or `<name>-component.ts`: their `Flamework.addPathsGlob` patterns find them by file name, so a new one starts without being imported. It may import every layer.
- `features/<feature>/`: what the game could ship without: a shop, quests, a season. Its service is `src/server/features/<feature>/<name>-service.ts`, its controller `src/client/features/<feature>/<name>-controller.ts` and its remotes `src/shared/features/<feature>/<name>-network.ts`. It may import `game`, `platform` and other features, but the features never import each other in a cycle.
- `game/<system>/`: the always-on systems: platform singletons (the one `ProcessReceipt`, the player's saved data), what features build on (currency, teams) and concepts several features write. It never imports a feature or `app`. A system is a folder in each side that has code for it, as a feature is: the coins are `src/server/game/coins/coins-service.ts`, `src/shared/game/coins/coins-network.ts` (what both sides import) and `src/client/game/coins/coins-counter.tsx`.
- `platform/<module>/`: game-agnostic Roblox code that would move unchanged to another game: network middleware, sound playback, UI primitives. It imports none of the other layers.

A feature or a system? Delete the folder: if the game still works, it's a feature; if other code breaks, it belongs in `game/`.

A feature is a folder of the same name in each side that has code for it: `src/server/features/shop/`, `src/client/features/shop/` and `src/shared/features/shop/`. Code goes in the folder of the side it runs on, and a `server`, `client` or `shared` folder inside one is refused. Name each file after what it holds: `inventory-service.ts`.

Code meets in three ways. Import directly by default: a feature imports the service it needs. When one owner has many contributors, put a registry in `game/`: the one `ProcessReceipt` handler lives there, and each feature registers its product handlers with it, so `game/` never imports a feature. For a fact that others react to, the emitter exports a typed signal that listeners subscribe to, a `Signal` from `@rbxutil/signal`: `readonly changed = new Signal<[player: Player, coins: number]>();`. Never a string-keyed event bus.
