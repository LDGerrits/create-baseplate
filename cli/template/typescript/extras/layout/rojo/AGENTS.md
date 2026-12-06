## Where code goes

Code in `src/` sits in three folders, one for the side it runs on, compiled to `out/` and mounted by Rojo on its service, so a file's path under its folder is its path in the game (`mise run where <file>` prints it):

- `src/server/`: only on the server, never sent to clients: `ServerScriptService`. Rules, validation and secrets go here.
- `src/client/`: only on the player's device: `StarterPlayerScripts`.
- `src/shared/`: both: `ReplicatedStorage.shared`. It can't import `src/server/` or `src/client/` code; ESLint enforces the sides.

`default.project.json` is written by hand and maps these folders and the packages; Rojo leaves alone the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts`, but where the map is in `world/`, syncing Studio's edits back stops on one, since syncback would drop it: move it into `src/server/` or `src/client/`.

- `src/server/runtime.server.ts` starts every Flamework service in a file named `<name>-service.ts` anywhere in `src/server/`, and `src/client/runtime.client.tsx` every controller in `src/client/` named `<name>-controller.ts`, then mounts the UI. Their `Flamework.addPathsGlob` patterns find them by file name, so a new one starts without being imported.
- `src/client/app.tsx` is the UI root: the screens, in their layers. `src/client/providers.tsx` wraps it in what every screen reads.

The game's own code sits in the side folders directly. An area of the game with several files of its own gets a folder in each side that has code for it: a shop would be `src/server/shop/`, `src/client/shop/` (its screens too) and `src/shared/shop/`. `src/client/ui/` holds the UI's building blocks, which know nothing of the game. Keep a file flat until its area needs that; a `server`, `client` or `shared` folder inside a side folder is refused. Name each file after what it holds: `inventory-service.ts`.

Code meets in two ways. Import directly by default: a feature imports the service it needs. For a fact that others react to, the emitter exports a typed signal that listeners subscribe to, a `Signal` from `@rbxutil/signal`: `readonly changed = new Signal<[player: Player, coins: number]>();`. Never a string-keyed event bus.
